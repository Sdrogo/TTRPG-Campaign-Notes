import type { RawGeoArea, RawGeoLink, RawGeoPin } from '../lib/geoMaps';
import type { MapColor } from '../types/map';

// The synthetic board of ticket #569: the same board at every run, for the
// counting test (`GeographicBoard.perf.test.tsx`) and for the browser
// measurement (`frontend/scripts/geo-perf/measure.mjs`, which loads this file
// with Node's own type stripping: keep it free of runtime imports and of
// syntax Node cannot erase).

/** How many areas, places and links a board holds in all. */
export interface GeoPerfTotals {
  areas: number;
  pins: number;
  links: number;
}

/**
 * The boards the budgets of ticket #569 are measured on, by their number of
 * places: the most a map may hold (`MAX_AREAS_PER_MAP`, `MAX_PINS_PER_MAP`,
 * `MAX_LINKS_PER_MAP` in `backend/app/domain/geographic_maps.py`) and the two
 * smaller boards of the earlier reports.
 */
export const GEO_PERF_BOARDS: Record<50 | 100 | 300, GeoPerfTotals> = {
  50: { areas: 10, pins: 50, links: 67 },
  100: { areas: 20, pins: 100, links: 133 },
  300: { areas: 60, pins: 300, links: 400 },
};

/** The seed every measurement uses, unless it asks for another. */
export const GEO_PERF_SEED = 569;

/** The part of a geographic map (`GET .../maps/{id}/geo`, wire shape) the generator reads and fills. */
export interface GeoPerfMap {
  plane_width: number | null;
  plane_height: number | null;
  areas: RawGeoArea[];
  pins: RawGeoPin[];
  links: RawGeoLink[];
}

const COLORS: MapColor[] = ['default', 'red', 'green', 'purple', 'blue', 'gold', 'orange', 'silver', 'rose', 'cobalt', 'emerald', 'brown'];
const DIRECTIONS: RawGeoLink['direction'][] = ['forward', 'both', 'none'];
const SIDES: RawGeoPin['label_side'][] = ['right', 'below', 'left', 'above'];

/** A generator of numbers in [0, 1) that gives the same sequence for the same seed (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** An id in the shape of the server's, that says what it is: `kind` 1 an area, 2 a place, 3 a link. */
function perfId(kind: number, index: number): string {
  return `00000569-0000-4000-8000-${kind}${String(index).padStart(11, '0')}`;
}

/**
 * A map filled with generated items until it holds `totals` in all (ticket
 * #569, "The test board"): plain places spread at random over the whole
 * plane, each with a different 23-character name; small named areas spread
 * at random; labelled links between random pairs of places, no pair twice.
 * What the map already holds stays, first, and counts toward the totals; a
 * total it already reaches adds nothing. Every random choice comes from
 * `seed`, so the same map, totals and seed give the same board.
 */
export function extendGeoMap<T extends GeoPerfMap>(map: T, totals: GeoPerfTotals, seed: number = GEO_PERF_SEED): T {
  const random = seeded(seed);
  const [width, height] = [map.plane_width!, map.plane_height!];
  const whole = (max: number) => Math.round(random() * max);
  const pick = <V>(from: V[]): V => from[Math.floor(random() * from.length)];

  const areas = [...map.areas];
  for (let index = 1; areas.length < totals.areas; index += 1) {
    // A small four-sided shape around a random point, kept on the plane.
    const [cx, cy] = [whole(width), whole(height)];
    const corner = (dx: number, dy: number): [number, number] => [
      Math.min(width, Math.max(0, cx + dx * (40 + whole(50)))),
      Math.min(height, Math.max(0, cy + dy * (40 + whole(50)))),
    ];
    areas.push({
      id: perfId(1, index),
      document_id: null,
      name: `Zona ${String(index).padStart(2, '0')}`,
      subtitle: null,
      note: null,
      points: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)],
      color: pick(COLORS),
      dashed: random() < 0.3,
      filled: random() < 0.7,
      master_only: false,
      document: null,
    });
  }

  const pins = [...map.pins];
  for (let index = 1; pins.length < totals.pins; index += 1) {
    pins.push({
      id: perfId(2, index),
      document_id: null,
      // 23 characters, as in the earlier reports' boards.
      name: `Luogo di prova n. ${String(index).padStart(5, '0')}`,
      note: null,
      x: whole(width),
      y: whole(height),
      label_side: pick(SIDES),
      color: pick(COLORS),
      master_only: false,
      document: null,
    });
  }

  const links = [...map.links];
  const pairOf = (link: RawGeoLink) => [link.from_end.pin_id, link.to_end.pin_id].sort().join('|');
  const linked = new Set(links.map(pairOf));
  // No more links than the places have pairs for.
  const most = Math.min(totals.links, (pins.length * (pins.length - 1)) / 2);
  for (let index = 1; links.length < most; ) {
    const [from, to] = [pick(pins), pick(pins)];
    const link: RawGeoLink = {
      id: perfId(3, index),
      from_end: { area_id: null, pin_id: from.id },
      to_end: { area_id: null, pin_id: to.id },
      direction: pick(DIRECTIONS),
      label: `via ${String(index).padStart(3, '0')}`,
      reverse_label: null,
      bend: null,
      label_position: null,
      reverse_label_position: null,
      label_offset: null,
      reverse_label_offset: null,
      color: pick(COLORS),
      master_only: false,
    };
    if (from === to || linked.has(pairOf(link))) continue;
    linked.add(pairOf(link));
    links.push(link);
    index += 1;
  }

  return { ...map, areas, pins, links };
}
