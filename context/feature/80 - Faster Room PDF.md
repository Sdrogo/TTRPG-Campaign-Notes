# 80 - Faster Room PDF

## Goals

- Product owner's request (2026-11-28): "ottimizzare la generazione del PDF".
  Measured on the production VPS (Beszel) during one Room PDF: about 5
  minutes, CPU at 25-28% (one core of four, load average 1.1 at most), Docker
  memory from about 500 MB to 1.3 GB and back, disk and network negligible.
- Make a Room PDF (spec 23b) and a Document PDF (spec 27b) several times
  faster and lighter **with the same pages**: every style (modern, gothic,
  print, parchment) must lay out exactly as it does today. This is the
  acceptance criterion (see "Safety net").
- Hosts: production has 4 vCores, staging 2 (product owner, 2026-11-29).
  Parallelism must follow the cores available, not assume 4.
- No migration, no API or UI change.

## Today (what the code does)

- `app/api/export_pdf_job.py`: the job downloads the images, downscales them
  (JPEG, longest side 900 px), then calls `render_manual_pdf` in **one child
  process** (`ProcessPoolExecutor(max_workers=1)`, `spawn`, `nice 10`), behind
  `_render_slot = Semaphore(1)`: one PDF at a time per backend.
- `app/pdf/render.py::render_manual_pdf` lays the whole manual out **up to
  four times** with WeasyPrint (each a full HTML, CSS, fonts and layout pass):
  1. every Document alone in one column, one page each, to see which fit one
     page;
  2. those in one column (and side by side), the others in two columns;
  3. the units that each took one page, paired on a page;
  4. only if a pair no longer fits, the pairs split again.
  Only the last layout is written to PDF.
- WeasyPrint's layout is pure Python and holds the GIL, so one render uses one
  core however many exist. That is why the child process exists (it keeps the
  API responsive), not a parallelism design.
- Parchment and Gothic import `cjk-serif.css` (six Noto Serif files, about
  6 MB) and Modern imports the sans set, so those fonts are declared in every
  layout even for a Room with no CJK text.

## Decisions (proposed, to confirm)

1. **A. Fewer layouts.** Measure what the first layout measures without laying
   out the whole manual: each Document alone (one column, own page, no cover,
   no contents, no glossary), and keep the later layouts as they are. Target:
   the expensive full-manual pass goes away or shrinks to the Documents
   themselves. Layout 3 and 4 stay, since they decide the final pairs.
2. **B. CJK fonts only when needed.** Include `cjk-*.css` only when the
   manual's text contains CJK characters (Unicode blocks for Han, Kana and
   Hangul) or the page language is `ja`, `zh` or `ko`. Everything else loads
   no CJK file.
3. **E. Parallel measuring.** The measuring in A is independent per Document,
   so it is split across child processes (chunks of the manual's Documents).
   The final layouts stay in one process: page numbers and cross-references
   depend on the whole manual. Number of processes: setting
   `PDF_RENDER_PROCESSES`, default `max(1, len(os.sched_getaffinity(0)) - 1)`
   (the cores this process may use, not the host's count), so production uses
   3 and staging 1 (no parallelism, same result). The compose file sets no
   `cpus:` limit on the backend today; if one is added, the setting must be
   given explicitly. The child processes keep `nice 10`. **Memory rule**: each
   measuring process holds only its chunk (about a quarter of the Documents at
   3 processes) and is capped by a chunk size; the benchmark must show the
   whole peak (all processes together) under 1.5 GB on production (4 GB
   machine) before E ships, else the default drops to 2 processes.
4. **F. Two PDFs at once.** Semaphore from 1 to a setting
   `PDF_CONCURRENT_JOBS`, **default stays 1**; raised only after the memory
   peak is measured below about 700 MB. Not part of the first PR.
5. **D. Adaptive image size** (700 px for a single column instead of 900):
   **left out** of this ticket (small gain, changes how images look; proposed
   later on its own if wanted).
6. **C. Result cache**: not done (a lot of complexity for a rare case).
7. Memory: free each layout's rendered document before the next one starts
   (today the previous `Document` object stays referenced while the next is
   built), so the peak is one layout, not two.

## Safety net (the pages must not change)

- Before any change, a **golden test**: for a fixed set of fixtures (a Room
  with short and long Documents, pairs, a chapter with references, notes,
  comments, glossary, images, a CJK Document, a Document PDF) and all four
  styles, record per page the text and the position of every anchor, and the
  page count (`document.pages`, `anchors`). The same test runs after each
  step and must give identical results. WeasyPrint's output is deterministic
  for the same input.
- The existing tests in `tests/test_pdf_rendering.py`, `test_pdf_manual.py`,
  `test_pdf_media.py` and `test_export_pdf_api.py` keep passing unchanged.
- A benchmark script (`backend/scripts/bench_pdf.py`, not run in CI) builds a
  large synthetic Room (say 150 Documents, 60 images), and prints time and peak
  memory (`resource.getrusage`) **per phase and per layout**, for any number of
  processes. It gives the numbers before and after, and tells whether the
  estimates below hold.

## Expected gain (estimates from reading the code, to confirm with the benchmark)

| Step | Time | Memory peak |
|---|---|---|
| A fewer/lighter layouts | 2-3x faster | lower |
| B CJK fonts on demand | 10-20% on serif styles | slightly lower |
| E parallel measuring (production, 4 cores) | further 15-30% | each process loads WeasyPrint; to measure, cap in decision 3 |
| Together | about 5 min to 1-1.5 min | about 500-800 MB |

## Build order (Claude's own time)

1. Benchmark script and golden test, on the current code: 40-60 min.
2. A + memory release (7): 2-3 h. Golden test must pass.
3. B: 30-45 min.
4. E: about 2 h; tested with 1, 2 and 3 processes giving identical output.
5. F only later, after measuring.

One PR into `staging` per step (A with 7, then B, then E), each with its
before/after numbers from the benchmark in the description. Docs updated in the
same PRs: `architecture.md` (the "run" paragraph of the Room PDF),
`progress-tracker.md`, and this ticket's status.

## Out of scope

- Changing any style, font choice or layout rule.
- Moving the render to another machine or a queue service.
- Streaming the PDF while it is built.

## Open questions for the product owner

1. Is a first step with no visible change except speed fine (A + B), with E
   after it?
2. ~~Is the benchmark's synthetic Room enough?~~ Answered (2026-11-29): the
   final measurements may be made in **production** with heavy Rooms (few
   users, a bug in this one feature is acceptable). Staging has 2 vCores, so
   it cannot show the parallel gain. Each trial's time and memory (Beszel) goes
   in the PR description.
