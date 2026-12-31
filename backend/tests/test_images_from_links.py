"""Downloading an image from a link holds nothing the others need: the other
server decides how long it takes. On real connections (`running_app`)."""

import asyncio
import threading
import uuid
from collections.abc import Callable, Iterator
from typing import Any

import pytest
import pytest_asyncio
from conftest import RunningApp, image_file
from sqlalchemy import delete, update

from app import image_work
from app.api import account, image_uploads
from app.db import remote_images
from app.db import session as session_module
from app.db.models import MembershipRow
from app.domain.models import RoomRole


class _SlowServer:
    """`fetch_image_bytes` that answers only once `open` is set."""

    def __init__(self) -> None:
        self.open = asyncio.Event()
        self.started = asyncio.Event()
        self.at_once = 0
        self.most_at_once = 0

    async def fetch(self, url: str) -> bytes:
        self.at_once += 1
        self.most_at_once = max(self.most_at_once, self.at_once)
        self.started.set()
        try:
            await self.open.wait()
        finally:
            self.at_once -= 1
        data: bytes = image_file()["file"][1]
        return data


@pytest.fixture
def server(monkeypatch: pytest.MonkeyPatch) -> _SlowServer:
    slow = _SlowServer()
    monkeypatch.setattr(remote_images, "fetch_image_bytes", slow.fetch)
    return slow


@pytest_asyncio.fixture
async def targets(running_app: RunningApp) -> dict[str, str]:
    """Every route that takes a link, by what the image is for."""
    room = await running_app.room()
    url = f"/rooms/{room}"
    document = await running_app.document(room)
    comment = await running_app.call("POST", f"{document}/comments", json={"body": "Look"})
    section = await running_app.call("POST", f"{url}/sections", json={"title": "News"})
    return {
        "document": f"{document}/images/from-url",
        "comment": f"{document}/comments/{comment['id']}/images/from-url",
        "background": f"{await running_app.geo_map(room)}/background/from-url",
        "room": f"{url}/image/from-url",
        "section": f"{url}/sections/{section['id']}/image/from-url",
        "avatar": "/account/avatar/from-url",
    }


TARGETS = ["document", "comment", "background", "room", "section", "avatar"]
LINK = {"url": "https://example.com/a.png"}


@pytest.mark.parametrize("target", TARGETS)
async def test_a_slow_download_holds_no_connection_or_lock(
    running_app: RunningApp, targets: dict[str, str], server: _SlowServer, target: str
) -> None:
    importing = asyncio.create_task(running_app.call("POST", targets[target], json=LINK))
    await asyncio.wait_for(server.started.wait(), 5)

    assert running_app.engine.pool.checkedout() == 0  # type: ignore[attr-defined]
    # The Document, the Comment and the map can still be changed.
    async with asyncio.timeout(2):
        document = targets["document"].removesuffix("/images/from-url")
        await running_app.call("PATCH", document, json={"name": "Rahadin"})
        geo_map = targets["background"].removesuffix("/background/from-url")
        await running_app.call("PATCH", geo_map, json={"name": "Krezk"})

    server.open.set()
    await asyncio.wait_for(importing, 5)
    if target == "document":
        assert len((await running_app.call("GET", document))["images"]) == 2


@pytest.mark.parametrize("target", TARGETS[:-1])
@pytest.mark.parametrize("change", ["left", "demoted"])
async def test_rights_lost_during_the_download_count(
    running_app: RunningApp,
    targets: dict[str, str],
    server: _SlowServer,
    fake_storage: dict[str, bytes],
    target: str,
    change: str,
) -> None:
    """The caller is checked again before anything is stored."""
    stored = set(fake_storage)
    importing = asyncio.create_task(
        running_app.client.post(targets[target], json=LINK, headers=running_app.headers)
    )
    await asyncio.wait_for(server.started.wait(), 5)
    mine = MembershipRow.user_id == running_app.user_id
    async with session_module.async_session_factory() as session:
        if change == "left":
            await session.execute(delete(MembershipRow).where(mine))
        else:
            await session.execute(
                update(MembershipRow).where(mine).values(role=RoomRole.PLAYER.value, is_admin=False)
            )
        await session.commit()
    server.open.set()
    status = (await asyncio.wait_for(importing, 5)).status_code

    if change == "demoted" and target in ("document", "comment", "background"):
        # Theirs all the same, as the creator.
        assert status in (200, 201)
    else:
        assert status == 403
        assert set(fake_storage) == stored


async def test_downloads_at_once_are_limited(
    running_app: RunningApp,
    targets: dict[str, str],
    server: _SlowServer,
    make_token: Callable[..., str],
) -> None:
    """Three at a time each, six in all; whoever is over the first gets 429, over
    the second waits, holding no connection."""

    def start(headers: dict[str, str]) -> asyncio.Task[Any]:
        return asyncio.create_task(
            running_app.client.post(targets["avatar"], json=LINK, headers=headers)
        )

    # Their own row is only written once the download is over: refused before.
    others = [{"Authorization": f"Bearer {make_token(str(uuid.uuid4()))}"} for _ in range(2)]
    everyone = [running_app.headers, *others]
    waiting = [start(headers) for headers in everyone for _ in range(3)]
    async with asyncio.timeout(5):
        while server.at_once < 6 or sum(image_uploads._preparing.values()) < 9:
            await asyncio.sleep(0.01)

    refused = await asyncio.wait_for(start(running_app.headers), 5)
    assert refused.status_code == 429
    assert refused.headers["Retry-After"]
    assert running_app.engine.pool.checkedout() == 0  # type: ignore[attr-defined]
    assert server.most_at_once == 6

    for task in waiting:
        task.cancel()
    await asyncio.gather(*waiting, return_exceptions=True)
    assert not image_uploads._preparing
    # The slots are free again.
    server.open.set()
    assert (await asyncio.wait_for(start(running_app.headers), 5)).status_code == 200


async def test_the_picture_of_a_new_user_is_downloaded_before_their_row_is_locked(
    running_app: RunningApp, server: _SlowServer, make_token: Callable[..., str]
) -> None:
    token = make_token(
        str(running_app.user_id), name="Ireena", picture="https://lh3.googleusercontent.com/a/x"
    )
    running_app.headers = {"Authorization": f"Bearer {token}"}
    first = asyncio.create_task(running_app.call("GET", "/account"))
    await asyncio.wait_for(server.started.wait(), 5)
    assert running_app.engine.pool.checkedout() == 0  # type: ignore[attr-defined]
    async with asyncio.timeout(2):
        await running_app.call("PATCH", "/account", json={"bio": "Of Barovia"})

    server.open.set()
    account = await asyncio.wait_for(first, 5)
    assert account["display_name"] == "Ireena"
    assert account["bio"] == "Of Barovia"
    assert account["avatar_url"]


async def test_many_first_visits_at_once_keep_the_picture(
    running_app: RunningApp, server: _SlowServer, make_token: Callable[..., str]
) -> None:
    """However many, and behind however many imported links."""
    token = make_token(
        str(running_app.user_id), name="Ireena", picture="https://lh3.googleusercontent.com/a/x"
    )
    running_app.headers = {"Authorization": f"Bearer {token}"}
    visits = [asyncio.create_task(running_app.call("GET", "/account")) for _ in range(10)]
    async with asyncio.timeout(5):
        while server.at_once < 10:
            await asyncio.sleep(0.01)

    server.open.set()
    for visit in await asyncio.wait_for(asyncio.gather(*visits), 10):
        assert visit["display_name"] == "Ireena"
        assert visit["avatar_url"]


async def test_a_slow_picture_of_a_new_user_is_given_up(
    running_app: RunningApp,
    server: _SlowServer,
    make_token: Callable[..., str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(account, "_PICTURE_SECONDS", 0.05)
    token = make_token(
        str(running_app.user_id), name="Ireena", picture="https://lh3.googleusercontent.com/a/x"
    )
    running_app.headers = {"Authorization": f"Bearer {token}"}
    visit = await asyncio.wait_for(running_app.call("GET", "/account"), 5)
    assert visit["display_name"] == "Ireena"
    assert visit["avatar_url"] is None


async def test_many_images_stored_at_once_leave_the_others_alone(
    running_app: RunningApp,
    targets: dict[str, str],
    make_token: Callable[..., str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """More than the pool has connections, each also noting its upload."""
    # As if they were several users', and ready together.
    monkeypatch.setattr(image_uploads, "_IMAGES_PER_USER", 12)
    monkeypatch.setattr(image_work, "run", asyncio.to_thread)
    uploads = [
        asyncio.create_task(
            running_app.call("POST", targets[target].removesuffix("/from-url"), files=image_file())
        )
        for target in ("document", "room")
        for _ in range(6)
    ]
    other = {"Authorization": f"Bearer {make_token(str(uuid.uuid4()))}"}
    # Under the pool's 5 s, after which a stuck request gives up.
    async with asyncio.timeout(4.5):
        while not all(upload.done() for upload in uploads):
            response = await running_app.client.get("/rooms", headers=other)
            assert response.status_code == 200
            await asyncio.sleep(0.01)
    await asyncio.gather(*uploads)


class _SlowDecoder:
    """Both decoding functions, which end only once `may_end` is set."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch) -> None:
        self.may_end = threading.Event()
        self.running = 0
        self.most = 0
        for name in ("normalize_document_image", "normalize_image"):
            monkeypatch.setattr(image_uploads, name, self._slow(getattr(image_uploads, name)))

    def _slow(self, original: Callable[..., Any]) -> Callable[..., Any]:
        def slow(data: bytes, *args: Any) -> Any:
            self.running += 1
            self.most = max(self.most, self.running)
            self.may_end.wait(5)
            self.running -= 1
            return original(data, *args)

        return slow

    async def started(self) -> None:
        async with asyncio.timeout(4):
            while not self.running:
                await asyncio.sleep(0.01)


@pytest.fixture
def decoder(monkeypatch: pytest.MonkeyPatch) -> Iterator[_SlowDecoder]:
    slow = _SlowDecoder(monkeypatch)
    yield slow
    slow.may_end.set()


@pytest.mark.parametrize("target", TARGETS)
async def test_files_are_prepared_one_at_a_time_holding_nothing(
    running_app: RunningApp, targets: dict[str, str], decoder: _SlowDecoder, target: str
) -> None:
    url = targets[target].removesuffix("/from-url")
    uploads = [
        asyncio.create_task(running_app.call("POST", url, files=image_file())) for _ in range(3)
    ]
    await decoder.started()
    async with asyncio.timeout(4):
        while image_uploads._preparing[str(running_app.user_id)] < 3:
            await asyncio.sleep(0.01)
        while running_app.engine.pool.checkedout():  # type: ignore[attr-defined]
            await asyncio.sleep(0.01)
        document = targets["document"].removesuffix("/images/from-url")
        await running_app.call("PATCH", document, json={"name": "Rahadin"})
        # One more of the same user is refused, a link too.
        for path, sent in ((url, {"files": image_file()}), (targets[target], {"json": LINK})):
            refused = await running_app.client.post(path, headers=running_app.headers, **sent)
            assert refused.status_code == 429

    decoder.may_end.set()
    await asyncio.wait_for(asyncio.gather(*uploads), 20)
    assert decoder.most == 1
    assert not image_uploads._preparing


@pytest.mark.parametrize("target", TARGETS[:-1])
async def test_a_file_is_refused_to_who_left_while_it_was_prepared(
    running_app: RunningApp,
    targets: dict[str, str],
    decoder: _SlowDecoder,
    fake_storage: dict[str, bytes],
    target: str,
) -> None:
    stored = set(fake_storage)
    url = targets[target].removesuffix("/from-url")
    upload = asyncio.create_task(
        running_app.client.post(url, files=image_file(), headers=running_app.headers)
    )
    await decoder.started()
    async with session_module.async_session_factory() as session:
        await session.execute(
            delete(MembershipRow).where(MembershipRow.user_id == running_app.user_id)
        )
        await session.commit()
    decoder.may_end.set()
    assert (await asyncio.wait_for(upload, 5)).status_code == 403
    assert set(fake_storage) == stored
