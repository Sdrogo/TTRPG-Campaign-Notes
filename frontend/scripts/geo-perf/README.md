# Geographic map: the repeatable measurement (ticket #569)

A geographic map may hold 60 areas, 300 places and 400 links. These scripts
load a board of that size into the **Demo** (no backend, no sign-in) and
measure how the map answers, so the numbers can be taken again the same way.

| File | What it is |
|---|---|
| `../../src/test/geoPerfBoard.ts` | The board generator (`extendGeoMap`): fills a map to the totals asked with places, areas and links from a fixed seed (569). Also used by the counting test `src/test/components/maps/GeographicBoard.perf.test.tsx`, which is what CI runs. |
| `measure.mjs` | Prints the numbers of AC1 to AC5 for the boards of 5, 50, 100 and 300 places. |
| `snapshot.mjs` | Writes what the map shows (names, a digest of the drawing, a screenshot) for two builds to be compared (AC8). |
| `lib.mjs` | What the two share: opening the Demo's map with the board loaded. |

## Run

Needs Node 22.18 or later (it loads the generator's TypeScript as it is) and
Playwright with Chromium. Playwright is not a dependency of the app: the
scripts take it from `NODE_PATH`, else from `/opt/node-tools`.

```bash
cd frontend
npx vite --mode dev --port 5173 --strictPort      # the dev server, as always (never plain `vite`)
node scripts/geo-perf/measure.mjs                 # all four boards, 3 runs each, about 25 minutes
node scripts/geo-perf/measure.mjs --sizes 5,300 --runs 2 --json out.json
node scripts/geo-perf/measure.mjs --sizes 5,300 --runs 1 --only opening --openings 11   # AC5 alone, steadier
```

To compare with another build (the base of a PR), serve it from its own
folder with its own `npm ci` on another port and run the **same** script from
this checkout against it, on the same machine, with nothing else running:

```bash
node scripts/geo-perf/measure.mjs --url http://localhost:5174
node scripts/geo-perf/snapshot.mjs --url http://localhost:5174 --out /tmp/geo-base
node scripts/geo-perf/snapshot.mjs --url http://localhost:5173 --out /tmp/geo-pr
diff -r /tmp/geo-base /tmp/geo-pr && echo "nothing visible changed"
```

## The board

The Demo's map "Tokyo di notte" (plane 1600 x 2125, 5 places), as the Master,
in Italian, names "Medi". The generator adds plain places with 23-character
names spread over the plane, small named areas and labelled links between
random pairs of places, until the map holds the totals in all: 10 / 50 / 67,
20 / 100 / 133 or 60 / 300 / 400 (areas / places / links). The Demo answers
its requests in the browser, so the items are added where the map's answer is
read (`Response.prototype.json`, in a script the page runs first): the app
itself is not changed and no visitor ever sees the board.

## What is measured

A long task is the browser's own record (`PerformanceObserver`, `longtask`)
of the page being blocked for more than 50 ms; 0 means none.

- **Hover** (AC1): the pointer jumps onto a place's marker, rests 350 ms, and
  jumps to an empty spot. 12 places in the opening view, and 12 again after 6
  wheel steps out. The worst long task. The script fails if a place did not
  take the hover look, so a hover that did nothing cannot read as 0.
- **Keyboard** (AC2): Tab from one place to the next, 12 times. The worst
  long task.
- **Drag** (AC3): a press on an empty spot, 60 pointer moves of 10 px, one a
  frame, and the release. The worst long task, what was blocked in all, and
  the longest gap between two drawn frames. The worst long task is also
  given apart for the press and the moves, and for the release: at every
  release the page's autosave (`useBoardAutosave`, shared with the free
  maps) has the whole page drawn again, whatever the map holds.
- **Wheel** (AC4): 6 steps out and 6 in at the middle of the map (one notch
  each, `deltaY` 100), waiting for the map to settle after each. For each
  step, what it blocked in all (the sum of its long tasks: a step may be
  drawn in two goes) and its worst single long task.
- **Opening** (AC5): a fresh load of the map's page, from the start of the
  navigation until the names are drawn and a frame shown: the middle one of
  three loads (`--openings`), and its difference from the 5-place map of the
  same run. The dev server sends the app as hundreds of files and one load
  differs from the next by some hundred milliseconds: for this number alone,
  `--only opening --openings 11` is steadier. It needs a view where at least
  one name is drawn (at 375 px the 300-place board has room for none).

The budgets are the ticket's and are only reported against (`OVER`). Numbers
are from the dev server, which draws everything twice (React's strict mode):
the deployed app is faster.

A long task is not always script. With the board's own work gone, what is
left in a drag of a full map is the browser painting 4,500 shapes at each
frame: in a Chromium without a graphics card (a container, CI) the page now
and then waits 50 to 65 ms for that (`Commit` in a performance trace), and
the counter counts it. The longest gap between frames tells whether it
showed.
