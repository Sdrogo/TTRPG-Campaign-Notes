import type { Corner, GeoArea, GeoBoard, GeoLink, GeoPin, LabelSide, LabelSize } from '../types/geoMap';
import type { MapColor } from '../types/map';
import {
  areaCenter,
  insideShape,
  linkGeometry,
  overlap,
  placeName,
  placeSubtitle,
  polygonSurface,
  type LabelBox,
} from './geoMaps';
import { labelOnCurve, pointOnCurve, type Curve, type Point } from './maps';

// The names on a geographic map (ticket #543): every name sits on a plate,
// and one pass places them all, in priority order, so none covers another,
// a place's marker or the plane's edge. Everything here is plain geometry:
// the board draws what `placeLabels` returns.

/** The three sizes of a map's names (ticket #543), smallest first. */
export const LABEL_SIZES: LabelSize[] = ['small', 'medium', 'large'];

/** A line of a plate: its font size and line height, and the plate's padding around it, in screen pixels. */
interface LineStyle {
  font: number;
  line: number;
  padX: number;
  padTop: number;
  padBottom: number;
}

/** How the names of one size are drawn, in screen pixels (design handoff of ticket #543). */
export interface LabelStyle {
  /** A place's name: Inter 500. */
  place: LineStyle;
  /** An area's name: EB Garamond 600; its subtitle sits under it on the same plate. */
  area: LineStyle;
  /** An area's subtitle: Inter 400, muted. */
  subtitle: { font: number; line: number };
  /** A link's label: Inter italic, in the link's color. */
  link: LineStyle;
  /** The crossed eye before a Master-only name, and the gap after it. */
  icon: number;
  /** The widest a place's or link's plate gets before its name is cut with an ellipsis. */
  maxWidth: number;
}

/** The measures of each size: medium is the handoff's, small and large scale every name together. */
export const LABEL_STYLES: Record<LabelSize, LabelStyle> = {
  small: {
    place: { font: 11, line: 15, padX: 5, padTop: 1, padBottom: 1 },
    area: { font: 14, line: 18, padX: 7, padTop: 2, padBottom: 2 },
    subtitle: { font: 11, line: 14 },
    link: { font: 11, line: 15, padX: 5, padTop: 1, padBottom: 1 },
    icon: 11,
    maxWidth: 142,
  },
  medium: {
    place: { font: 13, line: 18, padX: 6, padTop: 1, padBottom: 1 },
    area: { font: 16, line: 20, padX: 8, padTop: 2, padBottom: 3 },
    subtitle: { font: 12, line: 15 },
    link: { font: 12.5, line: 18, padX: 6, padTop: 1, padBottom: 1 },
    icon: 13,
    maxWidth: 168,
  },
  large: {
    place: { font: 16, line: 22, padX: 8, padTop: 2, padBottom: 2 },
    area: { font: 20, line: 24, padX: 8, padTop: 2, padBottom: 2 },
    subtitle: { font: 15, line: 19 },
    link: { font: 15.5, line: 22, padX: 8, padTop: 2, padBottom: 2 },
    icon: 16,
    maxWidth: 210,
  },
};

/** The gap between the crossed eye and the name after it, in screen pixels. */
export const ICON_GAP = 5;
/** Half the room a place's marker takes, stroke included, in screen pixels: no plate goes over it. */
export const MARKER_REACH = 11;
/** From a place's point to its plate's near edge, beside it and above or under it, in screen pixels. */
const SIDE_GAP = 15;
const UPRIGHT_GAP = 14;
/** The room kept between two plates, in screen pixels. */
const PLATE_GAP = 2;
/** A plate runs along an outline when more of it than this many times the plate's height lies under it. */
const ALONG_OUTLINE = 1.5;
/** How far a link's plate keeps from its curve, in screen pixels. */
const CURVE_GAP = 4;
/** How much wider than a place's an area's name may be before it is cut. */
const AREA_WIDTH_RATIO = 1.5;
/** How much wider than its area a whole name may be and still be written over the area's edges. */
const AREA_OVERHANG = 1.5;
/** The shares of its width an area's name is cut down to, in turn, to fit inside its area. */
const AREA_CUTS = [0.75, 0.55];
/** The shortest a cut name is, ellipsis left out. */
const MIN_CUT = 4;
/** How many steps across an area's bounds the search for its name's spot tries, each way. */
const AREA_GRID = 10;
/** How far along its curve, either way, a link's label may slide from its own spot. */
const LINK_SLIDES = [0, -0.1, 0.1, -0.2, 0.2, -0.3, 0.3];

/** The kinds of text a plate holds, each with its own font. */
export type LabelText = 'place' | 'area' | 'subtitle' | 'link';

/** The CSS font of a kind of text at a size: what the measurer and the board both use. */
export function labelFont(kind: LabelText, style: LabelStyle): string {
  switch (kind) {
    case 'area':
      return `600 ${style.area.font}px 'EB Garamond', serif`;
    case 'subtitle':
      return `400 ${style.subtitle.font}px 'Inter', sans-serif`;
    case 'link':
      return `italic 400 ${style.link.font}px 'Inter', sans-serif`;
    default:
      return `500 ${style.place.font}px 'Inter', sans-serif`;
  }
}

/** How wide a text is in a CSS font, in screen pixels. */
export type Measure = (text: string, font: string) => number;

/**
 * The text cut with an ellipsis so it is no wider than `maxWidth`; whole
 * when it fits. Never cut under one character.
 */
export function shorten(text: string, maxWidth: number, font: string, measure: Measure): string {
  if (measure(text, font) <= maxWidth) return text;
  let low = 1;
  let high = text.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (measure(`${text.slice(0, middle).trimEnd()}…`, font) <= maxWidth) low = middle;
    else high = middle - 1;
  }
  return `${text.slice(0, low).trimEnd()}…`;
}

/** A name as the board draws it: its plate, in plane units, and what is written on it. */
export interface PlacedLabel {
  /** `pin:<id>`, `area:<id>`, `link:<id>:label` or `link:<id>:reverse`. */
  key: string;
  kind: 'pin' | 'area' | 'link';
  /** The pin, area or link it names. */
  itemId: string;
  box: LabelBox;
  /** The side of the plate that stays put when the whole name is shown on hover. */
  anchor: 'start' | 'middle' | 'end';
  /** What is written: `full`, or its start and an ellipsis. */
  text: string;
  full: string;
  /** An area's subtitle as written under its name, null when it has none or there was no room. */
  subtitle: string | null;
  /** A Master-only item: a crossed eye before the name. */
  masterOnly: boolean;
  /** A link's color, which its label is written in. */
  color: MapColor | null;
  /** No free spot at this zoom: not drawn, until zooming in makes room (or its item is hovered or selected). */
  hidden: boolean;
}

/** What `placeLabels` needs to know. */
export interface LabelSetup {
  board: GeoBoard;
  /** The areas whose name is drawn (`namedAreaIds`). */
  named: Set<string>;
  planeWidth: number;
  planeHeight: number;
  /** How many plane units one screen pixel is at this zoom. */
  s: number;
  style: LabelStyle;
  measure: Measure;
}

/** The boxes already taken, in a grid of cells so a test looks only at its neighbours. */
class BoxIndex {
  private readonly cells = new Map<string, LabelBox[]>();
  private readonly cell: number;

  constructor(cell: number) {
    this.cell = cell;
  }

  private span(box: LabelBox): [number, number, number, number] {
    return [
      Math.floor(box.x / this.cell),
      Math.floor((box.x + box.width) / this.cell),
      Math.floor(box.y / this.cell),
      Math.floor((box.y + box.height) / this.cell),
    ];
  }

  add(box: LabelBox): void {
    const [left, right, top, bottom] = this.span(box);
    for (let i = left; i <= right; i++) {
      for (let j = top; j <= bottom; j++) {
        const key = `${i},${j}`;
        const cell = this.cells.get(key);
        if (cell) cell.push(box);
        else this.cells.set(key, [box]);
      }
    }
  }

  hits(box: LabelBox): boolean {
    const [left, right, top, bottom] = this.span(box);
    for (let i = left; i <= right; i++) {
      for (let j = top; j <= bottom; j++) {
        if (this.cells.get(`${i},${j}`)?.some((other) => overlap(box, other) > 0)) return true;
      }
    }
    return false;
  }
}

function grown(box: LabelBox, by: number): LabelBox {
  return { x: box.x - by, y: box.y - by, width: box.width + 2 * by, height: box.height + 2 * by };
}

/** The box moved, as little as it takes, inside a plane of `width` × `height`. */
export function clampBox(box: LabelBox, width: number, height: number): LabelBox {
  return {
    ...box,
    x: Math.max(0, Math.min(box.x, width - box.width)),
    y: Math.max(0, Math.min(box.y, height - box.height)),
  };
}

function insidePlane(box: LabelBox, width: number, height: number): boolean {
  return box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height;
}

/** How much of the segment from `a` to `b` lies inside the box; 0 when it only touches it (Liang-Barsky clipping). */
export function segmentInBox(a: Corner, b: Corner, box: LabelBox): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  let [enter, leave] = [0, 1];
  const sides: [number, number][] = [
    [-dx, a[0] - box.x],
    [dx, box.x + box.width - a[0]],
    [-dy, a[1] - box.y],
    [dy, box.y + box.height - a[1]],
  ];
  for (const [p, q] of sides) {
    if (p === 0) {
      if (q <= 0) return 0;
    } else if (p < 0) {
      enter = Math.max(enter, q / p);
    } else {
      leave = Math.min(leave, q / p);
    }
  }
  return enter < leave ? (leave - enter) * Math.hypot(dx, dy) : 0;
}

function boundsOf(points: Corner[]): LabelBox {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

function corners(box: LabelBox): Point[] {
  return [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x, y: box.y + box.height },
    { x: box.x + box.width, y: box.y + box.height },
  ];
}

/** A link's labels and where along its curve each is written. */
export function linkLabelSpots(link: GeoLink): { key: 'label' | 'reverse'; text: string; position: number; offset: number | null }[] {
  if (link.direction !== 'both') {
    return link.label ? [{ key: 'label', text: link.label, position: link.labelPosition ?? 0.5, offset: link.labelOffset }] : [];
  }
  return [
    ...(link.label ? [{ key: 'label' as const, text: link.label, position: link.labelPosition ?? 0.75, offset: link.labelOffset }] : []),
    ...(link.reverseLabel
      ? [{ key: 'reverse' as const, text: link.reverseLabel, position: link.reverseLabelPosition ?? 0.25, offset: link.reverseLabelOffset }]
      : []),
  ];
}

/** The sides a place's name is tried on: the one chosen for it, then the others. */
function sidesFrom(preferred: LabelSide): LabelSide[] {
  return [preferred, ...(['right', 'left', 'below', 'above'] as const).filter((side) => side !== preferred)];
}

/**
 * Where every name of the map goes at this zoom (ticket #543). Names keep
 * their screen size, so `s` (plane units per pixel) decides how much room
 * there is. They are placed in priority order: the places' names, the
 * areas' names, the areas' subtitles, the links' labels. Each takes the
 * first spot where its plate is inside the plane and covers no marker and no
 * plate placed before it; one that finds none is `hidden`, and comes back
 * when zooming in makes room.
 *
 * - A place's name goes on the side chosen for it, else on another side,
 *   first where it runs along no area's outline. Past `style.maxWidth` it is cut.
 * - An area's name goes inside its area, as near its centre as it can; when
 *   it doesn't fit it is left out if another area of the same Document shows
 *   the name, else written whole over the area's edges when it is only a
 *   little too wide, else cut shorter to fit inside, else written whole
 *   beside the area.
 * - A subtitle is written under its area's name, on the same plate, when the
 *   name is whole and the taller plate still has room.
 * - A link's label goes beside its curve, sliding along it, else over the
 *   curve, never across an area's outline.
 *
 * The result depends on the map, the zoom and the size only, never on where
 * the view is panned: the board keeps it while the map is dragged around.
 * Returned lowest priority first, the order they are drawn in.
 */
export function placeLabels({ board, named, planeWidth, planeHeight, s, style, measure }: LabelSetup): PlacedLabel[] {
  const taken = new BoxIndex(96 * s);
  const free = (box: LabelBox) => !taken.hits(grown(box, PLATE_GAP * s));
  const outlines = board.areas.map((area) => ({ area, bounds: boundsOf(area.points) }));
  // The longest stretch of an area's outline under a plate.
  const outlineUnder = (box: LabelBox) =>
    Math.max(
      0,
      ...outlines
        .filter(({ bounds }) => overlap(grown(bounds, s), box) > 0)
        .flatMap(({ area }) => area.points.map((corner, index) => segmentInBox(corner, area.points[(index + 1) % area.points.length], box))),
    );
  // A place's name may cross an outline, not run along it; a link's label keeps off it altogether.
  const alongOutline = (box: LabelBox) => outlineUnder(box) > ALONG_OUTLINE * box.height;
  const onOutline = (box: LabelBox) => outlineUnder(box) > 0;
  const width = (text: string, kind: LabelText) => measure(text, labelFont(kind, style));
  const iconWidth = (masterOnly: boolean) => (masterOnly ? style.icon + ICON_GAP : 0);

  // No plate goes over a place's marker, whatever its priority.
  for (const pin of board.pins) {
    taken.add({ x: pin.x - MARKER_REACH * s, y: pin.y - MARKER_REACH * s, width: 2 * MARKER_REACH * s, height: 2 * MARKER_REACH * s });
  }

  // 1. The places' names.
  const pinLabels = board.pins.flatMap((pin): PlacedLabel[] => {
    const full = placeName(pin);
    if (!full) return [];
    const { padX, padTop, padBottom, line } = style.place;
    const room = style.maxWidth - 2 * padX - iconWidth(pin.masterOnly);
    const text = shorten(full, room, labelFont('place', style), measure);
    const size = { width: (width(text, 'place') + iconWidth(pin.masterOnly) + 2 * padX) * s, height: (padTop + line + padBottom) * s };
    const boxOn = (side: LabelSide): LabelBox =>
      clampBox(
        {
          ...size,
          x: side === 'right' ? pin.x + SIDE_GAP * s : side === 'left' ? pin.x - SIDE_GAP * s - size.width : pin.x - size.width / 2,
          y: side === 'below' ? pin.y + UPRIGHT_GAP * s : side === 'above' ? pin.y - UPRIGHT_GAP * s - size.height : pin.y - size.height / 2,
        },
        planeWidth,
        planeHeight,
      );
    const sides = sidesFrom(pin.labelSide);
    const side = sides.find((candidate) => free(boxOn(candidate)) && !alongOutline(boxOn(candidate))) ?? sides.find((candidate) => free(boxOn(candidate)));
    const box = boxOn(side ?? pin.labelSide);
    if (side) taken.add(box);
    const shown = side ?? pin.labelSide;
    return [
      {
        key: `pin:${pin.id}`,
        kind: 'pin',
        itemId: pin.id,
        box,
        anchor: shown === 'right' ? 'start' : shown === 'left' ? 'end' : 'middle',
        text,
        full,
        subtitle: null,
        masterOnly: pin.masterOnly,
        color: null,
        hidden: !side,
      },
    ];
  });

  // 2. The areas' names, the largest area first: a Document's name goes on its largest area that has room.
  const namedDocuments = new Set<string>();
  const areaPlates: { label: PlacedLabel; area: GeoArea }[] = [];
  const bySurface = board.areas
    .filter((area) => named.has(area.id) && placeName(area))
    .map((area) => ({ area, surface: polygonSurface(area.points) }))
    .sort((a, b) => b.surface - a.surface);
  for (const { area } of bySurface) {
    const full = placeName(area);
    const subtitle = placeSubtitle(area);
    const { padX, padTop, padBottom, line } = style.area;
    const font = labelFont('area', style);
    const icon = iconWidth(area.masterOnly);
    const nameHeight = (padTop + line + padBottom) * s;
    // The name is the top of a block that holds the subtitle too: the block is what is centred.
    const blockHeight = nameHeight + (subtitle ? style.subtitle.line * s : 0);
    const center = areaCenter(area.points);
    const bounds = boundsOf(area.points);
    const boxAt = (at: Point, text: string): LabelBox => {
      const plateWidth = (width(text, 'area') + icon + 2 * padX) * s;
      return { x: at.x - plateWidth / 2, y: at.y - blockHeight / 2, width: plateWidth, height: nameHeight };
    };
    const spots: Point[] = [center];
    for (let i = 0; i <= AREA_GRID; i++) {
      for (let j = 0; j <= AREA_GRID; j++) {
        spots.push({ x: bounds.x + (bounds.width * i) / AREA_GRID, y: bounds.y + (bounds.height * j) / AREA_GRID });
      }
    }
    const distance = (at: Point) => Math.hypot(at.x - center.x, at.y - center.y);
    spots.sort((a, b) => distance(a) - distance(b));
    const inPlane = (box: LabelBox) => insidePlane(box, planeWidth, planeHeight) && free(box);
    const inside = (box: LabelBox) => inPlane(box) && corners(box).every((corner) => insideShape(corner, area.points));
    const firstSpot = (text: string, fits: (box: LabelBox) => boolean) => {
      const spot = spots.find((at) => fits(boxAt(at, text)));
      return spot && { box: boxAt(spot, text), text };
    };

    const whole = shorten(full, style.maxWidth * AREA_WIDTH_RATIO - 2 * padX - icon, font, measure);
    // Whole inside its area, as near the centre as it can.
    let placed = firstSpot(whole, inside);
    // Another of its Document's areas has the name: this one goes without (it is still shown on hover).
    const sibling = area.documentId !== null && namedDocuments.has(area.documentId);
    if (!placed && !sibling) {
      // Whole over the area's edges, centred in it, when it is only a little too wide.
      if (boxAt(center, whole).width <= bounds.width * AREA_OVERHANG) {
        placed = firstSpot(whole, (box) => inPlane(box) && insideShape({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, area.points));
      }
      // Else cut shorter, to fit inside.
      for (const share of AREA_CUTS) {
        const text = shorten(whole, width(whole, 'area') * share, font, measure);
        if (!placed && text.length > MIN_CUT) placed = firstSpot(text, inside);
      }
    }
    if (!placed && !sibling) {
      // Too small or too crowded: whole, where it is least out of the area and nearest its centre.
      const reach = Math.hypot(bounds.width, bounds.height) || 1;
      let best: { box: LabelBox; score: number } | undefined;
      for (const at of spots) {
        const box = clampBox(boxAt(at, whole), planeWidth, planeHeight);
        if (!free(box)) continue;
        const outside = corners(box).filter((corner) => !insideShape(corner, area.points)).length / 4;
        const elsewhere = outlines.some((other) => other.area !== area && insideShape(at, other.area.points)) ? 1 : 0;
        const score = outside + elsewhere + distance(at) / reach;
        if (!best || score < best.score) best = { box, score };
      }
      if (best) placed = { box: best.box, text: whole };
    }
    const box = placed?.box ?? clampBox(boxAt(center, whole), planeWidth, planeHeight);
    if (placed) {
      taken.add(box);
      if (area.documentId) namedDocuments.add(area.documentId);
    }
    areaPlates.push({
      area,
      label: {
        key: `area:${area.id}`,
        kind: 'area',
        itemId: area.id,
        box,
        anchor: 'middle',
        text: placed?.text ?? whole,
        full,
        subtitle: null,
        masterOnly: area.masterOnly,
        color: null,
        hidden: !placed,
      },
    });
  }

  // 3. The areas' subtitles: under a whole name, when the taller plate has room too.
  for (const plate of areaPlates) {
    const { label, area } = plate;
    const subtitle = placeSubtitle(area);
    if (!subtitle || label.hidden || label.text !== label.full) continue;
    const { padX } = style.area;
    const text = shorten(subtitle, Math.max(label.box.width / s, style.maxWidth) - 2 * padX, labelFont('subtitle', style), measure);
    const plateWidth = Math.max(label.box.width, (width(text, 'subtitle') + 2 * padX) * s);
    const taller: LabelBox = {
      x: label.box.x + label.box.width / 2 - plateWidth / 2,
      y: label.box.y,
      width: plateWidth,
      height: label.box.height + style.subtitle.line * s,
    };
    // Only what the subtitle adds is new: the name's own plate is already taken.
    const added: LabelBox[] = [
      { x: taller.x, y: label.box.y + label.box.height, width: plateWidth, height: style.subtitle.line * s },
      { x: taller.x, y: label.box.y, width: (plateWidth - label.box.width) / 2, height: label.box.height },
      { x: label.box.x + label.box.width, y: label.box.y, width: (plateWidth - label.box.width) / 2, height: label.box.height },
    ];
    if (!insidePlane(taller, planeWidth, planeHeight) || added.some((part) => taken.hits(part))) continue;
    taken.add(taller);
    label.box = taller;
    label.subtitle = text;
  }

  // 4. The links' labels, beside their curve.
  const linkLabels = board.links.flatMap((link): PlacedLabel[] => {
    const geometry = linkGeometry(board, link, (MARKER_REACH + 2) * s);
    if (!geometry) return [];
    const { padX, padTop, padBottom, line } = style.link;
    const icon = iconWidth(link.masterOnly);
    return linkLabelSpots(link).map((spot) => {
      const text = shorten(spot.text, style.maxWidth - 2 * padX - icon, labelFont('link', style), measure);
      const size = { width: (width(text, 'link') + icon + 2 * padX) * s, height: (padTop + line + padBottom) * s };
      const boxAt = (at: Point): LabelBox => ({ ...size, x: at.x - size.width / 2, y: at.y - size.height / 2 });
      const spots: Point[] = [];
      // A spot chosen by hand comes first.
      if (spot.offset !== null) spots.push(labelOnCurve(geometry.from, geometry.to, geometry.curve, spot.position, spot.offset));
      for (const slide of LINK_SLIDES) {
        const t = Math.max(0.1, Math.min(0.9, spot.position + slide));
        for (const side of [1, -1]) spots.push(besideCurve(geometry.curve, t, side, size, CURVE_GAP * s));
      }
      // Last, over the line itself: the plate keeps the label readable there too.
      for (const slide of LINK_SLIDES) spots.push(pointOnCurve(geometry.curve, Math.max(0.1, Math.min(0.9, spot.position + slide))));
      const at = spots.find((candidate) => {
        const box = boxAt(candidate);
        return insidePlane(box, planeWidth, planeHeight) && free(box) && !onOutline(box);
      });
      const box = at ? boxAt(at) : clampBox(boxAt(spots[0]), planeWidth, planeHeight);
      if (at) taken.add(box);
      return {
        key: `link:${link.id}:${spot.key}`,
        kind: 'link',
        itemId: link.id,
        box,
        anchor: 'middle',
        text,
        full: spot.text,
        subtitle: null,
        masterOnly: link.masterOnly,
        color: link.color,
        hidden: !at,
      };
    });
  });

  return [...linkLabels, ...areaPlates.map((plate) => plate.label), ...pinLabels];
}

/**
 * The centre of a plate of `size` beside the curve at `t`, on its left
 * (`side` 1) or right (-1), `gap` clear of the line whichever way it runs.
 */
function besideCurve(curve: Curve, t: number, side: number, size: { width: number; height: number }, gap: number): Point {
  const [before, at, after] = [pointOnCurve(curve, t - 0.01), pointOnCurve(curve, t), pointOnCurve(curve, t + 0.01)];
  const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
  // The normal to the curve, and how far along it the plate's edge is from its centre.
  const [nx, ny] = [(-(after.y - before.y) / length) * side, ((after.x - before.x) / length) * side];
  const reach = (Math.abs(nx) * size.width) / 2 + (Math.abs(ny) * size.height) / 2 + gap;
  return { x: at.x + nx * reach, y: at.y + ny * reach };
}

/** The key of the pin, area or link a name belongs to: what hover, focus and selection are told by. */
export function labelItemKey(label: Pick<PlacedLabel, 'kind' | 'itemId'>): string {
  return `${label.kind}:${label.itemId}`;
}

/**
 * The plate of a name shown whole (on hover or focus, ticket #543): as wide
 * as the full name needs, growing from the side the name is anchored on,
 * kept inside the plane.
 */
export function wholeBox(label: PlacedLabel, s: number, style: LabelStyle, measure: Measure, planeWidth: number, planeHeight: number): LabelBox {
  const kind = label.kind === 'pin' ? 'place' : label.kind;
  const icon = label.masterOnly ? style.icon + ICON_GAP : 0;
  const width = Math.max(label.box.width, (measure(label.full, labelFont(kind, style)) + icon + 2 * style[kind].padX) * s);
  const x =
    label.anchor === 'start' ? label.box.x : label.anchor === 'end' ? label.box.x + label.box.width - width : label.box.x + (label.box.width - width) / 2;
  return clampBox({ ...label.box, x, width }, planeWidth, planeHeight);
}

/** The pins, areas and links a drag moved: how far each one's point went, for its name to follow. */
export function labelShift(label: PlacedLabel, saved: GeoBoard, shown: GeoBoard): Point {
  const zero = { x: 0, y: 0 };
  if (label.kind === 'pin') {
    const [before, now] = [findPin(saved, label.itemId), findPin(shown, label.itemId)];
    return before && now ? { x: now.x - before.x, y: now.y - before.y } : zero;
  }
  if (label.kind === 'area') {
    const [before, now] = [findArea(saved, label.itemId), findArea(shown, label.itemId)];
    if (!before || !now || before === now) return zero;
    const [from, to] = [areaCenter(before.points), areaCenter(now.points)];
    return { x: to.x - from.x, y: to.y - from.y };
  }
  const [before, now] = [findLink(saved, label.itemId), findLink(shown, label.itemId)];
  const [was, is] = [before && linkGeometry(saved, before, 0), now && linkGeometry(shown, now, 0)];
  if (!was || !is) return zero;
  const [from, to] = [pointOnCurve(was.curve, 0.5), pointOnCurve(is.curve, 0.5)];
  return { x: to.x - from.x, y: to.y - from.y };
}

function findPin(board: GeoBoard, id: string): GeoPin | undefined {
  return board.pins.find((pin) => pin.id === id);
}

function findArea(board: GeoBoard, id: string): GeoArea | undefined {
  return board.areas.find((area) => area.id === id);
}

function findLink(board: GeoBoard, id: string): GeoLink | undefined {
  return board.links.find((link) => link.id === id);
}
