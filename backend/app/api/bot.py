"""Read-only API for apps and bots (ticket 89), for a personal API key
(`app/auth/api_keys.py`): who the key belongs to, their Rooms, a Room's Tags
and its Documents as cards. The key reads as its owner: in each Room it sees
exactly what they see with their role there (Invariant 1, the same filter as
`GET /rooms/{id}/documents`). No Notes, Comments or files, and no writes.

Elder Bot uses it to put a Document card on a stream."""

import uuid
from collections.abc import Mapping, Sequence

from fastapi import APIRouter, Query, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.access import get_visible_document, get_visible_images_for_documents, visible_documents
from app.api.errors import http_error
from app.api.image_uploads import ImageResponse, image_responses, sign_images
from app.api.rooms import sign_room_images
from app.auth.api_keys import KeyUserDep
from app.db import documents_repo, rooms_repo, tags_repo, users_repo
from app.db.session import SessionDep
from app.domain.bot_cards import MAX_QUERY_LENGTH, fold, plain_description, search_documents
from app.domain.models import Document, DocumentVisibility, Membership, RoomRole, Tag
from app.domain.sorting import natural_key
from app.i18n.dependencies import LocaleDep

router = APIRouter(prefix="/bot/v1", tags=["bot"])

MAX_PAGE = 100


class BotMeResponse(BaseModel):
    """The key's owner, so the app can show whose account it is linked to."""

    id: uuid.UUID
    display_name: str | None


class BotRoomResponse(BaseModel):
    """One of the owner's Rooms, with their role in it."""

    id: uuid.UUID
    name: str
    image_url: str | None
    role: RoomRole


class BotTagResponse(BaseModel):
    """A Tag of the Room; `main` for the Room's Main Tags (spec 11)."""

    id: uuid.UUID
    name: str
    category: str | None
    main: bool


class BotDocumentCard(BaseModel):
    """A Document as the card of the Room's Documents page shows it:
    `visibility` lets the app mark one the Players can't all see."""

    id: uuid.UUID
    room_id: uuid.UUID
    name: str
    subtitle: str | None
    visibility: DocumentVisibility
    tags: list[BotTagResponse]
    description: str
    description_truncated: bool
    played_by: str | None
    images: list[ImageResponse]


class BotDocumentPage(BaseModel):
    """One page of a Room's cards and how many match in all."""

    total: int
    items: list[BotDocumentCard]


def _tag_response(tag: Tag) -> BotTagResponse:
    return BotTagResponse(
        id=tag.id, name=tag.name, category=tag.category, main=tag.main_position is not None
    )


async def _membership(
    session: AsyncSession, room_id: uuid.UUID, user_id: uuid.UUID, locale: str
) -> Membership:
    """The owner's Membership, or 404: a Room they're not in doesn't exist
    for the key."""
    membership = await rooms_repo.get_membership(session, room_id, user_id)
    if membership is None:
        raise http_error(status.HTTP_404_NOT_FOUND, "errors.room.notFound", locale)
    return membership


async def _cards(
    session: AsyncSession,
    documents: Sequence[Document],
    viewer: Membership,
    tag_ids: Mapping[uuid.UUID, list[uuid.UUID]],
    tags: Mapping[uuid.UUID, Tag],
) -> list[BotDocumentCard]:
    """Cards for Documents the viewer is known to see, in a fixed number of
    queries: images (filtered for the viewer) and the players' names."""
    ids = [document.id for document in documents]
    images = await get_visible_images_for_documents(session, ids, viewer)
    urls = await sign_images(image for found in images.values() for image in found)
    players = {d.played_by for d in documents if d.played_by is not None}
    profiles = await users_repo.get_profiles(session, players)
    cards = []
    for document in documents:
        description = plain_description(document.description)
        own_tags = sorted(
            (tags[tag_id] for tag_id in tag_ids.get(document.id, []) if tag_id in tags),
            key=lambda tag: (tag.main_position is None, natural_key(fold(tag.name))),
        )
        cards.append(
            BotDocumentCard(
                id=document.id,
                room_id=document.room_id,
                name=document.name,
                subtitle=document.subtitle,
                visibility=document.visibility,
                tags=[_tag_response(tag) for tag in own_tags],
                description=description.text,
                description_truncated=description.truncated,
                played_by=(
                    profiles[document.played_by].display_name
                    if document.played_by is not None
                    else None
                ),
                images=image_responses(images.get(document.id, []), urls),
            )
        )
    return cards


@router.get("/me")
async def get_me(user_id: KeyUserDep, session: SessionDep) -> BotMeResponse:
    """The key's owner: id and display name (None if they never set one)."""
    profile = (await users_repo.get_profiles(session, [user_id]))[user_id]
    return BotMeResponse(id=user_id, display_name=profile.display_name)


@router.get("/rooms")
async def list_rooms(user_id: KeyUserDep, session: SessionDep) -> list[BotRoomResponse]:
    """The owner's Rooms by name, with their role in each."""
    rows = await rooms_repo.list_rooms_for_user(session, user_id)
    image_urls = await sign_room_images(room for room, _ in rows)
    return [
        BotRoomResponse(
            id=room.id,
            name=room.name,
            image_url=image_urls.get(room.image_path) if room.image_path else None,
            role=membership.role,
        )
        for room, membership in sorted(rows, key=lambda row: natural_key(fold(row[0].name)))
    ]


@router.get("/rooms/{room_id}/tags")
async def list_room_tags(
    room_id: uuid.UUID, user_id: KeyUserDep, session: SessionDep, locale: LocaleDep
) -> list[BotTagResponse]:
    """Every Tag of the Room (Tags are seen by every member), by name."""
    await _membership(session, room_id, user_id, locale)
    tags = await tags_repo.list_tags(session, room_id)
    return [_tag_response(tag) for tag in sorted(tags, key=lambda tag: natural_key(fold(tag.name)))]


@router.get("/rooms/{room_id}/documents")
async def list_room_documents(
    room_id: uuid.UUID,
    user_id: KeyUserDep,
    session: SessionDep,
    locale: LocaleDep,
    q: str | None = Query(default=None, max_length=MAX_QUERY_LENGTH),
    tag: uuid.UUID | None = None,
    limit: int = Query(default=50, ge=1, le=MAX_PAGE),
    offset: int = Query(default=0, ge=0),
) -> BotDocumentPage:
    """The Documents the owner sees in the Room, as cards: `q` searches name
    and subtitle (names starting with it first), `tag` keeps one Tag's."""
    viewer = await _membership(session, room_id, user_id, locale)
    documents = await visible_documents(
        session, await documents_repo.list_documents_for_room(session, room_id), viewer
    )
    tag_ids = await documents_repo.list_tag_ids_for_documents(session, [d.id for d in documents])
    if tag is not None:
        documents = [d for d in documents if tag in tag_ids.get(d.id, [])]
    found = search_documents(documents, q)
    page = found[offset : offset + limit]
    tags = {t.id: t for t in await tags_repo.list_tags(session, room_id)}
    return BotDocumentPage(
        total=len(found), items=await _cards(session, page, viewer, tag_ids, tags)
    )


@router.get("/rooms/{room_id}/documents/{document_id}")
async def get_room_document(
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    user_id: KeyUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> BotDocumentCard:
    """One Document's card; 404 when the owner can't see it (VR-07)."""
    viewer = await _membership(session, room_id, user_id, locale)
    document, _, _ = await get_visible_document(
        session, room_id, document_id, user_id, viewer.role, locale
    )
    tag_ids = await documents_repo.list_tag_ids_for_documents(session, [document.id])
    tags = {t.id: t for t in await tags_repo.list_tags(session, room_id)}
    return (await _cards(session, [document], viewer, tag_ids, tags))[0]
