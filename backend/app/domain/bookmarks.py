"""Document bookmarks (ticket 90): a member's personal, ordered list of
Documents in a Room, with named groups, and the Master's "In evidenza"
(Decision 12) that files a Document into a Player's special group. The rules
here are plain data in, plain data out; the routes in `app/api/bookmarks.py`
read and write the rows and apply the visibility filter first (Decision 2:
a bookmark on a Document the member can't see is left out of every answer,
never deleted)."""

import uuid
from collections.abc import Collection, Iterable, Sequence
from dataclasses import dataclass, replace
from datetime import datetime
from enum import StrEnum

from app.domain.errors import DomainError
from app.domain.models import Membership, RoomRole
from app.domain.relationship_maps import MapColor

# Decision 8 (Q6, answered): per user and Room. The "In evidenza dal Master"
# group does not count towards the groups.
MAX_BOOKMARKS = 200
MAX_GROUPS = 30
MAX_GROUP_NAME_LENGTH = 60


class GroupKind(StrEnum):
    """A group the member made, or their one "In evidenza dal Master" group
    (Decision 12), which they can fold and move but not rename or delete."""

    CUSTOM = "custom"
    MASTER = "master"


@dataclass(frozen=True)
class BookmarkGroup:
    """A named group of one member's bookmarks in one Room (Decision 6)."""

    id: uuid.UUID
    room_id: uuid.UUID
    user_id: uuid.UUID
    name: str
    color: MapColor | None
    position: int
    collapsed: bool
    kind: GroupKind
    created_at: datetime


@dataclass(frozen=True)
class Bookmark:
    """One member's bookmark on a Document, in a group or among the
    ungrouped (`group_id` None), at `position` inside that container.
    `from_master` with no `seen_at` is a "Nuovo" one the Master put in
    evidence (Decision 12)."""

    id: uuid.UUID
    room_id: uuid.UUID
    user_id: uuid.UUID
    document_id: uuid.UUID
    group_id: uuid.UUID | None
    position: int
    from_master: bool
    seen_at: datetime | None
    created_at: datetime

    @property
    def is_new(self) -> bool:
        """Put in evidence by the Master and not yet seen in the panel."""
        return self.from_master and self.seen_at is None


class GroupNameRequiredError(DomainError):
    """A group needs a name (Decision 6)."""


class GroupNameTooLongError(DomainError):
    """A group name longer than `MAX_GROUP_NAME_LENGTH`."""


class DuplicateGroupNameError(DomainError):
    """Another group of the member in this Room has the name, ignoring case."""


class TooManyGroupsError(DomainError):
    """Past `MAX_GROUPS` groups in the Room (Decision 8)."""


class TooManyBookmarksError(DomainError):
    """Past `MAX_BOOKMARKS` bookmarks in the Room (Decision 8)."""


class AlreadyBookmarkedError(DomainError):
    """The member already bookmarked this Document."""


class UnknownGroupError(DomainError):
    """A group id that isn't one of the member's groups in this Room."""


class MasterGroupFixedError(DomainError):
    """The "In evidenza dal Master" group can't be renamed, colored or
    deleted (Decision 12)."""


class InvalidLayoutError(DomainError):
    """A layout that doesn't list each group and each visible bookmark
    exactly once (Design, `PUT .../bookmarks/layout`)."""


class NotHighlighterError(DomainError):
    """Only the Master puts a Document in evidence (Decision 12)."""


class InvalidHighlightTargetError(DomainError):
    """A named user who isn't a Player of the Room or doesn't see the
    Document (Decision 12)."""


def clean_group_name(name: str) -> str:
    """The name trimmed; refused when blank or too long."""
    cleaned = name.strip()
    if not cleaned:
        raise GroupNameRequiredError("errors.bookmarks.groupNameRequired")
    if len(cleaned) > MAX_GROUP_NAME_LENGTH:
        raise GroupNameTooLongError("errors.bookmarks.groupNameTooLong", max=MAX_GROUP_NAME_LENGTH)
    return cleaned


def _ensure_name_free(
    name: str, groups: Iterable[BookmarkGroup], except_id: uuid.UUID | None = None
) -> None:
    """409 material: another of the member's groups already has the name,
    compared without case (Decision 6)."""
    wanted = name.casefold()
    for group in groups:
        if group.id != except_id and group.kind == GroupKind.CUSTOM:
            if group.name.casefold() == wanted:
                raise DuplicateGroupNameError("errors.bookmarks.duplicateGroupName")


def plan_new_group(
    group_id: uuid.UUID,
    room_id: uuid.UUID,
    user_id: uuid.UUID,
    name: str,
    color: MapColor | None,
    groups: Sequence[BookmarkGroup],
    now: datetime,
) -> BookmarkGroup:
    """A new group of the member, after their others. Refused past
    `MAX_GROUPS` (the master group not counted) or for a name taken."""
    if sum(1 for g in groups if g.kind == GroupKind.CUSTOM) >= MAX_GROUPS:
        raise TooManyGroupsError("errors.bookmarks.tooManyGroups", max=MAX_GROUPS)
    cleaned = clean_group_name(name)
    _ensure_name_free(cleaned, groups)
    return BookmarkGroup(
        id=group_id,
        room_id=room_id,
        user_id=user_id,
        name=cleaned,
        color=color,
        position=max((g.position for g in groups), default=-1) + 1,
        collapsed=False,
        kind=GroupKind.CUSTOM,
        created_at=now,
    )


# Tells "leave the color as it is" apart from "remove the color" (None).
KEEP: object = object()


def plan_group_edit(
    group: BookmarkGroup,
    groups: Sequence[BookmarkGroup],
    *,
    name: str | None = None,
    color: MapColor | None | object = KEEP,
    collapsed: bool | None = None,
) -> BookmarkGroup:
    """The group with the fields sent changed. The master group only folds:
    a new name or color is refused (Decision 12)."""
    edited = group
    if group.kind == GroupKind.MASTER and (name is not None or color is not KEEP):
        raise MasterGroupFixedError("errors.bookmarks.masterGroupFixed")
    if name is not None:
        cleaned = clean_group_name(name)
        _ensure_name_free(cleaned, groups, except_id=group.id)
        edited = replace(edited, name=cleaned)
    if color is not KEEP:
        edited = replace(edited, color=color if isinstance(color, MapColor) else None)
    if collapsed is not None:
        edited = replace(edited, collapsed=collapsed)
    return edited


@dataclass(frozen=True)
class GroupDeletion:
    """What deleting a group does to its bookmarks: removed with it, or moved
    to the end of the ungrouped ones in their order."""

    removed_bookmark_ids: list[uuid.UUID]
    moved: list[Bookmark]


def plan_group_deletion(
    group: BookmarkGroup, bookmarks: Sequence[Bookmark], remove_bookmarks: bool
) -> GroupDeletion:
    """Deleting a group (Decision 6): its bookmarks go to "Nessun gruppo" by
    default, after the ones already there, or are removed with it. Hidden
    bookmarks follow the same choice (the member deletes the whole group).
    The master group is refused."""
    if group.kind == GroupKind.MASTER:
        raise MasterGroupFixedError("errors.bookmarks.masterGroupFixed")
    inside = sorted((b for b in bookmarks if b.group_id == group.id), key=lambda b: b.position)
    if remove_bookmarks:
        return GroupDeletion(removed_bookmark_ids=[b.id for b in inside], moved=[])
    start = max((b.position for b in bookmarks if b.group_id is None), default=-1) + 1
    return GroupDeletion(
        removed_bookmark_ids=[],
        moved=[replace(b, group_id=None, position=start + index) for index, b in enumerate(inside)],
    )


def plan_new_bookmark(
    bookmark_id: uuid.UUID,
    room_id: uuid.UUID,
    user_id: uuid.UUID,
    document_id: uuid.UUID,
    group_id: uuid.UUID | None,
    bookmarks: Sequence[Bookmark],
    groups: Sequence[BookmarkGroup],
    visible_count: int,
    now: datetime,
) -> Bookmark:
    """A bookmark at the end of its group (or of the ungrouped ones).
    `visible_count` is how many of the member's bookmarks they see now: the
    cap counts only those, so a 409 can't hint at hidden Documents
    (Decision 2). Refused for a Document already bookmarked or a group not
    theirs."""
    if any(b.document_id == document_id for b in bookmarks):
        raise AlreadyBookmarkedError("errors.bookmarks.alreadyBookmarked")
    if visible_count >= MAX_BOOKMARKS:
        raise TooManyBookmarksError("errors.bookmarks.tooManyBookmarks", max=MAX_BOOKMARKS)
    if group_id is not None and group_id not in {g.id for g in groups}:
        raise UnknownGroupError("errors.bookmarks.unknownGroup")
    position = max((b.position for b in bookmarks if b.group_id == group_id), default=-1) + 1
    return Bookmark(
        id=bookmark_id,
        room_id=room_id,
        user_id=user_id,
        document_id=document_id,
        group_id=group_id,
        position=position,
        from_master=False,
        seen_at=None,
        created_at=now,
    )


@dataclass(frozen=True)
class Layout:
    """A whole new arrangement: each group's position, and each bookmark's
    group and position (hidden ones included, in their kept slot)."""

    group_positions: dict[uuid.UUID, int]
    bookmarks: list[Bookmark]


def _deal(
    current: Sequence[Bookmark], visible_ids: Collection[uuid.UUID], requested: Sequence[uuid.UUID]
) -> list[uuid.UUID]:
    """One container's new order: a hidden bookmark keeps its slot, the
    requested ones fill the other slots in order and the rest go at the end
    (as `plan_note_order`, but a container can gain or lose bookmarks)."""
    pending = iter(requested)
    order: list[uuid.UUID] = []
    for bookmark in current:
        if bookmark.id not in visible_ids:
            order.append(bookmark.id)
            continue
        following = next(pending, None)
        if following is not None:
            order.append(following)
    order.extend(pending)
    return order


def plan_layout(
    groups: Sequence[BookmarkGroup],
    bookmarks: Sequence[Bookmark],
    visible_ids: Collection[uuid.UUID],
    requested_groups: Sequence[tuple[uuid.UUID, Sequence[uuid.UUID]]],
    requested_ungrouped: Sequence[uuid.UUID],
) -> Layout:
    """The member's new order and grouping, from the one they arranged among
    what they see. The request must name every group once, in its new order,
    and every visible bookmark once; a hidden bookmark is never named, keeps
    its group and its slot, and so is neither needed nor revealed
    (Decision 2, Design `PUT .../layout`)."""
    group_ids = [group_id for group_id, _ in requested_groups]
    if len(group_ids) != len(set(group_ids)) or set(group_ids) != {g.id for g in groups}:
        raise InvalidLayoutError("errors.bookmarks.invalidLayout")
    named = [b for _, ids in requested_groups for b in ids] + list(requested_ungrouped)
    visible = {b.id for b in bookmarks if b.id in visible_ids}
    if len(named) != len(set(named)) or set(named) != visible:
        raise InvalidLayoutError("errors.bookmarks.invalidLayout")

    by_id = {b.id: b for b in bookmarks}
    containers: list[tuple[uuid.UUID | None, Sequence[uuid.UUID]]] = [
        (None, requested_ungrouped),
        *requested_groups,
    ]
    placed: list[Bookmark] = []
    for group_id, requested in containers:
        current = sorted((b for b in bookmarks if b.group_id == group_id), key=lambda b: b.position)
        for position, bookmark_id in enumerate(_deal(current, visible, requested)):
            placed.append(replace(by_id[bookmark_id], group_id=group_id, position=position))
    return Layout(
        group_positions={group_id: index for index, group_id in enumerate(group_ids)},
        bookmarks=placed,
    )


def ensure_can_highlight(membership: Membership) -> None:
    """Only the Master puts a Document in evidence, not an Administrator who
    isn't the Master (Decision 12)."""
    if membership.role != RoomRole.MASTER:
        raise NotHighlighterError("errors.bookmarks.notHighlighter")


def highlight_audience(
    requested: Collection[uuid.UUID] | None,
    player_ids: Collection[uuid.UUID],
    seeing_ids: Collection[uuid.UUID],
) -> list[uuid.UUID]:
    """Who a "Metti in evidenza" reaches: `None` is "Tutti i giocatori", the
    Players who see the Document now; named users must each be a Player who
    sees it (Decision 12)."""
    eligible = set(player_ids) & set(seeing_ids)
    if requested is None:
        return sorted(eligible)
    if not set(requested) <= eligible:
        raise InvalidHighlightTargetError("errors.bookmarks.invalidHighlightTarget")
    return sorted(set(requested))


@dataclass(frozen=True)
class HighlightPlan:
    """What a "Metti in evidenza" writes for one Player: their master group
    when it doesn't exist yet, and either a new bookmark in it or their
    existing bookmark marked "Nuovo" again (nothing moves)."""

    new_group: BookmarkGroup | None
    new_bookmark: Bookmark | None
    renewed: Bookmark | None


def plan_highlight(
    room_id: uuid.UUID,
    player_id: uuid.UUID,
    document_id: uuid.UUID,
    groups: Sequence[BookmarkGroup],
    bookmarks: Sequence[Bookmark],
    new_group_id: uuid.UUID,
    new_bookmark_id: uuid.UUID,
    now: datetime,
) -> HighlightPlan:
    """Decision 12 for one Player: a bookmark at the top of their "In
    evidenza dal Master" group (made at the top of their groups the first
    time), marked "Nuovo". Already bookmarked: it stays where they put it and
    only gets "Nuovo". Not limited by `MAX_BOOKMARKS`, which is for the
    member's own bookmarks."""
    existing = next((b for b in bookmarks if b.document_id == document_id), None)
    if existing is not None:
        return HighlightPlan(
            new_group=None,
            new_bookmark=None,
            renewed=replace(existing, from_master=True, seen_at=None),
        )
    group = next((g for g in groups if g.kind == GroupKind.MASTER), None)
    new_group = None
    if group is None:
        group = new_group = BookmarkGroup(
            id=new_group_id,
            room_id=room_id,
            user_id=player_id,
            name="",
            color=None,
            position=min((g.position for g in groups), default=0) - 1,
            collapsed=False,
            kind=GroupKind.MASTER,
            created_at=now,
        )
    top = min((b.position for b in bookmarks if b.group_id == group.id), default=0) - 1
    return HighlightPlan(
        new_group=new_group,
        new_bookmark=Bookmark(
            id=new_bookmark_id,
            room_id=room_id,
            user_id=player_id,
            document_id=document_id,
            group_id=group.id,
            position=top,
            from_master=True,
            seen_at=None,
            created_at=now,
        ),
        renewed=None,
    )


def bookmark_left_by_unhighlight(
    document_id: uuid.UUID, groups: Sequence[BookmarkGroup], bookmarks: Sequence[Bookmark]
) -> uuid.UUID | None:
    """ "Togli evidenza" for one Player: the id of their bookmark to remove,
    only while it is still in their master group; one they filed elsewhere
    is now their choice and stays (Decision 12)."""
    master = {g.id for g in groups if g.kind == GroupKind.MASTER}
    for bookmark in bookmarks:
        if bookmark.document_id == document_id and bookmark.group_id in master:
            return bookmark.id
    return None
