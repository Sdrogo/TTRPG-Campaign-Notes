"""Times the job's own render (spec 80): the layouts decided in `--processes`
children, then one layout of the whole manual, as `export_pdf_job._render`
does. 1 is the serial path.

    cd backend && DATABASE_URL=postgresql+asyncpg://u:p@h/db \\
        .venv/bin/python scripts/bench_pdf_job.py --documents 150 --processes 3"""

import argparse
import asyncio
import resource
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tests"))

from pdf_synthetic import synthetic_manual  # noqa: E402

from app.api import export_pdf_job  # noqa: E402
from app.config import settings  # noqa: E402
from app.domain.export_jobs import PdfOptions  # noqa: E402
from app.domain.manual import ManualStyle, PageSize  # noqa: E402


async def main() -> None:
    """Runs one render and prints its time."""
    parser = argparse.ArgumentParser()
    parser.add_argument("--documents", type=int, default=150)
    parser.add_argument("--style", default="parchment", choices=[s.value for s in ManualStyle])
    parser.add_argument("--processes", type=int, default=1)
    parser.add_argument(
        "--first-chapter-share",
        type=int,
        default=0,
        help="percentage of the Documents in the first chapter (a lopsided Room)",
    )
    args = parser.parse_args()
    settings.pdf_render_processes = args.processes
    options = PdfOptions(
        style=ManualStyle(args.style),
        page_size=PageSize.A4,
        include_comments=True,
        include_attachments=False,
        cover_document_id=None,
        tag_ids=(),
        locale="en",
        view_as_user_id=None,
    )
    with tempfile.TemporaryDirectory() as folder:
        media = Path(folder)
        manual = synthetic_manual(
            media, args.documents, first_chapter_share=args.first_chapter_share
        )
        start = time.perf_counter()
        pdf = await export_pdf_job._render(manual, options, media)
        total = time.perf_counter() - start
    children = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss / 1024
    print(
        f"processes {args.processes}: {total:.1f} s, biggest child {children:.0f} MB, "
        f"pdf {len(pdf) / 1024:.0f} KB"
    )


if __name__ == "__main__":
    asyncio.run(main())
