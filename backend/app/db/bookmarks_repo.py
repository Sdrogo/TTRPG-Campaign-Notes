"""Bookmarks of Documents and maps and bookmark groups (tickets #450 and
#467, D-54). Nothing here filters
for a viewer: the routes do, through `app.domain.bookmarks`."""

import uuid
from collections.abc import Collection, Sequence
from datetime import datetime

from sqlalchemy import ColumnElement, delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import BookmarkGroupRow, BookmarkRow, MembershipRow
from app.domain.bookmarks import Bookmark, BookmarkGroup, Place, Target


def _bookmark(row: BookmarkRow) -> Bookmark:
    """Maps a `bookmarks` row to the domain `Bookmark`."""
    return Bookmark(
        id=row.id,
        room_id=row.room_id,
        user_id=row.user_id,
        document_id=row.document_id,
        group_id=row.group_id,
        spotlight=row.spotlight,
        position=row.position,
        spotlighted_at=row.spotlighted_at,
        created_at=row.created_at,
        map_id=row.map_id,
    )


def _group(row: BookmarkGroupRow) -> BookmarkGroup:
    """Maps a `bookmark_groups` row to the domain `BookmarkGroup`."""
    return BookmarkGroup(
        id=row.id, room_id=row.room_id, user_id=row.user_id, name=row.name, position=row.position
    )


async def lock_members(
    session: AsyncSession, room_id: uuid.UUID, user_ids: Collection[uuid.UUID]
) -> set[uuid.UUID]:
    """Row-locks the Memberships of `user_ids` in the Room, in a fixed order,
    until the transaction ends, and says which still exist. Serializes the
    writes to a member's bookmarks (the limit, the positions) with each other
    and with the member leaving."""
    result = await session.execute(
        select(MembershipRow.user_id)
        .where(MembershipRow.room_id == room_id, MembershipRow.user_id.in_(list(user_ids)))
        .order_by(MembershipRow.user_id)
        .with_for_update()
    )
    return set(result.scalars())


async def list_bookmarks(
    session: AsyncSession, room_id: uuid.UUID, user_id: uuid.UUID
) -> list[Bookmark]:
    """Every bookmark the member keeps in the Room, hidden ones included."""
    result = await session.execute(
        select(BookmarkRow).where(BookmarkRow.room_id == room_id, BookmarkRow.user_id == user_id)
    )
    return [_bookmark(row) for row in result.scalars()]


async def list_groups(
    session: AsyncSession, room_id: uuid.UUID, user_id: uuid.UUID
) -> list[BookmarkGroup]:
    """The member's groups in the Room, in order."""
    result = await session.execute(
        select(BookmarkGroupRow)
        .where(BookmarkGroupRow.room_id == room_id, BookmarkGroupRow.user_id == user_id)
        .order_by(BookmarkGroupRow.position, BookmarkGroupRow.id)
    )
    return [_group(row) for row in result.scalars()]


async def insert_bookmark(session: AsyncSession, bookmark: Bookmark) -> None:
    """Stores a new bookmark."""
    session.add(
        BookmarkRow(
            id=bookmark.id,
            room_id=bookmark.room_id,
            user_id=bookmark.user_id,
            document_id=bookmark.document_id,
            map_id=bookmark.map_id,
            group_id=bookmark.group_id,
            spotlight=bookmark.spotlight,
            position=bookmark.position,
            spotlighted_at=bookmark.spotlighted_at,
            created_at=bookmark.created_at,
        )
    )
    await session.flush()


async def delete_bookmark(session: AsyncSession, bookmark_id: uuid.UUID) -> None:
    """Deletes one bookmark."""
    await session.execute(delete(BookmarkRow).where(BookmarkRow.id == bookmark_id))
    await session.flush()


async def place_bookmarks(
    session: AsyncSession, place: Place, positions: Sequence[tuple[uuid.UUID, int]]
) -> None:
    """Puts each bookmark in `place` at its position."""
    for bookmark_id, position in positions:
        await session.execute(
            update(BookmarkRow)
            .where(BookmarkRow.id == bookmark_id)
            .values(group_id=place.group_id, spotlight=place.spotlight, position=position)
        )
    await session.flush()


async def insert_group(session: AsyncSession, group: BookmarkGroup) -> None:
    """Stores a new group."""
    session.add(
        BookmarkGroupRow(
            id=group.id,
            room_id=group.room_id,
            user_id=group.user_id,
            name=group.name,
            position=group.position,
        )
    )
    await session.flush()


async def rename_group(session: AsyncSession, group_id: uuid.UUID, name: str) -> None:
    """Gives a group a new name."""
    await session.execute(
        update(BookmarkGroupRow).where(BookmarkGroupRow.id == group_id).values(name=name)
    )
    await session.flush()


async def order_groups(session: AsyncSession, positions: Sequence[tuple[uuid.UUID, int]]) -> None:
    """Gives each group its new position."""
    for group_id, position in positions:
        await session.execute(
            update(BookmarkGroupRow)
            .where(BookmarkGroupRow.id == group_id)
            .values(position=position)
        )
    await session.flush()


async def delete_group(session: AsyncSession, group_id: uuid.UUID) -> None:
    """Deletes a group. Move its bookmarks out first, so they keep an order
    among the ungrouped ones (the foreign key would only clear `group_id`)."""
    await session.execute(delete(BookmarkGroupRow).where(BookmarkGroupRow.id == group_id))
    await session.flush()


def _target_column(target: Target) -> ColumnElement[bool]:
    """The condition on a bookmark to point to `target`."""
    if target.map_id is not None:
        return BookmarkRow.map_id == target.map_id
    return BookmarkRow.document_id == target.document_id


async def users_with_bookmark(
    session: AsyncSession, target: Target, user_ids: Collection[uuid.UUID]
) -> set[uuid.UUID]:
    """Which of `user_ids` already bookmark the Document or map."""
    result = await session.execute(
        select(BookmarkRow.user_id).where(
            _target_column(target), BookmarkRow.user_id.in_(list(user_ids))
        )
    )
    return set(result.scalars())


async def spotlight_tops(
    session: AsyncSession, room_id: uuid.UUID, user_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, int]:
    """The lowest position in each member's spotlight group, for those whose
    group holds something (hidden bookmarks included)."""
    result = await session.execute(
        select(BookmarkRow.user_id, func.min(BookmarkRow.position))
        .where(
            BookmarkRow.room_id == room_id,
            BookmarkRow.user_id.in_(list(user_ids)),
            BookmarkRow.spotlight.is_(True),
        )
        .group_by(BookmarkRow.user_id)
    )
    return {user_id: position for user_id, position in result.tuples()}


async def insert_spotlights(
    session: AsyncSession,
    room_id: uuid.UUID,
    target: Target,
    positions: dict[uuid.UUID, int],
    now: datetime,
) -> None:
    """Adds the Document or map to each member's spotlight group at their
    position."""
    for user_id, position in positions.items():
        session.add(
            BookmarkRow(
                id=uuid.uuid4(),
                room_id=room_id,
                user_id=user_id,
                document_id=target.document_id,
                map_id=target.map_id,
                group_id=None,
                spotlight=True,
                position=position,
                spotlighted_at=now,
                created_at=now,
            )
        )
    await session.flush()


async def delete_for_member(session: AsyncSession, room_id: uuid.UUID, user_id: uuid.UUID) -> None:
    """Drops the member's bookmarks and groups in the Room, for when they
    leave or are removed (AC16): rejoining starts afresh."""
    await session.execute(
        delete(BookmarkRow).where(BookmarkRow.room_id == room_id, BookmarkRow.user_id == user_id)
    )
    await session.execute(
        delete(BookmarkGroupRow).where(
            BookmarkGroupRow.room_id == room_id, BookmarkGroupRow.user_id == user_id
        )
    )
    await session.flush()


async def list_all_for_user(
    session: AsyncSession, user_id: uuid.UUID
) -> tuple[list[Bookmark], list[BookmarkGroup]]:
    """The user's bookmarks and groups in every Room, for the personal data
    export (FR-A3). Not yet filtered for visibility."""
    bookmarks = await session.execute(select(BookmarkRow).where(BookmarkRow.user_id == user_id))
    groups = await session.execute(
        select(BookmarkGroupRow).where(BookmarkGroupRow.user_id == user_id)
    )
    return [_bookmark(row) for row in bookmarks.scalars()], [_group(r) for r in groups.scalars()]
