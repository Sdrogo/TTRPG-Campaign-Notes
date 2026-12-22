import type { MapArrow } from '../types/map';
import {
  clearSpot,
  curveAngleAt,
  curveLength,
  curveSpotFrom,
  labelLeader,
  labelOnCurve,
  labelSize,
  placeLabel,
  pointOnCurve,
  projectOnCurve,
  readableAngle,
  squareAt,
  turnedSize,
  type Curve,
  type Point,
  type Rect,
} from './maps';

/** The Master-only mark's circle, in pixels (ticket #499). */
export const MARK_SIZE = 22;
/** How far from its end an end handle sits on the line, on screen: with a mouse, on a touch screen. */
export const END_HANDLE_AWAY = { mouse: 22, touch: 30 };
/** The pressable area of a relation's bend handle and end handles, on screen. */
export const HANDLE_AREA = { mouse: 28, touch: 44 };
/** Under this much line on screen the bend handle gives its room to the end handles. */
export const BEND_HANDLE_ROOM = 96;

/** Which of an arrow's two labels: the one pointing at `to`, or the reverse one of a two-way arrow. */
export type LabelWhich = 'label' | 'reverse';

/** Where a label is along its relation (0 to 1) and how far to its side. */
export interface LabelSpot {
  position: number;
  offset: number;
}

export interface PlacedLabel {
  which: LabelWhich;
  text: string;
  /** Its center, on the map. */
  at: Point;
  /** How far it is turned, in degrees: 0 unless the labels go along the relation. */
  angle: number;
  /** The upright box it takes, turned or not. */
  box: Rect;
  /** From the curve to its box, when it was dragged far enough away (ticket #500 AC6). */
  leader: ReturnType<typeof labelLeader>;
}

/**
 * Where a relation's labels, its Master-only mark and its bend handle are
 * (moved out of `MapArrow`, ticket #500 after QA, so the relation card can
 * open clear of them). A dragged label sits where it was dropped, or where
 * `dragging` has it now; the others slide along the arrow until no card
 * covers them (nor another label, nor the mark). The mark owns the middle,
 * unless a label was dragged onto it; the bend handle sits on the curve just
 * past whatever is on its middle, toward the end.
 */
export function layoutRelation(
  arrow: MapArrow,
  curve: Curve,
  source: Rect,
  target: Rect,
  dragging: ({ which: LabelWhich } & LabelSpot) | null = null,
): { labels: PlacedLabel[]; markAt: Point | null; handleT: number } {
  const { from, to } = curve;
  const savedSpot = (position: number | null, offset: number | null): LabelSpot | null =>
    position === null ? null : { position, offset: offset ?? 0 };
  const wanted: { which: LabelWhich; text: string; preferred: number; saved: LabelSpot | null }[] = [];
  if (arrow.direction === 'both') {
    if (arrow.label) {
      wanted.push({
        which: 'label',
        text: arrow.label,
        preferred: 0.75,
        saved: savedSpot(arrow.labelPosition, arrow.labelOffset),
      });
    }
    if (arrow.reverseLabel) {
      wanted.push({
        which: 'reverse',
        text: arrow.reverseLabel,
        preferred: 0.25,
        saved: savedSpot(arrow.reverseLabelPosition, arrow.reverseLabelOffset),
      });
    }
  } else if (arrow.label) {
    wanted.push({
      which: 'label',
      text: arrow.label,
      preferred: 0.5,
      saved: savedSpot(arrow.labelPosition, arrow.labelOffset),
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
  // The upright box a label takes at `at`: its wrapped box, turned with it.
  const boxOf = (text: string, at: Point, angle = angleNear(at)): Rect => {
    const size = turnedSize(labelSize(text), angle);
    return { x: at.x - size.width / 2, y: at.y - size.height / 2, ...size };
  };
  const reserve = (text: string, at: Point) => avoid.push(boxOf(text, at));
  // The labels that were dragged, which alone can have a leader line (AC7).
  const draggedLabels = new Set<LabelWhich>();
  for (const { which, text, saved } of wanted) {
    const spot = spotOf(which, saved);
    if (spot === null) continue;
    const at = labelOnCurve(from, to, curve, spot.position, spot.offset);
    placed.set(which, at);
    draggedLabels.add(which);
    reserve(text, at);
  }
  // The Master-only mark owns the middle: a label placed by the board keeps clear of it.
  if (arrow.masterOnly) avoid.push(squareAt(middle, MARK_SIZE));
  for (const { which, text, preferred, saved } of wanted) {
    if (spotOf(which, saved) !== null) continue;
    // Placed with the room it takes turned the way the curve goes at its preferred place.
    const room = turnedSize(labelSize(text), along ? turn(preferred) : 0);
    const at = placeLabel(from, to, preferred, room, avoid, within, curve.control, curve.control2);
    placed.set(which, at);
    reserve(text, at);
  }
  const labels = wanted.map(({ which, text }): PlacedLabel => {
    const at = placed.get(which)!;
    const angle = angleNear(at);
    return {
      which,
      text,
      at,
      angle,
      box: boxOf(text, at, angle),
      leader: draggedLabels.has(which) ? labelLeader(curve, at, labelSize(text), angle) : null,
    };
  });
  const labelBoxes = labels.map(({ box }) => box);
  // A label dragged onto the middle keeps it: the mark then sits beside it, on the start side.
  const markAt = arrow.masterOnly
    ? pointOnCurve(curve, clearSpot(curve, labelBoxes, MARK_SIZE / 2 + 4, -1))
    : null;
  const handleT = clearSpot(curve, markAt ? [...labelBoxes, squareAt(markAt, MARK_SIZE)] : labelBoxes, 13, 1);
  return { labels, markAt, handleT };
}

/**
 * What the selected relation shows to be pressed, as boxes on the map: its
 * two end handles, its bend handle (when the line has room for it) and its
 * labels. `onScreen` gives, in map units, a size that is constant on screen
 * (`useOnScreenSize`). The relation card opens clear of these.
 */
export function relationControls(
  arrow: MapArrow,
  curve: Curve,
  source: Rect,
  target: Rect,
  onScreen: (mouse: number, touch?: number) => number,
): Rect[] {
  const { labels, handleT } = layoutRelation(arrow, curve, source, target);
  const area = onScreen(HANDLE_AREA.mouse, HANDLE_AREA.touch);
  const away = onScreen(END_HANDLE_AWAY.mouse, END_HANDLE_AWAY.touch);
  const handles = (['from', 'to'] as const).map((end) =>
    squareAt(pointOnCurve(curve, curveSpotFrom(curve, end, away)), area),
  );
  if (curveLength(curve) >= onScreen(BEND_HANDLE_ROOM)) handles.push(squareAt(pointOnCurve(curve, handleT), area));
  return [...handles, ...labels.map(({ box }) => box)];
}
