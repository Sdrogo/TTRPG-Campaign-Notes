"""The image pipeline shared by every route that adds or removes an image -
the Document's own image routes, a Comment's attachments, and the user's
avatar (app/api/account.py). One path means the size/format rules and the
upload/rollback handling can't drift apart between them. Keeping Storage
consistent with the rows when a transaction fails is
app/db/storage_cleanup.py's job."""

import asyncio
import uuid
from collections import Counter
from collections.abc import AsyncIterator, Awaitable, Callable, Iterable, Mapping, Sequence
from contextlib import asynccontextmanager

from fastapi import UploadFile, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app import image_work
from app.api.errors import http_error, translated_error
from app.auth.dependencies import rate_limited
from app.db import documents_repo, remote_images, storage, storage_cleanup
from app.db.remote_images import RemoteImageError
from app.db.session import release
from app.domain.documents import (
    TooManyImagesError,
    ensure_can_add_image,
    next_favorite_id,
    plan_new_image,
)
from app.domain.images import (
    MAX_DIMENSION,
    MAX_INPUT_BYTES,
    DocumentImageFiles,
    ImageTooLargeError,
    InvalidImageError,
    NormalizedImage,
    normalize_document_image,
    normalize_image,
)
from app.domain.models import Document, DocumentImage
from app.domain.throttle import RateLimitedError

# Images being downloaded from other servers at once, for the whole process: each
# may take `MAX_INPUT_BYTES` of memory and `remote_images.TOTAL_TIMEOUT_SECONDS`.
# The others wait.
_fetches = asyncio.Semaphore(6)

# Images of one user being prepared at once, waiting included, so nobody fills
# the queues for everyone. The app itself sends them one after the other.
_IMAGES_PER_USER = 3
_RETRY_SECONDS = 10
_preparing: Counter[str] = Counter()

# An image to normalize: its bytes, or the uploaded file.
type ImageSource = bytes | UploadFile


class ImageResponse(BaseModel):
    """An image as every route serializes it: a short-lived signed URL, never
    the Storage path."""

    id: uuid.UUID
    url: str
    # The small copy, for cards and other small pictures (ticket #534). Null
    # while the image has none: show `url`.
    small_url: str | None
    # The image that leads its Document's gallery (spec 07). Carried on
    # Comment attachments too, so an image serializes the same way whichever
    # route returned it.
    is_favorite: bool


async def sign_images(images: Iterable[DocumentImage]) -> dict[str, str]:
    """Signed URLs for images already known to be visible to the requester,
    small copies included, in one Storage request. Pass the result to
    `image_responses` or `small_image_url`."""
    return await storage.signed_urls([path for image in images for path in image.paths])


def small_image_url(image: DocumentImage, urls: Mapping[str, str]) -> str | None:
    """The link for a small picture of `image`: its small copy, or the full file
    while it has none. None when Storage couldn't sign it."""
    small = urls.get(image.small_path) if image.small_path is not None else None
    return small or urls.get(image.storage_path)


def image_responses(
    images: Iterable[DocumentImage], urls: Mapping[str, str]
) -> list[ImageResponse]:
    """An image Storage couldn't sign is left out (see
    `storage.signed_urls`)."""
    return [
        ImageResponse(
            id=image.id,
            url=urls[image.storage_path],
            small_url=urls.get(image.small_path) if image.small_path is not None else None,
            is_favorite=image.is_favorite,
        )
        for image in images
        if image.storage_path in urls
    ]


@asynccontextmanager
async def _preparing_for(session: AsyncSession, user_id: str, locale: str) -> AsyncIterator[None]:
    """Counts one more image being prepared for the user, 429 over
    `_IMAGES_PER_USER`, and ends the request's transaction (`release`), as it may
    take long."""
    if _preparing[user_id] >= _IMAGES_PER_USER:
        raise rate_limited(RateLimitedError("errors.rateLimit.tooMany", _RETRY_SECONDS), locale)
    _preparing[user_id] += 1
    try:
        await release(session)
        yield
    finally:
        _preparing[user_id] -= 1
        if not _preparing[user_id]:
            del _preparing[user_id]


async def fetch_url[T](
    session: AsyncSession,
    url: str,
    user_id: str,
    locale: str,
    normalize_with: Callable[[bytes], Awaitable[T]],
) -> T:
    """The image at a remote URL, through `normalize_with`; a URL that can't be
    fetched safely is a 422, too many of the user's images at once a 429.

    The other server decides how long it takes, so this ends the request's
    transaction: write nothing before it, and check again afterwards what was
    checked before (`release`). The download counts until it is normalized, as it
    is in memory until then."""
    async with _preparing_for(session, user_id, locale):
        try:
            async with _fetches:
                return await normalize_with(await remote_images.fetch_image_bytes(url))
        except RemoteImageError as exc:
            raise translated_error(status.HTTP_422_UNPROCESSABLE_CONTENT, exc, locale) from exc


async def prepare_upload[T](
    session: AsyncSession,
    file: UploadFile,
    user_id: str,
    locale: str,
    normalize_with: Callable[[ImageSource], Awaitable[T]],
) -> T:
    """An uploaded file through `normalize_with`, under the same rules as
    `fetch_url`: it may wait for its turn."""
    async with _preparing_for(session, user_id, locale):
        return await normalize_with(file)


async def ensure_room_for_another_image(
    session: AsyncSession, document: Document, locale: str
) -> list[DocumentImage]:
    """Returns the Document's current images, or 409 at the limit.

    Locks the Document row first, for the rest of the request: two
    concurrent uploads would otherwise both see 19 images and both insert.
    Call it before any other image count the request relies on (e.g. a
    Comment's own limit), so that count is taken under the lock too. The
    images themselves are returned because the new one's favorite flag
    depends on whether the Document already has one (spec 07), and the lock
    is what stops two concurrent first uploads from both claiming it."""
    await documents_repo.lock_document(session, document.id)
    current_images = await documents_repo.list_images(session, document.id)
    try:
        ensure_can_add_image(len(current_images))
    except TooManyImagesError as exc:
        raise translated_error(status.HTTP_409_CONFLICT, exc, locale) from exc
    return current_images


async def normalize(
    source: ImageSource, locale: str, max_dimension: int = MAX_DIMENSION, square: bool = False
) -> NormalizedImage:
    """`normalize_image` off the event loop, with its errors mapped to 413 (too
    large) and 422 (not a supported image)."""
    return await _normalized(
        lambda data: normalize_image(data, max_dimension, square), source, locale
    )


async def normalize_files(source: ImageSource, locale: str) -> DocumentImageFiles:
    """Like `normalize`, for a Document's image: the full file and its small
    copy."""
    return await _normalized(normalize_document_image, source, locale)


async def _normalized[T](function: Callable[[bytes], T], source: ImageSource, locale: str) -> T:
    """Runs one of `app.domain.images`' functions for `normalize`, when its turn
    comes (`image_work`)."""

    def work() -> T:
        # An uploaded file is read only now, so those waiting take no memory; one
        # byte past the limit, enough to see that it is over.
        data = source if isinstance(source, bytes) else source.file.read(MAX_INPUT_BYTES + 1)
        return function(data)

    try:
        return await image_work.run(work)
    except ImageTooLargeError as exc:
        raise translated_error(status.HTTP_413_CONTENT_TOO_LARGE, exc, locale) from exc
    except InvalidImageError as exc:
        raise translated_error(status.HTTP_422_UNPROCESSABLE_CONTENT, exc, locale) from exc


async def upload_object(path: str, normalized: NormalizedImage, locale: str) -> None:
    """Marks `path` as a cleanup candidate, then uploads it. The caller must
    insert the row referencing `path` and call
    `storage_cleanup.confirm_upload` in the same transaction - otherwise the
    sweep removes the object as an orphan."""
    await storage_cleanup.record_pending_upload(path)
    async with _storage_errors(locale):
        await storage.upload(path, normalized.data, normalized.content_type)


@asynccontextmanager
async def _storage_errors(locale: str) -> AsyncIterator[None]:
    """A Storage failure inside is a 502."""
    try:
        yield
    except storage.StorageError as exc:
        raise http_error(
            status.HTTP_502_BAD_GATEWAY, "errors.image.storageUnavailable", locale
        ) from exc


async def upload_image_files(image: DocumentImage, files: DocumentImageFiles) -> None:
    """Marks a planned image's objects as cleanup candidates, then uploads them.
    The caller must insert the row and call `storage_cleanup.confirm_uploads`
    with `image.paths` in one transaction, or the sweep removes them both."""
    await storage_cleanup.record_pending_uploads(image.paths)
    await storage.upload(image.storage_path, files.full.data, files.full.content_type)
    if files.small is not None:
        assert image.small_path is not None
        await storage.upload(image.small_path, files.small.data, files.small.content_type)


async def store_image(
    session: AsyncSession,
    document: Document,
    uploader_id: uuid.UUID,
    files: DocumentImageFiles,
    current_images: Sequence[DocumentImage],
    locale: str,
    post_id: uuid.UUID | None = None,
) -> DocumentImage:
    """Upload -> record, for the image and its small copy, both already
    normalized (`normalize_files`). The objects are marked as cleanup
    candidates before they're uploaded, and the marks are cleared in the same
    transaction as the row insert - so if that transaction doesn't commit, the
    sweep removes the orphans (app/db/storage_cleanup.py)."""
    try:
        image = plan_new_image(
            document.room_id,
            document.id,
            files.full.extension,
            uploader_id,
            current_images,
            post_id=post_id,
            small_extension=files.small_extension,
        )
    except TooManyImagesError as exc:  # pragma: no cover - every caller already checked this
        raise translated_error(status.HTTP_409_CONFLICT, exc, locale) from exc

    async with _storage_errors(locale):
        await upload_image_files(image, files)
    await documents_repo.insert_image(session, image)
    await storage_cleanup.confirm_uploads(session, image.paths)
    return image


async def remove_images(session: AsyncSession, images: Sequence[DocumentImage]) -> None:
    """Deletes the rows now; the Storage objects go only once the request's
    transaction commits (and are retried if Storage is down), so a later
    failure in the same request can't leave rows pointing at deleted
    objects.

    Removing the favorite hands the flag to the oldest surviving image, so a
    Document that still has images always has exactly one (spec 07). The
    delete, the read of what survived and the promotion all run under the
    Document's lock, taken before the delete: a concurrent removal of the
    image this one is about to promote would otherwise leave the Document
    with images and no favorite, which the unique index cannot catch. Every
    affected Document is locked, in sorted order so two calls spanning the
    same Documents can't deadlock taking them in opposite orders.

    The promotion is then decided per Document from a **fresh read under the
    lock**, not from the `is_favorite` on the passed-in images: those were
    read before the lock, so a concurrent move of the favorite onto an image
    this call is deleting would leave them saying "not the favorite" and the
    promotion would be skipped - again images with no favorite. Restoring the
    invariant is asked of every affected Document rather than only the ones
    thought to have lost their favorite, since `next_favorite_id` answers
    exactly that question ("images but no favorite?") and returns None when
    there's nothing to do."""
    for document_id in sorted({image.document_id for image in images}):
        await documents_repo.lock_document(session, document_id)

    paths = await documents_repo.delete_images(session, [image.id for image in images])
    await storage_cleanup.schedule_removal(session, paths)
    for document_id in sorted({image.document_id for image in images}):
        remaining = await documents_repo.list_images(session, document_id)
        successor = next_favorite_id(remaining)
        if successor is not None:
            await documents_repo.set_favorite_image(session, document_id, successor)
