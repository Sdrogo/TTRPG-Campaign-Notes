"""The caller's own keys for apps and bots (ticket 89), on the Account page:
list, create (the key is in that one response only) and revoke. Every route
acts on the caller only, like the rest of `/account`."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, status
from pydantic import BaseModel

from app.api.errors import http_error, translated_error
from app.auth.dependencies import CurrentUserDep
from app.db import api_keys_repo
from app.db.models import ApiKeyRow
from app.db.session import SessionDep
from app.domain.api_keys import (
    ApiKeyNameError,
    TooManyApiKeysError,
    clean_key_name,
    ensure_room_for_key,
    new_api_key,
)
from app.i18n.dependencies import LocaleDep

router = APIRouter(prefix="/account/api-keys", tags=["account"])


class ApiKeyResponse(BaseModel):
    """A key as the list shows it: never the key, only its first characters."""

    id: uuid.UUID
    name: str
    prefix: str
    created_at: datetime
    last_used_at: datetime | None


class CreatedApiKeyResponse(ApiKeyResponse):
    """A key just created, with the key itself: the only time it is sent."""

    key: str


class CreateApiKeyRequest(BaseModel):
    """The name the user gives the key ("Elder Bot")."""

    name: str


def _response(row: ApiKeyRow) -> ApiKeyResponse:
    return ApiKeyResponse(
        id=row.id,
        name=row.name,
        prefix=row.prefix,
        created_at=row.created_at,
        last_used_at=row.last_used_at,
    )


@router.get("")
async def list_api_keys(current_user: CurrentUserDep, session: SessionDep) -> list[ApiKeyResponse]:
    """The caller's active keys, newest first."""
    rows = await api_keys_repo.list_active(session, uuid.UUID(current_user.id))
    return [_response(row) for row in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_api_key(
    body: CreateApiKeyRequest, current_user: CurrentUserDep, session: SessionDep, locale: LocaleDep
) -> CreatedApiKeyResponse:
    """A new read-only key; 422 for a bad name or past the cap of keys."""
    user_id = uuid.UUID(current_user.id)
    try:
        name = clean_key_name(body.name)
        ensure_room_for_key(await api_keys_repo.count_active(session, user_id))
    except (ApiKeyNameError, TooManyApiKeysError) as exc:
        raise translated_error(status.HTTP_422_UNPROCESSABLE_CONTENT, exc, locale) from exc
    made = new_api_key()
    row = await api_keys_repo.create(session, user_id, name, made.prefix, made.key_hash)
    return CreatedApiKeyResponse(**_response(row).model_dump(), key=made.key)


@router.delete("/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_api_key(
    key_id: uuid.UUID, current_user: CurrentUserDep, session: SessionDep, locale: LocaleDep
) -> None:
    """Revokes one of the caller's keys; 404 for anyone else's."""
    row = await api_keys_repo.get_owned(session, key_id, uuid.UUID(current_user.id))
    if row is None:
        raise http_error(status.HTTP_404_NOT_FOUND, "errors.apiKey.notFound", locale)
    api_keys_repo.revoke(row, datetime.now(UTC))
