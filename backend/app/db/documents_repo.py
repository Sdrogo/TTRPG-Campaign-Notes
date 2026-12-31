"""Documents and what hangs off them: Owners, Tags, Selective grants and
images. Readers return rows unfiltered; the visibility filter is applied by the
caller (Invariant 1)."""

import uuid
from collections import defaultdict
from collections.abc import Sequence

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

from app.db.models import (
    DocumentImageRow,
    DocumentOwnerRow,
    DocumentRow,
    DocumentTagRow,
    DocumentVisibilityGrantRow,
)
from app.domain.documents import NewDocumentPlan
from app.domain.models import Document, DocumentImage, DocumentVisibility


async def _ids_by_document(
    session: AsyncSession,
    document_column: InstrumentedAttribute[uuid.UUID],
    id_column: InstrumentedAttribute[uuid.UUID],
    document_ids: Sequence[uuid.UUID],
) -> dict[uuid.UUID, list[uuid.UUID]]:
    """One query over a Document-to-id join table, grouped by Document.
    Backs the batch `*_for_documents` readers below; a Document with no rows
    maps to an empty list."""
    grouped: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    if not document_ids:
        return grouped
    result = await session.execute(
        select(document_column, id_column).where(document_column.in_(document_ids))
    )
    for document_id, value in result.tuples():
        grouped[document_id].append(value)
    return grouped


def _document_from_row(row: DocumentRow) -> Document:
    """Maps a `documents` row to the domain `Document`."""
    return Document(
        id=row.id,
        room_id=row.room_id,
        name=row.name,
        description=row.description,
        visibility=DocumentVisibility(row.visibility),
        created_by=row.created_by,
        played_by=row.played_by,
        subtitle=row.subtitle,
    )


async def insert_new_document(
    session: AsyncSession,
    plan: NewDocumentPlan,
    tag_ids: Sequence[uuid.UUID],
    selective_user_ids: Sequence[uuid.UUID],
) -> None:
    """Inserts the Document, its creator's Owner row, its Tags and its
    Selective grants, in the caller's transaction."""
    session.add(
        DocumentRow(
            id=plan.document.id,
            room_id=plan.document.room_id,
            name=plan.document.name,
            subtitle=plan.document.subtitle,
            description=plan.document.description,
            visibility=plan.document.visibility.value,
            created_by=plan.document.created_by,
        )
    )
    await session.flush()

    session.add(DocumentOwnerRow(document_id=plan.owner.document_id, user_id=plan.owner.user_id))
    for tag_id in tag_ids:
        session.add(DocumentTagRow(document_id=plan.document.id, tag_id=tag_id))
    for user_id in selective_user_ids:
        session.add(DocumentVisibilityGrantRow(document_id=plan.document.id, user_id=user_id))
    await session.flush()


async def get_document(session: AsyncSession, document_id: uuid.UUID) -> Document | None:
    """The Document, or None."""
    row = await session.get(DocumentRow, document_id)
    return _document_from_row(row) if row else None


async def list_documents_for_room(session: AsyncSession, room_id: uuid.UUID) -> list[Document]:
    """Every Document in the Room, not yet filtered for any viewer."""
    result = await session.execute(select(DocumentRow).where(DocumentRow.room_id == room_id))
    return [_document_from_row(row) for row in result.scalars()]


async def get_documents_by_ids(
    session: AsyncSession, document_ids: Sequence[uuid.UUID]
) -> list[Document]:
    """The Documents with these ids, in no particular order; missing ids are
    simply absent. Not yet filtered for any viewer."""
    result = await session.execute(select(DocumentRow).where(DocumentRow.id.in_(document_ids)))
    return [_document_from_row(row) for row in result.scalars()]


async def list_documents_played_by(
    session: AsyncSession, room_id: uuid.UUID, user_id: uuid.UUID
) -> list[Document]:
    """The Room's Documents this user plays as Characters (D-23). Not yet
    filtered for any viewer."""
    result = await session.execute(
        select(DocumentRow).where(DocumentRow.room_id == room_id, DocumentRow.played_by == user_id)
    )
    return [_document_from_row(row) for row in result.scalars()]


async def set_played_by(
    session: AsyncSession, document_id: uuid.UUID, user_id: uuid.UUID | None
) -> None:
    """Links the Document to the member who plays it, or unlinks it with
    None (D-23). Raises `LookupError` if it no longer exists."""
    row = await session.get(DocumentRow, document_id)
    if row is None:
        raise LookupError(f"Document {document_id} not found")
    row.played_by = user_id
    await session.flush()


async def clear_played_by_in_room(
    session: AsyncSession, room_id: uuid.UUID, user_id: uuid.UUID
) -> None:
    """Unlinks every Character this user plays in the Room, for when they
    leave or are removed: the Documents stay, the links go (D-15, D-23)."""
    await session.execute(
        update(DocumentRow)
        .where(DocumentRow.room_id == room_id, DocumentRow.played_by == user_id)
        .values(played_by=None)
    )
    await session.flush()


async def update_document(session: AsyncSession, document: Document) -> None:
    """Writes a Document's name, subtitle, description and visibility. Raises
    `LookupError` if it no longer exists."""
    row = await session.get(DocumentRow, document.id)
    if row is None:
        raise LookupError(f"Document {document.id} not found")
    row.name = document.name
    row.subtitle = document.subtitle
    row.description = document.description
    row.visibility = document.visibility.value
    await session.flush()


async def delete_document(session: AsyncSession, document_id: uuid.UUID) -> None:
    """Deletes the Document row. Its Tags, Owner and Selective-grant links and
    its Comments (`posts`, `post_visibility_grants`) cascade at the database
    level (`ondelete="CASCADE"`, see `app/db/models.py`). Call only after the
    Document's images have already gone through `image_uploads.remove_images`
    - the cascade would delete the `document_images` rows too, but not their
    Storage objects, breaking the storage_cleanup invariant."""
    await session.execute(delete(DocumentRow).where(DocumentRow.id == document_id))
    await session.flush()


def _image_from_row(row: DocumentImageRow) -> DocumentImage:
    """Maps a `document_images` row to the domain `DocumentImage`."""
    return DocumentImage(
        id=row.id,
        document_id=row.document_id,
        storage_path=row.storage_path,
        small_path=row.small_path,
        created_by=row.created_by,
        post_id=row.post_id,
        is_favorite=row.is_favorite,
    )


# The Document's favorite leads the gallery, the rest stay in upload order
# (spec 07), so the card and the detail page agree on which image comes first.
_GALLERY_ORDER = (
    DocumentImageRow.is_favorite.desc(),
    DocumentImageRow.created_at,
    DocumentImageRow.id,
)


async def document_ids_in_room(
    session: AsyncSession, room_id: uuid.UUID, document_ids: Sequence[uuid.UUID]
) -> list[uuid.UUID]:
    """Which of `document_ids` are Documents of the Room, in id order; reads
    ids only, so nothing is loaded into the session."""
    result = await session.execute(
        select(DocumentRow.id)
        .where(DocumentRow.room_id == room_id, DocumentRow.id.in_(document_ids))
        .order_by(DocumentRow.id)
    )
    return list(result.scalars())


async def lock_document(session: AsyncSession, document_id: uuid.UUID) -> None:
    """Row lock held until the transaction ends: serializes concurrent image
    additions to one Document, so a count-then-insert can't overshoot the
    image limits."""
    await session.execute(
        select(DocumentRow.id).where(DocumentRow.id == document_id).with_for_update()
    )


async def list_images(session: AsyncSession, document_id: uuid.UUID) -> list[DocumentImage]:
    """The Document's images in gallery order (favorite first, then oldest
    first), Comment attachments included."""
    result = await session.execute(
        select(DocumentImageRow)
        .where(DocumentImageRow.document_id == document_id)
        .order_by(*_GALLERY_ORDER)
    )
    return [_image_from_row(row) for row in result.scalars()]


async def get_image_by_storage_path(
    session: AsyncSession, storage_path: str
) -> DocumentImage | None:
    """The image stored at `storage_path`, or None when no row points there."""
    result = await session.execute(
        select(DocumentImageRow).where(DocumentImageRow.storage_path == storage_path)
    )
    row = result.scalars().first()
    return _image_from_row(row) if row is not None else None


async def lock_documents_for_room(
    session: AsyncSession, room_id: uuid.UUID, *, nowait: bool = False
) -> list[uuid.UUID]:
    """Row-locks every Document of the Room, in id order so two calls can't
    deadlock, and returns their ids. Held until the transaction ends. With
    `nowait`, an error instead of waiting for one that is locked."""
    result = await session.execute(
        select(DocumentRow.id)
        .where(DocumentRow.room_id == room_id)
        .order_by(DocumentRow.id)
        .with_for_update(nowait=nowait)
    )
    return list(result.scalars())


async def list_images_for_documents(
    session: AsyncSession, document_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[DocumentImage]]:
    """`list_images` for many Documents in one query, so the Documents list
    doesn't fan out per card. Each Document keeps `list_images`' order."""
    by_document: dict[uuid.UUID, list[DocumentImage]] = defaultdict(list)
    if not document_ids:
        return by_document
    result = await session.execute(
        select(DocumentImageRow)
        .where(DocumentImageRow.document_id.in_(document_ids))
        .order_by(*_GALLERY_ORDER)
    )
    for row in result.scalars():
        by_document[row.document_id].append(_image_from_row(row))
    return by_document


async def insert_image(session: AsyncSession, image: DocumentImage) -> None:
    """Records an image already uploaded to Storage."""
    session.add(
        DocumentImageRow(
            id=image.id,
            document_id=image.document_id,
            storage_path=image.storage_path,
            small_path=image.small_path,
            created_by=image.created_by,
            post_id=image.post_id,
            is_favorite=image.is_favorite,
        )
    )
    await session.flush()


async def list_images_for_posts(
    session: AsyncSession, post_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[DocumentImage]]:
    """The images attached to each Comment, oldest first. A Comment with none
    maps to an empty list."""
    by_post: dict[uuid.UUID, list[DocumentImage]] = defaultdict(list)
    if not post_ids:
        return by_post
    result = await session.execute(
        select(DocumentImageRow)
        .where(DocumentImageRow.post_id.in_(post_ids))
        .order_by(DocumentImageRow.created_at, DocumentImageRow.id)
    )
    for row in result.scalars():
        assert row.post_id is not None
        by_post[row.post_id].append(_image_from_row(row))
    return by_post


async def set_favorite_image(
    session: AsyncSession, document_id: uuid.UUID, image_id: uuid.UUID
) -> None:
    """Moves the favorite flag to `image_id` (spec 07: only one at a time).
    The previous favorite is cleared and flushed first - the partial unique
    index would otherwise reject the instant both rows are true.

    Takes the Document's lock first, like every other write that depends on
    which images it currently has. Two concurrent moves would otherwise both
    clear and both set: the second one's clear matches nothing (the first
    already flipped the old favorite), so its insert of a second `true` hits
    the unique index and the request dies with an IntegrityError."""
    await lock_document(session, document_id)
    await session.execute(
        update(DocumentImageRow)
        .where(
            DocumentImageRow.document_id == document_id,
            DocumentImageRow.is_favorite,
            DocumentImageRow.id != image_id,
        )
        .values(is_favorite=False)
    )
    await session.flush()
    await session.execute(
        update(DocumentImageRow).where(DocumentImageRow.id == image_id).values(is_favorite=True)
    )
    await session.flush()


async def delete_images(session: AsyncSession, image_ids: Sequence[uuid.UUID]) -> list[str]:
    """Deletes image rows only, and returns the paths of their objects as they
    were at that moment: a small copy may have been recorded since the caller
    read the rows (`small_images`). Use `app.api.image_uploads.remove_images`,
    which also removes the Storage objects and hands on the favorite."""
    if not image_ids:
        return []
    deleted = await session.execute(
        delete(DocumentImageRow)
        .where(DocumentImageRow.id.in_(image_ids))
        .returning(DocumentImageRow.storage_path, DocumentImageRow.small_path)
    )
    paths = [path for row in deleted for path in row if path is not None]
    await session.flush()
    return list(dict.fromkeys(paths))


async def list_owner_ids(session: AsyncSession, document_id: uuid.UUID) -> list[uuid.UUID]:
    """The Document's explicit Owners. The Master's implicit Ownership isn't
    listed (D-12)."""
    result = await session.execute(
        select(DocumentOwnerRow.user_id).where(DocumentOwnerRow.document_id == document_id)
    )
    return list(result.scalars())


async def list_owner_ids_for_documents(
    session: AsyncSession, document_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[uuid.UUID]]:
    """`list_owner_ids` for many Documents in one query."""
    return await _ids_by_document(
        session, DocumentOwnerRow.document_id, DocumentOwnerRow.user_id, document_ids
    )


async def insert_owner(session: AsyncSession, document_id: uuid.UUID, user_id: uuid.UUID) -> None:
    """Adds an explicit Owner."""
    session.add(DocumentOwnerRow(document_id=document_id, user_id=user_id))
    await session.flush()


async def delete_owner(session: AsyncSession, document_id: uuid.UUID, user_id: uuid.UUID) -> None:
    """Removes an explicit Owner."""
    await session.execute(
        delete(DocumentOwnerRow).where(
            DocumentOwnerRow.document_id == document_id, DocumentOwnerRow.user_id == user_id
        )
    )
    await session.flush()


async def list_selective_grant_ids(
    session: AsyncSession, document_id: uuid.UUID
) -> list[uuid.UUID]:
    """The users granted a Selective Document besides its Owners and the
    Master."""
    result = await session.execute(
        select(DocumentVisibilityGrantRow.user_id).where(
            DocumentVisibilityGrantRow.document_id == document_id
        )
    )
    return list(result.scalars())


async def list_selective_grant_ids_for_documents(
    session: AsyncSession, document_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[uuid.UUID]]:
    """`list_selective_grant_ids` for many Documents in one query."""
    return await _ids_by_document(
        session,
        DocumentVisibilityGrantRow.document_id,
        DocumentVisibilityGrantRow.user_id,
        document_ids,
    )


async def set_selective_grants(
    session: AsyncSession, document_id: uuid.UUID, user_ids: Sequence[uuid.UUID]
) -> None:
    """Replaces the Document's Selective grantees with `user_ids`."""
    await session.execute(
        delete(DocumentVisibilityGrantRow).where(
            DocumentVisibilityGrantRow.document_id == document_id
        )
    )
    for user_id in user_ids:
        session.add(DocumentVisibilityGrantRow(document_id=document_id, user_id=user_id))
    await session.flush()


async def list_tag_ids_for_document(
    session: AsyncSession, document_id: uuid.UUID
) -> list[uuid.UUID]:
    """The ids of the Document's Tags."""
    result = await session.execute(
        select(DocumentTagRow.tag_id).where(DocumentTagRow.document_id == document_id)
    )
    return list(result.scalars())


async def list_tag_ids_for_documents(
    session: AsyncSession, document_ids: Sequence[uuid.UUID]
) -> dict[uuid.UUID, list[uuid.UUID]]:
    """`list_tag_ids_for_document` for many Documents in one query."""
    return await _ids_by_document(
        session, DocumentTagRow.document_id, DocumentTagRow.tag_id, document_ids
    )


async def set_document_tags(
    session: AsyncSession, document_id: uuid.UUID, tag_ids: Sequence[uuid.UUID]
) -> None:
    """Replaces the Document's Tags with `tag_ids`."""
    await session.execute(delete(DocumentTagRow).where(DocumentTagRow.document_id == document_id))
    for tag_id in tag_ids:
        session.add(DocumentTagRow(document_id=document_id, tag_id=tag_id))
    await session.flush()
