import type { Rect, Size } from './maps';

/** The space kept between the cards and the board's edge or what is drawn over it. */
export const FIT_MARGIN = 12;

/** What a relationship map's board draws over its cards, each in the board's own pixels. */
export interface FitSurroundings {
  board: Size;
  /** The box around all the cards and groups, in the map's own units. */
  content: Size;
  /** The buttons along the top. */
  toolbar?: Rect | null;
  /** The help line along the bottom. */
  hint?: Rect | null;
  /** The zoom controls, in the bottom left corner. */
  controls?: Rect | null;
  /** The legend, in the bottom right corner. */
  legend?: Rect | null;
}

export interface FitPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * The room to leave on each side of a relationship map's board so that the
 * view fitted in what remains has no card under the board's own controls
 * (ticket #554). The toolbar takes a band at the top and the help line one at
 * the bottom. What stands in a bottom corner can be kept clear of in two ways,
 * with the cards beside it or above it: for each corner the way that leaves the
 * cards larger is taken, so a wide map on a phone keeps the whole width.
 */
export function fitPadding({ board, content, toolbar, hint, controls, legend }: FitSurroundings): FitPadding {
  const top = toolbar ? toolbar.y + toolbar.height + FIT_MARGIN : FIT_MARGIN;
  const above = (box: Rect | null | undefined) => (box ? board.height - box.y + FIT_MARGIN : FIT_MARGIN);
  const band = above(hint);
  const besideControls = controls ? controls.x + controls.width + FIT_MARGIN : FIT_MARGIN;
  const besideLegend = legend ? board.width - legend.x + FIT_MARGIN : FIT_MARGIN;
  const choices: FitPadding[] = [
    { top, left: besideControls, right: besideLegend, bottom: band },
    { top, left: besideControls, right: FIT_MARGIN, bottom: Math.max(band, above(legend)) },
    { top, left: FIT_MARGIN, right: besideLegend, bottom: Math.max(band, above(controls)) },
    { top, left: FIT_MARGIN, right: FIT_MARGIN, bottom: Math.max(band, above(controls), above(legend)) },
  ];
  const room = (padding: FitPadding): Size => ({
    width: board.width - padding.left - padding.right,
    height: board.height - padding.top - padding.bottom,
  });
  const zoom = ({ width, height }: Size) => Math.min(width / (content.width || 1), height / (content.height || 1));
  let best = choices[0];
  for (const choice of choices.slice(1)) {
    const [free, kept] = [room(choice), room(best)];
    const gain = zoom(free) - zoom(kept);
    if (gain > 0 || (gain === 0 && free.width * free.height > kept.width * kept.height)) best = choice;
  }
  const { width, height } = room(best);
  if (width <= 0 || height <= 0) {
    return { top: FIT_MARGIN, right: FIT_MARGIN, bottom: FIT_MARGIN, left: FIT_MARGIN };
  }
  return best;
}
