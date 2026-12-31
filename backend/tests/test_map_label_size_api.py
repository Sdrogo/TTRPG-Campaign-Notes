"""The size of a geographic map's names (#543_1): stored on the map, read by
everyone who sees it, changed by its managers only, and carried by the map
file, the Room's JSON export and import and the Room's copy."""

import uuid
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from typing import Any

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.main import app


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

    @property
    def maps_url(self) -> str:
        return f"/rooms/{self.id}/maps"

    def map_url(self, map_id: str) -> str:
        return f"/rooms/{self.id}/maps/{map_id}"


def _member(make_token: Callable[..., str]) -> _Member:
    user_id = str(uuid.uuid4())
    return _Member(id=user_id, headers={"Authorization": f"Bearer {make_token(user_id)}"})


async def _join(client: AsyncClient, room_id: str, master: _Member, member: _Member) -> None:
    invite = (
        await client.post(
            f"/rooms/{room_id}/invitations", json={"role": "player"}, headers=master.headers
        )
    ).json()
    accepted = await client.post(f"/invitations/{invite['code']}/accept", headers=member.headers)
    assert accepted.status_code in (200, 201), accepted.text


async def _room(client: AsyncClient, make_token: Callable[..., str]) -> _Room:
    master, player = _member(make_token), _member(make_token)
    room = (await client.post("/rooms", json={"name": "Tokyo"}, headers=master.headers)).json()
    await _join(client, room["id"], master, player)
    return _Room(id=room["id"], master=master, player=player)


async def _geo_map(client: AsyncClient, room: _Room, creator: _Member) -> dict[str, Any]:
    response = await client.post(
        room.maps_url,
        json={"name": "Shibuya di notte", "kind": "geographic"},
        headers=creator.headers,
    )
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


async def _resize(client: AsyncClient, room: _Room, map_id: str, who: _Member, size: Any) -> Any:
    return await client.patch(room.map_url(map_id), json={"label_size": size}, headers=who.headers)


async def _size(client: AsyncClient, room: _Room, map_id: str, viewer: _Member) -> Any:
    response = await client.get(f"{room.map_url(map_id)}/geo", headers=viewer.headers)
    assert response.status_code == 200, response.text
    return response.json()["label_size"]


async def test_a_map_starts_medium_and_its_master_changes_the_size_for_everyone(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    geo = await _geo_map(client, room, room.master)
    assert geo["label_size"] == "medium"

    large = await _resize(client, room, geo["id"], room.master, "large")
    assert large.status_code == 200, large.text
    assert large.json()["label_size"] == "large"
    assert await _size(client, room, geo["id"], room.player) == "large"
    listed = (await client.get(room.maps_url, headers=room.player.headers)).json()
    assert [m["label_size"] for m in listed] == ["large"]

    # Another setting changed alone leaves the size as it is.
    renamed = await client.patch(
        room.map_url(geo["id"]), json={"name": "Shinjuku"}, headers=room.master.headers
    )
    assert renamed.json()["label_size"] == "large"
    small = await _resize(client, room, geo["id"], room.master, "small")
    assert small.json()["label_size"] == "small"


@pytest.mark.parametrize("size", ["huge", "", "LARGE", 2, True, ["large"]])
async def test_a_size_that_is_not_one_of_the_three_is_refused(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient, size: Any
) -> None:
    room = await _room(client, make_token)
    geo = await _geo_map(client, room, room.master)

    assert (await _resize(client, room, geo["id"], room.master, size)).status_code == 422
    assert await _size(client, room, geo["id"], room.master) == "medium"


async def test_only_the_maps_managers_change_the_size_even_on_an_unlocked_map(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    """D-35: the size is a setting of the map, its creator's and the
    Master's; `players_can_edit` (spec 42) opens the board, not the settings."""
    room = await _room(client, make_token)
    geo = await _geo_map(client, room, room.master)

    assert (await _resize(client, room, geo["id"], room.player, "large")).status_code == 403
    unlocked = await client.patch(
        room.map_url(geo["id"]), json={"players_can_edit": True}, headers=room.master.headers
    )
    assert unlocked.json()["players_can_edit"] is True
    # The Player now saves the board, and still can't touch the size.
    board = await client.put(
        f"{room.map_url(geo['id'])}/geo",
        json={"base_revision": unlocked.json()["revision"]},
        headers=room.player.headers,
    )
    assert board.status_code == 200, board.text
    refused = await _resize(client, room, geo["id"], room.player, "large")
    assert refused.status_code == 403
    assert await _size(client, room, geo["id"], room.master) == "medium"

    # Someone who doesn't see the map learns nothing (VR-07), nor does a
    # stranger to the Room.
    hidden = await client.patch(
        room.map_url(geo["id"]), json={"visibility": "master"}, headers=room.master.headers
    )
    assert hidden.status_code == 200, hidden.text
    assert (await _resize(client, room, geo["id"], room.player, "large")).status_code == 404
    stranger = _member(make_token)
    assert (await _resize(client, room, geo["id"], stranger, "large")).status_code == 403
    assert await _size(client, room, geo["id"], room.master) == "medium"


async def test_a_player_changes_the_size_of_a_map_they_created_and_the_master_too(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    allowed = await client.patch(
        f"/rooms/{room.id}",
        json={"players_can_create_documents": True},
        headers=room.master.headers,
    )
    assert allowed.status_code == 200, allowed.text
    mine = await _geo_map(client, room, room.player)
    other = _member(make_token)
    await _join(client, room.id, room.master, other)

    assert (await _resize(client, room, mine["id"], room.player, "small")).status_code == 200
    # The map has the Room's default visibility: the other Player sees it, so
    # the refusal is 403, never the 404 of a map hidden from them (VR-07).
    assert await _size(client, room, mine["id"], other) == "small"
    assert (await _resize(client, room, mine["id"], other, "large")).status_code == 403
    assert (await _resize(client, room, mine["id"], room.master, "large")).status_code == 200
    assert await _size(client, room, mine["id"], room.player) == "large"


async def test_a_free_map_has_no_size_to_change(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    free = (
        await client.post(room.maps_url, json={"name": "Rete"}, headers=room.master.headers)
    ).json()

    assert free["label_size"] == "medium"
    assert (await _resize(client, room, free["id"], room.master, "large")).status_code == 409


async def test_the_size_is_in_the_maps_file_and_comes_back_on_import(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    geo = await _geo_map(client, room, room.master)
    export_url = f"{room.map_url(geo['id'])}/export"

    medium = (await client.get(export_url, headers=room.master.headers)).json()
    assert "label_size" not in medium
    await _resize(client, room, geo["id"], room.master, "large")
    exported = (await client.get(export_url, headers=room.player.headers)).json()
    assert exported["label_size"] == "large"

    imported = await client.post(
        f"{room.maps_url}/import", json={"map": exported}, headers=room.master.headers
    )
    assert imported.status_code == 201, imported.text
    assert imported.json()["label_size"] == "large"
    # Optional in the file: without it the new map is medium.
    plain = await client.post(
        f"{room.maps_url}/import", json={"map": medium}, headers=room.master.headers
    )
    assert plain.json()["label_size"] == "medium"
    for body in ({**exported, "label_size": "huge"}, {**exported, "label_size": None}):
        refused = await client.post(
            f"{room.maps_url}/import", json={"map": body}, headers=room.master.headers
        )
        assert refused.status_code == 422, refused.text


async def test_a_duplicated_rooms_map_keeps_its_size(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room = await _room(client, make_token)
    geo = await _geo_map(client, room, room.master)
    await _resize(client, room, geo["id"], room.master, "small")

    copy = await client.post(f"/rooms/{room.id}/duplicate", headers=room.master.headers)
    assert copy.status_code == 201, copy.text
    copied = (
        await client.get(f"/rooms/{copy.json()['room']['id']}/maps", headers=room.master.headers)
    ).json()
    assert [m["label_size"] for m in copied] == ["small"]
