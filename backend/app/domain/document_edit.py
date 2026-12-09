"""Ticket 87: the whole Document edited in one form, its Notes included, and
saved in one request. The form starts from an `edit_token`, a fingerprint of
what the editor sees; a save whose token no longer matches is refused, so a
long edit never silently overwrites someone else's save."""

import hashlib
import json
import uuid
from collections.abc import Collection, Mapping, Sequence

from app.domain.errors import DomainError
from app.domain.models import Document, Note


class StaleDocumentError(DomainError):
    """Someone saved the Document (or one of its Notes the editor sees) since
    the form opened."""

    def __init__(self) -> None:
        super().__init__("errors.document.stale")


class InvalidNoteListError(DomainError):
    """The form named a Note that isn't one of those the editor sees, or one
    twice."""

    def __init__(self) -> None:
        super().__init__("errors.note.invalidList")


def edit_token(
    document: Document,
    tag_ids: Collection[uuid.UUID],
    selective_ids: Collection[uuid.UUID],
    notes: Sequence[Note],
    grants: Mapping[uuid.UUID, Collection[uuid.UUID]],
) -> str:
    """A fingerprint of everything the form edits, as the editor sees it:
    the Document's fields, Tags and grants, and the visible `notes` in order
    with theirs. A Note hidden from the editor is not part of it, so a change
    to one is no conflict: the form can neither see nor touch it."""
    state = {
        "name": document.name,
        "subtitle": document.subtitle,
        "description": document.description,
        "visibility": document.visibility.value,
        "tags": sorted(str(tag_id) for tag_id in tag_ids),
        "grants": sorted(str(user_id) for user_id in selective_ids),
        "notes": [
            {
                "id": str(note.id),
                "title": note.title,
                "description": note.description,
                "visibility": note.visibility.value,
                "grants": sorted(str(user_id) for user_id in grants.get(note.id, ())),
                "relational_link": note.relational_link,
            }
            for note in notes
        ],
    }
    encoded = json.dumps(state, sort_keys=True, ensure_ascii=False).encode()
    return hashlib.sha256(encoded).hexdigest()


def ensure_fresh(current_token: str, sent_token: str) -> None:
    """Refuses a save started from an older state of the Document."""
    if current_token != sent_token:
        raise StaleDocumentError()


def plan_deleted_notes(
    visible_ids: Sequence[uuid.UUID], kept_ids: Sequence[uuid.UUID]
) -> list[uuid.UUID]:
    """The Notes the form removed: those the editor sees that it no longer
    lists, in their current order. Every id it lists must be one of them,
    once."""
    if len(kept_ids) != len(set(kept_ids)) or not set(kept_ids) <= set(visible_ids):
        raise InvalidNoteListError()
    kept = set(kept_ids)
    return [note_id for note_id in visible_ids if note_id not in kept]
