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
is never removed while any row still references its path. No database
connection is held while Storage is at work: it can take its whole timeout to
answer, and a few slow removals would use up the pool (ticket #536).

The references are read before the removal, so none may appear in between. A
path is new for every upload, and only the copy of a Room makes a second row
point at an existing object: it locks the rows it copies from until it commits
(`room_copy_repo.lock_source`), so whoever drops one of those references waits, and
then finds the copy's."""

import asyncio
import logging
import uuid
from collections.abc import Collection
from datetime import UTC, datetime, timedelta
from itertools import batched

from sqlalchemy import delete, func, select, tuple_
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

# Removals at once in this process, the sweep's included; the others wait.
_removals = asyncio.Semaphore(2)

# Paths checked in one go. A longer list makes statements that Postgres refuses
# (its stack depth), and the sweep is handed every row that is due.
_BATCH = 500

_SCHEDULED_KEY = "storage_paths_to_remove"


async def _insert(session: AsyncSession, paths: Collection[str]) -> None:
    """Adds cleanup rows for `paths`. One that already exists is dated now, so
    that a removal which found the object still in use, and is about to drop
    the row, leaves it to this transaction (`_settle_referenced`)."""
    if paths:
        # Sorted, so two transactions with the same paths can't deadlock.
        statement = pg_insert(StorageCleanupRow).values(
            [{"storage_path": path} for path in sorted(set(paths))]
        )
        await session.execute(
            statement.on_conflict_do_update(
                index_elements=[StorageCleanupRow.storage_path],
                set_={"created_at": func.clock_timestamp()},
            )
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
    await spawn(_remove(session.info.pop(_SCHEDULED_KEY, [])))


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


async def _settle_referenced(paths: Collection[str]) -> set[str]:
    """Which of `paths` are still in use; their cleanup rows are dropped. A row
    dated again meanwhile stays: another transaction has just dropped its own
    reference and needs it."""
    async with session_module.independent_session() as session:
        rows = await session.execute(
            select(StorageCleanupRow.storage_path, StorageCleanupRow.created_at).where(
                StorageCleanupRow.storage_path.in_(paths)
            )
        )
        dated = [(path, created_at) for path, created_at in rows]
        referenced = await _referenced(session, paths)
        settled = [row for row in dated if row[0] in referenced]
        if settled:
            await session.execute(
                delete(StorageCleanupRow).where(
                    tuple_(StorageCleanupRow.storage_path, StorageCleanupRow.created_at).in_(
                        settled
                    )
                )
            )
        await session.commit()
    return referenced


async def _remove(paths: Collection[str]) -> None:
    """Removes the unreferenced objects among `paths`, then drops the cleanup
    rows of everything settled. A failed removal keeps its row for the next
    sweep, and so does a batch the database refuses: the others go on.
    Never raises (in the background nobody would see it). Storage is called
    between two transactions, never inside one."""
    for batch in batched(dict.fromkeys(paths), _BATCH):
        try:
            await _remove_batch(batch)
        except Exception:
            logger.exception("Could not settle %d objects; the sweep will retry", len(batch))


async def _remove_batch(paths: Collection[str]) -> None:
    """`_remove` for up to `_BATCH` different paths."""
    referenced = await _settle_referenced(paths)
    removed: list[str] = []
    for path in paths:
        if path in referenced:
            continue
        try:
            async with _removals:
                await storage.remove(path)
        except Exception as exc:
            # A timeout included: one object must not hold up those after it.
            logger.warning("Could not remove %s from Storage; will retry: %r", path, exc)
            continue
        removed.append(path)
    if removed:
        async with session_module.independent_session() as session:
            await confirm_uploads(session, removed)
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
        paths = list(result.scalars())
    await _remove(paths)


async def _due(cutoff: datetime) -> list[str]:
    """The objects whose cleanup row is older than `cutoff`, without the
    pictures staged for an import that is still queued or running."""
    async with session_module.independent_session() as session:
        result = await session.execute(
            select(StorageCleanupRow.storage_path).where(StorageCleanupRow.created_at < cutoff)
        )
        paths = list(result.scalars())
        staged = {job for path in paths if (job := _staged_job(path)) is not None}
        if not staged:
            return paths
        active = await session.execute(
            select(ImportJobRow.id).where(
                ImportJobRow.id.in_([uuid.UUID(job) for job in staged]),
                ImportJobRow.status.in_([s.value for s in ACTIVE_IMPORT_STATUSES]),
            )
        )
        running = {str(job) for job in active.scalars()}
    return [path for path in paths if _staged_job(path) not in running]


async def sweep(now: datetime | None = None) -> None:
    """Retries every cleanup row older than SWEEP_GRACE: objects left by a
    failed upload transaction, and removals that failed after commit. The
    pictures staged for an import that is still queued or running stay: the
    job is reading them (spec 65)."""
    await _remove(await _due((now or datetime.now(UTC)) - SWEEP_GRACE))


async def run_sweeper() -> None:
    """Runs for the app's lifetime (started from app/main.py's lifespan)."""
    while True:
        try:
            await sweep()
        except Exception:
            logger.exception("Storage cleanup sweep failed")
        await asyncio.sleep(SWEEP_INTERVAL_SECONDS)
