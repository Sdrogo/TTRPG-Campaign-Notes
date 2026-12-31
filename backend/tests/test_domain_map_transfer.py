import uuid
from collections.abc import Sequence
from dataclasses import replace
from datetime import UTC, datetime
from typing import Any

import pytest

from app.domain.geographic_maps import Area, GeoBoard, LabelSide, Link, LinkEnd, Pin
from app.domain.import_files import ImportFile, ImportRefusedError, parse_file
from app.domain.imports import validate_files
from app.domain.map_transfer import (
    UnreadableMapError,
    map_name,
    map_to_json,
    plan_map,
    read_map,
    to_source_map,
)
from app.domain.models import DocumentVisibility
from app.domain.relationship_maps import (
    ArrowDirection,
    ArrowEnd,
    ArrowHead,
    ArrowSide,
    Board,
    CardSize,
    LabelOrientation,
    LabelSize,
    LineStyle,
    MapArrow,
    MapCard,
    MapColor,
    MapKind,
    RelationshipMap,
)
from app.domain.room_copy import SourceMap, copy_map

NOW = datetime(2026, 10, 19, tzinfo=UTC)


def _card(document_id: uuid.UUID | None = None, text: str | None = None) -> MapCard:
    return MapCard(
        id=uuid.uuid4(),
        document_id=document_id,
        text=text,
        group_id=None,
        caption=None,
        size=CardSize.NORMAL,
        master_only=False,
        color=MapColor.DEFAULT,
        struck=False,
        x=0,
        y=0,
    )


def _arrow(from_end: ArrowEnd, to_end: ArrowEnd) -> MapArrow:
    return MapArrow(
        id=uuid.uuid4(),
        from_end=from_end,
        to_end=to_end,
        direction=ArrowDirection.FORWARD,
        label=None,
        reverse_label=None,
        color=MapColor.DEFAULT,
        master_only=False,
    )


def _map(**fields: Any) -> RelationshipMap:
    return RelationshipMap(
        id=uuid.uuid4(),
        room_id=uuid.uuid4(),
        name="Court",
        description="",
        visibility=DocumentVisibility.ROOM,
        created_by=uuid.uuid4(),
        created_at=NOW,
        updated_at=NOW,
        **fields,
    )


def test_a_copied_map_leaves_out_what_points_outside_the_copy() -> None:
    kept, gone = uuid.uuid4(), uuid.uuid4()
    kept_card, gone_card = _card(kept), _card(gone)
    area_kept = Area(
        uuid.uuid4(),
        None,
        "Square",
        None,
        None,
        ((0, 0), (1, 0), (1, 1)),
        MapColor.DEFAULT,
        False,
        True,
        False,
    )
    area_gone = Area(
        uuid.uuid4(),
        gone,
        None,
        None,
        None,
        ((0, 0), (1, 0), (1, 1)),
        MapColor.DEFAULT,
        False,
        True,
        False,
    )
    pin_gone = Pin(uuid.uuid4(), gone, None, None, 1, 1, LabelSide.RIGHT, MapColor.DEFAULT, False)
    link = Link(
        uuid.uuid4(),
        LinkEnd(area_id=area_kept.id),
        LinkEnd(pin_id=pin_gone.id),
        ArrowDirection.NONE,
        None,
        None,
        MapColor.DEFAULT,
        False,
    )
    source = SourceMap(
        map=_map(kind=MapKind.GEOGRAPHIC, plane_width=100, plane_height=100),
        board=Board(
            cards=[kept_card, gone_card],
            arrows=[_arrow(ArrowEnd(card_id=kept_card.id), ArrowEnd(card_id=gone_card.id))],
        ),
        geo=GeoBoard(areas=[area_kept, area_gone], pins=[pin_gone], links=[link]),
        linked_document_ids=(kept, gone),
    )
    new_kept = uuid.uuid4()

    copied = copy_map(source, uuid.uuid4(), uuid.uuid4(), {kept: new_kept}, {})

    assert [card.document_id for card in copied.board.cards] == [new_kept]
    assert copied.board.arrows == []
    assert [area.name for area in copied.geo.areas] == ["Square"]
    assert copied.geo.pins == [] and copied.geo.links == []
    assert copied.linked_document_ids == (new_kept,)


def _read(**fields: Any) -> Any:
    return read_map({"id": str(uuid.uuid4()), "name": "Board", **fields})


@pytest.mark.parametrize(
    "fields",
    [
        {"cards": "not a list"},
        {"cards": ["not an object"]},
        {"cards": [{"id": "nope", "x": 0, "y": 0}]},
        {"cards": [{"id": str(uuid.uuid4()), "x": True, "y": 0}]},
        {"cards": [{"id": str(uuid.uuid4()), "x": float("inf"), "y": 0}]},
        {"cards": [{"id": str(uuid.uuid4()), "x": 0, "y": 0, "color": "plaid"}]},
        {"cards": [{"id": str(uuid.uuid4()), "x": 0, "y": 0, "text": 3}]},
        {"plane_width": "wide"},
        {"plane_width": True},
        {"arrows": [{"id": str(uuid.uuid4()), "from_end": {}, "to_end": {}}]},
        {"links": [{"id": str(uuid.uuid4()), "from_end": {}, "to_end": {}}]},
        {"areas": [{"id": str(uuid.uuid4()), "points": [[0, 0, 0]]}]},
        {"kind": "mention"},
    ],
)
def test_a_map_with_a_field_of_the_wrong_kind_is_unreadable(fields: dict[str, Any]) -> None:
    with pytest.raises(UnreadableMapError):
        _read(**fields)


def test_a_map_reads_with_defaults_and_names_itself_even_when_unreadable() -> None:
    read = _read(plane_width=500, cards=[{"id": str(uuid.uuid4()), "text": "Hi", "x": 1, "y": 2}])

    assert read.kind is MapKind.FREE and read.plane_width == 500
    assert read.board.cards[0].color is MapColor.DEFAULT
    assert map_name({"name": "  Court "}) == "Court"
    assert map_name("nope") == "" and map_name({"name": 3}) == ""


def test_a_players_master_only_link_is_left_out() -> None:
    first, second = uuid.uuid4(), uuid.uuid4()
    read = _read(
        kind="geographic",
        pins=[
            {"id": str(first), "name": "A", "x": 1, "y": 1},
            {"id": str(second), "name": "B", "x": 2, "y": 2},
        ],
        links=[
            {
                "id": str(uuid.uuid4()),
                "from_end": {"pin_id": str(first)},
                "to_end": {"pin_id": str(second)},
                "master_only": True,
            }
        ],
    )

    planned = plan_map(
        read, "0:map:0", "f.json", (DocumentVisibility.ROOM, False), {}, set(), False
    )

    assert planned.master_only_dropped == 1 and planned.geo.links == []
    assert planned.document_count == 0


def test_maps_must_be_a_list_of_objects_and_within_the_cap() -> None:
    for maps in ('"x"', '["x"]'):
        with pytest.raises(ImportRefusedError):
            parse_file("a.json", f'{{"documents": [{{"name": "A"}}], "maps": {maps}}}'.encode())
    file = parse_file("a.json", b'{"documents": [{"name": "A"}]}')
    many = ImportFile("a.json", file.documents, maps=tuple({} for _ in range(101)))

    with pytest.raises(ImportRefusedError) as raised:
        validate_files([many])

    assert raised.value.key == "errors.import.tooManyMaps"


def test_an_arrows_look_survives_export_import_and_room_copy() -> None:
    # Ticket #499 AC13: line style and one arrowhead shape per end.
    a, b = _card(text="A"), _card(text="B")
    styled = replace(
        _arrow(ArrowEnd(card_id=a.id), ArrowEnd(card_id=b.id)),
        direction=ArrowDirection.BOTH,
        line_style=LineStyle.DASHED,
        head=ArrowHead.DOT,
        reverse_head=ArrowHead.OPEN,
    )
    plain = _arrow(ArrowEnd(card_id=b.id), ArrowEnd(card_id=a.id))
    board = Board(cards=[a, b], arrows=[styled, plain])
    exported = map_to_json(_map(), board, GeoBoard(), None, [])

    def looks(arrows: Sequence[MapArrow]) -> list[tuple[str, str, str]]:
        return [(x.line_style.value, x.head.value, x.reverse_head.value) for x in arrows]

    assert [(x["line_style"], x["head"], x["reverse_head"]) for x in exported["arrows"]] == [
        ("dashed", "dot", "open"),
        ("solid", "filled", "filled"),
    ]
    assert looks(read_map(exported).board.arrows) == [
        ("dashed", "dot", "open"),
        ("solid", "filled", "filled"),
    ]

    copied = copy_map(SourceMap(_map(), board), uuid.uuid4(), uuid.uuid4(), {}, {})
    assert sorted(looks(copied.board.arrows)) == [
        ("dashed", "dot", "open"),
        ("solid", "filled", "filled"),
    ]

    # A file from before the ticket has none of the three: the defaults.
    for arrow in exported["arrows"]:
        del arrow["line_style"], arrow["head"], arrow["reverse_head"]
    assert looks(read_map(exported).board.arrows) == [("solid", "filled", "filled")] * 2

    # A value the app doesn't know makes the file unreadable, like a color.
    exported["arrows"][0]["line_style"] = "wavy"
    with pytest.raises(UnreadableMapError):
        read_map(exported)


def test_an_arrows_sides_orientation_and_long_label_survive_export_import_and_copy() -> None:
    # Ticket #500 AC13.
    a, b = _card(text="A"), _card(text="B")
    long_label = "y" * 120
    fixed = replace(
        _arrow(ArrowEnd(card_id=a.id), ArrowEnd(card_id=b.id)),
        label=long_label,
        from_side=ArrowSide.BOTTOM,
        to_side=ArrowSide.RIGHT,
        label_orientation=LabelOrientation.ALONG,
    )
    plain = replace(_arrow(ArrowEnd(card_id=b.id), ArrowEnd(card_id=a.id)), label="short")
    board = Board(cards=[a, b], arrows=[fixed, plain])
    exported = map_to_json(_map(), board, GeoBoard(), None, [])

    def kept(arrows: Sequence[MapArrow]) -> list[tuple[str | None, ...]]:
        return [
            (
                x.label,
                None if x.from_side is None else x.from_side.value,
                None if x.to_side is None else x.to_side.value,
                x.label_orientation.value,
            )
            for x in arrows
        ]

    expected: list[tuple[str | None, ...]] = [
        (long_label, "bottom", "right", "along"),
        ("short", None, None, "horizontal"),
    ]
    assert [
        (x["label"], x["from_side"], x["to_side"], x["label_orientation"])
        for x in exported["arrows"]
    ] == expected
    assert kept(read_map(exported).board.arrows) == expected

    copied = copy_map(SourceMap(_map(), board), uuid.uuid4(), uuid.uuid4(), {}, {})
    assert sorted(kept(copied.board.arrows), key=str) == sorted(expected, key=str)

    # A file from before the ticket has none of the three: automatic ends,
    # horizontal labels.
    for arrow in exported["arrows"]:
        del arrow["from_side"], arrow["to_side"], arrow["label_orientation"]
    assert [x[1:] for x in kept(read_map(exported).board.arrows)] == [
        (None, None, "horizontal")
    ] * 2

    # A value the app doesn't know makes the file unreadable, like a color.
    for field, value in (("from_side", "middle"), ("to_side", 3), ("label_orientation", "up")):
        broken = map_to_json(_map(), board, GeoBoard(), None, [])
        broken["arrows"][0][field] = value
        with pytest.raises(UnreadableMapError):
            read_map(broken)


def test_a_label_past_an_end_survives_export_import_and_copy() -> None:
    # Ticket #519 AC8.
    a, b = _card(text="A"), _card(text="B")
    arrow = replace(
        _arrow(ArrowEnd(card_id=a.id), ArrowEnd(card_id=b.id)),
        direction=ArrowDirection.BOTH,
        label="x",
        reverse_label="y",
        label_position=1.0,
        label_offset=-40.0,
        label_past=200.0,
        reverse_label_position=0.0,
        reverse_label_offset=12.0,
        reverse_label_past=75.5,
    )
    board = Board(cards=[a, b], arrows=[arrow])
    exported = map_to_json(_map(), board, GeoBoard(), None, [])

    def places(x: MapArrow) -> tuple[float | None, ...]:
        return (
            x.label_position,
            x.label_offset,
            x.label_past,
            x.reverse_label_position,
            x.reverse_label_offset,
            x.reverse_label_past,
        )

    assert places(read_map(exported).board.arrows[0]) == places(arrow)
    copied = copy_map(SourceMap(_map(), board), uuid.uuid4(), uuid.uuid4(), {}, {})
    assert places(copied.board.arrows[0]) == places(arrow)

    # A file from before the ticket has neither: the labels sit beside the ends.
    del exported["arrows"][0]["label_past"], exported["arrows"][0]["reverse_label_past"]
    assert places(read_map(exported).board.arrows[0]) == (1.0, -40.0, None, 0.0, 12.0, None)

    exported["arrows"][0]["label_past"] = "far"
    with pytest.raises(UnreadableMapError):
        read_map(exported)


def test_an_arrows_bend_survives_export_and_import_and_is_optional_in_files() -> None:
    a, b = _card(text="A"), _card(text="B")
    bent = replace(_arrow(ArrowEnd(card_id=a.id), ArrowEnd(card_id=b.id)), bend=-75.5)
    automatic = _arrow(ArrowEnd(card_id=b.id), ArrowEnd(card_id=a.id))
    exported = map_to_json(
        _map(), Board(cards=[a, b], arrows=[bent, automatic]), GeoBoard(), None, []
    )

    read = read_map(exported)
    assert [arrow.bend for arrow in read.board.arrows] == [-75.5, None]

    # A file from before spec 67 has no `bend` at all.
    for arrow in exported["arrows"]:
        del arrow["bend"]
    assert [arrow.bend for arrow in read_map(exported).board.arrows] == [None, None]


def test_a_maps_meanings_survive_export_and_import_and_are_optional() -> None:
    """Spec 68 Decision 14: `color_legend` goes out only when set; reading it
    skips colors the palette lacks and non-text meanings, planning it cleans
    it, and a meaning too long makes the map invalid."""
    plain = map_to_json(_map(), Board(), GeoBoard(), None, [])
    assert "color_legend" not in plain
    assert read_map(plain).color_legend == {}

    exported = map_to_json(
        _map(),
        Board(),
        GeoBoard(),
        None,
        [],
        {MapColor.RED: "Rival", MapColor.PINK: "Love interest"},
    )
    assert exported["color_legend"] == {"red": "Rival", "pink": "Love interest"}
    exported["color_legend"].update({"teal": "Unknown", "green": 3, "gold": " Sire "})
    read = read_map(exported)
    assert read.color_legend == {
        MapColor.RED: "Rival",
        MapColor.PINK: "Love interest",
        MapColor.GOLD: " Sire ",
    }

    planned = plan_map(read, "0:map:0", "f.json", (DocumentVisibility.ROOM, False), {}, set(), True)
    assert planned.color_legend == {
        MapColor.RED: "Rival",
        MapColor.GOLD: "Sire",
        MapColor.PINK: "Love interest",
    }
    assert to_source_map(planned, uuid.uuid4(), uuid.uuid4(), NOW).map.color_legend == (
        planned.color_legend
    )

    too_long = read_map({**exported, "color_legend": {"red": "x" * 41}})
    skipped = plan_map(
        too_long, "0:map:0", "f.json", (DocumentVisibility.ROOM, False), {}, set(), True
    )
    assert skipped.skipped is not None

    with pytest.raises(UnreadableMapError):
        read_map({**exported, "color_legend": ["red"]})


def test_a_geographic_maps_label_size_survives_export_import_and_room_copy() -> None:
    """#543: `label_size` goes out only when a geographic map's names aren't
    medium; a file without it reads as medium, and a value that isn't one of
    the three makes the map unreadable."""
    plane: dict[str, Any] = {"kind": MapKind.GEOGRAPHIC, "plane_width": 800, "plane_height": 600}
    medium = map_to_json(_map(**plane), Board(), GeoBoard(), None, [])
    assert "label_size" not in medium
    assert read_map(medium).label_size is LabelSize.MEDIUM
    # A free map never writes it, whatever its row holds.
    assert "label_size" not in map_to_json(
        _map(label_size=LabelSize.LARGE), Board(), GeoBoard(), None, []
    )

    large = _map(**plane, label_size=LabelSize.LARGE)
    exported = map_to_json(large, Board(), GeoBoard(), None, [])
    assert exported["label_size"] == "large"
    read = read_map(exported)
    assert read.label_size is LabelSize.LARGE
    planned = plan_map(read, "0:map:0", "f.json", (DocumentVisibility.ROOM, False), {}, set(), True)
    assert planned.skipped is None and planned.label_size is LabelSize.LARGE
    created = to_source_map(planned, uuid.uuid4(), uuid.uuid4(), NOW).map
    assert created.label_size is LabelSize.LARGE

    copied = copy_map(SourceMap(large, Board(), GeoBoard(), ()), uuid.uuid4(), uuid.uuid4(), {}, {})
    assert copied is not None and copied.map.label_size is LabelSize.LARGE

    for wrong in ("huge", 3, ["large"]):
        with pytest.raises(UnreadableMapError):
            read_map({**exported, "label_size": wrong})


def test_a_copied_maps_preset_link_follows_the_copied_preset() -> None:
    old_preset, new_preset = uuid.uuid4(), uuid.uuid4()
    linked = SourceMap(map=_map(legend_preset_id=old_preset))
    own = SourceMap(map=_map(color_legend={MapColor.RED: "Rival"}))

    copied = copy_map(linked, uuid.uuid4(), uuid.uuid4(), {}, {}, {old_preset: new_preset})
    assert copied.map.legend_preset_id == new_preset
    copied_own = copy_map(own, uuid.uuid4(), uuid.uuid4(), {}, {})
    assert copied_own.map.legend_preset_id is None
    assert copied_own.map.color_legend == {MapColor.RED: "Rival"}
