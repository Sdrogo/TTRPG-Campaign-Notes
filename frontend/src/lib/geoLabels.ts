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
  /** A link's label: Inter italic, after a dot in the link's color. */
  link: LineStyle;
  /** The crossed eye before a Master-only name. */
  icon: number;
  /** The dot in the link's color before a link's label. */
  dot: number;
}

/** The measures of each size: medium is the handoff's, small and large scale every name together. */
export const LABEL_STYLES: Record<LabelSize, LabelStyle> = {
  small: {
    place: { font: 11, line: 15, padX: 5, padTop: 1, padBottom: 1 },
    area: { font: 14, line: 18, padX: 7, padTop: 2, padBottom: 2 },
    subtitle: { font: 11, line: 14 },
    link: { font: 11, line: 15, padX: 5, padTop: 1, padBottom: 1 },
    icon: 11,
    dot: 6,
  },
  medium: {
    place: { font: 13, line: 18, padX: 6, padTop: 1, padBottom: 1 },
    area: { font: 16, line: 20, padX: 8, padTop: 2, padBottom: 3 },
    subtitle: { font: 12, line: 15 },
    link: { font: 12.5, line: 18, padX: 6, padTop: 1, padBottom: 1 },
    icon: 13,
    dot: 7,
  },
  large: {
    place: { font: 16, line: 22, padX: 8, padTop: 2, padBottom: 2 },
    area: { font: 20, line: 24, padX: 8, padTop: 2, padBottom: 2 },
    subtitle: { font: 15, line: 19 },
    link: { font: 15.5, line: 22, padX: 8, padTop: 2, padBottom: 2 },
    icon: 16,
    dot: 9,
  },
};

/** The gap after the crossed eye, and after a link's dot, before the name, in screen pixels. */
export const ICON_GAP = 5;
/**
 * The widest text of each kind at the medium size, in screen pixels, before
 * it is cut with an ellipsis (a place's plate: 168 px). The other sizes get
 * the same width in ems (`widestText`), so a name is cut at the same
 * character at every size: a smaller size never shows less of it.
 */
const WIDEST_TEXT: Record<LabelText, number> = { place: 156, area: 236, subtitle: 168, link: 156 };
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
/** How much wider than its area a whole name may be and still be written over the area's edges. */
const AREA_OVERHANG = 1.5;
/** The shares of its width an area's name is cut down to, in turn, to fit inside its area. */
const AREA_CUTS = [0.75, 0.55];
/** The shortest a cut name is, ellipsis left out. */
const MIN_CUT = 4;
/** How many steps across an area's bounds the search for its name's spot tries, each way. */
const AREA_GRID = 10;
/** The search for a spot with room for a subtitle over its area's edges is finer: a step of 2 screen pixels, this many steps each way at most. */
const SUBTITLE_STEP = 2;
const SUBTITLE_GRID = 48;
/** How far from its own line a name shown whole may go to keep off the markers, in plate heights. */
const WHOLE_REACH = 3;
/** Two plates that only share an edge do not overlap: rounding may say they do by this little, in screen pixels. */
const TOUCH = 1e-6;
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

function fontSize(kind: LabelText, style: LabelStyle): number {
  return style[kind].font;
}

/** The widest a text of this kind is written at a size, in screen pixels: the medium size's width, scaled with the font. */
export function widestText(kind: LabelText, style: LabelStyle): number {
  return (WIDEST_TEXT[kind] * fontSize(kind, style)) / fontSize(kind, LABEL_STYLES.medium);
}

/** What comes before a name on its plate, in screen pixels: a link's dot, then the crossed eye of a Master-only item. */
export function leadWidth(kind: PlacedLabel['kind'], masterOnly: boolean, style: LabelStyle): number {
  return (kind === 'link' ? style.dot + ICON_GAP : 0) + (masterOnly ? style.icon + ICON_GAP : 0);
}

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
  /** A link's color: the dot before its label. */
  color: MapColor | null;
  /** No free spot at this zoom: not drawn, until zooming in makes room (or its item is hovered or selected). */
  hidden: boolean;
  /** A place's own point: its whole name, shown on hover, keeps off its marker too. */
  marker?: Point;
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

  private readonly touch: number;

  /** `cell` is the grid's step and `touch` what counts as only touching, both in plane units. */
  constructor(cell: number, touch: number) {
    this.cell = cell;
    this.touch = touch;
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

  /** Whether the box covers a taken one, `except` (its own name's plate, which it grows from) left out. */
  hits(box: LabelBox, except?: LabelBox): boolean {
    const [left, right, top, bottom] = this.span(box);
    for (let i = left; i <= right; i++) {
      for (let j = top; j <= bottom; j++) {
        if (this.cells.get(`${i},${j}`)?.some((other) => other !== except && covers(box, other, this.touch))) return true;
      }
    }
    return false;
  }
}

/** Whether two boxes share a surface more than `touch` wide and tall: sharing an edge is not covering. */
function covers(a: LabelBox, b: LabelBox, touch: number): boolean {
  return (
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > touch &&
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > touch
  );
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
 *   first where it runs along no area's outline. Past its widest (`widestText`) it is cut.
 * - An area's name goes inside its area, as near its centre as it can; when
 *   it doesn't fit it is left out if another area of the same Document shows
 *   the name, else written whole over the area's edges when it is only a
 *   little too wide, else whole beside the area; only when the whole name
 *   has no free spot is it cut shorter to fit inside. Whole always comes
 *   before cut, so a smaller size, whose plate is smaller, never shows less
 *   of a name than a larger one would in the same room.
 * - A subtitle is written under its area's name, on the same plate, when the
 *   name is whole and the taller plate still has room; the name takes a spot
 *   with room for its subtitle before one without, over its area's edges
 *   too: inside with the subtitle, over the edges with it, inside without.
 * - No plate is wider than the plane: far zoomed out a name is cut to what
 *   the plane holds, and left out when not even that fits.
 * - A link's label goes beside its curve, sliding along it, else over the
 *   curve, never across an area's outline.
 *
 * The result depends on the map, the zoom and the size only, never on where
 * the view is panned: the board keeps it while the map is dragged around.
 * Returned lowest priority first, the order they are drawn in.
 */
export function placeLabels({ board, named, planeWidth, planeHeight, s, style, measure }: LabelSetup): PlacedLabel[] {
  const taken = new BoxIndex(96 * s, TOUCH * s);
  const free = (box: LabelBox, except?: LabelBox) => !taken.hits(grown(box, PLATE_GAP * s), except);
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
  // A plate is never wider than the plane: far zoomed out, a name is cut to what the plane holds, or left out.
  const cut = (full: string, kind: Exclude<LabelText, 'subtitle'>, lead: number) =>
    shorten(full, Math.min(widestText(kind, style), planeWidth / s - 2 * style[kind].padX - lead), labelFont(kind, style), measure);
  const fitsPlane = (size: { width: number; height: number }) => size.width <= planeWidth && size.height <= planeHeight;

  // An area's plate with its subtitle under the name: as wide as the longer line, centred on the name's.
  const subtitlePlate = (name: LabelBox, subtitle: string): { box: LabelBox; text: string } => {
    const text = shorten(subtitle, widestText('subtitle', style), labelFont('subtitle', style), measure);
    const plateWidth = Math.max(name.width, (width(text, 'subtitle') + 2 * style.area.padX) * s);
    return {
      text,
      box: { x: name.x + name.width / 2 - plateWidth / 2, y: name.y, width: plateWidth, height: name.height + style.subtitle.line * s },
    };
  };

  // No plate goes over a place's marker, whatever its priority.
  for (const pin of board.pins) {
    taken.add({ x: pin.x - MARKER_REACH * s, y: pin.y - MARKER_REACH * s, width: 2 * MARKER_REACH * s, height: 2 * MARKER_REACH * s });
  }

  // 1. The places' names.
  const pinLabels = board.pins.flatMap((pin): PlacedLabel[] => {
    const full = placeName(pin);
    if (!full) return [];
    const { padX, padTop, padBottom, line } = style.place;
    const lead = leadWidth('pin', pin.masterOnly, style);
    const text = cut(full, 'place', lead);
    const size = { width: (width(text, 'place') + lead + 2 * padX) * s, height: (padTop + line + padBottom) * s };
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
    const sides = fitsPlane(size) ? sidesFrom(pin.labelSide) : [];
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
        marker: { x: pin.x, y: pin.y },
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
    const icon = leadWidth('area', area.masterOnly, style);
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
    // Whether the subtitle has room under a name written here: such a spot is taken before one where the name is alone.
    const roomy = (box: LabelBox) => {
      const taller = subtitle ? subtitlePlate(box, subtitle).box : box;
      return insidePlane(taller, planeWidth, planeHeight) && free(taller);
    };
    // The nearest spot where the name fits and its subtitle has room, then (unless `withSubtitle`) the nearest where the name fits.
    const firstSpot = (text: string, fits: (box: LabelBox) => boolean, withSubtitle = false) => {
      const spot =
        spots.find((at) => fits(boxAt(at, text)) && roomy(boxAt(at, text))) ?? (withSubtitle ? undefined : spots.find((at) => fits(boxAt(at, text))));
      return spot && { box: boxAt(spot, text), text };
    };
    // Over the area's edges: the centre of the name is still in the area.
    const overEdges = (box: LabelBox) => inPlane(box) && insideShape({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, area.points);
    // The name over its area's edges where the plate with its subtitle has room: the nearest spot whose plate's
    // centre is in the area, looked for on a finer grid, each spot moved inside the plane when it is over its edge.
    const withSubtitleOverEdges = (text: string, under: string) => {
      const name = boxAt(center, text);
      const plate = subtitlePlate(name, under).box;
      const steps = (extent: number) => Math.max(AREA_GRID, Math.min(SUBTITLE_GRID, Math.ceil(extent / (SUBTITLE_STEP * s))));
      const [across, down] = [steps(bounds.width), steps(bounds.height)];
      const plates: { box: LabelBox; far: number }[] = [];
      for (let i = 0; i <= across; i++) {
        for (let j = 0; j <= down; j++) {
          const at = { x: bounds.x + (bounds.width * i) / across, y: bounds.y + (bounds.height * j) / down };
          const box = clampBox({ ...plate, x: at.x - plate.width / 2, y: at.y - plate.height / 2 }, planeWidth, planeHeight);
          const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          if (insideShape(middle, area.points)) plates.push({ box, far: distance(middle) });
        }
      }
      const found = plates.sort((a, b) => a.far - b.far).find(({ box }) => free(box));
      // The name is the top of that plate, centred on it.
      return found && { box: { ...name, x: found.box.x + (plate.width - name.width) / 2, y: found.box.y }, text };
    };

    const whole = cut(full, 'area', icon);
    // A plate larger than the plane has no spot at all.
    const fits = fitsPlane(boxAt(center, whole));
    // Another of its Document's areas has the name: this one goes without, unless it fits inside (it is still shown on hover).
    const sibling = area.documentId !== null && namedDocuments.has(area.documentId);
    // Over the area's edges only when it is no more than a little too wide.
    const overhangs = fits && !sibling && boxAt(center, whole).width <= bounds.width * AREA_OVERHANG;
    // Whole inside its area, as near the centre as it can, where its subtitle has room too.
    let placed = fits ? firstSpot(whole, inside, true) : undefined;
    // A subtitle with no room under any spot inside: over the area's edges, where it has (second fix round, product owner).
    if (!placed && overhangs && subtitle && fitsPlane(subtitlePlate(boxAt(center, whole), subtitle).box)) placed = withSubtitleOverEdges(whole, subtitle);
    // Inside, without its subtitle.
    if (!placed && fits) placed = firstSpot(whole, inside);
    const elsewhere = fits && !placed && !sibling;
    // Whole over the area's edges when it does not fit inside.
    if (elsewhere && overhangs) placed = firstSpot(whole, overEdges);
    if (elsewhere && !placed) {
      // Too small or too crowded: whole, where it is least out of the area and nearest its centre.
      const reach = Math.hypot(bounds.width, bounds.height) || 1;
      let best: { box: LabelBox; score: number } | undefined;
      for (const at of spots) {
        const box = clampBox(boxAt(at, whole), planeWidth, planeHeight);
        if (!free(box)) continue;
        const outside = corners(box).filter((corner) => !insideShape(corner, area.points)).length / 4;
        const neighbour = outlines.some((other) => other.area !== area && insideShape(at, other.area.points)) ? 1 : 0;
        const score = outside + neighbour + (roomy(box) ? 0 : 1) + distance(at) / reach;
        if (!best || score < best.score) best = { box, score };
      }
      if (best) placed = { box: best.box, text: whole };
    }
    // Only a name with no free spot whole is cut shorter, to fit inside its area.
    for (const share of AREA_CUTS) {
      const text = shorten(whole, width(whole, 'area') * share, font, measure);
      if (elsewhere && !placed && text.length > MIN_CUT) placed = firstSpot(text, inside);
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
    const { box: taller, text } = subtitlePlate(label.box, subtitle);
    // The taller plate grows from the name's own, which is already taken: it is tested against every other.
    if (!insidePlane(taller, planeWidth, planeHeight) || !free(taller, label.box)) continue;
    taken.add(taller);
    label.box = taller;
    label.subtitle = text;
  }

  // 4. The links' labels, beside their curve.
  const linkLabels = board.links.flatMap((link): PlacedLabel[] => {
    const geometry = linkGeometry(board, link, (MARKER_REACH + 2) * s);
    if (!geometry) return [];
    const { padX, padTop, padBottom, line } = style.link;
    const lead = leadWidth('link', link.masterOnly, style);
    return linkLabelSpots(link).map((spot) => {
      const text = cut(spot.text, 'link', lead);
      const size = { width: (width(text, 'link') + lead + 2 * padX) * s, height: (padTop + line + padBottom) * s };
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

/** The room a place's marker takes around its point, at this zoom. */
function markerBox(at: Point, s: number): LabelBox {
  return { x: at.x - MARKER_REACH * s, y: at.y - MARKER_REACH * s, width: 2 * MARKER_REACH * s, height: 2 * MARKER_REACH * s };
}

/**
 * The outline around two boxes of one height (a cut name and its whole
 * plate): every straight line from one to the other stays inside it.
 * Clockwise from the top left, the corners that lie inside left out.
 */
export function bridgeOutline(a: LabelBox, b: LabelBox): Point[] {
  const [upper, lower] = a.y <= b.y ? [a, b] : [b, a];
  const right = (box: LabelBox) => box.x + box.width;
  const bottom = (box: LabelBox) => box.y + box.height;
  const [left, far] = [Math.min(upper.x, lower.x), Math.max(right(upper), right(lower))];
  return [
    { x: upper.x, y: upper.y },
    { x: right(upper), y: upper.y },
    ...(right(lower) > right(upper) ? [{ x: far, y: lower.y }] : right(lower) < right(upper) ? [{ x: far, y: bottom(upper) }] : []),
    { x: right(lower), y: bottom(lower) },
    { x: lower.x, y: bottom(lower) },
    ...(lower.x < upper.x ? [{ x: left, y: lower.y }] : lower.x > upper.x ? [{ x: left, y: bottom(upper) }] : []),
  ];
}

/**
 * The plate moved, as little as it takes, to a line where it lies on no
 * place's marker (tickets #549 and #563): its own line when that is free;
 * else the nearest line over or under the markers in its way, over first,
 * no further than `WHOLE_REACH` plate heights and inside the plane. Null
 * when no line will do.
 *
 * Only the markers over the plate's width and near enough to lie on one of
 * those lines are looked at, in order from the top, and each line is tried
 * once: on a map zoomed far out every marker is near every name, and this
 * runs at each hover.
 */
function offMarkers(line: LabelBox, markers: readonly Point[], s: number, planeHeight: number): LabelBox | null {
  const touch = TOUCH * s;
  const reach = WHOLE_REACH * line.height;
  // Every line that is tried lies in this band, as wide as the plate.
  const [top, bottom] = [line.y - reach, line.y + line.height + reach];
  const near = markers
    .map((at) => ({ at, box: markerBox(at, s), listed: false }))
    .filter(({ box }) => covers({ ...line, y: box.y }, box, touch) && box.y + box.height >= top && box.y <= bottom)
    .sort((a, b) => a.box.y - b.box.y);
  // The lines still to try, and every line ever listed: the one under a marker is the one over another as often as not.
  const lines = [line.y];
  const listed = new Set(lines);
  const nearer = (a: number, b: number) => Math.abs(a - line.y) - Math.abs(b - line.y) || a - b;
  while (lines.length) {
    const next = lines.reduce((best, candidate, index) => (nearer(candidate, lines[best]) < 0 ? index : best), 0);
    const [y] = lines.splice(next, 1);
    if (y < 0 || y + line.height > planeHeight || Math.abs(y - line.y) > reach) continue;
    const box = { ...line, y };
    // The markers on this line: they follow one another in `near`, from the first that reaches under the line's top.
    let [first, end] = [0, near.length];
    while (first < end) {
      const middle = (first + end) >> 1;
      if (near[middle].box.y + near[middle].box.height > y) end = middle;
      else first = middle + 1;
    }
    let free = true;
    for (let index = first; index < near.length && near[index].box.y < y + line.height; index++) {
      const marker = near[index];
      if (!covers(box, marker.box, touch)) continue;
      free = false;
      if (marker.listed) continue;
      marker.listed = true;
      for (const other of [marker.at.y - UPRIGHT_GAP * s - line.height, marker.at.y + UPRIGHT_GAP * s]) {
        if (!listed.has(other)) {
          listed.add(other);
          lines.push(other);
        }
      }
    }
    if (free) return box;
  }
  return null;
}

/** Every place's point a name keeps off: its own (`label.marker`) among them. */
function markersOf(label: PlacedLabel, markers: readonly Point[]): readonly Point[] {
  return label.marker ? [label.marker, ...markers] : markers;
}

/**
 * The plate of a name shown whole (on hover or focus, tickets #543 and
 * #549): as wide as the full name needs, growing from the side the name is
 * anchored on, kept inside the plane, and on no place's marker (`markers`:
 * every place's point; its own is `label.marker`). On its own line when that
 * is free; else on the nearest line over or under the markers in its way,
 * over first, no further than `WHOLE_REACH` plate heights. Null when no
 * line will do: the name is then shown cut (`activeBox`).
 */
export function wholeBox(
  label: PlacedLabel,
  s: number,
  style: LabelStyle,
  measure: Measure,
  planeWidth: number,
  planeHeight: number,
  markers: readonly Point[] = [],
): LabelBox | null {
  const kind = label.kind === 'pin' ? 'place' : label.kind;
  const lead = leadWidth(label.kind, label.masterOnly, style);
  const width = Math.max(label.box.width, (measure(label.full, labelFont(kind, style)) + lead + 2 * style[kind].padX) * s);
  const x =
    label.anchor === 'start' ? label.box.x : label.anchor === 'end' ? label.box.x + label.box.width - width : label.box.x + (label.box.width - width) / 2;
  return offMarkers(clampBox({ ...label.box, x, width }, planeWidth, planeHeight), markersOf(label, markers), s, planeHeight);
}

/**
 * Where a name is drawn while the pointer or the keyboard is on its item
 * (tickets #543, #549 and #563), and whether that is the whole name:
 *
 * - whole, when it was cut or left out and the whole name has a spot
 *   (`wholeBox`) no wider than the plane;
 * - else on its own plate, as at rest;
 * - a name left out at rest has no plate of its own: it is drawn cut where
 *   it was tried, moved to the nearest line on no place's marker.
 *
 * Null when nothing of it can be drawn: no line off the markers, or a plane
 * smaller than the cut name's plate. The item then tells its name with a
 * tooltip of its own (the board's `<title>` on a marker or an area).
 */
export function activeBox(
  label: PlacedLabel,
  s: number,
  style: LabelStyle,
  measure: Measure,
  planeWidth: number,
  planeHeight: number,
  markers: readonly Point[],
): { box: LabelBox; whole: boolean } | null {
  // Zoomed so far out that the plane is smaller than the plate: nothing to draw inside it.
  if (label.box.width > planeWidth || label.box.height > planeHeight) return null;
  if (label.hidden || label.text !== label.full) {
    const whole = wholeBox(label, s, style, measure, planeWidth, planeHeight, markers);
    if (whole && whole.width <= planeWidth) return { box: whole, whole: true };
  }
  if (!label.hidden) return { box: label.box, whole: false };
  const box = offMarkers(label.box, markersOf(label, markers), s, planeHeight);
  return box && { box, whole: false };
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
