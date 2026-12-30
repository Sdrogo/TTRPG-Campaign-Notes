"""The small copy of a Document image (ticket #534): made, sent, shared with a
duplicated Room, hidden and removed with the full file; and the job that makes
it for the images stored before (app/db/small_images.py)."""

import asyncio
import io
import uuid
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from PIL import Image
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.image_uploads import remove_images
from app.db import documents_repo, remote_images, small_images, storage, storage_cleanup
from app.db.models import DocumentImageRow, StorageCleanupRow
from app.main import app

Headers = dict[str, str]


@pytest_asyncio.fixture
async def client() -> AsyncIterator[AsyncClient]:
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac


@pytest.fixture(autouse=True)
def _no_pause(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(small_images, "PAUSE_SECONDS", 0)


def _png(size: tuple[int, int] = (1200, 900)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size).save(buffer, format="PNG")
    return buffer.getvalue()


def _longest_side(data: bytes) -> int:
    with Image.open(io.BytesIO(data)) as image:
        return max(image.size)


def _path(url: str) -> str:
    return url.removeprefix("https://signed.test/").split("?")[0]


@dataclass
class _Room:
    id: str
    document_id: str
    master: Headers
    player: Headers
    player_id: str = ""

    @property
    def url(self) -> str:
        return f"/rooms/{self.id}"

    @property
    def document_url(self) -> str:
        return f"{self.url}/documents/{self.document_id}"


@pytest_asyncio.fixture
async def room(
    db_session: AsyncSession,
    client: AsyncClient,
    make_token: Callable[..., str],
    fake_storage: dict[str, bytes],
) -> _Room:
    """A Room with a Master, a Player and one Document everyone sees."""
    master = {"Authorization": f"Bearer {make_token(str(uuid.uuid4()))}"}
    player_id = str(uuid.uuid4())
    player = {"Authorization": f"Bearer {make_token(player_id)}"}
    room_id = (await client.post("/rooms", json={"name": "Barovia"}, headers=master)).json()["id"]
    code = (
        await client.post(f"/rooms/{room_id}/invitations", json={"role": "player"}, headers=master)
    ).json()["code"]
    await client.post(f"/invitations/{code}/accept", headers=player)
    document = await client.post(
        f"/rooms/{room_id}/documents",
        json={"name": "Strahd", "visibility": "room"},
        headers=master,
    )
    return _Room(room_id, document.json()["id"], master, player, player_id)


async def _upload(client: AsyncClient, room: _Room, data: bytes | None = None) -> Any:
    """Uploads an image; returns it as the response shows it."""
    response = await client.post(
        f"{room.document_url}/images",
        files={"file": ("a.png", data or _png(), "image/png")},
        headers=room.master,
    )
    assert response.status_code == 201, response.text
    return response.json()["images"][-1]


async def _listed(client: AsyncClient, room: _Room, headers: Headers | None = None) -> list[Any]:
    """The Documents list, as the Master unless told otherwise."""
    response = await client.get(f"{room.url}/documents", headers=headers or room.master)
    assert response.status_code == 200, response.text
    return list(response.json())


async def _forget_copies(session: AsyncSession, objects: dict[str, bytes]) -> None:
    """Puts the images back as they were stored before the small copies."""
    for path in await session.scalars(select(DocumentImageRow.small_path)):
        if path is not None and path.endswith("-small.webp"):
            objects.pop(path, None)
    await session.execute(update(DocumentImageRow).values(small_path=None))


async def _marked(session: AsyncSession) -> set[str]:
    return set(await session.scalars(select(StorageCleanupRow.storage_path)))


# --- made with the image ------------------------------------------------------------


async def test_an_upload_stores_a_small_copy_that_the_lists_receive(
    db_session: AsyncSession, client: AsyncClient, room: _Room, fake_storage: dict[str, bytes]
) -> None:
    image = await _upload(client, room)

    (listed,) = (await _listed(client, room, room.player))[0]["images"]
    assert listed == image
    assert _longest_side(fake_storage[_path(image["url"])]) == 1200
    assert _longest_side(fake_storage[_path(image["small_url"])]) == 640
    assert len(fake_storage) == 2
    assert await _marked(db_session) == set()


async def test_an_image_already_small_is_its_own_copy(
    client: AsyncClient, room: _Room, fake_storage: dict[str, bytes]
) -> None:
    image = await _upload(client, room, _png((640, 480)))

    assert image["small_url"] == image["url"]
    assert len(fake_storage) == 1


async def test_an_image_from_a_link_gets_a_small_copy(
    client: AsyncClient,
    room: _Room,
    fake_storage: dict[str, bytes],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def fetch(url: str) -> bytes:
        return _png()

    monkeypatch.setattr(remote_images, "fetch_image_bytes", fetch)
    response = await client.post(
        f"{room.document_url}/images/from-url",
        json={"url": "https://img.test/a.png"},
        headers=room.master,
    )

    (image,) = response.json()["images"]
    assert _longest_side(fake_storage[_path(image["small_url"])]) == 640


async def test_a_duplicated_room_shares_the_copy_until_both_are_gone(
    db_session: AsyncSession, client: AsyncClient, room: _Room, fake_storage: dict[str, bytes]
) -> None:
    image = await _upload(client, room)
    copy = await client.post(f"{room.url}/duplicate", json={"name": "Copy"}, headers=room.master)
    assert copy.status_code == 201, copy.text
    copied = _Room(copy.json()["room"]["id"], "", room.master, room.player)

    ((copied_image,),) = [d["images"] for d in await _listed(client, copied)]
    assert copied_image["small_url"] == image["small_url"]

    assert (await client.delete(room.url, headers=room.master)).status_code == 204
    assert len(fake_storage) == 2
    assert (await client.delete(copied.url, headers=room.master)).status_code == 204
    assert fake_storage == {}


@pytest.mark.parametrize("what", ["image", "document", "room"])
async def test_deleting_removes_both_files(
    db_session: AsyncSession,
    client: AsyncClient,
    room: _Room,
    fake_storage: dict[str, bytes],
    what: str,
) -> None:
    image = await _upload(client, room)
    url = {
        "image": f"{room.document_url}/images/{image['id']}",
        "document": room.document_url,
        "room": room.url,
    }[what]

    assert (await client.delete(url, headers=room.master)).status_code in (200, 204)

    assert fake_storage == {}
    assert await _marked(db_session) == set()


async def test_a_failed_upload_of_the_copy_leaves_neither_file(
    db_session: AsyncSession,
    client: AsyncClient,
    room: _Room,
    fake_storage: dict[str, bytes],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    upload = storage.upload

    async def no_small_ones(path: str, data: bytes, content_type: str) -> None:
        if "-small" in path:
            raise storage.StorageError("Storage unavailable")
        await upload(path, data, content_type)

    monkeypatch.setattr(storage, "upload", no_small_ones)
    response = await client.post(
        f"{room.document_url}/images",
        files={"file": ("a.png", _png(), "image/png")},
        headers=room.master,
    )

    assert response.status_code == 502
    assert (await _listed(client, room))[0]["images"] == []
    assert len(await _marked(db_session)) == 2
    later = datetime.now(UTC) + 2 * storage_cleanup.SWEEP_GRACE
    await storage_cleanup.sweep(db_session, now=later)
    assert fake_storage == {}


# --- who receives it ------------------------------------------------------------------


async def test_a_player_never_receives_the_copy_of_a_hidden_image(
    client: AsyncClient, room: _Room, fake_storage: dict[str, bytes]
) -> None:
    hidden = (
        await client.post(
            f"{room.url}/documents",
            json={"name": "Secret", "visibility": "master"},
            headers=room.master,
        )
    ).json()["id"]
    comment = (
        await client.post(
            f"{room.document_url}/comments",
            json={"body": "Mine", "visibility": "private"},
            headers=room.master,
        )
    ).json()["id"]
    for url in (
        f"{room.url}/documents/{hidden}/images",
        f"{room.document_url}/comments/{comment}/images",
    ):
        added = await client.post(
            url, files={"file": ("a.png", _png(), "image/png")}, headers=room.master
        )
        assert added.status_code == 201, added.text
    relationship_map = (
        await client.post(
            f"{room.url}/maps", json={"name": "Web", "visibility": "room"}, headers=room.master
        )
    ).json()["id"]
    cards = [
        {"id": str(uuid.uuid4()), "document_id": document, "x": 0, "y": 0}
        for document in (hidden, room.document_id)
    ]
    placed = await client.patch(
        f"{room.url}/maps/{relationship_map}/board",
        json={"cards": cards, "created_ids": [card["id"] for card in cards]},
        headers=room.master,
    )
    assert placed.status_code == 200, placed.text
    bookmarked = await client.post(
        f"{room.url}/bookmarks", json={"document_id": room.document_id}, headers=room.player
    )
    assert bookmarked.status_code == 201, bookmarked.text

    pages = (
        "documents",
        f"documents/{room.document_id}",
        f"documents/{room.document_id}/comments",
        "bookmarks",
        f"maps/{relationship_map}",
        "search?q=Str",
    )
    seen = {"master": "", "player": ""}
    for who, headers in (("master", room.master), ("player", room.player)):
        for page in pages:
            response = await client.get(f"{room.url}/{page}", headers=headers)
            assert response.status_code == 200, (page, response.text)
            seen[who] += response.text

    assert len(fake_storage) == 4
    for path in fake_storage:
        assert path in seen["master"]
        assert path not in seen["player"]


async def test_bookmarks_and_characters_send_the_small_copy_or_the_full_file(
    db_session: AsyncSession, client: AsyncClient, room: _Room, fake_storage: dict[str, bytes]
) -> None:
    image = await _upload(client, room)
    await client.post(
        f"{room.url}/bookmarks", json={"document_id": room.document_id}, headers=room.master
    )
    linked = await client.put(
        f"{room.document_url}/player",
        json={"user_id": room.player_id, "add_as_owner": False},
        headers=room.master,
    )
    assert linked.status_code == 200, linked.text

    async def shown() -> set[str]:
        bookmarks = (await client.get(f"{room.url}/bookmarks", headers=room.master)).json()
        characters = (await client.get(f"{room.url}/characters/mine", headers=room.player)).json()
        (bookmark,), (character,) = bookmarks["bookmarks"], characters
        return {bookmark["image_url"], character["image_url"]}

    assert await shown() == {image["small_url"]}

    await _forget_copies(db_session, fake_storage)
    assert await shown() == {image["url"]}
    assert (await _listed(client, room))[0]["images"][0]["small_url"] is None


# --- the images stored before -------------------------------------------------------------


async def test_the_job_makes_each_missing_copy_once(
    db_session: AsyncSession, client: AsyncClient, room: _Room, fake_storage: dict[str, bytes]
) -> None:
    await _upload(client, room)
    await _upload(client, room, _png((100, 100)))
    await client.post(f"{room.url}/duplicate", json={"name": "Copy"}, headers=room.master)
    await _forget_copies(db_session, fake_storage)
    assert len(fake_storage) == 2

    assert await small_images.make_missing_copies() == 2

    big, tiny = (await _listed(client, room))[0]["images"]
    assert _longest_side(fake_storage[_path(big["small_url"])]) == 640
    assert tiny["small_url"] == tiny["url"]
    rows = await db_session.scalars(select(DocumentImageRow.small_path))
    assert None not in rows.all()
    assert await _marked(db_session) == set()
    stored = dict(fake_storage)
    assert len(stored) == 3

    assert await small_images.make_missing_copies() == 0
    assert fake_storage == stored


async def test_the_job_skips_a_file_it_cannot_read_and_retries_it(
    db_session: AsyncSession,
    client: AsyncClient,
    room: _Room,
    fake_storage: dict[str, bytes],
    caplog: pytest.LogCaptureFixture,
) -> None:
    paths = [_path((await _upload(client, room))["url"]) for _ in range(3)]
    await _forget_copies(db_session, fake_storage)
    missing = fake_storage.pop(paths[0])
    good, fake_storage[paths[1]] = fake_storage[paths[1]], b"not an image"

    assert await small_images.make_missing_copies() == 1
    assert paths[0] in caplog.text and paths[1] in caplog.text

    fake_storage[paths[0]], fake_storage[paths[1]] = missing, good
    assert await small_images.make_missing_copies() == 2


async def test_an_unexpected_error_on_one_image_does_not_stop_the_others(
    db_session: AsyncSession,
    client: AsyncClient,
    room: _Room,
    fake_storage: dict[str, bytes],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for _ in range(3):
        await _upload(client, room)
    await _forget_copies(db_session, fake_storage)
    upload = storage.upload
    failures = [httpx.ConnectError("connection refused")]

    async def fails_once(path: str, data: bytes, content_type: str) -> None:
        if failures:
            raise failures.pop()
        await upload(path, data, content_type)

    monkeypatch.setattr(storage, "upload", fails_once)

    assert await small_images.make_missing_copies() == 2
    assert await small_images.make_missing_copies() == 1


async def test_a_copy_made_while_its_image_is_deleted_is_swept(
    db_session: AsyncSession,
    client: AsyncClient,
    room: _Room,
    fake_storage: dict[str, bytes],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await _upload(client, room)
    await _forget_copies(db_session, fake_storage)
    upload = storage.upload

    async def deleted_meanwhile(path: str, data: bytes, content_type: str) -> None:
        await upload(path, data, content_type)
        assert (await client.delete(room.document_url, headers=room.master)).status_code == 204

    monkeypatch.setattr(storage, "upload", deleted_meanwhile)
    await small_images.make_missing_copies()

    assert set(fake_storage) == await _marked(db_session)
    later = datetime.now(UTC) + 2 * storage_cleanup.SWEEP_GRACE
    await storage_cleanup.sweep(db_session, now=later)
    assert fake_storage == {}


async def test_a_copy_recorded_after_the_images_were_read_is_removed_too(
    db_session: AsyncSession, client: AsyncClient, room: _Room, fake_storage: dict[str, bytes]
) -> None:
    await _upload(client, room)
    await _forget_copies(db_session, fake_storage)
    before = await documents_repo.list_images(db_session, uuid.UUID(room.document_id))
    await small_images.make_missing_copies()

    await remove_images(db_session, before)

    assert await _marked(db_session) == set(fake_storage)
    assert len(fake_storage) == 2


async def test_the_job_runs_again_after_a_failure(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    class Stop(Exception):
        """Ends the otherwise endless loop."""

    calls = 0

    async def failing() -> int:
        nonlocal calls
        calls += 1
        raise RuntimeError("db hiccup")

    async def second_sleep_stops(seconds: float) -> None:
        assert seconds == small_images.INTERVAL_SECONDS
        if calls == 2:
            raise Stop

    monkeypatch.setattr(small_images, "make_missing_copies", failing)
    monkeypatch.setattr(asyncio, "sleep", second_sleep_stops)

    with pytest.raises(Stop):
        await small_images.run_small_images()
    assert "Making the small image copies failed" in caplog.text
