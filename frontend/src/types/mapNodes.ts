import type { Edge, Node } from '@xyflow/react';
import type { LabelSpot, LabelWhich } from '../lib/relationLayout';
import type { ArrowSide, MapArrow, MapCard, MapGroup } from './map';

/** What every card and group node gets besides its own item. */
export type NodeActions = {
  /** Whether the board can be edited here (Decision 13: not on a phone). */
  editable: boolean;
  /** Opens the item's edit dialog. */
  onEdit: (id: string) => void;
};

export type DocumentCardNodeData = NodeActions & {
  card: MapCard;
  roomId: string;
  /** False on a mention map (spec 36), whose relations come from mentions only. */
  connectable?: boolean;
  /** Set on the map pages: a click on the card shows its Document in the split pane, opening it (spec 37, 62b). */
  onSelect?: (documentId: string) => void;
};
export type TextCardNodeData = NodeActions & { card: MapCard };
export type GroupNodeData = NodeActions & {
  group: MapGroup;
  onResizeStart: () => void;
  onResized: (id: string, frame: { x: number; y: number; width: number; height: number }) => void;
};
export type MapArrowData = {
  arrow: MapArrow;
  /** Pixels to the side of the straight line, for plain lines sharing both ends (see `parallelShift`). */
  shift: number;
  /** Which curve of the fan between its two ends the arrow takes (see `arrowFan`, spec 62). */
  fan: { slot: number; side: 1 | -1 };
  /** The bend given to the arrow by hand, or null for the automatic curve (see `ownBend`, spec 67). */
  bend: number | null;
  /**
   * Whether the arrow is the selected one (ticket #499): it gets a halo and,
   * where it can be edited, its bend handle (spec 67).
   */
  selected: boolean;
  /** Whether a legend row highlights another color, so the arrow steps back (spec 68 Decision 9). */
  faded?: boolean;
  /** The label being typed on the map (ticket #499), when it is one of this arrow's. */
  labelEdit?: { which: 'label' | 'reverse'; text: string } | null;
  /** The names of the cards or groups at `from` and at `to`, for the end handles' names (ticket #500). */
  fromName: string;
  toName: string;
  /**
   * An end handle was dropped on a side of its card or group (ticket #500),
   * or double-clicked: `side` null gives the end back to the board.
   */
  onSide: (id: string, end: 'from' | 'to', side: ArrowSide | null) => void;
  /** An end handle got (or lost) the keyboard focus: the board shows its keys (ticket #506). */
  onEndKeys: (shown: boolean) => void;
  /** Selects the arrow, which opens its card. */
  onEdit: (id: string) => void;
  /** A label was double-clicked: its text is now typed on the map. */
  onLabelEdit: (id: string, which: 'label' | 'reverse') => void;
  /** The text typed so far in the label being edited. */
  onLabelEditChange: (text: string) => void;
  /** Typing ended: Enter and a click outside save the text, Escape leaves the label as it was. */
  onLabelEditEnd: (save: boolean) => void;
  /**
   * The bend handle was dropped: the arrow now bends this far to the right
   * of its own way, or null for the automatic curve again.
   */
  onBend: (id: string, bend: number | null) => void;
  /**
   * A label was dragged to a place along the arrow (0 at `from`, 1 at `to`),
   * a distance to the side of it and, past an end, how far past it, in board pixels.
   */
  onMoveLabel: (id: string, which: 'label' | 'reverse', spot: LabelSpot) => void;
  /** Which way the signs of the selected two-way relation point now, for its card to show the same (ticket #529). */
  onSigns: (id: string, signs: Record<LabelWhich, number>) => void;
  editable: boolean;
};

export type DocumentCardNodeType = Node<DocumentCardNodeData, 'documentCard'>;
export type TextCardNodeType = Node<TextCardNodeData, 'textCard'>;
export type GroupNodeType = Node<GroupNodeData, 'mapGroup'>;
export type MapNode = DocumentCardNodeType | TextCardNodeType | GroupNodeType;
export type MapEdge = Edge<MapArrowData, 'mapArrow'>;
