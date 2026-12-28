import { describe, expect, it } from 'vitest';
import { layoutHandles, layoutRelation, relationControls } from '../../lib/relationLayout';
import { arrowCurve, overlaps, pointOnCurve, squareAt, type Curve, type Rect } from '../../lib/maps';
import type { MapArrow } from '../../types/map';

const arrow: MapArrow = {
  id: 'arrow-1',
  from: { cardId: 'a', groupId: null },
  to: { cardId: 'b', groupId: null },
  direction: 'forward',
  label: null,
  reverseLabel: null,
  labelPosition: null,
  reverseLabelPosition: null,
  labelOffset: null,
  reverseLabelOffset: null,
  labelPast: null,
  reverseLabelPast: null,
  bend: null,
  lineStyle: 'solid',
  head: 'filled',
  reverseHead: 'filled',
  fromSide: null,
  toSide: null,
  labelOrientation: 'horizontal',
  color: 'red',
  masterOnly: false,
};
// Two cards 200 px apart and the straight line between their edges.
const source: Rect = { x: 0, y: 75, width: 100, height: 50 };
const target: Rect = { x: 300, y: 75, width: 100, height: 50 };
const curve: Curve = { from: { x: 100, y: 100 }, control: { x: 200, y: 100 }, to: { x: 300, y: 100 } };
const mouse = (zoom: number) => (size: number) => size / zoom;
const touch = (_: number, size = 0) => size;
const rounded = (boxes: Rect[]) =>
  boxes.map((box) => [box.x, box.y, box.width, box.height].map((value) => Math.round(value)));

// Ticket #500, QA finding B: what the relation card must not open on.
describe('what the selected relation shows to be pressed', () => {
  it('has its two end handles 22 px from the ends and its bend handle on the middle, 28 px each', () => {
    expect(rounded(relationControls(arrow, curve, source, target, mouse(1)))).toEqual([
      [108, 86, 28, 28],
      [264, 86, 28, 28],
      [186, 86, 28, 28],
    ]);
  });

  it('keeps their size on screen: twice as big on the map at zoom 0.5', () => {
    expect(rounded(relationControls(arrow, curve, source, target, mouse(0.5)))).toEqual([
      [116, 72, 56, 56],
      [228, 72, 56, 56],
      [172, 72, 56, 56],
    ]);
  });

  it('has its bend handle beside a line too short for three (ticket #506)', () => {
    // 200 px of line are 80 on screen at zoom 0.4: the areas are 70 on the map.
    expect(rounded(relationControls(arrow, curve, source, target, mouse(0.4)))).toEqual([
      [120, 65, 70, 70],
      [210, 65, 70, 70],
      [165, 135, 70, 70],
    ]);
  });

  it('has bigger handles farther from the ends on a touch screen', () => {
    expect(rounded(relationControls(arrow, curve, source, target, touch))).toEqual([
      [108, 78, 44, 44],
      [248, 78, 44, 44],
      [178, 78, 44, 44],
    ]);
  });

  it('counts a label past an end of the relation where it is (ticket #519)', () => {
    const past: MapArrow = { ...arrow, label: 'x', labelPosition: 1, labelOffset: 10, labelPast: 80 };
    const label = relationControls(past, curve, source, target, mouse(1)).at(-1)!;
    expect(label.x + label.width / 2).toBeCloseTo(curve.to.x + 80);
    expect(label.y + label.height / 2).toBeCloseTo(curve.to.y + 10);
  });

  it('counts each label where it is, a dragged one included', () => {
    const both: MapArrow = {
      ...arrow,
      direction: 'both',
      label: 'x',
      reverseLabel: 'y',
      labelPosition: 0.5,
      labelOffset: 60,
    };
    const boxes = relationControls(both, curve, source, target, mouse(1));
    expect(boxes).toHaveLength(5);
    const [dragged, placed] = boxes.slice(3);
    // Dragged 60 px to a side of the middle of the line; one line of text is 24 px high.
    expect(dragged.x + dragged.width / 2).toBeCloseTo(200);
    expect(Math.abs(dragged.y + dragged.height / 2 - 100)).toBeCloseTo(60);
    expect(dragged.height).toBe(24);
    // The other is on the line, between the cards, near the start.
    expect(placed.y + placed.height / 2).toBeCloseTo(100);
    expect(placed.x).toBeGreaterThanOrEqual(100);
    expect(placed.x + placed.width / 2).toBeLessThan(200);
  });
});

// Ticket #506, AC1 and AC2: what each handle can be pressed on.
describe('the handles of a short relation', () => {
  const fingers = (zoom: number) => (_: number, onTouch = _) => onTouch / zoom;
  const layout = (from: Rect, to: Rect, onScreen: (m: number, t?: number) => number, value = arrow, bend = 0) => {
    const line = arrowCurve(from, to, bend);
    const placed = layoutRelation(value, line, from, to);
    const handles = layoutHandles(line, from, to, placed, onScreen);
    const ends = [handles.from, handles.to].map(({ at, width, height }) => ({
      x: at.x - width / 2,
      y: at.y - height / 2,
      width,
      height,
    }));
    const on = handles.bend && pointOnCurve(line, handles.bend.t);
    const bendArea = on && squareAt({ x: on.x + handles.bend!.off.x, y: on.y + handles.bend!.off.y }, onScreen(28, 44));
    return { ...handles, ends, bendArea, labels: placed.labels.map(({ box }) => box) };
  };
  const near = (gap: number, down = 0): [Rect, Rect] => [
    { x: 0, y: 0, width: 160, height: 36 },
    { x: 160 + gap, y: down, width: 160, height: 36 },
  ];
  const labelled: MapArrow = { ...arrow, label: 'alleati' };

  it.each([
    ['150 px long, touched, at zoom 1', near(150), fingers(1), 0],
    ['150 px long, touched, at the minimum zoom', near(150), fingers(0.2), 0],
    ['150 px long, with a mouse, at the minimum zoom', near(150), mouse(0.2), 18],
    ['90 px long, touched', near(90), fingers(1), 11],
    ['30 px long, touched', near(30), fingers(1), 0],
    ['reaching its cards at a shallow angle, touched', near(190, 150), fingers(1), 41],
    ['between cards one over the other, touched', near(-150, 90), fingers(1), 10],
  ])('never lie under a card nor on each other: %s', (_, [from, to], onScreen, bend) => {
    const { ends, bendArea } = layout(from, to, onScreen, labelled, bend);
    const cards = [from, to];
    expect(overlaps(ends[0], ends[1], -0.01)).toBe(false);
    for (const end of ends) {
      expect(Math.min(end.width, end.height)).toBeGreaterThan(onScreen(1) * 5);
      for (const card of cards) expect(overlaps(end, card, -0.01)).toBe(false);
    }
    expect(bendArea).not.toBeNull();
    for (const other of [...ends, ...cards]) expect(overlaps(bendArea!, other, -0.1)).toBe(false);
  });

  it('keep their whole areas where the line has the room, and share it in two where it has not', () => {
    expect(layout(...near(90), fingers(1)).ends.map(({ width }) => width)).toEqual([44, 44]);
    const { ends } = layout(...near(60), fingers(1));
    expect(ends.map(({ width, height }) => [Math.round(width), height])).toEqual([[30, 44], [30, 44]]);
  });

  it('put the bend handle beside the middle, clear of the label, when the line is taken', () => {
    const { bend, bendArea, labels } = layout(...near(150), fingers(1), labelled);
    expect(bend!.t).toBe(0.5);
    expect(Math.hypot(bend!.off.x, bend!.off.y)).toBeCloseTo(44);
    expect(overlaps(bendArea!, labels[0], 0)).toBe(false);
  });

  it('put it before the label where the place past the label is taken', () => {
    // Dragged a little toward the end, the label leaves room on the other side only.
    const value = { ...labelled, labelPosition: 0.62, labelOffset: 0 };
    const { bend } = layout(...near(200), mouse(1), value);
    expect(bend!.off).toEqual({ x: 0, y: 0 });
    expect(bend!.t).toBeLessThan(0.5);
  });

  it('put it on the other side of the line when a label is dragged where it would go, farther out if it must', () => {
    const first = layout(...near(150), fingers(1), labelled).bend!;
    const below = { ...labelled, labelPosition: 0.5, labelOffset: 44 };
    const other = layout(...near(90), fingers(1), below).bend!;
    expect(other.off.y).toBeCloseTo(-first.off.y);
  });

  it('leave the bend handle out where there is no room beside the line either', () => {
    // Two tall cards 30 px apart: any place beside the middle is under one of them.
    const tall = { x: 0, y: 0, width: 160, height: 900 };
    const other = { ...tall, x: 190 };
    expect(layout(tall, other, fingers(1)).bend).toBeNull();
    expect(relationControls(arrow, arrowCurve(tall, other, 0), tall, other, fingers(1))).toHaveLength(2);
  });

  it('are whole on a line with no length, and in a group whose frame holds the card', () => {
    expect(layout(source, source, mouse(1)).ends.map(({ width }) => width)).toEqual([28, 28]);
    const group = { x: -400, y: -300, width: 1200, height: 900 };
    const { ends } = layout(source, group, mouse(1));
    for (const end of ends) {
      expect(end.width).toBe(28);
      expect(overlaps(end, source, 0)).toBe(false);
    }
  });

  it('keep the bend handle off the Master-only mark', () => {
    const { bend } = layout(...near(300), mouse(1), { ...arrow, masterOnly: true });
    expect(bend!.t).toBeGreaterThan(0.5);
    expect(bend!.off).toEqual({ x: 0, y: 0 });
  });
});
