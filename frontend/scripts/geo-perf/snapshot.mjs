// Writes what the Demo's geographic map shows (ticket #569, AC8), so two
// builds can be compared with `diff -r`: for each board size and view, the
// names drawn (which, cut or whole, where), a digest of the whole drawing and
// a screenshot of the map. See README.md here.
//
//   node scripts/geo-perf/snapshot.mjs --out <folder> [--url http://localhost:5173] [--sizes 5,300]
//                                      [--viewports 1440x900,375x812]
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAP, loadPlaywright, openBoard, options, settle, wheelStep } from './lib.mjs';

const given = options({ url: 'http://localhost:5173', sizes: '5,300', viewports: '1440x900,375x812', out: '' });
if (!given.out) throw new Error('Say where to write: --out <folder>.');
mkdirSync(given.out, { recursive: true });

/** The names as drawn, in the order of the drawing, and the drawing itself. */
function shown(page) {
  return page.evaluate((MAP) => {
    const svg = document.querySelector(MAP);
    const names = [...svg.querySelectorAll('[data-label]')].map((name) => {
      const plate = name.querySelector('rect');
      return {
        name: name.getAttribute('data-label'),
        text: name.querySelector('text').textContent,
        // A cut name carries its whole text as its title.
        whole: name.querySelector('title')?.textContent ?? null,
        plate: ['x', 'y', 'width', 'height'].map((side) => plate.getAttribute(side)).join(' '),
      };
    });
    return { view: svg.querySelector('g').getAttribute('transform'), places: svg.querySelectorAll('[data-pin]').length, names, drawing: svg.innerHTML };
  }, MAP);
}

const { chromium } = loadPlaywright();
const browser = await chromium.launch();
try {
  for (const viewport of given.viewports.split(',')) {
    const [width, height] = viewport.split('x').map(Number);
    for (const places of given.sizes.split(',').map(Number)) {
      const { context, page } = await openBoard(browser, { url: given.url, places, viewport: { width, height } });
      // The pointer off the map, so nothing is hovered.
      await page.mouse.move(0, 0);
      for (const view of ['opening', '3-steps-out']) {
        if (view !== 'opening') for (let step = 0; step < 3; step += 1) await wheelStep(page, true);
        if (view !== 'opening') await page.mouse.move(0, 0);
        // The background picture and the fonts are in before anything is compared.
        await page.waitForFunction((MAP) => document.fonts.status === 'loaded' && [...document.querySelectorAll(`${MAP} image`)].every((image) => image.getBBox().width > 0), MAP);
        await settle(page);
        const { drawing, ...state } = await shown(page);
        const name = `${places}-places-${viewport}-${view}`;
        writeFileSync(join(given.out, `${name}.json`), JSON.stringify({ ...state, drawingDigest: createHash('sha256').update(drawing).digest('hex') }, null, 1));
        await page.locator(MAP).screenshot({ path: join(given.out, `${name}.png`) });
        console.log(`${name}: ${state.names.length} names drawn, ${state.places} places`);
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
}
