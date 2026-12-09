"""Notes on a Document (spec 12): extra blocks with a title, a description and
a visibility of their own. A Note is reachable only through a Document the
requester can see, and is then filtered by its own visibility (VR-03); one
they can't see is absent from every response (Invariant 1, VR-07). Owners and
the Master manage Notes (D-12)."""

import uuid
from collections.abc import Collection
from dataclasses import replace
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.access import (
    DocumentNotes,
    ensure_room_members,
    get_document_notes,
    get_visible_document,
    require_membership,
)
from app.api.errors import http_error, translated_error
from app.api.mentions import clean_content_mentions, index_mentions, link_document_names
from app.api.reveals import (
    RevealRequest,
    audience_of,
    ensure_audience_members,
    ensure_master,
    record_reveal,
    reveal_error,
)
from app.api.validation import UniqueIds
from app.api.versions import record_revision
from app.auth.dependencies import CurrentUserDep
from app.db import documents_repo, notes_repo, rooms_repo
from app.db.session import SessionDep
from app.domain.errors import DomainError
from app.domain.models import (
    ContentKind,
    DocumentVisibility,
    Membership,
    MentionSource,
    MentionSourceKind,
    Note,
)
from app.domain.notes import (
    InvalidNoteOrderError,
    NoteTitleRequiredError,
    NoteTitleTooLongError,
    NotNoteManagerError,
    TooManyNotesError,
    can_manage_notes,
    ensure_can_manage_notes,
    plan_new_note,
    plan_note_edit,
    plan_note_order,
)
from app.domain.reveal import (
    RevealAudienceRequiredError,
    RevealNotWideningError,
    RevealTarget,
    plan_reveal,
)
from app.domain.rooms import starting_visibility
from app.domain.visibility import (
    is_content_visible,
    is_document_visible,
    is_note_visible,
    starting_grants,
)
from app.i18n.dependencies import LocaleDep

router = APIRouter(prefix="/rooms/{room_id}/documents/{document_id}/notes", tags=["notes"])


class NoteResponse(BaseModel):
    """A Note as every route serializes it, for one viewer."""

    id: uuid.UUID
    document_id: uuid.UUID
    title: str
    description: str
    visibility: DocumentVisibility
    # Who a Selective Note is shared with. Sent only to those who can edit the
    # Note: a reader sees the level, not who else was let in.
    selective_user_ids: list[uuid.UUID]
    position: int
    created_at: datetime
    updated_at: datetime
    # Spec 41: whether its mentions draw relations on mention maps.
    relational_link: bool
    # What the requester may do with this Note, decided by the domain layer
    # so the UI never re-derives permission rules.
    can_edit: bool
    can_delete: bool


class CreateNoteRequest(BaseModel):
    """A new Note with its visibility level and, for Selective, who else may
    read it. Without `visibility` it starts at the Room's default (VR-05)."""

    title: str
    description: str = ""
    visibility: DocumentVisibility | None = None
    selective_user_ids: UniqueIds = []
    relational_link: bool = False


class UpdateNoteRequest(BaseModel):
    """A partial edit: omitted fields are left as they are. Changing the
    visibility or the grants is audited (VR-08)."""

    title: str | None = None
    description: str | None = None
    visibility: DocumentVisibility | None = None
    selective_user_ids: UniqueIds | None = None
    relational_link: bool | None = None


class NoteOrderRequest(BaseModel):
    """The Notes the requester sees, in the order they want them. Not
    de-duplicated on purpose: a repeated id is a 422, not a silent fix."""

    note_ids: list[uuid.UUID]


def note_response(
    note: Note,
    selective_ids: Collection[uuid.UUID],
    viewer: Membership,
    owner_ids: Collection[uuid.UUID],
) -> NoteResponse:
    """Serializes a Note the viewer is known to see, with the permission flags
    the UI shows or hides its actions by."""
    can_manage = can_manage_notes(viewer.role, viewer.user_id, owner_ids)
    return NoteResponse(
        id=note.id,
        document_id=note.document_id,
        title=note.title,
        description=note.description,
        visibility=note.visibility,
        selective_user_ids=sorted(selective_ids) if can_manage else [],
        position=note.position,
        created_at=note.created_at,
        updated_at=note.updated_at,
        relational_link=note.relational_link,
        can_edit=can_manage,
        can_delete=can_manage,
    )


def visible_note_responses(
    notes: DocumentNotes, viewer: Membership, owner_ids: Collection[uuid.UUID]
) -> list[NoteResponse]:
    """The Notes a viewer may see, serialized in display order."""
    return [note_response(note, notes.grants[note.id], viewer, owner_ids) for note in notes.visible]


def _title_error(exc: DomainError, locale: str) -> HTTPException:
    """The 422 for a Note title that is empty or too long."""
    return translated_error(status.HTTP_422_UNPROCESSABLE_CONTENT, exc, locale)


async def _require_document(
    session: AsyncSession,
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    requester_id: uuid.UUID,
    locale: str,
) -> tuple[Membership, list[uuid.UUID]]:
    """The requester's Membership and the Document's Owner ids, once they are
    known to be a member who can see the Document."""
    membership = await require_membership(session, room_id, requester_id, locale)
    _, owner_ids, _ = await get_visible_document(
        session, room_id, document_id, requester_id, membership.role, locale
    )
    return membership, owner_ids


def _ensure_manager(membership: Membership, owner_ids: Collection[uuid.UUID], locale: str) -> None:
    """403 unless the requester is an Owner of the Document or the Master."""
    try:
        ensure_can_manage_notes(membership.role, membership.user_id, owner_ids)
    except NotNoteManagerError as exc:
        raise translated_error(status.HTTP_403_FORBIDDEN, exc, locale) from exc


def _get_visible_note(notes: DocumentNotes, note_id: uuid.UUID, locale: str) -> Note:
    """The Note, once the viewer is known to see it; 404 otherwise, whether or
    not it exists (VR-07). Looked up among the Document's visible Notes, so a
    Note of another Document is not found either."""
    note = next((n for n in notes.visible if n.id == note_id), None)
    if note is None:
        raise http_error(status.HTTP_404_NOT_FOUND, "errors.note.notFound", locale)
    return note


async def add_note(
    session: AsyncSession,
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    membership: Membership,
    body: CreateNoteRequest,
    locale: str,
) -> tuple[Note, list[uuid.UUID]]:
    """Writes a new Note after the Document's others and indexes its
    mentions; returns it with its grants. The caller has checked the
    requester manages Notes and locked the Document, and records the
    revision. 422 for a bad title or grants, 409 past the cap."""
    existing = await notes_repo.list_notes_for_document(session, document_id)
    description = await link_document_names(
        session,
        membership,
        document_id,
        await clean_content_mentions(session, membership, body.description),
    )
    room = await rooms_repo.get_room(session, room_id)
    if room is None:  # pragma: no cover - only a concurrent Room deletion
        raise http_error(status.HTTP_404_NOT_FOUND, "errors.room.notFound", locale)
    try:
        note = plan_new_note(
            document_id,
            membership.user_id,
            body.title,
            description,
            starting_visibility(room, body.visibility),
            existing,
            datetime.now(UTC),
            relational_link=body.relational_link,
        )
    except (NoteTitleRequiredError, NoteTitleTooLongError) as exc:
        raise _title_error(exc, locale) from exc
    except TooManyNotesError as exc:
        raise translated_error(status.HTTP_409_CONFLICT, exc, locale) from exc

    await ensure_room_members(
        session, room_id, body.selective_user_ids, "errors.note.invalidSelectiveUsers", locale
    )
    grants = starting_grants(note.visibility, body.selective_user_ids)
    await notes_repo.insert_note(session, note, grants)
    await index_mentions(
        session,
        MentionSource(document_id, MentionSourceKind.NOTE, note_id=note.id),
        note.description,
    )
    return note, grants


async def edit_note(
    session: AsyncSession,
    room_id: uuid.UUID,
    membership: Membership,
    note: Note,
    selective_ids: list[uuid.UUID],
    body: UpdateNoteRequest,
    locale: str,
) -> tuple[Note, list[uuid.UUID]]:
    """Applies a partial edit to a Note the requester sees and manages,
    indexing its mentions and auditing a change of who can see it (VR-08);
    returns it with its grants. The caller records the revision."""
    try:
        plan = plan_note_edit(
            note,
            room_id,
            membership.user_id,
            datetime.now(UTC),
            title=body.title,
            description=(
                None
                if body.description is None
                else await link_document_names(
                    session,
                    membership,
                    note.document_id,
                    await clean_content_mentions(
                        session, membership, body.description, previous=note.description
                    ),
                    previous=note.description,
                )
            ),
            visibility=body.visibility,
            current_selective_ids=selective_ids,
            new_selective_ids=body.selective_user_ids,
            relational_link=body.relational_link,
        )
    except (NoteTitleRequiredError, NoteTitleTooLongError) as exc:
        raise _title_error(exc, locale) from exc

    if body.selective_user_ids is not None:
        await ensure_room_members(
            session, room_id, body.selective_user_ids, "errors.note.invalidSelectiveUsers", locale
        )

    await notes_repo.update_note(session, plan.note)
    if body.description is not None:
        await index_mentions(
            session,
            MentionSource(note.document_id, MentionSourceKind.NOTE, note_id=note.id),
            plan.note.description,
        )
    if body.selective_user_ids is not None:
        await notes_repo.set_note_grants(session, note.id, body.selective_user_ids)
        selective_ids = body.selective_user_ids
    if plan.audit_entry is not None:
        await rooms_repo.insert_audit_log(session, plan.audit_entry)
    return plan.note, selective_ids


@router.get("")
async def list_notes(
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> list[NoteResponse]:
    """The Document's Notes the requester can see, in display order."""
    requester_id = uuid.UUID(current_user.id)
    membership, owner_ids = await _require_document(
        session, room_id, document_id, requester_id, locale
    )
    notes = await get_document_notes(session, document_id, membership, owner_ids)
    return visible_note_responses(notes, membership, owner_ids)


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_note(
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    body: CreateNoteRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> NoteResponse | None:
    """An Owner (or the Master) adds a Note after the Document's others, up to
    `MAX_NOTES_PER_DOCUMENT` (409 beyond), at the Room's default visibility
    unless the request names one (VR-05). Returns null if the new Note is
    hidden from the requester (VR-07)."""
    requester_id = uuid.UUID(current_user.id)
    membership, owner_ids = await _require_document(
        session, room_id, document_id, requester_id, locale
    )
    _ensure_manager(membership, owner_ids, locale)

    # Locked before the count and the position are read, so two concurrent
    # creates can't both slip under the cap or share a position.
    await documents_repo.lock_document(session, document_id)
    note, grants = await add_note(session, room_id, document_id, membership, body, locale)
    await record_revision(session, document_id, requester_id)
    notes = await get_document_notes(session, document_id, membership, owner_ids)
    if not any(visible.id == note.id for visible in notes.visible):
        return None
    return note_response(note, grants, membership, owner_ids)


@router.put("/order")
async def reorder_notes(
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    body: NoteOrderRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> list[NoteResponse]:
    """An Owner (or the Master) puts the Notes they see in a new order. A Note
    hidden from them keeps its slot (`plan_note_order`). 422 unless `note_ids`
    is exactly the Notes they can see."""
    requester_id = uuid.UUID(current_user.id)
    membership, owner_ids = await _require_document(
        session, room_id, document_id, requester_id, locale
    )
    _ensure_manager(membership, owner_ids, locale)

    # Locked first: the read below decides where every Note lands.
    await documents_repo.lock_document(session, document_id)
    notes = await get_document_notes(session, document_id, membership, owner_ids)
    try:
        ordered_ids = plan_note_order(
            [note.id for note in notes.every],
            {note.id for note in notes.visible},
            body.note_ids,
        )
    except InvalidNoteOrderError as exc:
        raise translated_error(status.HTTP_422_UNPROCESSABLE_CONTENT, exc, locale) from exc

    await notes_repo.set_note_positions(session, ordered_ids)
    await record_revision(session, document_id, requester_id)
    reordered = await get_document_notes(session, document_id, membership, owner_ids)
    return visible_note_responses(reordered, membership, owner_ids)


@router.patch("/{note_id}")
async def update_note(
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    note_id: uuid.UUID,
    body: UpdateNoteRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> NoteResponse | None:
    """An Owner (or the Master) edits a Note's title, description, visibility,
    grants or Relational link flag (spec 41). A change of who can see it is
    audited in the same transaction (VR-08, Invariant 7). Returns null if the
    edit hides the Note from the requester (VR-07)."""
    requester_id = uuid.UUID(current_user.id)
    membership, owner_ids = await _require_document(
        session, room_id, document_id, requester_id, locale
    )
    notes = await get_document_notes(session, document_id, membership, owner_ids)
    # Visibility first (404), then permission (403): otherwise the status
    # would tell a non-manager whether a hidden Note exists.
    note = _get_visible_note(notes, note_id, locale)
    _ensure_manager(membership, owner_ids, locale)

    edited, selective_ids = await edit_note(
        session, room_id, membership, note, list(notes.grants[note.id]), body, locale
    )
    await record_revision(session, document_id, requester_id)
    if not is_note_visible(edited, requester_id, membership.role, owner_ids, selective_ids):
        return None
    return note_response(edited, selective_ids, membership, owner_ids)


@router.delete("/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_note(
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    note_id: uuid.UUID,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> None:
    """An Owner (or the Master) deletes a Note they can see. It stays in the
    Document's history, from which it can be restored (spec 24b)."""
    requester_id = uuid.UUID(current_user.id)
    membership, owner_ids = await _require_document(
        session, room_id, document_id, requester_id, locale
    )
    notes = await get_document_notes(session, document_id, membership, owner_ids)
    note = _get_visible_note(notes, note_id, locale)
    _ensure_manager(membership, owner_ids, locale)
    await notes_repo.delete_note(session, note.id)
    # The revision before this one keeps the Note, so it can be restored.
    await record_revision(session, document_id, requester_id)


@router.post("/{note_id}/reveal")
async def reveal_note(
    room_id: uuid.UUID,
    document_id: uuid.UUID,
    note_id: uuid.UUID,
    body: RevealRequest,
    current_user: CurrentUserDep,
    session: SessionDep,
    locale: LocaleDep,
) -> NoteResponse:
    """UC-13/FR-V2: the Master reveals one Note to the whole Room, or to chosen
    members added to who already sees it (spec 22 Decision 1). Only ever
    widens: 422 when nobody would gain access. 403 for anyone but the Master,
    404 for a Note or a Document they can't see. Only members who see the
    Document gain the Note; they are told (`GET /reveals/mine`), and the
    Reveal is audited in the same transaction (VR-06, Invariant 7)."""
    requester_id = uuid.UUID(current_user.id)
    membership = await require_membership(session, room_id, requester_id, locale)
    await documents_repo.lock_document(session, document_id)
    document, owner_ids, document_grants = await get_visible_document(
        session, room_id, document_id, requester_id, membership.role, locale
    )
    notes = await get_document_notes(session, document_id, membership, owner_ids)
    note = _get_visible_note(notes, note_id, locale)
    ensure_master(membership, locale)
    await ensure_audience_members(session, room_id, body, locale)

    members = await rooms_repo.list_memberships(session, room_id)
    owners = frozenset(owner_ids)
    try:
        plan = plan_reveal(
            RevealTarget(ContentKind.NOTE, document_id, note_id=note_id, owner_ids=owners),
            note.visibility,
            notes.grants[note_id],
            audience_of(body),
            members,
            lambda member, visibility, grants: (
                is_document_visible(
                    document, member.user_id, member.role, owner_ids, document_grants
                )
                and is_content_visible(visibility, member.user_id, member.role, owners, grants)
            ),
            room_id,
            requester_id,
            datetime.now(UTC),
        )
    except (RevealAudienceRequiredError, RevealNotWideningError) as exc:
        raise reveal_error(exc, locale) from exc

    revealed = replace(note, visibility=plan.visibility)
    await notes_repo.update_note(session, revealed)
    await notes_repo.set_note_grants(session, note_id, sorted(plan.selective_user_ids))
    await record_reveal(session, plan)
    await record_revision(session, document_id, requester_id)
    return note_response(revealed, plan.selective_user_ids, membership, owner_ids)
