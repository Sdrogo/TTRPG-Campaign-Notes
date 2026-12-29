import { overlaps, type Point, type Rect, type Size } from './maps';

/** How far from the relation's middle the card opens, in pixels (ticket #499 design). */
export const CARD_GAP = 34;
/** The least room left between the card and the board's edge, in pixels. */
export const CARD_MARGIN = 8;

/**
 * Where a relation is on the board, in the board's own pixels: its middle,
 * points along its curve, and the boxes of what it shows to be pressed while
 * selected (its end handles, its bend handle, its labels).
 */
export interface RelationPlace {
  board: Size;
  middle: Point;
  points: Point[];
  controls?: Rect[];
  /** The two cards or groups it joins: an end is dropped on their sides (ticket #506). */
  ends?: Rect[];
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
 * Where the relation card opens (ticket #499, design handoff "Placement";
 * ticket #500 after QA): below the relation when there is room, else above,
 * else beside it on the freer side, always inside the board. "Room" means
 * the card covers there none of the relation's controls (a card opened on an
 * end handle had to be dragged away before the end could be moved) and none
 * of its line. Each way is tried twice: next to the relation's middle, then
 * past everything the relation takes, so a slanted relation, whose ends
 * reach under a card opened next to its middle, still gets its card below.
 * When the board has no such room, the card goes where it covers the fewest
 * controls, then the fewest of the two joined cards (ticket #506: an end is
 * dropped on their sides), then the least of the line; among places clear of
 * the relation it likewise prefers one clear of the two cards. Returns the
 * card's top left corner.
 */
export function placeRelationCard(
  card: Size,
  { board, middle, points, controls = [], ends = [] }: RelationPlace,
): Point {
  // Everything the relation takes on the board: its line and its controls, then its two cards too.
  const around = (boxes: Rect[]) => {
    const xs = [...points.map((p) => p.x), ...boxes.flatMap((box) => [box.x, box.x + box.width])];
    const ys = [...points.map((p) => p.y), ...boxes.flatMap((box) => [box.y, box.y + box.height])];
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  };
  const taken = around(controls);
  const all = around([...controls, ...ends]);
  const centeredX = middle.x - card.width / 2;
  const centeredY = middle.y - card.height / 2;
  const right = [
    { x: middle.x + CARD_GAP, y: centeredY },
    { x: taken.right + CARD_GAP, y: centeredY },
    { x: all.right + CARD_GAP, y: centeredY },
  ];
  const left = [
    { x: middle.x - CARD_GAP - card.width, y: centeredY },
    { x: taken.left - CARD_GAP - card.width, y: centeredY },
    { x: all.left - CARD_GAP - card.width, y: centeredY },
  ];
  const wanted = [
    { x: centeredX, y: middle.y + CARD_GAP },
    { x: centeredX, y: taken.bottom + CARD_GAP },
    { x: centeredX, y: all.bottom + CARD_GAP },
    { x: centeredX, y: middle.y - CARD_GAP - card.height },
    { x: centeredX, y: taken.top - CARD_GAP - card.height },
    { x: centeredX, y: all.top - CARD_GAP - card.height },
    ...(board.width - middle.x >= middle.x ? [...right, ...left] : [...left, ...right]),
  ];
  // A little air around the card counts as covered too.
  const AIR = 8;
  const covered = (at: Point) => {
    const box = { left: at.x - AIR, top: at.y - AIR, right: at.x + card.width + AIR, bottom: at.y + card.height + AIR };
    const under = (boxes: Rect[]) => boxes.filter((other) => overlaps({ ...at, ...card }, other, AIR)).length;
    return {
      controls: under(controls),
      ends: under(ends),
      line: points.filter((p) => p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom).length,
    };
  };
  let best = { at: keepInside(wanted[0], card, board), controls: Infinity, ends: Infinity, line: Infinity };
  for (const candidate of wanted) {
    // Pushed back inside the board, a card may land on the relation: then the next place is tried.
    const at = keepInside(candidate, card, board);
    const covers = covered(at);
    if (covers.controls === 0 && covers.ends === 0 && covers.line === 0) return at;
    const fewer = covers.controls - best.controls || covers.ends - best.ends || covers.line - best.line;
    if (fewer < 0) best = { at, ...covers };
  }
  return best.at;
}

/** Whether the card, at the best place the board has for it, still lies on one of the relation's controls (ticket #506). */
export function coversControls(card: Size, place: RelationPlace): boolean {
  const at = placeRelationCard(card, place);
  return (place.controls ?? []).some((control) => overlaps({ ...at, ...card }, control, 0));
}
