import uuid
from collections.abc import AsyncIterator, Callable, Iterator

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api import name_generator
from app.main import app


@pytest_asyncio.fixture
async def client() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


@pytest.fixture(autouse=True)
def _fresh_throttle() -> Iterator[None]:
    name_generator.throttle.reset()
    yield
    name_generator.throttle.reset()


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def _room(client: AsyncClient, make_token: Callable[..., str]) -> tuple[str, str, str]:
    """Returns (room_id, master_token, player_token)."""
    master = make_token(str(uuid.uuid4()))
    room = (await client.post("/rooms", json={"name": "Barovia"}, headers=_auth(master))).json()
    invite = (
        await client.post(
            f"/rooms/{room['id']}/invitations", json={"role": "player"}, headers=_auth(master)
        )
    ).json()
    player = make_token(str(uuid.uuid4()))
    await client.post(f"/invitations/{invite['code']}/accept", headers=_auth(player))
    return room["id"], master, player


def _path(room_id: str) -> str:
    return f"/rooms/{room_id}/name-generator"


async def test_a_player_gets_six_distinct_names(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room_id, _, player = await _room(client, make_token)

    response = await client.get(
        _path(room_id),
        params={"culture": "italian", "gender": "female", "full": "true"},
        headers=_auth(player),
    )

    assert response.status_code == 200
    names = response.json()["names"]
    assert len(names) == 6
    assert len(set(names)) == 6
    assert all(len(name.split(" ")) == 2 for name in names)


async def test_first_names_only_and_original_script(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room_id, master, _ = await _room(client, make_token)

    first = await client.get(
        _path(room_id), params={"culture": "italian", "full": "false"}, headers=_auth(master)
    )
    original = await client.get(
        _path(room_id), params={"culture": "russian", "latin": "false"}, headers=_auth(master)
    )
    latin = await client.get(_path(room_id), params={"culture": "russian"}, headers=_auth(master))

    assert all(" " not in name for name in first.json()["names"])
    assert not any(name.isascii() for name in original.json()["names"])
    # Latin letters by default.
    assert all(name.isascii() for name in latin.json()["names"])


async def test_a_non_member_is_refused(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room_id, _, _ = await _room(client, make_token)
    stranger = make_token(str(uuid.uuid4()))

    response = await client.get(
        _path(room_id), params={"culture": "italian"}, headers=_auth(stranger)
    )

    assert response.status_code == 403
    assert "names" not in response.json()


async def test_a_member_of_another_room_is_refused(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room_id, _, _ = await _room(client, make_token)
    _, other_master, _ = await _room(client, make_token)

    response = await client.get(
        _path(room_id), params={"culture": "italian"}, headers=_auth(other_master)
    )

    assert response.status_code == 403


async def test_without_a_token_is_refused(client: AsyncClient) -> None:
    response = await client.get(_path(str(uuid.uuid4())), params={"culture": "italian"})

    assert response.status_code == 401


@pytest.mark.parametrize(
    "params",
    [
        {"culture": "klingon"},
        # Ticket #496: left out of the list.
        {"culture": "pakistani"},
        {"culture": "Italian"},
        {"culture": ""},
        {"culture": "x" * 41},
        {},
        {"culture": "italian", "gender": "other"},
        {"culture": "italian", "full": "maybe"},
        {"culture": "italian", "latin": "2"},
    ],
)
async def test_values_outside_the_closed_lists_are_422(
    db_session: AsyncSession,
    make_token: Callable[..., str],
    client: AsyncClient,
    params: dict[str, str],
) -> None:
    room_id, master, _ = await _room(client, make_token)

    response = await client.get(_path(room_id), params=params, headers=_auth(master))

    assert response.status_code == 422


async def test_unknown_culture_message_is_translated(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room_id, master, _ = await _room(client, make_token)

    response = await client.get(
        _path(room_id),
        params={"culture": "klingon"},
        headers={**_auth(master), "Accept-Language": "it"},
    )

    assert response.status_code == 422
    assert response.json()["detail"] == "Nazionalità sconosciuta per il generatore di nomi"


async def test_the_61st_request_in_a_minute_is_429(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room_id, master, player = await _room(client, make_token)
    for _ in range(60):
        ok = await client.get(_path(room_id), params={"culture": "irish"}, headers=_auth(master))
        assert ok.status_code == 200

    refused = await client.get(
        _path(room_id),
        params={"culture": "irish"},
        headers={**_auth(master), "Accept-Language": "en"},
    )
    # The throttle is per user: someone else in the Room is not affected.
    other = await client.get(_path(room_id), params={"culture": "irish"}, headers=_auth(player))

    assert refused.status_code == 429
    assert refused.json()["detail"] == (
        "You asked for a lot of names in a short time. Try again in a few seconds."
    )
    assert other.status_code == 200


async def test_view_as_spends_the_masters_throttle_not_the_members(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    master = make_token(str(uuid.uuid4()))
    room_id = (await client.post("/rooms", json={"name": "Barovia"}, headers=_auth(master))).json()[
        "id"
    ]
    invite = (
        await client.post(
            f"/rooms/{room_id}/invitations", json={"role": "player"}, headers=_auth(master)
        )
    ).json()
    player_id = str(uuid.uuid4())
    player = make_token(player_id)
    await client.post(f"/invitations/{invite['code']}/accept", headers=_auth(player))
    viewing_as = {**_auth(master), "X-View-As": player_id}
    for _ in range(60):
        ok = await client.get(_path(room_id), params={"culture": "irish"}, headers=viewing_as)
        assert ok.status_code == 200

    master_again = await client.get(
        _path(room_id), params={"culture": "irish"}, headers=_auth(master)
    )
    player_own = await client.get(
        _path(room_id), params={"culture": "irish"}, headers=_auth(player)
    )

    assert master_again.status_code == 429
    assert player_own.status_code == 200


async def test_each_request_gives_a_new_batch(
    db_session: AsyncSession, make_token: Callable[..., str], client: AsyncClient
) -> None:
    room_id, master, _ = await _room(client, make_token)

    first = await client.get(_path(room_id), params={"culture": "greek"}, headers=_auth(master))
    second = await client.get(_path(room_id), params={"culture": "greek"}, headers=_auth(master))

    assert first.json()["names"] != second.json()["names"]
