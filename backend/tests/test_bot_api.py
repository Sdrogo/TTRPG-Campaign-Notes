"""Ticket 89: the read-only API for apps and bots. A personal key reads as
its owner (Invariant 1: the same filter as the Documents list), only on
`/bot/v1`, and an access token never works there."""

import io
import uuid
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.api_keys import BOT_READ_THROTTLE
from app.db.models import ApiKeyRow
from app.main import app


@pytest_asyncio.fixture
async def client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


def _png() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (60, 40), color=(120, 40, 200)).save(buffer, format="PNG")
    return buffer.getvalue()


def _bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@dataclass
class _Table:
    room_id: str
    master: dict[str, str]
    player: dict[str, str]
    player_id: str
    master_key: str
    player_key: str
    lucrezia: str
    secret: str
    diary: str
    npc_tag: str


async def _key(client: AsyncClient, headers: dict[str, str]) -> str:
    response = await client.post("/account/api-keys", json={"name": "Elder Bot"}, headers=headers)
    key: str = response.json()["key"]
    return key


async def _document(
    client: AsyncClient, table_room: str, headers: dict[str, str], **body: object
) -> str:
    response = await client.post(f"/rooms/{table_room}/documents", json=body, headers=headers)
    assert response.status_code == 201, response.text
    document_id: str = response.json()["id"]
    return document_id


async def _table(client: AsyncClient, make_token: Callable[..., str]) -> _Table:
    """A Room "Roma" with a Master (named Andrea) and a Player (Marco), a
    Room Document played by Marco with a Tag and an image, a Master-only one
    and the Player's own Private one."""
    master = _bearer(make_token(str(uuid.uuid4())))
    player_id = str(uuid.uuid4())
    player = _bearer(make_token(player_id))
    await client.patch("/account", json={"display_name": "Andrea"}, headers=master)
    await client.patch("/account", json={"display_name": "Marco"}, headers=player)
    room_id = (await client.post("/rooms", json={"name": "Roma"}, headers=master)).json()["id"]
    invite = (
        await client.post(f"/rooms/{room_id}/invitations", json={"role": "player"}, headers=master)
    ).json()
    await client.post(f"/invitations/{invite['code']}/accept", headers=player)
    tags = (await client.get(f"/rooms/{room_id}/tags", headers=master)).json()
    npc_tag = next(t["id"] for t in tags if t["name"] == "NPC")
    secret = await _document(client, room_id, master, name="Secret Plot", visibility="master")
    lucrezia = await _document(
        client,
        room_id,
        master,
        name="Lucrezia",
        subtitle="Principe di Roma",
        description=f"**Queen** of #[Secret Plot](doc:{secret}).",
        tag_ids=[npc_tag],
    )
    linked = await client.put(
        f"/rooms/{room_id}/documents/{lucrezia}/player", json={"user_id": player_id}, headers=master
    )
    assert linked.status_code == 200, linked.text
    await client.post(
        f"/rooms/{room_id}/documents/{lucrezia}/images",
        files={"file": ("l.png", _png(), "image/png")},
        headers=master,
    )
    diary = await _document(client, room_id, player, name="Diary", visibility="private")
    return _Table(
        room_id=room_id,
        master=master,
        player=player,
        player_id=player_id,
        master_key=await _key(client, master),
        player_key=await _key(client, player),
        lucrezia=lucrezia,
        secret=secret,
        diary=diary,
        npc_tag=npc_tag,
    )


async def test_without_a_valid_key_nothing_is_read(
    db_session: AsyncSession,
    make_token: Callable[..., str],
    client: AsyncClient,
    fake_storage: dict[str, bytes],
) -> None:
    table = await _table(client, make_token)

    assert (await client.get("/bot/v1/me")).status_code == 401
    for bad in ("exl_" + "a" * 43, "not-a-key", make_token(str(uuid.uuid4()))):
        response = await client.get("/bot/v1/me", headers=_bearer(bad))
        assert response.status_code == 401
        assert response.json()["detail"] == "Invalid or revoked key"

    # A key never opens the app's own routes, which take only access tokens.
    response = await client.get(
        f"/rooms/{table.room_id}/documents", headers=_bearer(table.master_key)
    )
    assert response.status_code == 401

    key_id = (await client.get("/account/api-keys", headers=table.master)).json()[0]["id"]
    await client.delete(f"/account/api-keys/{key_id}", headers=table.master)
    assert (await client.get("/bot/v1/me", headers=_bearer(table.master_key))).status_code == 401


async def test_me_and_rooms_describe_the_key_owner(
    db_session: AsyncSession,
    make_token: Callable[..., str],
    client: AsyncClient,
    fake_storage: dict[str, bytes],
) -> None:
    table = await _table(client, make_token)
    await client.post(
        f"/rooms/{table.room_id}/image",
        files={"file": ("r.png", _png(), "image/png")},
        headers=table.master,
    )
    other_master = _bearer(make_token(str(uuid.uuid4())))
    await client.post("/rooms", json={"name": "altra"}, headers=other_master)

    me = (await client.get("/bot/v1/me", headers=_bearer(table.player_key))).json()
    assert me == {"id": table.player_id, "display_name": "Marco"}
    row = (
        await db_session.execute(
            select(ApiKeyRow).where(ApiKeyRow.user_id == uuid.UUID(table.player_id))
        )
    ).scalar_one()
    assert row.last_used_at is not None

    master_rooms = (await client.get("/bot/v1/rooms", headers=_bearer(table.master_key))).json()
    assert [(r["id"], r["name"], r["role"]) for r in master_rooms] == [
        (table.room_id, "Roma", "master")
    ]
    assert master_rooms[0]["image_url"]
    player_rooms = (await client.get("/bot/v1/rooms", headers=_bearer(table.player_key))).json()
    assert [r["role"] for r in player_rooms] == ["player"]

    no_image = _bearer(make_token(str(uuid.uuid4())))
    await client.post("/rooms", json={"name": "Zeta"}, headers=no_image)
    await client.post("/rooms", json={"name": "alfa"}, headers=no_image)
    rooms = (
        await client.get("/bot/v1/rooms", headers=_bearer(await _key(client, no_image)))
    ).json()
    assert [r["name"] for r in rooms] == ["alfa", "Zeta"]
    assert [r["image_url"] for r in rooms] == [None, None]


async def test_tags_list_the_room_tags_with_the_main_flag(
    db_session: AsyncSession,
    make_token: Callable[..., str],
    client: AsyncClient,
    fake_storage: dict[str, bytes],
) -> None:
    table = await _table(client, make_token)

    tags = (
        await client.get(f"/bot/v1/rooms/{table.room_id}/tags", headers=_bearer(table.player_key))
    ).json()
    app_tags = (await client.get(f"/rooms/{table.room_id}/tags", headers=table.player)).json()

    assert {t["id"]: t["main"] for t in tags} == {
        t["id"]: t["main_position"] is not None for t in app_tags
    }
    assert [t["name"].casefold() for t in tags] == sorted(t["name"].casefold() for t in tags)

    outsider = await _key(client, _bearer(make_token(str(uuid.uuid4()))))
    response = await client.get(f"/bot/v1/rooms/{table.room_id}/tags", headers=_bearer(outsider))
    assert response.status_code == 404
    assert response.json()["detail"] == "Room not found"


async def test_documents_are_cards_filtered_for_the_key_owner(
    db_session: AsyncSession,
    make_token: Callable[..., str],
    client: AsyncClient,
    fake_storage: dict[str, bytes],
) -> None:
    table = await _table(client, make_token)
    url = f"/bot/v1/rooms/{table.room_id}/documents"

    # Invariant 1: the Master sees everything, the Player not the Master-only one.
    master = (await client.get(url, headers=_bearer(table.master_key))).json()
    assert master["total"] == 3
    assert [(d["name"], d["visibility"]) for d in master["items"]] == [
        ("Diary", "private"),
        ("Lucrezia", "room"),
        ("Secret Plot", "master"),
    ]
    player = (await client.get(url, headers=_bearer(table.player_key))).json()
    assert [d["name"] for d in player["items"]] == ["Diary", "Lucrezia"]

    lucrezia = player["items"][1]
    assert lucrezia["subtitle"] == "Principe di Roma"
    assert lucrezia["description"] == "Queen of Secret Plot."
    assert lucrezia["description_truncated"] is False
    assert lucrezia["played_by"] == "Marco"
    assert [t["id"] for t in lucrezia["tags"]] == [table.npc_tag]
    assert len(lucrezia["images"]) == 1
    assert lucrezia["images"][0]["is_favorite"] is True
    assert lucrezia["images"][0]["url"]
    diary = player["items"][0]
    assert (diary["played_by"], diary["tags"], diary["images"]) == (None, [], [])


async def test_documents_search_filter_and_page(
    db_session: AsyncSession,
    make_token: Callable[..., str],
    client: AsyncClient,
    fake_storage: dict[str, bytes],
) -> None:
    table = await _table(client, make_token)
    url = f"/bot/v1/rooms/{table.room_id}/documents"
    key = _bearer(table.master_key)

    by_subtitle = (await client.get(url, params={"q": "ROMA"}, headers=key)).json()
    assert [d["name"] for d in by_subtitle["items"]] == ["Lucrezia"]
    tagged = (await client.get(url, params={"tag": table.npc_tag}, headers=key)).json()
    assert [d["name"] for d in tagged["items"]] == ["Lucrezia"]
    page = (await client.get(url, params={"limit": 1, "offset": 1}, headers=key)).json()
    assert page["total"] == 3
    assert [d["name"] for d in page["items"]] == ["Lucrezia"]
    assert (await client.get(url, params={"limit": 101}, headers=key)).status_code == 422
    assert (await client.get(url, params={"q": "x" * 101}, headers=key)).status_code == 422


async def test_one_document_card_follows_the_same_visibility(
    db_session: AsyncSession,
    make_token: Callable[..., str],
    client: AsyncClient,
    fake_storage: dict[str, bytes],
) -> None:
    table = await _table(client, make_token)
    base = f"/bot/v1/rooms/{table.room_id}/documents"

    card = (await client.get(f"{base}/{table.lucrezia}", headers=_bearer(table.player_key))).json()
    assert card["id"] == table.lucrezia
    assert card["room_id"] == table.room_id
    assert card["played_by"] == "Marco"

    # VR-07: a Document the owner can't see doesn't exist for their key.
    hidden = await client.get(f"{base}/{table.secret}", headers=_bearer(table.player_key))
    assert hidden.status_code == 404
    seen = await client.get(f"{base}/{table.secret}", headers=_bearer(table.master_key))
    assert seen.json()["visibility"] == "master"

    outsider = await _key(client, _bearer(make_token(str(uuid.uuid4()))))
    response = await client.get(f"{base}/{table.lucrezia}", headers=_bearer(outsider))
    assert response.status_code == 404


async def test_a_key_is_limited_per_minute(
    db_session: AsyncSession,
    make_token: Callable[..., str],
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    key = _bearer(await _key(client, _bearer(make_token(str(uuid.uuid4())))))
    monkeypatch.setattr(BOT_READ_THROTTLE, "limit", 2)

    assert (await client.get("/bot/v1/me", headers=key)).status_code == 200
    assert (await client.get("/bot/v1/rooms", headers=key)).status_code == 200
    refused = await client.get("/bot/v1/me", headers=key)
    assert refused.status_code == 429
    assert int(refused.headers["Retry-After"]) >= 1
