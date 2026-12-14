"""Document bookmarks (ticket 90): each member's personal, ordered list of
Documents in a Room, with groups, and the Master's "In evidenza" (Decision
12). Every route acts on the caller's own bookmarks in a Room they belong to.
A bookmark on a Document the member can't see now is left out of every
answer and kept, so it comes back when the Document is shown again
(Decision 2, Invariant 1). Bookmarks are not Room content: no AuditLog, no
export, no push (Decisions 10, 11). Every change answers with the whole
list, so the client replaces its copy."""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.access import (
    get_visible_document,
    get_visible_images_for_documents,
    require_membership,
    visible_documents,
)
from app.api.errors import http_error, translated_error
from app.api.image_uploads import sign_images
from app.auth.dependencies import CurrentUserDep, SignedInUserDep
from app.db import bookmarks_repo, documents_repo, rooms_repo
from app.db.session import SessionDep
from app.domain.bookmarks import (
    KEEP,
    AlreadyBookmarkedError,
    Bookmark,
    BookmarkGroup,
    DuplicateGroupNameError,
    GroupKind,
    GroupNameRequiredError,
    GroupNameTooLongError,
    InvalidHighlightTargetError,
    InvalidLayoutError,
    MasterGroupFixedError,
    NotHighlighterError,
    TooManyBookmarksError,
    TooManyGroupsError,
    UnknownGroupError,
    bookmark_left_by_unhighlight,
    ensure_can_highlight,
    highlight_audience,
    plan_group_deletion,
    plan_group_edit,
    plan_highlight,
    plan_layout,
    plan_new_bookmark,
    plan_new_group,
)
from app.domain.errors import DomainError
from app.domain.models import Document, DocumentImage, Membership, RoomRole
from app.domain.relationship_maps import MapColor
from app.domain.visibility import is_document_visible
from app.i18n.dependencies import LocaleDep

router = APIRouter(prefix="/rooms/{room_id}", tags=["bookmarks"])

_CONFLICTS = (
    AlreadyBookmarkedError,
    DuplicateGroupNameError,
    TooManyBookmarksError,
    TooManyGroupsError,
)
_INVALID = (
    GroupNameRequiredError,
    GroupNameTooLongError,
    UnknownGroupError,
    MasterGroupFixedError,
    InvalidLayoutError,
    InvalidHighlightTargetError,
)


class BookmarkDocumentResponse(BaseModel):
    """What the panel shows of a bookmarked Document the member sees: its
    name, subtitle, Tags and one thumbnail (the favorite visible image, or
    the first), null when it has none."""

    id: uuid.UUID
    name: str
    subtitle: str | None
    tag_ids: list[uuid.UUID]
    image_url: str | None


class BookmarkResponse(BaseModel):
    """A bookmark, its group (null for "Nessun gruppo") and whether it is a
    "Nuovo" one the Master put in evidence (Decision 12)."""

    id: uuid.UUID
    group_id: uuid.UUID | None
    is_new: bool
    document: BookmarkDocumentResponse


class BookmarkGroupResponse(BaseModel):
    """A group. `kind` 'master' is "In evidenza dal Master", named by the
    client in its language (`name` is empty)."""

    id: uuid.UUID
    name: str
    color: MapColor | None
    collapsed: bool
    kind: GroupKind


class BookmarksResponse(BaseModel):
    """The member's list: groups in order, then bookmarks in order (the
    ungrouped first, then each group's). `read_only` while the Master views
    the Room as a Player (Decision 9)."""

    groups: list[BookmarkGroupResponse]
    bookmarks: list[BookmarkResponse]
    read_only: bool


class AddBookmarkRequest(BaseModel):
    """Bookmarks a Document, at the end of `group_id` or of the ungrouped."""

    document_id: uuid.UUID
    group_id: uuid.UUID | None = None


class CreateGroupRequest(BaseModel):
    """A new group: a name (≤60, unique per member and Room ignoring case)
    and an optional color."""

    name: str = Field(max_length=200)
    color: MapColor | None = None


class UpdateGroupRequest(BaseModel):
    """A partial edit of a group. Sending `color: null` removes the color;
    leaving it out keeps it."""

    name: str | None = Field(default=None, max_length=200)
    color: MapColor | None = None
    collapsed: bool | None = None


class LayoutGroup(BaseModel):
    """One group of the new layout and its visible bookmarks in order."""

    id: uuid.UUID
    bookmark_ids: list[uuid.UUID]


class LayoutRequest(BaseModel):
    """The whole new arrangement: every group in order, and every visible
    bookmark once, in a group or among the ungrouped."""

    groups: list[LayoutGroup]
    ungrouped: list[uuid.UUID]


class HighlightRequest(BaseModel):
    """Who to put the Document in evidence for: `all_players`, or the named
    Players."""

    user_ids: list[uuid.UUID] = []
    all_players: bool = False


class HighlightResponse(BaseModel):
    """For the Master's dialog: the Players the Document is in evidence for,
    and the Players who see it now (the ones who can be picked)."""

    highlighted_user_ids: list[uuid.UUID]
    eligible_user_ids: list[uuid.UUID]


def _error(exc: DomainError, locale: str) -> Exception:
    """409 for a taken name or a cap, 403 for a Player putting in evidence,
    422 for anything else the rules refuse."""
    if isinstance(exc, _CONFLICTS):
        return translated_error(status.HTTP_409_CONFLICT, exc, locale)
    if isinstance(exc, NotHighlighterError):
        return translated_error(status.HTTP_403_FORBIDDEN, exc, locale)
    return translated_error(status.HTTP_422_UNPROCESSABLE_CONTENT, exc, locale)


def _thumbnail(images: Sequence[DocumentImage]) -> DocumentImage | None:
    """The favorite image, or the first one."""
    return next((image for image in images if image.is_favorite), images[0] if images else None)


async def _seen_documents(
    session: AsyncSession, bookmarks: Sequence[Bookmark], viewer: Membership
) -> dict[uuid.UUID, Document]:
    """The bookmarked Documents the viewer sees now, by id (Decision 2)."""
    found = await documents_repo.get_documents_by_ids(
        session, list({b.document_id for b in bookmarks})
    )
    return {d.id: d for d in await visible_documents(session, found, viewer)}


async def _response(
    session: AsyncSession,
    groups: Sequence[BookmarkGroup],
    bookmarks: Sequence[Bookmark],
    viewer: Membership,
    read_only: bool = False,
) -> BookmarksResponse:
    """Serializes a list for `viewer`, leaving out every bookmark on a
    Document they can't see (no placeholder, no count; Decision 2)."""
    seen = await _seen_documents(session, bookmarks, viewer)
    shown = [b for b in bookmarks if b.document_id in seen]
    ids = list({b.document_id for b in shown})
    tags = await documents_repo.list_tag_ids_for_documents(session, ids)
    images = await get_visible_images_for_documents(session, ids, viewer)
    thumbnails = {doc_id: _thumbnail(images.get(doc_id, [])) for doc_id in ids}
    urls = await sign_images(image for image in thumbnails.values() if image is not None)
    group_order = {g.id: index for index, g in enumerate(groups)}
    ordered = sorted(
        shown,
        key=lambda b: (
            -1 if b.group_id is None else group_order.get(b.group_id, len(group_order)),
            b.position,
        ),
    )

    def document(b: Bookmark) -> BookmarkDocumentResponse:
        doc = seen[b.document_id]
        thumb = thumbnails.get(doc.id)
        return BookmarkDocumentResponse(
            id=doc.id,
            name=doc.name,
            subtitle=doc.subtitle,
            tag_ids=sorted(tags.get(doc.id, [])),
            image_url=urls.get(thumb.storage_path) if thumb else None,
        )

    return BookmarksResponse(
        groups=[
            BookmarkGroupResponse(
                id=g.id, name=g.name, color=g.color, collapsed=g.collapsed, kind=g.kind
            )
            for g in groups
        ],
        bookmarks=[
            BookmarkResponse(id=b.id, group_id=b.group_id, is_new=b.is_new, document=document(b))
            for b in ordered
        ],
        read_only=read_only,
    )


async def _own_list(
    session: AsyncSession, membership: Membership
) -> tuple[list[BookmarkGroup], list[Bookmark]]:
    """The member's own groups and bookmarks in the Room."""
    groups = await bookmarks_repo.list_groups(session, membership.room_id, membership.user_id)
    bookmarks = await bookmarks_repo.list_bookmarks(session, membership.room_id, membership.user_id)
    return groups, bookmarks


async def _own_response(session: AsyncSession, membership: Membership) -> BookmarksResponse:
    """The member's own list, read afresh after a change."""
    groups, bookmarks = await _own_list(session, membership)
    return await _response(session, groups, bookmarks, membership)


@router.get("/bookmarks")
async def list_bookmarks(
    room_id: uuid.UUID,
    current_user: CurrentUserDep,
    signed_in: SignedInUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> BookmarksResponse:
    """The requester's bookmarks and groups in the Room, only on Documents
    they see now (Decision 2). While the Master views the Room as a Player
    (spec 22b): the Master's own bookmarks filtered by what that Player sees,
    plus the Player's "In evidenza dal Master" group as they see it, read
    only; the rest of the Player's bookmarks stay private (Decision 9)."""
    viewer = await require_membership(session, room_id, uuid.UUID(current_user.id), locale)
    if current_user.id == signed_in.id:
        return await _own_response(session, viewer)

    master_id = uuid.UUID(signed_in.id)
    groups = [
        g
        for g in await bookmarks_repo.list_groups(session, room_id, master_id)
        if g.kind == GroupKind.CUSTOM
    ]
    bookmarks = await bookmarks_repo.list_bookmarks(session, room_id, master_id)
    player_groups = await bookmarks_repo.list_groups(session, room_id, viewer.user_id)
    master_group = next((g for g in player_groups if g.kind == GroupKind.MASTER), None)
    if master_group is not None:
        groups = [master_group, *groups]
        bookmarks = bookmarks + [
            b
            for b in await bookmarks_repo.list_bookmarks(session, room_id, viewer.user_id)
            if b.group_id == master_group.id
        ]
    return await _response(session, groups, bookmarks, viewer, read_only=True)


@router.post("/bookmarks", status_code=status.HTTP_201_CREATED)
async def add_bookmark(
    room_id: uuid.UUID,
    body: AddBookmarkRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> BookmarksResponse:
    """Bookmarks a Document at the end of the group named (or of the
    ungrouped ones). 404 for a Document the requester can't see, as for one
    that doesn't exist (VR-07); 409 when already bookmarked or past 200
    bookmarks in the Room (counting only the ones they see); 422 for a group
    that isn't theirs."""
    requester_id = uuid.UUID(current_user.id)
    membership = await require_membership(session, room_id, requester_id, locale)
    await get_visible_document(
        session, room_id, body.document_id, requester_id, membership.role, locale
    )
    groups, bookmarks = await _own_list(session, membership)
    seen = await _seen_documents(session, bookmarks, membership)
    try:
        bookmark = plan_new_bookmark(
            uuid.uuid4(),
            room_id,
            requester_id,
            body.document_id,
            body.group_id,
            bookmarks,
            groups,
            sum(1 for b in bookmarks if b.document_id in seen),
            datetime.now(UTC),
        )
    except DomainError as exc:
        raise _error(exc, locale) from exc
    try:
        async with session.begin_nested():
            await bookmarks_repo.insert_bookmark(session, bookmark)
    except IntegrityError as exc:  # pragma: no cover - lost race on the same Document
        raise http_error(
            status.HTTP_409_CONFLICT, "errors.bookmarks.alreadyBookmarked", locale
        ) from exc
    return await _own_response(session, membership)


async def _remove(
    session: AsyncSession, membership: Membership, bookmark: Bookmark | None, locale: str
) -> BookmarksResponse:
    """Deletes one of the member's bookmarks on a Document they see; 404
    otherwise, so a hidden one can't be probed."""
    if bookmark is None:
        raise http_error(status.HTTP_404_NOT_FOUND, "errors.bookmarks.notFound", locale)
    if bookmark.document_id not in await _seen_documents(session, [bookmark], membership):
        raise http_error(status.HTTP_404_NOT_FOUND, "errors.bookmarks.notFound", locale)
    await bookmarks_repo.delete_bookmarks(session, [bookmark.id])
    return await _own_response(session, membership)


@router.delete("/bookmarks/{bookmark_id}")
async def remove_bookmark(
    room_id: uuid.UUID,
    bookmark_id: uuid.UUID,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> BookmarksResponse:
    """Removes one of the requester's bookmarks ("Rimuovi segnalibro",
    "Smetti di seguire"). 404 for another member's bookmark or one on a
    Document they can't see now."""
    membership = await require_membership(session, room_id, uuid.UUID(current_user.id), locale)
    _, bookmarks = await _own_list(session, membership)
    return await _remove(
        session, membership, next((b for b in bookmarks if b.id == bookmark_id), None), locale
    )


@router.delete("/documents/{document_id}/bookmark")
async def remove_document_bookmark(
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> BookmarksResponse:
    """The toggle's "Rimuovi dai segnalibri": removes the requester's
    bookmark on the Document. 404 when there is none or they can't see it."""
    membership = await require_membership(session, room_id, uuid.UUID(current_user.id), locale)
    _, bookmarks = await _own_list(session, membership)
    return await _remove(
        session,
        membership,
        next((b for b in bookmarks if b.document_id == document_id), None),
        locale,
    )


@router.post("/bookmark-groups", status_code=status.HTTP_201_CREATED)
async def create_group(
    room_id: uuid.UUID,
    body: CreateGroupRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> BookmarksResponse:
    """A new group after the requester's others. 409 for a name they already
    use (ignoring case) or past 30 groups; 422 for a blank or too long name."""
    requester_id = uuid.UUID(current_user.id)
    membership = await require_membership(session, room_id, requester_id, locale)
    groups, _ = await _own_list(session, membership)
    try:
        group = plan_new_group(
            uuid.uuid4(), room_id, requester_id, body.name, body.color, groups, datetime.now(UTC)
        )
    except DomainError as exc:
        raise _error(exc, locale) from exc
    try:
        async with session.begin_nested():
            await bookmarks_repo.insert_group(session, group)
    except IntegrityError as exc:  # pragma: no cover - lost race on the name
        raise http_error(
            status.HTTP_409_CONFLICT, "errors.bookmarks.duplicateGroupName", locale
        ) from exc
    return await _own_response(session, membership)


def _find_group(groups: Sequence[BookmarkGroup], group_id: uuid.UUID, locale: str) -> BookmarkGroup:
    """One of the member's groups, or 404."""
    group = next((g for g in groups if g.id == group_id), None)
    if group is None:
        raise http_error(status.HTTP_404_NOT_FOUND, "errors.bookmarks.groupNotFound", locale)
    return group


@router.patch("/bookmark-groups/{group_id}")
async def update_group(
    room_id: uuid.UUID,
    group_id: uuid.UUID,
    body: UpdateGroupRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> BookmarksResponse:
    """Renames, recolors or folds one of the requester's groups. The "In
    evidenza dal Master" group only folds (422 otherwise); 404 for a group
    that isn't theirs; 409 for a name taken."""
    membership = await require_membership(session, room_id, uuid.UUID(current_user.id), locale)
    groups, _ = await _own_list(session, membership)
    group = _find_group(groups, group_id, locale)
    try:
        edited = plan_group_edit(
            group,
            groups,
            name=body.name,
            color=body.color if "color" in body.model_fields_set else KEEP,
            collapsed=body.collapsed,
        )
    except DomainError as exc:
        raise _error(exc, locale) from exc
    try:
        async with session.begin_nested():
            await bookmarks_repo.update_group(session, edited)
    except IntegrityError as exc:  # pragma: no cover - lost race on the name
        raise http_error(
            status.HTTP_409_CONFLICT, "errors.bookmarks.duplicateGroupName", locale
        ) from exc
    return await _own_response(session, membership)


@router.delete("/bookmark-groups/{group_id}")
async def delete_group(
    room_id: uuid.UUID,
    group_id: uuid.UUID,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
    remove_bookmarks: bool = False,
) -> BookmarksResponse:
    """Deletes one of the requester's groups (Decision 6): its bookmarks move
    to "Nessun gruppo", after the ones there, or with `remove_bookmarks=true`
    go with it. The "In evidenza dal Master" group can't be deleted (422)."""
    membership = await require_membership(session, room_id, uuid.UUID(current_user.id), locale)
    groups, bookmarks = await _own_list(session, membership)
    group = _find_group(groups, group_id, locale)
    try:
        plan = plan_group_deletion(group, bookmarks, remove_bookmarks)
    except DomainError as exc:
        raise _error(exc, locale) from exc
    await bookmarks_repo.delete_bookmarks(session, plan.removed_bookmark_ids)
    await bookmarks_repo.update_bookmarks(session, plan.moved)
    await bookmarks_repo.delete_group(session, group.id)
    return await _own_response(session, membership)


@router.put("/bookmarks/layout")
async def save_layout(
    room_id: uuid.UUID,
    body: LayoutRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> BookmarksResponse:
    """Replaces the order of the requester's groups and the group and order
    of their bookmarks in one go (drag and drop, "Sposta in…"). The request
    lists every group and every bookmark they see, each once (422 otherwise);
    a bookmark on a hidden Document keeps its group and slot, so it is neither
    needed nor revealed (Decision 2)."""
    membership = await require_membership(session, room_id, uuid.UUID(current_user.id), locale)
    groups, bookmarks = await _own_list(session, membership)
    seen = await _seen_documents(session, bookmarks, membership)
    try:
        layout = plan_layout(
            groups,
            bookmarks,
            {b.id for b in bookmarks if b.document_id in seen},
            [(group.id, group.bookmark_ids) for group in body.groups],
            body.ungrouped,
        )
    except DomainError as exc:
        raise _error(exc, locale) from exc
    await bookmarks_repo.set_group_positions(session, layout.group_positions)
    await bookmarks_repo.update_bookmarks(session, layout.bookmarks)
    return await _own_response(session, membership)


@router.post("/bookmarks/seen")
async def mark_bookmarks_seen(
    room_id: uuid.UUID,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> BookmarksResponse:
    """Clears "Nuovo" from the requester's bookmarks the Master put in
    evidence, when they open the panel (Decision 12)."""
    membership = await require_membership(session, room_id, uuid.UUID(current_user.id), locale)
    await bookmarks_repo.mark_seen(session, room_id, membership.user_id, datetime.now(UTC))
    return await _own_response(session, membership)


async def _highlight_context(
    session: AsyncSession,
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    requester_id: uuid.UUID,
    locale: str,
) -> tuple[Membership, list[uuid.UUID], list[uuid.UUID]]:
    """The Master's Membership, the Room's Players, and those of them who see
    the Document now. 404 for a Document the requester can't see, then 403
    unless they are the Master (visibility first, as everywhere)."""
    membership = await require_membership(session, room_id, requester_id, locale)
    document, owner_ids, selective_ids = await get_visible_document(
        session, room_id, document_id, requester_id, membership.role, locale
    )
    try:
        ensure_can_highlight(membership)
    except DomainError as exc:
        raise _error(exc, locale) from exc
    players = [
        m.user_id
        for m in await rooms_repo.list_memberships(session, room_id)
        if m.role == RoomRole.PLAYER
    ]
    seeing = [
        player
        for player in players
        if is_document_visible(document, player, RoomRole.PLAYER, owner_ids, selective_ids)
    ]
    return membership, players, seeing


async def _highlight_response(
    session: AsyncSession,
    document_id: uuid.UUID,
    players: Sequence[uuid.UUID],
    seeing: Sequence[uuid.UUID],
) -> HighlightResponse:
    """The dialog's state, among the Room's current Players."""
    highlighted = await bookmarks_repo.list_highlighted_user_ids(session, document_id)
    return HighlightResponse(
        highlighted_user_ids=sorted(u for u in players if u in highlighted),
        eligible_user_ids=sorted(seeing),
    )


@router.get("/documents/{document_id}/highlight")
async def get_highlight(
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> HighlightResponse:
    """For the Master only (403 otherwise): which Players the Document is in
    evidence for, and which Players see it (Decision 12). It never says what
    a Player did with the bookmark."""
    _, players, seeing = await _highlight_context(
        session, room_id, document_id, uuid.UUID(current_user.id), locale
    )
    return await _highlight_response(session, document_id, players, seeing)


@router.post("/documents/{document_id}/highlight")
async def add_highlight(
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    body: HighlightRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> HighlightResponse:
    """ "Metti in evidenza" (Decision 12), Master only: each Player named, or
    with `all_players` every Player who sees the Document now, gets a
    "Nuovo" bookmark in their "In evidenza dal Master" group; one who already
    has it bookmarked keeps it where it is, marked "Nuovo". A deliberate
    action, so it adds the bookmark again after a "Smetti di seguire". 422
    for a named user who isn't a Player or doesn't see the Document."""
    requester_id = uuid.UUID(current_user.id)
    membership, players, seeing = await _highlight_context(
        session, room_id, document_id, requester_id, locale
    )
    try:
        audience = highlight_audience(None if body.all_players else body.user_ids, players, seeing)
    except DomainError as exc:
        raise _error(exc, locale) from exc
    now = datetime.now(UTC)
    all_groups = await bookmarks_repo.list_groups_for_users(session, room_id, audience)
    all_bookmarks = await bookmarks_repo.list_bookmarks_for_users(session, room_id, audience)
    for player in audience:
        plan = plan_highlight(
            room_id,
            player,
            document_id,
            all_groups[player],
            all_bookmarks[player],
            uuid.uuid4(),
            uuid.uuid4(),
            now,
        )
        if plan.new_group is not None:
            await bookmarks_repo.insert_group(session, plan.new_group)
        if plan.new_bookmark is not None:
            await bookmarks_repo.insert_bookmark(session, plan.new_bookmark)
        if plan.renewed is not None:
            await bookmarks_repo.update_bookmarks(session, [plan.renewed])
    await bookmarks_repo.add_highlights(
        session, room_id, document_id, audience, membership.user_id, now
    )
    return await _highlight_response(session, document_id, players, seeing)


@router.delete("/documents/{document_id}/highlight")
async def remove_highlight(
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
    user_id: Annotated[list[uuid.UUID] | None, Query()] = None,
) -> HighlightResponse:
    """ "Togli evidenza", Master only: for the Players named by `user_id`, or
    for everyone it is in evidence for. Each Player's bookmark goes only
    while it is still in their "In evidenza dal Master" group; one they
    filed elsewhere is their choice now and stays (Decision 12)."""
    _, players, seeing = await _highlight_context(
        session, room_id, document_id, uuid.UUID(current_user.id), locale
    )
    highlighted = await bookmarks_repo.list_highlighted_user_ids(session, document_id)
    targets = sorted(highlighted if user_id is None else set(user_id) & highlighted)
    all_groups = await bookmarks_repo.list_groups_for_users(session, room_id, targets)
    all_bookmarks = await bookmarks_repo.list_bookmarks_for_users(session, room_id, targets)
    leaving = [
        bookmark_id
        for player in targets
        if (
            bookmark_id := bookmark_left_by_unhighlight(
                document_id, all_groups[player], all_bookmarks[player]
            )
        )
        is not None
    ]
    await bookmarks_repo.delete_bookmarks(session, leaving)
    await bookmarks_repo.remove_highlights(session, document_id, targets)
    return await _highlight_response(session, document_id, players, seeing)
