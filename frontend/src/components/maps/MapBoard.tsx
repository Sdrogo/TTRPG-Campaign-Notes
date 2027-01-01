import { useEffect, useRef, useState } from 'react';
import {
  Background,
  ConnectionMode,
  Controls,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useNodesInitialized,
  useReactFlow,
  type Connection,
  type NodeChange,
  type OnNodeDrag,
  type OnNodesChange,
  type OnBeforeDelete,
  type Viewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Box, Button, Group, Kbd, Text } from '@mantine/core';
import { ArrowUUpLeftIcon, ArrowUUpRightIcon, BoundingBoxIcon, FileTextIcon, PlusIcon } from '@phosphor-icons/react';
import { useFillHeight } from '../../hooks/useFillHeight';
import { Trans, useTranslation } from 'react-i18next';
import {
  DEFAULT_CARD_SIZE,
  absolutePosition,
  addArrow,
  parallelShift,
  arrowFan,
  arrowLabelPatch,
  boardArrowCurve,
  addDocumentCards,
  addTextCard,
  cardImage,
  dropCard,
  endId,
  endOf,
  groupCards,
  overlaps,
  ownBend,
  pointOnCurve,
  removeArrow,
  removeCards,
  removeGroup,
  resizeGroup,
  setArrowBend,
  updateArrow,
  updateCard,
  updateGroup,
  type Point,
  type Rect,
} from '../../lib/maps';
import type { RelationPlace } from '../../lib/relationCard';
import { fitPadding } from '../../lib/mapFit';
import { relationControls } from '../../lib/relationLayout';
import { useBoardGesture } from '../../hooks/useBoardGesture';
import { useOnScreenSize } from '../../hooks/useOnScreenSize';
import { recordPress } from '../../hooks/usePressableSoon';
import type { BoardHistoryControls } from '../../hooks/useBoardHistory';
import { SNAP_DISTANCE, alignCards, boundingBox, distributeCards, snapToCards, type Guide } from '../../lib/alignment';
import { keepsUndoKeys, undoKey } from '../../lib/undoKeys';
import type { Document } from '../../types/document';
import type { Board, MapArrow as Arrow, MapColor } from '../../types/map';
import type { MapEdge, MapNode } from '../../types/mapNodes';
import type { Tag } from '../../types/tag';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { AddDocumentsPanel } from './AddDocumentsPanel';
import { AlignMenu } from './AlignMenu';
import { AlignmentGuides } from './AlignmentGuides';
import { CardColorDialog } from './CardColorDialog';
import { CardDialog } from './CardDialog';
import { DocumentCardNode } from './DocumentCardNode';
import { GroupDialog } from './GroupDialog';
import { GroupNode } from './GroupNode';
import { MapArrow } from './MapArrow';
import type { LegendSetup } from './MapLegend';
import { RelationCard } from './RelationCard';
import { TextCardNode } from './TextCardNode';
import { YieldingLegend } from './YieldingLegend';

// Defined once, outside any render: React Flow warns about new objects.
const NODE_TYPES = {
  documentCard: DocumentCardNode,
  textCard: TextCardNode,
  mapGroup: GroupNode,
};
const EDGE_TYPES = { mapArrow: MapArrow };

export interface MapBoardProps {
  roomId: string;
  board: Board;
  /** False on a phone, for a member who can't change the map, and in "View as". */
  editable: boolean;
  isMaster: boolean;
  /** The Room's Documents the viewer sees, for the picker. */
  documents: Document[];
  tags: Tag[];
  /** `typing`: the same object for the letters typed in one go, undone together (ticket #501). */
  onChange: (board: Board, typing?: object) => void;
  /** A free map's undo and redo (ticket #501); without it the board has neither buttons nor keys. */
  history?: BoardHistoryControls;
  /**
   * `mention`: a Document's mention map (spec 36 Decision 9), whose Documents
   * and relations come from the mentions: editing only moves and recolors
   * cards. `free` (the default): a spec 28 map.
   */
  mode?: 'free' | 'mention';
  /**
   * Given while the split pane follows the selected card (spec 37): clicking
   * a Document card selects it, even on a read-only board, and reports it.
   */
  onSelectDocument?: (documentId: string) => void;
  /** The board's height; the full page's by default. */
  height?: string | number;
  /** A free map's color legend (spec 68), shown in a corner of the board. */
  legend?: LegendSetup;
}

type Editing =
  | { kind: 'card' | 'group'; id: string }
  | { kind: 'newText' }
  | null;

/**
 * The board of a map (spec 28 Decision 9), on React Flow: pan and zoom for
 * everyone; while editing, drag cards and groups, draw an arrow by dragging
 * from a card's handle onto another, click an arrow to select it, select
 * cards to frame them in a group, Delete to remove what is selected. Every
 * change goes out through `onChange` as the whole board.
 *
 * A selected arrow of a free map (ticket #499) shows its bend handle and the
 * `RelationCard` beside it, in place of the dialog of before; Escape or a
 * click on the empty board deselects it. A mention map's relations and a
 * board that can't be edited select nothing. The selected arrow also shows
 * a handle per end (ticket #500), which fixes that end to a side of its card,
 * by dragging or with the arrow keys (ticket #506, a hint says so while one has
 * the keyboard focus). The Legend folds while it lies on those handles.
 *
 * A free map being edited also has undo and redo (ticket #501), by button and
 * by key; guides a dragged card or group snaps to, except with Alt held; and
 * a menu that aligns and distributes the selected cards.
 *
 * A map opens with all its cards in the room its toolbar, legend, zoom
 * controls and help line leave free (ticket #554, `fitPadding`), and the "fit
 * view" control gives that view again. It follows the board's size, which the
 * page settles after the first render, until the view is moved or the map is
 * changed on the board: the cards stay where the member is working on them.
 */
export function MapBoard(props: MapBoardProps) {
  return (
    <ReactFlowProvider>
      <BoardCanvas {...props} />
    </ReactFlowProvider>
  );
}

function BoardCanvas({
  roomId,
  board,
  editable,
  isMaster,
  documents,
  tags,
  onChange: save,
  history,
  mode = 'free',
  onSelectDocument,
  height: heightProp,
  legend,
}: MapBoardProps) {
  const { t } = useTranslation();
  const flow = useReactFlow<MapNode, MapEdge>();
  // The map was changed on this board since its view was last fitted: a card
  // dragged, added or resized, an arrow drawn, an undo. The view then stays
  // when the board changes size, as after a zoom (ticket #554).
  const changedByHand = useRef(false);
  const onChange: MapBoardProps['onChange'] = (next, typing) => {
    changedByHand.current = true;
    save(next, typing);
  };
  const wrapper = useRef<HTMLDivElement>(null);
  // Down to the bottom of the screen, unless the page gives a height.
  const fill = useFillHeight(wrapper, heightProp === undefined);
  const height = heightProp ?? fill;
  const [editing, setEditing] = useState<Editing>(null);
  const [addOpened, setAddOpened] = useState(false);
  // The selected arrow (ticket #499): its card and its bend handle (spec 67) show.
  const [selectedArrowId, setSelectedArrowId] = useState<string | null>(null);
  // An arrow just drawn: its card opens with the cursor in the label field.
  const [drawnArrowId, setDrawnArrowId] = useState<string | null>(null);
  // The label being typed on the map (ticket #499 AC4), saved when typing ends.
  const [labelEdit, setLabelEdit] = useState<{ arrowId: string; which: 'label' | 'reverse'; text: string } | null>(
    null,
  );
  // Which way the signs of the selected two-way relation point on the map, for its card (ticket #529).
  const [signs, setSigns] = useState<{ arrowId: string; label: number; reverse: number } | null>(null);
  // An end handle has the keyboard focus: its keys show in place of the board's hint (ticket #506).
  const [endKeys, setEndKeys] = useState(false);
  useEffect(() => {
    if (!selectedArrowId) return;
    const deselect = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedArrowId(null);
    };
    window.addEventListener('keydown', deselect);
    return () => window.removeEventListener('keydown', deselect);
  }, [selectedArrowId]);
  // The color a legend row highlights: the other relations step back (spec 68 Decision 9).
  const [highlight, setHighlight] = useState<MapColor | null>(null);
  useEffect(() => {
    if (!highlight) return;
    const clear = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHighlight(null);
    };
    window.addEventListener('keydown', clear);
    return () => window.removeEventListener('keydown', clear);
  }, [highlight]);
  // A finger has no middle button or Space to pan with, so on touch a drag on
  // empty canvas keeps panning and there is no selection box.
  const { touch, onScreen } = useOnScreenSize();
  const free = mode === 'free';
  // What a mention map can't change: its cards and relations themselves.
  const shaping = editable && free;
  const boxSelect = shaping && !touch;
  // Every change to a relation goes out through here: a control still at work
  // when the board turns read-only (a drag, a field) saves nothing (ticket #521).
  const changeRelation: MapBoardProps['onChange'] = (next, typing) => {
    if (shaping) onChange(next, typing);
  };

  const sizeOf = (id: string) => {
    const measured = flow.getNode(id)?.measured;
    return measured?.width && measured.height
      ? { width: measured.width, height: measured.height }
      : DEFAULT_CARD_SIZE;
  };

  // The guides of the drag going on (ticket #501), and how far they moved what is dragged.
  const [guides, setGuides] = useState<Guide[]>([]);
  const snapped = useRef<Point>({ x: 0, y: 0 });
  // A drag or a resize the board turned read-only under, or a second finger
  // joined, is given up: nothing of it is shown or saved, whenever the pointer
  // is released (tickets #523, #525).
  const drag = useBoardGesture(editable);
  const resize = useBoardGesture(editable);
  // Until the next drag, so that one given up does not scroll the board either.
  const [autoPan, setAutoPan] = useState(true);
  const ofGivenUp = (change: NodeChange<MapNode>) => {
    // A resize from the left or the top also moves the group and its cards; only a drag says `dragging`.
    const dragged = change.type === 'position' && change.dragging !== undefined;
    const resized = (change.type === 'position' && !dragged) || (change.type === 'dimensions' && change.resizing !== undefined);
    return (dragged && drag.isGivenUp()) || (resized && resize.isGivenUp());
  };
  // Every move and resize goes out through here. Cards can be moved on a
  // mention map too, so it asks for `editable`, not `shaping`.
  const changeLayout: MapBoardProps['onChange'] = (next, typing) => {
    if (editable) onChange(next, typing);
  };
  // The arrow keys pressed in a row on the same cards and groups (ticket #525):
  // one step to undo, as letters typed in a row are. A press on the board, an
  // undo or a redo ends the run, and so does any other change (`recordStep`).
  const keyRun = useRef<{ moved: string; typing: object } | null>(null);

  const timeTravel = (go: (() => void) | null) => {
    if (!go) return;
    changedByHand.current = true;
    keyRun.current = null;
    // A relation this brings back doesn't open its card, nor take the cursor.
    setDrawnArrowId(null);
    setSelectedArrowId((id) => (board.arrows.some((arrow) => arrow.id === id) ? id : null));
    go();
  };
  useEffect(() => {
    if (!shaping || !history) return;
    const press = (event: KeyboardEvent) => {
      const key = undoKey(event);
      if (!key || event.defaultPrevented || keepsUndoKeys(event.target)) return;
      // Also with nothing to undo: the browser would undo in a field left earlier.
      event.preventDefault();
      if (!drag.isGoing()) timeTravel(history[key]);
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  });

  const sizeOfGroup = (id: string) => {
    const { width, height } = board.groups.find((group) => group.id === id)!;
    return { width, height };
  };

  const toNodes = (current: MapNode[]): MapNode[] => {
    const previous = new Map(current.map((node) => [node.id, node]));
    // What React Flow measured and which nodes are selected survive a rebuild.
    const kept = (id: string) => {
      const node = previous.get(id);
      return { selected: node?.selected, measured: node?.measured };
    };
    const onEdit = (kind: 'card' | 'group') => (id: string) => setEditing({ kind, id });
    const groupIds = new Set(board.groups.map((group) => group.id));
    return [
      // Parents first: React Flow needs a group before the cards inside it.
      ...board.groups.map(
        (group): MapNode => ({
          id: group.id,
          type: 'mapGroup',
          position: { x: group.x, y: group.y },
          width: group.width,
          height: group.height,
          zIndex: -1,
          draggable: editable,
          data: {
            group,
            editable,
            onEdit: onEdit('group'),
            onResizeStart: resize.start,
            onResized: (id, frame) => {
              if (resize.counts()) changeLayout(resizeGroup(board, id, frame, sizeOf));
            },
          },
          ...kept(group.id),
        }),
      ),
      ...board.cards.map(
        (card): MapNode =>
          card.documentId
            ? {
                id: card.id,
                type: 'documentCard',
                position: { x: card.x, y: card.y },
                parentId: card.groupId && groupIds.has(card.groupId) ? card.groupId : undefined,
                draggable: editable,
                data: { card, roomId, editable, connectable: free, onEdit: onEdit('card'), onSelect: onSelectDocument },
                ...kept(card.id),
              }
            : {
                id: card.id,
                type: 'textCard',
                position: { x: card.x, y: card.y },
                parentId: card.groupId && groupIds.has(card.groupId) ? card.groupId : undefined,
                draggable: editable,
                data: { card, editable, onEdit: onEdit('card') },
                ...kept(card.id),
              },
      ),
    ];
  };

  const [nodes, setNodes] = useState<MapNode[]>(() => toNodes([]));
  // The board is the truth: the nodes are rebuilt, during render, whenever it
  // (or what the nodes show of it) changes, or a second finger gives a gesture up.
  const interruptions = drag.interruptions + resize.interruptions;
  const [drawn, setDrawn] = useState({ board, editable, roomId, interruptions });
  const interrupted = drawn.interruptions !== interruptions;
  if (drawn.board !== board || drawn.editable !== editable || drawn.roomId !== roomId || interrupted) {
    setDrawn({ board, editable, roomId, interruptions });
    setNodes(toNodes(nodes));
    if (!editable || interrupted) {
      setGuides([]);
      setAutoPan(false);
    }
  }

  const selectArrow = (id: string) => {
    setSelectedArrowId(id);
    setDrawnArrowId(null);
  };
  // Enter and a click outside save what was typed; Escape leaves the label as it was.
  const endLabelEdit = (save: boolean) => {
    if (!labelEdit) return;
    if (save) changeRelation(updateArrow(board, labelEdit.arrowId, arrowLabelPatch(labelEdit.which, labelEdit.text)));
    setLabelEdit(null);
  };
  // Leaving the page with the field still open saves it too: no blur comes then (ticket #527).
  const leaveLabelEdit = useRef(endLabelEdit);
  useEffect(() => {
    leaveLabelEdit.current = endLabelEdit;
  });
  useEffect(() => () => leaveLabelEdit.current(true), []);

  const nameOf = (end: Arrow['from']) => {
    const card = board.cards.find((candidate) => candidate.id === end.cardId);
    if (card) return card.document?.name ?? card.text!;
    return board.groups.find((group) => group.id === end.groupId)?.title ?? t('maps.group.untitled');
  };

  // A highlighted color no relation has any more highlights nothing.
  const shownHighlight = board.arrows.some((arrow) => arrow.color === highlight) ? highlight : null;
  const edges: MapEdge[] = board.arrows.map((arrow) => ({
    id: arrow.id,
    source: endId(arrow.from),
    target: endId(arrow.to),
    type: 'mapArrow',
    data: {
      arrow,
      shift: parallelShift(board.arrows, arrow),
      fan: arrowFan(board.arrows, arrow),
      bend: ownBend(board.arrows, arrow),
      selected: shaping && selectedArrowId === arrow.id,
      faded: shownHighlight !== null && arrow.color !== shownHighlight,
      editable: shaping,
      labelEdit: shaping && labelEdit?.arrowId === arrow.id ? labelEdit : null,
      fromName: nameOf(arrow.from),
      toName: nameOf(arrow.to),
      onSide: (id, end, side) => changeRelation(updateArrow(board, id, end === 'from' ? { fromSide: side } : { toSide: side })),
      onEndKeys: setEndKeys,
      onSigns: (id, told) => setSigns({ arrowId: id, ...told }),
      onEdit: selectArrow,
      onLabelEdit: (id, which) => {
        if (!shaping) return;
        selectArrow(id);
        setLabelEdit({ arrowId: id, which, text: (which === 'label' ? arrow.label : arrow.reverseLabel) ?? '' });
      },
      onLabelEditChange: (text) => setLabelEdit((current) => current && { ...current, text }),
      onLabelEditEnd: endLabelEdit,
      onBend: (id, bend) => changeRelation(setArrowBend(board, id, bend)),
      onMoveLabel: (id, which, { position, offset, past }) =>
        changeRelation(
          updateArrow(
            board,
            id,
            which === 'label'
              ? { labelPosition: position, labelOffset: offset, labelPast: past }
              : { reverseLabelPosition: position, reverseLabelOffset: offset, reverseLabelPast: past },
          ),
        ),
    },
  }));

  const viewCenter = (): Point => {
    const rect = wrapper.current!.getBoundingClientRect();
    return flow.screenToFlowPosition({
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    });
  };

  const handleDragStart = () => {
    snapped.current = { x: 0, y: 0 };
    drag.start();
    setAutoPan(drag.counts());
  };

  // The dragged nodes that move by themselves: a card dragged with its group follows it.
  const movers = (dragged: MapNode[]) => {
    const ids = new Set(dragged.map((node) => node.id));
    return new Set(dragged.filter((node) => !ids.has(node.parentId ?? '')).map((node) => node.id));
  };

  // While dragging (ticket #501): what is dragged, taken as one box, snaps to
  // the edges and centers of the other cards in view, and the guides show.
  const handleDrag: OnNodeDrag<MapNode> = (event, _, dragged) => {
    if (!shaping || !drag.counts()) return;
    const moving = movers(dragged);
    const still = board.cards.filter((card) => !moving.has(card.id) && !(card.groupId && moving.has(card.groupId)));
    const box = boundingBox(
      dragged
        .filter((node) => moving.has(node.id))
        .map((node) => {
          if (node.type === 'mapGroup') return { ...node.position, ...sizeOfGroup(node.id) };
          const card = board.cards.find((candidate) => candidate.id === node.id);
          return { ...absolutePosition(board, { ...card!, ...node.position }), ...sizeOf(node.id) };
        }),
    );
    const frame = wrapper.current!.getBoundingClientRect();
    const corner = flow.screenToFlowPosition({ x: frame.left, y: frame.top });
    const opposite = flow.screenToFlowPosition({ x: frame.right, y: frame.bottom });
    const inView = still
      .map((card) => ({ ...absolutePosition(board, card), ...sizeOf(card.id) }))
      .filter(
        (other) =>
          other.x < opposite.x &&
          other.x + other.width > corner.x &&
          other.y < opposite.y &&
          other.y + other.height > corner.y,
      );
    const { shift, guides: shown } = event.altKey
      ? { shift: { x: 0, y: 0 }, guides: [] }
      : snapToCards(box, inView, onScreen(SNAP_DISTANCE));
    snapped.current = shift;
    setGuides(shown);
    const at = new Map(dragged.map((node) => [node.id, node.position]));
    setNodes((current) =>
      current.map((node) =>
        moving.has(node.id)
          ? { ...node, position: { x: at.get(node.id)!.x + shift.x, y: at.get(node.id)!.y + shift.y } }
          : node,
      ),
    );
  };

  // The board with cards and groups put where React Flow says: a card joins the
  // group it now stands in, or leaves its own.
  const put = (moved: { id: string; position: Point }[]): Board => {
    let next = board;
    const isGroup = (id: string) => board.groups.some((group) => group.id === id);
    // Groups first, so a card moved with its group lands in the moved frame.
    for (const { id, position } of moved) {
      if (isGroup(id)) next = updateGroup(next, id, { x: position.x, y: position.y });
    }
    for (const { id, position } of moved) {
      if (isGroup(id)) continue;
      const card = next.cards.find((candidate) => candidate.id === id)!;
      next = dropCard(next, id, absolutePosition(next, { ...card, ...position }), sizeOf(id));
    }
    return next;
  };

  const handleDragStop = (dropped: MapNode[]) => {
    drag.end();
    setGuides([]);
    if (!drag.counts()) return;
    // Dropped where it was seen: React Flow reports the place under the pointer, before the snap.
    const moving = movers(dropped);
    const { x, y } = snapped.current;
    const dragged = dropped.map((node) =>
      moving.has(node.id) ? { ...node, position: { x: node.position.x + x, y: node.position.y + y } } : node,
    );
    changeLayout(put(dragged));
  };

  // React Flow moves what is selected at each press of an arrow key, and says
  // so only with a change of place. The page's autosave waits for the last one.
  const handleKeyMoves = (moved: { id: string; position: Point }[]) => {
    const ids = moved.map(({ id }) => id).join();
    if (keyRun.current?.moved !== ids) keyRun.current = { moved: ids, typing: {} };
    changeLayout(put(moved), keyRun.current.typing);
  };

  const handleConnect = (connection: Connection) => {
    if (connection.source === connection.target) return;
    const [next, arrowId] = addArrow(board, endOf(board, connection.source), endOf(board, connection.target));
    changeRelation(next);
    setSelectedArrowId(arrowId);
    setDrawnArrowId(arrowId);
  };

  // Deleting a group with the keyboard removes the frame, not the cards in it
  // that weren't selected themselves, nor their arrows.
  const handleBeforeDelete: OnBeforeDelete<MapNode, MapEdge> = async ({ nodes: chosen, edges: touched }) => {
    const keptNodes = chosen.filter((node) => node.selected);
    const removed = new Set(keptNodes.map((node) => node.id));
    return {
      nodes: keptNodes,
      edges: touched.filter((edge) => edge.selected || removed.has(edge.source) || removed.has(edge.target)),
    };
  };

  const handleDelete = ({ nodes: gone, edges: goneEdges }: { nodes: MapNode[]; edges: MapEdge[] }) => {
    let next = board;
    for (const edge of goneEdges) next = removeArrow(next, edge.id);
    next = removeCards(next, gone.filter((node) => node.type !== 'mapGroup').map((node) => node.id));
    for (const node of gone) if (node.type === 'mapGroup') next = removeGroup(next, node.id);
    changeRelation(next);
  };

  const selectedCardIds = nodes
    .filter((node) => node.selected && node.type !== 'mapGroup')
    .map((node) => node.id);

  const handleGroup = () => {
    const sizes = Object.fromEntries(selectedCardIds.map((id) => [id, sizeOf(id)]));
    const [next, groupId] = groupCards(board, selectedCardIds, sizes);
    onChange(next);
    setEditing({ kind: 'group', id: groupId! });
  };

  const editedCard = editing?.kind === 'card' ? board.cards.find((c) => c.id === editing.id) : undefined;
  // The edited Document card's Document images, for its choice of image.
  const editedImages = documents.find((d) => d.id === editedCard?.documentId)?.images ?? [];
  const editedGroup = editing?.kind === 'group' ? board.groups.find((g) => g.id === editing.id) : undefined;
  const selectedArrow = shaping ? board.arrows.find((a) => a.id === selectedArrowId) : undefined;
  const close = () => setEditing(null);

  // Where the selected arrow is, in the board's own pixels, for its card to open beside it.
  const locateArrow = (arrow: Arrow): RelationPlace => {
    const frame = wrapper.current!.getBoundingClientRect();
    const size = { width: frame.width, height: frame.height };
    const boxOf = (end: Arrow['from']): Rect | null => {
      const node = flow.getInternalNode(endId(end));
      if (!node) return null;
      const { x, y } = node.internals.positionAbsolute;
      return { x, y, width: node.measured.width ?? 0, height: node.measured.height ?? 0 };
    };
    const source = boxOf(arrow.from);
    const target = boxOf(arrow.to);
    const center = { x: size.width / 2, y: size.height / 2 };
    // An end not laid out yet: the card opens under the middle of the board.
    if (!source || !target) return { board: size, middle: center, points: [center] };
    const curve = boardArrowCurve(board.arrows, arrow, source, target);
    const onBoard = (t: number) => {
      const at = flow.flowToScreenPosition(pointOnCurve(curve, t));
      return { x: at.x - frame.left, y: at.y - frame.top };
    };
    // What the selected relation shows to be pressed: the card opens clear of it.
    const inBoard = (box: Rect): Rect => {
      const corner = flow.flowToScreenPosition({ x: box.x, y: box.y });
      const opposite = flow.flowToScreenPosition({ x: box.x + box.width, y: box.y + box.height });
      return {
        x: corner.x - frame.left,
        y: corner.y - frame.top,
        width: opposite.x - corner.x,
        height: opposite.y - corner.y,
      };
    };
    return {
      board: size,
      middle: onBoard(0.5),
      points: Array.from({ length: 21 }, (_, i) => onBoard(i / 20)),
      controls: relationControls(arrow, curve, source, target, onScreen).map(inBoard),
      ends: [source, target].map(inBoard),
    };
  };
  // The view fitted to the room the board's own controls leave free (ticket #554).
  const fitting = useRef(0);
  const fitted = useRef<Viewport | null>(null);
  const fit = () => {
    const frame = wrapper.current!.getBoundingClientRect();
    // Something drawn over the cards, in the board's own pixels; what shows nothing takes no room.
    const drawnOver = (selector: string): Rect | null => {
      const box = wrapper.current!.querySelector(selector)?.getBoundingClientRect();
      if (!box || box.width === 0 || box.height === 0) return null;
      return { x: box.left - frame.left, y: box.top - frame.top, width: box.width, height: box.height };
    };
    const padding = fitPadding({
      board: { width: frame.width, height: frame.height },
      content: flow.getNodesBounds(flow.getNodes()),
      toolbar: drawnOver('[data-fit="toolbar"]'),
      hint: drawnOver('[data-fit="hint"]'),
      controls: drawnOver('.react-flow__controls'),
      legend: drawnOver('[data-fit="legend"]'),
    });
    fitting.current += 1;
    void flow
      .fitView({
        padding: {
          top: `${padding.top}px`,
          right: `${padding.right}px`,
          bottom: `${padding.bottom}px`,
          left: `${padding.left}px`,
        },
      })
      .then(() => {
        fitting.current -= 1;
        fitted.current = flow.getViewport();
      });
  };
  const refit = useRef(fit);
  useEffect(() => {
    refit.current = fit;
  });
  // Once, when the cards the map opens with are measured: a map opened empty
  // keeps its view when the first card comes, and so does any map later on.
  const measured = useNodesInitialized();
  const opened = useRef(nodes.length === 0);
  useEffect(() => {
    if (!measured || opened.current) return;
    opened.current = true;
    refit.current();
  }, [measured]);
  // The page gives the board its height after the first render, and a split
  // pane changes its width: the fitted view follows, until it is moved or the
  // map is changed by hand.
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      const was = fitted.current;
      const now = flow.getViewport();
      const moved =
        changedByHand.current || !was || was.x !== now.x || was.y !== now.y || was.zoom !== now.zoom;
      if (fitting.current > 0 || !moved) refit.current();
    });
    observer.observe(wrapper.current!);
    return () => observer.disconnect();
    // `flow` is the same store for the board's life.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onControls = (box: Rect): boolean => {
    const frame = wrapper.current!.getBoundingClientRect();
    const { controls = [] } = locateArrow(selectedArrow!);
    return controls.some((control) => overlaps({ ...box, x: box.x - frame.left, y: box.y - frame.top }, control, 0));
  };

  return (
    <Box
      ref={wrapper}
      h={height}
      mih={free ? 420 : undefined}
      pos="relative"
      // Where the board was last pressed: a control that press brings up under
      // the pointer lets the second click of a double click through.
      onPointerDownCapture={(event) => {
        recordPress(event);
        keyRun.current = null;
      }}
      // The arrow keys wait while a drag or a resize goes on: React Flow would
      // move the cards under the pointer.
      onKeyDownCapture={(event) => {
        if (event.key.startsWith('Arrow') && (drag.isHeld() || resize.isHeld())) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      style={{
        border: '1px solid var(--border-default)',
        borderRadius: 'var(--mantine-radius-lg)',
      }}
    >
      <ReactFlow<MapNode, MapEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onNodesChange={((changes) => {
          const all = [...changes];
          // A place given outside a drag comes from the arrow keys.
          const byKeys = drag.isHeld()
            ? []
            : all.flatMap((change) =>
                change.type === 'position' && change.dragging === false
                  ? [{ id: change.id, position: change.position! }]
                  : [],
              );
          all.filter(ofGivenUp).forEach((change) => changes.remove(change));
          setNodes((current) => changes.applyTo(current));
          // Also said of a drag React Flow gave up, which has no drag stop.
          if (all.some((change) => change.type === 'position' && change.dragging === false)) {
            drag.end();
            setGuides([]);
          }
          if (all.some((change) => change.type === 'dimensions' && change.resizing === false)) resize.end();
          if (byKeys.length > 0) handleKeyMoves(byKeys);
        }) satisfies OnNodesChange<MapNode>}
        onNodeDragStart={handleDragStart}
        onNodeDrag={handleDrag}
        onNodeDragStop={(_, __, dragged) => handleDragStop(dragged)}
        onSelectionDragStop={(_, dragged) => handleDragStop(dragged)}
        onConnect={handleConnect}
        onEdgeClick={(_, edge) => {
          if (shaping) selectArrow(edge.id);
        }}
        onPaneClick={() => {
          setSelectedArrowId(null);
          setHighlight(null);
        }}
        onBeforeDelete={handleBeforeDelete}
        onDelete={handleDelete}
        nodesDraggable={editable}
        autoPanOnNodeDrag={autoPan}
        // With a mouse, dragging on empty space draws a selection box (any
        // card it touches is selected); the board is then moved with the
        // middle or right button, or with Space held.
        selectionOnDrag={boxSelect}
        selectionMode={SelectionMode.Partial}
        panOnDrag={boxSelect ? [1, 2] : true}
        nodesConnectable={shaping}
        elementsSelectable={editable || !!onSelectDocument}
        onNodeClick={(_, node) => {
          if (node.type === 'documentCard') node.data.onSelect?.(node.data.card.documentId!);
        }}
        deleteKeyCode={shaping ? ['Backspace', 'Delete'] : null}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={40}
        forceColorMode="dark"
        minZoom={0.2}
        fitView
      >
        <Background gap={24} color="var(--border-default)" />
        <Controls
          showInteractive={false}
          onFitView={() => {
            changedByHand.current = false;
            fit();
          }}
        />
        <AlignmentGuides guides={guides} />
        {shaping && (
          <Panel position="top-left" data-fit="toolbar">
            <Group gap="xs">
              <Button size="xs" leftSection={<PlusIcon size={16} />} onClick={() => setAddOpened(true)}>
                {t('maps.addDocuments')}
              </Button>
              <Button
                size="xs"
                variant="default"
                leftSection={<FileTextIcon size={16} />}
                onClick={() => setEditing({ kind: 'newText' })}
              >
                {t('maps.addText')}
              </Button>
              <Button
                size="xs"
                variant="default"
                leftSection={<BoundingBoxIcon size={16} />}
                disabled={selectedCardIds.length === 0}
                onClick={handleGroup}
              >
                {t('maps.groupSelected')}
              </Button>
              <AlignMenu
                count={selectedCardIds.length}
                onAlign={(edge) => onChange(alignCards(board, selectedCardIds, edge, sizeOf))}
                onDistribute={(direction) => onChange(distributeCards(board, selectedCardIds, direction, sizeOf))}
              />
              {history && (
                <Group gap={4} wrap="nowrap">
                  <LabeledActionIcon
                    variant="default"
                    size={touch ? 44 : 30}
                    aria-label={t('maps.undo')}
                    aria-keyshortcuts="Control+Z Meta+Z"
                    disabled={!history.undo}
                    onClick={() => timeTravel(history.undo)}
                  >
                    <ArrowUUpLeftIcon size={16} />
                  </LabeledActionIcon>
                  <LabeledActionIcon
                    variant="default"
                    size={touch ? 44 : 30}
                    aria-label={t('maps.redo')}
                    aria-keyshortcuts="Control+Shift+Z Control+Y Meta+Shift+Z Meta+Y"
                    disabled={!history.redo}
                    onClick={() => timeTravel(history.redo)}
                  >
                    <ArrowUUpRightIcon size={16} />
                  </LabeledActionIcon>
                </Group>
              )}
            </Group>
          </Panel>
        )}
        {legend && (
          <Panel position="bottom-right" data-fit="legend">
            <YieldingLegend
              {...legend}
              colored={board.arrows}
              highlight={shownHighlight}
              onHighlight={setHighlight}
              relationId={selectedArrow?.id ?? null}
              covers={onControls}
            />
          </Panel>
        )}
        {endKeys && (
          <Panel
            position="bottom-left"
            style={{
              // Beside the zoom controls.
              marginLeft: 56,
              pointerEvents: 'none',
              background: 'var(--bg-raised)',
              border: '1px solid var(--mantine-color-dark-4)',
              borderRadius: 'var(--mantine-radius-sm)',
              padding: '6px 10px',
            }}
          >
            <Text size="sm" role="status">
              <Trans i18nKey="maps.arrow.endKeys" components={{ key: <Kbd size="xs" /> }} />
            </Text>
          </Panel>
        )}
        {boxSelect && !endKeys && (
          <Panel position="bottom-center" data-fit="hint">
            <Text size="xs" c="dimmed">
              {t('maps.selectHint')}
            </Text>
          </Panel>
        )}
      </ReactFlow>
      {shaping && (
        <AddDocumentsPanel
          opened={addOpened}
          onClose={() => setAddOpened(false)}
          documents={documents}
          tags={tags}
          onMapIds={new Set(board.cards.flatMap((card) => (card.documentId ? [card.documentId] : [])))}
          onAdd={(chosen) => onChange(addDocumentCards(board, chosen, viewCenter()))}
        />
      )}
      {editing?.kind === 'newText' && (
        <CardDialog
          isMaster={isMaster}
          onClose={close}
          onSave={(values) => {
            onChange(addTextCard(board, values, viewCenter())[0]);
            close();
          }}
        />
      )}
      {editedCard && !free && (
        <CardColorDialog
          key={editedCard.id}
          card={editedCard}
          onClose={close}
          onSave={(color) => {
            onChange(updateCard(board, editedCard.id, { color }));
            close();
          }}
        />
      )}
      {editedCard && free && (
        <CardDialog
          key={editedCard.id}
          card={editedCard}
          images={editedImages}
          isMaster={isMaster}
          onClose={close}
          onSave={({ text, caption, imageId, ...look }) => {
            onChange(
              updateCard(
                board,
                editedCard.id,
                editedCard.documentId
                  ? {
                      caption,
                      imageId,
                      document: {
                        ...editedCard.document!,
                        image: cardImage(editedImages, imageId) ?? editedCard.document!.image,
                      },
                      ...look,
                      size: 'normal',
                      masterOnly: false,
                    }
                  : { text, ...look },
              ),
            );
            close();
          }}
          onDelete={() => {
            onChange(removeCards(board, [editedCard.id]));
            close();
          }}
        />
      )}
      {editedGroup && (
        <GroupDialog
          key={editedGroup.id}
          group={editedGroup}
          onClose={close}
          onSave={(patch) => {
            onChange(updateGroup(board, editedGroup.id, patch));
            close();
          }}
          onDelete={() => {
            onChange(removeGroup(board, editedGroup.id));
            close();
          }}
        />
      )}
      {selectedArrow && (
        <RelationCard
          key={selectedArrow.id}
          arrow={selectedArrow}
          fromName={nameOf(selectedArrow.from)}
          toName={nameOf(selectedArrow.to)}
          isMaster={isMaster}
          meanings={legend?.meanings}
          bent={ownBend(board.arrows, selectedArrow) !== null}
          signs={signs?.arrowId === selectedArrow.id ? signs : undefined}
          labelEdit={labelEdit?.arrowId === selectedArrow.id ? labelEdit : null}
          focusLabel={drawnArrowId === selectedArrow.id}
          locate={() => locateArrow(selectedArrow)}
          onChange={(patch, typing) => changeRelation(updateArrow(board, selectedArrow.id, patch), typing)}
          onLabelEditChange={(text) => setLabelEdit((current) => current && { ...current, text })}
          onResetBend={() => changeRelation(setArrowBend(board, selectedArrow.id, null))}
          onDelete={() => {
            changeRelation(removeArrow(board, selectedArrow.id));
            setSelectedArrowId(null);
          }}
          onClose={() => setSelectedArrowId(null)}
        />
      )}
    </Box>
  );
}
