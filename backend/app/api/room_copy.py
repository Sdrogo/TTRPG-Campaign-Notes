"""Duplicating a Room (spec 33): the Master makes a copy of the Room's setup
and content, in one request and one transaction."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.access import require_membership
from app.api.errors import http_error, translated_error
from app.api.rate_limits import Group, limit
from app.api.rooms import MyRoomResponse, room_to_response, sign_room_images
from app.auth.dependencies import CurrentUserDep
from app.db import room_copy_repo
from app.db.session import SessionDep
from app.domain.models import Membership
from app.domain.room_copy import (
    OnlyMasterCanDuplicateError,
    ensure_can_duplicate,
    plan_room_copy,
)
from app.i18n.dependencies import LocaleDep
from app.i18n.translator import translate

router = APIRouter(prefix="/rooms", tags=["rooms"])


async def _require_master(
    session: AsyncSession, room_id: uuid.UUID, user_id: uuid.UUID, locale: str
) -> Membership:
    """The caller's Membership, or 403 unless they are the Room's Master."""
    requester = await require_membership(session, room_id, user_id, locale)
    try:
        ensure_can_duplicate(requester)
    except OnlyMasterCanDuplicateError as exc:
        raise translated_error(status.HTTP_403_FORBIDDEN, exc, locale) from exc
    return requester


@router.post(
    "/{room_id}/duplicate",
    status_code=status.HTTP_201_CREATED,
    dependencies=[limit(Group.DUPLICATE)],
)
async def duplicate_room(
    room_id: uuid.UUID, current_user: CurrentUserDep, session: SessionDep, locale: LocaleDep
) -> MyRoomResponse:
    """Spec 33: copies the Room as "<name> (Copy)" with its setup, Tags,
    Documents with their Notes and images, and maps (spec 40, re-pointed at
    the copied Documents), and makes the caller its only
    member, as Master and Administrator. 403 for a non-member and for any
    member but the Master; 409 when others keep the Room locked too long.
    Comments, PDF Attachments, Reveals, Owners, the
    Character player and the other members are not copied; Selective content
    becomes Private and mentions of members become plain text. The copy's
    images and map backgrounds share the original's Storage objects, so no
    Storage call is made."""
    user_id = uuid.UUID(current_user.id)
    await _require_master(session, room_id, user_id, locale)
    try:
        await room_copy_repo.lock_source(session, room_id)
    except room_copy_repo.RoomStaysLockedError as exc:
        raise http_error(status.HTTP_409_CONFLICT, "errors.room.busy", locale) from exc
    # Asked again now that nobody can change it: they may have lost the role
    # while the copy waited.
    session.expire_all()
    requester = await _require_master(session, room_id, user_id, locale)
    source = await room_copy_repo.load_source(session, room_id)
    if source is None:  # pragma: no cover - only a concurrent Room deletion
        raise http_error(status.HTTP_404_NOT_FOUND, "errors.room.notFound", locale)
    plan = plan_room_copy(source, requester, translate("room.copySuffix", locale))
    await room_copy_repo.insert_copy(session, plan, datetime.now(UTC))
    image_urls = await sign_room_images([plan.room])
    return MyRoomResponse(
        room=room_to_response(plan.room, image_urls),
        role=plan.membership.role,
        is_admin=plan.membership.is_admin,
    )
