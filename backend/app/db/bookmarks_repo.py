"""Document bookmarks, their groups and the Master's "In evidenza" record
(ticket 90). Nothing here checks who asks or what they see: the routes do,
through `app.domain.bookmarks` and the visibility filter."""

import uuid
from collections import defaultdict
from collections.abc import Collection, Iterable
from datetime import datetime

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import BookmarkGroupRow, DocumentBookmarkRow, DocumentHighlightRow
from app.domain.bookmarks import Bookmark, BookmarkGroup, GroupKind
from app.domain.relationship_maps import MapColor


def _group_from_row(row: BookmarkGroupRow) -> BookmarkGroup:
    """Maps a `bookmark_groups` row to the domain group."""
    return BookmarkGroup(
        id=row.id,
        room_id=row.room_id,
        user_id=row.user_id,
        name=row.name,
        color=MapColor(row.color) if row.color else None,
        position=row.position,
        collapsed=row.collapsed,
        kind=GroupKind(row.kind),
        created_at=row.created_at,
    )


def _bookmark_from_row(row: DocumentBookmarkRow) -> Bookmark:
    """Maps a `document_bookmarks` row to the domain bookmark."""
    return Bookmark(
        id=row.id,
        room_id=row.room_id,
        user_id=row.user_id,
        document_id=row.document_id,
        group_id=row.group_id,
        position=row.position,
        from_master=row.from_master,
        seen_at=row.seen_at,
        created_at=row.created_at,
    )


async def list_groups(
    session: AsyncSession, room_id: uuid.UUID, user_id: uuid.UUID
) -> list[BookmarkGroup]:
    """The member's groups in the Room, in their order."""
    result = await session.execute(
        select(BookmarkGroupRow)
        .where(BookmarkGroupRow.room_id == room_id, BookmarkGroupRow.user_id == user_id)
        .order_by(BookmarkGroupRow.position, BookmarkGroupRow.created_at, BookmarkGroupRow.id)
    )
    return [_group_from_row(row) for row in result.scalars()]


async def list_bookmarks(
    session: AsyncSession, room_id: uuid.UUID, user_id: uuid.UUID
) -> list[Bookmark]:
    """Every bookmark of the member in the Room, hidden Documents included
    (the caller filters), by position."""
    result = await session.execute(
        select(DocumentBookmarkRow)
        .where(DocumentBookmarkRow.room_id == room_id, DocumentBookmarkRow.user_id == user_id)
        .order_by(
            DocumentBookmarkRow.position, DocumentBookmarkRow.created_at, DocumentBookmarkRow.id
        )
    )
    return [_bookmark_from_row(row) for row in result.scalars()]


async def list_bookmarks_for_users(
    session: AsyncSession, room_id: uuid.UUID, user_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, list[Bookmark]]:
    """`list_bookmarks` for several members at once, by member."""
    by_user: dict[uuid.UUID, list[Bookmark]] = {user_id: [] for user_id in user_ids}
    result = await session.execute(
        select(DocumentBookmarkRow)
        .where(
            DocumentBookmarkRow.room_id == room_id,
            DocumentBookmarkRow.user_id.in_(list(user_ids)),
        )
        .order_by(DocumentBookmarkRow.position, DocumentBookmarkRow.id)
    )
    for row in result.scalars():
        by_user[row.user_id].append(_bookmark_from_row(row))
    return by_user


async def list_groups_for_users(
    session: AsyncSession, room_id: uuid.UUID, user_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, list[BookmarkGroup]]:
    """`list_groups` for several members at once, by member."""
    by_user: dict[uuid.UUID, list[BookmarkGroup]] = {user_id: [] for user_id in user_ids}
    result = await session.execute(
        select(BookmarkGroupRow)
        .where(BookmarkGroupRow.room_id == room_id, BookmarkGroupRow.user_id.in_(list(user_ids)))
        .order_by(BookmarkGroupRow.position, BookmarkGroupRow.id)
    )
    for row in result.scalars():
        by_user[row.user_id].append(_group_from_row(row))
    return by_user


async def list_all_for_user(
    session: AsyncSession, user_id: uuid.UUID
) -> tuple[list[BookmarkGroup], list[Bookmark]]:
    """Every group and bookmark of the user in every Room, for their personal
    data export (spec 31)."""
    groups = await session.execute(
        select(BookmarkGroupRow)
        .where(BookmarkGroupRow.user_id == user_id)
        .order_by(BookmarkGroupRow.room_id, BookmarkGroupRow.position, BookmarkGroupRow.id)
    )
    bookmarks = await session.execute(
        select(DocumentBookmarkRow)
        .where(DocumentBookmarkRow.user_id == user_id)
        .order_by(DocumentBookmarkRow.room_id, DocumentBookmarkRow.position, DocumentBookmarkRow.id)
    )
    return (
        [_group_from_row(row) for row in groups.scalars()],
        [_bookmark_from_row(row) for row in bookmarks.scalars()],
    )


async def insert_group(session: AsyncSession, group: BookmarkGroup) -> None:
    """Inserts a new group. A name taken in the meantime raises
    `IntegrityError` from the unique index."""
    session.add(
        BookmarkGroupRow(
            id=group.id,
            room_id=group.room_id,
            user_id=group.user_id,
            name=group.name,
            color=group.color.value if group.color else None,
            position=group.position,
            collapsed=group.collapsed,
            kind=group.kind.value,
            created_at=group.created_at,
        )
    )
    await session.flush()


async def update_group(session: AsyncSession, group: BookmarkGroup) -> None:
    """Writes a group's name, color, position and fold."""
    await session.execute(
        update(BookmarkGroupRow)
        .where(BookmarkGroupRow.id == group.id)
        .values(
            name=group.name,
            color=group.color.value if group.color else None,
            position=group.position,
            collapsed=group.collapsed,
        )
    )
    await session.flush()


async def delete_group(session: AsyncSession, group_id: uuid.UUID) -> None:
    """Deletes a group; bookmarks still in it fall to no group (`SET NULL`),
    so the caller moves or deletes them first."""
    await session.execute(delete(BookmarkGroupRow).where(BookmarkGroupRow.id == group_id))
    await session.flush()


async def insert_bookmark(session: AsyncSession, bookmark: Bookmark) -> None:
    """Inserts a new bookmark. The same Document twice raises
    `IntegrityError` from the unique constraint."""
    session.add(
        DocumentBookmarkRow(
            id=bookmark.id,
            room_id=bookmark.room_id,
            user_id=bookmark.user_id,
            document_id=bookmark.document_id,
            group_id=bookmark.group_id,
            position=bookmark.position,
            from_master=bookmark.from_master,
            seen_at=bookmark.seen_at,
            created_at=bookmark.created_at,
        )
    )
    await session.flush()


async def update_bookmarks(session: AsyncSession, bookmarks: Iterable[Bookmark]) -> None:
    """Writes the group, position and "Nuovo" state of each bookmark."""
    for bookmark in bookmarks:
        await session.execute(
            update(DocumentBookmarkRow)
            .where(DocumentBookmarkRow.id == bookmark.id)
            .values(
                group_id=bookmark.group_id,
                position=bookmark.position,
                from_master=bookmark.from_master,
                seen_at=bookmark.seen_at,
            )
        )
    await session.flush()


async def set_group_positions(session: AsyncSession, positions: dict[uuid.UUID, int]) -> None:
    """Writes each group's position."""
    for group_id, position in positions.items():
        await session.execute(
            update(BookmarkGroupRow)
            .where(BookmarkGroupRow.id == group_id)
            .values(position=position)
        )
    await session.flush()


async def delete_bookmarks(session: AsyncSession, bookmark_ids: Collection[uuid.UUID]) -> None:
    """Deletes bookmarks by id."""
    if bookmark_ids:
        await session.execute(
            delete(DocumentBookmarkRow).where(DocumentBookmarkRow.id.in_(list(bookmark_ids)))
        )
        await session.flush()


async def mark_seen(
    session: AsyncSession, room_id: uuid.UUID, user_id: uuid.UUID, now: datetime
) -> None:
    """Clears "Nuovo" from every bookmark of the member in the Room."""
    await session.execute(
        update(DocumentBookmarkRow)
        .where(
            DocumentBookmarkRow.room_id == room_id,
            DocumentBookmarkRow.user_id == user_id,
            DocumentBookmarkRow.from_master.is_(True),
            DocumentBookmarkRow.seen_at.is_(None),
        )
        .values(seen_at=now)
    )
    await session.flush()


async def delete_for_member(session: AsyncSession, room_id: uuid.UUID, user_id: uuid.UUID) -> None:
    """Removes the member's bookmarks, groups and "In evidenza" records in
    the Room, when they leave it (Decision 2)."""
    await session.execute(
        delete(DocumentBookmarkRow).where(
            DocumentBookmarkRow.room_id == room_id, DocumentBookmarkRow.user_id == user_id
        )
    )
    await session.execute(
        delete(BookmarkGroupRow).where(
            BookmarkGroupRow.room_id == room_id, BookmarkGroupRow.user_id == user_id
        )
    )
    await session.execute(
        delete(DocumentHighlightRow).where(
            DocumentHighlightRow.room_id == room_id, DocumentHighlightRow.user_id == user_id
        )
    )
    await session.flush()


async def list_highlighted_user_ids(
    session: AsyncSession, document_id: uuid.UUID
) -> set[uuid.UUID]:
    """The Players the Document is in evidence for (Decision 12)."""
    result = await session.execute(
        select(DocumentHighlightRow.user_id).where(DocumentHighlightRow.document_id == document_id)
    )
    return set(result.scalars())


async def add_highlights(
    session: AsyncSession,
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    user_ids: Collection[uuid.UUID],
    created_by: uuid.UUID,
    now: datetime,
) -> None:
    """Records the Document as in evidence for each of `user_ids` not yet
    recorded."""
    existing = await list_highlighted_user_ids(session, document_id)
    for user_id in user_ids:
        if user_id not in existing:
            session.add(
                DocumentHighlightRow(
                    id=uuid.uuid4(),
                    room_id=room_id,
                    document_id=document_id,
                    user_id=user_id,
                    created_by=created_by,
                    created_at=now,
                )
            )
    await session.flush()


async def remove_highlights(
    session: AsyncSession, document_id: uuid.UUID, user_ids: Collection[uuid.UUID]
) -> None:
    """Drops the record for each of `user_ids`."""
    if user_ids:
        await session.execute(
            delete(DocumentHighlightRow).where(
                DocumentHighlightRow.document_id == document_id,
                DocumentHighlightRow.user_id.in_(list(user_ids)),
            )
        )
        await session.flush()


def by_room[T: (Bookmark, BookmarkGroup)](items: Iterable[T]) -> dict[uuid.UUID, list[T]]:
    """Groups bookmarks or groups by their Room."""
    grouped: dict[uuid.UUID, list[T]] = defaultdict(list)
    for item in items:
        grouped[item.room_id].append(item)
    return grouped
