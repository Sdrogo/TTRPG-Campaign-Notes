import { describe, expect, it } from 'vitest';
import { layoutHandles, layoutRelation, relationControls } from '../../lib/relationLayout';
import { arrowCurve, boardArrowCurve, overlaps, pointOnCurve, squareAt, type Curve, type Point, type Rect } from '../../lib/maps';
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
    // The sign, on the right, is in the box beside the words (ticket #529).
    expect(dragged.x + (dragged.width - 18) / 2).toBeCloseTo(200);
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

// Ticket #529: which card each label of a two-way relation is towards.
describe('the sign of the card a label is towards', () => {
  const two: MapArrow = { ...arrow, direction: 'both', label: 'si fida', reverseLabel: 'protegge' };
  const at = (x: number, y: number): Rect => ({ x, y, width: 100, height: 50 });
  const layout = (value: MapArrow, from: Rect, to: Rect, bend = 0) =>
    layoutRelation(value, arrowCurve(from, to, bend), from, to);
  const signs = (value: MapArrow, from: Rect, to: Rect) =>
    layout(value, from, to).labels.map(({ which, sign }) => [which, sign!.angle, sign!.side]);
  const centerOf = (box: Rect): Point => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

  it.each([
    ['side by side', at(0, 0), at(500, 0), 0, 180],
    ['the other way round', at(500, 0), at(0, 0), 180, 0],
    ['one above the other', at(0, 0), at(0, 400), 90, -90],
    ['one below the other', at(0, 400), at(0, 0), -90, 90],
    ['diagonal', at(0, 0), at(400, 400), 45, -135],
    ['diagonal, the other way round', at(400, 400), at(0, 0), -135, 45],
  ])('points from each label straight to its card: %s (AC2)', (_, from, to, label, reverse) => {
    const left = (angle: number) => (Math.abs(angle) > 90 ? 'left' : 'right');
    expect(signs(two, from, to)).toEqual([
      ['label', label, left(label)],
      ['reverse', reverse, left(reverse)],
    ]);
    expect(layout(two, from, to).signs).toEqual({ label, reverse });
  });

  it('keeps pointing to the card wherever the label is dragged (AC3)', () => {
    const [from, to] = [at(0, 0), at(500, 0)];
    // Over the middle and across the line; nearer to the other card; past the end of its own.
    const dragged = (position: number, offset: number, past: number | null = null) =>
      layout({ ...two, labelPosition: position, labelOffset: offset, labelPast: past }, from, to).labels[0].sign;
    expect(dragged(0.5, -250)).toEqual({ angle: 45, side: 'right' });
    expect(dragged(0, 0)).toEqual({ angle: 0, side: 'right' });
    expect(dragged(1, 0, 150)).toEqual({ angle: 180, side: 'left' });
    // The label being dragged right now, which the relation has nowhere yet.
    const { labels } = layoutRelation(two, arrowCurve(from, to, 0), from, to, {
      which: 'reverse',
      position: 0.5,
      offset: 250,
      past: null,
    });
    expect(labels[1].sign).toEqual({ angle: -135, side: 'left' });
  });

  it('is on the right of a label almost straight above or below its card, and on the left only past that', () => {
    const [from, to] = [at(0, 0), at(500, 0)];
    const above = (past: number) =>
      layout({ ...two, labelPosition: 1, labelOffset: -200, labelPast: past }, from, to).labels[0].sign!;
    expect(above(50).angle).toBe(90);
    expect(above(70)).toEqual({ angle: 96, side: 'right' });
    expect(above(90)).toEqual({ angle: 101, side: 'left' });
  });

  it('holds still for a label on the center of its own card', () => {
    const [from, to] = [at(0, 0), at(400, 400)];
    const near = (dx: number, dy: number) => {
      // On the diagonal line: so far along it and to its side.
      const past = (dx + dy) / Math.SQRT2 + Math.hypot(25, 25);
      const offset = (dy - dx) / Math.SQRT2;
      return layout({ ...two, labelPosition: 1, labelOffset: offset, labelPast: past }, from, to).labels[0].sign!.angle;
    };
    expect([near(0, 0), near(5, 0), near(0, -5), near(-5, 5)]).toEqual([45, 45, 45, 45]);
    expect(near(-40, 0)).toBe(0);
    // Two groups one on the center of the other have no direction at all.
    const bare = { ...two, label: null, reverseLabel: null };
    expect(layout(bare, at(0, 0), at(0, 0)).signs).toEqual({ label: 0, reverse: 0 });
  });

  it('is turned with a label along the relation, and is on the side of the card as the label is read (AC5)', () => {
    const along: MapArrow = { ...two, labelOrientation: 'along' };
    // Up the line, read upward: the first card is behind the text, on its left.
    const { labels } = layout(along, at(0, 400), at(0, 0));
    expect(labels.map(({ angle, sign }) => [angle, sign])).toEqual([
      [-90, { angle: -90, side: 'right' }],
      [-90, { angle: 90, side: 'left' }],
    ]);
  });

  it('is in the box of the label, which grows on that side alone (AC12)', () => {
    const [from, to] = [at(0, 0), at(600, 0)];
    const placed: MapArrow = {
      ...two, labelPosition: 0.7, labelOffset: 60, reverseLabelPosition: 0.2, reverseLabelOffset: -60,
    };
    const { labels } = layout(placed, from, to);
    const plain = layout({ ...placed, direction: 'forward' }, from, to).labels[0];
    // The words stay on the saved place.
    expect(labels[0].at).toEqual(plain.at);
    expect(labels[0].box).toEqual({ ...plain.box, width: plain.box.width + 18 });
    const reverse = labels[1];
    expect(reverse.box.x + reverse.box.width - reverse.at.x).toBeCloseTo((reverse.box.width - 18) / 2);
    // Turned, the box grows along the text.
    const upright = layout({ ...placed, labelOrientation: 'along' }, at(0, 600), at(0, 0)).labels[0];
    expect(upright.at.y - upright.box.y).toBeCloseTo(upright.box.height / 2 + 9);
    expect(centerOf(upright.box).x).toBeCloseTo(upright.at.x);
  });

  it('counts for the leader line, which starts beside the words as before', () => {
    const [from, to] = [at(0, 0), at(0, 600)];
    // Right of a line going down: the first card is up on the left, so the sign faces the line.
    const reverse = (offset: number) =>
      layout({ ...two, reverseLabelPosition: 0.2, reverseLabelOffset: offset }, from, to).labels[1];
    const words = (8 * 7 + 14) / 2;
    expect(reverse(-(words + 18 + 17)).sign!.side).toBe('left');
    expect(reverse(-(words + 18 + 15)).leader).toBeNull();
    const { leader, at: center } = reverse(-(words + 18 + 17));
    expect(leader!.from.y).toBeCloseTo(center.y, 0);
  });

  // How the board places the labels of tight arrangements; the places are the ones of before the sign.
  const tall: Rect = { x: 0, y: 0, width: 200, height: 330 };
  const long: MapArrow = { ...two, label: 'si fida di lui', reverseLabel: 'la protegge' };
  // On the curve the board draws.
  const lineOf = (value: MapArrow, from: Rect, to: Rect) => boardArrowCurve([value], value, from, to);
  const onBoard = (value: MapArrow, from: Rect, to: Rect) => layoutRelation(value, lineOf(value, from, to), from, to);
  const places = (value: MapArrow, from: Rect, to: Rect) =>
    onBoard(value, from, to).labels.map(({ at: { x, y } }) => [x, y].map((v) => Math.round(v * 10) / 10));

  it.each(['forward', 'none'] as const)('moves no label of a relation without signs: %s (AC7)', (direction) => {
    const value: MapArrow = { ...arrow, direction, label: 'gli deve un favore da anni' };
    const along: MapArrow = { ...value, labelOrientation: 'along' };
    // Under both cards, for want of room.
    expect(places(value, tall, { ...tall, x: 300, y: 20 })).toEqual([[247.6, 235.1]]);
    expect(places(along, tall, { ...tall, x: 300, y: 20 })).toEqual([[247.6, 235.1]]);
    const low = { ...tall, height: 44 };
    expect(places(along, low, { ...low, x: 30, y: 104 })).toEqual([[96.7, 77.6]]);
  });

  it('leaves a label where it was when its sign fits, or when nothing close to its line is clear (AC12)', () => {
    expect(places(long, at(0, 0), at(330, 0))).toEqual([[270.2, 70.2], [155.2, 69.1]]);
    expect(places({ ...long, labelOrientation: 'along' }, at(0, 0), at(600, 0))).toEqual([[470, 95.2], [220, 92.8]]);
    // Tall cards 100 px apart: the clear places are more than 100 px from the line.
    expect(places(long, tall, { ...tall, x: 300, y: 20 })).toEqual([[273.2, 233.1], [223.2, 231.3]]);
    // Two groups one on the other: the relation has no length.
    expect(layout(long, tall, tall).labels).toHaveLength(2);
  });

  it('moves a label whose sign does not fit to a clear place close to its line', () => {
    const cases: [Rect, Rect, number[][]][] = [
      [at(0, 0), at(260, 120), [[197.3, 137.8], [111, 91]]],
      [at(0, 0), at(-300, 90), [[-168.7, 49.7], [-57.2, 14.4]]],
      [at(0, 0), at(180, 20), [[117.5, 68.1], [8.1, 68]]],
      [at(0, 0), at(-190, 40), [[-77.7, 21.5], [-185.4, 19.5]]],
      // Mirai and Lobn in the Demo.
      [{ x: 0, y: 0, width: 160, height: 240 }, { x: 300, y: 120, width: 160, height: 240 }, [[236.3, 243.5], [213.2, 212.3]]],
    ];
    for (const [from, to, before] of cases) {
      const line = lineOf(long, from, to);
      const onLine = Array.from({ length: 201 }, (_, i) => pointOnCurve(line, i / 200));
      const { labels } = onBoard(long, from, to);
      expect(places(long, from, to)).not.toEqual(before);
      labels.forEach(({ at: spot, box }, i) => {
        for (const end of [from, to]) expect(overlaps(box, end, 0)).toBe(false);
        // Never thrown far: about its own height from the line, and near where it was.
        const toLine = onLine.map(({ x, y }) =>
          Math.hypot(Math.max(box.x - x, x - box.x - box.width, 0), Math.max(box.y - y, y - box.y - box.height, 0)),
        );
        expect(Math.min(...toLine)).toBeLessThanOrEqual(24.5);
        expect(Math.hypot(spot.x - before[i][0], spot.y - before[i][1])).toBeLessThan(45);
      });
      expect(overlaps(labels[0].box, labels[1].box, 0)).toBe(false);
    }
  });

  it('keeps a moved label off the Master-only mark, and turned with its relation', () => {
    const [from, to] = [at(0, 0), at(200, 90)];
    const value: MapArrow = { ...long, masterOnly: true, labelOrientation: 'along' };
    const mark = squareAt(pointOnCurve(lineOf(value, from, to), 0.5), 22);
    const { labels } = onBoard(value, from, to);
    expect(labels.some(({ angle }) => angle !== 0)).toBe(true);
    for (const { box } of labels) if (![from, to].some((end) => overlaps(box, end, 0))) expect(overlaps(box, mark, 0)).toBe(false);
  });

  it('is there for one label alone, and never on a one-way relation or a line (AC6, AC7)', () => {
    const [from, to] = [at(0, 0), at(500, 0)];
    const alone = layout({ ...two, label: null }, from, to);
    expect(alone.labels.map(({ which, sign }) => [which, sign!.angle])).toEqual([['reverse', 180]]);
    // The field of the missing label is signed too: towards its card from the other one.
    expect(alone.signs).toEqual({ label: 0, reverse: 180 });
    for (const direction of ['forward', 'none'] as const) {
      const { labels, signs: none } = layout({ ...two, direction, reverseLabel: null }, from, to);
      expect(labels.map(({ sign }) => sign)).toEqual([null]);
      expect(none).toBeNull();
    }
  });
});
