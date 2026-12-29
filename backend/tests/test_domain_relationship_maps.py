import math
import uuid
from collections.abc import Sequence
from dataclasses import replace
from datetime import UTC, datetime

import pytest

from app.domain.models import DocumentVisibility, RoomRole
from app.domain.relationship_maps import (
    MAP_VISIBILITY_CHANGED,
    MAX_ARROWS_PER_MAP,
    MAX_CAPTION_LENGTH,
    MAX_CARDS_PER_MAP,
    MAX_GROUPS_PER_MAP,
    MAX_LABEL_LENGTH,
    MAX_MAP_DESCRIPTION_LENGTH,
    MAX_MAP_NAME_LENGTH,
    MAX_MAPS_PER_ROOM,
    ArrowDirection,
    ArrowEnd,
    ArrowHead,
    ArrowSide,
    Board,
    BoardDocumentNotFoundError,
    BoardImageNotFoundError,
    BoardPlan,
    CardSize,
    InvalidBoardError,
    LabelOrientation,
    LineStyle,
    LostArrow,
    MapArrow,
    MapCard,
    MapColor,
    MapGroup,
    MapLimitError,
    MapNameRequiredError,
    MapTextTooLongError,
    MasterOnlyNotAllowedError,
    RelationshipMap,
    StaleBoardError,
    TooManyMapsError,
    can_create_map,
    can_edit_map,
    can_manage_map,
    clean_line,
    clean_lines,
    clean_map_fields,
    document_card_counts,
    ensure_base_revision,
    ensure_room_for_another_map,
    is_map_visible,
    map_visibility_audit,
    plan_board_edit,
    visible_arrows,
    visible_board,
    visible_cards,
    visible_groups,
)

CREATOR = uuid.uuid4()
OTHER = uuid.uuid4()
NOW = datetime(2026, 10, 12, tzinfo=UTC)


def _map(visibility: DocumentVisibility = DocumentVisibility.ROOM) -> RelationshipMap:
    return RelationshipMap(
        id=uuid.uuid4(),
        room_id=uuid.uuid4(),
        name="Court",
        description="",
        visibility=visibility,
        created_by=CREATOR,
        created_at=NOW,
        updated_at=NOW,
    )


def _doc_card(document_id: uuid.UUID, **fields: object) -> MapCard:
    card = MapCard(
        id=uuid.uuid4(),
        document_id=document_id,
        text=None,
        group_id=None,
        caption=None,
        size=CardSize.NORMAL,
        master_only=False,
        color=MapColor.DEFAULT,
        struck=False,
        x=0.0,
        y=0.0,
    )
    return replace(card, **fields)  # type: ignore[arg-type]


def _text_card(text: str = "the night of the fire", **fields: object) -> MapCard:
    card = MapCard(
        id=uuid.uuid4(),
        document_id=None,
        text=text,
        group_id=None,
        caption=None,
        size=CardSize.NORMAL,
        master_only=False,
        color=MapColor.DEFAULT,
        struck=False,
        x=0.0,
        y=0.0,
    )
    return replace(card, **fields)  # type: ignore[arg-type]


def _group(title: str | None = None, **fields: object) -> MapGroup:
    group = MapGroup(
        id=uuid.uuid4(),
        title=title,
        color=MapColor.DEFAULT,
        struck=False,
        x=0.0,
        y=0.0,
        width=200.0,
        height=100.0,
    )
    return replace(group, **fields)  # type: ignore[arg-type]


def _arrow(
    from_end: ArrowEnd, to_end: ArrowEnd, label: str | None = None, **fields: object
) -> MapArrow:
    arrow = MapArrow(
        id=uuid.uuid4(),
        from_end=from_end,
        to_end=to_end,
        direction=ArrowDirection.FORWARD,
        label=label,
        reverse_label=None,
        color=MapColor.DEFAULT,
        master_only=False,
    )
    return replace(arrow, **fields)  # type: ignore[arg-type]


def _card_end(card: MapCard) -> ArrowEnd:
    return ArrowEnd(card_id=card.id)


def _group_end(group: MapGroup) -> ArrowEnd:
    return ArrowEnd(group_id=group.id)


# --- Who may do what ----------------------------------------------------------


def test_every_master_creates_maps_and_players_only_when_allowed() -> None:
    assert can_create_map(RoomRole.MASTER, False)
    assert can_create_map(RoomRole.PLAYER, True)
    assert not can_create_map(RoomRole.PLAYER, False)


def test_the_creator_and_the_master_manage_a_map() -> None:
    relationship_map = _map()
    assert can_manage_map(relationship_map, CREATOR, RoomRole.PLAYER)
    assert can_manage_map(relationship_map, OTHER, RoomRole.MASTER)
    assert not can_manage_map(relationship_map, OTHER, RoomRole.PLAYER)


def test_an_unlocked_map_is_edited_by_everyone_but_a_mention_map_never_is() -> None:
    locked = _map()
    assert can_edit_map(locked, CREATOR, RoomRole.PLAYER)
    assert not can_edit_map(locked, OTHER, RoomRole.PLAYER)
    unlocked = replace(locked, players_can_edit=True)
    assert can_edit_map(unlocked, OTHER, RoomRole.PLAYER)
    mention_map = replace(unlocked, source_document_id=uuid.uuid4(), mention_depth=1)
    assert not can_edit_map(mention_map, OTHER, RoomRole.PLAYER)
    assert can_edit_map(mention_map, OTHER, RoomRole.MASTER)


def test_a_board_save_must_start_from_the_current_revision() -> None:
    relationship_map = replace(_map(), revision=4)
    ensure_base_revision(relationship_map, 4)
    ensure_base_revision(relationship_map, None)
    with pytest.raises(StaleBoardError):
        ensure_base_revision(relationship_map, 3)


def test_a_map_uses_the_comment_levels_with_its_creator_as_owner() -> None:
    private = _map(DocumentVisibility.PRIVATE)
    assert is_map_visible(private, CREATOR, RoomRole.PLAYER, [])
    assert not is_map_visible(private, OTHER, RoomRole.PLAYER, [])
    assert is_map_visible(private, OTHER, RoomRole.MASTER, [])
    selective = _map(DocumentVisibility.SELECTIVE)
    assert is_map_visible(selective, OTHER, RoomRole.PLAYER, [OTHER])
    assert not is_map_visible(_map(DocumentVisibility.MASTER), CREATOR, RoomRole.PLAYER, [])


# --- What a viewer sees -------------------------------------------------------


def test_a_hidden_document_card_and_a_master_only_text_card_are_absent() -> None:
    seen, hidden = uuid.uuid4(), uuid.uuid4()
    shown_card = _doc_card(seen)
    hidden_card = _doc_card(hidden)
    secret = _text_card(master_only=True)
    note = _text_card()
    cards = [shown_card, hidden_card, secret, note]

    assert visible_cards(cards, {seen}, RoomRole.PLAYER) == [shown_card, note]
    assert visible_cards(cards, {seen, hidden}, RoomRole.MASTER) == cards


def test_a_group_hides_only_when_untitled_and_all_its_cards_are_hidden() -> None:
    empty = _group()
    titled = _group("Adversaries and Enemies")
    hiding = _group()
    partly = _group()
    hidden_in_titled = _doc_card(uuid.uuid4(), group_id=titled.id)
    hidden_in_hiding = _doc_card(uuid.uuid4(), group_id=hiding.id)
    shown_in_partly = _text_card(group_id=partly.id)
    hidden_in_partly = _doc_card(uuid.uuid4(), group_id=partly.id)
    free = _text_card()
    cards = [hidden_in_titled, hidden_in_hiding, shown_in_partly, hidden_in_partly, free]

    groups = visible_groups([empty, titled, hiding, partly], cards, [shown_in_partly, free])

    assert groups == [empty, titled, partly]


def test_an_arrow_shows_only_when_both_ends_show_and_master_only_to_a_master() -> None:
    a, b = _text_card(), _text_card()
    hidden = _text_card()
    group = _group("Court")
    gone_group = _group()
    plain = _arrow(_card_end(a), _card_end(b))
    to_group = _arrow(_card_end(a), _group_end(group))
    to_hidden = _arrow(_card_end(a), _card_end(hidden))
    from_hidden_group = _arrow(_group_end(gone_group), _card_end(b))
    secret = _arrow(_card_end(a), _card_end(b), master_only=True)
    arrows = [plain, to_group, to_hidden, from_hidden_group, secret]

    shown = visible_arrows(arrows, {a.id, b.id}, {group.id}, RoomRole.PLAYER)
    assert shown == [plain, to_group]
    assert visible_arrows(arrows, {a.id, b.id}, {group.id}, RoomRole.MASTER) == [
        plain,
        to_group,
        secret,
    ]


def test_visible_board_drops_a_hidden_document_with_every_arrow_touching_it() -> None:
    aldric, mira, thorn = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    aldric_card, mira_card, thorn_card = _doc_card(aldric), _doc_card(mira), _doc_card(thorn)
    fire = _text_card()
    alliance = _arrow(
        _card_end(mira_card),
        _card_end(thorn_card),
        "ally of",
        direction=ArrowDirection.BOTH,
        reverse_label="ally of",
    )
    father = _arrow(_card_end(aldric_card), _card_end(mira_card), "father of", master_only=True)
    board = Board(cards=[aldric_card, mira_card, thorn_card, fire], arrows=[alliance, father])

    player = visible_board(board, {aldric, mira, thorn}, RoomRole.PLAYER)
    assert player.cards == [aldric_card, mira_card, thorn_card, fire]
    assert player.arrows == [alliance]

    without_thorn = visible_board(board, {aldric, mira}, RoomRole.PLAYER)
    assert without_thorn.cards == [aldric_card, mira_card, fire]
    assert without_thorn.arrows == []

    master = visible_board(board, {aldric, mira, thorn}, RoomRole.MASTER)
    assert master.arrows == [alliance, father]


# --- Cleaning -----------------------------------------------------------------


def test_clean_line_collapses_whitespace_and_checks_the_limit() -> None:
    assert clean_line(None, 10, "label") is None
    assert clean_line("  ally   of ", 10, "label") == "ally of"
    assert clean_line("   ", 10, "label") is None
    with pytest.raises(MapTextTooLongError) as error:
        clean_line("x" * (MAX_LABEL_LENGTH + 1), MAX_LABEL_LENGTH, "label")
    assert error.value.params == {"field": "@errors.map.fields.label", "max": MAX_LABEL_LENGTH}


def test_clean_lines_keeps_lines_and_joins_the_ones_past_the_maximum() -> None:
    assert clean_lines(None, 10, "text") is None
    assert clean_lines(" \n  ", 10, "text") is None
    assert clean_lines("\n Eliza  Costa \n\n Anthony \n", 100, "text") == "Eliza Costa\n\nAnthony"
    assert clean_lines("one\ntwo\nthree", 100, "caption", 2) == "one\ntwo three"
    with pytest.raises(MapTextTooLongError):
        clean_lines("x" * (MAX_CAPTION_LENGTH + 1), MAX_CAPTION_LENGTH, "caption", 2)


def test_clean_map_fields_requires_a_name_and_caps_both_fields() -> None:
    assert clean_map_fields("  The  Court ", "  Who\nserves whom ") == (
        "The Court",
        "Who\nserves whom",
    )
    assert clean_map_fields("Court", "") == ("Court", "")
    with pytest.raises(MapNameRequiredError):
        clean_map_fields("   ", "")
    with pytest.raises(MapTextTooLongError):
        clean_map_fields("x" * (MAX_MAP_NAME_LENGTH + 1), "")
    with pytest.raises(MapTextTooLongError):
        clean_map_fields("Court", "x" * (MAX_MAP_DESCRIPTION_LENGTH + 1))


def test_a_room_holds_at_most_the_maximum_number_of_maps() -> None:
    ensure_room_for_another_map(MAX_MAPS_PER_ROOM - 1)
    with pytest.raises(TooManyMapsError):
        ensure_room_for_another_map(MAX_MAPS_PER_ROOM)


def test_map_visibility_audit_records_a_level_or_grant_change_only() -> None:
    before = _map(DocumentVisibility.ROOM)
    assert map_visibility_audit(before, replace(before, name="x"), OTHER, [], None) is None
    assert map_visibility_audit(before, before, OTHER, [OTHER], [OTHER]) is None

    level = map_visibility_audit(
        before, replace(before, visibility=DocumentVisibility.MASTER), OTHER, [CREATOR], None
    )
    assert level is not None
    assert level.action == MAP_VISIBILITY_CHANGED
    assert level.room_id == before.room_id
    assert level.actor_user_id == OTHER
    assert level.details == {
        "map_id": str(before.id),
        "from": "room",
        "to": "master",
        "selective_user_ids": [str(CREATOR)],
    }

    grants = map_visibility_audit(before, before, OTHER, [], [OTHER])
    assert grants is not None
    assert grants.details["selective_user_ids"] == [str(OTHER)]


# --- Saving a board -----------------------------------------------------------


def _plan(
    current: Board,
    submitted: Board,
    role: RoomRole = RoomRole.MASTER,
    visible: set[uuid.UUID] | None = None,
    foreign: frozenset[uuid.UUID] = frozenset(),
    images: dict[uuid.UUID, set[uuid.UUID]] | None = None,
    lost: Sequence[LostArrow] = (),
    editor: uuid.UUID = OTHER,
) -> BoardPlan:
    documents = (
        visible
        if visible is not None
        else {card.document_id for card in [*current.cards, *submitted.cards] if card.document_id}
    )
    shown = visible_board(current, documents, role)
    return plan_board_edit(
        current, shown, submitted, role, documents, foreign, images, lost, editor
    )


def test_a_card_may_show_one_of_its_documents_images_the_editor_sees() -> None:
    document, image = uuid.uuid4(), uuid.uuid4()
    card = _doc_card(document, image_id=image)

    plan = _plan(Board(), Board(cards=[card]), images={document: {image, uuid.uuid4()}})

    assert [c.image_id for c in plan.cards] == [image]


def test_a_card_cannot_show_an_image_of_another_document_or_one_the_editor_does_not_see() -> None:
    document, other, image = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    card = _doc_card(document, image_id=image)

    # An image of another Document of the Room.
    with pytest.raises(BoardImageNotFoundError):
        _plan(Board(), Board(cards=[card]), images={other: {image}})
    # An image the editor can't see: absent from what they see of the Document.
    with pytest.raises(BoardImageNotFoundError):
        _plan(Board(), Board(cards=[card]), images={document: set()})
    # No images given at all: any `image_id` is refused.
    with pytest.raises(BoardImageNotFoundError):
        _plan(Board(), Board(cards=[card]))


def test_a_card_without_an_image_choice_needs_no_images() -> None:
    plan = _plan(Board(), Board(cards=[_doc_card(uuid.uuid4())]))

    assert [c.image_id for c in plan.cards] == [None]


def test_a_new_board_is_created_with_its_texts_cleaned() -> None:
    document = uuid.uuid4()
    group = _group("  Adversaries   and Enemies ")
    card = _doc_card(document, group_id=group.id, caption=" Neonate \n Former Baron ", text="x")
    text = _text_card("  New   Ideas ", size=CardSize.TITLE, color=MapColor.GOLD)
    arrow = _arrow(_card_end(text), _group_end(group), " reliable ", reverse_label="dropped")
    two_way = _arrow(
        _card_end(card),
        _card_end(text),
        "Reliable",
        direction=ArrowDirection.BOTH,
        reverse_label=" Brother in the Cause ",
    )

    plan = _plan(Board(), Board(groups=[group], cards=[card, text], arrows=[arrow, two_way]))

    assert plan.groups[0].title == "Adversaries and Enemies"
    assert plan.cards[0].caption == "Neonate\nFormer Baron"
    assert plan.cards[0].text is None
    assert plan.cards[1].text == "New Ideas"
    assert plan.cards[1].size == CardSize.TITLE
    assert plan.arrows[0].label == "reliable"
    assert plan.arrows[0].reverse_label is None
    assert plan.arrows[1].reverse_label == "Brother in the Cause"
    assert not plan.delete_group_ids and not plan.delete_card_ids and not plan.delete_arrow_ids


def test_a_document_card_keeps_no_size_or_master_only_of_its_own() -> None:
    card = _doc_card(uuid.uuid4(), size=CardSize.TITLE, master_only=True)
    plan = _plan(Board(), Board(cards=[card]))
    assert plan.cards[0].size == CardSize.NORMAL
    assert plan.cards[0].master_only is False


def test_what_the_editor_sees_and_leaves_out_is_deleted() -> None:
    group, card, other = _group(), _text_card(), _text_card()
    arrow = _arrow(_card_end(card), _card_end(other))
    current = Board(groups=[group], cards=[card, other], arrows=[arrow])

    plan = _plan(current, Board(cards=[other]))

    assert plan.delete_group_ids == {group.id}
    assert plan.delete_card_ids == {card.id}
    assert plan.delete_arrow_ids == {arrow.id}
    assert [c.id for c in plan.cards] == [other.id]


def test_a_players_edit_leaves_the_cards_hidden_from_them_alone() -> None:
    mira, thorn = uuid.uuid4(), uuid.uuid4()
    mira_card, thorn_card = _doc_card(mira), _doc_card(thorn)
    fire = _text_card()
    arrow = _arrow(_card_end(mira_card), _card_end(thorn_card))
    current = Board(cards=[mira_card, thorn_card, fire], arrows=[arrow])

    moved = replace(mira_card, x=300.0)
    plan = _plan(current, Board(cards=[moved, fire]), RoomRole.PLAYER, {mira})

    assert [c.id for c in plan.cards] == [mira_card.id, fire.id]
    assert plan.cards[0].x == 300.0
    assert not plan.delete_card_ids
    assert not plan.delete_arrow_ids


def test_deleting_a_group_leaves_its_hidden_cards_where_they_were_drawn() -> None:
    seen, hidden = uuid.uuid4(), uuid.uuid4()
    group = _group("Corte", x=300.0, y=-50.0)
    far = _group("Lontano", x=99_990.0, y=0.0)
    shown_card = _doc_card(seen, group_id=group.id, x=10.0, y=20.0)
    hidden_card = _doc_card(hidden, group_id=group.id, x=40.0, y=60.0)
    hidden_far = _doc_card(uuid.uuid4(), group_id=far.id, x=50.0, y=0.0)
    current = Board(groups=[group, far], cards=[shown_card, hidden_card, hidden_far])

    released = replace(shown_card, group_id=None, x=310.0, y=-30.0)
    plan = _plan(current, Board(cards=[released]), RoomRole.PLAYER, {seen})

    assert plan.delete_group_ids == {group.id, far.id}
    assert plan.cards == [released]
    assert plan.hidden_cards == [
        replace(hidden_card, group_id=None, x=340.0, y=10.0),
        replace(hidden_far, group_id=None, x=100_000.0, y=0.0),
    ]


def _hidden_card_after(
    before: MapGroup, *frames: dict[str, float], at: tuple[float, float] = (30.0, 40.0)
) -> MapCard:
    """The hidden card `at` this distance from `before`'s corner, after a
    Player's saves of the group in each of `frames`."""
    shown_card = _text_card(group_id=before.id, x=60.0, y=50.0)
    hidden_card = _doc_card(uuid.uuid4(), group_id=before.id, x=at[0], y=at[1])
    group = before
    for frame in frames:
        current = Board(groups=[group], cards=[shown_card, hidden_card])
        group = replace(group, **frame)  # type: ignore[arg-type]
        plan = _plan(current, Board(groups=[group], cards=[shown_card]), RoomRole.PLAYER, set())
        assert plan.cards == [shown_card]
        assert plan.hidden_cards is not None
        [hidden_card] = plan.hidden_cards
        assert hidden_card.group_id == group.id
    return hidden_card


FRAME = {"x": 100.0, "y": 100.0, "width": 200.0, "height": 100.0}


# Ticket #528: the hidden card is drawn at (130, 140).
@pytest.mark.parametrize(
    "frame",
    [
        {"x": 19.0, "width": 281.0},
        {"x": 120.0, "width": 180.0},
        {"y": 60.0, "height": 140.0},
        {"x": 19.0, "y": 60.0, "width": 281.0, "height": 140.0},
        {"y": 60.0, "width": 250.0, "height": 140.0},
        {"x": 19.0, "width": 281.0, "height": 150.0},
        # The card is left outside, and stays in the group.
        {"x": 250.0, "y": 155.0, "width": 50.0, "height": 45.0},
        # Both sides dragged before the page saved.
        {"x": 90.0, "width": 240.0},
        {"x": 110.0, "width": 150.0},
    ],
)
def test_resizing_a_group_leaves_its_hidden_cards_where_they_were_drawn(
    frame: dict[str, float],
) -> None:
    group = _group("Corte", **FRAME)
    card = _hidden_card_after(group, frame)
    after = {**FRAME, **frame}
    assert (after["x"] + card.x, after["y"] + card.y) == (130.0, 140.0)

    # Undoing the resize puts it back exactly as it was.
    undone = _hidden_card_after(group, frame, FRAME)
    assert (undone.x, undone.y) == (30.0, 40.0)


@pytest.mark.parametrize(
    "frame",
    [
        {"width": 260.0},
        {"height": 160.0},
        {"width": 150.0, "height": 60.0},
        # Moved: the hidden card moves along, at the same distance.
        {"x": 170.0, "y": 30.0},
        {"x": 100.1 + 0.2, "y": 0.1},
        # Moved, then resized from the right.
        {"x": 150.0, "width": 230.0},
    ],
)
def test_moving_a_group_or_its_far_sides_keeps_its_hidden_cards_at_their_distance(
    frame: dict[str, float],
) -> None:
    card = _hidden_card_after(_group("Corte", **FRAME), frame)
    assert (card.x, card.y) == (30.0, 40.0)


def test_a_group_moved_and_resized_takes_its_hidden_cards_only_as_far_as_it_moved() -> None:
    group = _group("Corte", **FRAME)
    moved = {**FRAME, "x": 150.0, "y": 90.0}
    resized = {"x": 170.0, "y": 90.0, "width": 180.0, "height": 100.0}
    for card in (_hidden_card_after(group, moved, resized), _hidden_card_after(group, resized)):
        assert (170.0 + card.x, 90.0 + card.y) == (180.0, 130.0)


def test_hidden_cards_are_planned_for_by_what_the_editor_sees_alone() -> None:
    """Ticket #528, security review: whether the plan places hidden cards
    never tells that there are any."""
    group, other = _group("Corte", **FRAME), _group("Altra")
    hidden = [_doc_card(uuid.uuid4(), group_id=group.id), _doc_card(uuid.uuid4())]
    hidden.append(_doc_card(uuid.uuid4(), group_id=other.id))

    def placed(groups: list[MapGroup], cards: list[MapCard]) -> list[uuid.UUID] | None:
        current = Board(groups=[group, other], cards=cards)
        plan = _plan(current, Board(groups=groups), RoomRole.PLAYER, set())
        if plan.hidden_cards is None:
            return None
        return [card.id for card in plan.hidden_cards]

    renamed = replace(group, title="Primogeni")
    assert placed([renamed, other], hidden) is None
    assert placed([renamed, other], []) is None
    assert placed([replace(group, width=300.0), other], hidden) == [hidden[0].id]
    assert placed([replace(group, width=300.0), other], []) == []
    assert placed([other], hidden) == [hidden[0].id]
    assert placed([other], []) == []


@pytest.mark.parametrize("axis", ["x", "y"])
def test_no_saves_carry_a_hidden_card_past_the_limits_of_the_board(axis: str) -> None:
    """Ticket #528, security review: a frame walked away from the hidden card
    and then moved to the other edge would take it along."""
    size = "width" if axis == "x" else "height"
    for side in (1, -1):
        frames: list[dict[str, float]] = []
        for step in range(5):
            # Grown on one side, then taken in from the other.
            low, high = sorted((side * -19_000.0 * step, side * -19_000.0 * (step + 1)))
            frames.append({axis: low, size: high - low + 200.0})
            frames.append({axis: side * -19_000.0 * (step + 1), size: 200.0})
        group = _group("Corte", **{axis: 0.0, size: 200.0})
        walked = _hidden_card_after(group, *frames)
        assert frames[-1][axis] + getattr(walked, axis) == {"x": 30.0, "y": 40.0}[axis]
        carried = _hidden_card_after(group, *frames, {axis: side * 100_000.0})
        assert side * 100_000.0 + getattr(carried, axis) == side * 100_000.0


def test_a_hidden_card_stays_put_near_the_edge_as_the_ones_in_sight_do() -> None:
    """Inside the frame of a group at the very edge a card is past the limit
    by its distance from the corner: no save pulls it back."""
    group = _group("Corte", x=99_800.0, y=-100_000.0)
    resized = {"x": 99_700.0, "width": 300.0, "y": -99_990.0, "height": 90.0}
    card = _hidden_card_after(group, resized, at=(250.0, 5.0))
    assert (card.x, card.y) == (350.0, -5.0)
    undone = {"x": 99_800.0, "width": 200.0, "y": -100_000.0, "height": 100.0}
    card = _hidden_card_after(group, resized, undone, at=(250.0, 5.0))
    assert (card.x, card.y) == (250.0, 5.0)

    # Moved to the edge and back with the group that frames it.
    to_edge, back = {"x": 100_000.0}, {"x": 99_800.0}
    assert _hidden_card_after(group, to_edge, at=(150.0, 5.0)).x == 150.0
    assert _hidden_card_after(group, to_edge, back, at=(150.0, 5.0)).x == 150.0


def test_a_hidden_card_never_ends_further_from_its_group_than_a_save_may_send() -> None:
    group = _group("Corte", x=100.0, width=19_000.0)
    wider = {"x": -900.0, "width": 20_000.0}
    assert _hidden_card_after(group, wider, at=(99_990.0, 0.0)).x == 100_000.0


@pytest.mark.parametrize("kind", ["group", "card", "arrow"])
def test_a_repeated_id_is_refused(kind: str) -> None:
    a, b = _text_card(), _text_card()
    group = _group()
    arrow = _arrow(_card_end(a), _card_end(b))
    submitted = {
        "group": Board(groups=[group, group]),
        "card": Board(cards=[a, a]),
        "arrow": Board(cards=[a, b], arrows=[arrow, arrow]),
    }[kind]
    with pytest.raises(InvalidBoardError):
        _plan(Board(), submitted)


def test_one_id_for_two_kinds_or_from_another_map_is_refused() -> None:
    card = _text_card()
    with pytest.raises(InvalidBoardError):
        _plan(Board(), Board(groups=[_group(id=card.id)], cards=[card]))
    with pytest.raises(InvalidBoardError):
        _plan(Board(), Board(cards=[card]), foreign=frozenset({card.id}))


def test_an_id_of_something_hidden_from_the_editor_is_refused() -> None:
    hidden_document = uuid.uuid4()
    hidden = _doc_card(hidden_document)
    secret = _text_card(master_only=True)
    a, b = _text_card(), _text_card()
    secret_arrow = _arrow(_card_end(a), _card_end(b), master_only=True)
    hiding_group = _group()
    in_group = replace(hidden, group_id=hiding_group.id)
    current = Board(groups=[hiding_group], cards=[in_group, secret, a, b], arrows=[secret_arrow])

    for submitted in (
        Board(cards=[_text_card(id=hidden.id), a, b]),
        Board(cards=[replace(secret, master_only=False), a, b]),
        Board(cards=[a, b], arrows=[replace(secret_arrow, master_only=False)]),
        Board(groups=[hiding_group], cards=[a, b]),
    ):
        with pytest.raises(InvalidBoardError):
            _plan(current, submitted, RoomRole.PLAYER, set())


def test_an_existing_id_sent_as_another_kind_is_refused() -> None:
    card = _text_card()
    current = Board(cards=[card])
    with pytest.raises(InvalidBoardError):
        _plan(current, Board(groups=[_group(id=card.id)], cards=[card]))
    with pytest.raises(InvalidBoardError):
        _plan(current, Board(groups=[_group(id=card.id)]))


def test_a_card_cannot_change_its_document_or_kind() -> None:
    document = uuid.uuid4()
    card = _doc_card(document)
    with pytest.raises(InvalidBoardError):
        _plan(Board(cards=[card]), Board(cards=[replace(card, document_id=uuid.uuid4())]))
    with pytest.raises(InvalidBoardError):
        _plan(
            Board(cards=[card]),
            Board(cards=[replace(card, document_id=None, text="now text")]),
        )


def test_a_text_card_needs_text() -> None:
    with pytest.raises(InvalidBoardError):
        _plan(Board(), Board(cards=[_text_card("   ")]))
    with pytest.raises(MapTextTooLongError):
        _plan(Board(), Board(cards=[_text_card("x" * 301)]))


def test_a_document_the_editor_doesnt_see_is_not_found() -> None:
    with pytest.raises(BoardDocumentNotFoundError):
        _plan(Board(), Board(cards=[_doc_card(uuid.uuid4())]), RoomRole.PLAYER, set())


def test_a_document_appears_at_most_once_hidden_cards_included() -> None:
    document = uuid.uuid4()
    with pytest.raises(InvalidBoardError):
        _plan(Board(), Board(cards=[_doc_card(document), _doc_card(document)]))
    # A Master-only text card hides nothing about Documents, but a Document
    # card the editor can't see still holds its Document's place.
    hidden = _doc_card(document)
    with pytest.raises(InvalidBoardError):
        plan_board_edit(
            Board(cards=[hidden]),
            Board(),
            Board(cards=[_doc_card(document)]),
            RoomRole.PLAYER,
            {document},
        )


def test_a_card_in_a_group_not_on_the_board_is_refused() -> None:
    with pytest.raises(InvalidBoardError):
        _plan(Board(), Board(cards=[_text_card(group_id=uuid.uuid4())]))


def test_a_label_keeps_the_place_it_was_dragged_to_only_while_it_exists() -> None:
    a, b = _text_card(), _text_card()
    two_way = _arrow(
        _card_end(a),
        _card_end(b),
        "Reliable",
        direction=ArrowDirection.BOTH,
        reverse_label="Brother",
        label_position=0.3,
        reverse_label_position=0.8,
    )
    no_label = _arrow(_card_end(a), _card_end(b), None, label_position=0.4)
    one_way = _arrow(
        _card_end(b), _card_end(a), "x", label_position=0.5, reverse_label_position=0.5
    )

    plan = _plan(Board(), Board(cards=[a, b], arrows=[two_way, no_label, one_way]))

    assert (plan.arrows[0].label_position, plan.arrows[0].reverse_label_position) == (0.3, 0.8)
    assert plan.arrows[1].label_position is None
    assert (plan.arrows[2].label_position, plan.arrows[2].reverse_label_position) == (0.5, None)


def test_a_label_place_outside_the_arrow_is_refused() -> None:
    a, b = _text_card(), _text_card()
    for position in (-0.1, 1.01):
        arrow = _arrow(_card_end(a), _card_end(b), "x", label_position=position)
        with pytest.raises(InvalidBoardError):
            _plan(Board(), Board(cards=[a, b], arrows=[arrow]))


def test_a_label_keeps_its_distance_from_the_arrow_only_with_a_place() -> None:
    a, b = _text_card(), _text_card()
    placed = _arrow(_card_end(a), _card_end(b), "x", label_position=0.3, label_offset=-40.5)
    unplaced = _arrow(_card_end(a), _card_end(b), "x", label_offset=25)
    unlabeled = _arrow(_card_end(b), _card_end(a), None, label_position=0.3, label_offset=10)

    plan = _plan(Board(), Board(cards=[a, b], arrows=[placed, unplaced, unlabeled]))

    assert plan.arrows[0].label_offset == -40.5
    assert plan.arrows[1].label_offset is None
    assert plan.arrows[2].label_offset is None
    assert plan.arrows[0].reverse_label_offset is None


def test_an_arrows_bend_is_kept_within_the_limit_and_refused_beyond_it() -> None:
    a, b = _text_card(), _text_card()
    bent = _arrow(_card_end(a), _card_end(b), None, bend=-120.5)
    automatic = _arrow(_card_end(b), _card_end(a), None)

    plan = _plan(Board(), Board(cards=[a, b], arrows=[bent, automatic]))

    assert plan.arrows[0].bend == -120.5
    assert plan.arrows[1].bend is None
    for bend in (5000.5, -5001, float("nan"), float("inf")):
        arrow = _arrow(_card_end(a), _card_end(b), None, bend=bend)
        with pytest.raises(InvalidBoardError):
            _plan(Board(), Board(cards=[a, b], arrows=[arrow]))


def test_an_arrows_line_style_and_heads_default_and_are_kept() -> None:
    # Ticket #499: a relation is solid with filled arrowheads unless chosen
    # otherwise, and the choice of each end survives a save whatever the
    # direction (the direction says which heads are drawn).
    a, b = _text_card(), _text_card()
    plain = _arrow(_card_end(a), _card_end(b), None)
    styled = _arrow(
        _card_end(b),
        _card_end(a),
        None,
        direction=ArrowDirection.NONE,
        line_style=LineStyle.DOTTED,
        head=ArrowHead.OPEN,
        reverse_head=ArrowHead.DOT,
    )

    plan = _plan(Board(), Board(cards=[a, b], arrows=[plain, styled]))

    assert (plan.arrows[0].line_style, plan.arrows[0].head, plan.arrows[0].reverse_head) == (
        LineStyle.SOLID,
        ArrowHead.FILLED,
        ArrowHead.FILLED,
    )
    assert (plan.arrows[1].line_style, plan.arrows[1].head, plan.arrows[1].reverse_head) == (
        LineStyle.DOTTED,
        ArrowHead.OPEN,
        ArrowHead.DOT,
    )
    assert {style.value for style in LineStyle} == {"solid", "dashed", "dotted"}
    assert {head.value for head in ArrowHead} == {"filled", "open", "dot"}


def test_an_arrows_sides_and_label_orientation_default_and_are_kept() -> None:
    # Ticket #500: both ends are automatic and the labels horizontal unless
    # chosen otherwise; each end keeps its own side, on a card and on a group.
    a, b = _text_card(), _text_card()
    group = _group("G")
    plain = _arrow(_card_end(a), _card_end(b), "ally of")
    fixed = _arrow(
        _card_end(b),
        _group_end(group),
        "rival of",
        from_side=ArrowSide.TOP,
        to_side=ArrowSide.LEFT,
        label_orientation=LabelOrientation.ALONG,
    )
    one_end = _arrow(_group_end(group), _card_end(a), None, to_side=ArrowSide.BOTTOM)

    plan = _plan(Board(), Board(groups=[group], cards=[a, b], arrows=[plain, fixed, one_end]))

    assert [(x.from_side, x.to_side, x.label_orientation) for x in plan.arrows] == [
        (None, None, LabelOrientation.HORIZONTAL),
        (ArrowSide.TOP, ArrowSide.LEFT, LabelOrientation.ALONG),
        (None, ArrowSide.BOTTOM, LabelOrientation.HORIZONTAL),
    ]
    assert {side.value for side in ArrowSide} == {"top", "right", "bottom", "left"}
    assert {way.value for way in LabelOrientation} == {"horizontal", "along"}


def test_an_arrows_label_takes_120_characters_and_no_more() -> None:
    # Ticket #500 AC8: the limit of spec 28 went from 60 to 120, for both
    # labels of a two-way arrow.
    assert MAX_LABEL_LENGTH == 120
    a, b = _text_card(), _text_card()
    longest = "x" * 120
    arrow = _arrow(
        _card_end(a), _card_end(b), longest, direction=ArrowDirection.BOTH, reverse_label=longest
    )
    (kept,) = _plan(Board(), Board(cards=[a, b], arrows=[arrow])).arrows
    assert (kept.label, kept.reverse_label) == (longest, longest)

    too_long = "x" * 121
    for longer in (replace(arrow, label=too_long), replace(arrow, reverse_label=too_long)):
        with pytest.raises(MapTextTooLongError) as error:
            _plan(Board(), Board(cards=[a, b], arrows=[longer]))
        assert error.value.params == {"field": "@errors.map.fields.label", "max": 120}


def test_a_label_farther_than_the_board_allows_is_refused() -> None:
    a, b = _text_card(), _text_card()
    for offset in (-2000.5, 2001):
        arrow = _arrow(_card_end(a), _card_end(b), "x", label_position=0.5, label_offset=offset)
        with pytest.raises(InvalidBoardError):
            _plan(Board(), Board(cards=[a, b], arrows=[arrow]))


def test_a_label_past_an_end_keeps_its_place_only_at_that_end() -> None:
    # Ticket #519.
    a, b = _text_card(), _text_card()
    two_way = _arrow(
        _card_end(a),
        _card_end(b),
        "Reliable",
        direction=ArrowDirection.BOTH,
        reverse_label="Brother",
        label_position=1,
        label_past=2000,
        reverse_label_position=0,
        reverse_label_past=120.5,
    )
    inside = _arrow(_card_end(a), _card_end(b), "x", label_position=0.5, label_past=30)
    unplaced = _arrow(_card_end(a), _card_end(b), "x", label_past=30)
    unlabeled = _arrow(_card_end(a), _card_end(b), None, label_position=1, label_past=30)

    plan = _plan(Board(), Board(cards=[a, b], arrows=[two_way, inside, unplaced, unlabeled]))

    assert [(arrow.label_past, arrow.reverse_label_past) for arrow in plan.arrows] == [
        (2000, 120.5),
        (None, None),
        (None, None),
        (None, None),
    ]


@pytest.mark.parametrize("past", [-1, 2000.5, float("inf"), float("nan")])
def test_a_label_farther_past_an_end_than_the_board_allows_is_refused(past: float) -> None:
    a, b = _text_card(), _text_card()
    for fields in (
        {"label_position": 1, "label_past": past},
        {"reverse_label_position": 0, "reverse_label_past": past},
    ):
        arrow = _arrow(
            _card_end(a),
            _card_end(b),
            "x",
            direction=ArrowDirection.BOTH,
            reverse_label="y",
            **fields,
        )
        with pytest.raises(InvalidBoardError):
            _plan(Board(), Board(cards=[a, b], arrows=[arrow]))


def test_an_arrow_end_not_on_the_board_or_to_itself_is_refused() -> None:
    a, b = _text_card(), _text_card()
    group = _group()
    for arrow in (
        _arrow(_card_end(a), ArrowEnd(card_id=uuid.uuid4())),
        _arrow(_card_end(a), ArrowEnd(group_id=uuid.uuid4())),
        _arrow(_card_end(a), _card_end(a)),
        _arrow(_group_end(group), _group_end(group)),
    ):
        with pytest.raises(InvalidBoardError):
            _plan(Board(), Board(groups=[group], cards=[a, b], arrows=[arrow]))


def test_only_a_master_marks_something_master_only() -> None:
    a, b = _text_card(), _text_card()
    with pytest.raises(MasterOnlyNotAllowedError):
        _plan(Board(), Board(cards=[_text_card(master_only=True)]), RoomRole.PLAYER, set())
    with pytest.raises(MasterOnlyNotAllowedError):
        _plan(
            Board(),
            Board(cards=[a, b], arrows=[_arrow(_card_end(a), _card_end(b), master_only=True)]),
            RoomRole.PLAYER,
            set(),
        )
    plan = _plan(Board(), Board(cards=[_text_card(master_only=True)]))
    assert plan.cards[0].master_only is True


@pytest.mark.parametrize(
    ("x", "y"), [(math.inf, 0.0), (0.0, math.nan), (100_001.0, 0.0), (0.0, -100_001.0)]
)
def test_a_card_position_out_of_range_is_refused(x: float, y: float) -> None:
    with pytest.raises(InvalidBoardError):
        _plan(Board(), Board(cards=[_text_card(x=x, y=y)]))


@pytest.mark.parametrize(
    ("width", "height"), [(39.0, 100.0), (100.0, 39.0), (20_001.0, 100.0), (100.0, 20_001.0)]
)
def test_a_group_size_out_of_range_is_refused(width: float, height: float) -> None:
    with pytest.raises(InvalidBoardError):
        _plan(Board(), Board(groups=[_group(width=width, height=height)]))


def test_a_group_position_out_of_range_is_refused() -> None:
    with pytest.raises(InvalidBoardError):
        _plan(Board(), Board(groups=[_group(x=math.inf)]))


def test_the_caps_count_hidden_cards_groups_and_arrows() -> None:
    hidden_document = uuid.uuid4()
    hidden = _doc_card(hidden_document)
    hidden_group = _group()
    in_hidden_group = _doc_card(uuid.uuid4(), group_id=hidden_group.id)
    current = Board(groups=[hidden_group], cards=[hidden, in_hidden_group])

    cards = [_text_card() for _ in range(MAX_CARDS_PER_MAP - 1)]
    with pytest.raises(MapLimitError) as error:
        _plan(current, Board(cards=cards), RoomRole.PLAYER, set())
    assert error.value.key == "errors.map.tooManyCards"

    groups = [_group() for _ in range(MAX_GROUPS_PER_MAP)]
    with pytest.raises(MapLimitError) as error:
        _plan(current, Board(groups=groups), RoomRole.PLAYER, set())
    assert error.value.key == "errors.map.tooManyGroups"


def test_the_arrow_cap_counts_hidden_arrows_that_survive_the_edit() -> None:
    a, b = _text_card(), _text_card()
    secret_arrows = [
        _arrow(_card_end(a), _card_end(b), master_only=True) for _ in range(MAX_ARROWS_PER_MAP)
    ]
    current = Board(cards=[a, b], arrows=secret_arrows)
    new_arrow = _arrow(_card_end(a), _card_end(b))

    with pytest.raises(MapLimitError) as error:
        _plan(current, Board(cards=[a, b], arrows=[new_arrow]), RoomRole.PLAYER, set())
    assert error.value.key == "errors.map.tooManyArrows"

    # Deleting card `b` takes the hidden arrows with it: they no longer count.
    c = _text_card()
    plan = _plan(
        current,
        Board(cards=[a, c], arrows=[_arrow(_card_end(a), _card_end(c))]),
        RoomRole.PLAYER,
        set(),
    )
    assert plan.delete_card_ids == {b.id}


def test_document_card_counts_count_only_visible_documents() -> None:
    seen, hidden = uuid.uuid4(), uuid.uuid4()
    first, second = uuid.uuid4(), uuid.uuid4()
    counts = document_card_counts(
        {first: [_doc_card(seen), _doc_card(hidden), _text_card()], second: []}, {seen}
    )
    assert counts == {first: 1, second: 0}


def test_an_arrow_end_names_its_card_or_its_group() -> None:
    card_id, group_id = uuid.uuid4(), uuid.uuid4()
    assert ArrowEnd(card_id=card_id).id == card_id
    assert ArrowEnd(group_id=group_id).id == group_id


def test_map_colors_fit_their_column_and_include_the_extended_palette() -> None:
    values = {color.value for color in MapColor}
    assert {"orange", "midnight", "champagne", "lime"} <= values
    assert all(len(value) <= 10 for value in values)


# --- Relations lost with an end the editor deletes (ticket #508) ----------------


def test_a_hidden_arrow_is_lost_with_its_end_and_comes_back_with_it() -> None:
    seen = uuid.uuid4()
    mira, rook = _doc_card(seen), _doc_card(uuid.uuid4())
    x = _text_card()
    group = _group("Coterie")
    secret = _arrow(_card_end(x), _card_end(mira), "sire", master_only=True, bend=40.0)
    to_hidden_card = _arrow(_card_end(rook), _card_end(x))
    from_group = _arrow(_group_end(group), _card_end(rook))
    shown = _arrow(_card_end(x), _group_end(group))
    full = Board(
        groups=[group],
        cards=[mira, rook, x],
        arrows=[secret, to_hidden_card, from_group, shown],
    )

    # The Player deletes the text card and the group.
    lost_plan = _plan(full, Board(cards=[mira]), RoomRole.PLAYER, {seen})
    assert lost_plan.lost_arrows == [
        LostArrow(secret, None, mira.document_id, lost_by=OTHER),
        LostArrow(to_hidden_card, rook.document_id, None, lost_by=OTHER),
        LostArrow(from_group, None, rook.document_id, lost_by=OTHER),
    ]
    assert lost_plan.arrows == []

    # Undoing it brings back what they saw; the rest follows.
    after = Board(cards=[mira, rook])
    back = _plan(
        after,
        Board(groups=[group], cards=[mira, x], arrows=[shown]),
        RoomRole.PLAYER,
        {seen},
        lost=lost_plan.lost_arrows,
    )
    assert list(back.arrows) == [shown, secret, to_hidden_card, from_group]
    assert back.settled_arrow_ids == {secret.id, to_hidden_card.id, from_group.id}
    assert back.lost_arrows == []


def test_a_lost_arrow_stays_lost_until_both_ends_are_back() -> None:
    a, b, new = _text_card("a"), _text_card("b"), _text_card("new")
    lost = [LostArrow(_arrow(_card_end(a), _card_end(b), master_only=True))]

    one_end = _plan(Board(cards=[new]), Board(cards=[new, a]), RoomRole.PLAYER, lost=lost)
    assert one_end.arrows == []
    other_end = _plan(Board(cards=[a]), Board(cards=[a, b]), RoomRole.PLAYER, lost=lost)
    assert other_end.settled_arrow_ids == {lost[0].arrow.id}
    # Only a save that brings an end back looks for them.
    unrelated = _plan(Board(cards=[a, b]), Board(cards=[a, b, new]), RoomRole.PLAYER, lost=lost)
    assert unrelated.arrows == []


def test_an_end_reused_for_something_else_brings_nothing_back() -> None:
    document, other = uuid.uuid4(), uuid.uuid4()
    x, y = _doc_card(document), _text_card()
    lost = [LostArrow(_arrow(_card_end(x), _card_end(y), master_only=True), document, None)]
    current = Board(cards=[y])

    for submitted in (
        Board(cards=[y, replace(x, document_id=other)]),
        Board(cards=[y, _text_card(id=x.id)]),
        Board(groups=[_group(id=x.id)], cards=[y]),
    ):
        plan = _plan(current, submitted, RoomRole.PLAYER, {document, other}, lost=lost)
        assert plan.arrows == []
    assert _plan(current, Board(cards=[y, x]), RoomRole.PLAYER, {document}, lost=lost).arrows


def test_a_lost_arrow_whose_id_is_in_use_stays_lost() -> None:
    a, b = _text_card(), _text_card()
    arrow = _arrow(_card_end(a), _card_end(b), "old")
    lost = [LostArrow(arrow)]
    sent_again = replace(arrow, label="new")

    plan = _plan(Board(cards=[a]), Board(cards=[a, b], arrows=[sent_again]), lost=lost)
    assert list(plan.arrows) == [sent_again]
    on_another_map = _plan(
        Board(cards=[a]), Board(cards=[a, b]), foreign=frozenset({arrow.id}), lost=lost
    )
    assert on_another_map.arrows == []


def test_a_full_map_leaves_the_lost_arrow_out_without_an_error() -> None:
    a, b, x = _text_card(), _text_card(), _text_card()
    arrows = [_arrow(_card_end(a), _card_end(b)) for _ in range(MAX_ARROWS_PER_MAP - 1)]
    lost = [LostArrow(_arrow(_card_end(a), _card_end(x), master_only=True)) for _ in range(2)]

    plan = _plan(
        Board(cards=[a, b], arrows=arrows),
        Board(cards=[a, b, x], arrows=arrows),
        RoomRole.PLAYER,
        lost=lost,
    )

    assert len(plan.arrows) == MAX_ARROWS_PER_MAP
    assert plan.settled_arrow_ids == {lost[0].arrow.id}


def test_a_lost_arrow_the_editor_would_now_see_stays_lost() -> None:
    m, y = _text_card("M", master_only=True), _text_card("Y")
    arrow = _arrow(_card_end(m), _card_end(y), "secret")
    lost = _plan(Board(cards=[m, y], arrows=[arrow]), Board(), RoomRole.PLAYER).lost_arrows
    assert lost == [LostArrow(arrow, from_master_only=True, lost_by=OTHER)]

    # The Master shows M meanwhile, or the Player sends M's id again.
    shown = replace(m, master_only=False)
    for current, submitted in (
        (Board(cards=[shown]), Board(cards=[shown, y])),
        (Board(), Board(cards=[shown, y])),
    ):
        assert _plan(current, submitted, RoomRole.PLAYER, lost=lost).arrows == []
    # Nor does it come back when a Master restores Y beside that other M.
    assert _plan(Board(cards=[shown]), Board(cards=[shown, y]), lost=lost).arrows == []

    assert _plan(Board(cards=[m]), Board(cards=[y]), RoomRole.PLAYER, lost=lost).arrows == [arrow]
    # A Master-only relation shows to nobody new.
    secret = [replace(lost[0], arrow=replace(arrow, master_only=True))]
    assert _plan(Board(cards=[shown]), Board(cards=[shown, y]), RoomRole.PLAYER, lost=secret).arrows


def test_a_lost_arrow_of_a_group_the_editor_now_sees_stays_lost() -> None:
    group, y = _group(), _text_card("Y")
    held = _text_card("held", master_only=True, group_id=group.id)
    arrow = _arrow(_group_end(group), _card_end(y), "secret")
    lost = _plan(
        Board(groups=[group], cards=[held, y], arrows=[arrow]), Board(), RoomRole.PLAYER
    ).lost_arrows
    assert lost == [LostArrow(arrow, lost_by=OTHER)]

    reused = _plan(Board(), Board(groups=[group], cards=[y]), RoomRole.PLAYER, lost=lost)
    assert reused.arrows == []
    assert reused.settled_arrow_ids == {arrow.id}
    still_hidden = Board(groups=[group], cards=[held])
    assert _plan(still_hidden, Board(cards=[y]), RoomRole.PLAYER, lost=lost).arrows == [arrow]


def test_a_deleted_group_takes_along_the_arrows_already_lost_on_it() -> None:
    group, y = _group(), _text_card("Y")
    held = _text_card("held", master_only=True, group_id=group.id)
    open_arrow = _arrow(_group_end(group), _card_end(y), "secret")
    secret = _arrow(_group_end(group), _card_end(y), master_only=True)
    lost = _plan(
        Board(groups=[group], cards=[held, y], arrows=[open_arrow, secret]),
        Board(),
        RoomRole.PLAYER,
    ).lost_arrows

    # The Master deletes the group while its arrows are lost.
    deleted = _plan(Board(groups=[group], cards=[held]), Board(), lost=lost)

    assert deleted.settled_arrow_ids == {open_arrow.id}
    # An arrow lost in this very save is kept, whatever was kept under its id.
    hidden = _doc_card(uuid.uuid4())
    again = _arrow(_group_end(group), _card_end(hidden), id=open_arrow.id)
    relost = _plan(
        Board(groups=[group], cards=[hidden], arrows=[again]),
        Board(),
        RoomRole.PLAYER,
        set(),
        lost=lost,
    )
    assert [kept.arrow for kept in relost.lost_arrows] == [again]
    assert relost.settled_arrow_ids == frozenset()


def test_a_group_id_brings_an_arrow_back_only_for_who_deleted_the_group() -> None:
    hidden = _doc_card(uuid.uuid4())
    group = _group()
    arrow = _arrow(_group_end(group), _card_end(hidden), "secret")
    before = Board(groups=[group], cards=[hidden], arrows=[arrow])
    lost = _plan(before, Board(), RoomRole.PLAYER, set()).lost_arrows
    after = Board(cards=[hidden])
    back = Board(groups=[group])

    assert _plan(after, back, RoomRole.PLAYER, set(), lost=lost).arrows == [arrow]
    assert _plan(after, Board(groups=[group], cards=[hidden]), lost=lost, editor=CREATOR).arrows
    for kept in (lost, [replace(lost[0], lost_by=None)]):
        reused = _plan(after, back, RoomRole.PLAYER, set(), lost=kept, editor=CREATOR)
        assert reused.arrows == []
        assert reused.settled_arrow_ids == {arrow.id}
    # A Master-only arrow comes back whoever restores the group.
    secret = [replace(lost[0], arrow=replace(arrow, master_only=True))]
    assert _plan(after, back, RoomRole.PLAYER, set(), lost=secret, editor=CREATOR).arrows
