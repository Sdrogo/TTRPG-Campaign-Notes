import type { MapArrow } from '../types/map';
import {
  LABEL_SIGN_WIDTH,
  clearSpot,
  curveAngleAt,
  curveSpotFrom,
  labelLeader,
  labelOnCurve,
  labelSize,
  overlaps,
  placeLabel,
  pointOnCurve,
  projectOnCurve,
  readableAngle,
  squareAt,
  turnedSize,
  type Curve,
  type Point,
  type Rect,
  type Size,
} from './maps';

/** The Master-only mark's circle, in pixels (ticket #499). */
export const MARK_SIZE = 22;
/** How far from its end an end handle sits on the line, on screen: with a mouse, on a touch screen. */
export const END_HANDLE_AWAY = { mouse: 22, touch: 30 };
/** The pressable area of a relation's bend handle and end handles, on screen. */
export const HANDLE_AREA = { mouse: 28, touch: 44 };
/** The room the bend handle's disc keeps from a label or the mark each way, on screen. */
const BEND_HANDLE_CLEARANCE = 13;

/** Which of an arrow's two labels: the one pointing at `to`, or the reverse one of a two-way arrow. */
export type LabelWhich = 'label' | 'reverse';

/** Where a label is along its relation (0 to 1), how far to its side, and how far past the end it is at, if it is. */
export interface LabelSpot {
  position: number;
  offset: number;
  past: number | null;
}

/** How near the center of its card a label has no direction to it: a fixed one is shown (ticket #529). */
const SIGN_STILL = 12;

/**
 * The sign of the card a label of a two-way relation is towards (ticket
 * #529): the way to it on the map, in whole degrees (0 right, 90 down), and
 * which side of the label's text it is on, the one the card is.
 */
export interface LabelSign {
  angle: number;
  side: 'left' | 'right';
}

export interface PlacedLabel {
  which: LabelWhich;
  text: string;
  /** Its center, on the map. */
  at: Point;
  /** How far it is turned, in degrees: 0 unless the labels go along the relation. */
  angle: number;
  /** The upright box it takes, turned or not, its sign included: `at` is the middle of the words, not of the box. */
  box: Rect;
  /** Which card it is towards, on a two-way relation. */
  sign: LabelSign | null;
  /** From the curve to its box, when it was dragged far enough away (ticket #500 AC6). */
  leader: ReturnType<typeof labelLeader>;
  /** Whether it was dropped past an end of the relation, where that end's card is (ticket #519). */
  pastEnd: boolean;
}

const centerOf = (box: Rect): Point => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
/** The way from `a` to `b`, in whole degrees: 0 right, 90 down. Two equal points have none: 0. */
const wayTo = (a: Point, b: Point) => Math.round((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) + 0;

/**
 * Where a relation's labels and its Master-only mark are (moved out of
 * `MapArrow`, ticket #500 after QA, so the relation card can open clear of
 * them; its handles are placed around them, `layoutHandles`). A dragged label sits where it was dropped, or where
 * `dragging` has it now; the others slide along the arrow until no card
 * covers them (nor another label, nor the mark). The mark owns the middle,
 * unless a label was dragged onto it.
 *
 * On a two-way relation (ticket #529) each label has the sign of the card it
 * is towards beside its words, which stay where they would be without it.
 * `signs` is the way to that card for both labels, a missing one included,
 * for the relation card's fields; null on any other relation.
 */
export function layoutRelation(
  arrow: MapArrow,
  curve: Curve,
  source: Rect,
  target: Rect,
  dragging: ({ which: LabelWhich } & LabelSpot) | null = null,
): { labels: PlacedLabel[]; markAt: Point | null; signs: Record<LabelWhich, number> | null } {
  const { from, to } = curve;
  const savedSpot = (position: number | null, offset: number | null, past: number | null): LabelSpot | null =>
    position === null ? null : { position, offset: offset ?? 0, past };
  const wanted: { which: LabelWhich; text: string; preferred: number; saved: LabelSpot | null }[] = [];
  if (arrow.direction === 'both') {
    if (arrow.label) {
      wanted.push({
        which: 'label',
        text: arrow.label,
        preferred: 0.75,
        saved: savedSpot(arrow.labelPosition, arrow.labelOffset, arrow.labelPast),
      });
    }
    if (arrow.reverseLabel) {
      wanted.push({
        which: 'reverse',
        text: arrow.reverseLabel,
        preferred: 0.25,
        saved: savedSpot(arrow.reverseLabelPosition, arrow.reverseLabelOffset, arrow.reverseLabelPast),
      });
    }
  } else if (arrow.label) {
    wanted.push({
      which: 'label',
      text: arrow.label,
      preferred: 0.5,
      saved: savedSpot(arrow.labelPosition, arrow.labelOffset, arrow.labelPast),
    });
  }
  const avoid: Rect[] = [source, target];
  // The area the two cards span, stretched to the curve's middle.
  const middle = pointOnCurve(curve, 0.5);
  const left = Math.min(source.x, target.x, middle.x);
  const top = Math.min(source.y, target.y, middle.y);
  const within: Rect = {
    x: left,
    y: top,
    width: Math.max(source.x + source.width, target.x + target.width, middle.x) - left,
    height: Math.max(source.y + source.height, target.y + target.height, middle.y) - top,
  };
  const spotOf = (which: LabelWhich, saved: LabelSpot | null): LabelSpot | null =>
    dragging?.which === which ? dragging : saved;
  const placed = new Map<LabelWhich, Point>();
  // A label along the relation takes the slope of the curve's point nearest
  // to it (the one its leader line reaches), turned to read left to right.
  const along = arrow.labelOrientation === 'along';
  // To a tenth of a degree, so a label on a flat stretch is not turned at all.
  const turn = (t: number) => Math.round(readableAngle(curveAngleAt(curve, t)) * 10) / 10;
  const angleNear = (at: Point) => (along ? turn(projectOnCurve(curve, at)) : 0);
  const signed = arrow.direction === 'both';
  // From the first card to the second, for a label with no place of its own to point from.
  const across = { label: wayTo(centerOf(source), centerOf(target)), reverse: wayTo(centerOf(target), centerOf(source)) };
  // Straight from the label to the center of its card, or, right on that center, the way from the other card.
  const signAt = (which: LabelWhich, at: Point, labelAngle: number): LabelSign | null => {
    if (!signed) return null;
    const card = centerOf(which === 'label' ? target : source);
    const angle = Math.hypot(card.x - at.x, card.y - at.y) < SIGN_STILL ? across[which] : wayTo(at, card);
    // As the label is read: on the left only for a card clearly there, not almost straight above or below.
    return { angle, side: Math.cos(((angle - labelAngle) * Math.PI) / 180) < -0.15 ? 'left' : 'right' };
  };
  // A label's own box at `at`, before it is turned: its wrapped text, and its sign on one side.
  const ownBox = (which: LabelWhich, text: string, at: Point, angle: number): { center: Point; size: Size } => {
    const size = labelSize(text);
    const sign = signAt(which, at, angle);
    if (!sign) return { center: at, size };
    const shift = ((sign.side === 'left' ? -1 : 1) * LABEL_SIGN_WIDTH) / 2;
    const turned = (angle * Math.PI) / 180;
    return {
      center: { x: at.x + Math.cos(turned) * shift, y: at.y + Math.sin(turned) * shift },
      size: { ...size, width: size.width + LABEL_SIGN_WIDTH },
    };
  };
  // The upright box a label takes at `at`: its own, turned with it.
  const boxOf = (which: LabelWhich, text: string, at: Point, angle = angleNear(at)): Rect => {
    const own = ownBox(which, text, at, angle);
    const size = turnedSize(own.size, angle);
    return { x: own.center.x - size.width / 2, y: own.center.y - size.height / 2, ...size };
  };
  const reserve = (which: LabelWhich, text: string, at: Point) => avoid.push(boxOf(which, text, at));
  // The labels that were dragged, which alone can have a leader line (AC7).
  const draggedLabels = new Set<LabelWhich>();
  const pastEnd = new Set<LabelWhich>();
  for (const { which, text, saved } of wanted) {
    const spot = spotOf(which, saved);
    if (spot === null) continue;
    const at = labelOnCurve(from, to, curve, spot.position, spot.offset, spot.past);
    placed.set(which, at);
    draggedLabels.add(which);
    if (spot.past !== null) pastEnd.add(which);
    reserve(which, text, at);
  }
  // The Master-only mark owns the middle: a label placed by the board keeps clear of it.
  if (arrow.masterOnly) avoid.push(squareAt(middle, MARK_SIZE));
  for (const { which, text, preferred, saved } of wanted) {
    if (spotOf(which, saved) !== null) continue;
    // Placed with the room it takes turned the way the curve goes at its preferred place.
    const angle = along ? turn(preferred) : 0;
    const room = (at: Point) => boxOf(which, text, at, angle);
    const at = placeLabel(from, to, preferred, room, avoid, within, curve.control, curve.control2);
    placed.set(which, at);
    reserve(which, text, at);
  }
  const labels = wanted.map(({ which, text }): PlacedLabel => {
    const at = placed.get(which)!;
    const angle = angleNear(at);
    const own = ownBox(which, text, at, angle);
    return {
      which,
      text,
      at,
      angle,
      box: boxOf(which, text, at, angle),
      sign: signAt(which, at, angle),
      leader: draggedLabels.has(which) ? labelLeader(curve, own.center, own.size, angle, at) : null,
      pastEnd: pastEnd.has(which),
    };
  });
  const labelBoxes = labels.map(({ box }) => box);
  // A label dragged onto the middle keeps it: the mark then sits beside it, on the start side.
  const markAt = arrow.masterOnly
    ? pointOnCurve(curve, clearSpot(curve, labelBoxes, MARK_SIZE / 2 + 4, -1))
    : null;
  const signOf = (which: LabelWhich) => labels.find((label) => label.which === which)?.sign?.angle ?? across[which];
  return { labels, markAt, signs: signed ? { label: signOf('label'), reverse: signOf('reverse') } : null };
}

/** An end handle: where on the curve, and its pressable area, centered there, in map units. */
export interface PlacedEndHandle extends Size {
  at: Point;
}

/** The bend handle: the point `t` of the curve it belongs to, and how far beside it the handle sits. */
export interface PlacedBendHandle {
  t: number;
  off: Point;
}

/** The size of a handle centered on `at` with `across` and `down` free each way: cut on the side with more room left. */
function cut(size: Size, across: number, down: number): Size {
  if (across >= size.width / 2 || down >= size.height / 2) return size;
  return across >= down ? { ...size, width: 2 * across } : { ...size, height: 2 * down };
}

/**
 * The two end handles of the selected relation (ticket #506). Each starts a
 * little way from its card and slides along the line until its area is off
 * both cards, which are drawn over it, while the two areas stay apart. On a
 * line with no room for two whole areas they are cut, as little as the
 * line lets them, never under a card nor on each other.
 */
function layoutEnds(
  curve: Curve,
  boxes: Rect[],
  area: number,
  away: number,
): { from: PlacedEndHandle; to: PlacedEndHandle } {
  const whole = { width: area, height: area };
  const slide = (end: 'from' | 'to'): Point | null => {
    const step = end === 'from' ? 0.005 : -0.005;
    for (let t = curveSpotFrom(curve, end, away); t >= 0 && t <= 1; t += step) {
      const at = pointOnCurve(curve, t);
      if (!boxes.some((box) => overlaps(squareAt(at, area), box, 0))) return at;
    }
    return null;
  };
  const from = slide('from');
  const to = slide('to');
  if (from && to && !overlaps(squareAt(from, area), squareAt(to, area), 0)) {
    return { from: { at: from, ...whole }, to: { at: to, ...whole } };
  }
  // The pair of places whose smaller area is the biggest.
  const STEPS = 40;
  const places = Array.from({ length: STEPS - 1 }, (_, i) => pointOnCurve(curve, (i + 1) / STEPS));
  const roomAt = (at: Point, other: Point): Size => {
    // Halfway to the other handle first, the same for both, then what the cards leave.
    let size = cut(whole, Math.abs(at.x - other.x) / 2, Math.abs(at.y - other.y) / 2);
    for (const box of boxes) {
      size = cut(
        size,
        Math.max(0, box.x - at.x, at.x - box.x - box.width),
        Math.max(0, box.y - at.y, at.y - box.y - box.height),
      );
    }
    return size;
  };
  const smaller = (size: Size) => Math.min(size.width, size.height);
  // Cards lying on each other leave no room anywhere: whole areas, as far apart as the line allows.
  let best = { from: { at: pointOnCurve(curve, 0.25), ...whole }, to: { at: pointOnCurve(curve, 0.75), ...whole } };
  let most = 0;
  places.forEach((a, i) => {
    for (const b of places.slice(i + 1)) {
      const sizes = [roomAt(a, b), roomAt(b, a)] as const;
      const least = Math.min(smaller(sizes[0]), smaller(sizes[1]));
      // More than a rounding error: the first of equal places is kept, the nearest to the first card.
      if (least > most + 0.001) {
        most = least;
        best = { from: { at: a, ...sizes[0] }, to: { at: b, ...sizes[1] } };
      }
    }
  });
  return best;
}

/**
 * Where the handles of the selected relation sit (ticket #506, design v1):
 * the two end handles first (`layoutEnds`), then the bend handle, whose area
 * never lies on theirs nor under a card. It is on the line, past what is on
 * the middle, toward the end or else toward the start; when the line has no
 * such place it is beside the middle of it, joined by a stem. Null when
 * there is no room there either. `onScreen` gives, in map units, a size that
 * is constant on screen (`useOnScreenSize`).
 */
export function layoutHandles(
  curve: Curve,
  source: Rect,
  target: Rect,
  { labels, markAt }: Pick<ReturnType<typeof layoutRelation>, 'labels' | 'markAt'>,
  onScreen: (mouse: number, touch?: number) => number,
): { from: PlacedEndHandle; to: PlacedEndHandle; bend: PlacedBendHandle | null } {
  const area = onScreen(HANDLE_AREA.mouse, HANDLE_AREA.touch);
  const middle = pointOnCurve(curve, 0.5);
  // A relation from a card to its own group runs inside the group's frame, which covers nothing.
  const boxes = [source, target].filter(
    (box) => !(middle.x > box.x && middle.x < box.x + box.width && middle.y > box.y && middle.y < box.y + box.height),
  );
  const ends = layoutEnds(curve, boxes, area, onScreen(END_HANDLE_AWAY.mouse, END_HANDLE_AWAY.touch));
  const onLine = [...labels.map(({ box }) => box), ...(markAt ? [squareAt(markAt, MARK_SIZE)] : [])];
  const taken = [...[ends.from, ends.to].map(endHandleBox), ...boxes];
  // Side by side is apart, whatever the rounding.
  const free = (at: Point, others: Rect[]) =>
    !others.some((box) => overlaps(squareAt(at, area), box, -area / 1000));
  const clearance = onScreen(BEND_HANDLE_CLEARANCE);
  for (const toward of [1, -1] as const) {
    const t = clearSpot(curve, onLine, clearance, toward);
    const at = pointOnCurve(curve, t);
    if (free(at, taken) && !onLine.some((box) => overlaps(squareAt(at, 2 * clearance), box, 0))) {
      return { ...ends, bend: { t, off: { x: 0, y: 0 } } };
    }
  }
  const across = ((curveAngleAt(curve, 0.5) + 90) * Math.PI) / 180;
  for (let far = area; far <= 3 * area; far += area / 4) {
    for (const side of [1, -1]) {
      const off = { x: Math.cos(across) * side * far, y: Math.sin(across) * side * far };
      if (free({ x: middle.x + off.x, y: middle.y + off.y }, [...taken, ...onLine])) {
        return { ...ends, bend: { t: 0.5, off } };
      }
    }
  }
  return { ...ends, bend: null };
}

/** The pressable area of an end handle, on the map. */
function endHandleBox({ at, width, height }: PlacedEndHandle): Rect {
  return { x: at.x - width / 2, y: at.y - height / 2, width, height };
}

/**
 * What the selected relation shows to be pressed, as boxes on the map: its
 * two end handles, its bend handle (when there is room for it) and its
 * labels. `onScreen` gives, in map units, a size that is constant on screen
 * (`useOnScreenSize`). The relation card opens clear of these, and the
 * Legend folds when it covers one.
 */
export function relationControls(
  arrow: MapArrow,
  curve: Curve,
  source: Rect,
  target: Rect,
  onScreen: (mouse: number, touch?: number) => number,
): Rect[] {
  const placed = layoutRelation(arrow, curve, source, target);
  const { from, to, bend } = layoutHandles(curve, source, target, placed, onScreen);
  const handles = [from, to].map(endHandleBox);
  if (bend) {
    const at = pointOnCurve(curve, bend.t);
    const area = onScreen(HANDLE_AREA.mouse, HANDLE_AREA.touch);
    handles.push(squareAt({ x: at.x + bend.off.x, y: at.y + bend.off.y }, area));
  }
  return [...handles, ...placed.labels.map(({ box }) => box)];
}
