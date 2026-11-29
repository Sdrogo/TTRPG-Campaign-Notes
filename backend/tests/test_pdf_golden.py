"""The pages of a Room PDF don't change (spec 80): a fixed synthetic Room is
rendered in every style and its pages are compared with what was recorded
before the speed-ups, page by page (a hash of each page's text, so a Document
that moves to another page, a pair that stops sharing one or a changed page
number shows). Regenerate the file only for a change meant to move pages:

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
from app.pdf.render import render_manual_pdf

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
    assert actual == recorded[style.value]
