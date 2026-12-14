"""Ticket 90 rules without a database: caps, group names, the layout where a
hidden bookmark keeps its slot, group deletion and "In evidenza"."""

import uuid
from dataclasses import replace
from datetime import UTC, datetime

import pytest

from app.domain.bookmarks import (
    KEEP,
    MAX_BOOKMARKS,
    MAX_GROUP_NAME_LENGTH,
    MAX_GROUPS,
    AlreadyBookmarkedError,
    Bookmark,
    BookmarkGroup,
    DuplicateGroupNameError,
    GroupKind,
    GroupNameRequiredError,
    GroupNameTooLongError,
    InvalidHighlightTargetError,
    InvalidLayoutError,
    MasterGroupFixedError,
    NotHighlighterError,
    TooManyBookmarksError,
    TooManyGroupsError,
    UnknownGroupError,
    bookmark_left_by_unhighlight,
    clean_group_name,
    ensure_can_highlight,
    highlight_audience,
    plan_group_deletion,
    plan_group_edit,
    plan_highlight,
    plan_layout,
    plan_new_bookmark,
    plan_new_group,
)
from app.domain.models import Membership, RoomRole
from app.domain.relationship_maps import MapColor

NOW = datetime(2026, 12, 14, tzinfo=UTC)
ROOM = uuid.uuid4()
USER = uuid.uuid4()


def _group(
    name: str = "Sessione 12", position: int = 0, kind: GroupKind = GroupKind.CUSTOM
) -> BookmarkGroup:
    return BookmarkGroup(uuid.uuid4(), ROOM, USER, name, None, position, False, kind, NOW)


def _bookmark(group_id: uuid.UUID | None = None, position: int = 0) -> Bookmark:
    return Bookmark(uuid.uuid4(), ROOM, USER, uuid.uuid4(), group_id, position, False, None, NOW)


def test_group_names_are_trimmed_required_and_capped() -> None:
    assert clean_group_name("  PNG  ") == "PNG"
    with pytest.raises(GroupNameRequiredError):
        clean_group_name("   ")
    with pytest.raises(GroupNameTooLongError):
        clean_group_name("x" * (MAX_GROUP_NAME_LENGTH + 1))


def test_new_group_goes_last_and_names_are_unique_ignoring_case() -> None:
    groups = [_group("Sessione 12", 0), _group("PNG", 3)]
    group = plan_new_group(uuid.uuid4(), ROOM, USER, "Luoghi", MapColor.RED, groups, NOW)
    assert group.position == 4
    assert group.color == MapColor.RED
    with pytest.raises(DuplicateGroupNameError):
        plan_new_group(uuid.uuid4(), ROOM, USER, "png", None, groups, NOW)


def test_group_cap_leaves_the_master_group_out() -> None:
    groups = [_group(f"G{i}", i) for i in range(MAX_GROUPS - 1)]
    groups.append(_group("", 99, GroupKind.MASTER))
    plan_new_group(uuid.uuid4(), ROOM, USER, "Last", None, groups, NOW)
    groups.append(_group("Full", 100))
    with pytest.raises(TooManyGroupsError):
        plan_new_group(uuid.uuid4(), ROOM, USER, "One more", None, groups, NOW)


def test_group_edit_renames_recolors_and_folds() -> None:
    group, other = _group("A"), _group("B", 1)
    edited = plan_group_edit(group, [group, other], name=" A2 ", color=MapColor.GOLD)
    assert (edited.name, edited.color) == ("A2", MapColor.GOLD)
    assert plan_group_edit(edited, [edited], color=None).color is None
    assert plan_group_edit(edited, [edited], color=KEEP).color == MapColor.GOLD
    assert plan_group_edit(group, [group], collapsed=True).collapsed
    # Keeping its own name, whatever the case, is not a clash.
    assert plan_group_edit(group, [group, other], name="a").name == "a"
    with pytest.raises(DuplicateGroupNameError):
        plan_group_edit(group, [group, other], name="b")


def test_master_group_only_folds() -> None:
    master = _group("", 0, GroupKind.MASTER)
    assert plan_group_edit(master, [master], collapsed=True).collapsed
    with pytest.raises(MasterGroupFixedError):
        plan_group_edit(master, [master], name="Mine")
    with pytest.raises(MasterGroupFixedError):
        plan_group_edit(master, [master], color=MapColor.RED)
    with pytest.raises(MasterGroupFixedError):
        plan_group_deletion(master, [], remove_bookmarks=False)


def test_deleting_a_group_moves_its_bookmarks_after_the_ungrouped() -> None:
    group = _group()
    loose = _bookmark(None, 4)
    first, second = _bookmark(group.id, 1), _bookmark(group.id, 0)
    plan = plan_group_deletion(group, [loose, first, second], remove_bookmarks=False)
    assert plan.removed_bookmark_ids == []
    assert [(b.id, b.group_id, b.position) for b in plan.moved] == [
        (second.id, None, 5),
        (first.id, None, 6),
    ]
    removing = plan_group_deletion(group, [loose, first, second], remove_bookmarks=True)
    assert removing.removed_bookmark_ids == [second.id, first.id]
    assert removing.moved == []


def test_new_bookmark_goes_last_in_its_group() -> None:
    group = _group()
    existing = [_bookmark(group.id, 2), _bookmark(None, 7)]
    bookmark = plan_new_bookmark(
        uuid.uuid4(), ROOM, USER, uuid.uuid4(), group.id, existing, [group], 2, NOW
    )
    assert (bookmark.group_id, bookmark.position) == (group.id, 3)
    loose = plan_new_bookmark(
        uuid.uuid4(), ROOM, USER, uuid.uuid4(), None, existing, [group], 2, NOW
    )
    assert loose.position == 8


def test_new_bookmark_refusals() -> None:
    existing = [_bookmark()]
    with pytest.raises(AlreadyBookmarkedError):
        plan_new_bookmark(
            uuid.uuid4(), ROOM, USER, existing[0].document_id, None, existing, [], 1, NOW
        )
    with pytest.raises(TooManyBookmarksError):
        plan_new_bookmark(
            uuid.uuid4(), ROOM, USER, uuid.uuid4(), None, existing, [], MAX_BOOKMARKS, NOW
        )
    with pytest.raises(UnknownGroupError):
        plan_new_bookmark(
            uuid.uuid4(), ROOM, USER, uuid.uuid4(), uuid.uuid4(), existing, [], 1, NOW
        )


def test_layout_moves_and_reorders_while_hidden_bookmarks_keep_their_slot() -> None:
    a, b = _group("A", 0), _group("B", 1)
    a1, hidden, a3 = _bookmark(a.id, 0), _bookmark(a.id, 1), _bookmark(a.id, 2)
    loose = _bookmark(None, 0)
    visible = {a1.id, a3.id, loose.id}
    layout = plan_layout(
        [a, b],
        [a1, hidden, a3, loose],
        visible,
        [(b.id, [loose.id]), (a.id, [a3.id, a1.id])],
        [],
    )
    assert layout.group_positions == {b.id: 0, a.id: 1}
    placed = {x.id: (x.group_id, x.position) for x in layout.bookmarks}
    assert placed == {
        a3.id: (a.id, 0),
        hidden.id: (a.id, 1),
        a1.id: (a.id, 2),
        loose.id: (b.id, 0),
    }


def test_layout_with_fewer_visible_slots_keeps_the_hidden_one_in_place() -> None:
    a = _group("A")
    hidden, moving = _bookmark(a.id, 0), _bookmark(a.id, 1)
    layout = plan_layout([a], [hidden, moving], {moving.id}, [(a.id, [])], [moving.id])
    placed = {x.id: (x.group_id, x.position) for x in layout.bookmarks}
    assert placed == {hidden.id: (a.id, 0), moving.id: (None, 0)}


@pytest.mark.parametrize(
    "case", ["missing group", "repeated group", "missing bookmark", "repeated", "hidden named"]
)
def test_layout_refuses_anything_but_each_group_and_visible_bookmark_once(case: str) -> None:
    a = _group("A")
    shown, hidden = _bookmark(a.id, 0), _bookmark(a.id, 1)
    requests: dict[str, tuple[list[tuple[uuid.UUID, list[uuid.UUID]]], list[uuid.UUID]]] = {
        "missing group": ([], [shown.id]),
        "repeated group": ([(a.id, [shown.id]), (a.id, [])], []),
        "missing bookmark": ([(a.id, [])], []),
        "repeated": ([(a.id, [shown.id])], [shown.id]),
        "hidden named": ([(a.id, [shown.id, hidden.id])], []),
    }
    groups, ungrouped = requests[case]
    with pytest.raises(InvalidLayoutError):
        plan_layout([a], [shown, hidden], {shown.id}, groups, ungrouped)


def test_only_the_master_highlights() -> None:
    master = Membership(uuid.uuid4(), ROOM, USER, RoomRole.MASTER, False)
    ensure_can_highlight(master)
    admin = Membership(uuid.uuid4(), ROOM, USER, RoomRole.PLAYER, True)
    with pytest.raises(NotHighlighterError):
        ensure_can_highlight(admin)


def test_highlight_audience_all_players_skips_who_cannot_see() -> None:
    marco, giulia, ilsa = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    assert highlight_audience(None, [marco, giulia], [marco, ilsa]) == [marco]
    assert highlight_audience([marco, marco], [marco, giulia], [marco]) == [marco]
    with pytest.raises(InvalidHighlightTargetError):
        highlight_audience([giulia], [marco, giulia], [marco])
    with pytest.raises(InvalidHighlightTargetError):
        highlight_audience([ilsa], [marco, giulia], [marco, ilsa])


def test_first_highlight_makes_the_master_group_on_top() -> None:
    mine = _group("Mine", 0)
    document = uuid.uuid4()
    plan = plan_highlight(ROOM, USER, document, [mine], [], uuid.uuid4(), uuid.uuid4(), NOW)
    assert plan.new_group is not None
    assert plan.new_group.kind == GroupKind.MASTER
    assert plan.new_group.position < mine.position
    assert plan.new_bookmark is not None
    assert plan.new_bookmark.group_id == plan.new_group.id
    assert plan.new_bookmark.is_new
    assert plan.renewed is None


def test_next_highlight_goes_on_top_of_the_existing_master_group() -> None:
    master = _group("", -1, GroupKind.MASTER)
    older = replace(_bookmark(master.id, 0), from_master=True)
    plan = plan_highlight(
        ROOM, USER, uuid.uuid4(), [master], [older], uuid.uuid4(), uuid.uuid4(), NOW
    )
    assert plan.new_group is None
    assert plan.new_bookmark is not None
    assert plan.new_bookmark.position < older.position


def test_highlight_of_an_already_bookmarked_document_only_marks_it_new() -> None:
    mine = _group("Mine")
    kept = replace(_bookmark(mine.id, 3), seen_at=NOW)
    plan = plan_highlight(
        ROOM, USER, kept.document_id, [mine], [kept], uuid.uuid4(), uuid.uuid4(), NOW
    )
    assert plan.new_group is None and plan.new_bookmark is None
    assert plan.renewed is not None
    assert (plan.renewed.group_id, plan.renewed.position) == (mine.id, 3)
    assert plan.renewed.is_new


def test_unhighlight_removes_only_what_is_still_in_the_master_group() -> None:
    master, mine = _group("", -1, GroupKind.MASTER), _group("Mine")
    still = _bookmark(master.id)
    moved = _bookmark(mine.id)
    assert bookmark_left_by_unhighlight(still.document_id, [master, mine], [still, moved]) == (
        still.id
    )
    assert bookmark_left_by_unhighlight(moved.document_id, [master, mine], [still, moved]) is None
