"""Ticket 89: personal API keys - their shape, hash, name and cap."""

from datetime import UTC, datetime, timedelta

import pytest

from app.domain.api_keys import (
    MAX_KEYS_PER_USER,
    MAX_NAME_LENGTH,
    ApiKeyNameError,
    TooManyApiKeysError,
    clean_key_name,
    ensure_room_for_key,
    hash_key,
    looks_like_key,
    needs_last_used_update,
    new_api_key,
)


def test_a_new_key_has_the_prefix_and_is_stored_only_as_its_hash() -> None:
    made = new_api_key()

    assert made.key.startswith("exl_")
    assert len(made.key) == 47
    assert looks_like_key(made.key)
    assert made.prefix == made.key[:8]
    assert made.key_hash == hash_key(made.key)
    assert made.key not in made.key_hash
    assert new_api_key().key != made.key


@pytest.mark.parametrize(
    "value",
    ["", "exl_", "exl_short", "eyJhbGciOiJIUzI1NiJ9.e30.sig", "xyz_" + "a" * 43, "exl_" + "a" * 44],
)
def test_anything_else_does_not_look_like_a_key(value: str) -> None:
    # An access token (a JWT) never has a key's shape, so the two never mix.
    assert not looks_like_key(value)


def test_the_name_is_trimmed_and_must_fit() -> None:
    assert clean_key_name("  Elder   Bot ") == "Elder Bot"
    assert clean_key_name("x" * MAX_NAME_LENGTH) == "x" * MAX_NAME_LENGTH
    for bad in ("", "   ", "x" * (MAX_NAME_LENGTH + 1)):
        with pytest.raises(ApiKeyNameError) as raised:
            clean_key_name(bad)
        assert raised.value.params == {"max": MAX_NAME_LENGTH}


def test_at_most_five_active_keys() -> None:
    ensure_room_for_key(MAX_KEYS_PER_USER - 1)
    with pytest.raises(TooManyApiKeysError) as raised:
        ensure_room_for_key(MAX_KEYS_PER_USER)
    assert raised.value.key == "errors.apiKey.tooMany"


def test_last_used_is_written_at_most_once_a_minute() -> None:
    now = datetime(2026, 12, 9, 12, 0, tzinfo=UTC)
    assert needs_last_used_update(None, now)
    assert not needs_last_used_update(now - timedelta(seconds=59), now)
    assert needs_last_used_update(now - timedelta(minutes=1), now)
