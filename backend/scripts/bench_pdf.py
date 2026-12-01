"""Times a Room PDF on a large synthetic Room (spec 80), per layout and in
total, with the peak memory of the process. Not run in CI.

    cd backend && .venv/bin/python scripts/bench_pdf.py --documents 120 --style parchment

Every WeasyPrint layout (`HTML.render`) and the final `write_pdf` are timed by
wrapping them, so the numbers show where the minutes go."""

import argparse
import resource
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tests"))

import weasyprint  # noqa: E402
from pdf_synthetic import synthetic_manual  # noqa: E402

from app.domain.manual import ManualStyle, PageSize  # noqa: E402
from app.pdf.render import render_manual_pdf  # noqa: E402


def main() -> None:
    """Runs one render and prints the timings."""
    parser = argparse.ArgumentParser()
    parser.add_argument("--documents", type=int, default=120)
    parser.add_argument("--style", default="parchment", choices=[s.value for s in ManualStyle])
    parser.add_argument("--locale", default="en")
    args = parser.parse_args()

    timings: list[tuple[str, float]] = []
    original_render = weasyprint.HTML.render
    original_write = weasyprint.document.Document.write_pdf

    def timed_render(self, *a, **k):  # type: ignore[no-untyped-def]
        start = time.perf_counter()
        result = original_render(self, *a, **k)
        timings.append(("layout", time.perf_counter() - start))
        return result

    def timed_write(self, *a, **k):  # type: ignore[no-untyped-def]
        start = time.perf_counter()
        result = original_write(self, *a, **k)
        timings.append(("write_pdf", time.perf_counter() - start))
        return result

    weasyprint.HTML.render = timed_render  # type: ignore[method-assign]
    weasyprint.document.Document.write_pdf = timed_write  # type: ignore[method-assign]

    with tempfile.TemporaryDirectory() as folder:
        media = Path(folder)
        manual = synthetic_manual(media, args.documents)
        start = time.perf_counter()
        pdf = render_manual_pdf(manual, ManualStyle(args.style), PageSize.A4, args.locale, media)
        total = time.perf_counter() - start
    for name, seconds in timings:
        print(f"{name:10s} {seconds:7.1f} s")
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024
    print(f"total      {total:7.1f} s   peak memory {peak:.0f} MB   pdf {len(pdf) / 1024:.0f} KB")


if __name__ == "__main__":
    main()
