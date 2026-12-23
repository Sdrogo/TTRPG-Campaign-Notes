"""The request's transaction with the real `get_session`, which every other
test replaces (ticket #512): the commit comes before the response, and a
request that fails stores nothing."""

import uuid
from collections.abc import AsyncIterator, Callable, MutableMapping
from typing import Any

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db import session as session_module
from app.db import storage_cleanup
from app.db.models import RoomRow
from app.db.session import get_session
from app.main import app
from app.realtime.broker import broker

Message = MutableMapping[str, Any]


class _Watched(AsyncSession):
    """Notes its commits, or fails them."""

    log: list[str] = []
    fails = False

    async def commit(self) -> None:
        if _Watched.fails:
            raise RuntimeError("the database went away")
        await super().commit()
        _Watched.log.append("commit")


@pytest_asyncio.fixture
async def log(
    db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[list[str]]:
    """The app with its own `get_session`, on the test's connection: its
    commits end a savepoint and are undone with the test. Yields what
    happened, in order."""
    monkeypatch.setattr(_Watched, "log", [])
    monkeypatch.setattr(_Watched, "fails", False)
    monkeypatch.setattr(
        session_module,
        "async_session_factory",
        async_sessionmaker(
            bind=await db_session.connection(),
            class_=_Watched,
            expire_on_commit=False,
            join_transaction_mode="create_savepoint",
        ),
    )
    monkeypatch.delitem(app.dependency_overrides, get_session)
    yield _Watched.log


@pytest_asyncio.fixture
async def client(log: list[str]) -> AsyncIterator[AsyncClient]:
    """Calls the app, noting when each response starts. A server error is
    answered, as in production, rather than raised in the test."""

    async def watched(scope: Any, receive: Any, send: Any) -> None:
        async def noted(message: Message) -> None:
            if message["type"] == "http.response.start":
                log.append(f"response {message['status']}")
            await send(message)

        await app(scope, receive, noted)

    transport = ASGITransport(app=watched, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac


async def _room_names(session: AsyncSession) -> list[str]:
    return list(await session.scalars(select(RoomRow.name)))


@pytest.fixture
def headers(make_token: Callable[..., str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(str(uuid.uuid4()))}"}


async def test_the_commit_and_what_waits_for_it_come_before_the_response(
    db_session: AsyncSession,
    client: AsyncClient,
    headers: dict[str, str],
    log: list[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    created = await client.post("/rooms", json={"name": "Barovia"}, headers=headers)
    assert created.status_code == 201, created.text
    assert log == ["commit", "response 201"]
    assert "Barovia" in await _room_names(db_session)

    log.clear()
    monkeypatch.setattr(broker, "disconnect", lambda *_: log.append("after commit"))
    deleted = await client.delete(f"/rooms/{created.json()['id']}", headers=headers)
    assert deleted.status_code == 204, deleted.text
    assert log == ["commit", "after commit", "response 204"]


async def test_a_failed_commit_is_an_error_and_stores_nothing(
    db_session: AsyncSession,
    client: AsyncClient,
    headers: dict[str, str],
    log: list[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    room = (await client.post("/rooms", json={"name": "Barovia"}, headers=headers)).json()["id"]
    log.clear()
    monkeypatch.setattr(broker, "disconnect", lambda *_: log.append("after commit"))
    monkeypatch.setattr(_Watched, "fails", True)

    created = await client.post("/rooms", json={"name": "Vallaki"}, headers=headers)
    deleted = await client.delete(f"/rooms/{room}", headers=headers)

    assert (created.status_code, deleted.status_code) == (500, 500)
    assert log == ["response 500", "response 500"]
    names = await _room_names(db_session)
    assert "Barovia" in names and "Vallaki" not in names


async def test_a_refused_request_stores_nothing_and_answers_as_the_route_says(
    db_session: AsyncSession, client: AsyncClient, headers: dict[str, str], log: list[str]
) -> None:
    room = (await client.post("/rooms", json={"name": "Barovia"}, headers=headers)).json()["id"]
    log.clear()

    missing = await client.get(f"/rooms/{room}/documents/{uuid.uuid4()}", headers=headers)
    invalid = await client.post("/rooms", json={"name": "   "}, headers=headers)

    assert missing.status_code == 404 and missing.json()["detail"]
    assert invalid.status_code == 422 and invalid.json()["detail"]
    assert "commit" not in log


async def test_objects_are_removed_in_the_background_and_a_failure_is_only_logged(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    def broken() -> Any:
        raise RuntimeError("no database")

    monkeypatch.setattr(session_module, "independent_session", broken)

    await storage_cleanup._remove_in_background(["a.webp"])

    assert "the sweep will retry" in caplog.text
