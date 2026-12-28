"""Turns a message key, or a caught `DomainError`, into the `HTTPException`
a route raises - the one place `detail` text is rendered, so every route
renders it in the caller's locale the same way (`app/i18n`)."""

import math
from typing import Any

from fastapi import HTTPException, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.domain.errors import DomainError
from app.i18n.translator import translate


def http_error(status_code: int, key: str, locale: str, **params: Any) -> HTTPException:
    """An `HTTPException` whose `detail` is `key` rendered in `locale` - for
    the checks that build their own error rather than catching a
    `DomainError` (e.g. "not a member of this room")."""
    return HTTPException(status_code, translate(key, locale, **params))


def translated_error(status_code: int, exc: DomainError, locale: str) -> HTTPException:
    """An `HTTPException` for a caught `DomainError`, translated from its
    `key`/`params` rather than from `str(exc)`."""
    return HTTPException(status_code, translate(exc.key, locale, **exc.params))


def _without_non_finite(value: Any) -> Any:
    """`value` with every NaN and infinity as text, which JSON has no number
    for."""
    if isinstance(value, float) and not math.isfinite(value):
        return str(value)
    if isinstance(value, dict):
        return {name: _without_non_finite(item) for name, item in value.items()}
    if isinstance(value, list):
        return [_without_non_finite(item) for item in value]
    return value


async def refused_request(_: Request, exc: RequestValidationError) -> JSONResponse:
    """The 422 for a request that fails its Pydantic model, as FastAPI
    answers it (each error with the `input` it refused). FastAPI's own
    handler fails with a 500 when that input holds a NaN or an infinity,
    which Python's JSON parser accepts in a body (ticket #519)."""
    return JSONResponse(
        {"detail": _without_non_finite(jsonable_encoder(exc.errors()))},
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
    )
