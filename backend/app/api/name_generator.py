"""Random names for a Document being written (ticket #494, D-55, FR-D18):
Faker's names of a chosen culture, for any member of the Room. Nothing is
stored or logged beyond the access log, and no third party is called."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status
from pydantic import BaseModel

from app.api.access import require_membership
from app.api.errors import translated_error
from app.auth.dependencies import CurrentUserDep, TokenUserDep
from app.db.session import SessionDep
from app.domain.name_generator import Gender, NameGeneratorError, Throttle, generate
from app.i18n.dependencies import LocaleDep

router = APIRouter(tags=["name-generator"])

# One per process, shared by every request (as for the image search).
throttle = Throttle()

# Longer than any culture id; anything past it is refused before the lookup.
MAX_CULTURE_LENGTH = 40


class GeneratedNamesResponse(BaseModel):
    """A batch of distinct names, in the order they were drawn."""

    names: list[str]


@router.get("/rooms/{room_id}/name-generator")
async def generate_names(
    room_id: uuid.UUID,
    current_user: CurrentUserDep,
    caller: TokenUserDep,
    session: SessionDep,
    locale: LocaleDep,
    culture: Annotated[str, Query(max_length=MAX_CULTURE_LENGTH)],
    gender: Gender = Gender.ANY,
    full: bool = True,
    latin: bool = True,
) -> GeneratedNamesResponse:
    """Six random names of `culture` (one of the closed list of
    `app/domain/name_generator.py`) for a member of the Room: 403 for anyone
    else. `gender` is `any`, `female` or `male`; `full` adds the surname;
    `latin` asks for Latin letters where a culture has both scripts and is
    ignored elsewhere. 422 for an unknown culture or gender, 429 past 60
    batches a minute per user. In "View as" the route runs as the viewed
    member, but the batches count against the Master who sends them."""
    requester_id = uuid.UUID(current_user.id)
    await require_membership(session, room_id, requester_id, locale)
    try:
        throttle.check(uuid.UUID(caller.id))
    except NameGeneratorError as exc:
        raise translated_error(status.HTTP_429_TOO_MANY_REQUESTS, exc, locale) from exc
    try:
        names = generate(culture, gender, full=full, latin=latin)
    except NameGeneratorError as exc:
        raise translated_error(status.HTTP_422_UNPROCESSABLE_CONTENT, exc, locale) from exc
    return GeneratedNamesResponse(names=names)
