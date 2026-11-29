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
from app.pdf.render import LayoutChoice, chapter_manuals, decide_layout, render_manual_pdf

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


@pytest.mark.parametrize("processes", [1, 3])
async def test_the_job_gives_the_recorded_pages_with_any_number_of_processes(
    processes: int, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Spec 80: the real `_render`, deciding in `processes` children, gives the
    same pages as the recorded ones."""
    from app.api import export_pdf_job
    from app.config import settings
    from app.domain.export_jobs import PdfOptions

    _weasyprint()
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
