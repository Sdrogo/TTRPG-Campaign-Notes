// Shared by `measure.mjs` and `snapshot.mjs` (ticket #569): opening the Demo's
// geographic map in Chromium with the synthetic board loaded, and the small
// page-side helpers both use. See README.md in this folder.
import { createRequire } from 'node:module';
import { GEO_PERF_BOARDS, GEO_PERF_SEED, extendGeoMap } from '../../src/test/geoPerfBoard.ts';

export { GEO_PERF_BOARDS, GEO_PERF_SEED };

/** Playwright is not a dependency of the app: it is taken from NODE_PATH, else from /opt/node-tools. */
export function loadPlaywright() {
  for (const from of [import.meta.url, '/opt/node-tools/']) {
    try {
      return createRequire(from)('playwright');
    } catch {
      // Not there: try the next place.
    }
  }
  throw new Error('Playwright not found: set NODE_PATH to a node_modules folder that holds it.');
}

/** `--name value` pairs after the script's name, over the defaults given. */
export function options(defaults) {
  const given = { ...defaults };
  const args = process.argv.slice(2);
  for (let index = 0; index < args.length; index += 2) {
    const name = args[index].replace(/^--/, '');
    if (!(name in defaults) || args[index + 1] === undefined) {
      throw new Error(`Unknown or incomplete option ${args[index]}. Options: ${Object.keys(defaults).map((key) => `--${key}`).join(' ')}`);
    }
    given[name] = args[index + 1];
  }
  return given;
}

/** The totals of the board with `places` places: 5 is the Demo's own map, untouched. */
export function totalsOf(places) {
  if (places === 5) return null;
  const totals = GEO_PERF_BOARDS[places];
  if (!totals) throw new Error(`No board of ${places} places: 5, ${Object.keys(GEO_PERF_BOARDS).join(', ')}.`);
  return totals;
}

/**
 * Runs in the page before any of its scripts. The Demo answers its requests
 * in the browser, with no network to intercept, so the generated items are
 * added where the answer is read: to the geographic map's content
 * (`.../geo`), the only answer with a plane and places. Also keeps what the
 * measurements read afterwards: the map as the Demo gave it, the browser's
 * long tasks, the frames drawn while asked, and when the names were first
 * drawn.
 */
function pageSetup(extra) {
  const perf = { raw: null, longTasks: [], frames: [], framing: false, namesAt: null };
  window.__geoPerf = perf;
  const readJson = Response.prototype.json;
  Response.prototype.json = async function json() {
    const body = await readJson.call(this);
    if (body && body.plane_width && Array.isArray(body.pins) && Array.isArray(body.areas) && Array.isArray(body.links)) {
      perf.raw = JSON.parse(JSON.stringify(body));
      if (extra) {
        body.areas = body.areas.concat(extra.areas);
        body.pins = body.pins.concat(extra.pins);
        body.links = body.links.concat(extra.links);
      }
    }
    return body;
  };
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) perf.longTasks.push({ start: entry.startTime, duration: entry.duration });
  }).observe({ type: 'longtask', buffered: true });
  const frame = (time) => {
    if (perf.framing) perf.frames.push(time);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // The names are drawn once the first of them is in the page and a frame has been shown.
  const seen = new MutationObserver(() => {
    if (!document.querySelector('[data-label]')) return;
    seen.disconnect();
    requestAnimationFrame(() => requestAnimationFrame(() => (perf.namesAt = performance.now())));
  });
  seen.observe(document, { childList: true, subtree: true });
}

/** Waits until the page has nothing left to do: two frames and a pause, twice (deferred work follows the first). */
export async function settle(page) {
  for (let pass = 0; pass < 2; pass += 1) {
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 250)))));
  }
}

const MAP = 'svg[role="application"]';

/**
 * Opens the Demo on its geographic map, past the tour, and waits for its places (not for its names: a crowded map
 * on a phone has room for none).
 */
async function openDemoMap(page, url) {
  await page.goto(`${url}/demo?step=geoMap`);
  await page.getByRole('button', { name: 'Salta il tour' }).click();
  await page.waitForSelector(`${MAP} [data-pin]`, { state: 'attached' });
  await settle(page);
}

/**
 * A page on the Demo's geographic map "Tokyo di notte", as the Master, in
 * Italian, with the board of `places` places (5: the Demo's own). The items
 * added are the generator's (`extendGeoMap`, fixed seed) for the map the Demo
 * gives, read in a first visit.
 */
export async function openBoard(browser, { url, places, viewport, seed = GEO_PERF_SEED }) {
  const totals = totalsOf(places);
  let extra = null;
  if (totals) {
    const first = await browser.newContext({ locale: 'it-IT', viewport });
    const probe = await first.newPage();
    await probe.addInitScript(pageSetup, null);
    await openDemoMap(probe, url);
    const raw = await probe.evaluate(() => window.__geoPerf.raw);
    await first.close();
    const board = extendGeoMap(raw, totals, seed);
    extra = {
      areas: board.areas.slice(raw.areas.length),
      pins: board.pins.slice(raw.pins.length),
      links: board.links.slice(raw.links.length),
    };
  }
  const context = await browser.newContext({ locale: 'it-IT', viewport });
  const page = await context.newPage();
  await page.addInitScript(pageSetup, extra);
  await openDemoMap(page, url);
  const counts = await page.evaluate(() => {
    const raw = window.__geoPerf.raw;
    return { places: document.querySelectorAll('[data-pin]').length, given: raw.pins.length };
  });
  const expected = totals ? totals.pins : counts.given;
  if (counts.places !== expected) throw new Error(`The map shows ${counts.places} places, not ${expected}.`);
  return { context, page };
}

/** One wheel step at the middle of the map: `out` zooms out. Waits for the map to settle. */
export async function wheelStep(page, out) {
  const box = await page.locator(MAP).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, out ? 100 : -100);
  await settle(page);
}

export { MAP };
