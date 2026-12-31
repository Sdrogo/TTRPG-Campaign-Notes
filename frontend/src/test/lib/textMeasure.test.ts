import { afterEach, describe, expect, it, vi } from 'vitest';

// The module keeps its canvas once it has one: each test loads it afresh.
async function load() {
  vi.resetModules();
  return import('../../lib/textMeasure');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('measureText (ticket #543)', () => {
  it('guesses the width from the font size where there is no canvas', async () => {
    const { measureText } = await load();
    // jsdom has no OffscreenCanvas: 0.58 of the font size per character.
    expect(measureText('abcd', "500 10px 'Inter', sans-serif")).toBeCloseTo(23.2);
    expect(measureText('abcd', "italic 400 12.5px 'Inter', sans-serif")).toBeCloseTo(29);
  });

  it('measures on a canvas kept off the page, once per text and font', async () => {
    const measure = vi.fn((text: string) => ({ width: text.length * 7 }));
    const fonts: string[] = [];
    class Canvas {
      getContext() {
        return {
          set font(value: string) {
            fonts.push(value);
          },
          measureText: measure,
        };
      }
    }
    vi.stubGlobal('OffscreenCanvas', Canvas);
    const { measureText, forgetTextWidths } = await load();
    expect(measureText('Ginza', '500 13px Inter')).toBe(35);
    expect(measureText('Ginza', '500 13px Inter')).toBe(35);
    expect(measure).toHaveBeenCalledTimes(1);
    expect(fonts).toEqual(['500 13px Inter']);
    // Another font is another measure.
    measureText('Ginza', '600 16px Garamond');
    expect(measure).toHaveBeenCalledTimes(2);
    // A webfont arrived: what was measured before is measured again.
    forgetTextWidths();
    measureText('Ginza', '500 13px Inter');
    expect(measure).toHaveBeenCalledTimes(3);
  });
});
