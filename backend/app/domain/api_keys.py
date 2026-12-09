"""Personal API keys for apps and bots (ticket 89): read-only keys a user
creates on the Account page and pastes into another program, such as Elder
Bot. Only the key's sha256 is kept; the key itself is shown once.

Plain data in, plain data out (code-standards.md): the routes in
`app/api/api_keys.py` and `app/api/bot.py` do the storing and the checking."""

import hashlib
import re
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta

from app.domain.errors import DomainError

KEY_PREFIX = "exl_"
# 32 random bytes in base64url without padding: 43 characters.
KEY_BYTES = 32
# What the key list shows of a key, prefix included ("exl_Ab3d").
SHOWN_PREFIX_LENGTH = len(KEY_PREFIX) + 4
MAX_KEYS_PER_USER = 5
MAX_NAME_LENGTH = 60
# `last_used_at` is written at most this often, so a bot's reads don't turn
# into a write each.
LAST_USED_RESOLUTION = timedelta(minutes=1)

_KEY_SHAPE = re.compile(r"^exl_[A-Za-z0-9_-]{43}$")


class ApiKeyNameError(DomainError):
    """The name is empty or longer than `MAX_NAME_LENGTH`."""

    def __init__(self) -> None:
        super().__init__("errors.apiKey.name", max=MAX_NAME_LENGTH)


class TooManyApiKeysError(DomainError):
    """The user already has `MAX_KEYS_PER_USER` active keys."""

    def __init__(self) -> None:
        super().__init__("errors.apiKey.tooMany", max=MAX_KEYS_PER_USER)


@dataclass(frozen=True)
class NewApiKey:
    """A key just made: `key` goes to the user once, the rest is stored."""

    key: str
    prefix: str
    key_hash: str


def hash_key(key: str) -> str:
    """The sha256 the database keeps instead of the key."""
    return hashlib.sha256(key.encode("ascii")).hexdigest()


def looks_like_key(value: str) -> bool:
    """Whether `value` has a key's shape, before any database lookup: an
    access token (a JWT) never does, so the two never mix."""
    return bool(_KEY_SHAPE.match(value))


def new_api_key() -> NewApiKey:
    """A fresh random key with its shown prefix and its hash."""
    key = KEY_PREFIX + secrets.token_urlsafe(KEY_BYTES)
    return NewApiKey(key=key, prefix=key[:SHOWN_PREFIX_LENGTH], key_hash=hash_key(key))


def clean_key_name(name: str) -> str:
    """The name trimmed, or `ApiKeyNameError` when empty or too long."""
    cleaned = " ".join(name.split())
    if not cleaned or len(cleaned) > MAX_NAME_LENGTH:
        raise ApiKeyNameError()
    return cleaned


def ensure_room_for_key(active_keys: int) -> None:
    """`TooManyApiKeysError` when one more key would pass the cap."""
    if active_keys >= MAX_KEYS_PER_USER:
        raise TooManyApiKeysError()


def needs_last_used_update(last_used_at: datetime | None, now: datetime) -> bool:
    """Whether a read should write `last_used_at` (at most once a minute)."""
    return last_used_at is None or now - last_used_at >= LAST_USED_RESOLUTION
