import { describe, expect, it } from 'vitest';
import { toGeoMapDetail, type RawGeoMapDetail } from '../../lib/geoMaps';
import { geoPlaces, placeBounds, placeOfRef, searchPlaces, viewOnPlace } from '../../lib/geoPlaces';
import type { GeoArea, GeoBoard } from '../../types/geoMap';
import { rawGeoMapDetail } from '../fixtures';

const map = toGeoMapDetail(rawGeoMapDetail() as unknown as RawGeoMapDetail);
const board: GeoBoard = { areas: map.areas, pins: map.pins, links: map.links };

/** The fixture's map with a second area for the Document of `area-1`. */
function withSecondArea(patch: Partial<GeoArea> = {}): GeoBoard {
  const second: GeoArea = {
    ...board.areas[0],
    id: 'area-3',
    points: [
      [1500, 900],
      [1900, 900],
      [1900, 1300],
    ],
    ...patch,
  };
  return { ...board, areas: [...board.areas, second] };
}

describe('geoPlaces (ticket #544)', () => {
  it('lists the areas and the pins by name, not the links', () => {
    const places = geoPlaces(board);
    expect(places.map((place) => place.name)).toEqual(['Il bosco', 'Incrocio', 'Shibuya 109', 'Shibuya Sky']);
    expect(places.map((place) => place.kind)).toEqual(['area', 'area', 'place', 'document']);
    expect(places.map((place) => place.key)).toEqual(['area:area-2', 'document:doc-1', 'pin:pin-2', 'pin:pin-1']);
    // An area has its own subtitle or its Document's, a pin its Document's.
    expect(places.map((place) => place.subtitle)).toEqual(['Sacro', 'Il cuore', null, null]);
    expect(places.map((place) => place.masterOnly)).toEqual([false, false, true, false]);
    expect(places[0]).toMatchObject({ ref: { kind: 'area', id: 'area-2' }, areaCount: 1, color: 'emerald' });
    expect(places[2]).toMatchObject({ ref: { kind: 'pin', id: 'pin-2' }, areaCount: 0 });
  });

  it("gives a pin its Document's subtitle", () => {
    const pins = board.pins.map((pin) =>
      pin.id === 'pin-1' ? { ...pin, document: { ...pin.document!, subtitle: 'In cima' } } : pin,
    );
    expect(geoPlaces({ ...board, pins }).find((place) => place.key === 'pin:pin-1')!.subtitle).toBe('In cima');
  });

  it('lists a Document with several areas once (AC1)', () => {
    const places = geoPlaces(withSecondArea());
    expect(places).toHaveLength(4);
    expect(places.find((place) => place.key === 'document:doc-1')).toMatchObject({
      kind: 'areas',
      areaCount: 2,
      ref: { kind: 'area', id: 'area-1' },
      refs: [
        { kind: 'area', id: 'area-1' },
        { kind: 'area', id: 'area-3' },
      ],
      masterOnly: false,
    });
  });

  it("marks a Document's areas as the Master's only when all of them are", () => {
    const hidden = { ...withSecondArea({ masterOnly: true }) };
    expect(geoPlaces(hidden).find((place) => place.key === 'document:doc-1')!.masterOnly).toBe(false);
    hidden.areas = hidden.areas.map((area) => ({ ...area, masterOnly: true }));
    expect(geoPlaces(hidden).find((place) => place.key === 'document:doc-1')!.masterOnly).toBe(true);
  });

  // VR-07: the list is built from the board the viewer received, and from nothing else.
  it('holds nothing the board response left out for this viewer (AC3)', () => {
    const forPlayer: GeoBoard = {
      areas: board.areas.filter((area) => area.id !== 'area-1'),
      pins: board.pins.filter((pin) => !pin.masterOnly),
      links: [],
    };
    expect(geoPlaces(forPlayer).map((place) => place.name)).toEqual(['Il bosco', 'Shibuya Sky']);
  });

  it('keeps only what the Tag filter leaves lit (AC4)', () => {
    // Only the Document of `area-1` carries the Tag.
    expect(geoPlaces(board, 'tag-1').map((place) => place.name)).toEqual(['Incrocio']);
    expect(geoPlaces(withSecondArea(), 'tag-1')).toMatchObject([{ kind: 'areas', areaCount: 2 }]);
    expect(geoPlaces(board, 'tag-9')).toEqual([]);
  });
});

describe('searchPlaces', () => {
  const places = geoPlaces(board);

  it('matches the name and the subtitle, ignoring case and accents', () => {
    expect(searchPlaces(places, 'SHIBUYA').map((place) => place.name)).toEqual(['Shibuya 109', 'Shibuya Sky']);
    expect(searchPlaces(places, 'sàcro').map((place) => place.name)).toEqual(['Il bosco']);
    expect(searchPlaces(places, 'cuore').map((place) => place.name)).toEqual(['Incrocio']);
    expect(searchPlaces(places, 'drago')).toEqual([]);
  });

  it('keeps every place for an empty search', () => {
    expect(searchPlaces(places, '  ')).toBe(places);
  });
});

describe('placeOfRef', () => {
  it("finds the row of any of a Document's areas", () => {
    const places = geoPlaces(withSecondArea());
    expect(placeOfRef(places, { kind: 'area', id: 'area-3' })!.key).toBe('document:doc-1');
    expect(placeOfRef(places, { kind: 'pin', id: 'pin-2' })!.key).toBe('pin:pin-2');
    expect(placeOfRef(places, { kind: 'pin', id: 'area-3' })).toBeUndefined();
  });
});

describe('placeBounds', () => {
  it('is a point for a pin and the corners for an area', () => {
    expect(placeBounds(board, [{ kind: 'pin', id: 'pin-1' }])).toEqual({ x: 300, y: 250, width: 0, height: 0 });
    expect(placeBounds(board, [{ kind: 'area', id: 'area-2' }])).toEqual({ x: 1000, y: 100, width: 400, height: 400 });
  });

  it("goes around all of a Document's areas", () => {
    const refs = geoPlaces(withSecondArea()).find((place) => place.key === 'document:doc-1')!.refs;
    expect(placeBounds(withSecondArea(), refs)).toEqual({ x: 100, y: 100, width: 1800, height: 1200 });
  });

  it('is null for what is no longer on the map', () => {
    expect(placeBounds(board, [{ kind: 'pin', id: 'pin-9' }, { kind: 'area', id: 'area-9' }])).toBeNull();
  });
});

describe('viewOnPlace', () => {
  const free = { x: 0, y: 0, width: 800, height: 600 };

  it('puts a pin in the middle of the free part, at the zoom asked for', () => {
    expect(viewOnPlace(0.5, { x: 300, y: 250, width: 0, height: 0 }, free)).toEqual({ x: 250, y: 175, k: 0.5 });
    // The part a sheet leaves free starts lower or is shorter.
    expect(viewOnPlace(1, { x: 300, y: 250, width: 0, height: 0 }, { x: 10, y: 20, width: 300, height: 200 })).toEqual({
      x: -140,
      y: -130,
      k: 1,
    });
  });

  it('zooms out until an area fits, and never in on its own', () => {
    // 1800 × 1200 in 800 × 600 with 24 px around: the width decides, 752 / 1800.
    const k = 752 / 1800;
    const all = viewOnPlace(1, { x: 100, y: 100, width: 1800, height: 1200 }, free);
    expect(all.k).toBeCloseTo(k);
    expect(all.x).toBeCloseTo(400 - 1000 * k);
    expect(all.y).toBeCloseTo(300 - 700 * k);
    expect(viewOnPlace(0.1, { x: 100, y: 100, width: 400, height: 300 }, free).k).toBe(0.1);
    // A line fits by its one side.
    expect(viewOnPlace(1, { x: 0, y: 0, width: 0, height: 1104 }, free).k).toBeCloseTo(0.5);
  });

  it('stays within the zoom limits', () => {
    expect(viewOnPlace(12, { x: 300, y: 250, width: 0, height: 0 }, free).k).toBe(8);
    // No room at all left: the closest it gets is the farthest zoom.
    expect(viewOnPlace(1, { x: 0, y: 0, width: 100, height: 100 }, { x: 0, y: 0, width: 10, height: 10 }).k).toBe(0.02);
  });

  // QA M1: under a tall sheet an area was fitted into the strip left free, smaller than the whole plane.
  it('never zooms out past the whole-plane zoom to fit an area', () => {
    const strip = { x: 0, y: 0, width: 800, height: 123 };
    const area = { x: 100, y: 100, width: 600, height: 500 };
    // 75 px for 500 units would be 0.15: the whole plane's 0.388 is as far as it goes.
    const view = viewOnPlace(0.776, area, strip, 0.388);
    expect(view.k).toBe(0.388);
    // Still centred in the strip.
    expect(view.y).toBeCloseTo(61.5 - 350 * 0.388);
    // An area that fits between the two keeps the fit.
    expect(viewOnPlace(0.776, { ...area, height: 150 }, strip, 0.388).k).toBeCloseTo(0.5);
    // A view the reader zoomed out past the whole plane is not zoomed in.
    expect(viewOnPlace(0.2, area, strip, 0.388).k).toBe(0.2);
  });

  // QA N1: with the floor, areas far apart were centred together under the sheet, none of them in the strip.
  it('centres the area asked for when the areas together do not fit the free part', () => {
    const strip = { x: 0, y: 0, width: 800, height: 368 };
    const both = { x: 100, y: 100, width: 1800, height: 1200 };
    const tapped = { x: 1500, y: 900, width: 400, height: 400 };
    // 1200 units at the whole plane's 0.388 are 466 px, the strip 368: the tapped area in the middle.
    expect(viewOnPlace(0.776, both, strip, 0.388, tapped)).toEqual({ x: 400 - 1700 * 0.388, y: 184 - 1100 * 0.388, k: 0.388 });
    // Too wide for the free part: the same.
    expect(viewOnPlace(0.776, both, { ...strip, width: 600, height: 500 }, 0.388, tapped).x).toBeCloseTo(300 - 1700 * 0.388);
    // An area larger than the strip itself has its centre in it.
    const low = viewOnPlace(0.776, both, { ...strip, height: 123 }, 0.388, tapped);
    expect(low.k).toBe(0.388);
    expect(low.y + 1100 * 0.388).toBeCloseTo(61.5);
    // Areas that fit together, edge to edge at the most, stay together.
    expect(viewOnPlace(0.776, both, { ...strip, height: 468 }, 0.388, tapped)).toEqual({ x: 400 - 1000 * 0.388, y: 234 - 700 * 0.388, k: 0.388 });
    expect(viewOnPlace(0.776, both, { x: 0, y: 0, width: 800, height: 600 }, 0.388, tapped).k).toBeCloseTo(752 / 1800);
  });
});
