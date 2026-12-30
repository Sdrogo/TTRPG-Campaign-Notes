"""Bookmarks and the Master's spotlight (ticket #450, D-54, FR-D17, UC-38).

Each member keeps their own bookmarks of a Room's Documents and of its free
and geographic maps (ticket #467), in their own
groups or in none, plus the fixed "Spotlighted by the Master" group. They are
private: every route acts on the caller's own bookmarks, and no route shows
one member's bookmarks to another, the Master included (AC5, AC10).

A bookmark of a Document or map the caller can't see now is never returned,
counted or accepted as an argument (Invariant 1, VR-07): it answers like one
that doesn't exist, and stays stored for when they see it again."""

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Header, status
from pydantic import BaseModel, model_validator
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.access import (
    get_visible_document,
    get_visible_images_for_documents,
    require_membership,
)
from app.api.errors import http_error, translated_error
from app.api.image_uploads import sign_images, small_image_url
from app.api.relationship_maps import get_visible_map
from app.api.validation import UniqueIds
from app.auth.dependencies import VIEW_AS_HEADER, CurrentUserDep
from app.db import (
    bookmarks_repo,
    documents_repo,
    reads_repo,
    relationship_maps_repo,
    rooms_repo,
)
from app.db.session import SessionDep
from app.domain.bookmarks import (
    UNGROUPED,
    Bookmark,
    BookmarkGroup,
    BookmarkLimitError,
    GroupLimitError,
    GroupNameError,
    GroupOrderError,
    NotSpotlightedError,
    OnlyMasterSpotlightsError,
    Place,
    SpotlightTargetError,
    Target,
    clean_group_name,
    end_position,
    ensure_can_add,
    ensure_can_add_group,
    ensure_can_spotlight,
    ensure_place_allowed,
    group_order,
    in_display_order,
    is_new,
    map_spotlight_audit_entry,
    move_into,
    place_of,
    spotlight_audit_entry,
    spotlight_targets,
    target_of,
    top_position,
    visible_bookmarks,
)
from app.domain.errors import DomainError
from app.domain.models import AuditLogEntry, Membership, RoomRole
from app.domain.relationship_maps import MapKind, RelationshipMap
from app.i18n.dependencies import LocaleDep
from app.realtime.audience import CHANGED, document_audience, map_audience, push
from app.realtime.broker import BOOKMARKS, Event

router = APIRouter(prefix="/rooms/{room_id}", tags=["bookmarks"])

# Present when the Master views the Room as a member (spec 22b): bookmarks
# stay private, so the list then shows nothing (ticket #450, "not in scope").
ViewAsHeader = Annotated[str | None, Header(alias=VIEW_AS_HEADER, include_in_schema=False)]


class BookmarkResponse(BaseModel):
    """A bookmark as its member sees it, with what the row of the list shows
    of its Document: name, subtitle, Tags and its favourite image (only when
    the member sees that image); or of its map (`map_id` set, `document_id`
    null, #467): name and `map_kind`, with no subtitle, Tags or image.
    `in_spotlight` places it in the "Spotlighted by the Master" group, else
    `group_id` (None: no group). `is_new`: spotlighted and the Document not
    opened since (the design's dot; never for a map)."""

    id: uuid.UUID
    document_id: uuid.UUID | None
    map_id: uuid.UUID | None = None
    map_kind: MapKind | None = None
    group_id: uuid.UUID | None
    in_spotlight: bool
    is_new: bool
    name: str
    subtitle: str | None
    tag_ids: list[uuid.UUID]
    image_url: str | None


class BookmarkGroupResponse(BaseModel):
    """One of the member's groups."""

    id: uuid.UUID
    name: str


class BookmarksResponse(BaseModel):
    """The member's list: their groups in order, and the bookmarks they see
    in display order (spotlight group, then each group, then no group). No
    position or count is given: the order is the list's, so nothing hints at
    a hidden bookmark (AC12)."""

    groups: list[BookmarkGroupResponse]
    bookmarks: list[BookmarkResponse]


class AddBookmarkRequest(BaseModel):
    """The Document or the map (#467) to bookmark, exactly one of the two, at
    the end of a group (or of no group)."""

    document_id: uuid.UUID | None = None
    map_id: uuid.UUID | None = None
    group_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _one_target(self) -> "AddBookmarkRequest":
        if (self.document_id is None) == (self.map_id is None):
            raise ValueError("give either document_id or map_id")
        return self


class MoveBookmarkRequest(BaseModel):
    """Where the bookmark goes: the spotlight group (`in_spotlight`, only for
    one already there), a group, or no group (both empty); just before
    `before_id`, a bookmark of that place, or last when null."""

    group_id: uuid.UUID | None = None
    in_spotlight: bool = False
    before_id: uuid.UUID | None = None


class GroupRequest(BaseModel):
    """A group's name."""

    name: str


class GroupOrderRequest(BaseModel):
    """Every group of the member, once, in the new order."""

    ids: UniqueIds


class SpotlightRequest(BaseModel):
    """The Players to spotlight the Document or map for; null is every
    Player."""

    user_ids: UniqueIds | None = None


class SpotlightResponse(BaseModel):
    """The Players the spotlight was for."""

    user_ids: list[uuid.UUID]


class SpotlightPlayer(BaseModel):
    """A Player of the Room, and whether they see the Document now: one who
    doesn't gets the spotlight once they do (AC15). For a map's spotlight
    (#467) `sees_document` says whether they see the map, so the dialog
    reads both alike."""

    user_id: uuid.UUID
    sees_document: bool


class SpotlightPlayersResponse(BaseModel):
    """The Players the Master can spotlight the Document or map for."""

    players: list[SpotlightPlayer]


_STATUS = {
    BookmarkLimitError: status.HTTP_409_CONFLICT,
    GroupLimitError: status.HTTP_409_CONFLICT,
    GroupNameError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    GroupOrderError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    NotSpotlightedError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    OnlyMasterSpotlightsError: status.HTTP_403_FORBIDDEN,
    SpotlightTargetError: status.HTTP_422_UNPROCESSABLE_CONTENT,
}


def _fail(exc: DomainError, locale: str) -> Exception:
    """The HTTP error for a bookmark rule broken."""
    return translated_error(_STATUS[type(exc)], exc, locale)


class _Shown:
    """The member's bookmarks and groups as stored, the bookmarks among them
    they see now, and the maps of those (their rows show their name and
    kind)."""

    def __init__(
        self,
        stored: list[Bookmark],
        groups: list[BookmarkGroup],
        visible: list[Bookmark],
        maps: dict[uuid.UUID, RelationshipMap],
    ) -> None:
        self.stored = stored
        self.groups = groups
        self.visible = visible
        self.visible_ids = {bookmark.id for bookmark in visible}
        visible_map_ids = {b.map_id for b in visible if b.map_id is not None}
        self.maps = {map_id: m for map_id, m in maps.items() if map_id in visible_map_ids}

    def has(self, target: Target) -> bool:
        """Whether the member already bookmarks it, hidden or not."""
        return any(target_of(b) == target for b in self.stored)

    def in_place(self, place: Place) -> list[Bookmark]:
        """Every stored bookmark of a place, hidden ones included."""
        return [b for b in self.stored if place_of(b) == place]

    def group(self, group_id: uuid.UUID) -> BookmarkGroup | None:
        """The member's group with this id, if any."""
        return next((g for g in self.groups if g.id == group_id), None)


async def _read(session: AsyncSession, member: Membership) -> _Shown:
    """Reads the member's bookmarks and groups, and filters the bookmarks
    through the Document and map visibility filters (Invariant 1)."""
    stored = await bookmarks_repo.list_bookmarks(session, member.room_id, member.user_id)
    groups = await bookmarks_repo.list_groups(session, member.room_id, member.user_id)
    document_ids = list({b.document_id for b in stored if b.document_id is not None})
    documents = {d.id: d for d in await documents_repo.get_documents_by_ids(session, document_ids)}
    owners = await documents_repo.list_owner_ids_for_documents(session, document_ids)
    grants = await documents_repo.list_selective_grant_ids_for_documents(session, document_ids)
    map_ids = list({b.map_id for b in stored if b.map_id is not None})
    maps = {m.id: m for m in await relationship_maps_repo.get_maps_by_ids(session, map_ids)}
    map_grants = await relationship_maps_repo.list_grants_for_maps(session, map_ids)
    visible = visible_bookmarks(
        stored, documents, owners, grants, member.user_id, member.role, maps, map_grants
    )
    return _Shown(stored, groups, visible, maps)


def _map_row(bookmark: Bookmark, relationship_map: RelationshipMap) -> BookmarkResponse:
    """The row of a map's bookmark: the map's name and kind (#467)."""
    return BookmarkResponse(
        id=bookmark.id,
        document_id=None,
        map_id=relationship_map.id,
        map_kind=relationship_map.kind,
        group_id=bookmark.group_id,
        in_spotlight=bookmark.spotlight,
        is_new=is_new(bookmark, None),
        name=relationship_map.name,
        subtitle=None,
        tag_ids=[],
        image_url=None,
    )


async def _respond(session: AsyncSession, member: Membership, shown: _Shown) -> BookmarksResponse:
    """The list for the member. Names, Tags, images and visits are read only
    for the Documents and maps that passed the filter."""
    ordered = in_display_order(shown.visible, shown.groups)
    ids = [bookmark.document_id for bookmark in ordered if bookmark.document_id is not None]
    documents = {d.id: d for d in await documents_repo.get_documents_by_ids(session, ids)}
    tags = await documents_repo.list_tag_ids_for_documents(session, ids)
    images = await get_visible_images_for_documents(session, ids, member)
    favorites = {
        document_id: favorite
        for document_id, document_images in images.items()
        if (favorite := next((i for i in document_images if i.is_favorite), None)) is not None
    }
    urls = await sign_images(favorites.values())
    last_read = await reads_repo.list_last_read_for_documents(session, member.user_id, ids)

    def row(bookmark: Bookmark) -> BookmarkResponse:
        if bookmark.map_id is not None:
            return _map_row(bookmark, shown.maps[bookmark.map_id])
        document_id = bookmark.document_id
        assert document_id is not None  # One of the two, by the table's check.
        favorite = favorites.get(document_id)
        return BookmarkResponse(
            id=bookmark.id,
            document_id=document_id,
            group_id=bookmark.group_id,
            in_spotlight=bookmark.spotlight,
            is_new=is_new(bookmark, last_read.get(document_id)),
            name=documents[document_id].name,
            subtitle=documents[document_id].subtitle,
            tag_ids=tags.get(document_id, []),
            image_url=small_image_url(favorite, urls) if favorite is not None else None,
        )

    return BookmarksResponse(
        groups=[BookmarkGroupResponse(id=g.id, name=g.name) for g in shown.groups],
        bookmarks=[row(bookmark) for bookmark in ordered],
    )


async def _locked_member(
    session: AsyncSession, room_id: uuid.UUID, user_id: str, locale: str
) -> Membership:
    """The caller's Membership, locked so their bookmark writes run one at a
    time (the limit, the positions); 403 when they aren't a member."""
    member = await require_membership(session, room_id, uuid.UUID(user_id), locale)
    if not await bookmarks_repo.lock_members(session, room_id, [member.user_id]):
        raise http_error(status.HTTP_403_FORBIDDEN, "errors.room.notAMember", locale)
    return member


def _changed(session: AsyncSession, member: Membership) -> None:
    """Tells the member's other tabs and devices to read their list again."""
    push(session, member.room_id, Event(None, CHANGED, None, BOOKMARKS), [member.user_id])


def _visible_bookmark(shown: _Shown, bookmark_id: uuid.UUID, locale: str) -> Bookmark:
    """One of the member's bookmarks they see; 404 otherwise, hidden ones
    included (VR-07)."""
    bookmark = next((b for b in shown.visible if b.id == bookmark_id), None)
    if bookmark is None:
        raise http_error(status.HTTP_404_NOT_FOUND, "errors.bookmark.notFound", locale)
    return bookmark


def _target_place(shown: _Shown, group_id: uuid.UUID | None, spotlight: bool, locale: str) -> Place:
    """The place a request names; 404 for a group that isn't the member's,
    422 for a group together with the spotlight group."""
    if group_id is not None:
        if spotlight:
            raise http_error(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "errors.bookmark.onePlace", locale
            )
        if shown.group(group_id) is None:
            raise http_error(status.HTTP_404_NOT_FOUND, "errors.bookmark.groupNotFound", locale)
    return Place(group_id, spotlight)


@router.get("/bookmarks")
async def list_bookmarks(
    room_id: uuid.UUID,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
    view_as: ViewAsHeader = None,
) -> BookmarksResponse:
    """The caller's bookmarks and groups in the Room (FR-D17): only those
    whose Document they see now (AC12, VR-07); the others stay stored and
    come back when they see it (AC13, AC14). While the Master views the Room
    as a member (spec 22b) the list is empty: bookmarks are private, so the
    preview never shows that member's (AC10)."""
    member = await require_membership(session, room_id, uuid.UUID(current_user.id), locale)
    if view_as is not None:
        return BookmarksResponse(groups=[], bookmarks=[])
    return await _respond(session, member, await _read(session, member))


@router.post("/bookmarks", status_code=status.HTTP_201_CREATED)
async def add_bookmark(
    room_id: uuid.UUID,
    body: AddBookmarkRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> BookmarksResponse:
    """Bookmarks a Document or a free or geographic map the caller sees (404
    otherwise, VR-07; a mention map or another Room's map too, #467 AC3,
    AC6), last in the group named or in no group (AC1). One already
    bookmarked stays where it is, so a repeated click changes nothing. 409
    beyond 200 bookmarks, Documents and maps together, counting only those
    the caller sees (#467 AC7). 422 unless exactly one of `document_id` and
    `map_id` is given."""
    member = await _locked_member(session, room_id, current_user.id, locale)
    if body.map_id is not None:
        await get_visible_map(session, room_id, body.map_id, member, locale)
    else:
        assert body.document_id is not None  # The request's own check.
        await get_visible_document(
            session, room_id, body.document_id, member.user_id, member.role, locale
        )
    target = Target(body.document_id, body.map_id)
    shown = await _read(session, member)
    place = _target_place(shown, body.group_id, False, locale)
    if not shown.has(target):
        try:
            ensure_can_add(len(shown.visible))
        except BookmarkLimitError as exc:
            raise _fail(exc, locale) from exc
        await bookmarks_repo.insert_bookmark(
            session,
            Bookmark(
                id=uuid.uuid4(),
                room_id=room_id,
                user_id=member.user_id,
                document_id=target.document_id,
                map_id=target.map_id,
                group_id=place.group_id,
                spotlight=False,
                position=end_position(shown.in_place(place)),
                spotlighted_at=None,
                created_at=datetime.now(UTC),
            ),
        )
        _changed(session, member)
        shown = await _read(session, member)
    return await _respond(session, member, shown)


@router.patch("/bookmarks/{bookmark_id}")
async def move_bookmark(
    room_id: uuid.UUID,
    bookmark_id: uuid.UUID,
    body: MoveBookmarkRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> BookmarksResponse:
    """Moves one of the caller's bookmarks (AC3, AC4, AC8): into a group, out
    of every group, or inside its place, just before `before_id` (a bookmark
    they see in that place, 422 otherwise) or last. Into the spotlight group
    only from inside it (422). Bookmarks they can't see keep their order."""
    member = await _locked_member(session, room_id, current_user.id, locale)
    shown = await _read(session, member)
    bookmark = _visible_bookmark(shown, bookmark_id, locale)
    place = _target_place(shown, body.group_id, body.in_spotlight, locale)
    try:
        ensure_place_allowed(bookmark, place)
    except NotSpotlightedError as exc:
        raise _fail(exc, locale) from exc
    in_place = shown.in_place(place)
    if body.before_id is not None and (
        body.before_id == bookmark.id
        or body.before_id not in shown.visible_ids
        or all(b.id != body.before_id for b in in_place)
    ):
        raise http_error(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "errors.bookmark.unknownBefore", locale
        )
    await bookmarks_repo.place_bookmarks(
        session, place, move_into(in_place, bookmark, body.before_id)
    )
    _changed(session, member)
    return await _respond(session, member, await _read(session, member))


@router.delete("/bookmarks/{bookmark_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_bookmark(
    room_id: uuid.UUID,
    bookmark_id: uuid.UUID,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> None:
    """Removes one of the caller's bookmarks (AC1, AC8): a spotlighted one
    too, without the Master knowing (AC10). 404 for one they don't have or
    can't see."""
    member = await _locked_member(session, room_id, current_user.id, locale)
    bookmark = _visible_bookmark(await _read(session, member), bookmark_id, locale)
    await bookmarks_repo.delete_bookmark(session, bookmark.id)
    _changed(session, member)


@router.post("/bookmarks/groups", status_code=status.HTTP_201_CREATED)
async def create_group(
    room_id: uuid.UUID,
    body: GroupRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> BookmarksResponse:
    """A new, empty group, after the caller's others (AC4). 422 for a blank
    name or one over 60 characters; 409 beyond 50 groups."""
    member = await _locked_member(session, room_id, current_user.id, locale)
    shown = await _read(session, member)
    try:
        name = clean_group_name(body.name)
        ensure_can_add_group(len(shown.groups))
    except (GroupNameError, GroupLimitError) as exc:
        raise _fail(exc, locale) from exc
    position = max((g.position for g in shown.groups), default=-1) + 1
    await bookmarks_repo.insert_group(
        session,
        BookmarkGroup(
            id=uuid.uuid4(),
            room_id=room_id,
            user_id=member.user_id,
            name=name,
            position=position,
        ),
    )
    _changed(session, member)
    return await _respond(session, member, await _read(session, member))


@router.put("/bookmarks/groups/order")
async def order_groups(
    room_id: uuid.UUID,
    body: GroupOrderRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> BookmarksResponse:
    """Reorders the caller's groups (AC4): `ids` names each of them once
    (422 otherwise). The spotlight group always comes first."""
    member = await _locked_member(session, room_id, current_user.id, locale)
    shown = await _read(session, member)
    try:
        positions = group_order(shown.groups, body.ids)
    except GroupOrderError as exc:
        raise _fail(exc, locale) from exc
    await bookmarks_repo.order_groups(session, positions)
    _changed(session, member)
    return await _respond(session, member, await _read(session, member))


@router.patch("/bookmarks/groups/{group_id}")
async def rename_group(
    room_id: uuid.UUID,
    group_id: uuid.UUID,
    body: GroupRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> BookmarksResponse:
    """Renames one of the caller's groups (AC4); 404 for a group that isn't
    theirs. The spotlight group has no id, so it can't be renamed (D-54)."""
    member = await _locked_member(session, room_id, current_user.id, locale)
    shown = await _read(session, member)
    _target_place(shown, group_id, False, locale)
    try:
        name = clean_group_name(body.name)
    except GroupNameError as exc:
        raise _fail(exc, locale) from exc
    await bookmarks_repo.rename_group(session, group_id, name)
    _changed(session, member)
    return await _respond(session, member, await _read(session, member))


@router.delete("/bookmarks/groups/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_group(
    room_id: uuid.UUID,
    group_id: uuid.UUID,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> None:
    """Deletes one of the caller's groups (AC4); its bookmarks, hidden ones
    included, stay and move to the end of those in no group, in their
    order. 404 for a group that isn't theirs."""
    member = await _locked_member(session, room_id, current_user.id, locale)
    shown = await _read(session, member)
    place = _target_place(shown, group_id, False, locale)
    ungrouped = shown.in_place(UNGROUPED)
    start = end_position(ungrouped)
    leaving = in_display_order(shown.in_place(place), [])
    await bookmarks_repo.place_bookmarks(
        session, UNGROUPED, [(b.id, start + offset) for offset, b in enumerate(leaving)]
    )
    await bookmarks_repo.delete_group(session, group_id)
    _changed(session, member)


async def _master(
    session: AsyncSession, room_id: uuid.UUID, user_id: str, locale: str
) -> Membership:
    """The caller's Membership; 403 unless they are a Master (AC6), checked
    before anything else is read (Invariant 6)."""
    member = await require_membership(session, room_id, uuid.UUID(user_id), locale)
    try:
        ensure_can_spotlight(member)
    except OnlyMasterSpotlightsError as exc:
        raise _fail(exc, locale) from exc
    return member


def _players(members: list[Membership], readers: set[uuid.UUID]) -> SpotlightPlayersResponse:
    """Every Player of the Room and whether they are among `readers`."""
    return SpotlightPlayersResponse(
        players=[
            SpotlightPlayer(user_id=m.user_id, sees_document=m.user_id in readers)
            for m in sorted(members, key=lambda m: str(m.user_id))
            if m.role == RoomRole.PLAYER
        ]
    )


async def _spotlight(
    session: AsyncSession,
    member: Membership,
    targets: list[uuid.UUID],
    target: Target,
    readers: set[uuid.UUID],
    audit: AuditLogEntry,
    locale: str,
) -> SpotlightResponse:
    """Puts the Document or map on top of each target's spotlight group,
    unless they already bookmark it, and writes the AuditLog row in the same
    transaction (Invariant 7). Only `readers`, who see it now, hear of it."""
    room_id = member.room_id
    present = await bookmarks_repo.lock_members(session, room_id, targets)
    if set(targets) != present:  # A target left meanwhile.
        raise _fail(SpotlightTargetError("errors.bookmark.spotlightTargets"), locale)
    already = await bookmarks_repo.users_with_bookmark(session, target, targets)
    tops = await bookmarks_repo.spotlight_tops(session, room_id, targets)
    adding = [user_id for user_id in targets if user_id not in already]
    await bookmarks_repo.insert_spotlights(
        session,
        room_id,
        target,
        {user_id: top_position(tops.get(user_id)) for user_id in adding},
        datetime.now(UTC),
    )
    await rooms_repo.insert_audit_log(session, audit)
    # Only those who see it hear of it now: for the others an event with
    # nothing new in their list would hint at something hidden.
    push(session, room_id, Event(None, CHANGED, None, BOOKMARKS), set(adding) & readers)
    return SpotlightResponse(user_ids=targets)


def _targets(
    members: list[Membership], member: Membership, body: SpotlightRequest, locale: str
) -> list[uuid.UUID]:
    """The Players the spotlight reaches; 422 for one who isn't a Player."""
    try:
        return spotlight_targets(members, member, body.user_ids)
    except SpotlightTargetError as exc:
        raise _fail(exc, locale) from exc


@router.get("/documents/{document_id}/spotlight")
async def spotlight_players(
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> SpotlightPlayersResponse:
    """For the Master's spotlight dialog (UC-38): every Player of the Room
    and whether they see the Document now. 403 for a Player (AC6), 404 for
    a Document not in the Room. Says nothing of their bookmarks (AC10)."""
    member = await _master(session, room_id, current_user.id, locale)
    document, _, _ = await get_visible_document(
        session, room_id, document_id, member.user_id, member.role, locale
    )
    members = await rooms_repo.list_memberships(session, room_id)
    return _players(members, await document_audience(session, document))


@router.post("/documents/{document_id}/spotlight")
async def spotlight_document(
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    body: SpotlightRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> SpotlightResponse:
    """A Master puts the Document in the spotlight for some Players, or every
    Player when `user_ids` is null (UC-38, AC6). Each target who doesn't
    bookmark it gets it on top of their "Spotlighted by the Master" group,
    again if they had removed it (AC9); one who already does keeps it where
    it is (AC7). A Player who can't see the Document yet gets it once they
    do (AC15). Audited (AC11). 403 for a Player; 422 for a target who isn't
    a Player of the Room; 404 for a Document not in the Room."""
    member = await _master(session, room_id, current_user.id, locale)
    members = await rooms_repo.list_memberships(session, room_id)
    targets = _targets(members, member, body, locale)
    document, _, _ = await get_visible_document(
        session, room_id, document_id, member.user_id, member.role, locale
    )
    return await _spotlight(
        session,
        member,
        targets,
        Target(document_id=document_id),
        await document_audience(session, document),
        spotlight_audit_entry(room_id, member.user_id, document_id, targets),
        locale,
    )


@router.get("/maps/{map_id}/spotlight")
async def map_spotlight_players(
    room_id: uuid.UUID,
    map_id: uuid.UUID,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> SpotlightPlayersResponse:
    """The Document route's twin for a free or geographic map (#467 AC4):
    every Player and whether they see the map now (`sees_document`). 403
    for a Player, 404 for a map not in the Room or a mention map."""
    member = await _master(session, room_id, current_user.id, locale)
    relationship_map, grants = await get_visible_map(session, room_id, map_id, member, locale)
    members = await rooms_repo.list_memberships(session, room_id)
    return _players(members, await map_audience(session, relationship_map, grants))


@router.post("/maps/{map_id}/spotlight")
async def spotlight_map(
    room_id: uuid.UUID,
    map_id: uuid.UUID,
    body: SpotlightRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> SpotlightResponse:
    """A Master puts a free or geographic map in the spotlight (#467 AC4),
    with the Document route's rules: on top of each target's spotlight group
    unless they already bookmark it, waiting for a Player who can't see it
    yet, audited in the same transaction. 403 for a Player; 422 for a target
    who isn't a Player of the Room; 404 for a map not in the Room or a
    mention map."""
    member = await _master(session, room_id, current_user.id, locale)
    members = await rooms_repo.list_memberships(session, room_id)
    targets = _targets(members, member, body, locale)
    relationship_map, grants = await get_visible_map(session, room_id, map_id, member, locale)
    return await _spotlight(
        session,
        member,
        targets,
        Target(map_id=map_id),
        await map_audience(session, relationship_map, grants),
        map_spotlight_audit_entry(room_id, member.user_id, map_id, targets),
        locale,
    )
