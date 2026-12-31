import { describe, expect, it } from 'vitest';
import { FIT_MARGIN, fitPadding } from '../../lib/mapFit';

// The Demo map "Who wants the Ledger" on a 1440x900 screen (ticket #554).
const desktop = {
  board: { width: 1364, height: 639 },
  content: { width: 1400, height: 720 },
  toolbar: { x: 15, y: 15, width: 568, height: 30 },
  hint: { x: 356, y: 585, width: 652, height: 39 },
  controls: { x: 15, y: 546, width: 26, height: 78 },
  legend: { x: 1099, y: 472, width: 250, height: 152 },
};

describe('fitPadding', () => {
  it('keeps only a small margin on a board with nothing drawn over it', () => {
    expect(fitPadding({ board: { width: 800, height: 600 }, content: { width: 400, height: 300 } })).toEqual({
      top: FIT_MARGIN,
      right: FIT_MARGIN,
      bottom: FIT_MARGIN,
      left: FIT_MARGIN,
    });
  });

  it('leaves room for the toolbar above and the help line below', () => {
    const { toolbar, hint, board, content } = desktop;
    expect(fitPadding({ board, content, toolbar, hint })).toEqual({
      top: 45 + FIT_MARGIN,
      right: FIT_MARGIN,
      bottom: 639 - 585 + FIT_MARGIN,
      left: FIT_MARGIN,
    });
  });

  it('puts wide cards beside the zoom controls and the legend of a wide board', () => {
    expect(fitPadding(desktop)).toEqual({
      top: 45 + FIT_MARGIN,
      right: 1364 - 1099 + FIT_MARGIN,
      bottom: 639 - 585 + FIT_MARGIN,
      left: 41 + FIT_MARGIN,
    });
  });

  it('puts wide cards above the zoom controls and the legend of a phone, at the full width', () => {
    expect(
      fitPadding({
        board: { width: 349, height: 455 },
        content: { width: 1400, height: 720 },
        controls: { x: 15, y: 362, width: 26, height: 78 },
        legend: { x: 185, y: 399, width: 149, height: 41 },
      }),
    ).toEqual({ top: FIT_MARGIN, right: FIT_MARGIN, bottom: 455 - 362 + FIT_MARGIN, left: FIT_MARGIN });
  });

  it('chooses for each corner by itself: beside the narrow controls, above a wide legend', () => {
    expect(
      fitPadding({
        board: { width: 700, height: 600 },
        content: { width: 500, height: 600 },
        controls: { x: 15, y: 507, width: 26, height: 78 },
        legend: { x: 285, y: 520, width: 400, height: 65 },
      }),
    ).toEqual({ top: FIT_MARGIN, right: FIT_MARGIN, bottom: 600 - 520 + FIT_MARGIN, left: 41 + FIT_MARGIN });
  });

  it('keeps tall cards beside the zoom controls, at the full height', () => {
    // Tall cards, limited by the height: beside the controls they keep the whole height.
    const padding = fitPadding({
      board: { width: 1000, height: 400 },
      content: { width: 100, height: 800 },
      controls: { x: 15, y: 307, width: 26, height: 78 },
    });
    expect(padding).toEqual({ top: FIT_MARGIN, right: FIT_MARGIN, bottom: FIT_MARGIN, left: 41 + FIT_MARGIN });
  });

  it('falls back to the margin alone on a board too small to keep clear of its controls', () => {
    expect(
      fitPadding({
        board: { width: 60, height: 50 },
        content: { width: 500, height: 300 },
        toolbar: { x: 0, y: 0, width: 60, height: 45 },
        controls: { x: 15, y: 0, width: 40, height: 45 },
      }),
    ).toEqual({ top: FIT_MARGIN, right: FIT_MARGIN, bottom: FIT_MARGIN, left: FIT_MARGIN });
  });

  it('fits cards with no size yet as if they had one', () => {
    expect(fitPadding({ board: { width: 800, height: 600 }, content: { width: 0, height: 0 } }).left).toBe(FIT_MARGIN);
  });
});
