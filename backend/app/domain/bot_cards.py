"""Document cards for apps and bots (ticket 89): what `GET /bot/v1/...`
returns of a Document the key's owner may see, shaped like the card of the
Room's Documents page - the description as plain text, cut, and the search
and order of the list. Visibility is decided before anything gets here
(Invariant 1)."""

import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass

from app.domain.markdown import markdown_plain
from app.domain.mentions import find_mentions
from app.domain.models import Document
from app.domain.sorting import natural_key

MAX_DESCRIPTION_LENGTH = 1000
MAX_QUERY_LENGTH = 100


@dataclass(frozen=True)
class PlainDescription:
    """A description as a card shows it, and whether it was cut."""

    text: str
    truncated: bool


def plain_description(markdown: str, limit: int = MAX_DESCRIPTION_LENGTH) -> PlainDescription:
    """The words of a Markdown description without its signs, every mention
    (`#[Name](doc:<uuid>)`, `@[Name](user:<uuid>)`...) read as its name, cut
    at the last space before `limit` with "…" when longer."""
    text = markdown_plain(markdown)
    parts: list[str] = []
    last = 0
    for mention in find_mentions(text):
        parts.append(text[last : mention.start])
        parts.append(mention.name)
        last = mention.end
    parts.append(text[last:])
    text = "".join(parts)
    if len(text) <= limit:
        return PlainDescription(text=text, truncated=False)
    cut = text[: limit - 1]
    space = cut.rfind(" ")
    if space > limit // 2:
        cut = cut[:space]
    return PlainDescription(text=cut.rstrip() + "…", truncated=True)


def fold(text: str) -> str:
    """`text` for comparing: case and accents ignored ("Città" = "citta")."""
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def search_documents(documents: Sequence[Document], query: str | None) -> list[Document]:
    """The Documents matching `query` in their name or subtitle, names that
    start with it first, then by name; every Document by name without one."""
    by_name = sorted(documents, key=lambda d: (natural_key(fold(d.name)), d.name, str(d.id)))
    needle = fold(query or "").strip()
    if not needle:
        return by_name

    def rank(document: Document) -> int | None:
        name = fold(document.name)
        if name.startswith(needle):
            return 0
        if needle in name or needle in fold(document.subtitle or ""):
            return 1
        return None

    ranked: list[tuple[int, Document]] = []
    for document in by_name:
        found = rank(document)
        if found is not None:
            ranked.append((found, document))
    # `sorted` is stable: within a rank the Documents stay in name order.
    return [document for _, document in sorted(ranked, key=lambda pair: pair[0])]
