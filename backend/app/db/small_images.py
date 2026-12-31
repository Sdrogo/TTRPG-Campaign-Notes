"""Makes the small copies (ticket #534) of the Document images that have none:
those stored before the copies existed, and any copied by a Room duplicated in
the meantime. Until an image's turn comes, lists show its full file."""

import asyncio
import logging
from functools import partial

from sqlalchemy import select, update

from app import image_work
from app.db import session as session_module
from app.db import storage, storage_cleanup
from app.db.models import DocumentImageRow
from app.domain.documents import plan_small_path
from app.domain.images import MAX_INPUT_BYTES, small_copy

logger = logging.getLogger(__name__)

INTERVAL_SECONDS = 3600
# Between two images, so the job never competes with the requests.
PAUSE_SECONDS = 0.2


async def _paths_without_copy() -> list[str]:
    """The files of the images with no small copy, once each: the images of a
    duplicated Room share theirs with the original."""
    async with session_module.independent_session() as session:
        result = await session.execute(
            select(DocumentImageRow.storage_path)
            .where(DocumentImageRow.small_path.is_(None))
            .distinct()
        )
        return list(result.scalars())


async def _make_copy(storage_path: str) -> None:
    """Makes and records the small copy of one file, with the usual upload order
    (`storage_cleanup`). No connection is held while Storage is at work. If the
    images were deleted meanwhile, the cleanup row stays and the sweep removes
    the copy."""
    data = await storage.download(storage_path, MAX_INPUT_BYTES)
    small = await image_work.run(partial(small_copy, data))
    small_path = storage_path
    if small is not None:
        # A new name each time, like every object: a copy being removed can
        # then never be the one just made.
        small_path = plan_small_path(storage_path, small.extension)
        await storage_cleanup.record_pending_upload(small_path)
        await storage.upload(small_path, small.data, small.content_type)
    async with session_module.independent_session() as session:
        recorded = await session.scalars(
            update(DocumentImageRow)
            .where(
                DocumentImageRow.storage_path == storage_path,
                DocumentImageRow.small_path.is_(None),
            )
            .values(small_path=small_path)
            .returning(DocumentImageRow.id)
        )
        if recorded.all():
            await storage_cleanup.confirm_upload(session, small_path)
        await session.commit()


async def make_missing_copies() -> int:
    """One pass over the images with no small copy, one at a time. An image that
    can't be read is logged and left for the next pass. Returns how many files
    were done."""
    done = 0
    for path in await _paths_without_copy():
        try:
            await _make_copy(path)
            done += 1
        except Exception as exc:
            # Whatever it is, it must not hold up the images after this one.
            logger.warning("Could not make the small copy of %s; will retry: %r", path, exc)
        await asyncio.sleep(PAUSE_SECONDS)
    if done:
        logger.info("Made the small copy of %d image(s)", done)
    return done


async def run_small_images() -> None:
    """Runs for the app's lifetime (started from app/main.py's lifespan)."""
    while True:
        try:
            await make_missing_copies()
        except Exception:
            logger.exception("Making the small image copies failed")
        await asyncio.sleep(INTERVAL_SECONDS)
