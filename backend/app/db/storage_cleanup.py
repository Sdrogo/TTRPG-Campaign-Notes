"""Keeps the images bucket in step with the rows that reference its objects
(`document_images.storage_path` and `small_path`, `document_files.storage_path`,
`users.avatar_path`, `rooms.image_path`) when a transaction
fails. Storage isn't part of the Postgres transaction, so every object that
might end up unreferenced gets a `storage_cleanup` row first:

- Upload: the row is committed in its own transaction *before* the object is
  uploaded, then deleted in the request's transaction together with the
  row that references it. If that transaction never commits, the row stays and the
  sweep removes the orphaned object.
- Delete/replace: the references are dropped and cleanup rows inserted in
  the same transaction; the objects are removed only after it commits, in
  the background, so the response doesn't wait for Storage. A rollback
  restores the rows with their objects untouched; a failed removal keeps its
  cleanup row for the sweep to retry.

Removal is idempotent (`storage.remove` treats 404 as done), and an object
is never removed while any row still references its path."""

import asyncio
import logging
import uuid
from collections.abc import Collection
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.background import spawn
from app.db import session as session_module
from app.db import storage
from app.db.models import (
    DocumentFileRow,
    DocumentImageRow,
    ImportJobRow,
    RelationshipMapRow,
    RoomRow,
    RoomSectionRow,
    StorageCleanupRow,
    UserRow,
)
from app.domain.imports import ACTIVE_IMPORT_STATUSES

logger = logging.getLogger(__name__)

# Longer than any request can take (URL fetch + Storage upload time out well
# before this), so the sweep never races an upload still in flight.
SWEEP_GRACE = timedelta(minutes=15)
SWEEP_INTERVAL_SECONDS = 600

_SCHEDULED_KEY = "storage_paths_to_remove"


async def _insert(session: AsyncSession, paths: Collection[str]) -> None:
    """Adds cleanup rows for `paths`, ignoring any that already have one."""
    if paths:
        await session.execute(
            pg_insert(StorageCleanupRow)
            .values([{"storage_path": path} for path in paths])
            .on_conflict_do_nothing()
        )


async def record_pending_upload(path: str) -> None:
    """Committed on its own, before the upload: it must outlive a rollback
    of the request that's about to upload the object."""
    async with session_module.independent_session() as session:
        await _insert(session, [path])
        await session.commit()


async def record_pending_uploads(paths: Collection[str]) -> None:
    """`record_pending_upload` for several objects, in one transaction."""
    async with session_module.independent_session() as session:
        await _insert(session, paths)
        await session.commit()


async def confirm_uploads(session: AsyncSession, paths: Collection[str]) -> None:
    """`confirm_upload` for several objects of one row."""
    await session.execute(
        delete(StorageCleanupRow).where(StorageCleanupRow.storage_path.in_(paths))
    )


async def confirm_upload(session: AsyncSession, path: str) -> None:
    """In the request's transaction, next to the insert of the row that
    references the object."""
    await session.execute(delete(StorageCleanupRow).where(StorageCleanupRow.storage_path == path))


async def schedule_removal(session: AsyncSession, paths: Collection[str]) -> None:
    """In the request's transaction, next to the deletion of the rows that
    referenced them; the objects themselves are removed after commit."""
    await _insert(session, paths)
    session.info.setdefault(_SCHEDULED_KEY, []).extend(paths)
    session_module.on_commit(session, _remove_scheduled)


async def _remove_scheduled(session: AsyncSession) -> None:
    """The after-commit callback of `schedule_removal`: has the objects it
    queued on this session removed in the background."""
    await spawn(_remove_in_background(session.info.pop(_SCHEDULED_KEY, [])))


async def _remove_in_background(paths: Collection[str]) -> None:
    """Removes the objects at `paths` on a session of its own. Never raises
    (nobody would see it): the sweep retries what is left, also after a
    restart that cuts this off."""
    try:
        async with session_module.independent_session() as session:
            await _remove(session, paths)
    except Exception:
        logger.exception("Could not remove objects from Storage; the sweep will retry")


async def _referenced(session: AsyncSession, paths: Collection[str]) -> set[str]:
    """Which of `paths` a row still points at, as a Document image, a PDF
    Attachment, an avatar, a Room image, a map's background or a landing Section's
    image (spec 55). Those objects
    must stay."""
    images = await session.execute(
        select(DocumentImageRow.storage_path).where(DocumentImageRow.storage_path.in_(paths))
    )
    small_images = await session.execute(
        select(DocumentImageRow.small_path).where(DocumentImageRow.small_path.in_(paths))
    )
    files = await session.execute(
        select(DocumentFileRow.storage_path).where(DocumentFileRow.storage_path.in_(paths))
    )
    avatars = await session.execute(
        select(UserRow.avatar_path).where(UserRow.avatar_path.in_(paths))
    )
    room_images = await session.execute(
        select(RoomRow.image_path).where(RoomRow.image_path.in_(paths))
    )
    section_images = await session.execute(
        select(RoomSectionRow.image_path).where(RoomSectionRow.image_path.in_(paths))
    )
    map_backgrounds = await session.execute(
        select(RelationshipMapRow.background_path).where(
            RelationshipMapRow.background_path.in_(paths)
        )
    )
    return {
        path
        for path in [
            *images.scalars(),
            *small_images.scalars(),
            *files.scalars(),
            *avatars.scalars(),
            *room_images.scalars(),
            *map_backgrounds.scalars(),
            *section_images.scalars(),
        ]
        if path is not None
    }


async def _remove(session: AsyncSession, paths: Collection[str]) -> None:
    """Removes the unreferenced objects among `paths`, then drops the cleanup
    rows of everything settled. A failed removal keeps its row for the next
    sweep. Commits on its own."""
    if not paths:
        return
    referenced = await _referenced(session, paths)
    done: list[str] = []
    for path in paths:
        if path not in referenced:
            try:
                await storage.remove(path)
            except storage.StorageError:
                logger.warning("Could not remove %s from Storage; will retry", path)
                continue
        done.append(path)
    if done:
        await session.execute(
            delete(StorageCleanupRow).where(StorageCleanupRow.storage_path.in_(done))
        )
    await session.commit()


STAGING_PREFIX = "imports/"


def _staged_job(path: str) -> str | None:
    """The job id in a staged picture's path (`imports/<room>/<job>/<name>`,
    spec 65), None for any other object."""
    parts = path.split("/")
    return parts[2] if path.startswith(STAGING_PREFIX) and len(parts) == 4 else None


async def remove_staged(job_id: uuid.UUID) -> None:
    """Removes every picture staged for an import job (spec 65 Decision 5),
    whatever the job's outcome. A removal that fails keeps its cleanup row, so
    the sweep retries it once the job is no longer active."""
    pattern = f"{STAGING_PREFIX}%/{job_id}/%"
    async with session_module.independent_session() as session:
        result = await session.execute(
            select(StorageCleanupRow.storage_path).where(
                StorageCleanupRow.storage_path.like(pattern)
            )
        )
        await _remove(session, list(result.scalars()))


async def sweep(session: AsyncSession, now: datetime | None = None) -> None:
    """Retries every cleanup row older than SWEEP_GRACE: objects left by a
    failed upload transaction, and removals that failed after commit. The
    pictures staged for an import that is still queued or running stay: the
    job is reading them (spec 65)."""
    cutoff = (now or datetime.now(UTC)) - SWEEP_GRACE
    result = await session.execute(
        select(StorageCleanupRow.storage_path).where(StorageCleanupRow.created_at < cutoff)
    )
    paths = list(result.scalars())
    staged = {job for path in paths if (job := _staged_job(path)) is not None}
    if staged:
        active = await session.execute(
            select(ImportJobRow.id).where(
                ImportJobRow.id.in_([uuid.UUID(job) for job in staged]),
                ImportJobRow.status.in_([s.value for s in ACTIVE_IMPORT_STATUSES]),
            )
        )
        running = {str(job) for job in active.scalars()}
        paths = [path for path in paths if _staged_job(path) not in running]
    await _remove(session, paths)


async def run_sweeper() -> None:
    """Runs for the app's lifetime (started from app/main.py's lifespan)."""
    while True:
        try:
            async with session_module.async_session_factory() as session:
                await sweep(session)
        except Exception:
            logger.exception("Storage cleanup sweep failed")
        await asyncio.sleep(SWEEP_INTERVAL_SECONDS)
