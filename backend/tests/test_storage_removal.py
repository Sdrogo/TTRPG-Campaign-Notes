"""Removing Storage objects without holding the database, and without breaking
a Room being copied (ticket #536). Unlike the other tests, these need several
transactions at once, so they run on real connections and commit: `running_app`
deletes what they wrote."""

import asyncio
import contextlib
import io
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable, Coroutine
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient, ReadTimeout
from PIL import Image
from sqlalchemy import delete, select, text, update
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app import background
from app.config import settings
from app.db import (
    documents_repo,
    relationship_maps_repo,
    room_copy_repo,
    rooms_repo,
    storage,
    storage_cleanup,
)
from app.db import session as session_module
from app.db.models import (
    AuditLogRow,
    DocumentImageRow,
    MembershipRow,
    RoomRow,
    StorageCleanupRow,
    UserRow,
)
from app.db.session import get_session
from app.domain.models import RoomRole
from app.main import app

Hook = Callable[..., Awaitable[Any]]


@dataclass
class _App:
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
        await self.call("POST", f"{url}/{document['id']}/images", files=_file())
        return f"{url}/{document['id']}"

    async def geo_map(self, room_id: str) -> str:
        """A geographic map with a background; its URL."""
        url = f"/rooms/{room_id}/maps"
        created = await self.call("POST", url, json={"name": "Vallaki", "kind": "geographic"})
        await self.call("POST", f"{url}/{created['id']}/background", files=_file())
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


def _file() -> dict[str, Any]:
    buffer = io.BytesIO()
    # Large enough to get a small copy.
    Image.new("RGB", (1600, 1200), color=(120, 40, 200)).save(buffer, format="PNG")
    return {"file": ("a.png", buffer.getvalue(), "image/png")}


@pytest_asyncio.fixture
async def running_app(
    monkeypatch: pytest.MonkeyPatch,
    make_token: Callable[..., str],
    fake_storage: dict[str, bytes],
) -> AsyncIterator[_App]:
    """The app as in production: its own transactions on a pool of the
    production size, and removals left to run in the background."""
    engine = create_async_engine(settings.database_url, pool_size=5, max_overflow=2, pool_timeout=5)
    monkeypatch.setattr(
        session_module, "async_session_factory", async_sessionmaker(engine, expire_on_commit=False)
    )
    monkeypatch.delitem(app.dependency_overrides, get_session, raising=False)
    monkeypatch.setattr(storage_cleanup, "spawn", background.spawn)
    monkeypatch.setattr(storage_cleanup, "_removals", asyncio.Semaphore(2))
    user_id = uuid.uuid4()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        running = _App(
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
                # Object names start with the Room's id, some after a folder.
                for room in running.rooms:
                    await connection.execute(
                        delete(StorageCleanupRow).where(
                            StorageCleanupRow.storage_path.contains(room)
                        )
                    )
            await engine.dispose()


async def _settled() -> None:
    """Waits for the removals running in the background."""
    await asyncio.wait_for(asyncio.gather(*background._tasks), 5)


class _HangingStorage:
    """`storage.remove` that answers only once `open` is set, as when Storage
    is stuck; counts the removals waiting on it."""

    def __init__(self, objects: dict[str, bytes]) -> None:
        self.objects = objects
        self.open = asyncio.Event()
        self.waiting = 0
        self.most_waiting = 0

    async def remove(self, path: str) -> None:
        self.waiting += 1
        self.most_waiting = max(self.most_waiting, self.waiting)
        try:
            await self.open.wait()
        finally:
            self.waiting -= 1
        self.objects.pop(path, None)


async def test_a_stuck_storage_holds_no_connection(
    running_app: _App, fake_storage: dict[str, bytes], monkeypatch: pytest.MonkeyPatch
) -> None:
    """AC1, AC2, AC6: ten Documents deleted while Storage hangs answer at once,
    leave every connection free, and their files go once it answers again."""
    room = await running_app.room()
    documents = [await running_app.document(room) for _ in range(10)]
    assert len(fake_storage) == 20  # an image and its small copy each
    stuck = _HangingStorage(fake_storage)
    monkeypatch.setattr(storage, "remove", stuck.remove)

    async with asyncio.timeout(5):
        for url in documents:
            await running_app.call("DELETE", url)
    # Once every removal has read its references, all are at or behind Storage.
    async with asyncio.timeout(5):
        while stuck.waiting < 2 or running_app.engine.pool.checkedout():  # type: ignore[attr-defined]
            await asyncio.sleep(0.01)
    await asyncio.sleep(0.2)

    assert stuck.most_waiting == 2
    assert running_app.engine.pool.checkedout() == 0  # type: ignore[attr-defined]
    async with asyncio.timeout(1):
        await running_app.call("GET", f"/rooms/{room}")

    stuck.open.set()
    await _settled()
    assert stuck.most_waiting == 2
    assert fake_storage == {}


async def test_a_sweep_holds_no_connection_either(
    running_app: _App, fake_storage: dict[str, bytes], monkeypatch: pytest.MonkeyPatch
) -> None:
    """AC2 for the sweep and for the pictures staged for an import."""
    room = await running_app.room()
    job = uuid.uuid4()
    paths = {f"{room}/orphan.webp", f"imports/{room}/{job}/picture"}
    await storage_cleanup.record_pending_uploads(paths)
    stuck = _HangingStorage(fake_storage)
    monkeypatch.setattr(storage, "remove", stuck.remove)

    later = datetime.now(UTC) + storage_cleanup.SWEEP_GRACE + timedelta(minutes=1)
    work: list[asyncio.Task[None]] = []
    # One after the other: a row the sweep has locked is left to it.
    for number, removal in enumerate(
        [storage_cleanup.sweep(now=later), storage_cleanup.remove_staged(job)], start=1
    ):
        work.append(asyncio.create_task(removal))
        async with asyncio.timeout(5):
            while stuck.waiting < number:
                await asyncio.sleep(0.01)
    assert running_app.engine.pool.checkedout() == 0  # type: ignore[attr-defined]

    stuck.open.set()
    await asyncio.gather(*work)
    assert await running_app.cleanup_rows(paths) == set()


@pytest.mark.parametrize("cut_off", [False, True], ids=["fails", "cut off"])
async def test_a_removal_that_did_not_finish_is_retried_by_the_sweep(
    running_app: _App,
    fake_storage: dict[str, bytes],
    monkeypatch: pytest.MonkeyPatch,
    cut_off: bool,
) -> None:
    """AC5: a failure of one object (a timeout here) doesn't stop the others,
    and what is left goes with the sweep, also after a restart."""
    room = await running_app.room()
    url = await running_app.document(room)
    paths = await running_app.paths_in(room)
    remove = storage.remove
    asked: list[str] = []

    async def broken(path: str) -> None:
        asked.append(path)
        if cut_off:
            await asyncio.Event().wait()
        if len(asked) == 1:
            raise ReadTimeout("Storage did not answer")
        await remove(path)

    monkeypatch.setattr(storage, "remove", broken)
    await running_app.call("DELETE", url)
    if cut_off:
        async with asyncio.timeout(5):
            while not asked:
                await asyncio.sleep(0.01)
        for task in list(background._tasks):
            task.cancel()
        await asyncio.gather(*background._tasks, return_exceptions=True)
        assert await running_app.cleanup_rows(paths) == paths
    else:
        await _settled()
        assert set(asked) == paths
        assert set(fake_storage) == await running_app.cleanup_rows(paths) == {asked[0]}

    monkeypatch.setattr(storage, "remove", remove)
    await storage_cleanup.sweep(now=datetime.now(UTC) + timedelta(hours=1))
    assert fake_storage == {}
    assert await running_app.cleanup_rows(paths) == set()


@pytest.mark.parametrize("deleted", ["before", "during"])
async def test_a_removal_leaves_the_row_to_a_deletion_going_on(
    running_app: _App,
    fake_storage: dict[str, bytes],
    monkeypatch: pytest.MonkeyPatch,
    deleted: str,
) -> None:
    """AC5 on a shared object: the original's removal finds the copy still
    using it, while the copy is being deleted too. The row must stay for that
    one, whose removal may fail; and neither may wait for the other."""
    room = await running_app.room()
    await running_app.document(room)
    paths = await running_app.paths_in(room)
    await storage_cleanup.record_pending_uploads(paths)
    async with session_module.async_session_factory() as other:
        if deleted == "before":
            await storage_cleanup._insert(other, paths)
            await asyncio.wait_for(storage_cleanup._remove(paths), 5)
        else:
            referenced = storage_cleanup._referenced
            inserting: list[asyncio.Task[None]] = []

            async def deleted_just_after(session: Any, asked: Any) -> set[str]:
                found = await referenced(session, asked)
                inserting.append(asyncio.create_task(storage_cleanup._insert(other, paths)))
                await asyncio.wait(inserting, timeout=0.3)
                return found

            monkeypatch.setattr(storage_cleanup, "_referenced", deleted_just_after)
            await asyncio.wait_for(storage_cleanup._remove(paths), 5)
            await asyncio.wait_for(inserting[0], 5)
        await other.commit()

    assert await running_app.cleanup_rows(paths) == paths
    assert set(fake_storage) == paths


class _Pause:
    """Stops a repository function once it has done its work, before its
    transaction goes on to commit."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch, module: Any, name: str) -> None:
        self.reached = asyncio.Event()
        self.go_on = asyncio.Event()
        original: Hook = getattr(module, name)

        async def paused(*args: Any, **kwargs: Any) -> Any:
            result = await original(*args, **kwargs)
            self.reached.set()
            await self.go_on.wait()
            return result

        monkeypatch.setattr(module, name, paused)


@pytest.mark.parametrize("shared", ["image", "document", "background", "new background"])
@pytest.mark.parametrize("first", ["copy", "deletion"])
async def test_a_room_copied_while_a_file_is_deleted_keeps_no_broken_image(
    running_app: _App,
    fake_storage: dict[str, bytes],
    monkeypatch: pytest.MonkeyPatch,
    shared: str,
    first: str,
) -> None:
    """AC3 and AC4: whichever starts first, the copy ends with the image and its
    file, or without the image."""
    room = await running_app.room()
    if shared in ("image", "document"):
        url = await running_app.document(room)
        if shared == "image":
            image = (await running_app.call("GET", url))["images"][0]["id"]
            url = f"{url}/images/{image}"
        hook = (documents_repo, "delete_images")
    else:
        url = await running_app.geo_map(room)
        hook = (relationship_maps_repo, "delete_map")
        if shared == "new background":
            url = f"{url}/background"
            hook = (relationship_maps_repo, "set_background")
    old = await running_app.paths_in(room)

    copying = _Pause(monkeypatch, room_copy_repo, "insert_copy")
    deleting = _Pause(monkeypatch, *hook)

    async def drop() -> None:
        if shared == "new background":
            await running_app.call("POST", url, files=_file())
        else:
            await running_app.call("DELETE", url)
        await _settled()

    tasks: list[asyncio.Task[Any]] = []

    async def start(work: Coroutine[Any, Any, Any], until: asyncio.Event) -> asyncio.Task[Any]:
        """Runs `work` as far as it gets before `until`, or while the other
        transaction is open."""
        tasks.append(asyncio.create_task(work))
        with contextlib.suppress(TimeoutError):
            await asyncio.wait_for(until.wait(), 0.5)
        return tasks[-1]

    try:
        if first == "copy":
            copy = await start(running_app.duplicate(room), copying.reached)
            assert copying.reached.is_set()
            deletion = await start(drop(), deleting.reached)
            deleting.go_on.set()
            await asyncio.wait([deletion], timeout=0.5)
            copying.go_on.set()
        else:
            deletion = await start(drop(), deleting.reached)
            assert deleting.reached.is_set()
            copy = await start(running_app.duplicate(room), copying.reached)
            deleting.go_on.set()
            await asyncio.wait_for(deletion, 5)
            copying.go_on.set()
        copy_id = await asyncio.wait_for(copy, 5)
        await asyncio.wait_for(deletion, 5)
    finally:
        # Nothing may stay open, or the fixture's own deletes would wait for it.
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
    await _settled()

    copied = await running_app.paths_in(copy_id)
    assert copied <= set(fake_storage)
    assert (copied == old) if first == "copy" else not (copied & old)
    # What nobody uses any more is gone.
    assert set(fake_storage) == copied | await running_app.paths_in(room)

    # The copy was the last to use its objects: they go with it.
    await running_app.call("DELETE", f"/rooms/{copy_id}")
    await _settled()
    assert set(fake_storage) == await running_app.paths_in(room)


@pytest.mark.parametrize("takes_first", ["the map", "the Room"])
async def test_a_copy_and_a_change_never_wait_for_each_other(
    running_app: _App, takes_first: str
) -> None:
    """A map edit that ends by writing an audit row needs the Room last; the
    Room's deletion takes it first. Neither may deadlock with the copy."""
    room = await running_app.room()
    map_id = uuid.UUID((await running_app.geo_map(room)).split("/")[-1])
    room_id = uuid.UUID(room)
    async with session_module.async_session_factory() as session:
        steps: list[Callable[[], Awaitable[Any]]] = [
            lambda: relationship_maps_repo.lock_map(session, map_id),
            lambda: rooms_repo.lock_room(session, room_id),
        ]
        if takes_first == "the Room":
            steps.reverse()
        await steps[0]()
        copy = asyncio.create_task(running_app.duplicate(room))
        await asyncio.wait([copy], timeout=0.3)
        assert not copy.done()
        await asyncio.wait_for(steps[1](), 5)
        await session.commit()
    copy_id = await asyncio.wait_for(copy, 5)
    assert await running_app.paths_in(copy_id) == await running_app.paths_in(room)


async def test_a_waiting_copy_locks_nothing_meanwhile(running_app: _App) -> None:
    """A slow upload to a Document holds up the copy, not the Room's maps, and
    the waiting copy keeps no connection."""
    room = await running_app.room()
    document = uuid.UUID((await running_app.document(room)).split("/")[-1])
    geo_map = await running_app.geo_map(room)
    async with session_module.async_session_factory() as uploading:
        await documents_repo.lock_document(uploading, document)
        copy = asyncio.create_task(running_app.duplicate(room))
        await asyncio.wait([copy], timeout=0.3)
        assert not copy.done()
        async with asyncio.timeout(1):
            await running_app.call("PATCH", geo_map, json={"name": "Krezk"})
            # Only the upload's, between two tries of the copy.
            while running_app.engine.pool.checkedout() > 1:  # type: ignore[attr-defined]
                await asyncio.sleep(0.005)
    await asyncio.wait_for(copy, 5)


async def test_a_room_deleted_while_its_copy_starts_is_not_found(
    running_app: _App, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The deletion has the Room and its Documents, and still needs its maps."""
    room = await running_app.room()
    await running_app.document(room)
    await running_app.geo_map(room)
    deleting = _Pause(monkeypatch, relationship_maps_repo, "list_background_paths_in_room")
    deletion = asyncio.create_task(running_app.call("DELETE", f"/rooms/{room}"))
    await asyncio.wait_for(deleting.reached.wait(), 5)
    copy = asyncio.create_task(
        running_app.client.post(f"/rooms/{room}/duplicate", headers=running_app.headers)
    )
    await asyncio.wait([copy], timeout=0.3)
    deleting.go_on.set()
    await asyncio.wait_for(deletion, 5)
    assert (await asyncio.wait_for(copy, 5)).status_code == 404


async def test_a_copy_gives_up_on_a_room_that_stays_locked(
    running_app: _App, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(room_copy_repo, "_LOCK_WAIT_SECONDS", 0.2)
    room = await running_app.room()
    async with session_module.async_session_factory() as session:
        await rooms_repo.lock_room(session, uuid.UUID(room))
        refused = await running_app.client.post(
            f"/rooms/{room}/duplicate", headers=running_app.headers
        )
    assert refused.status_code == 409
    assert "try again" in refused.json()["detail"]


async def test_only_a_taken_lock_makes_the_copy_try_again(
    running_app: _App, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Any other database error is not hidden by the retries."""

    async def broken(session: AsyncSession, room_id: uuid.UUID, *, nowait: bool = False) -> None:
        await session.execute(text("select 1 / 0"))

    room = await running_app.room()
    monkeypatch.setattr(room_copy_repo, "lock_room", broken)
    with pytest.raises(DBAPIError, match="division by zero"):
        await running_app.duplicate(room)


async def test_a_master_demoted_while_the_copy_waits_gets_no_copy(running_app: _App) -> None:
    room = await running_app.room()
    async with session_module.async_session_factory() as session:
        await rooms_repo.lock_room(session, uuid.UUID(room))
        copy = asyncio.create_task(
            running_app.client.post(f"/rooms/{room}/duplicate", headers=running_app.headers)
        )
        await asyncio.wait([copy], timeout=0.3)
        assert not copy.done()
        await session.execute(
            update(MembershipRow)
            .where(MembershipRow.room_id == uuid.UUID(room))
            .values(role=RoomRole.PLAYER.value)
        )
        await session.commit()
    assert (await asyncio.wait_for(copy, 5)).status_code == 403


async def test_a_sweep_of_many_rows_works_in_batches(
    running_app: _App, fake_storage: dict[str, bytes], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Thousands of objects still in use once made one statement too long for
    Postgres; and a batch that fails must not stop the others."""
    room = await running_app.room()
    url = await running_app.document(room)
    async with session_module.async_session_factory() as session:
        used = [f"{room}/used-{number}.webp" for number in range(8000)]
        session.add_all(
            DocumentImageRow(
                id=uuid.uuid4(),
                document_id=uuid.UUID(url.split("/")[-1]),
                storage_path=path,
                created_by=running_app.user_id,
            )
            for path in used
        )
        await session.commit()
    orphans = {f"{room}/orphan-1.webp", f"{room}/orphan-2.webp"}
    fake_storage.update(dict.fromkeys(orphans, b""))
    await storage_cleanup.record_pending_uploads([*used, *orphans])

    later = datetime.now(UTC) + timedelta(hours=1)
    await storage_cleanup.sweep(now=later)
    assert await running_app.cleanup_rows({*used, *orphans}) == set()
    assert not orphans & set(fake_storage)

    referenced = storage_cleanup._referenced

    async def refuses_one(session: Any, paths: Any) -> set[str]:
        if f"{room}/orphan-1.webp" in paths:
            raise RuntimeError("statement refused")
        return await referenced(session, paths)

    monkeypatch.setattr(storage_cleanup, "_referenced", refuses_one)
    monkeypatch.setattr(storage_cleanup, "_BATCH", 1)
    await storage_cleanup.record_pending_uploads(orphans)
    await storage_cleanup.sweep(now=later)
    assert await running_app.cleanup_rows(orphans) == {f"{room}/orphan-1.webp"}
