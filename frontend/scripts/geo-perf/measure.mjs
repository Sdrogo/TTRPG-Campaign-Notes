// Measures the steps of ticket #569 (AC1 to AC5) on the Demo's geographic map
// with the synthetic board loaded, and prints them. See README.md here.
//
//   node scripts/geo-perf/measure.mjs [--url http://localhost:5173] [--sizes 5,50,100,300]
//                                     [--runs 3] [--viewport 1440x900] [--json out.json]
//                                     [--openings 3] [--only opening]
import { writeFileSync } from 'node:fs';
import { MAP, loadPlaywright, openBoard, options, settle, wheelStep } from './lib.mjs';

const given = options({ url: 'http://localhost:5173', sizes: '5,50,100,300', runs: '3', viewport: '1440x900', json: '', openings: '3', only: '' });
const sizes = given.sizes.split(',').map(Number);
const runs = Number(given.runs);
const [width, height] = given.viewport.split('x').map(Number);

/** The ticket's budgets, in milliseconds. The script reports against them; it never changes them. */
const BUDGET = { longTask: 50, frameGap: 50, wheelStep: 100, openingOver5: 300 };
const HOVERS = 12;
const TABS = 12;
const DRAG_MOVES = 60;
const DRAG_STEP = 10;
const WHEEL_STEPS = 6;
const REST = 350;
// How many times the map's page is loaded for AC5; the middle load counts. More loads for a steadier number.
const OPENINGS = Number(given.openings);
// `--only opening` measures AC5 alone.
const ONLY_OPENING = given.only === 'opening';

const now = (page) => page.evaluate(() => performance.now());
/** The long tasks that ran since `since` (and, if given, that began before `until`), once the page has settled. */
async function longTasksSince(page, since, until = Infinity) {
  await settle(page);
  return page.evaluate(
    ([from, to]) => window.__geoPerf.longTasks.filter((task) => task.start + task.duration > from && task.start < to).map((task) => task.duration),
    [since, until === Infinity ? Number.MAX_VALUE : until],
  );
}
const worst = (values) => Math.round(Math.max(0, ...values));
const sum = (values) => Math.round(values.reduce((total, value) => total + value, 0));

/**
 * Up to `count` places whose marker is in view with nothing over its middle,
 * spread over the map's list, and a spot of the map with nothing on it.
 */
function targets(page, count) {
  return page.evaluate(
    ({ count, MAP }) => {
      const svg = document.querySelector(MAP);
      const rect = svg.getBoundingClientRect();
      const inView = [...svg.querySelectorAll('[data-pin]')].flatMap((pin) => {
        const box = pin.getBoundingClientRect();
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        if (x < rect.left + 4 || x > rect.right - 4 || y < rect.top + 4 || y > rect.bottom - 4) return [];
        return document.elementFromPoint(x, y)?.closest('[data-pin]') === pin ? [{ id: pin.getAttribute('data-pin'), x, y }] : [];
      });
      const step = Math.max(1, inView.length / count);
      const places = Array.from({ length: Math.min(count, inView.length) }, (_, index) => inView[Math.floor(index * step)]);
      // An empty spot: the nearest to the middle of the map's right half with no item under it or close by.
      const free = (x, y) =>
        [[0, 0], [-6, 0], [6, 0], [0, -6], [0, 6]].every(([dx, dy]) => {
          const element = document.elementFromPoint(x + dx, y + dy);
          return element && svg.contains(element) && !element.closest('[data-hover]');
        });
      const from = { x: rect.left + rect.width * 0.75, y: rect.top + rect.height / 2 };
      let empty = null;
      for (let y = rect.top + 10; y < rect.bottom - 10; y += 6) {
        for (let x = rect.left + 10; x < rect.right - 10; x += 6) {
          const distance = Math.hypot(x - from.x, y - from.y);
          if ((!empty || distance < empty.distance) && free(x, y)) empty = { x, y, distance };
        }
      }
      return { places, empty };
    },
    { count, MAP },
  );
}

/** AC1: the pointer jumps onto a place, rests, and jumps to an empty spot; the worst long task of each. */
async function hovers(page) {
  const { places, empty } = await targets(page, HOVERS);
  if (!empty) throw new Error('No empty spot on the map to take the pointer to.');
  await page.mouse.move(empty.x, empty.y);
  await settle(page);
  const each = [];
  let seen = 0;
  for (let index = 0; index < HOVERS; index += 1) {
    const place = places[index % places.length];
    const since = await now(page);
    await page.mouse.move(place.x, place.y);
    await page.waitForTimeout(REST);
    // The measurement counts only if the place did take the hover look.
    if (await page.locator(`[data-pin="${place.id}"] [data-ring="hover"]`).count()) seen += 1;
    await page.mouse.move(empty.x, empty.y);
    await page.waitForTimeout(REST);
    each.push(worst(await longTasksSince(page, since)));
    if (await page.locator('[data-ring="hover"]').count()) throw new Error('A place still looks hovered with the pointer on an empty spot.');
  }
  if (seen !== HOVERS) throw new Error(`Only ${seen} of ${HOVERS} places took the hover look.`);
  return { worst: worst(each), each };
}

/** AC2: Tab from one place to the next; the worst long task of each press. */
async function tabs(page) {
  await page.locator(MAP).focus();
  await settle(page);
  const each = [];
  for (let index = 0; index < TABS; index += 1) {
    const since = await now(page);
    await page.keyboard.press('Tab');
    await page.waitForTimeout(REST);
    const onPlace = await page.evaluate(() => Boolean(document.activeElement?.closest('[data-pin]')));
    // The Demo's own map has fewer places than presses: the focus then leaves the map, and that press is not counted.
    if (!onPlace) break;
    each.push(worst(await longTasksSince(page, since)));
  }
  await page.evaluate(() => document.activeElement?.blur());
  return { worst: worst(each), each };
}

/**
 * AC3: a drag of the map from an empty spot, one pointer move a frame; long tasks and the gaps between frames. The
 * long tasks of the press and the moves are also given apart from those of the release, which the page answers too
 * (its autosave looks at the map again at every release), not the map alone.
 */
async function drag(page) {
  const { empty } = await targets(page, 0);
  if (!empty) throw new Error('No empty spot on the map to drag from.');
  const transform = () => page.evaluate((MAP) => document.querySelector(`${MAP} > g`).getAttribute('transform'), MAP);
  const before = await transform();
  await page.mouse.move(empty.x, empty.y);
  await settle(page);
  const since = await now(page);
  await page.mouse.down();
  await page.evaluate(() => {
    window.__geoPerf.frames = [];
    window.__geoPerf.framing = true;
  });
  for (let index = 1; index <= DRAG_MOVES; index += 1) {
    await page.mouse.move(empty.x - index * DRAG_STEP, empty.y);
    await page.waitForTimeout(16);
  }
  const frames = await page.evaluate(() => {
    window.__geoPerf.framing = false;
    return window.__geoPerf.frames;
  });
  const released = await now(page);
  await page.mouse.up();
  const tasks = await longTasksSince(page, since);
  const moving = await longTasksSince(page, since, released);
  if ((await transform()) === before) throw new Error('The drag did not move the map.');
  const gaps = frames.slice(1).map((time, index) => time - frames[index]);
  return { worstTask: worst(tasks), blocked: sum(tasks), worstFrameGap: worst(gaps), worstTaskMoving: worst(moving), worstTaskRelease: worst(tasks.slice(moving.length)) };
}

/** AC4: wheel steps at the middle of the map; what each blocked in all (the sum of its long tasks) and its worst long task. */
async function wheel(page, out) {
  const steps = [];
  for (let index = 0; index < WHEEL_STEPS; index += 1) {
    const since = await now(page);
    await wheelStep(page, out);
    const tasks = await longTasksSince(page, since);
    steps.push({ blocked: sum(tasks), worstTask: worst(tasks) });
  }
  return steps;
}

/**
 * AC5: a fresh load of the map's page, from the start of the navigation until its names are drawn. The dev server
 * sends the app as hundreds of files, whose loading varies from one load to the next: the middle one of the loads.
 */
async function opening(page) {
  const loads = [];
  for (let load = 0; load < OPENINGS; load += 1) {
    await page.goto(page.url());
    await page.waitForFunction(() => window.__geoPerf.namesAt !== null);
    loads.push(Math.round(await page.evaluate(() => window.__geoPerf.namesAt)));
    await settle(page);
  }
  return { middle: [...loads].sort((a, b) => a - b)[Math.floor(OPENINGS / 2)], loads };
}

async function measure(browser, places) {
  const { context, page } = await openBoard(browser, { url: given.url, places, viewport: { width, height } });
  try {
    const open = await opening(page);
    if (ONLY_OPENING) return { open };
    const hoverOpen = await hovers(page);
    const keyboard = await tabs(page);
    const out = await wheel(page, true);
    const hoverOut = await hovers(page);
    const back = await wheel(page, false);
    const dragged = await drag(page);
    return { open, hoverOpen, hoverOut, keyboard, wheel: [...out, ...back], drag: dragged };
  } finally {
    await context.close();
  }
}

const { chromium } = loadPlaywright();
const browser = await chromium.launch();
const results = {};
try {
  // The dev server compiles the app at its first load: one visit that is not measured.
  await (await openBoard(browser, { url: given.url, places: 5, viewport: { width, height } })).context.close();
  // The sizes take turns in every run, so each run opens the Demo's own map and the large one side by side (AC5).
  for (let run = 0; run < runs; run += 1) {
    for (const places of sizes) {
      (results[places] ??= []).push(await measure(browser, places));
      process.stderr.write(`run ${run + 1}/${runs}, ${places} places: done\n`);
    }
  }
} finally {
  await browser.close();
}

const flag = (value, budget) => `${value}${value > budget ? ' OVER' : ''}`;
const rows = [];
for (const places of sizes) {
  results[places].forEach((run, index) => {
    const over5 = results[5] ? run.open.middle - results[5][index].open.middle : null;
    const opened = {
      [`AC5 opening (middle of ${OPENINGS} loads)`]: `${run.open.middle} (${run.open.loads.join(' ')})`,
      'AC5 over the 5-place map': over5 === null ? 'n/a' : places === 5 ? 0 : flag(over5, BUDGET.openingOver5),
    };
    if (ONLY_OPENING) {
      rows.push({ places, run: index + 1, ...opened });
      return;
    }
    const wheelBlocked = run.wheel.map((step) => step.blocked);
    rows.push({
      places,
      run: index + 1,
      'AC1 hover worst task (opening view)': flag(run.hoverOpen.worst, BUDGET.longTask),
      'AC1 hover worst task (6 steps out)': flag(run.hoverOut.worst, BUDGET.longTask),
      'AC2 Tab worst task': flag(run.keyboard.worst, BUDGET.longTask),
      'AC3 drag worst task': flag(run.drag.worstTask, BUDGET.longTask),
      'AC3 drag blocked in all': run.drag.blocked,
      'AC3 of which: press and moves / release': `${run.drag.worstTaskMoving} / ${run.drag.worstTaskRelease}`,
      'AC3 drag worst frame gap': flag(run.drag.worstFrameGap, BUDGET.frameGap),
      'AC4 wheel step blocked, worst': flag(Math.max(...wheelBlocked), BUDGET.wheelStep),
      'AC4 wheel steps blocked (6 out, 6 in)': wheelBlocked.join(' '),
      'AC4 wheel step worst single task': Math.max(...run.wheel.map((step) => step.worstTask)),
      ...opened,
    });
  });
}
console.log(`Geographic map, ${given.url}, ${width} x ${height}, ${runs} run(s). Milliseconds; a long task is the browser's own (over 50 ms), 0 = none.`);
console.log(`Budgets: long task ${BUDGET.longTask}, frame gap ${BUDGET.frameGap}, wheel step ${BUDGET.wheelStep}, opening over the 5-place map ${BUDGET.openingOver5}. OVER marks a number past its budget.`);
for (const row of rows) {
  console.log(`\n${row.places} places, run ${row.run}`);
  for (const [name, value] of Object.entries(row).slice(2)) console.log(`  ${name.padEnd(40)} ${value}`);
}
if (given.json) writeFileSync(given.json, JSON.stringify({ url: given.url, viewport: given.viewport, results }, null, 2));
