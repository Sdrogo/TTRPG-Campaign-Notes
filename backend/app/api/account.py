"""The signed-in user's own profile (FR-A2): name, pronouns, description and
avatar. Every route acts on the caller only - there is no user id in the
path, so nobody can edit someone else's profile."""

import asyncio
import logging
import uuid
from dataclasses import replace
from functools import partial

from fastapi import APIRouter, HTTPException, UploadFile, status
from pydantic import BaseModel, HttpUrl
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.errors import translated_error
from app.api.image_uploads import ImageSource, fetch_url, normalize, prepare_upload, upload_object
from app.api.profiles import ProfileFields, profile_fields, sign_avatars
from app.api.rate_limits import Group, limit
from app.auth.dependencies import CurrentUser, CurrentUserDep
from app.config import settings
from app.db import remote_images, storage_cleanup, users_repo
from app.db.session import SessionDep, release
from app.domain.admin_stats import is_admin
from app.domain.images import AVATAR_DIMENSION, NormalizedImage
from app.domain.models import UserProfile
from app.domain.profiles import (
    ProfileChanges,
    ProfileFieldTooLongError,
    UnknownColorPaletteError,
    UnknownDocumentLayoutError,
    google_avatar_source,
    plan_avatar_path,
    plan_google_prefill,
    plan_profile_update,
)
from app.i18n.dependencies import LocaleDep

logger = logging.getLogger(__name__)

# For the provider's picture: the first page waits for it.
_PICTURE_SECONDS = 5

router = APIRouter(prefix="/account", tags=["account"])


class AccountResponse(ProfileFields):
    """The caller's own profile, in the same shape every other response uses
    for a user (`ProfileFields`), plus their id and whether they may open
    the Admin page (ticket 75: listed in `ADMIN_USER_IDS`); not the Room
    Administrator role."""

    user_id: uuid.UUID
    app_admin: bool = False
    # The map palette the caller sees (spec 78); private, so not in
    # ProfileFields. None is the standard palette.
    color_palette: str | None = None
    # The Document page layout (ticket 86): 'single', or None for the
    # default two columns on wide screens. Private, like the palette.
    document_layout: str | None = None


class UpdateProfileRequest(BaseModel):
    """Omitted fields are left alone; `null` or a blank string clears one."""

    display_name: str | None = None
    pronouns: str | None = None
    bio: str | None = None
    # 'protan', 'deutan', 'tritan', or null for the standard palette (spec 78).
    color_palette: str | None = None
    # 'single', or null for the default two columns (ticket 86).
    document_layout: str | None = None


class AvatarFromUrlRequest(BaseModel):
    """An avatar to import from a URL instead of uploading a file."""

    url: HttpUrl


async def _response(profile: UserProfile) -> AccountResponse:
    """Serializes the profile with its avatar signed for this response."""
    fields = profile_fields(profile, await sign_avatars([profile]), profile.user_id)
    return AccountResponse(
        user_id=profile.user_id,
        app_admin=is_admin(str(profile.user_id), settings.admin_user_ids),
        color_palette=profile.color_palette,
        document_layout=profile.document_layout,
        **fields.model_dump(),
    )


async def _load_for_update(session: AsyncSession, current_user: CurrentUser) -> UserProfile:
    """Makes sure the user's mirror row exists (they may never have created
    or joined a Room) and locks it for the rest of the request."""
    user_id = uuid.UUID(current_user.id)
    await users_repo.upsert_user(session, user_id, current_user.email)
    return await users_repo.get_profile(session, user_id, for_update=True)


async def _replace_avatar(
    session: AsyncSession, profile: UserProfile, new_path: str | None
) -> UserProfile:
    """Points the profile at `new_path` (None removes the avatar) and settles
    Storage in the same transaction: the new object is confirmed, the old one
    scheduled for removal after commit (app/db/storage_cleanup.py)."""
    updated = replace(profile, avatar_path=new_path)
    await users_repo.save_profile(session, updated)
    if new_path is not None:
        await storage_cleanup.confirm_upload(session, new_path)
    if profile.avatar_path is not None:
        await storage_cleanup.schedule_removal(session, [profile.avatar_path])
    return updated


async def _normalize_avatar(data: ImageSource, locale: str) -> NormalizedImage:
    """The shared image pipeline with the avatar settings: a square crop at
    `AVATAR_DIMENSION`."""
    return await normalize(data, locale, max_dimension=AVATAR_DIMENSION, square=True)


async def _upload_avatar(user_id: uuid.UUID, normalized: NormalizedImage, locale: str) -> str:
    """Uploads an avatar and returns its path. The caller must reference it
    in the same transaction (see `_replace_avatar`)."""
    path = plan_avatar_path(user_id)
    await upload_object(path, normalized, locale)
    return path


async def _store_avatar(
    session: AsyncSession, current_user: CurrentUser, normalized: NormalizedImage, locale: str
) -> UserProfile:
    """Uploads and swaps in a new avatar, already re-encoded
    (`_normalize_avatar`), shared by the upload and import-from-URL routes."""
    profile = await _load_for_update(session, current_user)
    path = await _upload_avatar(profile.user_id, normalized, locale)
    return await _replace_avatar(session, profile, path)


async def _google_picture(
    session: AsyncSession, current_user: CurrentUser, locale: str
) -> NormalizedImage | None:
    """The caller's Google picture, ready to store; None when they have none or
    it can't be had in `_PICTURE_SECONDS`. Ends the transaction, so nothing is
    held meanwhile. Not `fetch_url`: opening the app must not wait behind the
    links people import."""
    source = google_avatar_source(current_user.google_picture_url)
    if source is None:
        return None
    await release(session)
    try:
        async with asyncio.timeout(_PICTURE_SECONDS):
            data = await remote_images.fetch_image_bytes(source)
            return await _normalize_avatar(data, locale)
    except (TimeoutError, remote_images.RemoteImageError, HTTPException) as exc:
        logger.warning("Could not import the Google picture: %r", exc)
        return None


async def _prefill_from_google(
    session: AsyncSession, current_user: CurrentUser, has_avatar: bool, locale: str
) -> UserProfile:
    """Copies the Google name and picture in as defaults, once per user,
    for whatever the user hasn't set. Best effort for the picture: if it
    can't be fetched or stored, the user just starts without an avatar. It is
    fetched first, before the row is locked."""
    picture = None if has_avatar else await _google_picture(session, current_user, locale)
    profile = await _load_for_update(session, current_user)
    if profile.google_prefilled:
        return profile  # Another request got here first.

    updated = plan_google_prefill(profile, current_user.google_name)
    await users_repo.save_profile(session, updated)
    if updated.avatar_path is None and picture is not None:
        try:
            path = await _upload_avatar(profile.user_id, picture, locale)
        except HTTPException as exc:
            logger.warning("Could not store the Google picture: %s", exc.detail)
        else:
            updated = await _replace_avatar(session, updated, path)
    await users_repo.mark_prefilled(session, profile.user_id)
    return replace(updated, google_prefilled=True)


@router.get("")
async def get_account(
    current_user: CurrentUserDep, session: SessionDep, locale: LocaleDep
) -> AccountResponse:
    """The caller's profile. The first call per user also copies in their
    Google name and picture as defaults (`_prefill_from_google`)."""
    user_id = uuid.UUID(current_user.id)
    profile = await users_repo.get_profile(session, user_id)
    if not profile.google_prefilled:
        profile = await _prefill_from_google(
            session, current_user, profile.avatar_path is not None, locale
        )
    if profile.email is None:
        # No mirror row yet (or no stored email): the token still knows it.
        profile = replace(profile, email=current_user.email)
    return await _response(profile)


@router.patch("")
async def update_account(
    body: UpdateProfileRequest, current_user: CurrentUserDep, session: SessionDep, locale: LocaleDep
) -> AccountResponse:
    """Updates only the fields sent; `null` or a blank string clears one. 422
    when a field is over its length limit."""
    changes = ProfileChanges(
        fields=frozenset(body.model_fields_set),
        display_name=body.display_name,
        pronouns=body.pronouns,
        bio=body.bio,
        color_palette=body.color_palette,
        document_layout=body.document_layout,
    )
    profile = await _load_for_update(session, current_user)
    try:
        updated = plan_profile_update(profile, changes)
    except (
        ProfileFieldTooLongError,
        UnknownColorPaletteError,
        UnknownDocumentLayoutError,
    ) as exc:
        raise translated_error(status.HTTP_422_UNPROCESSABLE_CONTENT, exc, locale) from exc
    await users_repo.save_profile(session, updated)
    return await _response(updated)


@router.post("/avatar", dependencies=[limit(Group.UPLOAD)])
async def upload_avatar(
    file: UploadFile, current_user: CurrentUserDep, session: SessionDep, locale: LocaleDep
) -> AccountResponse:
    """Replaces the avatar with an uploaded image (cropped square, re-encoded
    as WebP)."""
    normalized = await prepare_upload(
        session, file, current_user.id, locale, partial(_normalize_avatar, locale=locale)
    )
    return await _response(await _store_avatar(session, current_user, normalized, locale))


@router.post("/avatar/from-url", dependencies=[limit(Group.UPLOAD)])
async def import_avatar(
    body: AvatarFromUrlRequest, current_user: CurrentUserDep, session: SessionDep, locale: LocaleDep
) -> AccountResponse:
    """Replaces the avatar with an image fetched from a URL."""
    normalized = await fetch_url(
        session, str(body.url), current_user.id, locale, partial(_normalize_avatar, locale=locale)
    )
    return await _response(await _store_avatar(session, current_user, normalized, locale))


@router.delete("/avatar")
async def remove_avatar(current_user: CurrentUserDep, session: SessionDep) -> AccountResponse:
    """Clears the avatar, so the user is shown by their initials."""
    profile = await _load_for_update(session, current_user)
    return await _response(await _replace_avatar(session, profile, None))
