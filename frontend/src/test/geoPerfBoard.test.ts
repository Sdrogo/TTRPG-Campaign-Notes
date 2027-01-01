import { describe, expect, it } from 'vitest';
import { GEO_PERF_BOARDS, GEO_PERF_SEED, extendGeoMap, type GeoPerfMap } from './geoPerfBoard';

/** A map as the Demo's: its plane, and a few items of its own. */
const demoLike = (): GeoPerfMap => ({
  plane_width: 1600,
  plane_height: 2125,
  areas: [
    { id: 'a1', document_id: null, name: 'Shibuya', subtitle: null, note: null, points: [[0, 0], [10, 0], [10, 10]], color: 'violet', dashed: false, filled: true, master_only: false, document: null },
  ],
  pins: [
    { id: 'p1', document_id: null, name: 'Ginza', note: null, x: 1150, y: 1150, label_side: 'below', color: 'emerald', master_only: false, document: null },
    { id: 'p2', document_id: null, name: 'Ueno', note: null, x: 400, y: 300, label_side: 'right', color: 'default', master_only: false, document: null },
  ],
  links: [
    { id: 'l1', from_end: { area_id: null, pin_id: 'p1' }, to_end: { area_id: null, pin_id: 'p2' }, direction: 'forward', label: 'x', reverse_label: null, bend: null, label_position: null, reverse_label_position: null, label_offset: null, reverse_label_offset: null, color: 'default', master_only: false },
  ],
});

describe('extendGeoMap (ticket #569, the test board)', () => {
  it('fills the map to the totals in all, keeping what it held first', () => {
    const map = demoLike();
    const board = extendGeoMap(map, GEO_PERF_BOARDS[300]);
    expect([board.areas.length, board.pins.length, board.links.length]).toEqual([60, 300, 400]);
    expect(board.areas[0]).toBe(map.areas[0]);
    expect(board.pins.slice(0, 2)).toEqual(map.pins);
    expect(board.links[0]).toBe(map.links[0]);
    // The map given is not changed.
    expect(map.pins).toHaveLength(2);
  });

  it('builds the smaller boards of the earlier reports too', () => {
    const fifty = extendGeoMap(demoLike(), GEO_PERF_BOARDS[50]);
    expect([fifty.areas.length, fifty.pins.length, fifty.links.length]).toEqual([10, 50, 67]);
    const hundred = extendGeoMap(demoLike(), GEO_PERF_BOARDS[100]);
    expect([hundred.areas.length, hundred.pins.length, hundred.links.length]).toEqual([20, 100, 133]);
  });

  it('gives the same board for the same seed, and another for another seed', () => {
    const first = extendGeoMap(demoLike(), GEO_PERF_BOARDS[300]);
    expect(extendGeoMap(demoLike(), GEO_PERF_BOARDS[300], GEO_PERF_SEED)).toEqual(first);
    expect(extendGeoMap(demoLike(), GEO_PERF_BOARDS[300], 7)).not.toEqual(first);
  });

  it('adds plain places over the whole plane, each with a different 23-character name', () => {
    const board = extendGeoMap(demoLike(), GEO_PERF_BOARDS[300]);
    const added = board.pins.slice(2);
    expect(added.every((pin) => pin.document_id === null && pin.name!.length === 23)).toBe(true);
    expect(new Set(added.map((pin) => pin.name)).size).toBe(added.length);
    expect(new Set(board.pins.map((pin) => pin.id)).size).toBe(300);
    expect(added.every((pin) => pin.x >= 0 && pin.x <= 1600 && pin.y >= 0 && pin.y <= 2125)).toBe(true);
    // Spread over the plane: some in each quarter.
    for (const [left, top] of [[true, true], [true, false], [false, true], [false, false]]) {
      expect(added.some((pin) => pin.x < 800 === left && pin.y < 1062 === top)).toBe(true);
    }
  });

  it('adds small named areas that stay on the plane', () => {
    const added = extendGeoMap(demoLike(), GEO_PERF_BOARDS[300]).areas.slice(1);
    expect(new Set(added.map((area) => area.name)).size).toBe(59);
    for (const area of added) {
      expect(area.points).toHaveLength(4);
      const xs = area.points.map(([x]) => x);
      const ys = area.points.map(([, y]) => y);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...xs)).toBeLessThanOrEqual(1600);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...ys)).toBeLessThanOrEqual(2125);
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(180);
      expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(180);
    }
  });

  it('links pairs of different places, each with a label and no pair twice', () => {
    const board = extendGeoMap(demoLike(), GEO_PERF_BOARDS[300]);
    const ids = new Set(board.pins.map((pin) => pin.id));
    const pairs = board.links.map((link) => [link.from_end.pin_id, link.to_end.pin_id].sort().join('|'));
    expect(new Set(pairs).size).toBe(400);
    for (const link of board.links) {
      expect(link.label).toBeTruthy();
      expect(link.from_end.pin_id).not.toBe(link.to_end.pin_id);
      expect(ids.has(link.from_end.pin_id!) && ids.has(link.to_end.pin_id!)).toBe(true);
    }
  });

  it('adds nothing to a total already reached, and no more links than the places have pairs', () => {
    const map = demoLike();
    const same = extendGeoMap(map, { areas: 1, pins: 2, links: 1 });
    expect(same).toEqual(map);
    const few = extendGeoMap(map, { areas: 0, pins: 3, links: 50 });
    expect(few.areas).toHaveLength(1);
    expect(few.links).toHaveLength(3);
  });
});
