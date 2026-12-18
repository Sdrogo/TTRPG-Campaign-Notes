"""Ticket 89: Document cards for apps and bots - the plain description and
the search of the list."""

import uuid

from app.domain.bot_cards import fold, plain_description, search_documents
from app.domain.models import Document, DocumentVisibility


def _document(name: str, subtitle: str | None = None) -> Document:
    return Document(
        id=uuid.uuid4(),
        room_id=uuid.uuid4(),
        name=name,
        description="",
        visibility=DocumentVisibility.ROOM,
        created_by=uuid.uuid4(),
        subtitle=subtitle,
    )


def test_the_description_loses_markdown_and_mentions_read_as_names() -> None:
    target = uuid.uuid4()
    member = uuid.uuid4()
    text = f"**Lucrezia** rules #[Rome](doc:{target}) with @[Marco](user:{member}).\n\n- one"

    described = plain_description(text)

    assert described.text == "Lucrezia rules Rome with Marco. one"
    assert described.truncated is False


def test_a_long_description_is_cut_at_a_word_with_an_ellipsis() -> None:
    described = plain_description("word " * 50, limit=40)

    assert described.truncated is True
    assert described.text.endswith("word…")
    assert len(described.text) <= 40


def test_a_description_without_spaces_is_cut_at_the_limit() -> None:
    described = plain_description("x" * 100, limit=20)

    assert described.text == "x" * 19 + "…"


def test_fold_ignores_case_and_accents() -> None:
    assert fold("Città ÉTÉ") == "citta ete"


def test_without_a_query_every_document_comes_by_name() -> None:
    names = ["zeta", "Àlpha", "beta"]
    found = search_documents([_document(n) for n in names], None)

    assert [d.name for d in found] == ["Àlpha", "beta", "zeta"]
    assert [d.name for d in search_documents([_document(n) for n in names], "  ")] == [
        "Àlpha",
        "beta",
        "zeta",
    ]


def test_numbers_in_names_come_by_value() -> None:
    found = search_documents([_document(n) for n in ["Capitolo 10", "Capitolo 2"]], None)

    assert [d.name for d in found] == ["Capitolo 2", "Capitolo 10"]


def test_names_starting_with_the_query_come_first_then_other_matches() -> None:
    documents = [
        _document("Old Rome"),
        _document("Romeo"),
        _document("Lucrezia", subtitle="Principe di Roma"),
        _document("Nobody"),
        _document("Rōma"),
    ]

    found = search_documents(documents, "ROM")

    assert [d.name for d in found] == ["Rōma", "Romeo", "Lucrezia", "Old Rome"]
