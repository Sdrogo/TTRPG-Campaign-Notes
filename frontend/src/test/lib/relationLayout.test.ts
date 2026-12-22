import { describe, expect, it } from 'vitest';
import { relationControls } from '../../lib/relationLayout';
import type { Curve, Rect } from '../../lib/maps';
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

  it('has no bend handle on a line with less than 96 px on screen', () => {
    // 200 px of line are 80 on screen at zoom 0.4.
    expect(relationControls(arrow, curve, source, target, mouse(0.4))).toHaveLength(2);
  });

  it('has bigger handles farther from the ends on a touch screen', () => {
    expect(rounded(relationControls(arrow, curve, source, target, touch))).toEqual([
      [108, 78, 44, 44],
      [248, 78, 44, 44],
      [178, 78, 44, 44],
    ]);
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
