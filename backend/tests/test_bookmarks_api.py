"""Bookmarks and the Master's spotlight (ticket #450, D-54): every route of
`app/api/bookmarks.py`, with a Master and two Players, the visibility filter
on the list (AC12-AC15), the cascades (AC16) and the personal data (AC17);
then the same for maps (ticket #467)."""

import io
import uuid
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from PIL import Image
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import bookmarks_repo
from app.db.models import AuditLogRow, BookmarkGroupRow, BookmarkRow, RelationshipMapRow
from app.domain import bookmarks as bookmarks_domain
from app.main import app
from app.realtime.broker import broker


@pytest_asyncio.fixture
async def client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


@dataclass
class _Member:
    id: str
    headers: dict[str, str]


@dataclass
class _Room:
    id: str
    master: _Member
    player: _Member
    other: _Member

    @property
    def url(self) -> str:
        return f"/rooms/{self.id}"


async def _member(
    client: AsyncClient, make_token: Callable[..., str], room_id: str | None, master: _Member | None
) -> _Member:
    user_id = str(uuid.uuid4())
    member = _Member(id=user_id, headers={"Authorization": f"Bearer {make_token(user_id)}"})
    if room_id and master:
        invite = (
            await client.post(
                f"/rooms/{room_id}/invitations", json={"role": "player"}, headers=master.headers
            )
        ).json()
        accepted = await client.post(
            f"/invitations/{invite['code']}/accept", headers=member.headers
        )
        assert accepted.status_code in (200, 201), accepted.text
    return member


async def _new_room(client: AsyncClient, make_token: Callable[..., str]) -> _Room:
    master = await _member(client, make_token, None, None)
    created = (await client.post("/rooms", json={"name": "Barovia"}, headers=master.headers)).json()
    return _Room(
        id=created["id"],
        master=master,
        player=await _member(client, make_token, created["id"], master),
        other=await _member(client, make_token, created["id"], master),
    )


@pytest_asyncio.fixture
async def room(
    client: AsyncClient, make_token: Callable[..., str], db_session: AsyncSession
) -> _Room:
    return await _new_room(client, make_token)


async def _document(
    client: AsyncClient, room: _Room, name: str, visibility: str = "room", **fields: Any
) -> str:
    response = await client.post(
        f"{room.url}/documents",
        json={"name": name, "visibility": visibility, **fields},
        headers=room.master.headers,
    )
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def _set_visibility(
    client: AsyncClient, room: _Room, document_id: str, visibility: str, **fields: Any
) -> None:
    response = await client.patch(
        f"{room.url}/documents/{document_id}",
        json={"visibility": visibility, **fields},
        headers=room.master.headers,
    )
    assert response.status_code == 200, response.text


async def _add(
    client: AsyncClient, room: _Room, member: _Member, document_id: str, **fields: Any
) -> Any:
    return await client.post(
        f"{room.url}/bookmarks", json={"document_id": document_id, **fields}, headers=member.headers
    )


async def _list(client: AsyncClient, room: _Room, member: _Member) -> dict[str, Any]:
    response = await client.get(f"{room.url}/bookmarks", headers=member.headers)
    assert response.status_code == 200, response.text
    return dict(response.json())


async def _names(client: AsyncClient, room: _Room, member: _Member) -> list[str]:
    return [b["name"] for b in (await _list(client, room, member))["bookmarks"]]


def _id_of(listing: dict[str, Any], name: str) -> str:
    return str(next(b["id"] for b in listing["bookmarks"] if b["name"] == name))


async def _group(client: AsyncClient, room: _Room, member: _Member, name: str) -> str:
    response = await client.post(
        f"{room.url}/bookmarks/groups", json={"name": name}, headers=member.headers
    )
    assert response.status_code == 201, response.text
    # A new group goes after the others.
    return str(response.json()["groups"][-1]["id"])


async def _move(
    client: AsyncClient, room: _Room, member: _Member, bookmark_id: str, **body: Any
) -> Any:
    return await client.patch(
        f"{room.url}/bookmarks/{bookmark_id}", json=body, headers=member.headers
    )


async def _spotlight(
    client: AsyncClient,
    room: _Room,
    document_id: str,
    user_ids: list[str] | None = None,
    member: _Member | None = None,
) -> Any:
    return await client.post(
        f"{room.url}/documents/{document_id}/spotlight",
        json={"user_ids": user_ids},
        headers=(member or room.master).headers,
    )


# --- Add, list, remove (AC1, AC5) ---------------------------------------------


async def test_add_list_and_remove(client: AsyncClient, room: _Room) -> None:
    strahd = await _document(client, room, "Strahd", subtitle="Il Conte")
    ireena = await _document(client, room, "Ireena")
    assert (await _list(client, room, room.player)) == {"groups": [], "bookmarks": []}

    added = await _add(client, room, room.player, strahd)
    assert added.status_code == 201
    [bookmark] = added.json()["bookmarks"]
    assert bookmark == {
        "id": bookmark["id"],
        "document_id": strahd,
        # Only a map's bookmark has these (#467): new fields, nothing else changed.
        "map_id": None,
        "map_kind": None,
        "group_id": None,
        "in_spotlight": False,
        "is_new": False,
        "name": "Strahd",
        "subtitle": "Il Conte",
        "tag_ids": [],
        "image_url": None,
    }
    await _add(client, room, room.player, ireena)
    assert await _names(client, room, room.player) == ["Strahd", "Ireena"]

    # A second click changes nothing (AC1).
    again = await _add(client, room, room.player, strahd)
    assert again.status_code == 201
    assert [b["name"] for b in again.json()["bookmarks"]] == ["Strahd", "Ireena"]

    removed = await client.delete(
        f"{room.url}/bookmarks/{bookmark['id']}", headers=room.player.headers
    )
    assert removed.status_code == 204
    assert await _names(client, room, room.player) == ["Ireena"]
    gone = await client.delete(
        f"{room.url}/bookmarks/{bookmark['id']}", headers=room.player.headers
    )
    assert gone.status_code == 404


async def test_the_row_carries_tags_and_the_favourite_image(
    client: AsyncClient, room: _Room, fake_storage: dict[str, bytes]
) -> None:
    tag = (
        await client.post(f"{room.url}/tags", json={"name": "PNG"}, headers=room.master.headers)
    ).json()
    strahd = await _document(client, room, "Strahd", tag_ids=[tag["id"]])
    buffer = io.BytesIO()
    Image.new("RGB", (60, 40), color=(120, 40, 200)).save(buffer, format="PNG")
    uploaded = await client.post(
        f"{room.url}/documents/{strahd}/images",
        files={"file": ("portrait.png", buffer.getvalue(), "image/png")},
        headers=room.master.headers,
    )
    assert uploaded.status_code == 201, uploaded.text
    image_id = uploaded.json()["images"][0]["id"]
    favorite = await client.put(
        f"{room.url}/documents/{strahd}/images/{image_id}/favorite", headers=room.master.headers
    )
    assert favorite.status_code == 200, favorite.text

    [bookmark] = (await _add(client, room, room.player, strahd)).json()["bookmarks"]

    assert bookmark["tag_ids"] == [tag["id"]]
    assert bookmark["image_url"].startswith("https://signed.test/")


async def test_bookmarks_are_per_member_and_per_room(
    client: AsyncClient, room: _Room, make_token: Callable[..., str]
) -> None:
    strahd = await _document(client, room, "Strahd")
    bookmark = (await _add(client, room, room.player, strahd)).json()["bookmarks"][0]

    # Another member of the same Room sees none of them (AC5) and can't
    # touch them: they answer like bookmarks that don't exist.
    assert (await _list(client, room, room.other))["bookmarks"] == []
    assert (await _list(client, room, room.master))["bookmarks"] == []
    for call in (
        client.delete(f"{room.url}/bookmarks/{bookmark['id']}", headers=room.other.headers),
        _move(client, room, room.other, bookmark["id"]),
    ):
        assert (await call).status_code == 404

    # Another Room of the same member shows nothing, and its URL can't
    # reach this Room's bookmark either.
    elsewhere = await _new_room(client, make_token)
    invite = (
        await client.post(
            f"{elsewhere.url}/invitations",
            json={"role": "player"},
            headers=elsewhere.master.headers,
        )
    ).json()
    await client.post(f"/invitations/{invite['code']}/accept", headers=room.player.headers)
    assert (await _list(client, elsewhere, room.player))["bookmarks"] == []
    misplaced = await client.delete(
        f"{elsewhere.url}/bookmarks/{bookmark['id']}", headers=room.player.headers
    )
    assert misplaced.status_code == 404
    # Nor can a Document of another Room be bookmarked here.
    foreign = await _document(client, elsewhere, "Vallaki")
    assert (await _add(client, room, room.player, foreign)).status_code == 404


async def test_a_non_member_is_refused(
    client: AsyncClient, room: _Room, make_token: Callable[..., str]
) -> None:
    outsider = await _member(client, make_token, None, None)
    strahd = await _document(client, room, "Strahd")
    assert (await client.get(f"{room.url}/bookmarks", headers=outsider.headers)).status_code == 403
    assert (await _add(client, room, outsider, strahd)).status_code == 403
    groups = await client.post(
        f"{room.url}/bookmarks/groups", json={"name": "X"}, headers=outsider.headers
    )
    assert groups.status_code == 403


async def test_the_limit_counts_only_visible_bookmarks(
    client: AsyncClient, room: _Room, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(bookmarks_domain, "MAX_BOOKMARKS", 2)
    first = await _document(client, room, "Uno")
    second = await _document(client, room, "Due")
    third = await _document(client, room, "Tre")
    await _add(client, room, room.player, first)
    await _add(client, room, room.player, second)

    full = await _add(client, room, room.player, third)
    assert full.status_code == 409
    assert "2" in full.json()["detail"]

    # A hidden bookmark doesn't count, so the answer can't hint at it.
    await _set_visibility(client, room, second, "master")
    assert (await _add(client, room, room.player, third)).status_code == 201


# --- Visibility (AC12-AC15, VR-07) --------------------------------------------


async def test_a_player_never_gets_a_bookmark_of_a_document_they_cant_see(
    client: AsyncClient, room: _Room
) -> None:
    names = ["Pubblico", "Master", "Privato", "Selettivo", "Concesso"]
    ids = {name: await _document(client, room, name) for name in names}
    bookmark_ids = {}
    for name in names:
        added = await _add(client, room, room.player, ids[name])
        assert added.status_code == 201
        bookmark_ids[name] = _id_of(added.json(), name)

    await _set_visibility(client, room, ids["Master"], "master")
    await _set_visibility(client, room, ids["Privato"], "private")
    await _set_visibility(
        client, room, ids["Selettivo"], "selective", selective_user_ids=[room.other.id]
    )
    await _set_visibility(
        client, room, ids["Concesso"], "selective", selective_user_ids=[room.player.id]
    )

    response = await client.get(f"{room.url}/bookmarks", headers=room.player.headers)
    # Not in the list, and nowhere in the response (AC12).
    assert [b["name"] for b in response.json()["bookmarks"]] == ["Pubblico", "Concesso"]
    for hidden in ("Master", "Privato", "Selettivo"):
        assert ids[hidden] not in response.text
    for hidden in ("Master", "Privato", "Selettivo"):
        assert bookmark_ids[hidden] not in response.text
    # The Master's own list holds none of the Player's bookmarks.
    stored = await client.get(f"{room.url}/bookmarks", headers=room.master.headers)
    assert stored.json()["bookmarks"] == []

    # A hidden bookmark, by its real id, answers exactly like an id that
    # doesn't exist (VR-07): same status, same body, whatever the call.
    unknown = str(uuid.uuid4())
    shown_id = bookmark_ids["Pubblico"]
    missing_move = await _move(client, room, room.player, unknown)
    missing_delete = await client.delete(
        f"{room.url}/bookmarks/{unknown}", headers=room.player.headers
    )
    missing_before = await _move(client, room, room.player, shown_id, before_id=unknown)
    assert (missing_move.status_code, missing_delete.status_code) == (404, 404)
    assert missing_before.status_code == 422
    for hidden in ("Master", "Privato", "Selettivo"):
        hidden_id = bookmark_ids[hidden]
        moved = await _move(client, room, room.player, hidden_id)
        assert (moved.status_code, moved.json()) == (404, missing_move.json())
        removed = await client.delete(
            f"{room.url}/bookmarks/{hidden_id}", headers=room.player.headers
        )
        assert (removed.status_code, removed.json()) == (404, missing_delete.json())
        before = await _move(client, room, room.player, shown_id, before_id=hidden_id)
        assert (before.status_code, before.json()) == (422, missing_before.json())
    # Nor bookmarked anew.
    assert (await _add(client, room, room.player, ids["Master"])).status_code == 404
    # None of those calls touched anything: once visible again, all are back.
    for hidden in ("Master", "Privato", "Selettivo"):
        await _set_visibility(client, room, ids[hidden], "room")
    assert await _names(client, room, room.player) == names


async def test_a_hidden_bookmark_comes_back_in_its_place(client: AsyncClient, room: _Room) -> None:
    group = await _group(client, room, room.player, "Barovia")
    first = await _document(client, room, "Primo")
    middle = await _document(client, room, "Mezzo")
    last = await _document(client, room, "Ultimo")
    for document in (first, middle, last):
        await _add(client, room, room.player, document, group_id=group)

    await _set_visibility(client, room, middle, "master")
    listing = await _list(client, room, room.player)
    assert [b["name"] for b in listing["bookmarks"]] == ["Primo", "Ultimo"]
    # Moved while hidden: "Ultimo" goes above "Primo"; "Mezzo" keeps its
    # order among them (AC14).
    moved = await _move(
        client,
        room,
        room.player,
        _id_of(listing, "Ultimo"),
        group_id=group,
        before_id=_id_of(listing, "Primo"),
    )
    assert moved.status_code == 200, moved.text

    # Shown again by a Reveal (AC13): back in its group, after "Primo".
    revealed = await client.post(
        f"{room.url}/documents/{middle}/reveal",
        json={"to_room": True},
        headers=room.master.headers,
    )
    assert revealed.status_code == 200, revealed.text
    listing = await _list(client, room, room.player)
    assert [b["name"] for b in listing["bookmarks"]] == ["Ultimo", "Primo", "Mezzo"]
    assert {b["group_id"] for b in listing["bookmarks"]} == {group}


async def test_ownership_and_a_selective_grant_show_a_bookmark(
    client: AsyncClient, room: _Room
) -> None:
    secret = await _document(client, room, "Segreto")
    await _add(client, room, room.player, secret)
    await _set_visibility(client, room, secret, "private")
    assert await _names(client, room, room.player) == []

    owner = await client.post(
        f"{room.url}/documents/{secret}/owners/{room.player.id}", headers=room.master.headers
    )
    assert owner.status_code == 201, owner.text
    assert await _names(client, room, room.player) == ["Segreto"]

    await client.delete(
        f"{room.url}/documents/{secret}/owners/{room.player.id}", headers=room.master.headers
    )
    assert await _names(client, room, room.player) == []
    await _set_visibility(client, room, secret, "selective", selective_user_ids=[room.player.id])
    assert await _names(client, room, room.player) == ["Segreto"]


async def test_view_as_never_shows_a_members_bookmarks(client: AsyncClient, room: _Room) -> None:
    strahd = await _document(client, room, "Strahd")
    await _add(client, room, room.player, strahd)
    await _add(client, room, room.master, strahd)

    previewed = await client.get(
        f"{room.url}/bookmarks", headers={**room.master.headers, "X-View-As": room.player.id}
    )

    assert previewed.status_code == 200
    assert previewed.json() == {"groups": [], "bookmarks": []}


# --- Moving and groups (AC3, AC4, AC8) ----------------------------------------


async def test_reorder_and_move_between_groups(client: AsyncClient, room: _Room) -> None:
    a, b, c = [await _document(client, room, name) for name in ("A", "B", "C")]
    for document in (a, b, c):
        await _add(client, room, room.player, document)
    listing = await _list(client, room, room.player)

    up = await _move(
        client, room, room.player, _id_of(listing, "C"), before_id=_id_of(listing, "A")
    )
    assert [x["name"] for x in up.json()["bookmarks"]] == ["C", "A", "B"]
    down = await _move(client, room, room.player, _id_of(listing, "C"))
    assert [x["name"] for x in down.json()["bookmarks"]] == ["A", "B", "C"]

    group = await _group(client, room, room.player, "Indagini")
    into = await _move(client, room, room.player, _id_of(listing, "B"), group_id=group)
    assert [(x["name"], x["group_id"]) for x in into.json()["bookmarks"]] == [
        ("B", group),
        ("A", None),
        ("C", None),
    ]
    # The order is stored: another device reads the same (AC3).
    assert await _names(client, room, room.player) == ["B", "A", "C"]
    out = await _move(
        client, room, room.player, _id_of(listing, "B"), before_id=_id_of(listing, "C")
    )
    assert [(x["name"], x["group_id"]) for x in out.json()["bookmarks"]] == [
        ("A", None),
        ("B", None),
        ("C", None),
    ]


async def test_move_refusals(client: AsyncClient, room: _Room) -> None:
    a = await _document(client, room, "A")
    b = await _document(client, room, "B")
    await _add(client, room, room.player, a)
    listing = (await _add(client, room, room.player, b)).json()
    group = await _group(client, room, room.player, "G")
    others_group = await _group(client, room, room.other, "Altrui")
    first, second = _id_of(listing, "A"), _id_of(listing, "B")

    cases: list[tuple[dict[str, Any], int]] = [
        ({"group_id": others_group}, 404),
        ({"group_id": str(uuid.uuid4())}, 404),
        ({"group_id": group, "in_spotlight": True}, 422),
        ({"in_spotlight": True}, 422),
        ({"before_id": first}, 422),  # itself
        ({"group_id": group, "before_id": second}, 422),  # not in that group
    ]
    for body, expected in cases:
        response = await _move(client, room, room.player, first, **body)
        assert response.status_code == expected, (body, response.text)
    assert (await _move(client, room, room.player, str(uuid.uuid4()))).status_code == 404
    assert await _names(client, room, room.player) == ["A", "B"]


async def test_groups_create_rename_reorder_delete(client: AsyncClient, room: _Room) -> None:
    first = await _group(client, room, room.player, "  Barovia  ")
    second = await _group(client, room, room.player, "Indagini")
    listing = await _list(client, room, room.player)
    assert listing["groups"] == [
        {"id": first, "name": "Barovia"},
        {"id": second, "name": "Indagini"},
    ]

    renamed = await client.patch(
        f"{room.url}/bookmarks/groups/{first}",
        json={"name": "Vallaki"},
        headers=room.player.headers,
    )
    assert renamed.status_code == 200
    ordered = await client.put(
        f"{room.url}/bookmarks/groups/order",
        json={"ids": [second, first]},
        headers=room.player.headers,
    )
    assert [g["name"] for g in ordered.json()["groups"]] == ["Indagini", "Vallaki"]

    for wrong in ([first], [first, second, str(uuid.uuid4())]):
        response = await client.put(
            f"{room.url}/bookmarks/groups/order", json={"ids": wrong}, headers=room.player.headers
        )
        assert response.status_code == 422
    for name in ("   ", "x" * 61):
        response = await client.patch(
            f"{room.url}/bookmarks/groups/{first}", json={"name": name}, headers=room.player.headers
        )
        assert response.status_code == 422
        created = await client.post(
            f"{room.url}/bookmarks/groups", json={"name": name}, headers=room.player.headers
        )
        assert created.status_code == 422
    # Another member's group is not theirs to touch.
    for call in (
        client.patch(
            f"{room.url}/bookmarks/groups/{first}", json={"name": "X"}, headers=room.other.headers
        ),
        client.delete(f"{room.url}/bookmarks/groups/{first}", headers=room.other.headers),
    ):
        assert (await call).status_code == 404


async def test_deleting_a_group_keeps_its_bookmarks_ungrouped(
    client: AsyncClient, room: _Room
) -> None:
    loose = await _document(client, room, "Sciolto")
    one = await _document(client, room, "Uno")
    hidden = await _document(client, room, "Nascosto")
    two = await _document(client, room, "Due")
    group = await _group(client, room, room.player, "Barovia")
    await _add(client, room, room.player, loose)
    for document in (one, hidden, two):
        await _add(client, room, room.player, document, group_id=group)
    await _set_visibility(client, room, hidden, "master")

    deleted = await client.delete(
        f"{room.url}/bookmarks/groups/{group}", headers=room.player.headers
    )

    assert deleted.status_code == 204
    listing = await _list(client, room, room.player)
    assert listing["groups"] == []
    assert [(b["name"], b["group_id"]) for b in listing["bookmarks"]] == [
        ("Sciolto", None),
        ("Uno", None),
        ("Due", None),
    ]
    # The hidden one moved out too, in its place (AC4, AC14).
    await _set_visibility(client, room, hidden, "room")
    assert await _names(client, room, room.player) == ["Sciolto", "Uno", "Nascosto", "Due"]


async def test_group_limit(
    client: AsyncClient, room: _Room, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(bookmarks_domain, "MAX_GROUPS", 1)
    await _group(client, room, room.player, "Uno")
    response = await client.post(
        f"{room.url}/bookmarks/groups", json={"name": "Due"}, headers=room.player.headers
    )
    assert response.status_code == 409


# --- Spotlight (AC6-AC11, AC15) -----------------------------------------------


async def test_only_a_master_spotlights(client: AsyncClient, room: _Room) -> None:
    strahd = await _document(client, room, "Strahd")
    refused = await _spotlight(client, room, strahd, None, member=room.player)
    assert refused.status_code == 403
    players = await client.get(
        f"{room.url}/documents/{strahd}/spotlight", headers=room.player.headers
    )
    assert players.status_code == 403
    assert await _names(client, room, room.other) == []


async def test_spotlight_for_every_player(client: AsyncClient, room: _Room) -> None:
    strahd = await _document(client, room, "Strahd")

    response = await _spotlight(client, room, strahd)

    assert response.status_code == 200, response.text
    assert sorted(response.json()["user_ids"]) == sorted([room.player.id, room.other.id])
    for player in (room.player, room.other):
        [bookmark] = (await _list(client, room, player))["bookmarks"]
        assert bookmark["in_spotlight"] is True
        assert bookmark["group_id"] is None
        assert bookmark["is_new"] is True
    # The Master's own list is not touched.
    assert await _names(client, room, room.master) == []


async def test_spotlight_for_chosen_players_and_refusals(client: AsyncClient, room: _Room) -> None:
    strahd = await _document(client, room, "Strahd")

    chosen = await _spotlight(client, room, strahd, [room.other.id])

    assert chosen.json()["user_ids"] == [room.other.id]
    assert await _names(client, room, room.other) == ["Strahd"]
    assert await _names(client, room, room.player) == []
    for user_ids in ([], [room.master.id], [str(uuid.uuid4())]):
        assert (await _spotlight(client, room, strahd, user_ids)).status_code == 422
    assert (await _spotlight(client, room, str(uuid.uuid4()))).status_code == 404


async def test_spotlight_newest_first_and_an_existing_bookmark_stays(
    client: AsyncClient, room: _Room
) -> None:
    group = await _group(client, room, room.player, "Miei")
    mine = await _document(client, room, "Mio")
    await _add(client, room, room.player, mine, group_id=group)
    older = await _document(client, room, "Vecchio")
    newer = await _document(client, room, "Nuovo")

    await _spotlight(client, room, older, [room.player.id])
    await _spotlight(client, room, newer, [room.player.id])
    await _spotlight(client, room, mine, [room.player.id])

    listing = await _list(client, room, room.player)
    assert [(b["name"], b["in_spotlight"], b["group_id"]) for b in listing["bookmarks"]] == [
        ("Nuovo", True, None),
        ("Vecchio", True, None),
        ("Mio", False, group),  # already bookmarked: where it was (AC7)
    ]
    assert [b["is_new"] for b in listing["bookmarks"]] == [True, True, False]


async def test_a_player_reorders_moves_and_removes_a_spotlight(
    client: AsyncClient, room: _Room
) -> None:
    first = await _document(client, room, "Primo")
    second = await _document(client, room, "Secondo")
    await _spotlight(client, room, first, [room.player.id])
    await _spotlight(client, room, second, [room.player.id])
    listing = await _list(client, room, room.player)

    # Reordered inside the spotlight group: the member's order wins.
    reordered = await _move(
        client, room, room.player, _id_of(listing, "Secondo"), in_spotlight=True
    )
    assert reordered.status_code == 200, reordered.text
    assert [b["name"] for b in reordered.json()["bookmarks"]] == ["Primo", "Secondo"]

    # Moved out, then it can't go back except as a spotlight (AC8).
    group = await _group(client, room, room.player, "Miei")
    out = await _move(client, room, room.player, _id_of(listing, "Primo"), group_id=group)
    assert [(b["name"], b["in_spotlight"]) for b in out.json()["bookmarks"]] == [
        ("Secondo", True),
        ("Primo", False),
    ]
    back = await _move(client, room, room.player, _id_of(listing, "Primo"), in_spotlight=True)
    assert back.status_code == 422

    # Removed: the Master learns nothing, and their spotlight is unchanged.
    removed = await client.delete(
        f"{room.url}/bookmarks/{_id_of(listing, 'Secondo')}", headers=room.player.headers
    )
    assert removed.status_code == 204
    # Spotlighted again, it is back on top of the spotlight group (AC9).
    await _spotlight(client, room, second, [room.player.id])
    listing = await _list(client, room, room.player)
    assert [(b["name"], b["in_spotlight"]) for b in listing["bookmarks"]] == [
        ("Secondo", True),
        ("Primo", False),
    ]


async def test_opening_the_document_clears_new(client: AsyncClient, room: _Room) -> None:
    strahd = await _document(client, room, "Strahd")
    await _spotlight(client, room, strahd, [room.player.id])

    read = await client.post(f"{room.url}/documents/{strahd}/read", headers=room.player.headers)
    assert read.status_code == 200

    [bookmark] = (await _list(client, room, room.player))["bookmarks"]
    assert bookmark["is_new"] is False


async def test_a_spotlight_of_a_hidden_document_waits(client: AsyncClient, room: _Room) -> None:
    secret = await _document(client, room, "Madam Eva", "master")

    players = await client.get(
        f"{room.url}/documents/{secret}/spotlight", headers=room.master.headers
    )
    assert players.status_code == 200
    assert sorted((p["user_id"], p["sees_document"]) for p in players.json()["players"]) == sorted(
        [(room.player.id, False), (room.other.id, False)]
    )

    assert (await _spotlight(client, room, secret, [room.player.id])).status_code == 200
    hidden = await client.get(f"{room.url}/bookmarks", headers=room.player.headers)
    assert hidden.json()["bookmarks"] == []
    assert secret not in hidden.text

    await _set_visibility(client, room, secret, "room")
    [bookmark] = (await _list(client, room, room.player))["bookmarks"]
    assert (bookmark["name"], bookmark["in_spotlight"]) == ("Madam Eva", True)


async def test_a_spotlight_is_audited(
    client: AsyncClient, room: _Room, db_session: AsyncSession
) -> None:
    strahd = await _document(client, room, "Strahd")
    await _add(client, room, room.player, strahd)

    await _spotlight(client, room, strahd)

    entries = (
        (
            await db_session.execute(
                select(AuditLogRow).where(
                    AuditLogRow.room_id == uuid.UUID(room.id),
                    AuditLogRow.action == "document_spotlighted",
                )
            )
        )
        .scalars()
        .all()
    )
    assert len(entries) == 1
    assert entries[0].actor_user_id == uuid.UUID(room.master.id)
    # Every target, whether or not they already had it (AC10, AC11).
    assert entries[0].details == {
        "document_id": strahd,
        "user_ids": sorted([room.player.id, room.other.id]),
    }


async def test_the_room_stream_tells_only_whom_it_concerns(
    client: AsyncClient, room: _Room
) -> None:
    room_id = uuid.UUID(room.id)
    shown = await _document(client, room, "Visibile")
    secret = await _document(client, room, "Segreto", "master")
    streams = {
        member.id: broker.subscribe(room_id, uuid.UUID(member.id))
        for member in (room.master, room.player, room.other)
    }

    def heard() -> dict[str, int]:
        counts = {}
        for user_id, stream in streams.items():
            counts[user_id] = 0
            while not stream.queue.empty():
                event = stream.queue.get_nowait()
                assert event is not None
                if event.topic == "bookmarks":
                    assert event.id is None
                    counts[user_id] += 1
        return counts

    try:
        await _add(client, room, room.player, shown)
        assert heard() == {room.master.id: 0, room.player.id: 1, room.other.id: 0}
        await _spotlight(client, room, shown)
        # The player already had it: nothing changed for them.
        assert heard() == {room.master.id: 0, room.player.id: 0, room.other.id: 1}
        await _spotlight(client, room, secret)
        # Nobody who can't see the Document hears of it (AC15).
        assert heard() == {room.master.id: 0, room.player.id: 0, room.other.id: 0}
    finally:
        for stream in streams.values():
            broker.unsubscribe(stream)


# --- Lifecycle and personal data (AC16, AC17) ---------------------------------


async def _stored(db_session: AsyncSession, user_id: str) -> tuple[int, int]:
    user = uuid.UUID(user_id)
    bookmarks = await db_session.scalar(
        select(func.count()).select_from(BookmarkRow).where(BookmarkRow.user_id == user)
    )
    groups = await db_session.scalar(
        select(func.count()).select_from(BookmarkGroupRow).where(BookmarkGroupRow.user_id == user)
    )
    return int(bookmarks or 0), int(groups or 0)


async def test_deleting_a_document_removes_its_bookmarks(
    client: AsyncClient, room: _Room, db_session: AsyncSession
) -> None:
    strahd = await _document(client, room, "Strahd")
    await _add(client, room, room.player, strahd)

    deleted = await client.delete(f"{room.url}/documents/{strahd}", headers=room.master.headers)

    assert deleted.status_code == 204
    assert await _stored(db_session, room.player.id) == (0, 0)


async def test_leaving_or_removal_drops_bookmarks_and_groups(
    client: AsyncClient, room: _Room, db_session: AsyncSession
) -> None:
    strahd = await _document(client, room, "Strahd")
    for member in (room.player, room.other):
        await _add(client, room, member, strahd)
        await _group(client, room, member, "Barovia")

    left = await client.delete(f"{room.url}/members/{room.player.id}", headers=room.player.headers)
    removed = await client.delete(
        f"{room.url}/members/{room.other.id}", headers=room.master.headers
    )

    assert (left.status_code, removed.status_code) == (204, 204)
    assert await _stored(db_session, room.player.id) == (0, 0)
    assert await _stored(db_session, room.other.id) == (0, 0)


async def test_deleting_the_room_drops_everything(
    client: AsyncClient, room: _Room, db_session: AsyncSession
) -> None:
    strahd = await _document(client, room, "Strahd")
    await _add(client, room, room.player, strahd)
    await _group(client, room, room.player, "Barovia")

    assert (await client.delete(room.url, headers=room.master.headers)).status_code == 204

    assert await _stored(db_session, room.player.id) == (0, 0)


async def test_export_and_erasure(
    client: AsyncClient, room: _Room, db_session: AsyncSession
) -> None:
    shown = await _document(client, room, "Strahd")
    secret = await _document(client, room, "Madam Eva", "master")
    group = await _group(client, room, room.player, "Barovia")
    await _add(client, room, room.player, shown, group_id=group)
    await _spotlight(client, room, secret, [room.player.id])

    export = await client.get("/account/export", headers=room.player.headers)

    assert export.status_code == 200
    data = export.json()
    assert data["bookmark_groups"] == [{"room_id": room.id, "group_id": group, "name": "Barovia"}]
    [bookmark] = data["bookmarks"]
    assert (bookmark["document_id"], bookmark["document_name"], bookmark["group_id"]) == (
        shown,
        "Strahd",
        group,
    )
    # The spotlight of a Document they can't see is not in the download.
    assert secret not in export.text

    erased = await client.request(
        "DELETE", "/account", json={"confirmation": "DELETE"}, headers=room.player.headers
    )
    assert erased.status_code == 204
    assert await _stored(db_session, room.player.id) == (0, 0)


async def test_a_member_who_left_meanwhile_is_refused(
    client: AsyncClient, room: _Room, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The Membership was read, then deleted by a concurrent leave before the
    # lock: the lock finds no row, so nothing is written.
    strahd = await _document(client, room, "Strahd")

    async def gone(*_: object) -> set[uuid.UUID]:
        return set()

    with monkeypatch.context() as patch:
        patch.setattr(bookmarks_repo, "lock_members", gone)
        assert (await _add(client, room, room.player, strahd)).status_code == 403
        assert (await _spotlight(client, room, strahd)).status_code == 422
    assert await _names(client, room, room.player) == []


# --- Database guard (security review of PR #451) ------------------------------


async def test_the_database_keeps_a_bookmarks_group_its_own(
    client: AsyncClient, room: _Room, db_session: AsyncSession, make_token: Callable[..., str]
) -> None:
    strahd = await _document(client, room, "Strahd")
    own = await _group(client, room, room.player, "Miei")
    others = await _group(client, room, room.other, "Altrui")
    elsewhere = await _new_room(client, make_token)
    invite = (
        await client.post(
            f"{elsewhere.url}/invitations",
            json={"role": "player"},
            headers=elsewhere.master.headers,
        )
    ).json()
    await client.post(f"/invitations/{invite['code']}/accept", headers=room.player.headers)
    foreign = await _group(client, elsewhere, room.player, "Altrove")

    def row(group_id: str) -> BookmarkRow:
        return BookmarkRow(
            id=uuid.uuid4(),
            room_id=uuid.UUID(room.id),
            user_id=uuid.UUID(room.player.id),
            document_id=uuid.UUID(strahd),
            group_id=uuid.UUID(group_id),
            spotlight=False,
            position=0,
        )

    # Another member's group, or the member's own group in another Room:
    # refused by the composite foreign key, whatever the API checks.
    for group_id in (others, foreign):
        with pytest.raises(IntegrityError, match="fk_bookmarks_group_same_member"):
            async with db_session.begin_nested():
                db_session.add(row(group_id))
                await db_session.flush()

    # The member's own group is fine, and deleting it clears only the group.
    bookmark = row(own)
    db_session.add(bookmark)
    await db_session.flush()
    await db_session.execute(delete(BookmarkGroupRow).where(BookmarkGroupRow.id == uuid.UUID(own)))
    stored = (
        await db_session.execute(
            select(BookmarkRow.group_id, BookmarkRow.user_id, BookmarkRow.room_id).where(
                BookmarkRow.id == bookmark.id
            )
        )
    ).one()
    assert tuple(stored) == (None, uuid.UUID(room.player.id), uuid.UUID(room.id))


# --- Maps (ticket #467) -------------------------------------------------------


async def _map(
    client: AsyncClient,
    room: _Room,
    name: str,
    visibility: str = "room",
    kind: str = "free",
    **fields: Any,
) -> str:
    response = await client.post(
        f"{room.url}/maps",
        json={"name": name, "kind": kind, "visibility": visibility, **fields},
        headers=room.master.headers,
    )
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def _set_map_visibility(
    client: AsyncClient, room: _Room, map_id: str, visibility: str, **fields: Any
) -> None:
    response = await client.patch(
        f"{room.url}/maps/{map_id}",
        json={"visibility": visibility, **fields},
        headers=room.master.headers,
    )
    assert response.status_code == 200, response.text


async def _add_map(
    client: AsyncClient, room: _Room, member: _Member, map_id: str, **fields: Any
) -> Any:
    return await client.post(
        f"{room.url}/bookmarks", json={"map_id": map_id, **fields}, headers=member.headers
    )


async def _spotlight_map(
    client: AsyncClient,
    room: _Room,
    map_id: str,
    user_ids: list[str] | None = None,
    member: _Member | None = None,
) -> Any:
    return await client.post(
        f"{room.url}/maps/{map_id}/spotlight",
        json={"user_ids": user_ids},
        headers=(member or room.master).headers,
    )


async def _mention_map(db_session: AsyncSession, room: _Room, document_id: str) -> str:
    now = datetime.now(UTC)
    row = RelationshipMapRow(
        id=uuid.uuid4(),
        room_id=uuid.UUID(room.id),
        name="Menzioni",
        description="",
        visibility="room",
        created_by=uuid.UUID(room.master.id),
        created_at=now,
        updated_at=now,
        source_document_id=uuid.UUID(document_id),
        mention_depth=0,
    )
    db_session.add(row)
    await db_session.flush()
    return str(row.id)


async def test_a_free_and_a_geographic_map_are_bookmarked(client: AsyncClient, room: _Room) -> None:
    strahd = await _document(client, room, "Strahd")
    barovia = await _map(client, room, "Barovia", kind="geographic")
    famiglia = await _map(client, room, "Famiglia")
    await _add(client, room, room.player, strahd)

    added = await _add_map(client, room, room.player, barovia)
    assert added.status_code == 201, added.text
    await _add_map(client, room, room.player, famiglia)
    # A second click changes nothing (#467 AC1).
    again = await _add_map(client, room, room.player, barovia)
    assert again.status_code == 201

    rows = again.json()["bookmarks"]
    assert [b["name"] for b in rows] == ["Strahd", "Barovia", "Famiglia"]
    assert rows[1] == {
        "id": rows[1]["id"],
        "document_id": None,
        "map_id": barovia,
        "map_kind": "geographic",
        "group_id": None,
        "in_spotlight": False,
        "is_new": False,
        "name": "Barovia",
        "subtitle": None,
        "tag_ids": [],
        "image_url": None,
    }
    assert (rows[2]["map_id"], rows[2]["map_kind"]) == (famiglia, "free")
    # The Document's row is as before.
    assert (rows[0]["document_id"], rows[0]["map_id"]) == (strahd, None)

    # Moved into a group and back, like a Document's (#467 AC2).
    group = await _group(client, room, room.player, "Luoghi")
    moved = await _move(client, room, room.player, rows[1]["id"], group_id=group)
    assert moved.status_code == 200
    assert next(b for b in moved.json()["bookmarks"] if b["map_id"] == barovia)["group_id"] == group
    before = await _move(client, room, room.player, rows[2]["id"], before_id=rows[0]["id"])
    assert [b["name"] for b in before.json()["bookmarks"]] == ["Barovia", "Famiglia", "Strahd"]

    removed = await client.delete(
        f"{room.url}/bookmarks/{rows[1]['id']}", headers=room.player.headers
    )
    assert removed.status_code == 204
    assert await _names(client, room, room.player) == ["Famiglia", "Strahd"]


async def test_a_bookmark_names_exactly_one_document_or_map(
    client: AsyncClient, room: _Room
) -> None:
    strahd = await _document(client, room, "Strahd")
    barovia = await _map(client, room, "Barovia")
    both = await client.post(
        f"{room.url}/bookmarks",
        json={"document_id": strahd, "map_id": barovia},
        headers=room.player.headers,
    )
    neither = await client.post(f"{room.url}/bookmarks", json={}, headers=room.player.headers)
    assert (both.status_code, neither.status_code) == (422, 422)
    assert await _names(client, room, room.player) == []


async def test_a_player_never_gets_a_bookmark_of_a_map_they_cant_see(
    client: AsyncClient, room: _Room, db_session: AsyncSession, make_token: Callable[..., str]
) -> None:
    names = ["Pubblica", "Master", "Privata", "Selettiva", "Concessa"]
    ids = {name: await _map(client, room, name) for name in names}
    bookmark_ids = {}
    for name in names:
        added = await _add_map(client, room, room.player, ids[name])
        assert added.status_code == 201
        bookmark_ids[name] = _id_of(added.json(), name)

    await _set_map_visibility(client, room, ids["Master"], "master")
    await _set_map_visibility(client, room, ids["Privata"], "private")
    await _set_map_visibility(
        client, room, ids["Selettiva"], "selective", selective_user_ids=[room.other.id]
    )
    await _set_map_visibility(
        client, room, ids["Concessa"], "selective", selective_user_ids=[room.player.id]
    )

    response = await client.get(f"{room.url}/bookmarks", headers=room.player.headers)
    # Not in the list, and nowhere in the response (#467 AC5).
    assert [b["name"] for b in response.json()["bookmarks"]] == ["Pubblica", "Concessa"]
    for hidden in ("Master", "Privata", "Selettiva"):
        assert ids[hidden] not in response.text
        assert bookmark_ids[hidden] not in response.text
    # A hidden one answers like one that doesn't exist (VR-07).
    unknown = await _move(client, room, room.player, str(uuid.uuid4()))
    for hidden in ("Master", "Privata", "Selettiva"):
        moved = await _move(client, room, room.player, bookmark_ids[hidden])
        assert (moved.status_code, moved.json()) == (404, unknown.json())
        removed = await client.delete(
            f"{room.url}/bookmarks/{bookmark_ids[hidden]}", headers=room.player.headers
        )
        assert removed.status_code == 404

    # Nor bookmarked anew: hidden, another Room's, a mention map, or no map
    # at all answer the same 404 (#467 AC3, AC6).
    missing = await _add_map(client, room, room.player, str(uuid.uuid4()))
    assert missing.status_code == 404
    elsewhere = await _new_room(client, make_token)
    foreign = await _map(client, elsewhere, "Altrove")
    mention = await _mention_map(db_session, room, await _document(client, room, "Strahd"))
    for refused in (ids["Master"], ids["Privata"], ids["Selettiva"], foreign, mention):
        answer = await _add_map(client, room, room.player, refused)
        assert (answer.status_code, answer.json()) == (404, missing.json())
    # A selective map granted to someone else is still the Master's to see.
    assert (await _add_map(client, room, room.master, ids["Selettiva"])).status_code == 201

    # None of that touched anything: once visible again, all are back in place.
    for hidden in ("Master", "Privata", "Selettiva"):
        await _set_map_visibility(client, room, ids[hidden], "room")
    assert await _names(client, room, room.player) == names


async def test_a_bookmark_of_a_mention_map_stored_anyway_is_never_shown(
    client: AsyncClient, room: _Room, db_session: AsyncSession
) -> None:
    # Defence in depth (D-31): a row the API would refuse stays hidden.
    mention = await _mention_map(db_session, room, await _document(client, room, "Strahd"))
    db_session.add(
        BookmarkRow(
            id=uuid.uuid4(),
            room_id=uuid.UUID(room.id),
            user_id=uuid.UUID(room.player.id),
            map_id=uuid.UUID(mention),
            spotlight=False,
            position=0,
        )
    )
    await db_session.flush()
    response = await client.get(f"{room.url}/bookmarks", headers=room.player.headers)
    assert response.json()["bookmarks"] == []
    assert mention not in response.text


async def test_the_limit_counts_documents_and_maps_seen(
    client: AsyncClient, room: _Room, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(bookmarks_domain, "MAX_BOOKMARKS", 2)
    strahd = await _document(client, room, "Strahd")
    barovia = await _map(client, room, "Barovia")
    third = await _map(client, room, "Tre")
    await _add(client, room, room.player, strahd)
    await _add_map(client, room, room.player, barovia)

    full = await _add_map(client, room, room.player, third)
    assert full.status_code == 409
    assert (
        await _add(client, room, room.player, await _document(client, room, "X"))
    ).status_code == 409

    # A hidden map's bookmark doesn't count (#467 AC7).
    await _set_map_visibility(client, room, barovia, "master")
    assert (await _add_map(client, room, room.player, third)).status_code == 201


async def test_only_a_master_spotlights_a_map(client: AsyncClient, room: _Room) -> None:
    barovia = await _map(client, room, "Barovia")
    refused = await _spotlight_map(client, room, barovia, None, member=room.player)
    assert refused.status_code == 403
    players = await client.get(f"{room.url}/maps/{barovia}/spotlight", headers=room.player.headers)
    assert players.status_code == 403
    assert await _names(client, room, room.other) == []


async def test_spotlight_a_map_for_chosen_players(
    client: AsyncClient, room: _Room, db_session: AsyncSession
) -> None:
    barovia = await _map(client, room, "Barovia", kind="geographic")
    await _add_map(client, room, room.other, barovia)

    response = await _spotlight_map(client, room, barovia, [room.player.id, room.other.id])

    assert response.status_code == 200, response.text
    assert sorted(response.json()["user_ids"]) == sorted([room.player.id, room.other.id])
    [bookmark] = (await _list(client, room, room.player))["bookmarks"]
    assert (bookmark["map_id"], bookmark["in_spotlight"], bookmark["group_id"]) == (
        barovia,
        True,
        None,
    )
    # No visit of a map is recorded, so its spotlight has no "new" dot.
    assert bookmark["is_new"] is False
    # One who already had it keeps it where it was.
    [kept] = (await _list(client, room, room.other))["bookmarks"]
    assert kept["in_spotlight"] is False
    assert await _names(client, room, room.master) == []

    # Audited in the same request (#467 AC4, Invariant 7).
    [entry] = (
        (
            await db_session.execute(
                select(AuditLogRow).where(
                    AuditLogRow.room_id == uuid.UUID(room.id),
                    AuditLogRow.action == "map_spotlighted",
                )
            )
        )
        .scalars()
        .all()
    )
    assert entry.actor_user_id == uuid.UUID(room.master.id)
    assert entry.details == {
        "map_id": barovia,
        "user_ids": sorted([room.player.id, room.other.id]),
    }

    # A target who isn't a Player, another Room's map or a mention map.
    not_player = await _spotlight_map(client, room, barovia, [room.master.id])
    assert not_player.status_code == 422
    assert (await _spotlight_map(client, room, str(uuid.uuid4()))).status_code == 404
    mention = await _mention_map(db_session, room, await _document(client, room, "Strahd"))
    assert (await _spotlight_map(client, room, mention)).status_code == 404
    mention_players = await client.get(
        f"{room.url}/maps/{mention}/spotlight", headers=room.master.headers
    )
    assert mention_players.status_code == 404


async def test_a_spotlight_of_a_hidden_map_waits(client: AsyncClient, room: _Room) -> None:
    secret = await _map(client, room, "Segreta", "selective", selective_user_ids=[room.other.id])
    room_id = uuid.UUID(room.id)
    streams = {
        member.id: broker.subscribe(room_id, uuid.UUID(member.id))
        for member in (room.player, room.other)
    }

    players = await client.get(f"{room.url}/maps/{secret}/spotlight", headers=room.master.headers)
    assert players.status_code == 200
    assert sorted((p["user_id"], p["sees_document"]) for p in players.json()["players"]) == sorted(
        [(room.player.id, False), (room.other.id, True)]
    )

    try:
        assert (await _spotlight_map(client, room, secret)).status_code == 200
        heard = {}
        for user_id, stream in streams.items():
            heard[user_id] = 0
            while not stream.queue.empty():
                event = stream.queue.get_nowait()
                if event is not None and event.topic == "bookmarks":
                    heard[user_id] += 1
        # Only who sees the map hears of it.
        assert heard == {room.player.id: 0, room.other.id: 1}
    finally:
        for stream in streams.values():
            broker.unsubscribe(stream)

    hidden = await client.get(f"{room.url}/bookmarks", headers=room.player.headers)
    assert hidden.json()["bookmarks"] == []
    assert secret not in hidden.text
    await _set_map_visibility(client, room, secret, "room")
    [bookmark] = (await _list(client, room, room.player))["bookmarks"]
    assert (bookmark["name"], bookmark["in_spotlight"]) == ("Segreta", True)


async def test_deleting_a_map_removes_its_bookmarks_and_a_group_keeps_them(
    client: AsyncClient, room: _Room, db_session: AsyncSession
) -> None:
    barovia = await _map(client, room, "Barovia")
    famiglia = await _map(client, room, "Famiglia")
    group = await _group(client, room, room.player, "Luoghi")
    await _add_map(client, room, room.player, barovia, group_id=group)
    await _add_map(client, room, room.player, famiglia, group_id=group)

    # Deleting the group keeps its map bookmarks, ungrouped (#467 AC8).
    assert (
        await client.delete(f"{room.url}/bookmarks/groups/{group}", headers=room.player.headers)
    ).status_code == 204
    rows = (await _list(client, room, room.player))["bookmarks"]
    assert [(b["name"], b["group_id"]) for b in rows] == [("Barovia", None), ("Famiglia", None)]

    deleted = await client.delete(f"{room.url}/maps/{barovia}", headers=room.master.headers)
    assert deleted.status_code == 204
    assert await _names(client, room, room.player) == ["Famiglia"]
    assert await _stored(db_session, room.player.id) == (1, 0)


async def test_export_and_erasure_include_map_bookmarks(
    client: AsyncClient, room: _Room, db_session: AsyncSession
) -> None:
    strahd = await _document(client, room, "Strahd")
    barovia = await _map(client, room, "Barovia")
    secret = await _map(client, room, "Segreta", "master")
    await _add(client, room, room.player, strahd)
    await _add_map(client, room, room.player, barovia)
    await _spotlight_map(client, room, secret, [room.player.id])

    export = await client.get("/account/export", headers=room.player.headers)

    assert export.status_code == 200
    bookmarks = export.json()["bookmarks"]
    assert [
        (b["document_id"], b["document_name"], b["map_id"], b["map_name"]) for b in bookmarks
    ] == [(strahd, "Strahd", None, None), (None, None, barovia, "Barovia")]
    # The spotlight of a map they can't see is not in the download (#467 AC9).
    assert secret not in export.text

    erased = await client.request(
        "DELETE", "/account", json={"confirmation": "DELETE"}, headers=room.player.headers
    )
    assert erased.status_code == 204
    assert await _stored(db_session, room.player.id) == (0, 0)


async def test_export_leaves_out_a_bookmark_of_another_rooms_target(
    client: AsyncClient,
    room: _Room,
    make_token: Callable[..., str],
    db_session: AsyncSession,
) -> None:
    # The player is in a second Room and sees its Document and map; a
    # bookmark row of the first Room pointing at them (never written by the
    # API) stays out of the download (security review of #468).
    elsewhere = await _new_room(client, make_token)
    invite = (
        await client.post(
            f"{elsewhere.url}/invitations",
            json={"role": "player"},
            headers=elsewhere.master.headers,
        )
    ).json()
    joined = await client.post(f"/invitations/{invite['code']}/accept", headers=room.player.headers)
    assert joined.status_code in (200, 201), joined.text
    foreign_document = await _document(client, elsewhere, "Vallaki")
    foreign_map = await _map(client, elsewhere, "Krezk")
    for position, (document_id, map_id) in enumerate(
        ((foreign_document, None), (None, foreign_map))
    ):
        db_session.add(
            BookmarkRow(
                id=uuid.uuid4(),
                room_id=uuid.UUID(room.id),
                user_id=uuid.UUID(room.player.id),
                document_id=uuid.UUID(document_id) if document_id else None,
                map_id=uuid.UUID(map_id) if map_id else None,
                spotlight=False,
                position=position,
            )
        )
    await db_session.flush()

    export = await client.get("/account/export", headers=room.player.headers)

    assert export.status_code == 200
    assert export.json()["bookmarks"] == []
    assert foreign_document not in export.text
    assert foreign_map not in export.text


async def test_the_database_keeps_one_target_and_one_bookmark_per_map(
    client: AsyncClient, room: _Room, db_session: AsyncSession
) -> None:
    strahd = await _document(client, room, "Strahd")
    barovia = await _map(client, room, "Barovia")

    def row(document_id: str | None, map_id: str | None) -> BookmarkRow:
        return BookmarkRow(
            id=uuid.uuid4(),
            room_id=uuid.UUID(room.id),
            user_id=uuid.UUID(room.player.id),
            document_id=uuid.UUID(document_id) if document_id else None,
            map_id=uuid.UUID(map_id) if map_id else None,
            spotlight=False,
            position=0,
        )

    for document_id, map_id in ((strahd, barovia), (None, None)):
        with pytest.raises(IntegrityError, match="ck_bookmarks_one_target"):
            async with db_session.begin_nested():
                db_session.add(row(document_id, map_id))
                await db_session.flush()
    db_session.add(row(None, barovia))
    await db_session.flush()
    with pytest.raises(IntegrityError, match="uq_bookmarks_user_map"):
        async with db_session.begin_nested():
            db_session.add(row(None, barovia))
            await db_session.flush()
