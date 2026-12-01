"""Typesets a `Manual` (spec 23b): Jinja renders one template per style to
HTML, WeasyPrint turns it into a PDF with CSS Paged Media (page counters, running
headers, page references).

The HTML never contains an author's markup: every name and text goes through
Jinja's autoescape. The renderer also fetches only what the pages need, so a
template can't be made to read anything else: its own stylesheets, fonts and
ornaments (under this package), `data:` URLs, and exactly the image links of the
`Manual`."""

import dataclasses
import os
import uuid
from collections.abc import Callable, Collection, Generator, Mapping, Sequence
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit
from urllib.request import url2pathname

from jinja2 import Environment, FileSystemLoader

from app.domain.manual import (
    Manual,
    ManualDocument,
    ManualReference,
    ManualStyle,
    PageSize,
)
from app.i18n.translator import DEFAULT_LOCALE, SUPPORTED_LOCALES

ASSETS_DIR = Path(__file__).resolve().parent
__all__ = [
    "ASSETS_DIR",
    "ManualStyle",
    "PageSize",
    "render_manual_html",
    "one_page",
    "page_pairs",
    "page_units",
    "side_by_side",
    "lower_priority",
    "render_manual_pdf",
    "LayoutChoice",
    "chapter_manuals",
    "decide_layout",
    "decide_steps",
    "plan_chunks",
    "merge_spans",
    "measure_spans",
    "LayoutRequest",
    "Spans",
    "Chunk",
    "url_allowed",
]


_ENVIRONMENT = Environment(
    loader=FileSystemLoader(ASSETS_DIR / "templates"),
    autoescape=True,
    trim_blocks=True,
    lstrip_blocks=True,
)


def render_manual_html(
    manual: Manual,
    style: ManualStyle,
    page_size: PageSize,
    locale: str = DEFAULT_LOCALE,
    shared: Collection[uuid.UUID] = frozenset(),
    single: Collection[uuid.UUID] = frozenset(),
    beside: Collection[uuid.UUID] = frozenset(),
    measuring: bool = False,
) -> str:
    """The manual as one HTML document in `style`, linking its stylesheets
    relative to this package (`ASSETS_DIR` is the base URL when it is turned
    into a PDF). `locale` sets the page language, which hyphenation follows.

    The Documents in `single` are set in one column instead of two; one in
    `beside` (also in `single`, after another of them) takes the column next to
    the one before it. A page unit (a Document in two columns, or a row of one
    or two in one column) whose first Document is in `shared` continues the
    page of the one before it instead of starting a new one. A `measuring`
    layout (deciding only, never printed) gives every link the same page
    number, so a line is as long wherever its target is."""
    template = _ENVIRONMENT.get_template(f"{style.value}.html.j2")
    lang = locale if locale in SUPPORTED_LOCALES else DEFAULT_LOCALE
    return template.render(
        manual=manual,
        style=style.value,
        page_size=page_size.value,
        lang=lang,
        shared=frozenset(shared),
        single=frozenset(single),
        beside=frozenset(beside),
        measuring=measuring,
    ).lstrip()


Unit = tuple[str, ...]
"""The anchors of what starts a page together: one Document in two columns, or
a row of one or two Documents in one column each."""


def page_units(manual: Manual, beside: Collection[uuid.UUID]) -> list[list[Unit]]:
    """Each chapter's units in page order: a Document in `beside` joins the
    unit of the one before it."""
    chapters: list[list[Unit]] = []
    for chapter in manual.chapters:
        units: list[Unit] = []
        for document in chapter.documents:
            if document.id in beside and units:
                units[-1] = (*units[-1], document.anchor)
            else:
                units.append((document.anchor,))
        chapters.append(units)
    return chapters


def side_by_side(manual: Manual, single: Collection[uuid.UUID]) -> set[uuid.UUID]:
    """The Documents that take the right column of a row: of two neighbours of
    one chapter that each fit one column (`single`), the second, paired left to
    right so a row holds two at most."""
    beside: set[uuid.UUID] = set()
    for chapter in manual.chapters:
        alone = False  # the row before holds one Document in one column
        for document in chapter.documents:
            if document.id in single and alone:
                beside.add(document.id)
                alone = False
            else:
                alone = document.id in single
    return beside


def one_page(unit: Unit, spans: Mapping[str, tuple[int, int]]) -> int | None:
    """The page every Document of `unit` starts and ends on, or None when the
    unit takes more than one (or an anchor isn't laid out). `spans` maps an
    anchor to the first and last page it is on."""
    pages = {spans.get(anchor) for anchor in unit}
    if len(pages) != 1:
        return None
    (span,) = pages
    if span is None or span[0] != span[1]:
        return None
    return span[0]


def _pair_fits(
    unit: Unit, position: int, spans: Mapping[str, tuple[int, int]], chapter: tuple[int, int] | None
) -> bool:
    """Whether a row of two (`unit`, the `position`th of its chapter, which
    starts on `chapter`'s first page) is on one page. A row never breaks, so a
    first one too tall for what the chapter title leaves moves to the next
    page, which counts as spilling."""
    page = one_page(unit, spans)
    return page is not None and (position > 0 or (chapter is not None and page == chapter[0]))


def page_pairs(
    chapters: Sequence[Sequence[Unit]], spans: Mapping[str, tuple[int, int]]
) -> list[tuple[Unit, Unit]]:
    """The units that could share a page, from a layout where each starts its
    own: two neighbours of one chapter that each took a single page, paired
    left to right so a unit is in one pair at most. `chapters` is
    `page_units`'s."""
    pairs: list[tuple[Unit, Unit]] = []
    for units in chapters:
        position = 0
        while position + 1 < len(units):
            first, second = units[position], units[position + 1]
            if one_page(first, spans) is not None and one_page(second, spans) is not None:
                pairs.append((first, second))
                position += 2
            else:
                position += 1
    return pairs


def url_allowed(url: str, image_urls: Collection[str], media_dir: Path | None = None) -> bool:
    """Whether the renderer may fetch `url`: a `data:` URL, a file inside
    `ASSETS_DIR` or `media_dir` (the folder a job put its downscaled images in),
    or one of `image_urls` exactly (compared as parsed URLs, so a re-serialized
    query doesn't matter). Anything else, an `http://` address or a `file:` path
    elsewhere included, is refused."""
    parts = urlsplit(url)
    if parts.scheme.lower() == "data":
        return True
    if parts.scheme.lower() == "file":
        path = Path(url2pathname(parts.path)).resolve()
        return path.is_relative_to(ASSETS_DIR) or (
            media_dir is not None and path.is_relative_to(media_dir.resolve())
        )
    return parts.geturl() in {urlsplit(image).geturl() for image in image_urls}


def _fetcher(image_urls: Collection[str], media_dir: Path | None = None) -> Any:
    """A WeasyPrint URL fetcher that applies `url_allowed`. WeasyPrint is
    imported here, not at module level, so importing the app never needs
    Pango (a refused URL is logged by WeasyPrint and left out of the page)."""
    from weasyprint import URLFetcher

    class ManualFetcher(URLFetcher):  # type: ignore[misc]
        """`URLFetcher` limited to the URLs the manual needs."""

        def fetch(self, url: str, headers: Any = None) -> Any:
            """Fetches `url` or raises `ValueError` when it isn't allowed."""
            if not url_allowed(url, image_urls, media_dir):
                raise ValueError(f"URL not allowed in the Room PDF: {url}")
            return super().fetch(url, headers)

    # No redirects: `fetch` checks the URL it is given, so following one
    # would let an allowed link lead to a host that isn't.
    return ManualFetcher(
        timeout=20, allowed_protocols=("file", "https", "data"), allow_redirects=False
    )


def lower_priority() -> None:
    """Makes the calling process yield the CPU to the API (initializer of the
    process that typesets a Room PDF, which keeps a core busy for minutes)."""
    try:
        os.nice(10)
    except (AttributeError, OSError):
        pass


@dataclasses.dataclass(frozen=True)
class LayoutChoice:
    """What the layouts decided (see `render_manual_pdf`): the Documents set in
    one column, the ones taking the right column of a row, and the ones that
    continue the page of the one before. Ids only, so it crosses processes."""

    single: frozenset[uuid.UUID]
    beside: frozenset[uuid.UUID]
    shared: frozenset[uuid.UUID]


def chapter_manuals(manual: Manual) -> list[Manual]:
    """One manual per chapter that prints a Document, in order, each without
    the cover, contents and glossary. Every chapter starts on a new page and no
    style has a rule that depends on which page that is, so a chapter lays out
    the same alone as in the whole, which lets `decide_layout` run on each in
    its own process (spec 80)."""
    return [
        dataclasses.replace(
            manual,
            chapters=(chapter,),
            glossary=(),
            cover_image_url=None,
            single_document=True,
        )
        for chapter in manual.chapters
        if chapter.documents
    ]


Spans = dict[str, tuple[int, int]]
"""An anchor mapped to the first and last page it is on."""


@dataclasses.dataclass(frozen=True)
class LayoutRequest:
    """One layout the algorithm asks for: the manual laid out with these
    Documents in one column (`single`), beside the one before (`beside`) and
    continuing the page before (`shared`). The `final` one is only the layout
    kept for the PDF; deciding does not need what it measures."""

    single: frozenset[uuid.UUID]
    beside: frozenset[uuid.UUID]
    shared: frozenset[uuid.UUID]
    final: bool = False


@dataclasses.dataclass(frozen=True)
class Chunk:
    """A piece of a one-chapter manual to lay out on its own (spec 80): its
    manual, the layout asked for it, and the anchors whose pages count in the
    result (None: all of them, for the first piece). Every piece after the
    first starts with the page group before it, which only stands in for the
    chapter title and is not counted."""

    manual: Manual
    request: LayoutRequest
    own: frozenset[str] | None


def anchor_spans(document: Any) -> Spans:
    """The pages each anchor of a laid-out `document` is on."""
    spans: Spans = {}
    for number, page in enumerate(document.pages):
        for anchor in page.anchors:
            spans[anchor] = (spans.get(anchor, (number, number))[0], number)
    return spans


def _layout(
    manual: Manual,
    style: ManualStyle,
    page_size: PageSize,
    locale: str,
    media_dir: Path | None,
    request: LayoutRequest,
    measuring: bool = False,
) -> Any:
    from weasyprint import HTML

    html = render_manual_html(
        manual,
        style,
        page_size,
        locale,
        request.shared,
        request.single,
        request.beside,
        measuring,
    )
    return HTML(
        string=html,
        base_url=ASSETS_DIR.as_uri() + "/",
        url_fetcher=_fetcher(manual.image_urls, media_dir),
    ).render()


def measure_spans(
    manual: Manual,
    style: ManualStyle,
    page_size: PageSize,
    locale: str,
    media_dir: Path | None,
    request: LayoutRequest,
) -> Spans:
    """`anchor_spans` of `manual` laid out as `request` says, measuring only
    (every link with the same page number: a piece lacks the targets in other
    pieces, and its page numbers aren't the PDF's). A function of the module
    so a process pool can run it."""
    return anchor_spans(
        _layout(manual, style, page_size, locale, media_dir, request, measuring=True)
    )


def _page_groups(
    documents: Sequence[ManualDocument], request: LayoutRequest
) -> list[list[ManualDocument]]:
    """The Documents that stay on one page together under `request`: a row's
    second Document, and a unit that continues the page before, belong with
    the one before them. Each group starts a page, so nothing laid out before
    it can move it."""
    groups: list[list[ManualDocument]] = []
    for document in documents:
        if groups and (document.id in request.beside or document.id in request.shared):
            groups[-1].append(document)
        else:
            groups.append([document])
    return groups


def _balanced(groups: list[list[ManualDocument]], count: int) -> list[list[list[ManualDocument]]]:
    """`groups` cut into `count` runs of about the same weight (the size of
    what they print), every run holding at least one."""
    weights = [len(repr(group)) for group in groups]
    total = sum(weights)
    runs: list[list[list[ManualDocument]]] = [[]]
    done = 0
    for index, group in enumerate(groups):
        runs[-1].append(group)
        done += weights[index]
        left = len(groups) - index - 1
        needed = count - len(runs)
        if needed > 0 and (left == needed or (left > needed and done * count >= total * len(runs))):
            runs.append([])
    return runs


def plan_chunks(manual: Manual, request: LayoutRequest, count: int) -> list[Chunk]:
    """`manual` (one chapter) laid out as `request` says, in up to `count`
    pieces that can be laid out apart (spec 80). The pages are cut where a page
    starts, and every Document and pair starts its own page, so a piece's
    Documents sit on the same pages alone as in the whole chapter. Only the
    first piece has the chapter title and the references under it; each of the
    others starts with the page group before it, to take the title's place.
    Several chapters, or too few groups, give one piece: the manual."""
    whole = [Chunk(manual, request, None)]
    if count <= 1 or len(manual.chapters) != 1:
        return whole
    chapter = manual.chapters[0]
    groups = _page_groups(chapter.documents, request)
    runs = _balanced(groups, min(count, len(groups)))
    if len(runs) <= 1:
        return whole
    references = [entry for entry in chapter.entries if isinstance(entry, ManualReference)]
    chunks: list[Chunk] = []
    for index, run in enumerate(runs):
        documents = [document for group in run for document in group]
        entries: list[ManualDocument | ManualReference] = (
            [*references, *documents] if index == 0 else [*runs[index - 1][-1], *documents]
        )
        ids = {entry.id for entry in entries}
        chunks.append(
            Chunk(
                dataclasses.replace(
                    manual, chapters=(dataclasses.replace(chapter, entries=tuple(entries)),)
                ),
                LayoutRequest(
                    request.single & ids, request.beside & ids, request.shared & ids, request.final
                ),
                None if index == 0 else frozenset(document.anchor for document in documents),
            )
        )
    return chunks


def merge_spans(chunks: Sequence[Chunk], results: Sequence[Spans]) -> Spans:
    """The pages of the whole chapter from those of its pieces."""
    spans: Spans = {}
    for chunk, result in zip(chunks, results, strict=True):
        spans.update(
            result
            if chunk.own is None
            else {anchor: span for anchor, span in result.items() if anchor in chunk.own}
        )
    return spans


def decide_steps(manual: Manual) -> Generator[LayoutRequest, Spans, LayoutChoice]:
    """The decisions of `manual`, step by step: yields each layout it needs
    and receives the pages of its anchors (`{}` for the `final` one, which only
    gives the layout kept for the PDF); returns what it decided. A caller runs
    the layouts however it can (all in one process, or apart in many)."""
    ids = {
        document.anchor: document.id
        for chapter in manual.chapters
        for document in chapter.documents
    }
    shared: set[uuid.UUID] = set()
    spans = yield LayoutRequest(frozenset(ids.values()), frozenset(), frozenset())
    single = {ids[anchor] for anchor in ids if one_page((anchor,), spans) is not None}
    beside = side_by_side(manual, single)
    spans = yield LayoutRequest(frozenset(single), frozenset(beside), frozenset())
    spilled = {
        ids[unit[1]]
        for chapter, units in zip(manual.chapters, page_units(manual, beside), strict=True)
        for position, unit in enumerate(units)
        if len(unit) == 2 and not _pair_fits(unit, position, spans, spans.get(chapter.id))
    }
    pairs = page_pairs(page_units(manual, beside), spans)
    if pairs or spilled:
        beside -= spilled
        shared = {ids[second[0]] for _first, second in pairs}
        spans = yield LayoutRequest(frozenset(single), frozenset(beside), frozenset(shared))
        kept = [pair for pair in pairs if one_page((*pair[0], *pair[1]), spans) is not None]
        if len(kept) < len(pairs):
            shared = {ids[second[0]] for _first, second in kept}
            yield LayoutRequest(frozenset(single), frozenset(beside), frozenset(shared), final=True)
    return LayoutChoice(frozenset(single), frozenset(beside), frozenset(shared))


def _drive(
    steps: Generator[LayoutRequest, Spans, LayoutChoice],
    measure: Callable[[LayoutRequest], Spans],
) -> LayoutChoice:
    """What `steps` decides when `measure` lays out each layout it asks for."""
    try:
        request = next(steps)
        while True:
            request = steps.send(measure(request))
    except StopIteration as done:
        choice: LayoutChoice = done.value
        return choice


def decide_layout(
    manual: Manual,
    style: ManualStyle,
    page_size: PageSize,
    locale: str = DEFAULT_LOCALE,
    media_dir: Path | None = None,
    chunks: int = 1,
) -> LayoutChoice:
    """What the layouts of `manual` decide, without writing a PDF, with each
    layout of a one-chapter manual cut into up to `chunks` pieces laid out one
    after the other (the job lays them out in a pool of processes). The same
    choice however many pieces: that is what the golden test checks."""

    def measure(request: LayoutRequest) -> Spans:
        if request.final:
            return {}
        pieces = plan_chunks(manual, request, chunks)
        return merge_spans(
            pieces,
            [
                measure_spans(piece.manual, style, page_size, locale, media_dir, piece.request)
                for piece in pieces
            ],
        )

    return _drive(decide_steps(manual), measure)


def _plan(
    manual: Manual,
    style: ManualStyle,
    page_size: PageSize,
    locale: str,
    media_dir: Path | None,
) -> tuple[LayoutChoice, Any]:
    """The decisions of `manual` and the last layout made, which is the one
    for the PDF."""
    document: Any = None

    def measure(request: LayoutRequest) -> Spans:
        nonlocal document
        document = None  # the layout before is not needed any more
        document = _layout(manual, style, page_size, locale, media_dir, request)
        return anchor_spans(document) if not request.final else {}

    return _drive(decide_steps(manual), measure), document


_MAX_REPAIRS = 2
"""How many times a choice found apart may be corrected after the PDF's own
layout (each correction lays the whole manual out again)."""


def _settled(manual: Manual, request: LayoutRequest, spans: Spans) -> LayoutRequest:
    """`request` without what its layout (`spans`) shows does not fit: a row of
    two Documents that is not on one page (or, the first of its chapter, not on
    the chapter's first page) loses its second, and a unit that is not on the
    page of the one before it stops sharing that page."""
    ids = {
        document.anchor: document.id
        for chapter in manual.chapters
        for document in chapter.documents
    }
    beside = set(request.beside)
    shared = set(request.shared)
    for chapter, units in zip(manual.chapters, page_units(manual, request.beside), strict=True):
        for position, unit in enumerate(units):
            if len(unit) == 2 and not _pair_fits(unit, position, spans, spans.get(chapter.id)):
                beside.discard(ids[unit[1]])
        for before, unit in zip(units, units[1:], strict=False):
            if ids[unit[0]] in shared and one_page((*before, *unit), spans) is None:
                shared.discard(ids[unit[0]])
    return LayoutRequest(request.single, frozenset(beside), frozenset(shared))


def render_manual_pdf(
    manual: Manual,
    style: ManualStyle,
    page_size: PageSize,
    locale: str = DEFAULT_LOCALE,
    media_dir: Path | None = None,
    choice: LayoutChoice | None = None,
) -> bytes:
    """The manual as PDF bytes. CPU-bound and blocking: a caller on the event
    loop runs it in a thread. Images may be `file:` URLs inside `media_dir`,
    which keeps them out of the HTML (a big Room's images as `data:` URLs took
    over a gigabyte of memory).

    A Document that fits in one column is set in one column, and two such
    neighbours sit side by side (product owner, 2026-10-19); two short page
    units share a page when together they fit on it (product owner,
    2026-10-06). Only a layout can tell, so the manual is laid out with every
    Document alone in one column on its own page, to see which fit; then with
    those rows and the other Documents in two columns, a page each; then with
    the units that each took one page paired on one page, a row that spilled
    split in two; and a pair that no longer fits on one page is split again in
    a last layout. Each unit and pair starts its own page, so splitting one
    never moves another.

    With `choice` (what `decide_layout` found, chapter by chapter, spec 80)
    those layouts are skipped: the manual is laid out once with it. A choice
    measured apart can still be wrong by a line, so that layout is checked:
    a row of two, or two units sharing a page, that is not on one page is
    split and the manual laid out again (`_settled`), at most twice."""
    if choice is None:
        _choice, document = _plan(manual, style, page_size, locale, media_dir)
    else:
        request = LayoutRequest(choice.single, choice.beside, choice.shared)
        document = _layout(manual, style, page_size, locale, media_dir, request)
        for _attempt in range(_MAX_REPAIRS):
            settled = _settled(manual, request, anchor_spans(document))
            if settled == request:
                break
            request = settled
            document = None  # the wrong layout is not needed any more
            document = _layout(manual, style, page_size, locale, media_dir, request)
    pdf: bytes = document.write_pdf()
    return pdf
