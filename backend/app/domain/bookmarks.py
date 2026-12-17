"""Bookmarks and the Master's spotlight (ticket #450, D-54, FR-D17, UC-38).

A bookmark belongs to one member and one Document of a Room, or one free or
geographic map of it (ticket #467; never a Document's mention map). It sits in one
place: the member's fixed "Spotlighted by the Master" group, one of their own
groups (one level, D-54), or in no group. Inside a place the stored
`position` orders it; positions are only compared, never shown, so a hidden
bookmark leaves no gap a member could count.

A bookmark whose Document or map the member can't see now stays stored with
its place and position, and is left out of everything they read (Invariant
1, VR-07): it comes back by itself once they see it again."""

import uuid
from collections.abc import Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime

from app.domain.errors import DomainError
from app.domain.models import AuditLogEntry, Document, Membership, RoomRole
from app.domain.relationship_maps import RelationshipMap, is_map_visible
from app.domain.visibility import is_document_visible

# Decided with the product owner on #450: enough for any campaign, and it
# keeps the list usable and its queries bounded. Counted among the bookmarks
# the member sees, so the limit can't hint at hidden ones.
MAX_BOOKMARKS = 200
# Not set by the ticket: a bound on rows, well above what a list shows.
MAX_GROUPS = 50
MAX_GROUP_NAME_LENGTH = 60

# The AuditLog actions of a spotlight (#450 AC11, #467 AC4).
SPOTLIGHT_ACTION = "document_spotlighted"
MAP_SPOTLIGHT_ACTION = "map_spotlighted"


@dataclass(frozen=True)
class Place:
    """Where a bookmark sits: the spotlight group, one of the member's groups
    (`group_id`), or no group (both empty)."""

    group_id: uuid.UUID | None
    spotlight: bool


SPOTLIGHT = Place(None, True)
UNGROUPED = Place(None, False)


@dataclass(frozen=True)
class BookmarkGroup:
    """A member's own group of bookmarks in one Room: a name and a position."""

    id: uuid.UUID
    room_id: uuid.UUID
    user_id: uuid.UUID
    name: str
    position: int


@dataclass(frozen=True)
class Bookmark:
    """A member's bookmark of a Document (`document_id`) or of a map
    (`map_id`), exactly one of the two. `spotlighted_at` is when a Master's
    spotlight added it (None for one the member added); it stays when the
    member moves the bookmark out of the spotlight group."""

    id: uuid.UUID
    room_id: uuid.UUID
    user_id: uuid.UUID
    document_id: uuid.UUID | None
    group_id: uuid.UUID | None
    spotlight: bool
    position: int
    spotlighted_at: datetime | None
    created_at: datetime
    map_id: uuid.UUID | None = None


@dataclass(frozen=True)
class Target:
    """What a bookmark points to: a Document (`document_id`) or a map
    (`map_id`), exactly one of the two."""

    document_id: uuid.UUID | None = None
    map_id: uuid.UUID | None = None


def target_of(bookmark: Bookmark) -> Target:
    """What the bookmark points to."""
    return Target(bookmark.document_id, bookmark.map_id)


class BookmarkLimitError(DomainError):
    """The member already has `MAX_BOOKMARKS` bookmarks they see in the Room."""


class GroupLimitError(DomainError):
    """The member already has `MAX_GROUPS` groups in the Room."""


class GroupNameError(DomainError):
    """A group name that is blank or too long."""


class GroupOrderError(DomainError):
    """A new order of the groups that doesn't name each of them once."""


class NotSpotlightedError(DomainError):
    """Only a bookmark already in the spotlight group can be placed there: the
    group holds what the Master pointed to, not the member's own picks."""


class OnlyMasterSpotlightsError(DomainError):
    """A spotlight asked for by someone who isn't a Master of the Room (AC6)."""


class SpotlightTargetError(DomainError):
    """A spotlight for nobody, or for someone who isn't a Player of the
    Room."""


def _is_map_shown(
    bookmark: Bookmark,
    maps: Mapping[uuid.UUID, RelationshipMap],
    map_grants: Mapping[uuid.UUID, Collection[uuid.UUID]],
    viewer_user_id: uuid.UUID,
    viewer_role: RoomRole,
) -> bool:
    """Whether the viewer sees the bookmark's map now: of the bookmark's
    Room, not a mention map (D-31: reached through its Document only), and
    visible to them (Decision 3 of spec 28_1)."""
    relationship_map = maps.get(bookmark.map_id) if bookmark.map_id is not None else None
    if (
        relationship_map is None
        or relationship_map.room_id != bookmark.room_id
        or relationship_map.source_document_id is not None
    ):
        return False
    return is_map_visible(
        relationship_map, viewer_user_id, viewer_role, map_grants.get(relationship_map.id, ())
    )


def visible_bookmarks(
    bookmarks: Iterable[Bookmark],
    documents: Mapping[uuid.UUID, Document],
    owners: Mapping[uuid.UUID, Collection[uuid.UUID]],
    grants: Mapping[uuid.UUID, Collection[uuid.UUID]],
    viewer_user_id: uuid.UUID,
    viewer_role: RoomRole,
    maps: Mapping[uuid.UUID, RelationshipMap] | None = None,
    map_grants: Mapping[uuid.UUID, Collection[uuid.UUID]] | None = None,
) -> list[Bookmark]:
    """The bookmarks whose Document or map the viewer sees now (Invariant 1,
    VR-07, AC12; #467 AC5): every other one is left out, not counted and not
    hinted at. A Document or map missing from `documents` / `maps`, or of
    another Room, counts as hidden, and so does a mention map."""
    shown = []
    for bookmark in bookmarks:
        if bookmark.map_id is not None:
            if _is_map_shown(bookmark, maps or {}, map_grants or {}, viewer_user_id, viewer_role):
                shown.append(bookmark)
            continue
        document = documents.get(bookmark.document_id) if bookmark.document_id else None
        if document is None or document.room_id != bookmark.room_id:
            continue
        if is_document_visible(
            document,
            viewer_user_id,
            viewer_role,
            owners.get(document.id, ()),
            grants.get(document.id, ()),
        ):
            shown.append(bookmark)
    return shown


def place_of(bookmark: Bookmark) -> Place:
    """The place a bookmark sits in."""
    return Place(bookmark.group_id, bookmark.spotlight)


def _key(bookmark: Bookmark) -> tuple[int, datetime, str]:
    """Order inside a place: position, then creation, then id, so ties come
    back the same way every time."""
    return (bookmark.position, bookmark.created_at, str(bookmark.id))


def in_group_order(groups: Iterable[BookmarkGroup]) -> list[BookmarkGroup]:
    """Groups Room by Room, each Room's in the member's order."""
    return sorted(groups, key=lambda g: (str(g.room_id), g.position, str(g.id)))


def in_display_order(
    bookmarks: Iterable[Bookmark], groups: Iterable[BookmarkGroup]
) -> list[Bookmark]:
    """The list as the member reads it: the spotlight group first, then their
    groups in order, then the bookmarks in no group (the design's order). A
    bookmark of a group that is gone counts as in no group. Bookmarks of
    several Rooms (the personal data export) come Room by Room."""
    group_rank = {group.id: rank for rank, group in enumerate(in_group_order(groups))}
    ungrouped_rank = len(group_rank)

    def rank(bookmark: Bookmark) -> int:
        if bookmark.spotlight:
            return -1
        if bookmark.group_id is None:
            return ungrouped_rank
        return group_rank.get(bookmark.group_id, ungrouped_rank)

    return sorted(bookmarks, key=lambda b: (str(b.room_id), rank(b), *_key(b)))


def end_position(in_place: Iterable[Bookmark]) -> int:
    """A position after every bookmark of a place (where a new one goes)."""
    return max((b.position for b in in_place), default=-1) + 1


def top_position(lowest: int | None) -> int:
    """A position before `lowest`, the first of a place (None when the place
    is empty): a spotlight goes on top, so the spotlight group shows the
    newest first until the member reorders it (decided on #450)."""
    return 0 if lowest is None else lowest - 1


def ensure_place_allowed(bookmark: Bookmark, target: Place) -> None:
    """Refuses to put a bookmark into the spotlight group unless it is already
    there (a reorder inside the group)."""
    if target.spotlight and not bookmark.spotlight:
        raise NotSpotlightedError("errors.bookmark.notSpotlighted")


def move_into(
    in_place: Sequence[Bookmark], moved: Bookmark, before_id: uuid.UUID | None
) -> list[tuple[uuid.UUID, int]]:
    """The new positions of every bookmark of the target place once `moved`
    is in it, just before `before_id` (or last when None). `in_place` holds
    every stored bookmark of that place, the hidden ones included, so they
    keep their order among the others (AC14); it may hold `moved` itself.
    `before_id` must be one of them (the caller checks)."""
    others = sorted((b for b in in_place if b.id != moved.id), key=_key)
    ids = [b.id for b in others]
    index = len(ids) if before_id is None else ids.index(before_id)
    ids.insert(index, moved.id)
    return [(bookmark_id, position) for position, bookmark_id in enumerate(ids)]


def clean_group_name(name: str) -> str:
    """The name trimmed; 422 when blank or longer than the limit."""
    cleaned = name.strip()
    if not cleaned:
        raise GroupNameError("errors.bookmark.groupNameRequired")
    if len(cleaned) > MAX_GROUP_NAME_LENGTH:
        raise GroupNameError("errors.bookmark.groupNameTooLong", max=MAX_GROUP_NAME_LENGTH)
    return cleaned


def group_order(
    groups: Collection[BookmarkGroup], ids: Sequence[uuid.UUID]
) -> list[tuple[uuid.UUID, int]]:
    """The groups' new positions; `ids` must name each group once."""
    if len(ids) != len(set(ids)) or set(ids) != {group.id for group in groups}:
        raise GroupOrderError("errors.bookmark.groupOrder")
    return [(group_id, position) for position, group_id in enumerate(ids)]


def ensure_can_add(visible_count: int) -> None:
    """Refuses a bookmark beyond the limit; `visible_count` counts only the
    bookmarks the member sees, so the answer says nothing of hidden ones."""
    if visible_count >= MAX_BOOKMARKS:
        raise BookmarkLimitError("errors.bookmark.tooMany", max=MAX_BOOKMARKS)


def ensure_can_add_group(count: int) -> None:
    """Refuses a group beyond the limit."""
    if count >= MAX_GROUPS:
        raise GroupLimitError("errors.bookmark.tooManyGroups", max=MAX_GROUPS)


def is_new(bookmark: Bookmark, last_read_at: datetime | None) -> bool:
    """The design's "new" dot: a spotlight the member hasn't opened the
    Document since (spec 19b's last visit). Their own bookmarks never are,
    nor a map's: no visit of a map is recorded (#467), so its dot could
    never go away."""
    if bookmark.spotlighted_at is None or bookmark.map_id is not None:
        return False
    return last_read_at is None or last_read_at < bookmark.spotlighted_at


def ensure_can_spotlight(actor: Membership) -> None:
    """Only a Master of the Room spotlights a Document or a map (AC6, 403)."""
    if actor.role != RoomRole.MASTER:
        raise OnlyMasterSpotlightsError("errors.bookmark.onlyMaster")


def spotlight_targets(
    memberships: Collection[Membership],
    actor: Membership,
    chosen: Sequence[uuid.UUID] | None,
) -> list[uuid.UUID]:
    """The Players a spotlight reaches (AC6): every Player of the Room when
    `chosen` is None, else the chosen ones, each of whom must be a Player of
    the Room. Only a Master spotlights (403); nobody to reach is refused
    (422)."""
    ensure_can_spotlight(actor)
    players = {m.user_id for m in memberships if m.role == RoomRole.PLAYER}
    targets = players if chosen is None else set(chosen)
    if not targets or not targets <= players:
        raise SpotlightTargetError("errors.bookmark.spotlightTargets")
    return sorted(targets)


def spotlight_audit_entry(
    room_id: uuid.UUID,
    actor_user_id: uuid.UUID,
    document_id: uuid.UUID,
    user_ids: Collection[uuid.UUID],
) -> AuditLogEntry:
    """The AuditLog row of a spotlight (AC11): who, which Document, for whom.
    Written whether or not each Player already had the bookmark, since what
    they did with it is theirs (AC10)."""
    return _spotlight_entry(
        room_id, actor_user_id, SPOTLIGHT_ACTION, "document_id", document_id, user_ids
    )


def map_spotlight_audit_entry(
    room_id: uuid.UUID,
    actor_user_id: uuid.UUID,
    map_id: uuid.UUID,
    user_ids: Collection[uuid.UUID],
) -> AuditLogEntry:
    """The AuditLog row of a map's spotlight (#467 AC4), as a Document's."""
    return _spotlight_entry(
        room_id, actor_user_id, MAP_SPOTLIGHT_ACTION, "map_id", map_id, user_ids
    )


def _spotlight_entry(
    room_id: uuid.UUID,
    actor_user_id: uuid.UUID,
    action: str,
    key: str,
    target_id: uuid.UUID,
    user_ids: Collection[uuid.UUID],
) -> AuditLogEntry:
    """A spotlight's AuditLog row: who, what (`key`: its id), for whom."""
    return AuditLogEntry(
        id=uuid.uuid4(),
        room_id=room_id,
        actor_user_id=actor_user_id,
        target_user_id=None,
        action=action,
        details={
            key: str(target_id),
            "user_ids": sorted(str(user_id) for user_id in user_ids),
        },
    )
