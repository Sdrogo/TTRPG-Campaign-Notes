import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Box, Button, CloseButton, Group, Paper, Stack, Text } from '@mantine/core';
import { PlusIcon } from '@phosphor-icons/react';
import { useFillHeight } from '../../hooks/useFillHeight';
import { useTranslation } from 'react-i18next';
import { useBackState } from '../../lib/backNav';
import { canClose, clickDraft, startDraft, undoCorner, type AreaDraft } from '../../lib/areaDraw';
import {
  addLink,
  areaCenter,
  arrowHead,
  bendThrough,
  clampToPlane,
  curvePath,
  endPoint,
  endRef,
  fillView,
  findItem,
  fitView,
  keepMiddle,
  insertCorner,
  isDimmed,
  linkGeometry,
  moveCorner,
  moveCorners,
  newArea,
  newPin,
  placeAreaLabels,
  placeName,
  placeSubtitle,
  placedDocumentIds,
  pinnedDocumentIds,
  areaDocumentIds,
  areasOfDocument,
  documentAreaColor,
  namedAreaIds,
  saveArea,
  labelOnCurve,
  pointOnCurve,
  putArea,
  putPin,
  removeCorner,
  removeItem,
  removeLink,
  textWidth,
  toPlane,
  updateLink,
  zoomAt,
  type LabelBox,
  type Curve,
  type GeoItemRef,
  type View,
} from '../../lib/geoMaps';
import { colorValue, type Point } from '../../lib/maps';
import type { Document } from '../../types/document';
import type { AreaLabels, GeoArea, GeoBoard, GeoLink, GeoPin, LabelSide } from '../../types/geoMap';
import type { MapColor } from '../../types/map';
import type { Tag } from '../../types/tag';
import { ArrowDialog } from './ArrowDialog';
import { AreaDialog } from './AreaDialog';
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
const PIN_RADIUS = 7;
const HANDLE_SIZE = 9;
const AREA_FONT = 14;
const LABEL_FONT = 12;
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
   * Shape the board like the plane instead (on a phone): no taller than the
   * full page's height and never under the board's minimum, so the map
   * opens filling it with no empty bands.
   */
  fitToPlane?: boolean;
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
  /** Always the strip's narrow form, whatever the width: the small board on a Document's page. */
  narrowToolbar?: boolean;
  /** Something the page must say over the map, top left: a failed save while full screen hides the heading. */
  notice?: ReactNode;
}

/** The point halfway between two others. */
function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Where a pin's name sits, from its point, in screen pixels, and how it is anchored. */
function labelPlacement(side: LabelSide): {
  dx: number;
  dy: number;
  anchor: 'start' | 'middle' | 'end';
  baseline: 'central' | 'auto' | 'hanging';
} {
  const gap = PIN_RADIUS + 5;
  switch (side) {
    case 'left':
      return { dx: -gap, dy: 0, anchor: 'end', baseline: 'central' };
    case 'above':
      return { dx: 0, dy: -gap, anchor: 'middle', baseline: 'auto' };
    case 'below':
      return { dx: 0, dy: gap, anchor: 'middle', baseline: 'hanging' };
    default:
      return { dx: gap, dy: 0, anchor: 'start', baseline: 'central' };
  }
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
 * other its card; the Tag filter dims what lacks the Tag. Area names move off pins and labels.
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
  fitToPlane = false,
  areaLabels = null,
  legend,
  fullScreen,
  narrowToolbar = false,
  notice,
}: GeographicBoardProps) {
  const { t } = useTranslation();
  const backState = useBackState();
  const wrapper = useRef<HTMLDivElement>(null);
  // Down to the bottom of the screen, unless the page gives a height.
  const fill = useFillHeight(wrapper, heightProp === undefined);
  const height = heightProp ?? fill;
  const svg = useRef<SVGSVGElement>(null);
  // The canvas under the strip: its size on screen, followed as it changes.
  const canvas = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState(FALLBACK_SIZE);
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
  const shaped = fitToPlane && !full;
  const narrow = narrowToolbar || box.width < GEO_NARROW_WIDTH;
  // The map opens for reading; editing is asked for (spec 38b).
  const [editMode, setEditMode] = useState(false);
  const canEdit = editable && editMode;
  const [tool, setTool] = useState<Tool>('select');
  const [draft, setDraft] = useState<AreaDraft | null>(null);
  // "Add an area" (spec 77 Decision 4): the area the new one copies its Document and look from.
  const [areaLike, setAreaLike] = useState<GeoArea | null>(null);
  const [linkStart, setLinkStart] = useState<GeoItemRef | null>(null);
  const [selected, setSelected] = useState<GeoItemRef | { kind: 'link'; id: string } | null>(paneItem ?? null);
  // A new place in the pane selects it, and closing the pane clears it, while reading.
  const paneKey = paneItem ? `${paneItem.kind}:${paneItem.id}` : null;
  const [followed, setFollowed] = useState(paneKey);
  if (paneItem !== undefined && followed !== paneKey) {
    setFollowed(paneKey);
    if (!canEdit) setSelected(paneItem);
  }
  const [editing, setEditing] = useState<Editing>(null);
  const [tagId, setTagId] = useState<string | null>(null);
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
  const taken = placedDocumentIds(board);
  const pinned = pinnedDocumentIds(board);
  const withAreas = areaDocumentIds(board);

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

  // An area is faded by the Tag filter or, while a legend row is on, for another color (spec 77b Decision 7).
  const itemOpacity = (item: GeoArea | GeoPin) =>
    isDimmed(item, tagId) || (shownHighlight && 'points' in item && item.color !== shownHighlight)
      ? 0.2
      : item.masterOnly
        ? 0.65
        : 1;
  const isSelected = (kind: string, id: string) =>
    (selected?.kind === kind && selected.id === id) || (linkStart?.kind === kind && linkStart.id === id);
  const halo = { stroke: 'var(--bg-base)', strokeWidth: 3 * s, paintOrder: 'stroke' as const };
  const named = useMemo(() => namedAreaIds(board, areaLabels), [board, areaLabels]);

  const linkShapes = shown.links.flatMap((link) => {
    const geometry = linkGeometry(shown, link, (PIN_RADIUS + 3) * s);
    return geometry ? [{ link, ...geometry }] : [];
  });

  const openLink = (link: GeoLink) => {
    if (!canEdit) return;
    setSelected({ kind: 'link', id: link.id });
    setEditing({ kind: 'link', id: link.id });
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

  // Area names are placed on the saved map, at this zoom (spec 38b): while
  // a drag shows a change, an area's name moves with it and the others stay.
  // The zoom is deferred, so a full map's placement never holds up a wheel step.
  const labelZoom = useDeferredValue(s);
  const placedLabels = useMemo(() => areaLabelPoints(board, labelZoom, named), [board, labelZoom, named]);
  const labelPoint = (area: GeoArea) => {
    const placed = placedLabels.get(area.id)!;
    const saved = board.areas.find((candidate) => candidate.id === area.id)!;
    if (saved === area) return placed;
    const [now, before] = [areaCenter(area.points), areaCenter(saved.points)];
    return { x: placed.x + now.x - before.x, y: placed.y + now.y - before.y };
  };

  const zoomBy = (factor: number) => setMoved(zoomAt(view, factor, { x: box.width / 2, y: box.height / 2 }));
  const hinting = tool === 'area' || tool === 'pin' || tool === 'link';

  return (
    <Box
      ref={wrapper}
      h={shaped ? undefined : height}
      mih={300}
      style={{
        display: 'flex',
        flexDirection: 'column',
        // On a phone no taller than the screen under it: the canvas gives way, the strip does not.
        ...(shaped && { maxHeight: fill }),
        // Over the whole window the board has no frame (ticket #542).
        border: full ? undefined : '1px solid var(--border-default)',
        borderRadius: full ? undefined : 'var(--mantine-radius-lg)',
        overflow: 'hidden',
        background: 'var(--bg-base)',
      }}
    >
      <GeoToolbar
        narrow={narrow}
        editable={editable}
        editing={editMode}
        onEdit={() => {
          setEditMode(true);
          setSelected(null);
        }}
        onDone={stopEditing}
        tool={tool}
        onTool={chooseTool}
        tags={tags}
        tagId={tagId}
        onTag={setTagId}
        zoom={view.k}
        onZoomIn={() => zoomBy(ZOOM_STEP)}
        onZoomOut={() => zoomBy(1 / ZOOM_STEP)}
        fit={fitShown}
        onFit={(fit) => {
          setFitMode(fit);
          setMoved(null);
        }}
        fullScreen={fullScreen}
      />
      <Box
        ref={canvas}
        pos="relative"
        style={{
          flex: shaped ? '1 1 auto' : 1,
          minHeight: 0,
          overflow: 'hidden',
          // On a phone the canvas takes the plane's shape, under the strip.
          ...(shaped && { aspectRatio: `${planeWidth} / ${planeHeight}` }),
        }}
      >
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
                strokeWidth={(isSelected('area', area.id) ? 9 : 7) * s}
                strokeLinejoin="round"
                style={{ pointerEvents: 'none' }}
              />
            ))}
            {shown.areas.map((area) => {
              const color = colorValue(area.color);
              return (
                <polygon
                  key={area.id}
                  role="button"
                  aria-label={placeName(area)}
                  aria-pressed={isSelected('area', area.id)}
                  points={area.points.map(([x, y]) => `${x},${y}`).join(' ')}
                  fill={color}
                  fillOpacity={area.filled ? 0.22 : 0}
                  stroke={color}
                  strokeWidth={(isSelected('area', area.id) ? 4 : outlined(area) ? 3 : 2) * s}
                  strokeDasharray={area.dashed ? `${10 * s} ${7 * s}` : undefined}
                  strokeLinejoin="round"
                  opacity={itemOpacity(area)}
                  style={{ cursor: shaping ? 'move' : 'pointer' }}
                  onPointerDown={(event) => pressItem(event, { kind: 'area', id: area.id })}
                >
                  {!named.has(area.id) && <title>{placeName(area)}</title>}
                </polygon>
              );
            })}
            {linkShapes.map(({ link, curve, from, to }) => {
              const color = colorValue(link.color);
              const path = curvePath(curve);
              return (
                <g key={link.id} opacity={link.masterOnly ? 0.65 : 1}>
                  <path
                    d={path}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14 * s}
                    role="button"
                    aria-label={t('maps.geo.linkBetween', { from: nameOfEnd(link.from), to: nameOfEnd(link.to) })}
                    style={{ cursor: canEdit ? 'pointer' : 'default' }}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => openLink(link)}
                  />
                  <path
                    d={path}
                    fill="none"
                    stroke={color}
                    strokeWidth={(isSelected('link', link.id) ? 3.5 : 2) * s}
                    strokeDasharray={`${7 * s} ${5 * s}`}
                    style={{ pointerEvents: 'none' }}
                  />
                  {link.direction !== 'none' && (
                    <polygon points={arrowHead(curve.control, curve.to, 12 * s)} fill={color} style={{ pointerEvents: 'none' }} />
                  )}
                  {link.direction === 'both' && (
                    <polygon points={arrowHead(curve.control, curve.from, 12 * s)} fill={color} style={{ pointerEvents: 'none' }} />
                  )}
                  {linkLabels(link, from, to, curve).map((label) => (
                    <text
                      key={label.key}
                      x={label.at.x}
                      y={label.at.y}
                      fontSize={LABEL_FONT * s}
                      fontStyle="italic"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={color}
                      {...halo}
                      style={{ cursor: canEdit ? 'pointer' : 'default', userSelect: 'none' }}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={() => openLink(link)}
                    >
                      {label.text}
                    </text>
                  ))}
                </g>
              );
            })}
            {shown.areas.filter((area) => named.has(area.id)).map((area) => {
              const center = labelPoint(area);
              const subtitle = placeSubtitle(area);
              return (
                <g key={area.id} opacity={itemOpacity(area)} style={{ pointerEvents: 'none', userSelect: 'none' }}>
                  <text
                    x={center.x}
                    y={center.y}
                    fontSize={AREA_FONT * s}
                    fontWeight={700}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="var(--text-primary)"
                    {...halo}
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {placeName(area)}
                  </text>
                  {subtitle && (
                    <text
                      x={center.x}
                      y={center.y + AREA_FONT * 1.2 * s}
                      fontSize={LABEL_FONT * s}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="var(--text-muted)"
                      {...halo}
                    >
                      {subtitle}
                    </text>
                  )}
                </g>
              );
            })}
            {shown.pins.map((pin) => {
              const color = colorValue(pin.color);
              const r = (isSelected('pin', pin.id) ? PIN_RADIUS + 3 : PIN_RADIUS) * s;
              const label = labelPlacement(pin.labelSide);
              return (
                <g
                  key={pin.id}
                  role="button"
                  aria-label={placeName(pin)}
                  aria-pressed={isSelected('pin', pin.id)}
                  opacity={itemOpacity(pin)}
                  style={{ cursor: shaping ? 'move' : 'pointer' }}
                  onPointerDown={(event) => pressItem(event, { kind: 'pin', id: pin.id })}
                >
                  {pin.documentId ? (
                    <polygon
                      points={`${pin.x},${pin.y - r} ${pin.x + r},${pin.y} ${pin.x},${pin.y + r} ${pin.x - r},${pin.y}`}
                      fill={color}
                      stroke="var(--bg-base)"
                      strokeWidth={2 * s}
                    />
                  ) : (
                    <circle cx={pin.x} cy={pin.y} r={r * 0.85} fill={color} stroke="var(--bg-base)" strokeWidth={2 * s} />
                  )}
                  <text
                    x={pin.x + label.dx * s}
                    y={pin.y + label.dy * s}
                    fontSize={LABEL_FONT * s}
                    fontWeight={600}
                    textAnchor={label.anchor}
                    dominantBaseline={label.baseline}
                    fill="var(--text-primary)"
                    {...halo}
                    style={{ userSelect: 'none' }}
                  >
                    {placeName(pin)}
                  </text>
                </g>
              );
            })}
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
            {legend && (
              <MapLegend
                {...legend}
                kind="areas"
                colored={board.areas}
                highlight={shownHighlight}
                onHighlight={setHighlight}
                narrow={narrow}
              />
            )}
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

      {editing?.kind === 'area' && (
        <AreaDialog
          key={editing.area.id}
          area={editing.area}
          isNew={editing.isNew}
          documents={documents}
          takenDocumentIds={pinned}
          onMapDocumentIds={withAreas}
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
          takenDocumentIds={taken}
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

/** A link's labels and where they are written. */
function linkLabels(link: GeoLink, from: Point, to: Point, curve: Curve) {
  const labels: { key: string; text: string; at: Point }[] = [];
  if (link.direction === 'both') {
    if (link.label) labels.push({ key: 'label', text: link.label, at: labelOnCurve(from, to, curve, link.labelPosition ?? 0.75, link.labelOffset) });
    if (link.reverseLabel) {
      labels.push({
        key: 'reverse',
        text: link.reverseLabel,
        at: labelOnCurve(from, to, curve, link.reverseLabelPosition ?? 0.25, link.reverseLabelOffset),
      });
    }
  } else if (link.label) {
    labels.push({ key: 'label', text: link.label, at: labelOnCurve(from, to, curve, link.labelPosition ?? 0.5, link.labelOffset) });
  }
  return labels;
}

/**
 * Where each area's name goes on `board` when one plane unit is `s` screen
 * pixels (spec 38b): clear of the pins, their names and the links' labels,
 * which keep their screen size.
 */
function areaLabelPoints(board: GeoBoard, s: number, named: Set<string>): Map<string, Point> {
  const lineHeight = LABEL_FONT * 1.2 * s;
  const obstacles: LabelBox[] = [
    ...board.pins.flatMap((pin) => {
      const r = (PIN_RADIUS + 2) * s;
      const label = labelPlacement(pin.labelSide);
      const width = textWidth(placeName(pin), LABEL_FONT * s);
      const x = pin.x + label.dx * s;
      const y = pin.y + label.dy * s;
      return [
        { x: pin.x - r, y: pin.y - r, width: 2 * r, height: 2 * r },
        {
          x: label.anchor === 'start' ? x : label.anchor === 'end' ? x - width : x - width / 2,
          y: label.baseline === 'central' ? y - lineHeight / 2 : label.baseline === 'auto' ? y - lineHeight : y,
          width,
          height: lineHeight,
        },
      ];
    }),
    ...board.links.flatMap((link) => {
      const geometry = linkGeometry(board, link, (PIN_RADIUS + 3) * s);
      if (!geometry) return [];
      return linkLabels(link, geometry.from, geometry.to, geometry.curve).map((label) => {
        const width = textWidth(label.text, LABEL_FONT * s);
        return { x: label.at.x - width / 2, y: label.at.y - lineHeight / 2, width, height: lineHeight };
      });
    }),
  ];
  return placeAreaLabels(
    board.areas.filter((area) => named.has(area.id)).map((area) => {
      const subtitle = placeSubtitle(area);
      const half = AREA_FONT * 0.65 * s;
      return {
        id: area.id,
        points: area.points,
        width: Math.max(textWidth(placeName(area), AREA_FONT * 1.05 * s), subtitle ? textWidth(subtitle, LABEL_FONT * s) : 0),
        above: half,
        below: subtitle ? AREA_FONT * 1.2 * s + LABEL_FONT * 0.65 * s : half,
      };
    }),
    obstacles,
  );
}

function roundPoint(point: Point): Point {
  return { x: Math.round(point.x), y: Math.round(point.y) };
}
