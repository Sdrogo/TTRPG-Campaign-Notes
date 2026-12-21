import type { Point, Rect, Size } from './maps';

/** How far from the relation's middle the card opens, in pixels (ticket #499 design). */
export const CARD_GAP = 34;
/** The least room left between the card and the board's edge, in pixels. */
export const CARD_MARGIN = 8;

/** Where a relation is on the board, in the board's own pixels: its middle and points along its curve. */
export interface RelationPlace {
  board: Size;
  middle: Point;
  points: Point[];
}

/** `position` moved the least it takes for a box of `size` to lie inside the board, its margin kept. */
export function keepInside(position: Point, size: Size, board: Size): Point {
  const within = (value: number, length: number, room: number) =>
    Math.max(CARD_MARGIN, Math.min(value, room - length - CARD_MARGIN));
  return {
    x: within(position.x, size.width, board.width),
    y: within(position.y, size.height, board.height),
  };
}

/**
 * Where the relation card opens (ticket #499, design handoff "Placement"):
 * below the relation's middle when there is room, else above, else beside it
 * on the freer side, always inside the board. "Room" means the card fits
 * there without covering the relation, so a vertical relation gets its card
 * on a side. When the board is too small to leave the relation uncovered,
 * the card goes where it covers the least of it. Returns the card's top left
 * corner.
 */
export function placeRelationCard(card: Size, { board, middle, points }: RelationPlace): Point {
  const centeredX = middle.x - card.width / 2;
  const centeredY = middle.y - card.height / 2;
  const right = { x: middle.x + CARD_GAP, y: centeredY };
  const left = { x: middle.x - CARD_GAP - card.width, y: centeredY };
  const wanted = [
    { x: centeredX, y: middle.y + CARD_GAP },
    { x: centeredX, y: middle.y - CARD_GAP - card.height },
    ...(board.width - middle.x >= middle.x ? [right, left] : [left, right]),
  ];
  // A little air around the card counts as covered too.
  const AIR = 8;
  const covered = (at: Point) => {
    const box: Rect = { x: at.x - AIR, y: at.y - AIR, width: card.width + 2 * AIR, height: card.height + 2 * AIR };
    return points.filter(
      (p) => p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height,
    ).length;
  };
  let best = { at: keepInside(wanted[0], card, board), covers: Infinity };
  for (const candidate of wanted) {
    // Pushed back inside the board, a card may land on the relation: then the next place is tried.
    const at = keepInside(candidate, card, board);
    const covers = covered(at);
    if (covers === 0) return at;
    if (covers < best.covers) best = { at, covers };
  }
  return best.at;
}
