/**
 * Lining up the cards of a free map (ticket #501): the guides that show while
 * a card or a group is dragged, and the align and distribute commands.
 */

import { absolutePosition, type Point, type Rect, type Size } from './maps';
import type { Board, MapCard } from '../types/map';

/** How close, in pixels on screen, a dragged edge or center comes to another card's before it snaps. */
export const SNAP_DISTANCE = 6;

/** A line that shows what a dragged card lines up with: at `at` on its axis, from `from` to `to` along the other. */
export interface Guide {
  /** `x` for an upright line, `y` for a level one. */
  axis: 'x' | 'y';
  at: number;
  from: number;
  to: number;
}

/** The align commands: three across, three down. */
export type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

type Axis = 'x' | 'y';
const length = (axis: Axis) => (axis === 'x' ? 'width' : 'height');
const across = (axis: Axis): Axis => (axis === 'x' ? 'y' : 'x');
const start = (box: Rect, axis: Axis) => box[axis];
const middle = (box: Rect, axis: Axis) => box[axis] + box[length(axis)] / 2;
const end = (box: Rect, axis: Axis) => box[axis] + box[length(axis)];

/** The smallest box holding all of `boxes`. */
export function boundingBox(boxes: Rect[]): Rect {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => end(box, 'x'))) - x,
    height: Math.max(...boxes.map((box) => end(box, 'y'))) - y,
  };
}

/** The nearest line of `others` within `reach` of the dragged box on one axis: an edge for an edge, a center for the center. */
function nearestLine(box: Rect, others: Rect[], reach: number, axis: Axis): { shift: number; at: number } | null {
  let best: { shift: number; at: number; away: number } | null = null;
  for (const other of others) {
    // Of two lines as close, the one of the nearer card.
    const away = Math.abs(middle(other, across(axis)) - middle(box, across(axis)));
    const edges = [start(other, axis), end(other, axis)];
    const pairs = [
      ...edges.map((at) => [start(box, axis), at]),
      ...edges.map((at) => [end(box, axis), at]),
      [middle(box, axis), middle(other, axis)],
    ];
    for (const [own, at] of pairs) {
      const shift = at - own;
      if (Math.abs(shift) > reach) continue;
      const closer = best ? Math.abs(shift) - Math.abs(best.shift) || away - best.away : -1;
      if (closer < 0) best = { shift, at, away };
    }
  }
  return best;
}

/**
 * How far to move a dragged box so that it lines up with one of `others`,
 * each axis by itself, when an edge or the center is within `reach` of it;
 * and the guides to show, each as long as everything standing on its line.
 */
export function snapToCards(box: Rect, others: Rect[], reach: number): { shift: Point; guides: Guide[] } {
  const x = nearestLine(box, others, reach, 'x');
  const y = nearestLine(box, others, reach, 'y');
  const shift = { x: x?.shift ?? 0, y: y?.shift ?? 0 };
  const placed = { ...box, x: box.x + shift.x, y: box.y + shift.y };
  const guide = (axis: Axis, at: number): Guide => {
    const on = others.filter((other) =>
      [start(other, axis), middle(other, axis), end(other, axis)].some((line) => Math.abs(line - at) < 0.01),
    );
    const span = boundingBox([placed, ...on]);
    return { axis, at, from: start(span, across(axis)), to: end(span, across(axis)) };
  };
  return { shift, guides: [...(x ? [guide('x', x.at)] : []), ...(y ? [guide('y', y.at)] : [])] };
}

/** The chosen cards' boxes on the map, whatever group they are in. */
function boxesOf(board: Board, cardIds: string[], sizeOf: (cardId: string) => Size) {
  const ids = new Set(cardIds);
  return board.cards
    .filter((card) => ids.has(card.id))
    .map((card) => ({ id: card.id, ...absolutePosition(board, card), ...sizeOf(card.id) }));
}

/** The board with each card moved by its own `shifts` along `axis`: it stays in its group. */
function shiftCards(board: Board, shifts: Map<string, number>, axis: Axis): Board {
  return {
    ...board,
    cards: board.cards.map((card): MapCard => {
      const shift = shifts.get(card.id) ?? 0;
      // A card already there is left alone, whatever the rounding says.
      return Math.abs(shift) > 0.001 ? { ...card, [axis]: card[axis] + shift } : card;
    }),
  };
}

/**
 * Lines up the chosen cards on one edge, or on the middle, of the box they
 * take together. Cards in a group line up by their place on the map and stay
 * in it (AC14).
 */
export function alignCards(board: Board, cardIds: string[], edge: AlignEdge, sizeOf: (cardId: string) => Size): Board {
  const boxes = boxesOf(board, cardIds, sizeOf);
  const all = boundingBox(boxes);
  const axis: Axis = edge === 'left' || edge === 'center' || edge === 'right' ? 'x' : 'y';
  const line =
    edge === 'left' || edge === 'top' ? start : edge === 'right' || edge === 'bottom' ? end : middle;
  return shiftCards(board, new Map(boxes.map((box) => [box.id, line(all, axis) - line(box, axis)])), axis);
}

/**
 * Spaces the chosen cards evenly: the first and the last stay, the gaps
 * between one card and the next become equal (all overlapping by the same
 * amount when there is no room between them).
 */
export function distributeCards(
  board: Board,
  cardIds: string[],
  direction: 'horizontal' | 'vertical',
  sizeOf: (cardId: string) => Size,
): Board {
  const axis: Axis = direction === 'horizontal' ? 'x' : 'y';
  const boxes = boxesOf(board, cardIds, sizeOf).sort((a, b) => middle(a, axis) - middle(b, axis));
  const taken = boxes.reduce((sum, box) => sum + box[length(axis)], 0);
  const gap = (end(boxes[boxes.length - 1], axis) - start(boxes[0], axis) - taken) / (boxes.length - 1);
  const shifts = new Map<string, number>();
  let at = start(boxes[0], axis);
  for (const box of boxes) {
    shifts.set(box.id, at - start(box, axis));
    at += box[length(axis)] + gap;
  }
  return shiftCards(board, shifts, axis);
}
