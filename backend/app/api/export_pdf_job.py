"""The background work of a Room PDF (spec 23b Decision 8, 23b_1c): starts from a
queued `export_jobs` row, snapshots what the requester (or the member the
Master generates it "as") sees, lays it out, embeds downscaled images, renders
the PDF, appends PDF Attachments when asked, stores the file in the private
`exports/` prefix and marks the job done. Any failure marks it failed; nothing
here raises to the caller."""

import asyncio
import functools
import logging
import multiprocessing
import os
import tempfile
import time
import uuid
from collections.abc import Callable, Coroutine, Iterable
from concurrent.futures import ProcessPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.api.export import load_export
from app.config import settings
from app.db import documents_repo, export_jobs_repo, rooms_repo, storage, storage_cleanup
from app.db import session as session_module
from app.domain.errors import DomainError
from app.domain.export import Export
from app.domain.export_jobs import (
    MAX_EXPORT_BYTES,
    ExportJob,
    ExportStatus,
    PdfOptions,
    export_storage_path,
)
from app.domain.files import MAX_FILE_BYTES
from app.domain.manual import (
    Manual,
    ManualDocument,
    ManualOptions,
    build_document_manual,
    build_manual,
    with_image_urls,
)
from app.domain.view_as import ensure_can_view_as
from app.domain.visibility import is_document_visible
from app.pdf.labels import manual_labels
from app.pdf.media import merge_attachments, print_image_jpeg
from app.pdf.render import (
    LayoutChoice,
    LayoutRequest,
    Spans,
    chapter_manuals,
    decide_steps,
    lower_priority,
    measure_spans,
    merge_spans,
    plan_chunks,
    render_manual_pdf,
)

logger = logging.getLogger(__name__)

# Document images are stored at most 1920 px as WebP (spec 03), far below this.
MAX_IMAGE_DOWNLOAD_BYTES = 20 * 1024 * 1024
_IMAGE_DOWNLOADS_AT_ONCE = 6

# One render at a time per process: WeasyPrint holds the whole document in
# memory, and the hosting plans are small.
_render_slot = asyncio.Semaphore(1)
# The typesetting runs in a child process at a lower priority: it is CPU-bound
# pure Python that holds the GIL for minutes on a big Room, which in a thread
# starved the API (status polls, health check) on a 2-core VPS, and a child
# killed for memory fails only its job instead of taking the backend with it.
# Tests switch it off to replace the renderer with a fake.
_ISOLATE_RENDER = True
_tasks: set["asyncio.Task[None]"] = set()


class ExportRefusedError(Exception):
    """The job can't run any more as asked: the requester left the Room, the
    member to view as did, the Room is gone, or the one Document it is the
    PDF of (spec 27b) is gone or no longer visible to them."""


async def spawn(coroutine: Coroutine[Any, Any, None]) -> None:
    """Runs `coroutine` in the background, keeping a reference so it isn't
    collected while it runs. Tests replace this with one that awaits it."""
    task = asyncio.create_task(coroutine)
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)


async def run_export_job(job_id: uuid.UUID) -> None:
    """Runs the job to the end: `done` with its file in Storage, or `failed`.
    Never raises (it runs as a background task, where nobody would see it)."""
    try:
        started = await _start(job_id)
        if started is None:
            return
        job, export, room_image_path = started
        pdf = await _build_pdf(job.options, export, room_image_path)
        path = export_storage_path(job.room_id, job.id)
        # Same order as every upload: the cleanup row first, so a crash between
        # the upload and the row below leaves an object the sweep removes.
        await storage_cleanup.record_pending_upload(path)
        await storage.upload(path, pdf, "application/pdf")
        async with session_module.independent_session() as session:
            if await export_jobs_repo.mark_done(session, job.id, path, datetime.now(UTC)):
                await storage_cleanup.confirm_upload(session, path)
                await session.commit()
            else:
                # The Room was deleted while this ran, or the sweep failed the job
                # as lost: nothing references the file, so it is removed (its cleanup
                # row stays until that succeeds, for the sweep to retry).
                logger.warning("Room PDF %s finished with no job to record it on", job.id)
                await storage_cleanup.schedule_removal(session, [path])
                await session.commit()
                await session_module.run_after_commit(session)
    except ExportRefusedError:
        logger.warning("Room PDF %s refused: the requester can no longer ask for it", job_id)
        await _fail(job_id, "refused")
    except Exception:
        logger.exception("Room PDF %s failed", job_id)
        await _fail(job_id, "failed")


async def _fail(job_id: uuid.UUID, error: str) -> None:
    """Marks the job failed, in its own transaction; a failure of that is only
    logged (the sweep fails a job left active)."""
    try:
        async with session_module.independent_session() as session:
            await export_jobs_repo.mark_failed(session, job_id, error, datetime.now(UTC))
            await session.commit()
    except Exception:
        logger.exception("Could not mark Room PDF %s as failed", job_id)


async def _start(job_id: uuid.UUID) -> tuple[ExportJob, Export, str | None] | None:
    """Marks the queued job running and reads the Room's export tree for the
    member it is made for, now: the snapshot of who sees what is taken when
    the job starts (spec 23b Backend), with the Room's image path (spec 26).
    None for a job that isn't queued."""
    async with session_module.independent_session() as session:
        job = await export_jobs_repo.get_job(session, job_id)
        if job is None or job.status is not ExportStatus.QUEUED:
            return None
        await export_jobs_repo.mark_running(session, job_id)
        await session.commit()

        requester = await rooms_repo.get_membership(session, job.room_id, job.requested_by)
        room = await rooms_repo.get_room(session, job.room_id)
        if requester is None or room is None:
            raise ExportRefusedError
        viewer = requester
        if job.options.view_as_user_id is not None:
            target = await rooms_repo.get_membership(
                session, job.room_id, job.options.view_as_user_id
            )
            try:
                viewer = ensure_can_view_as(requester, target)
            except DomainError as exc:
                raise ExportRefusedError from exc
        document_id = job.options.document_id
        if document_id is not None:
            document = await documents_repo.get_document(session, document_id)
            if document is None or document.room_id != room.id:
                raise ExportRefusedError
            owners = await documents_repo.list_owner_ids(session, document_id)
            grants = await documents_repo.list_selective_grant_ids(session, document_id)
            if not is_document_visible(document, viewer.user_id, viewer.role, owners, grants):
                raise ExportRefusedError
        export = await load_export(session, room, viewer, list(job.options.tag_ids), document_id)
        return job, export, room.image_path


async def _build_pdf(options: PdfOptions, export: Export, room_image_path: str | None) -> bytes:
    """The PDF bytes for `export` as `options` ask. The Room's image, when
    asked for and set, is the cover unless a Document gives one (spec 26);
    every member sees it, so it needs no visibility check."""
    room_cover_url: str | None = None
    if options.room_cover and options.document_id is None and room_image_path is not None:
        room_cover_url = (await storage.signed_urls([room_image_path])).get(room_image_path)
    manual_options = ManualOptions(
        include_comments=options.include_comments,
        cover_document_id=options.cover_document_id,
        room_cover_url=room_cover_url,
    )
    labels = manual_labels(options.locale)
    if options.document_id is not None:
        manual = build_document_manual(export, options.document_id, manual_options, labels)
    else:
        manual = build_manual(export, manual_options, labels)
    # The images wait in files, not in the HTML: a Room with hundreds of
    # Documents and images would otherwise hold them several times over in
    # memory and be killed for it.
    with tempfile.TemporaryDirectory(prefix="room-pdf-") as folder:
        media_dir = Path(folder)
        started = time.monotonic()
        embedded = await _embed_images(manual.image_urls, media_dir)
        manual = with_image_urls(manual, embedded)
        logger.info("Room PDF images: %d in %.1f s", len(embedded), time.monotonic() - started)
        async with _render_slot:
            pdf = await _render(manual, options, media_dir)
    if options.include_attachments:
        budget = MAX_EXPORT_BYTES - len(pdf)
        attachments = await _download_attachments(manual, export, budget)
        if attachments:
            pdf, _appended = await asyncio.to_thread(merge_attachments, pdf, attachments)
    return pdf


def _save_image(data: bytes, path: Path) -> str | None:
    """`data` downscaled into the JPEG file `path`; its `file:` URL, or None
    when it isn't an image."""
    jpeg = print_image_jpeg(data)
    if jpeg is None:
        return None
    path.write_bytes(jpeg)
    return path.as_uri()


# Each process lays out one chapter (about 220 MB for a 40-Document chapter
# with images in the benchmark), so the setting is capped; a CPU quota on the
# container (`cpus:`) is not seen by `sched_getaffinity`, so then set the
# setting by hand.
_MAX_DECISION_PROCESSES = 8

# A chapter is cut into pieces for the pool only when each keeps this many
# Documents (the piece before it is laid out again as its first page, and each
# piece parses the pages again).
_MIN_DOCUMENTS_PER_PIECE = 12


def _decision_processes() -> int:
    """How many processes may decide the layout chapter by chapter (spec 80):
    the setting, or by default the cores this process may use less one, so the
    API keeps one (3 on a 4-core server, 1 on a 2-core one, which is no
    parallelism)."""
    if settings.pdf_render_processes > 0:
        return min(settings.pdf_render_processes, _MAX_DECISION_PROCESSES)
    try:
        cores = len(os.sched_getaffinity(0))
    except AttributeError:
        cores = os.cpu_count() or 1
    return max(1, cores - 1)


async def _render(manual: Manual, options: PdfOptions, media_dir: Path) -> bytes:
    """The manual as PDF bytes, typeset in a child process (see
    `_ISOLATE_RENDER`). With more than one process to spare, the layouts that
    decide the pages run chapter by chapter, and a big chapter in pieces, in a
    pool of processes, and a last process lays out the whole manual once with
    what they found (spec 80)."""
    args = (manual, options.style, options.page_size, options.locale, media_dir)
    if not _ISOLATE_RENDER:
        return await asyncio.to_thread(render_manual_pdf, *args)
    processes = _decision_processes()
    parts = chapter_manuals(manual)
    started = time.monotonic()
    if processes > 1 and (
        len(parts) > 1
        or any(len(part.chapters[0].documents) >= 2 * _MIN_DOCUMENTS_PER_PIECE for part in parts)
    ):
        used = processes
        choice = await _decide_in_children(parts, args[1:], used)
        decided = time.monotonic()
        result: bytes = await _run_in_child(render_manual_pdf, (*args, choice))
        logger.info(
            "Room PDF render: %d chapters (largest %d Documents) decided in %d processes "
            "in %.1f s, final layout and PDF in %.1f s",
            len(parts),
            max(len(part.chapters[0].documents) for part in parts),
            used,
            decided - started,
            time.monotonic() - decided,
        )
        return result
    serial: bytes = await _run_in_child(render_manual_pdf, args)
    logger.info(
        "Room PDF render: serial (%d chapters, %d processes allowed) in %.1f s",
        len(parts),
        processes,
        time.monotonic() - started,
    )
    return serial


async def _decide_in_children(
    parts: list[Manual], rest: tuple[Any, ...], processes: int
) -> LayoutChoice:
    """The layout decisions of each of `parts` (one chapter each), measured in a
    pool of `processes` spawned children at lower priority, joined into one
    choice. Each layout of a chapter is cut into pieces by its weight, so one
    big chapter keeps several processes busy; the pieces of a layout are laid
    out at once and the next layout waits for them, since it depends on what
    they found (spec 80). Like `_run_in_child`, the children are killed whatever
    ends the call."""
    pool = ProcessPoolExecutor(
        max_workers=processes,
        mp_context=multiprocessing.get_context("spawn"),
        initializer=lower_priority,
    )
    try:
        loop = asyncio.get_running_loop()
        style, page_size, locale, media_dir = rest
        weights = [len(repr(part.chapters[0])) for part in parts]
        # About two pieces per process for the whole manual, so the pool ends
        # together; a chapter holds at least `_MIN_DOCUMENTS_PER_PIECE` per piece.
        piece_weight = max(1, sum(weights) // (2 * processes))
        counts = {
            index: max(
                1,
                min(
                    round(weight / piece_weight),
                    len(parts[index].chapters[0].documents) // _MIN_DOCUMENTS_PER_PIECE,
                ),
            )
            for index, weight in enumerate(weights)
        }

        async def decide(index: int) -> LayoutChoice:
            part = parts[index]

            async def measure(request: LayoutRequest) -> Spans:
                if request.final:
                    return {}
                pieces = plan_chunks(part, request, counts[index])
                results = await asyncio.gather(
                    *(
                        loop.run_in_executor(
                            pool,
                            functools.partial(
                                measure_spans,
                                piece.manual,
                                style,
                                page_size,
                                locale,
                                media_dir,
                                piece.request,
                            ),
                        )
                        for piece in pieces
                    )
                )
                return merge_spans(pieces, results)

            steps = decide_steps(part)
            try:
                request = next(steps)
                while True:
                    request = steps.send(await measure(request))
            except StopIteration as done:
                choice: LayoutChoice = done.value
                return choice

        biggest_first = sorted(range(len(parts)), key=lambda index: weights[index], reverse=True)
        choices = await asyncio.gather(*(decide(index) for index in biggest_first))
    finally:
        for process in list(getattr(pool, "_processes", {}).values()):
            process.kill()
        pool.shutdown(wait=False, cancel_futures=True)
    return LayoutChoice(
        frozenset().union(*(choice.single for choice in choices)),
        frozenset().union(*(choice.beside for choice in choices)),
        frozenset().union(*(choice.shared for choice in choices)),
    )


async def _run_in_child(function: Callable[..., Any], args: tuple[Any, ...]) -> Any:
    """`function(*args)` in a spawned child process, at lower priority. A child
    that dies (killed for memory) raises `BrokenProcessPool`. The pool is not
    left through `with`, whose exit would wait for the child on the event loop;
    whatever ends the call, including a cancellation, the child is killed and
    not waited for."""
    # `spawn`: a forked copy of this process would carry its database
    # connections and event loop into the child.
    pool = ProcessPoolExecutor(
        max_workers=1,
        mp_context=multiprocessing.get_context("spawn"),
        initializer=lower_priority,
    )
    try:
        return await asyncio.get_running_loop().run_in_executor(pool, function, *args)
    finally:
        # The pool has no public way to stop a running task; its processes are
        # all this job's.
        for process in list(getattr(pool, "_processes", {}).values()):
            process.kill()
        pool.shutdown(wait=False, cancel_futures=True)


async def _embed_images(urls: Iterable[str], media_dir: Path) -> dict[str, str]:
    """Each image link mapped to a downscaled JPEG file in `media_dir`, as a
    `file:` URL. The links are the backend's own signed Storage links; one
    that can't be fetched or read is left out, and its page simply has no
    image."""
    gate = asyncio.Semaphore(_IMAGE_DOWNLOADS_AT_ONCE)

    async def one(number: int, url: str) -> tuple[str, str | None]:
        async with gate:
            try:
                data = await storage.download_signed(url, MAX_IMAGE_DOWNLOAD_BYTES)
            except storage.StorageError:
                logger.warning("A Room PDF image could not be downloaded; left out")
                return url, None
        return url, await asyncio.to_thread(_save_image, data, media_dir / f"{number}.jpg")

    embedded = await asyncio.gather(*(one(number, url) for number, url in enumerate(urls)))
    return {url: uri for url, uri in embedded if uri is not None}


async def _download_attachments(manual: Manual, export: Export, budget: int) -> list[bytes]:
    """The PDF Attachments of the Documents printed in the manual, in the
    manual's order, until `budget` bytes: later ones are left out. They
    are the requester's to see already (`load_export` filtered them)."""
    files = {document.id: document.files for document in export.documents}
    total = 0
    downloaded: list[bytes] = []
    for chapter in manual.chapters:
        for entry in chapter.entries:
            if not isinstance(entry, ManualDocument):
                continue
            for file in files.get(entry.id, ()):
                if total + file.size_bytes > budget:
                    continue
                try:
                    data = await storage.download_signed(file.url, MAX_FILE_BYTES)
                except storage.StorageError:
                    logger.warning("A PDF Attachment could not be downloaded; left out")
                    continue
                total += len(data)
                downloaded.append(data)
    return downloaded
