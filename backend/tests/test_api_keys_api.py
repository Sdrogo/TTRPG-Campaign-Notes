"""Ticket 89: the caller's own keys for apps and bots on the Account page."""

import uuid
from collections.abc import AsyncIterator, Callable

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import ApiKeyRow
from app.domain.api_keys import MAX_KEYS_PER_USER, hash_key
from app.main import app


@pytest_asyncio.fixture
async def client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


def _headers(make_token: Callable[..., str], user_id: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(user_id)}"}


async def test_keys_need_a_signed_in_user(client: AsyncClient) -> None:
    assert (await client.get("/account/api-keys")).status_code == 401
    assert (await client.post("/account/api-keys", json={"name": "x"})).status_code == 401


async def test_a_new_key_is_shown_once_and_only_its_hash_is_stored(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    headers = _headers(make_token, str(uuid.uuid4()))

    created = await client.post("/account/api-keys", json={"name": "  Elder Bot "}, headers=headers)

    assert created.status_code == 201
    body = created.json()
    assert body["name"] == "Elder Bot"
    assert body["key"].startswith("exl_")
    assert body["prefix"] == body["key"][:8]
    assert body["last_used_at"] is None
    row = (
        await db_session.execute(select(ApiKeyRow).where(ApiKeyRow.id == uuid.UUID(body["id"])))
    ).scalar_one()
    assert row.key_hash == hash_key(body["key"])
    assert body["key"] not in (row.key_hash, row.prefix, row.name)

    listed = (await client.get("/account/api-keys", headers=headers)).json()
    assert [k["id"] for k in listed] == [body["id"]]
    assert "key" not in listed[0]


async def test_a_bad_name_or_too_many_keys_is_refused(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    headers = _headers(make_token, str(uuid.uuid4()))

    blank = await client.post("/account/api-keys", json={"name": "  "}, headers=headers)
    assert blank.status_code == 422
    assert blank.json()["detail"] == "The key name is required and can be up to 60 characters"

    for index in range(MAX_KEYS_PER_USER):
        made = await client.post("/account/api-keys", json={"name": f"k{index}"}, headers=headers)
        assert made.status_code == 201
    over = await client.post("/account/api-keys", json={"name": "one more"}, headers=headers)
    assert over.status_code == 422
    assert "at most 5 keys" in over.json()["detail"]

    # A revoked key frees its place.
    first = (await client.get("/account/api-keys", headers=headers)).json()[0]
    assert (
        await client.delete(f"/account/api-keys/{first['id']}", headers=headers)
    ).status_code == 204
    again = await client.post("/account/api-keys", json={"name": "one more"}, headers=headers)
    assert again.status_code == 201


async def test_only_the_owner_revokes_a_key_and_a_revoked_one_is_gone(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    owner = _headers(make_token, str(uuid.uuid4()))
    other = _headers(make_token, str(uuid.uuid4()))
    key = (await client.post("/account/api-keys", json={"name": "Bot"}, headers=owner)).json()

    assert (await client.get("/account/api-keys", headers=other)).json() == []
    refused = await client.delete(f"/account/api-keys/{key['id']}", headers=other)
    assert refused.status_code == 404
    assert refused.json()["detail"] == "Key not found"

    assert (await client.delete(f"/account/api-keys/{key['id']}", headers=owner)).status_code == 204
    assert (await client.get("/account/api-keys", headers=owner)).json() == []
    assert (await client.delete(f"/account/api-keys/{key['id']}", headers=owner)).status_code == 404
