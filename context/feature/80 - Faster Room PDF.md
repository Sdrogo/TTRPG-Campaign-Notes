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

## Measured (2026-11-29, `backend/scripts/bench_pdf.py`, synthetic Room of 150 Documents, 4 chapters, images, one core)

| Style | Layout 1 | Layout 2 | Layout 3 | Layout 4 | write_pdf | Total | Peak memory |
|---|---|---|---|---|---|---|---|
| parchment | 8.0 s | 15.0 s | 16.4 s | 16.9 s | 3.0 s | 60.5 s | 486 MB |
| modern | 9.9 s | 13.8 s | 17.0 s | 13.7 s | 2.9 s | 58.1 s | 415 MB |

Profile (30 Documents, parchment): about 85% of the time is WeasyPrint's page
layout itself (line breaking, and `columns_layout` balancing the two columns,
over half of it); style computation and stylesheet loading (fonts included)
are about 7%; parsing and PDF writing are small. What this changes in the
plan below:

- **A as first written (drop the full first layout) would save only 13-17%**:
  layout 1 is the cheapest of the four. The cost is in layouts 2, 3 and 4,
  which each lay out the whole manual again.
- **B (CJK fonts on demand) is worth at most about 5%**: the fonts are not the
  cost. Kept as a cheap, low-risk extra, not as a pillar.
- **E is now the main lever, and it is better than first said**: every chapter
  starts on a new page (`.chapter { break-before: page }`) and no style has
  left/right or first-page rules, so a chapter lays out the same alone as in
  the manual. The decisions (which Documents are single, which pairs share a
  page, which split) use only page positions inside a chapter, so layouts 1 to
  4 can be run **per chapter, in parallel processes**, and only the final
  layout stays whole (page numbers and cross-references need the full manual).
  Estimate: the decision phase (about 75% of the time) divided by the processes
  (up to 3 on production), bounded by the biggest chapter: about 2x faster on
  production, close to nothing on the 2-core staging, and a lopsided Room (one
  huge chapter) gains less. The peak memory falls per process (each holds one
  chapter) but the sum across processes must be checked (memory rule below).
- A real **saving of layouts** is possible later by merging layout 2 and 3
  decisions, but it risks changing pages, so it is not in this ticket.

Honest expectation: from about 5 minutes to **about 2.5 minutes on
production** for a heavy, multi-chapter Room, and a smaller gain on a
single-chapter Room. The "1-1.5 minutes" of the first proposal was too
optimistic.

## Built (2026-11-29)

E is in: `chapter_manuals`, `decide_layout`, `LayoutChoice` in
`app/pdf/render.py`; `_decide_in_children` in `app/api/export_pdf_job.py`;
setting `PDF_RENDER_PROCESSES` (0 = cores less one). Synthetic Room of 150
Documents, parchment, this machine (4 cores): **64.8 s serial, 30.4 s with 3
processes**, same PDF size. The golden test passes for all four styles, whole
and chapter by chapter, and through the real job with 1 and 3 processes. A and
B are not built yet; the production measurement decides.

## Measured in production (2026-12-01, first log with timings)

A large Room (5 chapters, the largest 100 Documents, 140 images): images 6.8 s;
decisions in 3 processes 137 s; final layout and PDF 99 s (one core). About 4
minutes. The images are not the cost (3%), so image size is left alone. The
decision phase waits for the biggest chapter, which keeps one process busy
while the others finish.

## Built, part 2 (2026-12-01, agreed by the product owner): a big chapter in pieces

The decisions are `render.decide_steps`, a generator that yields each layout
it needs (`LayoutRequest`) and receives the pages of the anchors. The job cuts
each layout of a chapter into pieces by weight (`plan_chunks`), lays them out
in the pool and joins their pages (`merge_spans`) before the next layout.
A piece starts where a page starts, and every unit and pair starts its own
page, so a Document sits on the same page alone as in the chapter; each piece
after the first starts with the page group before it (laid out, not counted)
instead of the chapter title. A chapter is cut only when each piece keeps 12
Documents; the pieces target about two per process over the whole manual. The
last layout (a pair that no longer fits) is not measured when deciding. The
golden test checks that a chapter in 2, 3 or 7 pieces decides exactly what it
decides whole, for the four styles, and that the job gives the recorded pages.
Synthetic Room of 150 Documents with 55% in one chapter, 3 processes: 71 s
serial, 52 s one chapter per process (before), **32 s** with pieces (biggest
child 204 MB against 389 MB). The final layout (99 s in production) stays
serial: it needs the whole manual.

## Fix (2026-12-01): a row of two spilling on page 100

The product owner's PDF after part 2 had one changed page out of 189: "Bar
Kōya" and "Baronato di Ikebukuro" side by side on page 100, spilling onto 101
(the day before each had its own page). Cause: in a piece, a cross-reference
to a Document in another piece had no page number ("→ p." and nothing), so the
lines were shorter than in the PDF and the row seemed to fit. The decisions
made whole per chapter had the same weakness (no number for another chapter,
chapter-local numbers), only less often. Fixed by:

1. Measuring layouts print every cross-reference page as "000"
   (`measuring=True`), whatever the target.
2. The PDF's layout from a choice is checked (`_settled`): a row of two or a
   shared page that spills is split and the manual laid out again (at most
   twice). Costs one more final layout only when it happens.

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

- Before any change, a **golden test** (`tests/test_pdf_golden.py`): a fixed
  synthetic Room (short, medium and long Documents, mentions between them,
  Notes, Comments, images; `tests/pdf_synthetic.py`) rendered in all four
  styles, recording the page count and a hash of each page's text. It runs on
  the serial path, on decisions made chapter by chapter, and through the real
  job with 1 and 3 processes, and must give identical results. It does not
  cover a CJK Document or a Document PDF (spec 27b, single chapter, always
  serial); the hashes come from extracted text, so a library bump can move them
  with no layout change (then regenerate and check the diff).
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

1. Benchmark script and golden test, on the current code: **done 2026-11-29**
   (`scripts/bench_pdf.py`, `tests/test_pdf_golden.py`, `tests/pdf_synthetic.py`).
2. E first (per-chapter decisions in parallel, see Measured) with the memory
   release (7): about 2-3 h; the golden test must pass with 1, 2 and 3
   processes.
3. B: 30-45 min, small gain.
4. A (cheaper first layout) only if the benchmark after E says it still pays.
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
