"""Bookmarks and the Master's spotlight (ticket #450, D-54): the rules that
need no database - which bookmarks a member sees, where a move puts one, the
order of the list, who a spotlight reaches, and the limits; then the same
for maps (ticket #467)."""

import uuid
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from app.domain.bookmarks import (
    MAP_SPOTLIGHT_ACTION,
    MAX_BOOKMARKS,
    MAX_GROUP_NAME_LENGTH,
    MAX_GROUPS,
    SPOTLIGHT,
    SPOTLIGHT_ACTION,
    UNGROUPED,
    Bookmark,
    BookmarkGroup,
    BookmarkLimitError,
    GroupLimitError,
    GroupNameError,
    GroupOrderError,
    NotSpotlightedError,
    OnlyMasterSpotlightsError,
    Place,
    SpotlightTargetError,
    Target,
    clean_group_name,
    end_position,
    ensure_can_add,
    ensure_can_add_group,
    ensure_place_allowed,
    group_order,
    in_display_order,
    in_group_order,
    is_new,
    map_spotlight_audit_entry,
    move_into,
    place_of,
    spotlight_audit_entry,
    spotlight_targets,
    target_of,
    top_position,
    visible_bookmarks,
)
from app.domain.models import Document, DocumentVisibility, Membership, RoomRole
from app.domain.relationship_maps import RelationshipMap

ROOM = uuid.uuid4()
MASTER = uuid.uuid4()
PLAYER = uuid.uuid4()
OTHER_PLAYER = uuid.uuid4()
T0 = datetime(2026, 12, 14, 12, 0, tzinfo=UTC)


def _document(visibility: DocumentVisibility, room_id: uuid.UUID = ROOM) -> Document:
    return Document(
        id=uuid.uuid4(),
        room_id=room_id,
        name="Strahd",
        description="",
        visibility=visibility,
        created_by=MASTER,
    )


def _bookmark(
    document_id: uuid.UUID | None = None,
    *,
    group_id: uuid.UUID | None = None,
    spotlight: bool = False,
    position: int = 0,
    spotlighted_at: datetime | None = None,
    created_at: datetime = T0,
) -> Bookmark:
    return Bookmark(
        id=uuid.uuid4(),
        room_id=ROOM,
        user_id=PLAYER,
        document_id=document_id or uuid.uuid4(),
        group_id=group_id,
        spotlight=spotlight,
        position=position,
        spotlighted_at=spotlighted_at,
        created_at=created_at,
    )


def _group(position: int, name: str = "Barovia") -> BookmarkGroup:
    return BookmarkGroup(
        id=uuid.uuid4(), room_id=ROOM, user_id=PLAYER, name=name, position=position
    )


def _membership(user_id: uuid.UUID, role: RoomRole) -> Membership:
    return Membership(id=uuid.uuid4(), room_id=ROOM, user_id=user_id, role=role, is_admin=False)


# --- Visibility (AC12-AC15, VR-07) --------------------------------------------


def test_a_player_sees_only_bookmarks_of_documents_they_see() -> None:
    shown = _document(DocumentVisibility.ROOM)
    master_only = _document(DocumentVisibility.MASTER)
    private = _document(DocumentVisibility.PRIVATE)
    selective = _document(DocumentVisibility.SELECTIVE)
    granted = _document(DocumentVisibility.SELECTIVE)
    documents = {d.id: d for d in (shown, master_only, private, selective, granted)}
    bookmarks = [_bookmark(d.id) for d in documents.values()]
    owners: dict[uuid.UUID, list[uuid.UUID]] = {d.id: [] for d in documents.values()}
    grants: dict[uuid.UUID, list[uuid.UUID]] = {d.id: [] for d in documents.values()}
    grants[selective.id] = [OTHER_PLAYER]
    grants[granted.id] = [PLAYER]

    seen = visible_bookmarks(bookmarks, documents, owners, grants, PLAYER, RoomRole.PLAYER)

    assert {b.document_id for b in seen} == {shown.id, granted.id}


def test_the_master_sees_every_bookmark_of_theirs() -> None:
    documents = {
        d.id: d
        for d in (_document(DocumentVisibility.MASTER), _document(DocumentVisibility.PRIVATE))
    }
    bookmarks = [_bookmark(d) for d in documents]
    empty: dict[uuid.UUID, list[uuid.UUID]] = {d: [] for d in documents}

    assert visible_bookmarks(bookmarks, documents, empty, empty, MASTER, RoomRole.MASTER) == (
        bookmarks
    )


def test_an_owner_sees_their_private_document() -> None:
    private = _document(DocumentVisibility.PRIVATE)
    bookmark = _bookmark(private.id)

    seen = visible_bookmarks(
        [bookmark], {private.id: private}, {private.id: [PLAYER]}, {}, PLAYER, RoomRole.PLAYER
    )

    assert seen == [bookmark]


def test_a_bookmark_of_a_missing_or_foreign_document_is_left_out() -> None:
    foreign = _document(DocumentVisibility.ROOM, room_id=uuid.uuid4())
    bookmarks = [_bookmark(foreign.id), _bookmark()]

    seen = visible_bookmarks(
        bookmarks,
        {foreign.id: foreign},
        {foreign.id: []},
        {foreign.id: []},
        PLAYER,
        RoomRole.MASTER,
    )

    assert seen == []


# --- Places and order ---------------------------------------------------------


def test_place_of_a_bookmark() -> None:
    group_id = uuid.uuid4()
    assert place_of(_bookmark(spotlight=True)) == SPOTLIGHT
    assert place_of(_bookmark(group_id=group_id)) == Place(group_id, False)
    assert place_of(_bookmark()) == UNGROUPED


def test_display_order_spotlight_then_groups_then_ungrouped() -> None:
    first, second = _group(0, "A"), _group(1, "B")
    loose = _bookmark(position=0)
    in_second = _bookmark(group_id=second.id, position=0)
    in_first_late = _bookmark(group_id=first.id, position=5)
    in_first_early = _bookmark(group_id=first.id, position=2)
    spotlighted = _bookmark(spotlight=True, position=9)
    # A tie on position falls back to creation, then id, so the order is
    # stable whatever the database returns.
    tie_later = _bookmark(position=3, created_at=T0 + timedelta(seconds=1))
    tie_earlier = _bookmark(position=3, created_at=T0)

    ordered = in_display_order(
        [loose, in_second, tie_later, in_first_late, spotlighted, tie_earlier, in_first_early],
        [second, first],
    )

    assert ordered == [
        spotlighted,
        in_first_early,
        in_first_late,
        in_second,
        loose,
        tie_earlier,
        tie_later,
    ]


def test_several_rooms_come_room_by_room() -> None:
    other_room = uuid.uuid4()
    here = _bookmark(position=5)
    there = Bookmark(**{**here.__dict__, "id": uuid.uuid4(), "room_id": other_room, "position": 0})
    group_here = _group(1, "Qui")
    group_there = BookmarkGroup(
        id=uuid.uuid4(), room_id=other_room, user_id=PLAYER, name="Li", position=0
    )

    first, second = sorted([ROOM, other_room], key=str)
    by_room = {ROOM: here, other_room: there}
    assert in_display_order([here, there], []) == [by_room[first], by_room[second]]
    groups_by_room = {ROOM: group_here, other_room: group_there}
    assert in_group_order([group_here, group_there]) == [
        groups_by_room[first],
        groups_by_room[second],
    ]


def test_a_bookmark_of_an_unknown_group_counts_as_ungrouped() -> None:
    stray = _bookmark(group_id=uuid.uuid4(), position=1)
    loose = _bookmark(position=0)
    assert in_display_order([stray, loose], []) == [loose, stray]


def test_end_and_top_positions() -> None:
    assert end_position([]) == 0
    assert top_position(None) == 0
    assert end_position([_bookmark(position=4), _bookmark(position=-2)]) == 5
    assert top_position(-2) == -3


def test_move_inserts_before_the_named_bookmark_and_renumbers_the_place() -> None:
    a, b, c = _bookmark(position=0), _bookmark(position=1), _bookmark(position=2)
    moved = _bookmark(spotlight=True, position=0)

    assert move_into([c, a, b], moved, before_id=b.id) == [
        (a.id, 0),
        (moved.id, 1),
        (b.id, 2),
        (c.id, 3),
    ]


def test_move_without_before_goes_last() -> None:
    a, b = _bookmark(position=0), _bookmark(position=1)
    moved = _bookmark(position=7, group_id=uuid.uuid4())

    assert move_into([a, b], moved, before_id=None) == [(a.id, 0), (b.id, 1), (moved.id, 2)]


def test_move_within_its_own_place() -> None:
    a, b, c = _bookmark(position=0), _bookmark(position=1), _bookmark(position=2)

    # c moves up above a; the list it is in may still hold c itself.
    assert move_into([a, b, c], c, before_id=a.id) == [(c.id, 0), (a.id, 1), (b.id, 2)]
    # a moves down to the end.
    assert move_into([a, b, c], a, before_id=None) == [(b.id, 0), (c.id, 1), (a.id, 2)]


def test_move_keeps_hidden_bookmarks_in_their_place() -> None:
    # The place holds a bookmark the member can't see (hidden): it is moved
    # around like the others, never dropped, so it is back where it was
    # once visible again (AC14).
    shown, hidden, last = _bookmark(position=0), _bookmark(position=1), _bookmark(position=2)
    moved = _bookmark(group_id=uuid.uuid4())

    assert move_into([shown, hidden, last], moved, before_id=last.id) == [
        (shown.id, 0),
        (hidden.id, 1),
        (moved.id, 2),
        (last.id, 3),
    ]


def test_only_a_spotlighted_bookmark_goes_back_into_the_spotlight_group() -> None:
    ensure_place_allowed(_bookmark(spotlight=True), SPOTLIGHT)
    ensure_place_allowed(_bookmark(), UNGROUPED)
    with pytest.raises(NotSpotlightedError):
        ensure_place_allowed(_bookmark(spotlighted_at=T0), SPOTLIGHT)


# --- Groups -------------------------------------------------------------------


def test_group_name_is_trimmed_and_bounded() -> None:
    assert clean_group_name("  Barovia ") == "Barovia"
    assert clean_group_name("x" * MAX_GROUP_NAME_LENGTH) == "x" * MAX_GROUP_NAME_LENGTH
    with pytest.raises(GroupNameError) as blank:
        clean_group_name("   ")
    assert blank.value.key == "errors.bookmark.groupNameRequired"
    with pytest.raises(GroupNameError) as long:
        clean_group_name("x" * (MAX_GROUP_NAME_LENGTH + 1))
    assert long.value.params == {"max": MAX_GROUP_NAME_LENGTH}


def test_group_order_takes_every_group_once() -> None:
    a, b = _group(0, "A"), _group(1, "B")
    assert group_order([a, b], [b.id, a.id]) == [(b.id, 0), (a.id, 1)]
    for wrong in ([a.id], [a.id, b.id, uuid.uuid4()], [a.id, a.id]):
        with pytest.raises(GroupOrderError):
            group_order([a, b], wrong)


def test_limits() -> None:
    ensure_can_add(MAX_BOOKMARKS - 1)
    with pytest.raises(BookmarkLimitError) as bookmarks:
        ensure_can_add(MAX_BOOKMARKS)
    assert bookmarks.value.params == {"max": MAX_BOOKMARKS}
    ensure_can_add_group(MAX_GROUPS - 1)
    with pytest.raises(GroupLimitError) as groups:
        ensure_can_add_group(MAX_GROUPS)
    assert groups.value.params == {"max": MAX_GROUPS}


# --- "New" (the design's dot) -------------------------------------------------


def test_a_spotlight_is_new_until_the_member_opens_the_document() -> None:
    spotlighted = _bookmark(spotlight=True, spotlighted_at=T0)
    assert is_new(spotlighted, None)
    assert is_new(spotlighted, T0 - timedelta(minutes=1))
    assert not is_new(spotlighted, T0)
    assert not is_new(spotlighted, T0 + timedelta(minutes=1))
    # The member's own bookmarks are never "new".
    assert not is_new(_bookmark(), None)


# --- Spotlight (AC6, AC7, AC9, AC11) ------------------------------------------


def test_spotlight_for_all_players_skips_the_masters() -> None:
    members = [
        _membership(MASTER, RoomRole.MASTER),
        _membership(PLAYER, RoomRole.PLAYER),
        _membership(OTHER_PLAYER, RoomRole.PLAYER),
    ]
    assert spotlight_targets(members, members[0], None) == sorted([PLAYER, OTHER_PLAYER])


def test_spotlight_for_chosen_players() -> None:
    members = [
        _membership(MASTER, RoomRole.MASTER),
        _membership(PLAYER, RoomRole.PLAYER),
        _membership(OTHER_PLAYER, RoomRole.PLAYER),
    ]
    assert spotlight_targets(members, members[0], [OTHER_PLAYER]) == [OTHER_PLAYER]


def test_spotlight_refuses_a_player_as_actor() -> None:
    player = _membership(PLAYER, RoomRole.PLAYER)
    with pytest.raises(OnlyMasterSpotlightsError):
        spotlight_targets([player], player, None)


@pytest.mark.parametrize(
    "chosen",
    [[], [MASTER], [uuid.uuid4()]],
    ids=["nobody", "a-master", "a-stranger"],
)
def test_spotlight_targets_must_be_players_of_the_room(chosen: list[uuid.UUID]) -> None:
    members = [_membership(MASTER, RoomRole.MASTER), _membership(PLAYER, RoomRole.PLAYER)]
    with pytest.raises(SpotlightTargetError):
        spotlight_targets(members, members[0], chosen)


def test_spotlight_for_all_in_a_room_without_players_is_refused() -> None:
    master = _membership(MASTER, RoomRole.MASTER)
    with pytest.raises(SpotlightTargetError):
        spotlight_targets([master], master, None)


def test_spotlight_audit_entry_names_who_what_and_for_whom() -> None:
    document_id = uuid.uuid4()
    entry = spotlight_audit_entry(ROOM, MASTER, document_id, [PLAYER, OTHER_PLAYER])

    assert entry.room_id == ROOM
    assert entry.actor_user_id == MASTER
    assert entry.target_user_id is None
    assert entry.action == SPOTLIGHT_ACTION == "document_spotlighted"
    assert entry.details == {
        "document_id": str(document_id),
        "user_ids": sorted([str(PLAYER), str(OTHER_PLAYER)]),
    }


# --- Maps (ticket #467) -------------------------------------------------------


def _map(
    visibility: DocumentVisibility,
    room_id: uuid.UUID = ROOM,
    source_document_id: uuid.UUID | None = None,
) -> RelationshipMap:
    return RelationshipMap(
        id=uuid.uuid4(),
        room_id=room_id,
        name="Barovia",
        description="",
        visibility=visibility,
        created_by=MASTER,
        created_at=T0,
        updated_at=T0,
        source_document_id=source_document_id,
        mention_depth=0 if source_document_id else None,
    )


def _map_bookmark(map_id: uuid.UUID, **fields: Any) -> Bookmark:
    return replace(_bookmark(**fields), document_id=None, map_id=map_id)


def test_a_player_sees_only_bookmarks_of_maps_they_see() -> None:
    shown = _map(DocumentVisibility.ROOM)
    master_only = _map(DocumentVisibility.MASTER)
    private = _map(DocumentVisibility.PRIVATE)
    selective = _map(DocumentVisibility.SELECTIVE)
    granted = _map(DocumentVisibility.SELECTIVE)
    foreign = _map(DocumentVisibility.ROOM, room_id=uuid.uuid4())
    mention = _map(DocumentVisibility.ROOM, source_document_id=uuid.uuid4())
    maps = {m.id: m for m in (shown, master_only, private, selective, granted, foreign, mention)}
    document = _document(DocumentVisibility.ROOM)
    bookmarks = [
        _bookmark(document.id),
        *(_map_bookmark(m) for m in maps),
        _map_bookmark(uuid.uuid4()),
    ]
    grants = {selective.id: [OTHER_PLAYER], granted.id: [PLAYER]}

    seen = visible_bookmarks(
        bookmarks, {document.id: document}, {}, {}, PLAYER, RoomRole.PLAYER, maps, grants
    )

    assert [(b.document_id, b.map_id) for b in seen] == [
        (document.id, None),
        (None, shown.id),
        (None, granted.id),
    ]
    # The Master sees every map of the Room, never another Room's or a mention map.
    by_master = visible_bookmarks(bookmarks, {}, {}, {}, MASTER, RoomRole.MASTER, maps, grants)
    assert {b.map_id for b in by_master} == {
        shown.id,
        master_only.id,
        private.id,
        selective.id,
        granted.id,
    }
    # Without the maps read, a map's bookmark counts as hidden.
    assert visible_bookmarks(bookmarks[1:], {}, {}, {}, MASTER, RoomRole.MASTER) == []


def test_a_map_spotlight_is_never_new() -> None:
    assert not is_new(_map_bookmark(uuid.uuid4(), spotlight=True, spotlighted_at=T0), None)


def test_target_of_a_bookmark() -> None:
    map_id = uuid.uuid4()
    document = _bookmark()
    assert target_of(document) == Target(document_id=document.document_id)
    assert target_of(_map_bookmark(map_id)) == Target(map_id=map_id)


def test_map_spotlight_audit_entry_names_who_what_and_for_whom() -> None:
    map_id = uuid.uuid4()
    entry = map_spotlight_audit_entry(ROOM, MASTER, map_id, [PLAYER])

    assert (entry.room_id, entry.actor_user_id, entry.target_user_id) == (ROOM, MASTER, None)
    assert entry.action == MAP_SPOTLIGHT_ACTION == "map_spotlighted"
    assert entry.details == {"map_id": str(map_id), "user_ids": [str(PLAYER)]}
