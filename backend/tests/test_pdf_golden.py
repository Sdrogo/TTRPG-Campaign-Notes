"""The pages of a Room PDF don't change (spec 80): a fixed synthetic Room is
rendered in every style and its pages are compared with what was recorded
before the speed-ups, page by page (a hash of each page's text, so a Document
that moves to another page, a pair that stops sharing one or a changed page
number shows). The hashes come from extracted text, so a change of WeasyPrint, Pango or pypdf
may move them with no layout change: regenerate then too, and check the diff.
Regenerate the file only for a change meant to move pages:

    UPDATE_PDF_GOLDEN=1 .venv/bin/pytest tests/test_pdf_golden.py"""

import hashlib
import io
import json
import os
from pathlib import Path

import pytest
from pdf_synthetic import synthetic_manual
from pypdf import PdfReader
from test_pdf_rendering import _weasyprint

from app.domain.manual import ManualStyle, PageSize
from app.pdf.render import (
    LayoutChoice,
    LayoutRequest,
    chapter_manuals,
    decide_layout,
    merge_spans,
    plan_chunks,
    render_manual_pdf,
)

GOLDEN = Path(__file__).parent / "golden" / "room_pdf_pages.json"


def _signature(pdf: bytes) -> dict[str, object]:
    reader = PdfReader(io.BytesIO(pdf))
    pages = [
        hashlib.sha256(" ".join(page.extract_text().split()).encode()).hexdigest()[:16]
        for page in reader.pages
    ]
    return {"pages": len(pages), "hashes": pages}


def _render(style: ManualStyle, tmp_path: Path) -> dict[str, object]:
    manual = synthetic_manual(tmp_path, documents=14)
    return _signature(render_manual_pdf(manual, style, PageSize.A4, "en", tmp_path))


@pytest.mark.parametrize("style", list(ManualStyle))
def test_the_pages_of_the_synthetic_room_are_the_recorded_ones(
    style: ManualStyle, tmp_path: Path
) -> None:
    _weasyprint()
    actual = _render(style, tmp_path)
    recorded = json.loads(GOLDEN.read_text()) if GOLDEN.exists() else {}
    if os.environ.get("UPDATE_PDF_GOLDEN"):
        recorded[style.value] = actual
        GOLDEN.write_text(json.dumps(recorded, indent=1, sort_keys=True) + "\n")
        return
    assert style.value in recorded, "no recorded pages: run with UPDATE_PDF_GOLDEN=1"
    assert actual == recorded[style.value]


@pytest.mark.parametrize("style", list(ManualStyle))
def test_deciding_chapter_by_chapter_gives_the_same_pages(
    style: ManualStyle, tmp_path: Path
) -> None:
    """Spec 80: the layouts' decisions made on each chapter alone, put together
    and used for one layout of the whole manual, give the recorded pages."""
    _weasyprint()
    manual = synthetic_manual(tmp_path, documents=14)
    choices = [
        decide_layout(part, style, PageSize.A4, "en", tmp_path) for part in chapter_manuals(manual)
    ]
    assert len(choices) > 1
    choice = LayoutChoice(
        frozenset().union(*(c.single for c in choices)),
        frozenset().union(*(c.beside for c in choices)),
        frozenset().union(*(c.shared for c in choices)),
    )
    whole = _signature(render_manual_pdf(manual, style, PageSize.A4, "en", tmp_path, choice))
    assert whole == json.loads(GOLDEN.read_text())[style.value]


@pytest.mark.parametrize("style", list(ManualStyle))
def test_deciding_a_chapter_in_pieces_gives_the_same_choice(
    style: ManualStyle, tmp_path: Path
) -> None:
    """Spec 80: each layout of a chapter cut into 2, 3 or 7 pieces laid out
    apart decides exactly what the chapter laid out whole decides."""
    _weasyprint()
    manual = synthetic_manual(tmp_path, documents=40)
    parts = chapter_manuals(manual)
    assert len(parts) == 4
    for part in parts:
        whole = decide_layout(part, style, PageSize.A4, "en", tmp_path)
        assert whole.single  # the Room has Documents that fit one column
        for pieces in (2, 3, 7):
            assert decide_layout(part, style, PageSize.A4, "en", tmp_path, pieces) == whole


def test_a_chapter_is_cut_where_a_page_starts(tmp_path: Path) -> None:
    manual = synthetic_manual(tmp_path, documents=40)
    (part, *_rest) = chapter_manuals(manual)
    documents = part.chapters[0].documents
    ids = [document.id for document in documents]
    request = LayoutRequest(
        frozenset(ids[:6]), frozenset({ids[1], ids[3]}), frozenset({ids[2], ids[7]})
    )

    pieces = plan_chunks(part, request, 4)

    assert len(pieces) == 4
    own = [
        [
            entry.id
            for entry in piece.manual.chapters[0].documents
            if piece.own is None or entry.anchor in piece.own
        ]
        for piece in pieces
    ]
    assert [i for ids_ in own for i in ids_] == ids  # every Document once, in order
    for piece in pieces[1:]:
        first = piece.manual.chapters[0].documents[0]  # the page group before, to stand in
        assert first.id in ids and first.id not in piece.request.beside
    for index, piece in enumerate(pieces):
        starts = [
            d.id
            for d in piece.manual.chapters[0].documents
            if piece.own is not None and d.anchor in piece.own
        ]
        if index:
            # a piece never starts with a Document that joins the one before
            assert starts[0] not in request.beside and starts[0] not in request.shared
    # the other layout of one piece, or a manual of several chapters, is one piece
    assert len(plan_chunks(part, request, 1)) == 1
    one_group = LayoutRequest(frozenset(ids), frozenset(ids[1:]), frozenset())
    assert len(plan_chunks(part, one_group, 5)) == 1  # a row of every Document: nowhere to cut
    assert len(plan_chunks(manual, request, 4)) == 1
    assert len(plan_chunks(part, request, 1000)) <= len(ids)
    merged = merge_spans(
        pieces,
        [
            {d.anchor: (n, n) for d in piece.manual.chapters[0].documents}
            for n, piece in enumerate(pieces)
        ],
    )
    assert set(merged) == {d.anchor for d in documents}


@pytest.mark.parametrize("processes", [1, 3])
async def test_the_job_gives_the_recorded_pages_with_any_number_of_processes(
    processes: int, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Spec 80: the real `_render`, deciding in `processes` children (a chapter
    cut in pieces when it is big enough), gives the same pages as the recorded
    ones."""
    from app.api import export_pdf_job
    from app.config import settings
    from app.domain.export_jobs import PdfOptions

    _weasyprint()
    monkeypatch.setattr(export_pdf_job, "_MIN_DOCUMENTS_PER_PIECE", 1)
    monkeypatch.setattr(export_pdf_job, "_ISOLATE_RENDER", True)
    monkeypatch.setattr(settings, "pdf_render_processes", processes)
    options = PdfOptions(
        style=ManualStyle.PARCHMENT,
        page_size=PageSize.A4,
        include_comments=True,
        include_attachments=False,
        cover_document_id=None,
        tag_ids=(),
        locale="en",
        view_as_user_id=None,
    )
    manual = synthetic_manual(tmp_path, documents=14)

    pdf = await export_pdf_job._render(manual, options, tmp_path)

    assert _signature(pdf) == json.loads(GOLDEN.read_text())["parchment"]


def test_the_decision_processes_follow_the_setting_or_the_cores_less_one(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.api import export_pdf_job
    from app.config import settings

    monkeypatch.setattr(settings, "pdf_render_processes", 0)
    monkeypatch.setattr(os, "sched_getaffinity", lambda _pid: {0, 1, 2, 3})
    assert export_pdf_job._decision_processes() == 3
    monkeypatch.setattr(os, "sched_getaffinity", lambda _pid: {0, 1})
    assert export_pdf_job._decision_processes() == 1
    monkeypatch.setattr(os, "sched_getaffinity", lambda _pid: {0})
    assert export_pdf_job._decision_processes() == 1

    # No `sched_getaffinity` (Windows, macOS): the host's count.
    monkeypatch.delattr(os, "sched_getaffinity")
    monkeypatch.setattr(os, "cpu_count", lambda: 4)
    assert export_pdf_job._decision_processes() == 3
    monkeypatch.setattr(os, "cpu_count", lambda: None)
    assert export_pdf_job._decision_processes() == 1

    monkeypatch.setattr(settings, "pdf_render_processes", 2)
    assert export_pdf_job._decision_processes() == 2
    monkeypatch.setattr(settings, "pdf_render_processes", 100)
    assert export_pdf_job._decision_processes() == 8


def test_a_choice_that_does_not_fit_is_split_after_the_final_layout(tmp_path: Path) -> None:
    """Spec 80 (page 100 of a production PDF, 2026-12-01): a row of two, or a
    unit sharing a page, that the final layout shows spilling is split and the
    manual laid out again."""
    from app.pdf.render import _layout, _settled, anchor_spans

    _weasyprint()
    manual = synthetic_manual(tmp_path, documents=14)
    part = chapter_manuals(manual)[0]
    _short, medium, long, after = part.chapters[0].documents[:4]
    # A row of a medium and a long Document in one column each, and the next
    # unit on the same page: neither fits.
    wrong = LayoutRequest(
        frozenset({medium.id, long.id}), frozenset({long.id}), frozenset({after.id})
    )
    spans = anchor_spans(_layout(part, ManualStyle.PARCHMENT, PageSize.A4, "en", tmp_path, wrong))

    settled = _settled(part, wrong, spans)

    assert settled == LayoutRequest(wrong.single, frozenset(), frozenset())
    repaired = render_manual_pdf(
        part,
        ManualStyle.PARCHMENT,
        PageSize.A4,
        "en",
        tmp_path,
        LayoutChoice(wrong.single, wrong.beside, wrong.shared),
    )
    direct = render_manual_pdf(
        part,
        ManualStyle.PARCHMENT,
        PageSize.A4,
        "en",
        tmp_path,
        LayoutChoice(settled.single, settled.beside, settled.shared),
    )
    assert _signature(repaired) == _signature(direct)
