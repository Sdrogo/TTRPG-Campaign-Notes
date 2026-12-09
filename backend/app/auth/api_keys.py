"""The caller of `GET /bot/v1/...` (ticket 89): the user whose personal API
key is in `Authorization: Bearer exl_...`. Only those routes take it; every
other route reads an access token (`app/auth/dependencies.py`), which a key
never is, so a key can't reach them."""

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.auth.dependencies import rate_limited
from app.db import api_keys_repo
from app.db.session import SessionDep
from app.domain.api_keys import hash_key, looks_like_key, needs_last_used_update
from app.domain.throttle import RateLimitedError, Throttle
from app.i18n.dependencies import LocaleDep
from app.i18n.translator import translate

# 120 reads a minute per key (ticket 89), in process memory like the other
# limits (architecture.md -> Security hardening).
BOT_READ_THROTTLE = Throttle(limit=120, window=60.0)

_bearer_scheme = HTTPBearer(auto_error=False)


async def get_key_user_id(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
    session: SessionDep,
    locale: LocaleDep,
) -> uuid.UUID:
    """The key owner's user id. 401 for a missing, malformed, unknown or
    revoked key; 429 past the key's limit. Writes `last_used_at` at most
    once a minute."""
    key = credentials.credentials if credentials is not None else ""
    row = None
    if looks_like_key(key):
        row = await api_keys_repo.find_active_by_hash(session, hash_key(key))
    if row is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            translate("errors.apiKey.invalid", locale),
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        BOT_READ_THROTTLE.check(row.id)
    except RateLimitedError as exc:
        raise rate_limited(exc, locale) from exc
    now = datetime.now(UTC)
    if needs_last_used_update(row.last_used_at, now):
        row.last_used_at = now
    return row.user_id


KeyUserDep = Annotated[uuid.UUID, Depends(get_key_user_id)]
