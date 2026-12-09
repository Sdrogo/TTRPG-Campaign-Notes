import uuid
from dataclasses import replace
from datetime import UTC, datetime

import pytest

from app.domain.document_edit import (
    InvalidNoteListError,
    StaleDocumentError,
    edit_token,
    ensure_fresh,
    plan_deleted_notes,
)
from app.domain.models import Document, DocumentVisibility, Note

_NOW = datetime(2026, 12, 9, tzinfo=UTC)
_DOCUMENT = Document(
    id=uuid.uuid4(),
    room_id=uuid.uuid4(),
    name="Castle",
    description="Text",
    visibility=DocumentVisibility.ROOM,
    created_by=uuid.uuid4(),
)


def _note(title: str, position: int) -> Note:
    return Note(
        id=uuid.uuid4(),
        document_id=_DOCUMENT.id,
        title=title,
        description="",
        visibility=DocumentVisibility.ROOM,
        position=position,
        created_by=_DOCUMENT.created_by,
        created_at=_NOW,
        updated_at=_NOW,
    )


def test_the_token_changes_with_anything_the_form_edits() -> None:
    a, b = _note("A", 0), _note("B", 1)
    friend = uuid.uuid4()
    base = edit_token(_DOCUMENT, [], [], [a, b], {})

    assert edit_token(_DOCUMENT, [], [], [a, b], {}) == base
    changed = [
        edit_token(replace(_DOCUMENT, name="Other"), [], [], [a, b], {}),
        edit_token(replace(_DOCUMENT, subtitle="Sub"), [], [], [a, b], {}),
        edit_token(_DOCUMENT, [uuid.uuid4()], [], [a, b], {}),
        edit_token(_DOCUMENT, [], [friend], [a, b], {}),
        edit_token(_DOCUMENT, [], [], [b, a], {}),
        edit_token(_DOCUMENT, [], [], [replace(a, relational_link=True), b], {}),
        edit_token(_DOCUMENT, [], [], [a, b], {a.id: [friend]}),
        edit_token(_DOCUMENT, [], [], [a], {}),
    ]
    assert base not in changed
    assert len(set(changed)) == len(changed)


def test_the_token_ignores_the_order_of_tags_and_grants() -> None:
    first, second = uuid.uuid4(), uuid.uuid4()
    assert edit_token(_DOCUMENT, [first, second], [second, first], [], {}) == edit_token(
        _DOCUMENT, [second, first], [first, second], [], {}
    )


def test_a_stale_token_is_refused() -> None:
    ensure_fresh("same", "same")
    with pytest.raises(StaleDocumentError):
        ensure_fresh("now", "then")


def test_the_notes_left_out_are_deleted_in_order() -> None:
    a, b, c = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    assert plan_deleted_notes([a, b, c], [c, a]) == [b]
    assert plan_deleted_notes([a, b], []) == [a, b]
    assert plan_deleted_notes([a, b], [b, a]) == []


@pytest.mark.parametrize("kept", ["twice", "unknown"])
def test_the_note_list_names_only_visible_notes_once(kept: str) -> None:
    a = uuid.uuid4()
    with pytest.raises(InvalidNoteListError):
        plan_deleted_notes([a], [a, a] if kept == "twice" else [uuid.uuid4()])
