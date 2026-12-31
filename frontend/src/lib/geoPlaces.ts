import { currentLanguage } from '../i18n';
import type { GeoArea, GeoBoard, GeoPin } from '../types/geoMap';
import type { MapColor } from '../types/map';
import { MAX_ZOOM, MIN_ZOOM, isDimmed, placeName, placeSubtitle, type GeoItemRef, type View } from './geoMaps';
import { compareNames } from './sorting';

/**
 * What a row of the places list is (ticket #544): a Document's place, a plain
 * place, one area, or a Document with several areas, listed once.
 */
export type GeoPlaceKind = 'document' | 'place' | 'area' | 'areas';

/** One row of a geographic map's places list (ticket #544). */
export interface GeoPlace {
  /** Stable across renders: `pin:<id>`, `area:<id>`, or `document:<id>` for a Document's areas. */
  key: string;
  /** What choosing the row opens: the pin, the area, or a Document's first area. */
  ref: GeoItemRef;
  /** Everything the row stands for on the map: one item, or each of a Document's areas. */
  refs: GeoItemRef[];
  name: string;
  subtitle: string | null;
  kind: GeoPlaceKind;
  /** How many areas the row stands for; 0 for a pin. */
  areaCount: number;
  color: MapColor;
  /** Hidden from the Players: every item the row stands for is the Master's only. */
  masterOnly: boolean;
}

/** A pin's subtitle: its Document's; a plain pin has none. */
function pinSubtitle(pin: GeoPin): string | null {
  return pin.document?.subtitle ?? null;
}

/**
 * The places list of a geographic map (ticket #544): its areas and pins, not
 * its links, a Document with several areas once, without what the Tag filter
 * dims, sorted by name as the viewer's language sorts it.
 *
 * It reads only `board`, the map as the server already filtered it for this
 * viewer, so nothing hidden can reach the list (VR-07, Invariant 1): no place
 * the Master keeps for themselves and no place of a Document the viewer
 * doesn't see is in `board` to begin with.
 */
export function geoPlaces(board: GeoBoard, tagId: string | null = null): GeoPlace[] {
  const places: GeoPlace[] = [];
  const byDocument = new Map<string, GeoArea[]>();
  for (const area of board.areas) {
    if (isDimmed(area, tagId)) continue;
    if (area.documentId) {
      const areas = byDocument.get(area.documentId);
      if (areas) {
        areas.push(area);
        continue;
      }
      byDocument.set(area.documentId, [area]);
    }
    places.push({
      key: area.documentId ? `document:${area.documentId}` : `area:${area.id}`,
      ref: { kind: 'area', id: area.id },
      refs: [{ kind: 'area', id: area.id }],
      name: placeName(area),
      subtitle: placeSubtitle(area),
      kind: 'area',
      areaCount: 1,
      color: area.color,
      masterOnly: area.masterOnly,
    });
  }
  // A Document's other areas join its row, which is the Master's only when all of them are.
  for (const place of places) {
    const areas = byDocument.get(place.key.slice('document:'.length));
    if (!areas || areas.length < 2) continue;
    place.refs = areas.map((area) => ({ kind: 'area', id: area.id }));
    place.kind = 'areas';
    place.areaCount = areas.length;
    place.masterOnly = areas.every((area) => area.masterOnly);
  }
  for (const pin of board.pins) {
    if (isDimmed(pin, tagId)) continue;
    places.push({
      key: `pin:${pin.id}`,
      ref: { kind: 'pin', id: pin.id },
      refs: [{ kind: 'pin', id: pin.id }],
      name: placeName(pin),
      subtitle: pinSubtitle(pin),
      kind: pin.documentId ? 'document' : 'place',
      areaCount: 0,
      color: pin.color,
      masterOnly: pin.masterOnly,
    });
  }
  return places.sort((a, b) => compareNames(a.name, b.name));
}

/** A text as the search compares it: no accents, no case. */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase(currentLanguage());
}

/** The places whose name or subtitle holds `query`, ignoring case and accents; all of them for an empty query. */
export function searchPlaces(places: GeoPlace[], query: string): GeoPlace[] {
  const wanted = fold(query.trim());
  if (!wanted) return places;
  return places.filter(
    (place) => fold(place.name).includes(wanted) || (place.subtitle !== null && fold(place.subtitle).includes(wanted)),
  );
}

/** The row of the places list an area or pin belongs to, if the list has it. */
export function placeOfRef(places: GeoPlace[], ref: GeoItemRef): GeoPlace | undefined {
  return places.find((place) => place.refs.some((other) => other.kind === ref.kind && other.id === ref.id));
}

/** A rectangle, in plane units or in screen pixels. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The smallest rectangle, in plane units, around some areas and pins: a pin
 * is a point, an area its corners. Null when none of them is on the map.
 */
export function placeBounds(board: GeoBoard, refs: GeoItemRef[]): Rect | null {
  const points: [number, number][] = refs.flatMap((ref) => {
    if (ref.kind === 'pin') {
      const pin = board.pins.find((candidate) => candidate.id === ref.id);
      return pin ? [[pin.x, pin.y] as [number, number]] : [];
    }
    return board.areas.find((candidate) => candidate.id === ref.id)?.points ?? [];
  });
  if (points.length === 0) return null;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** The room, in screen pixels, a centred area keeps from the edges of the free part of the board. */
export const PLACE_MARGIN = 24;
/** How much a place opened from the whole-plane view on a phone is zoomed in. */
export const PLACE_ZOOM = 2;

/**
 * The view with a place in the middle of `free`, the part of the board
 * nothing covers, in screen pixels (ticket #544), at the zoom `wanted`, or
 * farther out when an area (or a Document's areas together) would not fit.
 *
 * Never farther out than `floor`, the zoom that shows the whole plane: under
 * a tall sheet an area is then larger than the strip left free, and stays
 * centred in it. A view already farther out than `floor` is kept as it is.
 *
 * `focus` is the one area that was asked for among a Document's several
 * (`bounds` is all of them): when they do not fit `free` together at that
 * zoom, it is the one in the middle, so part of the place is always in view
 * and not all of it under the sheet (QA N1 of #544).
 */
export function viewOnPlace(wanted: number, bounds: Rect, free: Rect, floor = MIN_ZOOM, focus: Rect = bounds): View {
  const fits = Math.min(
    bounds.width > 0 ? (free.width - 2 * PLACE_MARGIN) / bounds.width : Infinity,
    bounds.height > 0 ? (free.height - 2 * PLACE_MARGIN) / bounds.height : Infinity,
  );
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(wanted, floor), Math.min(wanted, fits)));
  const together = bounds.width * k <= free.width && bounds.height * k <= free.height;
  const middle = together ? bounds : focus;
  return {
    x: free.x + free.width / 2 - (middle.x + middle.width / 2) * k,
    y: free.y + free.height / 2 - (middle.y + middle.height / 2) * k,
    k,
  };
}
