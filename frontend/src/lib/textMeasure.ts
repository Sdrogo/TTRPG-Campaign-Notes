import { textWidth } from './geoMaps';

// How wide a text is on screen, for what is drawn in SVG, which has no
// layout of its own (the plates behind a geographic map's names, ticket
// #543). Measured on a canvas kept off the page; where there is none (an
// old browser, the tests) a rough width from the number of characters.

let context: OffscreenCanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();

function measuringContext(): OffscreenCanvasRenderingContext2D | null {
  if (context === undefined) {
    context = typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(1, 1).getContext('2d');
  }
  return context;
}

/**
 * The width of `text` in the CSS `font` (`"600 16px 'EB Garamond', serif"`),
 * in pixels. Each text is measured once per font; `forgetTextWidths` drops
 * what was measured before a webfont arrived.
 */
export function measureText(text: string, font: string): number {
  const key = `${font}\n${text}`;
  const known = widths.get(key);
  if (known !== undefined) return known;
  const canvas = measuringContext();
  let width: number;
  if (canvas) {
    canvas.font = font;
    width = canvas.measureText(text).width;
  } else {
    width = textWidth(text, Number(/([\d.]+)px/.exec(font)![1]));
  }
  widths.set(key, width);
  return width;
}

/** Forgets every width measured so far: a webfont that just loaded changes them. */
export function forgetTextWidths(): void {
  widths.clear();
}
