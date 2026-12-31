import asyncio
import io
import os
import uuid
from collections.abc import AsyncIterator, Callable, Collection, Coroutine, Iterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import quote

import jwt
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from PIL import Image
from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app import background
from app.api import image_uploads, rate_limits
from app.auth import tokens
from app.config import settings
from app.db import session as session_module
from app.db import storage, storage_cleanup
from app.db.models import AuditLogRow, RoomRow, StorageCleanupRow, UserRow
from app.db.session import discard_after_commit, engine, get_session, run_after_commit
from app.main import app

TEST_TOKEN_SECRET = "test-secret-" + "x" * 40


@pytest.fixture(autouse=True)
def _auth_token_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "auth_token_secret", TEST_TOKEN_SECRET)


@pytest.fixture
def make_token() -> Callable[..., str]:
    """An access token as `/auth/refresh` issues it (app/auth/tokens.py),
    with any claim overridden."""

    def _make_token(user_id: str, email: str | None = None, **overrides: object) -> str:
        payload = {
            "sub": user_id,
            "email": email,
            "provider": "google",
            "aud": tokens.ACCESS_AUDIENCE,
            "iss": tokens.ISSUER,
            "exp": datetime.now(UTC) + timedelta(hours=1),
            **overrides,
        }
        return jwt.encode(payload, TEST_TOKEN_SECRET, algorithm="HS256")

    return _make_token


@pytest_asyncio.fixture
async def db_session() -> AsyncIterator[AsyncSession]:
    """A session bound to a savepoint that's rolled back after the test,
    so integration tests leave no residue in whichever database
    `DATABASE_URL` points at (the Supabase project locally, a throwaway
    Postgres in CI) - even though route handlers call `session.commit()`,
    that only commits the savepoint, not the outer transaction."""
    async with engine.connect() as conn:
        outer_transaction = await conn.begin()
        session_factory = async_sessionmaker(
            bind=conn, expire_on_commit=False, join_transaction_mode="create_savepoint"
        )
        async with session_factory() as session:

            async def override_get_session() -> AsyncIterator[AsyncSession]:
                # Mirrors get_session's after-commit handling (minus the
                # real commit), so post-commit Storage cleanup runs here too.
                # Each real request has a fresh session; here they share one,
                # so rows an earlier request loaded are expired first, or a
                # Core upsert since then could be read back stale from the
                # identity map (whether it is depends on garbage collection).
                session.expire_all()
                try:
                    yield session
                    # Stands in for get_session's commit: without it, the
                    # next request's expire_all would drop changes this one
                    # left unflushed.
                    await session.flush()
                except Exception:
                    discard_after_commit(session)
                    raise
                await run_after_commit(session)

            @asynccontextmanager
            async def same_session() -> AsyncIterator[AsyncSession]:
                # Writes meant to escape the request's transaction stay in
                # the test's savepoint too, so they're rolled back as well.
                yield session

            original_independent_session = session_module.independent_session
            original_bookkeeping_session = session_module.bookkeeping_session
            session_module.independent_session = same_session
            session_module.bookkeeping_session = same_session
            app.dependency_overrides[get_session] = override_get_session
            try:
                yield session
            finally:
                app.dependency_overrides.pop(get_session, None)
                session_module.independent_session = original_independent_session
                session_module.bookkeeping_session = original_bookkeeping_session
        await outer_transaction.rollback()


@pytest.fixture
def fake_storage(monkeypatch: pytest.MonkeyPatch) -> dict[str, bytes]:
    """In-memory stand-in for the images bucket: DB changes in these tests
    are rolled back (conftest.db_session), but real bucket uploads would
    not be, so Storage is faked here and verified live separately."""
    objects: dict[str, bytes] = {}

    async def fake_upload(path: str, data: bytes, content_type: str) -> None:
        objects[path] = data

    async def fake_remove(path: str) -> None:
        objects.pop(path, None)

    async def fake_create_signed_urls(paths: Collection[str], expires_in: int) -> dict[str, str]:
        # Like Storage: only objects that exist get a link.
        return {path: f"https://signed.test/{path}?token=t" for path in paths if path in objects}

    async def fake_download_signed(url: str, max_bytes: int) -> bytes:
        # The inverse of the signed links above, for the Room PDF job.
        path = url.removeprefix("https://signed.test/").split("?")[0]
        if path not in objects:
            raise storage.StorageError("Storage answered 404")
        return objects[path]

    monkeypatch.setattr(storage, "upload", fake_upload)
    monkeypatch.setattr(storage, "remove", fake_remove)
    monkeypatch.setattr(storage, "create_signed_urls", fake_create_signed_urls)

    async def fake_download(path: str, max_bytes: int) -> bytes:
        # An object read with the backend's key, for the Document import.
        if path not in objects:
            raise storage.StorageError("Storage answered 404")
        return objects[path]

    def fake_as_download(path: str, file_name: str) -> str:
        # Like the signed links above, with the attachment name visible.
        return f"https://signed.test/{path}?token=t&download={quote(file_name, safe='')}"

    monkeypatch.setattr(storage, "as_download", fake_as_download)
    monkeypatch.setattr(storage, "download_signed", fake_download_signed)
    monkeypatch.setattr(storage, "download", fake_download)
    return objects


@dataclass
class RunningApp:
    """The app on real connections, as one user (`running_app`)."""

    client: AsyncClient
    engine: AsyncEngine
    user_id: uuid.UUID
    headers: dict[str, str]
    rooms: list[str] = field(default_factory=list)

    async def call(self, method: str, url: str, **kwargs: Any) -> Any:
        response = await self.client.request(method, url, headers=self.headers, **kwargs)
        assert response.is_success, response.text
        return response.json() if response.content else None

    async def room(self) -> str:
        room = await self.call("POST", "/rooms", json={"name": "Barovia"})
        self.rooms.append(room["id"])
        return str(room["id"])

    async def duplicate(self, room_id: str) -> str:
        copy = await self.call("POST", f"/rooms/{room_id}/duplicate")
        self.rooms.append(copy["room"]["id"])
        return str(copy["room"]["id"])

    async def document(self, room_id: str) -> str:
        """A Document with one image; its URL."""
        url = f"/rooms/{room_id}/documents"
        document = await self.call("POST", url, json={"name": "Strahd"})
        await self.call("POST", f"{url}/{document['id']}/images", files=image_file())
        return f"{url}/{document['id']}"

    async def geo_map(self, room_id: str) -> str:
        """A geographic map with a background; its URL."""
        url = f"/rooms/{room_id}/maps"
        created = await self.call("POST", url, json={"name": "Vallaki", "kind": "geographic"})
        await self.call("POST", f"{url}/{created['id']}/background", files=image_file())
        return f"{url}/{created['id']}"

    async def paths_in(self, room_id: str) -> set[str]:
        """Every object the Room's images and maps point at."""
        async with self.engine.connect() as connection:
            rows = await connection.execute(
                text(
                    "select unnest(array[i.storage_path, i.small_path]) from document_images i"
                    " join documents d on d.id = i.document_id where d.room_id = :room"
                    " union select background_path from relationship_maps where room_id = :room"
                ),
                {"room": uuid.UUID(room_id)},
            )
            return {path for path in rows.scalars() if path is not None}

    async def cleanup_rows(self, paths: set[str]) -> set[str]:
        async with self.engine.connect() as connection:
            rows = await connection.execute(
                select(StorageCleanupRow.storage_path).where(
                    StorageCleanupRow.storage_path.in_(paths)
                )
            )
            return set(rows.scalars())


def image_file() -> dict[str, Any]:
    """The `files` of an image upload."""
    buffer = io.BytesIO()
    # Large enough to get a small copy.
    Image.new("RGB", (1600, 1200), color=(120, 40, 200)).save(buffer, format="PNG")
    return {"file": ("a.png", buffer.getvalue(), "image/png")}


@pytest_asyncio.fixture
async def running_app(
    monkeypatch: pytest.MonkeyPatch,
    make_token: Callable[..., str],
    fake_storage: dict[str, bytes],
) -> AsyncIterator[RunningApp]:
    """The app as in production, for tests that need several transactions at
    once: its own on a pool of the production size, and removals left to run in
    the background. What it writes is committed, and deleted afterwards."""
    engine = create_async_engine(settings.database_url, pool_size=5, max_overflow=2, pool_timeout=5)
    monkeypatch.setattr(
        session_module, "async_session_factory", async_sessionmaker(engine, expire_on_commit=False)
    )
    bookkeeping = create_async_engine(settings.database_url, pool_size=1, max_overflow=0)
    monkeypatch.setattr(
        session_module,
        "bookkeeping_session_factory",
        async_sessionmaker(bookkeeping, expire_on_commit=False),
    )
    monkeypatch.delitem(app.dependency_overrides, get_session, raising=False)
    monkeypatch.setattr(storage_cleanup, "spawn", background.spawn)
    monkeypatch.setattr(storage_cleanup, "_removals", asyncio.Semaphore(2))
    monkeypatch.setattr(image_uploads, "_fetches", asyncio.Semaphore(6))
    user_id = uuid.uuid4()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        running = RunningApp(
            client, engine, user_id, {"Authorization": f"Bearer {make_token(str(user_id))}"}
        )
        try:
            yield running
        finally:
            for task in list(background._tasks):
                task.cancel()
            await asyncio.gather(*background._tasks, return_exceptions=True)
            rooms = [uuid.UUID(room) for room in running.rooms]
            async with engine.begin() as connection:
                await connection.execute(delete(RoomRow).where(RoomRow.id.in_(rooms)))
                await connection.execute(delete(AuditLogRow).where(AuditLogRow.room_id.in_(rooms)))
                await connection.execute(delete(UserRow).where(UserRow.id == user_id))
                # Object names start with the Room's or the user's id, some after a folder.
                for owner in [*running.rooms, str(user_id)]:
                    await connection.execute(
                        delete(StorageCleanupRow).where(
                            StorageCleanupRow.storage_path.contains(owner)
                        )
                    )
            await engine.dispose()
            await bookkeeping.dispose()


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    """Marks every test that needs a database as `integration`, so a
    developer without one can run the rest with `-m "not integration"`.
    CI runs everything, against a throwaway Postgres
    (`.github/workflows/ci.yml`).

    Keyed on the `db_session` fixture rather than a list of files, so a new
    test that touches the database is classified correctly on its own.

    With `PYTEST_SHARD=i/n` (CI's parallel jobs), keeps only every n-th test,
    starting at the i-th: dealt out test by test rather than file by file, so
    a file of a few very slow tests (the Room PDF's golden test) is spread
    over every shard instead of making one shard take minutes longer.
    """
    for item in items:
        if "db_session" in getattr(item, "fixturenames", ()):
            item.add_marker(pytest.mark.integration)

    shard = os.environ.get("PYTEST_SHARD")
    if not shard:
        return
    kept, deselected = split_shard(items, shard)
    if deselected:
        config.hook.pytest_deselected(items=deselected)
    items[:] = kept


def split_shard[T](items: list[T], shard: str) -> tuple[list[T], list[T]]:
    """The tests shard `i/n` keeps (every n-th, from the i-th) and the rest."""
    try:
        index, count = (int(part) for part in shard.split("/"))
    except ValueError:
        index, count = 0, 0
    if not 1 <= index <= count:
        raise pytest.UsageError(f"PYTEST_SHARD={shard}: expected i/n with 1 <= i <= n")
    kept = [item for n, item in enumerate(items) if n % count == index - 1]
    deselected = [item for n, item in enumerate(items) if n % count != index - 1]
    return kept, deselected


@pytest.fixture(autouse=True)
def _remove_objects_inline(monkeypatch: pytest.MonkeyPatch) -> None:
    """Storage removals run in the background in production; tests await them,
    so a request leaves nothing running and its effect can be checked."""

    async def inline(coroutine: Coroutine[Any, Any, None]) -> None:
        await coroutine

    monkeypatch.setattr(storage_cleanup, "spawn", inline)


@pytest.fixture(autouse=True)
def _render_in_process(monkeypatch: pytest.MonkeyPatch) -> None:
    """The Room PDF job typesets in a child process in production; tests replace
    the renderer with fakes, which a child could not see."""
    from app.api import export_pdf_job

    monkeypatch.setattr(export_pdf_job, "_ISOLATE_RENDER", False)


@pytest.fixture(autouse=True)
def _fresh_rate_limits() -> Iterator[None]:
    """Spec 72: the per-user limits count in process memory, and tests reuse
    the app, so every test starts with empty windows."""
    rate_limits.reset_all()
    yield
    rate_limits.reset_all()
