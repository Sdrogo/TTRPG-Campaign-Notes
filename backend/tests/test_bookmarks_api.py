"""Ticket 90 routes: personal bookmarks and groups, visibility at every exit
(a hidden Document drops out and comes back, Decision 2), the layout, leaving
the Room, the personal data export, "View as" and "In evidenza"."""

import uuid
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from typing import Any

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import VIEW_AS_HEADER
from app.main import app


@pytest.fixture(autouse=True)
def _rolled_back(db_session: AsyncSession) -> None:
    """Every test runs in the savepoint `db_session` rolls back."""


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


async def _room(client: AsyncClient, make_token: Callable[..., str]) -> _Room:
    def member() -> _Member:
        user_id = str(uuid.uuid4())
        return _Member(user_id, {"Authorization": f"Bearer {make_token(user_id)}"})

    master, player, other = member(), member(), member()
    room = (await client.post("/rooms", json={"name": "Barovia"}, headers=master.headers)).json()
    for invited in (player, other):
        invite = (
            await client.post(
                f"/rooms/{room['id']}/invitations", json={"role": "player"}, headers=master.headers
            )
        ).json()
        await client.post(f"/invitations/{invite['code']}/accept", headers=invited.headers)
    return _Room(room["id"], master, player, other)


async def _document(
    client: AsyncClient, room: _Room, name: str, visibility: str = "room", **fields: object
) -> str:
    response = await client.post(
        f"{room.url}/documents",
        json={"name": name, "visibility": visibility, **fields},
        headers=room.master.headers,
    )
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


async def _bookmark(
    client: AsyncClient, room: _Room, member: _Member, document_id: str, group_id: str | None = None
) -> dict[str, Any]:
    response = await client.post(
        f"{room.url}/bookmarks",
        json={"document_id": document_id, "group_id": group_id},
        headers=member.headers,
    )
    assert response.status_code == 201, response.text
    return dict(response.json())


async def _list(client: AsyncClient, room: _Room, member: _Member) -> dict[str, Any]:
    response = await client.get(f"{room.url}/bookmarks", headers=member.headers)
    assert response.status_code == 200, response.text
    return dict(response.json())


def _names(listing: dict[str, Any]) -> list[str]:
    return [b["document"]["name"] for b in listing["bookmarks"]]


async def _group(client: AsyncClient, room: _Room, member: _Member, name: str) -> str:
    response = await client.post(
        f"{room.url}/bookmark-groups", json={"name": name}, headers=member.headers
    )
    assert response.status_code == 201, response.text
    return str(next(g["id"] for g in response.json()["groups"] if g["name"] == name))


async def test_member_bookmarks_and_nobody_else_sees_them(
    client: AsyncClient, make_token: Callable[..., str]
) -> None:
    room = await _room(client, make_token)
    strahd = await _document(client, room, "Strahd", subtitle="Il conte")
    listing = await _bookmark(client, room, room.player, strahd)
    assert listing["read_only"] is False
    [only] = listing["bookmarks"]
    assert only["group_id"] is None and only["is_new"] is False
    assert only["document"]["name"] == "Strahd"
    assert only["document"]["subtitle"] == "Il conte"
    assert only["document"]["image_url"] is None

    # Personal (Decision 1): the Master and the other Player have none.
    assert (await _list(client, room, room.master))["bookmarks"] == []
    assert (await _list(client, room, room.other))["bookmarks"] == []
    # Another member's bookmark can't be removed (404).
    response = await client.delete(f"{room.url}/bookmarks/{only['id']}", headers=room.other.headers)
    assert response.status_code == 404

    again = await client.post(
        f"{room.url}/bookmarks", json={"document_id": strahd}, headers=room.player.headers
    )
    assert again.status_code == 409


async def test_outsider_is_refused(client: AsyncClient, make_token: Callable[..., str]) -> None:
    room = await _room(client, make_token)
    outsider = str(uuid.uuid4())
    response = await client.get(
        f"{room.url}/bookmarks", headers={"Authorization": f"Bearer {make_token(outsider)}"}
    )
    assert response.status_code == 403


async def test_hidden_document_can_not_be_bookmarked_and_drops_out_until_shown(
    client: AsyncClient, make_token: Callable[..., str]
) -> None:
    room = await _room(client, make_token)
    secret = await _document(client, room, "Segreto", "master")
    response = await client.post(
        f"{room.url}/bookmarks", json={"document_id": secret}, headers=room.player.headers
    )
    assert response.status_code == 404  # the same as a missing one (VR-07)

    shown = await _document(client, room, "Vallaki")
    await _bookmark(client, room, room.player, shown)
    hide = await client.patch(
        f"{room.url}/documents/{shown}", json={"visibility": "master"}, headers=room.master.headers
    )
    assert hide.status_code == 200
    assert _names(await _list(client, room, room.player)) == []
    # The toggle can't probe it either.
    response = await client.delete(
        f"{room.url}/documents/{shown}/bookmark", headers=room.player.headers
    )
    assert response.status_code == 404

    show = await client.patch(
        f"{room.url}/documents/{shown}", json={"visibility": "room"}, headers=room.master.headers
    )
    assert show.status_code == 200
    assert _names(await _list(client, room, room.player)) == ["Vallaki"]


async def test_groups_layout_and_group_deletion(
    client: AsyncClient, make_token: Callable[..., str]
) -> None:
    room = await _room(client, make_token)
    a = await _document(client, room, "A")
    b = await _document(client, room, "B")
    c = await _document(client, room, "C")
    hidden = await _document(client, room, "H")
    group = await _group(client, room, room.player, "Sessione 12")
    duplicate = await client.post(
        f"{room.url}/bookmark-groups", json={"name": "sessione 12"}, headers=room.player.headers
    )
    assert duplicate.status_code == 409
    blank = await client.post(
        f"{room.url}/bookmark-groups", json={"name": "  "}, headers=room.player.headers
    )
    assert blank.status_code == 422

    await _bookmark(client, room, room.player, a, group)
    await _bookmark(client, room, room.player, hidden, group)
    await _bookmark(client, room, room.player, b, group)
    listing = await _bookmark(client, room, room.player, c)
    ids = {x["document"]["name"]: x["id"] for x in listing["bookmarks"]}
    assert _names(listing) == ["C", "A", "H", "B"]  # ungrouped first

    await client.patch(
        f"{room.url}/documents/{hidden}", json={"visibility": "master"}, headers=room.master.headers
    )
    # The layout lists only what is visible; H keeps its slot between B and A.
    response = await client.put(
        f"{room.url}/bookmarks/layout",
        json={
            "groups": [{"id": group, "bookmark_ids": [ids["B"], ids["C"]]}],
            "ungrouped": [ids["A"]],
        },
        headers=room.player.headers,
    )
    assert response.status_code == 200, response.text
    assert _names(response.json()) == ["A", "B", "C"]
    naming_hidden = await client.put(
        f"{room.url}/bookmarks/layout",
        json={
            "groups": [{"id": group, "bookmark_ids": [ids["B"], ids["C"], ids["H"]]}],
            "ungrouped": [ids["A"]],
        },
        headers=room.player.headers,
    )
    assert naming_hidden.status_code == 422
    await client.patch(
        f"{room.url}/documents/{hidden}", json={"visibility": "room"}, headers=room.master.headers
    )
    assert _names(await _list(client, room, room.player)) == ["A", "B", "H", "C"]

    edit = await client.patch(
        f"{room.url}/bookmark-groups/{group}",
        json={"name": "PNG", "color": "red", "collapsed": True},
        headers=room.player.headers,
    )
    assert edit.status_code == 200
    [edited] = edit.json()["groups"]
    assert (edited["name"], edited["color"], edited["collapsed"]) == ("PNG", "red", True)
    uncolored = await client.patch(
        f"{room.url}/bookmark-groups/{group}", json={"color": None}, headers=room.player.headers
    )
    assert uncolored.json()["groups"][0]["color"] is None

    moved = await client.delete(f"{room.url}/bookmark-groups/{group}", headers=room.player.headers)
    assert moved.status_code == 200
    assert moved.json()["groups"] == []
    assert _names(moved.json()) == ["A", "B", "H", "C"]
    assert all(x["group_id"] is None for x in moved.json()["bookmarks"])

    second = await _group(client, room, room.player, "Via")
    await client.put(
        f"{room.url}/bookmarks/layout",
        json={
            "groups": [{"id": second, "bookmark_ids": [ids["A"]]}],
            "ungrouped": [ids["B"], ids["H"], ids["C"]],
        },
        headers=room.player.headers,
    )
    removed = await client.delete(
        f"{room.url}/bookmark-groups/{second}?remove_bookmarks=true", headers=room.player.headers
    )
    assert _names(removed.json()) == ["B", "H", "C"]


async def test_removing_a_bookmark_and_the_toggle(
    client: AsyncClient, make_token: Callable[..., str]
) -> None:
    room = await _room(client, make_token)
    a = await _document(client, room, "A")
    listing = await _bookmark(client, room, room.player, a)
    response = await client.delete(
        f"{room.url}/documents/{a}/bookmark", headers=room.player.headers
    )
    assert response.status_code == 200
    assert response.json()["bookmarks"] == []
    listing = await _bookmark(client, room, room.player, a)
    response = await client.delete(
        f"{room.url}/bookmarks/{listing['bookmarks'][0]['id']}", headers=room.player.headers
    )
    assert response.json()["bookmarks"] == []


async def test_deleted_document_and_leaving_the_room_remove_the_rows(
    client: AsyncClient, make_token: Callable[..., str]
) -> None:
    room = await _room(client, make_token)
    a = await _document(client, room, "A")
    b = await _document(client, room, "B")
    await _bookmark(client, room, room.player, a)
    await _bookmark(client, room, room.player, b)
    await _group(client, room, room.player, "G")
    await client.delete(f"{room.url}/documents/{a}", headers=room.master.headers)
    assert _names(await _list(client, room, room.player)) == ["B"]

    left = await client.delete(f"{room.url}/members/{room.player.id}", headers=room.master.headers)
    assert left.status_code == 204
    invite = (
        await client.post(
            f"{room.url}/invitations", json={"role": "player"}, headers=room.master.headers
        )
    ).json()
    await client.post(f"/invitations/{invite['code']}/accept", headers=room.player.headers)
    back = await _list(client, room, room.player)
    assert back["bookmarks"] == [] and back["groups"] == []


async def test_personal_export_lists_only_visible_bookmarks(
    client: AsyncClient, make_token: Callable[..., str]
) -> None:
    room = await _room(client, make_token)
    a = await _document(client, room, "Visibile")
    h = await _document(client, room, "Nascosto")
    group = await _group(client, room, room.player, "PNG")
    await _bookmark(client, room, room.player, a, group)
    await _bookmark(client, room, room.player, h)
    await client.patch(
        f"{room.url}/documents/{h}", json={"visibility": "master"}, headers=room.master.headers
    )
    export = (await client.get("/account/export", headers=room.player.headers)).json()
    [mine] = export["bookmarks"]
    assert mine["room_id"] == room.id
    assert mine["groups"] == ["PNG"]
    assert mine["bookmarks"] == [{"document_id": a, "document_name": "Visibile", "group": "PNG"}]
    assert "Nascosto" not in str(export)


async def test_caps_count_only_what_the_member_sees(
    client: AsyncClient, make_token: Callable[..., str], monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.domain import bookmarks

    monkeypatch.setattr(bookmarks, "MAX_BOOKMARKS", 1)
    room = await _room(client, make_token)
    a = await _document(client, room, "A")
    b = await _document(client, room, "B")
    await _bookmark(client, room, room.player, a)
    full = await client.post(
        f"{room.url}/bookmarks", json={"document_id": b}, headers=room.player.headers
    )
    assert full.status_code == 409
    await client.patch(
        f"{room.url}/documents/{a}", json={"visibility": "master"}, headers=room.master.headers
    )
    await _bookmark(client, room, room.player, b)


async def test_unknown_group_is_refused(
    client: AsyncClient, make_token: Callable[..., str]
) -> None:
    room = await _room(client, make_token)
    a = await _document(client, room, "A")
    theirs = await _group(client, room, room.other, "Loro")
    response = await client.post(
        f"{room.url}/bookmarks",
        json={"document_id": a, "group_id": theirs},
        headers=room.player.headers,
    )
    assert response.status_code == 422
    edit = await client.patch(
        f"{room.url}/bookmark-groups/{theirs}", json={"name": "x"}, headers=room.player.headers
    )
    assert edit.status_code == 404


async def test_highlight_flow(client: AsyncClient, make_token: Callable[..., str]) -> None:
    room = await _room(client, make_token)
    npc = await _document(client, room, "Ireena")
    only_player = await _document(
        client, room, "Lettera", "selective", selective_user_ids=[room.player.id]
    )

    # Only the Master (a Player gets 403).
    refused = await client.post(
        f"{room.url}/documents/{npc}/highlight",
        json={"all_players": True},
        headers=room.player.headers,
    )
    assert refused.status_code == 403

    state = await client.get(
        f"{room.url}/documents/{only_player}/highlight", headers=room.master.headers
    )
    assert state.json() == {"highlighted_user_ids": [], "eligible_user_ids": [room.player.id]}
    # "Tutti i giocatori" skips who can't see it; naming them is refused.
    response = await client.post(
        f"{room.url}/documents/{only_player}/highlight",
        json={"all_players": True},
        headers=room.master.headers,
    )
    assert response.json()["highlighted_user_ids"] == [room.player.id]
    bad = await client.post(
        f"{room.url}/documents/{only_player}/highlight",
        json={"user_ids": [room.other.id]},
        headers=room.master.headers,
    )
    assert bad.status_code == 422
    assert (await _list(client, room, room.other))["bookmarks"] == []

    listing = await _list(client, room, room.player)
    [master_group] = listing["groups"]
    assert master_group["kind"] == "master"
    [received] = listing["bookmarks"]
    assert received["group_id"] == master_group["id"] and received["is_new"] is True

    # The master group can't be renamed or deleted.
    rename = await client.patch(
        f"{room.url}/bookmark-groups/{master_group['id']}",
        json={"name": "Mio"},
        headers=room.player.headers,
    )
    assert rename.status_code == 422
    delete = await client.delete(
        f"{room.url}/bookmark-groups/{master_group['id']}", headers=room.player.headers
    )
    assert delete.status_code == 422
    seen = await client.post(f"{room.url}/bookmarks/seen", headers=room.player.headers)
    assert seen.json()["bookmarks"][0]["is_new"] is False

    # Already bookmarked: nothing moves, it only becomes "Nuovo".
    mine = await _group(client, room, room.player, "Miei")
    await _bookmark(client, room, room.player, npc, mine)
    await client.post(
        f"{room.url}/documents/{npc}/highlight",
        json={"user_ids": [room.player.id]},
        headers=room.master.headers,
    )
    listing = await _list(client, room, room.player)
    ireena = next(b for b in listing["bookmarks"] if b["document"]["name"] == "Ireena")
    assert ireena["group_id"] == mine and ireena["is_new"] is True

    # "Togli evidenza": the one still in the master group goes, the one the
    # Player filed stays.
    for document_id in (only_player, npc):
        response = await client.delete(
            f"{room.url}/documents/{document_id}/highlight", headers=room.master.headers
        )
        assert response.json()["highlighted_user_ids"] == []
    assert _names(await _list(client, room, room.player)) == ["Ireena"]


async def test_highlight_again_after_unfollow_and_the_other_player_never_knows(
    client: AsyncClient, make_token: Callable[..., str]
) -> None:
    room = await _room(client, make_token)
    npc = await _document(client, room, "Ireena")
    await client.post(
        f"{room.url}/documents/{npc}/highlight",
        json={"all_players": True},
        headers=room.master.headers,
    )
    listing = await _list(client, room, room.player)
    await client.delete(
        f"{room.url}/bookmarks/{listing['bookmarks'][0]['id']}", headers=room.player.headers
    )
    assert _names(await _list(client, room, room.player)) == []
    # The highlight record is the Master's: unfollowing doesn't change it.
    state = await client.get(f"{room.url}/documents/{npc}/highlight", headers=room.master.headers)
    assert sorted(state.json()["highlighted_user_ids"]) == sorted([room.player.id, room.other.id])
    await client.post(
        f"{room.url}/documents/{npc}/highlight",
        json={"user_ids": [room.player.id]},
        headers=room.master.headers,
    )
    assert _names(await _list(client, room, room.player)) == ["Ireena"]
    # A Player can't read the record.
    peek = await client.get(f"{room.url}/documents/{npc}/highlight", headers=room.other.headers)
    assert peek.status_code == 403


async def test_view_as_shows_the_masters_own_bookmarks_and_the_players_master_group(
    client: AsyncClient, make_token: Callable[..., str]
) -> None:
    room = await _room(client, make_token)
    public = await _document(client, room, "Pubblico")
    secret = await _document(client, room, "Segreto", "master")
    npc = await _document(client, room, "Ireena")
    private_pick = await _document(client, room, "Scelta del Player")
    await _bookmark(client, room, room.master, public)
    await _bookmark(client, room, room.master, secret)
    await _bookmark(client, room, room.player, private_pick)
    await client.post(
        f"{room.url}/documents/{npc}/highlight",
        json={"user_ids": [room.player.id]},
        headers=room.master.headers,
    )

    viewing = {**room.master.headers, VIEW_AS_HEADER: room.player.id}
    listing = (await client.get(f"{room.url}/bookmarks", headers=viewing)).json()
    assert listing["read_only"] is True
    assert sorted(_names(listing)) == ["Ireena", "Pubblico"]
    assert [g["kind"] for g in listing["groups"]] == ["master"]
    # Read only: any write while viewing as is refused.
    write = await client.post(f"{room.url}/bookmarks", json={"document_id": npc}, headers=viewing)
    assert write.status_code == 403
