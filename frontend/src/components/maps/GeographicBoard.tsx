import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Box, Button, CloseButton, Group, Paper, Stack, Text } from '@mantine/core';
import { PlusIcon } from '@phosphor-icons/react';
import { useFillHeight } from '../../hooks/useFillHeight';
import { useTranslation } from 'react-i18next';
import { useBackState } from '../../lib/backNav';
import { canClose, clickDraft, startDraft, undoCorner, type AreaDraft } from '../../lib/areaDraw';
import {
  addLink,
  bendThrough,
  clampToPlane,
  endPoint,
  endRef,
  fillView,
  findItem,
  fitView,
  keepMiddle,
  insertCorner,
  isDimmed,
  linkLine,
  moveCorner,
  moveCorners,
  newArea,
  newPin,
  placeName,
  placeSubtitle,
  placedDocumentIds,
  pinnedDocumentIds,
  areaDocumentIds,
  areasOfDocument,
  documentAreaColor,
  namedAreaIds,
  saveArea,
  pointOnCurve,
  putArea,
  putPin,
  removeCorner,
  removeItem,
  removeLink,
  toPlane,
  trimLink,
  updateLink,
  zoomAt,
  type GeoItemRef,
  type View,
} from '../../lib/geoMaps';
import { createGeoActiveStore } from '../../lib/geoActive';
import { LABEL_STYLES, MARKER_REACH, activeBox, labelItemKey, labelShift, placeLabels, type PlacedLabel } from '../../lib/geoLabels';
import { geoPlaces, placeBounds, placeOfRef, viewOnPlace, PLACE_ZOOM, type GeoPlace, type Rect } from '../../lib/geoPlaces';
import { setOwnLabelSize, useOwnLabelSize } from '../../lib/geoLabelSize';
import { colorValue, type Point } from '../../lib/maps';
import { forgetTextWidths, measureText } from '../../lib/textMeasure';
import type { Document } from '../../types/document';
import type { AreaLabels, GeoArea, GeoBoard, GeoLink, GeoPin, LabelSize } from '../../types/geoMap';
import type { MapColor } from '../../types/map';
import type { Tag } from '../../types/tag';
import { ArrowDialog } from './ArrowDialog';
import { GeoAreaShapes, GeoLinkShapes, GeoPinShapes } from './GeoBoardItems';
import { GeoActiveLabelLayer } from './GeoLabelLayer';
import { AreaDialog } from './AreaDialog';
import { BottomSheet, SHEET_Z_INDEX } from './BottomSheet';
import { GeoPlacesList } from './GeoPlacesList';
import {
  GEO_NARROW_WIDTH,
  GeoToolbar,
  type GeoFit,
  type GeoFullScreen,
  type GeoTool,
} from './GeoToolbar';
import { MapLegend, type LegendSetup } from './MapLegend';
import { PinDialog } from './PinDialog';

/** What the board measures before it is laid out (and in tests, where nothing is). */
const FALLBACK_SIZE = { width: 800, height: 600 };
/** How far, in screen pixels, a press moves before it is a drag and not a click. */
const DRAG_THRESHOLD = 4;
/** Screen sizes of what stays the same size whatever the zoom. */
const HANDLE_SIZE = 9;
/** How far short of a place's point a link's curve stops, in screen pixels: clear of its marker. */
const PIN_GAP = MARKER_REACH + 2;
/** How much one press of a zoom button zooms. */
const ZOOM_STEP = 1.25;
/** How far, in pixels, the legend, the place's card and the hint keep from the canvas edges (ticket #542). */
const INSET = 12;
/**
 * What Escape closes before it leaves full screen (ticket #542): a dialog,
 * drawer or popover, a menu, a field's open options such as the Tag filter's
 * (whose list stays on the page while closed, so the field says whether it
 * is open). Not any expanded control: a section left unfolded in the pane
 * beside the map is nothing Escape closes, and must not hold full screen.
 */
const OPEN_LAYER = '[role="dialog"], [role="menu"], [role="combobox"][aria-expanded="true"]';

/** The places list docked left of the map on a wide board, and its popover on a narrow one (ticket #544). */
const LIST_WIDTH = 312;
/** How far in from the canvas's corner the list's popover sits, and its greatest height. */
const POPOVER_INSET = 8;
const POPOVER_MAX_HEIGHT = 520;
/** The least of the board, in pixels, a sheet must leave free for the map to move a place into it. */
const MIN_FREE_HEIGHT = 96;

/** A hint's buttons keep their width where the hint is squeezed: its sentence wraps instead. */
const KEEP_WIDTH = { flexShrink: 0 };

type Tool = GeoTool;

/**
 * A press on the board, until it is released: `pan` moves the view (and is a
 * click on `click` or the plane when it doesn't move), `pinch` zooms and pans
 * it with two fingers, the others drag an item, a corner or a link's bend
 * while editing.
 */
type Drag =
  | { kind: 'pan'; start: Point; view: View; moved: boolean; click: GeoItemRef | null }
  | { kind: 'pinch'; distance: number; middle: Point; view: View }
  | { kind: 'item'; ref: GeoItemRef; start: Point; moved: boolean }
  | { kind: 'corner'; areaId: string; index: number; start: Point; moved: boolean }
  | { kind: 'bend'; linkId: string; start: Point; moved: boolean };

type Editing =
  | { kind: 'area'; area: GeoArea; isNew: boolean }
  | { kind: 'pin'; pin: GeoPin; isNew: boolean }
  | { kind: 'link'; id: string }
  | null;

export interface GeographicBoardProps {
  roomId: string;
  /** The map's id: the viewer's own size for its names is kept under it, in this browser (ticket #543). */
  mapId: string;
  board: GeoBoard;
  planeWidth: number;
  planeHeight: number;
  backgroundUrl: string | null;
  /**
   * Whether the viewer may change the map here: false on a phone, for a
   * member who can't change it, and in "View as". The board still opens for
   * reading; "Modifica la mappa" switches it to editing (spec 38b).
   */
  editable: boolean;
  isMaster: boolean;
  /** The Room's Documents the viewer sees, for binding an area or pin. */
  documents: Document[];
  /** The Room's Tags, for the filter (Decision 8). */
  tags: Tag[];
  onChange: (board: GeoBoard) => void;
  /** Given where the split pane fits (spec 38b): a click on a Document's area or pin shows it there. */
  onSelectDocument?: (documentId: string) => void;
  /** Given where the split pane fits (spec 50): a click on a plain area or pin, while reading, shows it there. */
  onSelectPlace?: (ref: GeoItemRef) => void;
  /**
   * The place the split pane shows, null when it shows none: the selection
   * follows it while reading, so a reload or a pick in the pane highlights
   * it on the map (spec 50). Left out, the selection is the board's own.
   */
  paneItem?: GeoItemRef | null;
  /** The board's height; the full page's by default. */
  height?: string | number;
  /**
   * On a phone (ticket #544): the strip's phone form, and the places list in
   * a sheet from the bottom of the screen.
   */
  phone?: boolean;
  /**
   * How much of the screen's bottom, in pixels, the page's sheet covers
   * (the open place on a phone, ticket #544), 0 with none: the map moves the
   * open place into what is left of the board above it.
   */
  sheetHeight?: number;
  /** Where a Document with several areas has its name (spec 77 Decision 5); every area by default. */
  areaLabels?: AreaLabels | null;
  /** The map's area color legend (spec 77b), bottom left of the board. */
  legend?: LegendSetup;
  /**
   * The full-screen view (ticket #542), where the page offers it: the strip
   * gets its button and, while on, the map's name; Escape leaves it once
   * nothing else is open. The page lays the board over the window.
   */
  fullScreen?: GeoFullScreen;
  /** Always the strip's narrow form, whatever the width, and no places list: the small board on a Document's page. */
  narrowToolbar?: boolean;
  /** Something the page must say over the map, top left: a failed save while full screen hides the heading. */
  notice?: ReactNode;
  /** The size of the map's names for everyone (ticket #543); medium by default. */
  labelSize?: LabelSize;
  /**
   * Given to who manages the map (its creator and the Master): makes a size
   * the map's own, for everyone. Left out, "Dimensione dei nomi" only offers
   * the viewer's own size.
   */
  onLabelSizeForAll?: (size: LabelSize) => void;
  /** While the map's size is being saved. */
  labelSizeSaving?: boolean;
}

/** The point halfway between two others. */
function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * A geographic map (spec 38): the plane with its background, the areas, the
 * links and the pins, in one SVG the viewer pans (drag) and zooms (wheel,
 * two-finger pinch or buttons), under a strip with every control
 * (`GeoToolbar`, ticket #542). It opens with the whole plane in view;
 * "Riempi il riquadro" fills the board with it instead. The legend sits
 * bottom left, the selected place's card top right and the drawing hint
 * bottom centre, so none covers another. It opens for reading (spec 38b): a click on
 * a Document's area or pin shows the Document in the split pane, on any
 * other its card; the Tag filter dims what lacks the Tag. "Luoghi" lists
 * the map's areas and places by name (ticket #544), from the same board the
 * viewer received and so with nothing hidden from them (VR-07): docked left
 * of the map on a wide board, where it stays open, a popover on a narrow
 * one and a sheet on a phone, both closing after a choice, which centres the
 * map on the place and opens it as a click would. Every name sits
 * on a plate and is placed where it covers no other name and no place
 * (`placeLabels`, ticket #543): one with no room is left out until zooming in
 * makes some; "Dimensione dei nomi" draws them all in one of three sizes,
 * the map's or the viewer's own. Places are reached with Tab and opened with
 * Enter. The areas, the links and the places are drawn by components that
 * are drawn again only for what changes (`GeoBoardItems`, ticket #569): none
 * while the view is dragged, and at a hover or focus change only the place
 * that gains or loses its ring, whatever the map holds. What is under the
 * pointer is read from the map's own `pointerover` (`data-hover` on every
 * item, ticket #563), so the hover follows the map when it moves under a
 * resting pointer; a place no name can be drawn for tells it with a tooltip
 * while the pointer or the keyboard is on it.
 * After "Modifica la mappa": draw an area corner by corner, place a pin, link
 * two items, drag pins, areas, corners and a link's curve, edit a place from
 * its card, Delete to remove what is selected. Every change goes out through
 * `onChange` as the whole map. A Document may have several areas (spec 77):
 * selecting one, or its Document in the pane, outlines them all, and its
 * card adds one more.
 */
export function GeographicBoard({
  roomId,
  board,
  planeWidth,
  planeHeight,
  backgroundUrl,
  editable,
  isMaster,
  documents,
  tags,
  onChange,
  onSelectDocument,
  onSelectPlace,
  paneItem,
  height: heightProp,
  phone = false,
  sheetHeight = 0,
  areaLabels = null,
  legend,
  fullScreen,
  narrowToolbar = false,
  notice,
  mapId,
  labelSize = 'medium',
  onLabelSizeForAll,
  labelSizeSaving,
}: GeographicBoardProps) {
  const { t, i18n } = useTranslation();
  const backState = useBackState();
  const wrapper = useRef<HTMLDivElement>(null);
  // Down to the bottom of the screen, unless the page gives a height.
  const fill = useFillHeight(wrapper, heightProp === undefined);
  const height = heightProp ?? fill;
  const svg = useRef<SVGSVGElement>(null);
  // The canvas under the strip: its size on screen, followed as it changes.
  const canvas = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState(FALLBACK_SIZE);
  // Whether that size is known, or known not to come (a canvas nothing lays out): until then the map's content is
  // not drawn. Drawn for the fallback size first, a full map was drawn and its names placed twice on opening, the
  // second time a moment later at the zoom that fits the real canvas (ticket #569).
  const [measured, setMeasured] = useState(false);
  useLayoutEffect(() => {
    const { width, height } = canvas.current!.getBoundingClientRect();
    if (!width || !height) setMeasured(true);
  }, []);
  // How the plane is fitted until the view is moved: whole on opening (ticket #542, option B).
  const [fitMode, setFitMode] = useState<GeoFit>('whole');
  // Null while a fit is shown, as on opening; set once panned or zoomed.
  const [moved, setMoved] = useState<View | null>(null);
  const filled = fillView(planeWidth, planeHeight, box.width, box.height);
  const view = moved ?? (fitMode === 'fill' ? filled : fitView(planeWidth, planeHeight, box.width, box.height));
  // The fit to mark: the one in view, and "fill" still while it is only panned.
  const fitShown: GeoFit | null =
    moved === null ? fitMode : fitMode === 'fill' && Math.abs(moved.k - filled.k) < 1e-9 ? 'fill' : null;
  const full = fullScreen?.on ?? false;
  // The board's own width: the canvas and, beside it, the docked places list.
  const [boardWidth, setBoardWidth] = useState(FALLBACK_SIZE.width);
  const narrow = narrowToolbar || boardWidth < GEO_NARROW_WIDTH;
  // The places list (ticket #544): closed on opening the map, and not kept across visits.
  const [listOpen, setListOpen] = useState(false);
  // A choice closes the popover and the sheet, not the docked panel: it is back when the board is wide again.
  const [listDismissed, setListDismissed] = useState(false);
  const listForm = phone ? 'sheet' : narrow ? 'popover' : 'docked';
  const listShown = !narrowToolbar && listOpen && (listForm === 'docked' || !listDismissed);
  // The map opens for reading; editing is asked for (spec 38b).
  const [editMode, setEditMode] = useState(false);
  const canEdit = editable && editMode;
  const [tool, setTool] = useState<Tool>('select');
  const [draft, setDraft] = useState<AreaDraft | null>(null);
  // "Add an area" (spec 77 Decision 4): the area the new one copies its Document and look from.
  const [areaLike, setAreaLike] = useState<GeoArea | null>(null);
  const [linkStart, setLinkStart] = useState<GeoItemRef | null>(null);
  const [selected, setSelected] = useState<GeoItemRef | { kind: 'link'; id: string } | null>(paneItem ?? null);
  // A new place in the pane selects it, and closing the pane clears it, while
  // reading. The pane stands for a Document by its first area: when another
  // of its areas is the one that was tapped, that one stays selected (it is
  // the one the map centres above a phone's sheet, QA N1 of #544).
  const paneKey = paneItem ? `${paneItem.kind}:${paneItem.id}` : null;
  const [followed, setFollowed] = useState(paneKey);
  if (paneItem !== undefined && followed !== paneKey) {
    setFollowed(paneKey);
    const paneDocument = paneItem && findItem(board, paneItem)?.documentId;
    const tapped = selected && selected.kind !== 'link' ? findItem(board, selected) : undefined;
    if (!canEdit && !(paneDocument && tapped?.documentId === paneDocument)) setSelected(paneItem);
  }
  const [editing, setEditing] = useState<Editing>(null);
  const [tagId, setTagId] = useState<string | null>(null);
  // The pin, area or link under the pointer, and the place reached with the keyboard (ticket #543). Kept in a store
  // of the map's own, not in the board's state (ticket #569): a change draws again the place that gains or loses
  // its ring and the names, which read it there, and not the board with its strip, its legend and every item.
  const [active] = useState(createGeoActiveStore);
  // What is under the pointer is what the browser's last `pointerover` on the map says (ticket #563): the item
  // (`data-hover`) the element belongs to, or none. Not each element's own enter and leave: a zoom places the names
  // again and may take the very element under a resting pointer out of the map, and the browser sends no
  // `pointerout` for an element that is gone (React builds `pointerleave` from it), only a `pointerover` for what
  // is under the pointer next. So the hover follows the map with no work at each view change, and none at each
  // pointer move: the browser sends these only when the pointer crosses from one element to another.
  const hoverOver = (event: React.PointerEvent) =>
    active.set({ hovered: (event.target as Element).closest('[data-hover]')?.getAttribute('data-hover') ?? null });
  // Off the map, onto the page around it or out of the window: nothing on the map is under the pointer.
  const hoverOut = (event: React.PointerEvent) => {
    if (!(event.relatedTarget instanceof Node && svg.current!.contains(event.relatedTarget))) active.set({ hovered: null });
  };
  // A press focuses a place too: only a focus that follows no press shows the keyboard's ring.
  const pressed = useRef(false);
  // The names' size: the viewer's own for this map, else the map's (ticket #543).
  const ownSize = useOwnLabelSize(mapId);
  const labelStyle = LABEL_STYLES[ownSize ?? labelSize];
  // A webfont that arrives changes every name's width: they are measured and placed again.
  const [fonts, setFonts] = useState(0);
  useEffect(() => {
    const refresh = () => {
      forgetTextWidths();
      setFonts((count) => count + 1);
    };
    document.fonts.addEventListener('loadingdone', refresh);
    return () => document.fonts.removeEventListener('loadingdone', refresh);
  }, []);
  // The color a legend row highlights: the other areas step back (spec 77b Decision 7).
  const [highlight, setHighlight] = useState<MapColor | null>(null);
  useEffect(() => {
    if (!highlight) return;
    const clear = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHighlight(null);
    };
    window.addEventListener('keydown', clear);
    return () => window.removeEventListener('keydown', clear);
  }, [highlight]);
  // A highlighted color no area has any more highlights nothing.
  const shownHighlight = board.areas.some((area) => area.color === highlight) ? highlight : null;
  // What a drag shows until it is dropped, when it becomes a change.
  const [preview, setPreview] = useState<GeoBoard | null>(null);
  const drag = useRef<Drag | null>(null);
  // The fingers (or the mouse) on the board, for a two-finger pinch.
  const pointers = useRef(new Map<number, Point>());
  // The wheel listener lives outside React's renders: it reads the view here.
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  });
  const shown = preview ?? board;
  const s = 1 / view.k;
  // The zoom the map's content is drawn for: the areas, the links, the places and the names, whose sizes on screen
  // do not follow the zoom. It is deferred (for the names since ticket #543, for the rest since ticket #569): a
  // wheel step first moves the view, as a drag does, and the content of a full map, some thousand shapes, is then
  // drawn for the new zoom in the background, in slices that never hold the page, and the names placed. Until it
  // is, the content is the last one drawn, scaled with the view. Not on opening: the content is first drawn when
  // the canvas is measured, for the zoom that fits it, with nothing drawn before to keep in the meantime.
  const deferredS = useDeferredValue(s);
  const drawnS = useDeferredValue(measured) ? deferredS : s;

  // A new plane size shows the whole plane again.
  const [plane, setPlane] = useState({ planeWidth, planeHeight });
  if (plane.planeWidth !== planeWidth || plane.planeHeight !== planeHeight) {
    setPlane({ planeWidth, planeHeight });
    setMoved(null);
    setFitMode('whole');
  }

  // A board that changes size (the split pane opening or closing beside it)
  // keeps a zoomed view's zoom and the point at its middle (spec 58).
  const boxRef = useRef<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      const before = boxRef.current;
      boxRef.current = { width, height };
      setBox({ width, height });
      setMeasured(true);
      // The whole board's width says whether it is wide, whatever the docked
      // places list takes of it (the canvas's own where nothing is laid out).
      setBoardWidth(wrapper.current!.getBoundingClientRect().width || width);
      if (before && (before.width !== width || before.height !== height)) {
        setMoved((current) => current && keepMiddle(current, before, { width, height }));
      }
    });
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);

  // The wheel zooms around the pointer; React's own wheel listener is
  // passive, so it couldn't keep the page from scrolling.
  useEffect(() => {
    const element = svg.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const at = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      setMoved(zoomAt(viewRef.current, Math.exp(-event.deltaY * 0.0015), at));
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  const local = (event: React.PointerEvent | React.MouseEvent): Point => {
    const rect = svg.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const planePoint = (event: React.PointerEvent | React.MouseEvent) => toPlane(view, local(event));

  const shaping = canEdit && tool === 'select';

  // --- Clicks ---------------------------------------------------------------

  const clickPlane = (at: Point) => {
    if (tool === 'area') {
      const step = clickDraft(draft ?? startDraft(), clampToPlane(at, planeWidth, planeHeight), HANDLE_SIZE * s);
      if (step.closed) {
        setDraft(null);
        setTool('select');
        setEditing({ kind: 'area', area: newArea(step.closed, areaLike ?? undefined), isNew: true });
        setAreaLike(null);
      } else {
        setDraft(step.draft);
      }
    } else if (tool === 'pin') {
      setEditing({ kind: 'pin', pin: newPin(clampToPlane(at, planeWidth, planeHeight)), isNew: true });
    } else if (tool === 'link') {
      // The empty plane drops a link's first end.
      setLinkStart(null);
    } else {
      setSelected(null);
    }
  };

  const clickItem = (ref: GeoItemRef, at: Point) => {
    if (tool === 'area' || tool === 'pin') {
      // Drawing goes on over an area or pin: the click lands on the plane.
      clickPlane(at);
    } else if (tool === 'link') {
      if (!linkStart) {
        setLinkStart(ref);
      } else if (linkStart.id !== ref.id) {
        const [next, linkId] = addLink(board, linkStart, ref);
        onChange(next);
        setLinkStart(null);
        setEditing({ kind: 'link', id: linkId });
      }
    } else {
      setSelected(ref);
      const documentId = findItem(board, ref)!.documentId;
      if (documentId) onSelectDocument?.(documentId);
      else if (!canEdit) onSelectPlace?.(ref);
    }
  };

  // --- Presses and drags ----------------------------------------------------

  const press = (event: React.PointerEvent, next: Drag) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    svg.current!.setPointerCapture?.(event.pointerId);
    // A primary pointer starts a new gesture: any finger still listed lost its release.
    if (event.isPrimary) pointers.current.clear();
    pointers.current.set(event.pointerId, local(event));
    // A second finger turns whatever the first one started into a pinch.
    const [first, second] = [...pointers.current.values()];
    if (second) {
      setPreview(null);
      const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
      drag.current = { kind: 'pinch', distance, middle: midpoint(first, second), view };
    } else {
      drag.current = next;
    }
  };

  const pressPlane = (event: React.PointerEvent) =>
    press(event, { kind: 'pan', start: local(event), view, moved: false, click: null });

  const pressItem = (event: React.PointerEvent, ref: GeoItemRef) =>
    press(
      event,
      shaping
        ? { kind: 'item', ref, start: local(event), moved: false }
        : { kind: 'pan', start: local(event), view, moved: false, click: ref },
    );

  const move = (event: React.PointerEvent) => {
    const current = drag.current;
    // Only a pointer that pressed the board moves it (not a mouse hovering during a touch).
    if (!current || !pointers.current.has(event.pointerId)) return;
    const at = local(event);
    pointers.current.set(event.pointerId, at);
    if (current.kind === 'pinch') {
      const [first, second] = [...pointers.current.values()];
      const middle = midpoint(first, second);
      const factor = Math.hypot(second.x - first.x, second.y - first.y) / current.distance;
      const zoomed = zoomAt(current.view, factor, current.middle);
      setMoved({ ...zoomed, x: zoomed.x + middle.x - current.middle.x, y: zoomed.y + middle.y - current.middle.y });
      return;
    }
    const dx = at.x - current.start.x;
    const dy = at.y - current.start.y;
    if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    current.moved = true;
    if (current.kind === 'pan') {
      setMoved({ ...current.view, x: current.view.x + dx, y: current.view.y + dy });
    } else if (current.kind === 'item') {
      const item = findItem(board, current.ref)!;
      setPreview(
        current.ref.kind === 'area'
          ? putArea(board, { ...(item as GeoArea), points: moveCorners((item as GeoArea).points, dx * s, dy * s, planeWidth, planeHeight) })
          : putPin(board, {
              ...(item as GeoPin),
              ...roundPoint(clampToPlane({ x: (item as GeoPin).x + dx * s, y: (item as GeoPin).y + dy * s }, planeWidth, planeHeight)),
            }),
      );
    } else if (current.kind === 'corner') {
      const area = board.areas.find((candidate) => candidate.id === current.areaId)!;
      setPreview(
        putArea(board, { ...area, points: moveCorner(area.points, current.index, roundPoint(toPlane(view, at)), planeWidth, planeHeight) }),
      );
    } else {
      const link = board.links.find((candidate) => candidate.id === current.linkId)!;
      const from = endPoint(board, link.from)!;
      const to = endPoint(board, link.to)!;
      setPreview(updateLink(board, link.id, { bend: bendThrough(from, to, toPlane(view, at)) }));
    }
  };

  const release = (event: React.PointerEvent) => {
    pressed.current = false;
    pointers.current.delete(event.pointerId);
    const current = drag.current;
    drag.current = null;
    // Lifting a finger ends a pinch; it is never a click.
    if (!current || current.kind === 'pinch') return;
    if (current.moved) {
      // A drag of the view changes nothing on the map; any other is dropped.
      if (current.kind !== 'pan') {
        onChange(preview!);
        setPreview(null);
      }
      return;
    }
    // A still press is a click: on an item (whether or not it could be
    // dragged), or on the plane; a still press on a handle does nothing.
    if (current.kind === 'item') clickItem(current.ref, planePoint(event));
    else if (current.kind === 'pan' && current.click) clickItem(current.click, planePoint(event));
    else if (current.kind === 'pan') clickPlane(planePoint(event));
  };

  const cancel = (event: React.PointerEvent) => {
    pressed.current = false;
    pointers.current.delete(event.pointerId);
    drag.current = null;
    setPreview(null);
  };

  // --- Keys and tools -------------------------------------------------------

  const chooseTool = (next: Tool) => {
    setTool(next);
    setDraft(null);
    setAreaLike(null);
    setLinkStart(null);
    setSelected(null);
  };

  const stopEditing = () => {
    chooseTool('select');
    setEditMode(false);
  };

  // Escape leaves full screen (ticket #542), after whatever else it closes:
  // a dialog, a menu or the filter's options, a highlighted color, a tool.
  // Heard before the page's own handlers run, while those are still open.
  const leaveFullScreen = fullScreen?.onToggle;
  useEffect(() => {
    if (!full) return;
    const leave = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || highlight || document.querySelector(OPEN_LAYER)) return;
      // In the docked places list Escape gives the focus back to the map (ticket #544).
      if ((event.target as Element).closest('[data-geo-places]')) return;
      if (tool !== 'select') chooseTool('select');
      else leaveFullScreen!();
    };
    window.addEventListener('keydown', leave, true);
    return () => window.removeEventListener('keydown', leave, true);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [full, highlight, tool, leaveFullScreen]);

  const handleKey = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      chooseTool('select');
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && canEdit && selected) {
      onChange(selected.kind === 'link' ? removeLink(board, selected.id) : removeItem(board, selected));
      setSelected(null);
    }
  };

  // --- Drawing --------------------------------------------------------------

  // What is selected, and the first end of a link being drawn, as `kind:id`: the same value from one redraw to the next.
  const selectedKey = selected && `${selected.kind}:${selected.id}`;
  const linkStartKey = linkStart && `${linkStart.kind}:${linkStart.id}`;
  const named = useMemo(() => namedAreaIds(board, areaLabels), [board, areaLabels]);

  // Every link's line, worked out again only when the map changes, and the part of it that is drawn only when the
  // zoom does too: not at a hover change nor while the view is dragged (ticket #569).
  const linkLines = useMemo(
    () =>
      // Nothing is drawn before the canvas is measured.
      (measured ? shown.links : []).flatMap((link) => {
        const line = linkLine(shown, link);
        return line ? [{ link, line }] : [];
      }),
    [measured, shown],
  );
  const linkShapes = useMemo(
    () => linkLines.map(({ link, line }) => ({ link, curve: trimLink(shown, link, line, PIN_GAP * drawnS) })),
    [linkLines, shown, drawnS],
  );

  const openLink = (linkId: string) => {
    if (!canEdit) return;
    setSelected({ kind: 'link', id: linkId });
    setEditing({ kind: 'link', id: linkId });
  };

  const selectedItem = selected && selected.kind !== 'link' ? findItem(board, selected) : undefined;
  // The selected place's Document, whose every area is outlined (spec 77 Decision 6).
  const selectedDocumentId = selectedItem?.documentId ?? null;
  const documentAreas = selectedDocumentId ? areasOfDocument(board, selectedDocumentId) : [];
  const outlined = (area: GeoArea) => selectedDocumentId !== null && area.documentId === selectedDocumentId;
  // A place shows in the split pane while reading, a Document's (spec 38b)
  // and a plain one (spec 50); the card is for editing it, or where there is no pane.
  const showCard = canEdit || (selectedItem?.documentId ? !onSelectDocument : !onSelectPlace);
  const selectedArea = selected?.kind === 'area' && shaping ? shown.areas.find((area) => area.id === selected.id) : undefined;
  const selectedLink = selected?.kind === 'link' && shaping ? linkShapes.find((shape) => shape.link.id === selected.id) : undefined;
  const editedLink = editing?.kind === 'link' ? board.links.find((link) => link.id === editing.id) : undefined;
  const nameOfEnd = (end: GeoLink['from']) => placeName(findItem(board, endRef(end))!);
  const close = () => setEditing(null);

  // Every name is placed on the saved map, for this zoom and size (ticket
  // #543), and kept while the view is only panned: the pass depends on
  // neither the view's shift nor what is hovered. The zoom is deferred
  // (`drawnS`), so a full map's placement never holds up a wheel step.
  const labels = useMemo(
    () => (measured ? placeLabels({ board, named, planeWidth, planeHeight, s: drawnS, style: labelStyle, measure: measureText }) : []),
    // `fonts`: the widths are measured again once a webfont has loaded.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [measured, board, named, planeWidth, planeHeight, drawnS, labelStyle, fonts],
  );
  // A name shown whole keeps off every place's marker (ticket #549).
  const markers = useMemo(() => board.pins.map((pin) => ({ x: pin.x, y: pin.y })), [board]);
  // The place or area under the pointer, or reached with the keyboard, that no name can be drawn for even then
  // (ticket #563): no line off the markers, or a plane smaller than the name's plate. It tells its name with a
  // tooltip of its own. Looked for when the hover or the focus changes, for that one item: looking for every name
  // left out, each time the names are placed, froze a map of many places at each zoom step.
  const hiddenNames = useMemo(
    () => new Map(labels.filter((label) => label.hidden && label.kind !== 'link').map((label) => [labelItemKey(label), label])),
    [labels],
  );
  // The items ask through one function that stays the same (ticket #569), or every place would be drawn again each
  // time the names are placed. It reads the names as last placed, and keeps each answer while they stay: an item
  // asks more than once while the pointer is on it. Once the names are placed again, what the pointer and the
  // keyboard are on asks again.
  const naming = useRef<{ hidden: Map<string, PlacedLabel>; box: (label: PlacedLabel) => unknown; answers: Map<string, boolean> } | null>(null);
  useEffect(() => {
    naming.current = {
      hidden: hiddenNames,
      box: (label) => activeBox(label, drawnS, labelStyle, measureText, planeWidth, planeHeight, markers),
      answers: new Map(),
    };
    active.refresh();
  }, [hiddenNames, drawnS, labelStyle, planeWidth, planeHeight, markers, active]);
  const isNameless = useCallback((item: string) => {
    const { hidden, box, answers } = naming.current!;
    if (!answers.has(item)) {
      const label = hidden.get(item);
      answers.set(item, Boolean(label && !box(label)));
    }
    return answers.get(item)!;
  }, []);
  // The names of what the Tag filter or a legend row leaves out fade with it.
  const faded = useMemo(
    () =>
      new Set([
        ...board.pins.filter((pin) => isDimmed(pin, tagId)).map((pin) => `pin:${pin.id}`),
        ...board.areas
          .filter((area) => isDimmed(area, tagId) || (shownHighlight !== null && area.color !== shownHighlight))
          .map((area) => `area:${area.id}`),
      ]),
    [board, tagId, shownHighlight],
  );
  // While a drag shows a change, the names of what moves follow it; the others stay.
  const shifts = preview && new Map(labels.map((label) => [label.key, labelShift(label, board, preview)]));
  // The names' layer is redrawn only when a name changes: its handlers stay the same and read the latest state here.
  // So are the areas, the links and the places (ticket #569): what they are given must not change from one redraw
  // of the board to the next, or each pointer move of a drag would draw them all again.
  const handlers = useRef({ pressItem, openLink, clickItem });
  useEffect(() => {
    handlers.current = { pressItem, openLink, clickItem };
  });
  const pressShape = useCallback((event: React.PointerEvent, ref: GeoItemRef) => {
    handlers.current.pressItem(event, ref);
  }, []);
  const pressPin = useCallback((event: React.PointerEvent, ref: GeoItemRef) => {
    pressed.current = true;
    handlers.current.pressItem(event, ref);
  }, []);
  const focusPin = useCallback(
    (key: string) => {
      if (!pressed.current) active.set({ focused: key });
    },
    [active],
  );
  const blurPin = useCallback(() => active.set({ focused: null }), [active]);
  // Enter or Space opens the place, as a click does.
  const openPin = useCallback((pin: GeoPin) => {
    handlers.current.clickItem({ kind: 'pin', id: pin.id }, { x: pin.x, y: pin.y });
  }, []);
  const pressLabel = useCallback((event: React.PointerEvent, label: PlacedLabel) => {
    // A link's label is clicked, never dragged; a place's or an area's name stands for its item.
    if (label.kind === 'link') event.stopPropagation();
    else handlers.current.pressItem(event, { kind: label.kind, id: label.itemId });
  }, []);
  const openLinkLabel = useCallback((linkId: string) => {
    handlers.current.openLink(linkId);
  }, []);

  // --- The places list (ticket #544) ----------------------------------------

  // Only what `board` holds, the map as the server filtered it for this viewer (VR-07).
  const allPlaces = useMemo(
    () => geoPlaces(board),
    // The order follows the language's.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [board, i18n.language],
  );
  // The Tag filter leaves the list what it leaves lit on the map.
  const places = useMemo(
    () => (tagId ? geoPlaces(board, tagId) : allPlaces),
    [board, tagId, allPlaces],
  );
  const selectedPlace = selected && selected.kind !== 'link' ? placeOfRef(places, selected) : undefined;

  /** The part of the canvas nothing covers, in its own pixels: all of it, or what is above the page's sheet. */
  const freeRect = (): Rect => {
    const top = sheetHeight ? canvas.current!.getBoundingClientRect().top : 0;
    const height = sheetHeight ? Math.min(box.height, window.innerHeight - sheetHeight - top) : box.height;
    return { x: 0, y: 0, width: box.width, height };
  };
  const atWhole = moved === null && fitMode === 'whole';
  // The zoom that shows the whole plane: no place is shown from farther than this.
  const wholeZoom = fitView(planeWidth, planeHeight, box.width, box.height).k;
  // The zoom the reader had when a place was last brought into view, and the
  // one it was shown at. Under a tall sheet an area is shown from farther
  // out; the next place, or the same one once the sheet is shorter, goes back
  // to the reader's zoom instead of starting from that one (QA M1 of #544:
  // each choice made the map smaller, down to less than the whole plane).
  const placeZoom = useRef<{ wanted: number; shown: number } | null>(null);
  /**
   * Moves the map so a place is in the middle of `free`; `closer` from the
   * whole plane on a phone. `ref` is the one of its areas that was asked for:
   * the one in the middle when they do not all fit `free` (QA N1 of #544).
   */
  const showPlace = (bounds: Rect, ref: GeoItemRef, free: Rect, closer: boolean) => {
    const kept = placeZoom.current;
    const wanted = closer ? view.k * PLACE_ZOOM : moved && kept?.shown === moved.k ? kept.wanted : view.k;
    const next = viewOnPlace(wanted, bounds, free, wholeZoom, placeBounds(board, [ref])!);
    placeZoom.current = { wanted, shown: next.k };
    setMoved(next);
  };

  const placesButton = useRef<HTMLButtonElement>(null);

  const choosePlace = (place: GeoPlace) => {
    setListDismissed(true);
    if (tool !== 'select') chooseTool('select');
    // On a phone a place opened from the whole plane is also brought closer.
    showPlace(placeBounds(board, place.refs)!, place.ref, freeRect(), phone && atWhole);
    // Then as a click on it would.
    setSelected(place.ref);
    const documentId = findItem(board, place.ref)!.documentId;
    if (documentId) onSelectDocument?.(documentId);
    else if (!canEdit) onSelectPlace?.(place.ref);
    // The focus goes with the choice, before the list that held it steps
    // aside or closes: to the place's marker, which the keyboard's ring then
    // shows on the map, or to the map itself for an area, which has none.
    const marker = place.ref.kind === 'pin' ? svg.current!.querySelector<SVGElement>(`[data-pin="${CSS.escape(place.ref.id)}"]`) : null;
    (marker ?? svg.current!).focus({ preventScroll: true });
  };

  const toggleList = () => {
    setListOpen(!listShown);
    setListDismissed(false);
  };
  /** The list's own close button: the focus back on "Luoghi", which opens it again. */
  const closeList = () => {
    setListOpen(false);
    placesButton.current!.focus();
  };
  /** Escape: the docked panel gives the focus to the map; the popover and the sheet close, the focus back on "Luoghi". */
  const escapeList = () => {
    if (listForm === 'docked') {
      svg.current!.focus();
      return;
    }
    closeList();
  };
  // The popover and the sheet close on Escape wherever the focus is (on a
  // phone it is not in the search field), unless something else is open over
  // them. Heard before the page's own handlers, as full screen's is: this
  // dialog is what holds full screen until it has closed.
  const listLayer = listShown && listForm !== 'docked';
  useEffect(() => {
    if (!listLayer) return;
    const onEscape = (event: KeyboardEvent) => {
      // Inside the list, the list hears it itself.
      if (event.key !== 'Escape' || (event.target as Element).closest('[data-geo-places]')) return;
      const others = [...document.querySelectorAll(OPEN_LAYER)].some((layer) => !layer.querySelector('[data-geo-places]'));
      if (!others) escapeList();
    };
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [listLayer, listForm]);

  // A sheet over the board's bottom (the open place, on a phone): the map
  // moves so the place sits in the middle of what is left above it, closer
  // when it was showing the whole plane. Again when the sheet or the canvas
  // changes size (the sheet dragged taller, the map going full screen).
  const latest = useRef({ board, atWhole, selected, allPlaces, freeRect, showPlace });
  useEffect(() => {
    latest.current = { board, atWhole, selected, allPlaces, freeRect, showPlace };
  });
  useEffect(() => {
    if (!sheetHeight || !paneKey) return;
    const now = latest.current;
    // The place tapped, where the pane's Document has several; else the pane's own.
    const ref = now.selected && now.selected.kind !== 'link' ? now.selected : paneItem!;
    const bounds = placeBounds(now.board, placeOfRef(now.allPlaces, ref)?.refs ?? [ref]);
    const free = now.freeRect();
    if (!bounds || free.height < MIN_FREE_HEIGHT) return;
    now.showPlace(bounds, ref, free, now.atWhole);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [paneKey, sheetHeight, box.width, box.height]);

  const zoomBy = (factor: number) => setMoved(zoomAt(view, factor, { x: box.width / 2, y: box.height / 2 }));

  // The strip, the places list and the legend are kept from one redraw of the board to the next while nothing they
  // show changes (ticket #569): every pointer move of a drag draws the board again to shift the view, and they
  // were all drawn again with it. What they ask of the board reads its latest state here.
  const asked = { toggleList, stopEditing, chooseTool, zoomBy, choosePlace, closeList, escapeList, onLabelSizeForAll, toggleFullScreen: fullScreen?.onToggle };
  const chrome = useRef(asked);
  useEffect(() => {
    chrome.current = asked;
  });

  const selectedPlaceKey = selectedPlace?.key ?? null;
  const list = useMemo(
    () =>
      listShown && (
        <GeoPlacesList
          places={places}
          total={allPlaces.length}
          selectedKey={selectedPlaceKey}
          phone={phone}
          onChoose={(place) => chrome.current.choosePlace(place)}
          onClose={() => chrome.current.closeList()}
          onEscape={() => chrome.current.escapeList()}
        />
      ),
    [listShown, places, allPlaces, selectedPlaceKey, phone],
  );

  const docked = list && listForm === 'docked';

  const [fullScreenOffered, fullScreenOn, fullScreenName] = [fullScreen !== undefined, full, fullScreen?.name ?? ''];
  const forAllOffered = onLabelSizeForAll !== undefined;
  const toolbar = useMemo(
    () => (
      <GeoToolbar
        narrow={narrow}
        phone={phone}
        places={narrowToolbar ? undefined : { open: listShown, onToggle: () => chrome.current.toggleList(), button: placesButton }}
        editable={editable}
        editing={editMode}
        onEdit={() => {
          setEditMode(true);
          setSelected(null);
        }}
        onDone={() => chrome.current.stopEditing()}
        tool={tool}
        onTool={(next) => chrome.current.chooseTool(next)}
        tags={tags}
        tagId={tagId}
        onTag={setTagId}
        zoom={view.k}
        onZoomIn={() => chrome.current.zoomBy(ZOOM_STEP)}
        onZoomOut={() => chrome.current.zoomBy(1 / ZOOM_STEP)}
        fit={fitShown}
        onFit={(fit) => {
          setFitMode(fit);
          setMoved(null);
        }}
        fullScreen={
          fullScreenOffered ? { on: fullScreenOn, onToggle: () => chrome.current.toggleFullScreen!(), name: fullScreenName } : undefined
        }
        names={{
          mapSize: labelSize,
          own: ownSize,
          onOwn: (size) => setOwnLabelSize(mapId, size),
          onForAll: forAllOffered ? (size) => chrome.current.onLabelSizeForAll!(size) : undefined,
          saving: labelSizeSaving,
        }}
      />
    ),
    [
      narrow,
      phone,
      narrowToolbar,
      listShown,
      editable,
      editMode,
      tool,
      tags,
      tagId,
      view.k,
      fitShown,
      fullScreenOffered,
      fullScreenOn,
      fullScreenName,
      labelSize,
      ownSize,
      mapId,
      forAllOffered,
      labelSizeSaving,
    ],
  );
  const areaColors = board.areas;
  const legendShown = useMemo(
    () =>
      legend && <MapLegend {...legend} kind="areas" colored={areaColors} highlight={shownHighlight} onHighlight={setHighlight} narrow={narrow} />,
    [legend, areaColors, shownHighlight, narrow],
  );
  const hinting = tool === 'area' || tool === 'pin' || tool === 'link';

  return (
    <Box
      ref={wrapper}
      h={height}
      mih={300}
      style={{
        // The strip across the top; under it the canvas, with the docked places list on its left.
        display: 'grid',
        gridTemplateRows: 'auto minmax(0, 1fr)',
        gridTemplateColumns: docked ? `${LIST_WIDTH}px minmax(0, 1fr)` : 'minmax(0, 1fr)',
        // Over the whole window the board has no frame (ticket #542).
        border: full ? undefined : '1px solid var(--border-default)',
        borderRadius: full ? undefined : 'var(--mantine-radius-lg)',
        overflow: 'hidden',
        background: 'var(--bg-base)',
      }}
    >
      {toolbar}
      {docked && (
        // Beside the canvas, not over it: both fits use the width that is left, and the legend stays clear.
        <Box
          component="section"
          aria-label={t('maps.geo.places.title')}
          style={{
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--bg-surface)',
            borderRight: '1px solid var(--border-default)',
          }}
        >
          {list}
        </Box>
      )}
      <Box ref={canvas} pos="relative" style={{ minWidth: 0, minHeight: 0, overflow: 'hidden' }}>
        <svg
          ref={svg}
          role="application"
          aria-label={t('maps.geo.board')}
          tabIndex={0}
          width="100%"
          height="100%"
          style={{ display: 'block', touchAction: 'none', cursor: tool === 'select' ? 'grab' : 'crosshair', outline: 'none' }}
          onPointerDown={pressPlane}
          onPointerMove={move}
          onPointerUp={release}
          onPointerCancel={cancel}
          onPointerOver={hoverOver}
          onPointerOut={hoverOut}
          onKeyDown={handleKey}
        >
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            <rect
              x={0}
              y={0}
              width={planeWidth}
              height={planeHeight}
              fill="var(--bg-surface)"
              stroke="var(--border-default)"
              strokeWidth={s}
            />
            {backgroundUrl && (
              <image
                href={backgroundUrl}
                x={0}
                y={0}
                width={planeWidth}
                height={planeHeight}
                preserveAspectRatio="none"
                style={{ pointerEvents: 'none' }}
              />
            )}
            {shown.areas.filter(outlined).map((area) => (
              // A halo in the text color behind each of the selected Document's
              // areas: not told apart by hue alone (spec 77, ticket 78).
              <polygon
                key={`halo-${area.id}`}
                data-testid="area-halo"
                points={area.points.map(([x, y]) => `${x},${y}`).join(' ')}
                fill="none"
                stroke="var(--text-primary)"
                strokeOpacity={0.45}
                strokeWidth={(selectedKey === `area:${area.id}` || linkStartKey === `area:${area.id}` ? 9 : 7) * s}
                strokeLinejoin="round"
                style={{ pointerEvents: 'none' }}
              />
            ))}
            {measured && (
              <GeoAreaShapes
                areas={shown.areas}
                s={drawnS}
                selected={selectedKey}
                linkStart={linkStartKey}
                outlinedDocumentId={selectedDocumentId}
                tagId={tagId}
                highlight={shownHighlight}
                named={named}
                active={active}
                isNameless={isNameless}
                shaping={shaping}
                onPress={pressShape}
              />
            )}
            {measured && (
              <GeoLinkShapes
                shapes={linkShapes}
                board={board}
                s={drawnS}
                selectedId={selected?.kind === 'link' ? selected.id : null}
                opens={canEdit}
                onOpen={openLinkLabel}
              />
            )}
            <GeoActiveLabelLayer
              labels={labels}
              s={drawnS}
              style={labelStyle}
              measure={measureText}
              planeWidth={planeWidth}
              planeHeight={planeHeight}
              markers={markers}
              active={active}
              selected={selectedKey}
              faded={faded}
              shifts={shifts}
              linksOpen={canEdit}
              shaping={shaping}
              onPress={pressLabel}
              onOpenLink={openLinkLabel}
            />
            {/* The markers are drawn after the names (ticket #549): whatever a name does, a place's marker stays in sight and takes its own pointer. */}
            {measured && (
              <GeoPinShapes
                pins={shown.pins}
                s={drawnS}
                active={active}
                selected={selectedKey}
                linkStart={linkStartKey}
                tagId={tagId}
                isNameless={isNameless}
                shaping={shaping}
                onPress={pressPin}
                onFocus={focusPin}
                onBlur={blurPin}
                onOpen={openPin}
              />
            )}
            {selectedArea &&
              selectedArea.points.map(([x, y], index) => {
                const [nx, ny] = selectedArea.points[(index + 1) % selectedArea.points.length];
                return (
                  <g key={index}>
                    <circle
                      role="button"
                      aria-label={t('maps.geo.addCorner')}
                      cx={(x + nx) / 2}
                      cy={(y + ny) / 2}
                      r={(HANDLE_SIZE / 2) * s}
                      fill="var(--bg-base)"
                      stroke="var(--text-muted)"
                      strokeWidth={1.5 * s}
                      style={{ cursor: 'copy' }}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        onChange(putArea(board, { ...selectedArea, points: insertCorner(selectedArea.points, index) }));
                      }}
                    />
                    <rect
                      role="button"
                      aria-label={t('maps.geo.corner', { number: index + 1 })}
                      x={x - (HANDLE_SIZE / 2) * s}
                      y={y - (HANDLE_SIZE / 2) * s}
                      width={HANDLE_SIZE * s}
                      height={HANDLE_SIZE * s}
                      fill="var(--text-primary)"
                      stroke="var(--bg-base)"
                      strokeWidth={1.5 * s}
                      style={{ cursor: 'grab' }}
                      onPointerDown={(event) =>
                        press(event, { kind: 'corner', areaId: selectedArea.id, index, start: local(event), moved: false })
                      }
                      onDoubleClick={() =>
                        onChange(putArea(board, { ...selectedArea, points: removeCorner(selectedArea.points, index) }))
                      }
                    />
                  </g>
                );
              })}
            {selectedLink && (
              <circle
                role="button"
                aria-label={t('maps.geo.bend')}
                cx={pointOnCurve(selectedLink.curve, 0.5).x}
                cy={pointOnCurve(selectedLink.curve, 0.5).y}
                r={(HANDLE_SIZE / 2 + 1) * s}
                fill={colorValue(selectedLink.link.color)}
                stroke="var(--bg-base)"
                strokeWidth={1.5 * s}
                style={{ cursor: 'grab' }}
                onPointerDown={(event) => press(event, { kind: 'bend', linkId: selectedLink.link.id, start: local(event), moved: false })}
                onDoubleClick={() => onChange(updateLink(board, selectedLink.link.id, { bend: null }))}
              />
            )}
            {draft && draft.corners.length > 0 && (
              <g style={{ pointerEvents: 'none' }}>
                <polyline
                  points={draft.corners.map(([x, y]) => `${x},${y}`).join(' ')}
                  fill="none"
                  stroke="var(--accent-strong)"
                  strokeWidth={2 * s}
                  strokeDasharray={`${6 * s} ${4 * s}`}
                />
                {draft.corners.map(([x, y], index) => (
                  <circle
                    key={index}
                    cx={x}
                    cy={y}
                    r={(index === 0 ? HANDLE_SIZE : HANDLE_SIZE / 2) * s}
                    fill={index === 0 ? 'var(--accent-strong)' : 'var(--text-primary)'}
                  />
                ))}
              </g>
            )}
          </g>
        </svg>

        {list && listForm === 'popover' && (
          <Paper
            role="dialog"
            aria-label={t('maps.geo.places.title')}
            withBorder
            radius="sm"
            shadow="md"
            pos="absolute"
            top={POPOVER_INSET}
            left={POPOVER_INSET}
            w={LIST_WIDTH}
            maw={`calc(100% - ${2 * POPOVER_INSET}px)`}
            mah={`min(${POPOVER_MAX_HEIGHT}px, calc(100% - ${2 * POPOVER_INSET}px))`}
            style={{ zIndex: 4, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--bg-raised)' }}
          >
            {list}
          </Paper>
        )}

        {notice && (
          <Box pos="absolute" top={INSET} left={INSET} maw={`calc(100% - ${2 * INSET}px)`} style={{ zIndex: 2 }}>
            {notice}
          </Box>
        )}

        {showCard && selectedItem && (
          <Paper
            withBorder
            radius="md"
            p="sm"
            w={260}
            maw={`calc(100% - ${2 * INSET}px)`}
            shadow="md"
            pos="absolute"
            top={INSET}
            right={INSET}
          >
            <Stack gap={4}>
              <Group justify="space-between" wrap="nowrap" align="flex-start">
                <Text fw={700} style={{ fontFamily: 'var(--font-display)' }}>
                  {placeName(selectedItem)}
                </Text>
                <CloseButton size="sm" aria-label={t('common.close')} onClick={() => setSelected(null)} />
              </Group>
              {'points' in selectedItem && placeSubtitle(selectedItem) && (
                <Text size="sm" c="dimmed">
                  {placeSubtitle(selectedItem)}
                </Text>
              )}
              {selectedItem.note && (
                <Text size="sm" style={{ whiteSpace: 'pre-line' }}>
                  {selectedItem.note}
                </Text>
              )}
              {selected!.kind === 'area' && documentAreas.length > 1 && (
                <Text size="xs" c="dimmed">
                  {t('maps.geo.areaOf', {
                    index: documentAreas.findIndex((area) => area.id === selectedItem.id) + 1,
                    total: documentAreas.length,
                  })}
                </Text>
              )}
              <Group gap="xs" mt={4}>
                {selectedItem.documentId && !onSelectDocument && (
                  <Button
                    size="xs"
                    variant="light"
                    component={Link}
                    to={`/rooms/${roomId}/documents/${selectedItem.documentId}`}
                    state={backState}
                  >
                    {t('maps.geo.openDocument')}
                  </Button>
                )}
                {canEdit && (
                  <Button
                    size="xs"
                    variant="default"
                    onClick={() =>
                      setEditing(
                        selected!.kind === 'area'
                          ? { kind: 'area', area: selectedItem as GeoArea, isNew: false }
                          : { kind: 'pin', pin: selectedItem as GeoPin, isNew: false },
                      )
                    }
                  >
                    {t('common.edit')}
                  </Button>
                )}
                {canEdit && selected!.kind === 'area' && selectedItem.documentId && (
                  <Button
                    size="xs"
                    variant="default"
                    leftSection={<PlusIcon size={14} />}
                    onClick={() => {
                      chooseTool('area');
                      setAreaLike(selectedItem as GeoArea);
                    }}
                  >
                    {t('maps.geo.addArea')}
                  </Button>
                )}
              </Group>
            </Stack>
          </Paper>
        )}

        {/* The bottom of the canvas: the legend on the left, the drawing hint
            in the middle when there is room and beside the legend when there
            is not, never over it; the right corner stays empty. */}
        <Box
          pos="absolute"
          left={INSET}
          right={INSET}
          bottom={INSET}
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr auto 1fr',
            alignItems: 'end',
            columnGap: INSET,
            pointerEvents: 'none',
            zIndex: 2,
          }}
        >
          <Box
            style={{
              justifySelf: 'start',
              // Its own width, never squeezed by the hint; the whole row when there is none.
              width: 'max-content',
              maxWidth: '100%',
              gridColumn: hinting ? undefined : '1 / -1',
              pointerEvents: 'auto',
            }}
          >
            {legendShown}
          </Box>
          {hinting && (
            <Paper withBorder radius="md" px="sm" py={6} style={{ pointerEvents: 'auto' }}>
              <Group gap="xs" wrap="nowrap">
                <Text size="xs" c="dimmed" role="status">
                  {tool === 'area'
                    ? t('maps.geo.areaHint')
                    : tool === 'pin'
                      ? t('maps.geo.pinHint')
                      : linkStart
                        ? t('maps.geo.linkHintSecond', { name: placeName(findItem(board, linkStart)!) })
                        : t('maps.geo.linkHintFirst')}
                </Text>
                {tool === 'area' && draft && (
                  <>
                    <Button size="compact-xs" variant="default" style={KEEP_WIDTH} onClick={() => setDraft(undoCorner(draft))}>
                      {t('maps.geo.undoCorner')}
                    </Button>
                    <Button
                      size="compact-xs"
                      style={KEEP_WIDTH}
                      disabled={!canClose(draft)}
                      onClick={() => {
                        setDraft(null);
                        setTool('select');
                        setEditing({ kind: 'area', area: newArea(draft.corners), isNew: true });
                      }}
                    >
                      {t('maps.geo.finishArea')}
                    </Button>
                  </>
                )}
                <Button size="compact-xs" variant="subtle" color="gray" style={KEEP_WIDTH} onClick={() => chooseTool('select')}>
                  {t('common.cancel')}
                </Button>
              </Group>
            </Paper>
          )}
        </Box>
      </Box>

      {list && listForm === 'sheet' && (
        // Over the open place's sheet, if there is one.
        <BottomSheet size="tall" dialogLabel={t('maps.geo.places.title')} zIndex={SHEET_Z_INDEX + 10} flush>
          {list}
        </BottomSheet>
      )}

      {editing?.kind === 'area' && (
        <AreaDialog
          key={editing.area.id}
          area={editing.area}
          isNew={editing.isNew}
          documents={documents}
          takenDocumentIds={pinnedDocumentIds(board)}
          onMapDocumentIds={areaDocumentIds(board)}
          siblingsOf={(documentId) => ({
            count: areasOfDocument(board, documentId).filter((area) => area.id !== editing.area.id).length,
            color: documentAreaColor(board, documentId, editing.area.id),
          })}
          isMaster={isMaster}
          meanings={legend?.meanings}
          onClose={close}
          onSave={(area) => {
            onChange(saveArea(board, area));
            setSelected({ kind: 'area', id: area.id });
            close();
          }}
          onDelete={() => {
            onChange(removeItem(board, { kind: 'area', id: editing.area.id }));
            setSelected(null);
            close();
          }}
        />
      )}
      {editing?.kind === 'pin' && (
        <PinDialog
          key={editing.pin.id}
          pin={editing.pin}
          isNew={editing.isNew}
          documents={documents}
          takenDocumentIds={placedDocumentIds(board)}
          isMaster={isMaster}
          onClose={close}
          onSave={(pin) => {
            onChange(putPin(board, pin));
            close();
          }}
          onDelete={() => {
            onChange(removeItem(board, { kind: 'pin', id: editing.pin.id }));
            setSelected(null);
            close();
          }}
        />
      )}
      {editedLink && (
        <ArrowDialog
          key={editedLink.id}
          arrow={editedLink}
          fromName={nameOfEnd(editedLink.from)}
          toName={nameOfEnd(editedLink.to)}
          isMaster={isMaster}
          onClose={close}
          onSave={(patch) => {
            onChange(updateLink(board, editedLink.id, patch));
            close();
          }}
          onDelete={() => {
            onChange(removeLink(board, editedLink.id));
            setSelected(null);
            close();
          }}
        />
      )}
    </Box>
  );
}

function roundPoint(point: Point): Point {
  return { x: Math.round(point.x), y: Math.round(point.y) };
}
