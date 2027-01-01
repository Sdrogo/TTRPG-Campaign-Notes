import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useGeoActive, type GeoActiveStore } from '../../lib/geoActive';
import { arrowHead, curvePath, endRef, findItem, isDimmed, placeName, type Curve, type GeoItemRef } from '../../lib/geoMaps';
import { colorValue } from '../../lib/maps';
import type { GeoArea, GeoBoard, GeoLink, GeoPin } from '../../types/geoMap';
import type { MapColor } from '../../types/map';
import { GeoPinMarker } from './GeoPinMarker';

// The areas, links and places of a geographic map, each drawn by a component
// of its own that is drawn again only when something of that one item
// changes (ticket #569). A map may hold 60 areas, 300 places and 400 links:
// drawn by the board itself they were all built again at every pointer move
// of a drag and at every hover change. Here a drag of the view draws none of
// them again (the layers are given nothing that a drag changes), and a hover
// or focus change draws again only the place that gains or loses its ring:
// each place reads what the pointer and the keyboard are on from the map's
// store (`GeoActiveStore`) for itself. Every handler a layer is given must
// stay the same function between the board's redraws, or that is lost.

/** A press on an area or a place, which the board turns into a click or a drag. */
type PressItem = (event: React.PointerEvent, ref: GeoItemRef) => void;

/**
 * Whether no name can be drawn for an item (`kind:id`) even under the pointer
 * or on focus (ticket #563): it then tells its name with a tooltip. Asked by
 * the one item the pointer or the keyboard is on, never for every item.
 */
type IsNameless = (item: string) => boolean;

/** Whether the item is hovered or focused and has no name to show: drawn again only when that answer changes. */
function useTooltip(active: GeoActiveStore, item: string, isNameless: IsNameless): boolean {
  return useGeoActive(active, (now) => (now.hovered === item || now.focused === item) && isNameless(item));
}

/** The opacity of what the Tag filter leaves out, and of what only the Master sees. */
const DIMMED = 0.2;
const MASTER_ONLY = 0.65;

interface AreaShapeProps {
  area: GeoArea;
  s: number;
  selected: boolean;
  /** One of the selected Document's areas (spec 77 Decision 6). */
  outlined: boolean;
  opacity: number;
  shaping: boolean;
  /** Whether its name is written on the map; without one the shape tells it with a tooltip. */
  named: boolean;
  active: GeoActiveStore;
  isNameless: IsNameless;
  onPress: PressItem;
}

const AreaShape = memo(function AreaShape({ area, s, selected, outlined, opacity, shaping, named, active, isNameless, onPress }: AreaShapeProps) {
  const color = colorValue(area.color);
  const tooltip = useTooltip(active, `area:${area.id}`, isNameless);
  return (
    <polygon
      data-hover={`area:${area.id}`}
      role="button"
      aria-label={placeName(area)}
      aria-pressed={selected}
      points={area.points.map(([x, y]) => `${x},${y}`).join(' ')}
      fill={color}
      fillOpacity={area.filled ? 0.22 : 0}
      stroke={color}
      strokeWidth={(selected ? 4 : outlined ? 3 : 2) * s}
      strokeDasharray={area.dashed ? `${10 * s} ${7 * s}` : undefined}
      strokeLinejoin="round"
      opacity={opacity}
      style={{ cursor: shaping ? 'move' : 'pointer' }}
      onPointerDown={(event) => onPress(event, { kind: 'area', id: area.id })}
    >
      {(!named || tooltip) && <title>{placeName(area)}</title>}
    </polygon>
  );
});

export interface GeoAreaShapesProps {
  /** The areas as shown: the saved ones, or a drag's preview. */
  areas: GeoArea[];
  /** How many plane units one screen pixel is. */
  s: number;
  /** The selected area and the first end of a link being drawn, as `area:<id>`; null for none or another kind. */
  selected: string | null;
  linkStart: string | null;
  /** The selected place's Document: each of its areas is outlined (spec 77 Decision 6). */
  outlinedDocumentId: string | null;
  /** The Tag filter, and the color a legend row highlights (spec 77b Decision 7): the others step back. */
  tagId: string | null;
  highlight: MapColor | null;
  /** The areas whose name is written on the map (`namedAreaIds`); the others tell it with a tooltip. */
  named: ReadonlySet<string>;
  /** What the pointer and the keyboard are on: each area follows it for itself. */
  active: GeoActiveStore;
  /** The same function from one redraw to the next. */
  isNameless: IsNameless;
  /** Whether areas are dragged rather than opened (the select tool while editing). */
  shaping: boolean;
  onPress: PressItem;
}

/**
 * The areas of a geographic map, in the map's order: each a shape in its
 * color, thicker when selected or when its Document is, faded by the Tag
 * filter or a legend row. Drawn again only when one of these changes, and
 * then only the areas it changes (ticket #569).
 */
export const GeoAreaShapes = memo(function GeoAreaShapes({
  areas,
  s,
  selected,
  linkStart,
  outlinedDocumentId,
  tagId,
  highlight,
  named,
  active,
  isNameless,
  shaping,
  onPress,
}: GeoAreaShapesProps) {
  return areas.map((area) => {
    const key = `area:${area.id}`;
    return (
      <AreaShape
        key={area.id}
        area={area}
        s={s}
        selected={selected === key || linkStart === key}
        outlined={outlinedDocumentId !== null && area.documentId === outlinedDocumentId}
        opacity={isDimmed(area, tagId) || (highlight && area.color !== highlight) ? DIMMED : area.masterOnly ? MASTER_ONLY : 1}
        shaping={shaping}
        named={named.has(area.id)}
        active={active}
        isNameless={isNameless}
        onPress={onPress}
      />
    );
  });
});

/** A link with the part of its curve that is drawn (`linkGeometry`). */
export interface GeoLinkShape {
  link: GeoLink;
  curve: Curve;
}

interface LinkShapeProps extends GeoLinkShape {
  s: number;
  selected: boolean;
  /** What a screen reader says of it: the two places it joins. */
  name: string;
  /** Whether a click opens the link (the map is being edited). */
  opens: boolean;
  onOpen: (linkId: string) => void;
}

/** Whether two curves are drawn the same: the same three points. */
function sameCurve(a: Curve, b: Curve): boolean {
  return (['from', 'control', 'to'] as const).every((point) => a[point].x === b[point].x && a[point].y === b[point].y);
}

/**
 * A link is drawn again when its curve is another one, not merely worked out again: while a place is dragged every
 * curve is, and only those of the links that end on it change.
 */
function sameLink(before: LinkShapeProps, now: LinkShapeProps): boolean {
  return (
    before.link === now.link &&
    sameCurve(before.curve, now.curve) &&
    before.s === now.s &&
    before.selected === now.selected &&
    before.name === now.name &&
    before.opens === now.opens &&
    before.onOpen === now.onOpen
  );
}

const LinkShape = memo(function LinkShape({ link, curve, s, selected, name, opens, onOpen }: LinkShapeProps) {
  const color = colorValue(link.color);
  const path = curvePath(curve);
  const head = { fill: color, stroke: 'var(--bg-base)', strokeWidth: s, style: { pointerEvents: 'none' as const } };
  return (
    <g opacity={link.masterOnly ? MASTER_ONLY : 1}>
      <path
        d={path}
        data-hover={`link:${link.id}`}
        fill="none"
        stroke="transparent"
        strokeWidth={14 * s}
        role="button"
        aria-label={name}
        style={{ cursor: opens ? 'pointer' : 'default' }}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => onOpen(link.id)}
      />
      {/* A dark line under the dashes keeps them readable on a bright picture (ticket #543). */}
      <path
        d={path}
        fill="none"
        stroke="var(--bg-base)"
        strokeOpacity={0.7}
        strokeWidth={(selected ? 6 : 4.5) * s}
        style={{ pointerEvents: 'none' }}
      />
      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={(selected ? 3.5 : 2) * s}
        strokeDasharray={`${7 * s} ${5 * s}`}
        style={{ pointerEvents: 'none' }}
      />
      {link.direction !== 'none' && <polygon points={arrowHead(curve.control, curve.to, 12 * s)} {...head} />}
      {link.direction === 'both' && <polygon points={arrowHead(curve.control, curve.from, 12 * s)} {...head} />}
    </g>
  );
}, sameLink);

export interface GeoLinkShapesProps {
  /** Every link that has both its ends on the map, with its curve. */
  shapes: GeoLinkShape[];
  /** The saved map: a link is named after the two places it joins. */
  board: GeoBoard;
  s: number;
  /** The selected link's id; null for none. */
  selectedId: string | null;
  /** Whether a click opens a link (the map is being edited). */
  opens: boolean;
  /** A click on a link; the board opens it only while editing. */
  onOpen: (linkId: string) => void;
}

/**
 * The links of a geographic map: each a dashed curve in its color over a
 * dark line, under a wide unseen path that takes the pointer, with its arrow
 * heads. Drawn again only when the links, the zoom or the selected link
 * change (ticket #569).
 */
export const GeoLinkShapes = memo(function GeoLinkShapes({ shapes, board, s, selectedId, opens, onOpen }: GeoLinkShapesProps) {
  const { t } = useTranslation();
  const nameOfEnd = (end: GeoLink['from']) => placeName(findItem(board, endRef(end))!);
  return shapes.map(({ link, curve }) => (
    <LinkShape
      key={link.id}
      link={link}
      curve={curve}
      s={s}
      selected={selectedId === link.id}
      name={t('maps.geo.linkBetween', { from: nameOfEnd(link.from), to: nameOfEnd(link.to) })}
      opens={opens}
      onOpen={onOpen}
    />
  ));
});

/** What a place's marker asks of the board; each stays the same function between redraws. */
export interface GeoPinHandlers {
  onPress: PressItem;
  /** The place (`pin:<id>`) took the focus. */
  onFocus: (key: string) => void;
  onBlur: () => void;
  /** Enter or Space on the focused place: it opens, as a click does. */
  onOpen: (pin: GeoPin) => void;
}

interface PinShapeProps extends GeoPinHandlers {
  pin: GeoPin;
  s: number;
  active: GeoActiveStore;
  selected: boolean;
  opacity: number;
  shaping: boolean;
  isNameless: IsNameless;
}

const PinShape = memo(function PinShape({ pin, s, active, selected, opacity, shaping, isNameless, onPress, onFocus, onBlur, onOpen }: PinShapeProps) {
  const key = `pin:${pin.id}`;
  // Whether the pointer, the keyboard, both or neither are on this place: drawn again only when that changes.
  const on = useGeoActive(active, (now) => (now.hovered === key ? 1 : 0) + (now.focused === key ? 2 : 0));
  const [hovered, focused] = [on % 2 === 1, on >= 2];
  // Hovered or focused with no name that can be drawn: the marker tells it, as an area without a name does (ticket #563).
  const tooltip = useTooltip(active, key, isNameless);
  return (
    <g
      data-pin={pin.id}
      data-hover={key}
      role="button"
      tabIndex={0}
      aria-label={placeName(pin)}
      aria-pressed={selected}
      opacity={opacity}
      style={{ cursor: shaping ? 'move' : 'pointer', outline: 'none' }}
      onPointerDown={(event) => onPress(event, { kind: 'pin', id: pin.id })}
      onFocus={() => onFocus(key)}
      onBlur={onBlur}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onOpen(pin);
      }}
    >
      {tooltip && <title>{placeName(pin)}</title>}
      <GeoPinMarker
        x={pin.x}
        y={pin.y}
        s={s}
        color={colorValue(pin.color)}
        isDocument={pin.documentId !== null}
        hovered={hovered}
        focused={focused}
        selected={selected}
      />
    </g>
  );
});

export interface GeoPinShapesProps extends GeoPinHandlers {
  /** The places as shown: the saved ones, or a drag's preview. */
  pins: GeoPin[];
  s: number;
  /** What the pointer and the keyboard are on: each place follows it for itself. */
  active: GeoActiveStore;
  /** The selected place and the first end of a link being drawn, as `pin:<id>`; null for none or another kind. */
  selected: string | null;
  linkStart: string | null;
  /** The Tag filter: a place without the Tag steps back. */
  tagId: string | null;
  /** The same function from one redraw to the next. */
  isNameless: IsNameless;
  /** Whether places are dragged rather than opened (the select tool while editing). */
  shaping: boolean;
}

/**
 * The places of a geographic map, in the map's order: each a marker
 * (`GeoPinMarker`) that takes the pointer and the keyboard's focus, with its
 * ring for what it is now. A hover or focus change draws again only the
 * place that gains the ring and the one that loses it; a drag of the view
 * draws none (ticket #569).
 */
export const GeoPinShapes = memo(function GeoPinShapes({
  pins,
  s,
  active,
  selected,
  linkStart,
  tagId,
  isNameless,
  shaping,
  onPress,
  onFocus,
  onBlur,
  onOpen,
}: GeoPinShapesProps) {
  return pins.map((pin) => {
    const key = `pin:${pin.id}`;
    return (
      <PinShape
        key={pin.id}
        pin={pin}
        s={s}
        active={active}
        selected={selected === key || linkStart === key}
        opacity={isDimmed(pin, tagId) ? DIMMED : pin.masterOnly ? MASTER_ONLY : 1}
        shaping={shaping}
        isNameless={isNameless}
        onPress={onPress}
        onFocus={onFocus}
        onBlur={onBlur}
        onOpen={onOpen}
      />
    );
  });
});
