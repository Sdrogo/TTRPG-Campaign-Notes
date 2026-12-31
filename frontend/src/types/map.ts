import type { DocumentVisibility } from './document';
import type { StoredImage } from './image';

/** The theme colors a card, a label or a group takes (spec 28 Decision 8). */
export type MapColor =
  | 'default'
  | 'red'
  | 'green'
  | 'purple'
  | 'blue'
  | 'gold'
  | 'orange'
  | 'midnight'
  | 'silver'
  | 'champagne'
  | 'rose'
  | 'pink'
  | 'cobalt'
  | 'violet'
  | 'emerald'
  | 'brown'
  | 'lime';

/** How large a text card's text is (Decision 6). */
export type CardSize = 'normal' | 'large' | 'title';

/** Which way an arrow points (Decision 5): one way, both ways or neither. */
export type ArrowDirection = 'forward' | 'both' | 'none';

/** How a relation's line is drawn (ticket #499); a look only, it says nothing about who sees it. */
export type LineStyle = 'solid' | 'dashed' | 'dotted';

/** The shape of an arrowhead (ticket #499): a filled arrow, an open one or a dot. */
export type ArrowHead = 'filled' | 'open' | 'dot';

/**
 * The side of a card or group a relation's end is fixed to (ticket #500): the
 * end then touches the middle of that side wherever the two cards are.
 */
export type ArrowSide = 'top' | 'right' | 'bottom' | 'left';

/**
 * How a relation's labels are turned (ticket #500): horizontal, or along the
 * relation at the label's place. One choice for both labels of a relation.
 */
export type LabelOrientation = 'horizontal' | 'along';

/**
 * A free board of cards (spec 28) or a geographic map of areas and pins on a
 * plane (spec 38). A map's kind never changes.
 */
export type MapKind = 'free' | 'geographic';

/** A map as the Room's list of maps shows it (spec 28 Decision 1). */
export interface RelationshipMap {
  id: string;
  roomId: string;
  name: string;
  description: string;
  kind: MapKind;
  /** A geographic map's plane, in map units; null on a free map. */
  planeWidth: number | null;
  planeHeight: number | null;
  visibility: DocumentVisibility;
  /** Sent only to who may manage the map (its creator and the Master). */
  selectiveUserIds: string[] | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  /** The Documents on the map the viewer sees. */
  documentCount: number;
  /** Spec 42: every member who sees the map edits its board. */
  playersCanEdit: boolean;
  /** Counts the map's writes; a board save sends the one it started from (spec 42 Decision 7). */
  revision: number;
  /** May change the board: its managers, or anyone while `playersCanEdit`. */
  canEdit: boolean;
  /** A geographic map's names setting for a Document with several areas (spec 77); null on a free map. */
  areaLabels: 'every' | 'largest' | null;
  /** How large a geographic map's names are drawn for everyone (ticket #543); `medium` on a free map. */
  labelSize: 'small' | 'medium' | 'large';
  /** May change its settings or delete it: its creator and the Master. */
  canManage: boolean;
}

/** What a Document card shows of its Document. */
export interface MapDocument {
  id: string;
  name: string;
  subtitle: string | null;
  image: StoredImage | null;
  tagIds: string[];
}

/** A framed box holding cards (Decision 7); `x`, `y` is its top left corner. */
export interface MapGroup {
  id: string;
  title: string | null;
  color: MapColor;
  struck: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * A card: a Document (`documentId`) or a text card (`text`). In a group, `x`
 * and `y` are relative to the group's corner, so the cards move with it.
 */
export interface MapCard {
  id: string;
  documentId: string | null;
  text: string | null;
  groupId: string | null;
  /** A Document card's caption on this map, replacing its subtitle. */
  caption: string | null;
  /**
   * The Document image this card shows, on this map only; null for the
   * Document's favorite, which the card then follows.
   */
  imageId: string | null;
  size: CardSize;
  masterOnly: boolean;
  color: MapColor;
  struck: boolean;
  x: number;
  y: number;
  /** The Document's look, on a Document card. */
  document: MapDocument | null;
}

/** One end of an arrow: a card or a group. */
export interface ArrowEnd {
  cardId: string | null;
  groupId: string | null;
}

/**
 * An arrow between two ends. `label` is the only label of a one-way arrow or a
 * line, the one pointing at `to` on a two-way arrow; `reverseLabel` the one
 * pointing at `from`. The positions are where each label was dragged to along
 * the arrow, from 0 (at `from`) to 1 (at `to`); null leaves it to the board.
 */
export interface MapArrow {
  id: string;
  from: ArrowEnd;
  to: ArrowEnd;
  direction: ArrowDirection;
  label: string | null;
  reverseLabel: string | null;
  labelPosition: number | null;
  reverseLabelPosition: number | null;
  /** How far a dragged label sits to the side of the arrow, in board pixels. */
  labelOffset: number | null;
  reverseLabelOffset: number | null;
  /**
   * How far past the end its position names (0 or 1) a dragged label sits, in
   * board pixels, straight on from the line between the two ends (ticket
   * #519); null for a label that is not past an end.
   */
  labelPast: number | null;
  reverseLabelPast: number | null;
  /**
   * How far the curve's middle leaves the straight line, in board pixels, to
   * the right of the arrow's way (spec 67); null for the automatic curve.
   */
  bend: number | null;
  /** How the line is drawn (ticket #499). */
  lineStyle: LineStyle;
  /**
   * The shape of the arrowhead at `to`, and of the one at `from` on a two-way
   * arrow (ticket #499). The direction says which ends have one: the shape of
   * an end without an arrowhead is kept but not drawn.
   */
  head: ArrowHead;
  reverseHead: ArrowHead;
  /**
   * The side of its card or group the end at `from`, and the one at `to`, is
   * fixed to (ticket #500); null where the board picks the point.
   */
  fromSide: ArrowSide | null;
  toSide: ArrowSide | null;
  /** How its labels are turned (ticket #500). */
  labelOrientation: LabelOrientation;
  color: MapColor;
  masterOnly: boolean;
}

/** Everything on a map the viewer sees. */
export interface Board {
  groups: MapGroup[];
  cards: MapCard[];
  arrows: MapArrow[];
}

/** What each relation color means on a map (spec 68); a color with no meaning is absent. */
export type ColorMeanings = Partial<Record<MapColor, string>>;

/** The Room preset a map is linked to (spec 68 Decision 20). */
export interface LegendPresetRef {
  id: string;
  name: string;
}

/** What a legend's colors color: a free map's relations or a geographic map's areas (spec 77b Decision 8). */
export type LegendKind = 'relations' | 'areas';

/** A Room's named set of color meanings (spec 68 Decision 19), for relations or for areas (spec 77b). */
export interface LegendPreset extends LegendPresetRef {
  kind: LegendKind;
  entries: ColorMeanings;
  /** How many maps link to it. */
  mapCount: number;
}

/** A map with its board as the viewer sees it. */
export interface RelationshipMapDetail extends RelationshipMap, Board {
  /**
   * What its relation colors mean now: the linked preset's meanings, else its
   * own; unused colors included (spec 68 Decision 4: only colors in use show).
   */
  colorLegend: ColorMeanings;
  /** The preset it is linked to, if any. */
  legendPreset: LegendPresetRef | null;
}

/** The fields of the create and settings forms. */
export interface MapFormValues {
  name: string;
  description: string;
  visibility: DocumentVisibility;
  selectiveUserIds: string[];
  /** Chosen when the map is created only (spec 38 Decision 1). */
  kind?: MapKind;
  /** In the settings of an existing map only (spec 42 Decision 1). */
  playersCanEdit?: boolean;
}

/**
 * A Document's live mention map (spec 36) as the viewer sees it: computed from
 * the mentions they see on every load. It has no groups; `canManage` lets its
 * creator and the Master change the depth, move and recolor cards, copy or
 * delete it.
 */
export interface MentionMap extends Board {
  id: string;
  documentId: string;
  /** How many steps past the first level it follows mentions (0 to 3). */
  depth: number;
  createdBy: string;
  updatedAt: string;
  canManage: boolean;
  /** Raised by every save of its cards or depth (spec 42 Decision 7). */
  revision: number;
  /** Documents past the 150-card cap, not drawn. */
  documentsLeftOut: number;
}

/** What a mention map at a depth would hold for the viewer (Decision 11). */
export interface MentionMapPreview {
  /** The other Documents, the center left out. */
  documents: number;
  relations: number;
  documentsLeftOut: number;
}
