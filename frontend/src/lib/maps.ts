import { paletteVariable } from './palette';
import type { Document, DocumentVisibility } from '../types/document';
import type { RawImage, StoredImage } from '../types/image';
import type {
  ArrowDirection,
  ArrowEnd,
  ArrowHead,
  ArrowSide,
  Board,
  CardSize,
  ColorMeanings,
  LabelOrientation,
  LegendPresetRef,
  LineStyle,
  MapArrow,
  MapCard,
  MapColor,
  MapDocument,
  MapGroup,
  MapFormValues,
  MapKind,
  MentionMap,
  MentionMapPreview,
  RelationshipMap,
  RelationshipMapDetail,
} from '../types/map';
import { leadImage, toStoredImage } from './images';
import type { BoardChanges } from '../types/boardChanges';

// --- The wire shape ---------------------------------------------------------

export interface RawMap {
  id: string;
  room_id: string;
  name: string;
  description: string;
  kind: MapKind;
  plane_width: number | null;
  plane_height: number | null;
  visibility: DocumentVisibility;
  selective_user_ids: string[] | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  document_count: number;
  players_can_edit: boolean;
  revision: number;
  can_edit: boolean;
  can_manage: boolean;
  area_labels?: 'every' | 'largest' | null;
}

export interface RawMapGroup {
  id: string;
  title: string | null;
  color: MapColor;
  struck: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RawMapCard {
  id: string;
  document_id: string | null;
  text: string | null;
  group_id: string | null;
  caption: string | null;
  image_id: string | null;
  size: CardSize;
  master_only: boolean;
  color: MapColor;
  struck: boolean;
  x: number;
  y: number;
  document: {
    id: string;
    name: string;
    subtitle: string | null;
    image: RawImage | null;
    tag_ids: string[];
  } | null;
}

interface RawArrowEnd {
  card_id: string | null;
  group_id: string | null;
}

export interface RawMapArrow {
  id: string;
  from_end: RawArrowEnd;
  to_end: RawArrowEnd;
  direction: ArrowDirection;
  label: string | null;
  reverse_label: string | null;
  label_position: number | null;
  reverse_label_position: number | null;
  label_offset: number | null;
  reverse_label_offset: number | null;
  /** Absent from a response cached before ticket #519: no label past an end. */
  label_past?: number | null;
  reverse_label_past?: number | null;
  bend: number | null;
  /** Absent from a response cached before ticket #499: solid, filled heads. */
  line_style?: LineStyle;
  head?: ArrowHead;
  reverse_head?: ArrowHead;
  /** Absent from a response cached before ticket #500: automatic ends. */
  from_side?: ArrowSide | null;
  to_side?: ArrowSide | null;
  /** Absent from a response cached before ticket #500: horizontal. */
  label_orientation?: LabelOrientation;
  color: MapColor;
  master_only: boolean;
}

export interface RawMapDetail extends RawMap {
  groups: RawMapGroup[];
  cards: RawMapCard[];
  arrows: RawMapArrow[];
  color_legend?: ColorMeanings;
  legend_preset?: LegendPresetRef | null;
}

export function toMap(raw: RawMap): RelationshipMap {
  return {
    id: raw.id,
    roomId: raw.room_id,
    name: raw.name,
    description: raw.description,
    kind: raw.kind,
    planeWidth: raw.plane_width,
    planeHeight: raw.plane_height,
    visibility: raw.visibility,
    selectiveUserIds: raw.selective_user_ids,
    createdBy: raw.created_by,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    documentCount: raw.document_count,
    playersCanEdit: raw.players_can_edit,
    revision: raw.revision,
    canEdit: raw.can_edit,
    canManage: raw.can_manage,
    areaLabels: raw.area_labels ?? null,
  };
}

function toEnd(raw: RawArrowEnd): ArrowEnd {
  return { cardId: raw.card_id, groupId: raw.group_id };
}

function toCard(card: RawMapCard): MapCard {
  return {
    id: card.id,
    documentId: card.document_id,
    text: card.text,
    groupId: card.group_id,
    caption: card.caption,
    imageId: card.image_id,
    size: card.size,
    masterOnly: card.master_only,
    color: card.color,
    struck: card.struck,
    x: card.x,
    y: card.y,
    document: card.document && {
      id: card.document.id,
      name: card.document.name,
      subtitle: card.document.subtitle,
      image: card.document.image && toStoredImage(card.document.image),
      tagIds: card.document.tag_ids,
    },
  };
}

function toArrow(arrow: RawMapArrow): MapArrow {
  return {
    id: arrow.id,
    from: toEnd(arrow.from_end),
    to: toEnd(arrow.to_end),
    direction: arrow.direction,
    label: arrow.label,
    reverseLabel: arrow.reverse_label,
    labelPosition: arrow.label_position,
    reverseLabelPosition: arrow.reverse_label_position,
    labelOffset: arrow.label_offset,
    reverseLabelOffset: arrow.reverse_label_offset,
    labelPast: arrow.label_past ?? null,
    reverseLabelPast: arrow.reverse_label_past ?? null,
    bend: arrow.bend,
    lineStyle: arrow.line_style ?? 'solid',
    head: arrow.head ?? 'filled',
    reverseHead: arrow.reverse_head ?? 'filled',
    fromSide: arrow.from_side ?? null,
    toSide: arrow.to_side ?? null,
    labelOrientation: arrow.label_orientation ?? 'horizontal',
    color: arrow.color,
    masterOnly: arrow.master_only,
  };
}

export function toMapDetail(raw: RawMapDetail): RelationshipMapDetail {
  return {
    ...toMap(raw),
    groups: raw.groups.map((group) => ({ ...group })),
    cards: raw.cards.map(toCard),
    arrows: raw.arrows.map(toArrow),
    colorLegend: raw.color_legend ?? {},
    legendPreset: raw.legend_preset ?? null,
  };
}

// --- Color legend (spec 68) ----------------------------------------------------

/** The colors the relations (or a geographic map's areas, spec 77b) use, in palette order. */
export function usedColors(items: readonly { color: MapColor }[]): MapColor[] {
  const used = new Set(items.map((item) => item.color));
  return MAP_COLORS.filter((color) => used.has(color));
}

/**
 * The legend's rows (Decision 4): each color a relation (or an area, spec
 * 77b) the viewer sees uses and that has a meaning, in palette order.
 */
export function legendRows(meanings: ColorMeanings, items: readonly { color: MapColor }[]): [MapColor, string][] {
  return usedColors(items).flatMap((color) => {
    const meaning = meanings[color];
    return meaning ? [[color, meaning] as [MapColor, string]] : [];
  });
}

/** Meanings trimmed and without the empty ones, as the API keeps them. */
export function cleanMeanings(meanings: ColorMeanings): ColorMeanings {
  const cleaned: ColorMeanings = {};
  for (const color of MAP_COLORS) {
    const meaning = meanings[color]?.trim();
    if (meaning) cleaned[color] = meaning;
  }
  return cleaned;
}

/** How many of `next`'s colors would change a meaning `current` already gives (the apply warning). */
export function replacedMeanings(current: ColorMeanings, next: ColorMeanings): number {
  return MAP_COLORS.filter((color) => current[color] && current[color] !== next[color]).length;
}

/** Where a viewer's folded or open legend is remembered, per map (Decision 7). */
export function legendFoldKey(mapId: string): string {
  return `mapLegend.folded.${mapId}`;
}

/** Whether the viewer folded this map's legend; open when nothing is stored or storage is blocked. */
export function storedLegendFolded(mapId: string): boolean {
  try {
    return window.localStorage.getItem(legendFoldKey(mapId)) === '1';
  } catch {
    return false;
  }
}

/** Remembers the legend folded or open; skipped silently when storage is blocked. */
export function storeLegendFolded(mapId: string, folded: boolean): void {
  try {
    if (folded) window.localStorage.setItem(legendFoldKey(mapId), '1');
    else window.localStorage.removeItem(legendFoldKey(mapId));
  } catch {
    // Storage blocked: the choice just isn't remembered.
  }
}

export interface RawMentionMap {
  id: string;
  document_id: string;
  depth: number;
  created_by: string;
  updated_at: string;
  can_manage: boolean;
  revision: number;
  cards: RawMapCard[];
  arrows: RawMapArrow[];
  documents_left_out: number;
}

export interface RawMentionMapPreview {
  documents: number;
  relations: number;
  documents_left_out: number;
}

/** A Document's mention map (spec 36) from the wire shape. */
export function toMentionMap(raw: RawMentionMap): MentionMap {
  return {
    id: raw.id,
    documentId: raw.document_id,
    depth: raw.depth,
    createdBy: raw.created_by,
    updatedAt: raw.updated_at,
    canManage: raw.can_manage,
    revision: raw.revision,
    groups: [],
    cards: raw.cards.map(toCard),
    arrows: raw.arrows.map(toArrow),
    documentsLeftOut: raw.documents_left_out,
  };
}

/** What a mention map at a depth would hold (spec 36 Decision 11). */
export function toMentionMapPreview(raw: RawMentionMapPreview): MentionMapPreview {
  return {
    documents: raw.documents,
    relations: raw.relations,
    documentsLeftOut: raw.documents_left_out,
  };
}

/** For a board drawn read-only, which never changes (the mention map panel). */
export function ignoreBoardChange(): void {}

/**
 * A mention map's board as its editor changes it (spec 36 Decision 9), for
 * the per-item saves of spec 43 (`diffBoard`): a card is its place and color
 * only, and groups and relations, computed by the server, never count as
 * changed.
 */
export function toMentionBody(board: Board) {
  return {
    groups: board.groups,
    cards: board.cards.map((card) => ({ x: card.x, y: card.y, color: card.color })),
    arrows: board.arrows.map((arrow) => arrow.id),
  };
}

/** The cards in `changes`, as `PUT .../mention-map/cards` takes them: the others keep their place. */
export function toMentionCardsBody(changes: BoardChanges<Board>) {
  return changes.cards.changed.map((card) => ({
    document_id: card.documentId!,
    x: card.x,
    y: card.y,
    color: card.color,
  }));
}

function toEndBody(end: ArrowEnd): RawArrowEnd {
  return { card_id: end.cardId, group_id: end.groupId };
}

/**
 * The board as the API takes it, item by item: the whole board for
 * `PUT .../board` with the map revision it started from (spec 42 Decision 7),
 * or only the changed items for `PATCH .../board` (spec 43, `toChangesBody`).
 */
export function toBoardBody(board: Board, baseRevision?: number) {
  return {
    ...(baseRevision !== undefined && { base_revision: baseRevision }),
    groups: board.groups.map((group) => ({ ...group })),
    cards: board.cards.map((card) => ({
      id: card.id,
      document_id: card.documentId,
      text: card.text,
      group_id: card.groupId,
      caption: card.caption,
      image_id: card.imageId,
      size: card.size,
      master_only: card.masterOnly,
      color: card.color,
      struck: card.struck,
      x: card.x,
      y: card.y,
    })),
    arrows: board.arrows.map((arrow) => ({
      id: arrow.id,
      from_end: toEndBody(arrow.from),
      to_end: toEndBody(arrow.to),
      direction: arrow.direction,
      label: arrow.label,
      reverse_label: arrow.direction === 'both' ? arrow.reverseLabel : null,
      label_position: arrow.label ? arrow.labelPosition : null,
      reverse_label_position:
        arrow.direction === 'both' && arrow.reverseLabel ? arrow.reverseLabelPosition : null,
      label_offset: arrow.label ? arrow.labelOffset : null,
      reverse_label_offset:
        arrow.direction === 'both' && arrow.reverseLabel ? arrow.reverseLabelOffset : null,
      label_past: arrow.label ? arrow.labelPast : null,
      reverse_label_past: arrow.direction === 'both' && arrow.reverseLabel ? arrow.reverseLabelPast : null,
      bend: arrow.bend,
      line_style: arrow.lineStyle,
      head: arrow.head,
      reverse_head: arrow.reverseHead,
      from_side: arrow.fromSide,
      to_side: arrow.toSide,
      label_orientation: arrow.labelOrientation,
      color: arrow.color,
      master_only: arrow.masterOnly,
    })),
  };
}

/**
 * A map's create or settings form, as the API takes it; `kind` only when the
 * form chose one, on create (spec 38 Decision 1).
 */
export function toMapBody(values: MapFormValues) {
  return {
    name: values.name,
    description: values.description,
    visibility: values.visibility,
    selective_user_ids: values.visibility === 'selective' ? values.selectiveUserIds : [],
    ...(values.kind && { kind: values.kind }),
    ...(values.playersCanEdit !== undefined && { players_can_edit: values.playersCanEdit }),
  };
}

// --- Looks ------------------------------------------------------------------

/** The theme colors, in the order the pickers offer them. */
export const MAP_COLORS: MapColor[] = [
  'default',
  'red',
  'green',
  'purple',
  'blue',
  'gold',
  'orange',
  'midnight',
  'silver',
  'champagne',
  'rose',
  'pink',
  'cobalt',
  'violet',
  'emerald',
  'brown',
  'lime',
];

/** How many colors the picker shows before "more colors" (one row). */
export const MAP_COLORS_VISIBLE = 6;

/**
 * The CSS color a map color is drawn with: a variable that the viewer's
 * palette fills in (spec 78, `applyPalette` in `lib/palette.ts`), so the
 * same stored name draws in each viewer's own shade.
 */
export function colorValue(color: MapColor): string {
  return `var(${paletteVariable(color)})`;
}

/** A card's width on the board; its height follows its content. */
export const CARD_WIDTH = 160;
/** How much room a card takes when its size isn't known yet. */
export const DEFAULT_CARD_SIZE = { width: CARD_WIDTH, height: 90 };
/** The space between a group's frame and the cards it was made around. */
export const GROUP_PADDING = 24;
/** The smallest frame a group can be resized to; the backend's floor too. */
export const MIN_GROUP_SIZE = 40;
/** The dot at a card's or group's right edge a relation is drawn from, across, in board pixels. */
export const HANDLE_DOT_SIZE = 12;
/**
 * The z-index of what must take its press whatever passes over it: a
 * connection dot, a group's pencil and resize controls. Above every card and
 * relation: React Flow raises a selected one by 1000, a card in a selected
 * group and its relations by 1000 more, and a relation it holds selected by
 * another 1000.
 */
export const CONTROLS_Z_INDEX = 5000;

/** A card or group as React Flow stacks it on the board. */
export interface StackedNode {
  id: string;
  type?: string;
  internals: { z: number; positionAbsolute: Point };
  measured: { width?: number; height?: number };
}

/**
 * Whether a card drawn above `self` lies on `self`'s connection dot (the
 * middle of its right side): the dot is then that card's to hide, and is not
 * drawn above everything (ticket #500, QA re-check: a card dragged onto
 * another's dot showed that dot through itself, and the dot took the press).
 * `nodes` are the board's cards and groups in the order they are drawn: of
 * two with the same z-index, the later one is on top. A group's frame covers
 * no dot: it holds cards, it does not lie on them.
 */
export function dotCovered(self: StackedNode, nodes: Iterable<StackedNode>): boolean {
  const half = HANDLE_DOT_SIZE / 2;
  const dot = {
    x: self.internals.positionAbsolute.x + (self.measured.width ?? 0),
    y: self.internals.positionAbsolute.y + (self.measured.height ?? 0) / 2,
  };
  let after = false;
  for (const node of nodes) {
    if (node.id === self.id) {
      after = true;
      continue;
    }
    if (node.type === 'mapGroup') continue;
    const above = node.internals.z > self.internals.z || (node.internals.z === self.internals.z && after);
    if (!above) continue;
    const { x, y } = node.internals.positionAbsolute;
    const width = node.measured.width ?? 0;
    const height = node.measured.height ?? 0;
    if (dot.x + half > x && dot.x - half < x + width && dot.y + half > y && dot.y - half < y + height) return true;
  }
  return false;
}
/** Room above the cards for a group's title. */
const GROUP_TITLE_SPACE = 32;

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

// --- Editing a board --------------------------------------------------------

/** A new id for something added on the board; the backend takes the client's. */
export function newId(): string {
  return crypto.randomUUID();
}

/** The node id of an arrow end: the card's or the group's id. */
export function endId(end: ArrowEnd): string {
  return (end.cardId ?? end.groupId)!;
}

/** Where a card sits on the board, adding its group's corner when it is in one. */
export function absolutePosition(board: Board, card: MapCard): Point {
  const group = card.groupId ? board.groups.find((g) => g.id === card.groupId) : undefined;
  return group ? { x: card.x + group.x, y: card.y + group.y } : { x: card.x, y: card.y };
}

/**
 * Puts Documents on the board around `center`, in rows of four, so that a
 * picker's selection lands where the editor is looking.
 */
export function addDocumentCards(board: Board, documents: MapDocument[], center: Point): Board {
  const columns = Math.min(4, documents.length);
  const cards = documents.map((document, index) => ({
    id: newId(),
    documentId: document.id,
    text: null,
    groupId: null,
    caption: null,
    imageId: null,
    size: 'normal' as const,
    masterOnly: false,
    color: 'default' as const,
    struck: false,
    x: center.x + ((index % columns) - columns / 2) * (CARD_WIDTH + 24),
    y: center.y + Math.floor(index / columns) * 140,
    document,
  }));
  return { ...board, cards: [...board.cards, ...cards] };
}

export interface TextCardValues {
  text: string;
  size: CardSize;
  color: MapColor;
  struck: boolean;
  masterOnly: boolean;
}

/** Adds a text card at `center`; returns the board and the new card's id. */
export function addTextCard(board: Board, values: TextCardValues, center: Point): [Board, string] {
  const card: MapCard = {
    id: newId(),
    documentId: null,
    groupId: null,
    caption: null,
    imageId: null,
    ...values,
    x: center.x - CARD_WIDTH / 2,
    y: center.y,
    document: null,
  };
  return [{ ...board, cards: [...board.cards, card] }, card.id];
}

/** Changes one card. */
export function updateCard(board: Board, cardId: string, patch: Partial<MapCard>): Board {
  return {
    ...board,
    cards: board.cards.map((card) => (card.id === cardId ? { ...card, ...patch } : card)),
  };
}

function touches(arrow: MapArrow, ids: Set<string>): boolean {
  return ids.has(endId(arrow.from)) || ids.has(endId(arrow.to));
}

/** Takes cards off the board, with every arrow touching them. */
export function removeCards(board: Board, cardIds: string[]): Board {
  const ids = new Set(cardIds);
  return {
    ...board,
    cards: board.cards.filter((card) => !ids.has(card.id)),
    arrows: board.arrows.filter((arrow) => !touches(arrow, ids)),
  };
}

/**
 * Removes a group: its cards stay where they are, outside any group, and the
 * arrows pointing at the group go with it.
 */
export function removeGroup(board: Board, groupId: string): Board {
  const ids = new Set([groupId]);
  return {
    groups: board.groups.filter((group) => group.id !== groupId),
    cards: board.cards.map((card) =>
      card.groupId === groupId ? { ...card, ...absolutePosition(board, card), groupId: null } : card,
    ),
    arrows: board.arrows.filter((arrow) => !touches(arrow, ids)),
  };
}

/** Changes one group (its title, look or frame). */
export function updateGroup(board: Board, groupId: string, patch: Partial<MapGroup>): Board {
  return {
    ...board,
    groups: board.groups.map((group) => (group.id === groupId ? { ...group, ...patch } : group)),
  };
}

/**
 * Frames these cards in a new group, with room for a title above them; cards
 * already in another group leave it. Returns the board unchanged, and no id,
 * when none of the ids is a card.
 */
export function groupCards(
  board: Board,
  cardIds: string[],
  sizes: Record<string, Size | undefined>,
): [Board, string | null] {
  const chosen = board.cards.filter((card) => cardIds.includes(card.id));
  if (chosen.length === 0) return [board, null];
  const boxes = chosen.map((card) => {
    const { x, y } = absolutePosition(board, card);
    const { width, height } = sizes[card.id] ?? DEFAULT_CARD_SIZE;
    return { x, y, right: x + width, bottom: y + height };
  });
  const left = Math.min(...boxes.map((box) => box.x)) - GROUP_PADDING;
  const top = Math.min(...boxes.map((box) => box.y)) - GROUP_PADDING - GROUP_TITLE_SPACE;
  const right = Math.max(...boxes.map((box) => box.right)) + GROUP_PADDING;
  const bottom = Math.max(...boxes.map((box) => box.bottom)) + GROUP_PADDING;
  const group: MapGroup = {
    id: newId(),
    title: null,
    color: 'default',
    struck: false,
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  };
  const ids = new Set(cardIds);
  return [
    {
      ...board,
      groups: [...board.groups, group],
      cards: board.cards.map((card) => {
        if (!ids.has(card.id)) return card;
        const { x, y } = absolutePosition(board, card);
        return { ...card, groupId: group.id, x: x - left, y: y - top };
      }),
    },
    group.id,
  ];
}

function inside(point: Point, group: Rect): boolean {
  return (
    point.x >= group.x &&
    point.x <= group.x + group.width &&
    point.y >= group.y &&
    point.y <= group.y + group.height
  );
}

/**
 * A card dropped at `position` (its top left corner on the board): it joins
 * the group its center lands in, or leaves its group when dropped outside it.
 */
export function dropCard(board: Board, cardId: string, position: Point, size: Size): Board {
  const center = {
    x: position.x + size.width / 2,
    y: position.y + size.height / 2,
  };
  const group = board.groups.find((candidate) => inside(center, candidate));
  return updateCard(
    board,
    cardId,
    group
      ? { groupId: group.id, x: position.x - group.x, y: position.y - group.y }
      : { groupId: null, x: position.x, y: position.y },
  );
}

/**
 * A group resized to `frame` (ticket #503): only its frame changes. A card's
 * place is kept from its group's corner, so the cards of the group are placed
 * again from the new corner and stay where they are on the map. A card whose
 * center the frame no longer holds is treated as one dragged out of the group
 * (`dropCard`): it leaves it, for the group it now stands in if there is one.
 */
export function resizeGroup(board: Board, groupId: string, frame: Rect, sizeOf: (cardId: string) => Size): Board {
  let next = updateGroup(board, groupId, frame);
  for (const card of board.cards) {
    if (card.groupId !== groupId) continue;
    const position = absolutePosition(board, card);
    const size = sizeOf(card.id);
    const center = { x: position.x + size.width / 2, y: position.y + size.height / 2 };
    next = inside(center, frame)
      ? updateCard(next, card.id, { x: position.x - frame.x, y: position.y - frame.y })
      : dropCard(next, card.id, position, size);
  }
  return next;
}

/** Adds an arrow between two ends, one way and unlabelled; returns its id. */
export function addArrow(board: Board, from: ArrowEnd, to: ArrowEnd): [Board, string] {
  const arrow: MapArrow = {
    id: newId(),
    from,
    to,
    direction: 'forward',
    label: null,
    reverseLabel: null,
    labelPosition: null,
    reverseLabelPosition: null,
    labelOffset: null,
    reverseLabelOffset: null,
    labelPast: null,
    reverseLabelPast: null,
    bend: null,
    lineStyle: 'solid',
    head: 'filled',
    reverseHead: 'filled',
    fromSide: null,
    toSide: null,
    labelOrientation: 'horizontal',
    color: 'default',
    masterOnly: false,
  };
  return [{ ...board, arrows: [...board.arrows, arrow] }, arrow.id];
}

/** Changes one arrow. */
export function updateArrow(board: Board, arrowId: string, patch: Partial<MapArrow>): Board {
  return {
    ...board,
    arrows: board.arrows.map((arrow) => (arrow.id === arrowId ? { ...arrow, ...patch } : arrow)),
  };
}

/**
 * What changes on an arrow when one of its labels takes a new text (`label`,
 * or `reverse` for a two-way arrow's second one). Trimmed; an emptied label
 * is removed (ticket #499 AC4) and gives up the place it was dragged to.
 */
export function arrowLabelPatch(which: 'label' | 'reverse', text: string | null): Partial<MapArrow> {
  const cleaned = text?.trim() || null;
  if (which === 'label') {
    return cleaned === null ? { label: null, labelPosition: null, labelOffset: null, labelPast: null } : { label: cleaned };
  }
  return cleaned === null
    ? { reverseLabel: null, reverseLabelPosition: null, reverseLabelOffset: null, reverseLabelPast: null }
    : { reverseLabel: cleaned };
}

/** What changes on an arrow with a new direction: only a two-way arrow keeps its second label (spec 28 Decision 5). */
export function arrowDirectionPatch(direction: ArrowDirection): Partial<MapArrow> {
  return direction === 'both'
    ? { direction }
    : {
        direction,
        reverseLabel: null,
        reverseLabelPosition: null,
        reverseLabelOffset: null,
        reverseLabelPast: null,
      };
}

/**
 * The curve an arrow of the board is drawn on between the boxes of its two
 * ends: with its own bend (spec 67) or on its slot of the fan (spec 62), on
 * its lane when it is a line of a bundle.
 */
export function boardArrowCurve(arrows: MapArrow[], arrow: MapArrow, source: Rect, target: Rect): Curve {
  const fan = arrowFan(arrows, arrow);
  const bend = ownBend(arrows, arrow);
  const length = Math.hypot(
    target.x + target.width / 2 - (source.x + source.width / 2),
    target.y + target.height / 2 - (source.y + source.height / 2),
  );
  const sides = arrowSides(arrow);
  return shiftCurve(
    relationCurve(source, target, bend !== null ? fan.side * bend : autoBend(fan, length, sides), sides),
    parallelShift(arrows, arrow),
  );
}

/** Takes an arrow off the board. */
export function removeArrow(board: Board, arrowId: string): Board {
  return {
    ...board,
    arrows: board.arrows.filter((arrow) => arrow.id !== arrowId),
  };
}

/** The arrow end a board node stands for: a card or a group. */
export function endOf(board: Board, nodeId: string): ArrowEnd {
  return board.groups.some((group) => group.id === nodeId)
    ? { cardId: null, groupId: nodeId }
    : { cardId: nodeId, groupId: null };
}

// --- Drawing arrows ---------------------------------------------------------

export interface Rect extends Point, Size {}

/** Where the line from a box's center toward `toward` leaves the box. */
function boxExit(box: Rect, toward: Point): Point {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const scale = Math.min(
    dx === 0 ? Infinity : box.width / 2 / Math.abs(dx),
    dy === 0 ? Infinity : box.height / 2 / Math.abs(dy),
  );
  return { x: cx + dx * scale, y: cy + dy * scale };
}

// --- Curves (spec 38, shared with the free maps since spec 62) -------------

/** How much a relation with no bend of its own curves, as a share of its length. */
export const DEFAULT_BEND_RATIO = 0.12;
/** How far apart relations sharing both ends curve. */
export const PARALLEL_BEND = 40;
/** The farthest a curve may bend from its straight line (the backend refuses more). */
export const MAX_BEND = 5000;

/**
 * A relation's curve from `from` to `to`: a quadratic one pulled toward
 * `control`, or, with `control2`, a cubic one that leaves `from` toward
 * `control` and arrives at `to` from `control2` (ticket #500: a relation
 * with an end fixed to a side).
 */
export interface Curve {
  from: Point;
  control: Point;
  to: Point;
  control2?: Point;
}

/** The curve from `from` to `to` whose middle sits `bend` to the side of the line (see `offsetFromLine`). */
export function linkCurve(from: Point, to: Point, bend: number): Curve {
  // A quadratic curve's middle is halfway between the line's and the control point.
  return { from, control: pointBeside(from, to, 0.5, bend * 2), to };
}

/** The point a fraction `t` along the curve. */
export function pointOnCurve(curve: Curve, t: number): Point {
  const a = pointAlong(curve.from, curve.control, t);
  if (curve.control2) {
    const middle = pointAlong(curve.control, curve.control2, t);
    const c = pointAlong(curve.control2, curve.to, t);
    return pointAlong(pointAlong(a, middle, t), pointAlong(middle, c, t), t);
  }
  const b = pointAlong(curve.control, curve.to, t);
  return pointAlong(a, b, t);
}

/** The SVG path of a curve. */
export function curvePath(curve: Curve): string {
  const { from, control, control2, to } = curve;
  const point = (p: Point) => `${round2(p.x)},${round2(p.y)}`;
  return control2
    ? `M ${point(from)} C ${point(control)} ${point(control2)} ${point(to)}`
    : `M ${from.x},${from.y} Q ${control.x},${control.y} ${to.x},${to.y}`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Where a label sits: `position` along the curve, then `offset` to the side
 * of the straight line from `from` to `to` (spec 28 Decision 5 measured on
 * the curve, spec 62 Decision 5). At one of the two ends, `past` moves it
 * straight on past that end, along the same line (ticket #519; free maps
 * only).
 */
export function labelOnCurve(
  from: Point,
  to: Point,
  curve: Curve,
  position: number,
  offset: number | null,
  past: number | null = null,
): Point {
  const end = pointOnCurve(curve, position);
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  // `past` counts only at an end: 0 points back from the start, 1 on from the finish.
  const onward = position === 1 ? (past ?? 0) : position === 0 ? -(past ?? 0) : 0;
  const base = { x: end.x + ((to.x - from.x) / length) * onward, y: end.y + ((to.y - from.y) / length) * onward };
  const side = pointBeside(from, to, position, offset ?? 0);
  const straight = pointBeside(from, to, position, 0);
  return { x: base.x + side.x - straight.x, y: base.y + side.y - straight.y };
}

/**
 * How far along the curve (0 to 1) its point nearest to `p` is: sampled,
 * then refined around the best sample.
 */
export function projectOnCurve(curve: Curve, p: Point): number {
  return nearestOnCurve(curve, (at) => Math.hypot(at.x - p.x, at.y - p.y));
}

/** How far along the curve (0 to 1) its point with the smallest `distanceOf` is: sampled, then refined. */
function nearestOnCurve(curve: Curve, distanceOf: (at: Point) => number): number {
  const STEPS = 40;
  const distance = (t: number) => distanceOf(pointOnCurve(curve, t));
  let best = 0;
  for (let i = 1; i <= STEPS; i += 1) {
    if (distance(i / STEPS) < distance(best)) best = i / STEPS;
  }
  let low = Math.max(0, best - 1 / STEPS);
  let high = Math.min(1, best + 1 / STEPS);
  for (let i = 0; i < 30; i += 1) {
    const a = low + (high - low) / 3;
    const b = high - (high - low) / 3;
    if (distance(a) < distance(b)) high = b;
    else low = a;
  }
  return (low + high) / 2;
}

/**
 * Where an arrow between two cards or groups is drawn (spec 62 Decision 4):
 * the curve between their centers bent by `bend`, each end where the way
 * from its box's center toward the control point leaves the box, so the
 * arrowheads point the way the curve arrives.
 */
export function arrowCurve(source: Rect, target: Rect, bend: number): Curve {
  const sourceCenter = { x: source.x + source.width / 2, y: source.y + source.height / 2 };
  const targetCenter = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
  const { control } = linkCurve(sourceCenter, targetCenter, bend);
  return { from: boxExit(source, control), control, to: boxExit(target, control) };
}

/** The curve moved `shift` pixels to the side of the line between its ends (see `parallelShift`). */
export function shiftCurve(curve: Curve, shift: number): Curve {
  if (shift === 0) return curve;
  const { from, to } = shiftParallel(curve.from, curve.to, shift);
  const dx = from.x - curve.from.x;
  const dy = from.y - curve.from.y;
  const moved = (p: Point) => ({ x: p.x + dx, y: p.y + dy });
  return {
    from,
    control: moved(curve.control),
    to,
    ...(curve.control2 && { control2: moved(curve.control2) }),
  };
}

// --- An end fixed to a side (ticket #500) -------------------------------------

/** The sides a relation's end can be fixed to, clockwise from the top. */
export const ARROW_SIDES: ArrowSide[] = ['top', 'right', 'bottom', 'left'];

/** The way out of a box through each side. */
const SIDE_NORMALS: Record<ArrowSide, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/** The sides the two ends of a relation are fixed to; null where the board picks the point. */
export interface EndSides {
  from: ArrowSide | null;
  to: ArrowSide | null;
}

/** The sides an arrow's two ends are fixed to. */
export function arrowSides(arrow: Pick<MapArrow, 'fromSide' | 'toSide'>): EndSides {
  return { from: arrow.fromSide, to: arrow.toSide };
}

/** The middle of a side of a box: where an end fixed to that side touches it. */
export function sideMiddle(box: Rect, side: ArrowSide): Point {
  const normal = SIDE_NORMALS[side];
  return {
    x: box.x + (box.width / 2) * (1 + normal.x),
    y: box.y + (box.height / 2) * (1 + normal.y),
  };
}

/**
 * The point a relation's curve is laid out from at one end: the middle of
 * the side the end is fixed to, or the box's center for an automatic end
 * (which is then drawn from where the curve leaves the box).
 */
export function endAnchor(box: Rect, side: ArrowSide | null): Point {
  return side ? sideMiddle(box, side) : { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** How far `p` is from a box, 0 inside it. */
export function distanceToBox(box: Rect, p: Point): number {
  const dx = Math.max(box.x - p.x, 0, p.x - (box.x + box.width));
  const dy = Math.max(box.y - p.y, 0, p.y - (box.y + box.height));
  return Math.hypot(dx, dy);
}

/**
 * The side of a box an end handle dragged to `p` would be fixed to: the one
 * whose line is nearest, while `p` is within `reach` of the box; null farther
 * away, where a drop changes nothing (ticket #500 AC4).
 */
export function nearestSide(box: Rect, p: Point, reach: number): ArrowSide | null {
  if (distanceToBox(box, p) > reach) return null;
  const toSegment = (side: ArrowSide) => {
    const middle = sideMiddle(box, side);
    const normal = SIDE_NORMALS[side];
    // Half the side's length, along the side.
    const half = Math.abs(normal.x) * (box.height / 2) + Math.abs(normal.y) * (box.width / 2);
    const along = (p.x - middle.x) * -normal.y + (p.y - middle.y) * normal.x;
    const across = (p.x - middle.x) * normal.x + (p.y - middle.y) * normal.y;
    return { distance: Math.hypot(Math.max(0, Math.abs(along) - half), across), across };
  };
  // Past a corner two sides are as near as each other: the one the pointer is farther out from wins.
  let best = { side: 'top' as ArrowSide, ...toSegment('top') };
  for (const side of ARROW_SIDES) {
    const next = toSegment(side);
    const nearer = next.distance - best.distance;
    if (nearer < -1e-9 || (nearer <= 1e-9 && next.across > best.across)) best = { side, ...next };
  }
  return best.side;
}

/** The nearest and the farthest a fixed end's control point sits out from its side, in pixels. */
const SIDE_REACH = { min: 40, max: 130, share: 0.35 };
/** The least a fixed end's control point stays out from its side, however the relation is bent. */
const SIDE_MIN_OUT = 20;
/** Samples taken along a curve to see whether it runs over a box, or to measure it. */
const CURVE_SAMPLES = 24;

/**
 * How many of a curve's sampled points lie on the box of its end `end`, or
 * within 4 px of it: all but the first stretch from that end, where the
 * curve is still leaving the border it starts on.
 */
function pointsOnBox(curve: Curve, box: Rect, end: 'from' | 'to'): number {
  const STEPS = 64;
  const AIR = 4;
  let count = 0;
  for (let i = 1; i < STEPS; i += 1) {
    const t = i / STEPS;
    const leaving = (end === 'from' ? t : 1 - t) < 0.12;
    const air = leaving ? -0.5 : AIR;
    const at = pointOnCurve(curve, t);
    if (
      at.x > box.x - air &&
      at.x < box.x + box.width + air &&
      at.y > box.y - air &&
      at.y < box.y + box.height + air
    ) {
      count += 1;
    }
  }
  return count;
}

/**
 * The ways `sideCurve` tries to take a curve round the boxes of its fixed
 * ends, the gentlest first: how far each end's control point moves along its
 * side (in steps of half the side plus 24 px, positive toward the other
 * end), and how much farther out both reach.
 */
const AROUND_STEPS = [0, 1, -1, 2, -2, 3.5, -3.5];
const WAYS_ROUND = [1, 1.7]
  .flatMap((reach) => AROUND_STEPS.flatMap((from) => AROUND_STEPS.map((to) => ({ from, to, reach }))))
  .map((way) => ({ ...way, cost: Math.abs(way.from) + Math.abs(way.to) + (way.reach - 1) }))
  .sort((a, b) => a.cost - b.cost);

/**
 * The curve of a relation with at least one end fixed to a side (ticket
 * #500): a cubic one between the two anchors (`endAnchor`). A fixed end
 * leaves the middle of its side going outward, its control point 40 to 130
 * px out (35% of the way between the anchors); an automatic end aims a
 * third of the way toward the other and is drawn from where that way leaves
 * its box, as on `arrowCurve`. `bend` moves both control points to the side,
 * by 4/3 of itself: the curve's middle then sits `bend` to the right of
 * where it would be unbent, and the point at `t` `4t(1 - t)` times that, the
 * same share as on the automatic curve (`bendThroughAt`).
 *
 * A fixed end never runs through its own card or group: when the other end
 * is behind its side, its control point also moves along the side, and
 * farther out, the least it takes for the curve to go round the box
 * (`WAYS_ROUND`). Only boxes lying on each other leave no way round: the
 * curve then runs over as little of them as it can.
 */
export function sideCurve(source: Rect, target: Rect, bend: number, sides: EndSides): Curve {
  const a = endAnchor(source, sides.from);
  const b = endAnchor(target, sides.to);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const reach = Math.max(SIDE_REACH.min, Math.min(SIDE_REACH.max, length * SIDE_REACH.share));
  const pushed = pointBeside(a, b, 0, (4 / 3) * bend);
  const push = { x: pushed.x - a.x, y: pushed.y - a.y };

  const controlOf = (
    anchor: Point,
    other: Point,
    box: Rect,
    side: ArrowSide | null,
    around: number,
    farther: number,
  ): Point => {
    if (!side) {
      return { x: anchor.x + (other.x - anchor.x) / 3 + push.x, y: anchor.y + (other.y - anchor.y) / 3 + push.y };
    }
    const normal = SIDE_NORMALS[side];
    // Along the side, toward the other end (and the bend).
    const toward = (other.x - anchor.x + push.x) * -normal.y + (other.y - anchor.y + push.y) * normal.x;
    const half = Math.abs(normal.x) * (box.height / 2) + Math.abs(normal.y) * (box.width / 2);
    const along = around * (toward < 0 ? -1 : 1) * (half + 24);
    const offset = {
      x: normal.x * reach * farther + push.x - normal.y * along,
      y: normal.y * reach * farther + push.y + normal.x * along,
    };
    // However it is bent, the curve leaves its side going outward.
    const out = offset.x * normal.x + offset.y * normal.y;
    const more = Math.max(0, SIDE_MIN_OUT - out);
    return { x: anchor.x + offset.x + normal.x * more, y: anchor.y + offset.y + normal.y * more };
  };

  let best: { curve: Curve; over: number } | null = null;
  for (const way of WAYS_ROUND) {
    // An automatic end has nothing to go round.
    if ((!sides.from && way.from !== 0) || (!sides.to && way.to !== 0)) continue;
    const control = controlOf(a, b, source, sides.from, way.from, way.reach);
    const control2 = controlOf(b, a, target, sides.to, way.to, way.reach);
    const curve: Curve = {
      from: sides.from ? a : boxExit(source, control),
      control,
      control2,
      to: sides.to ? b : boxExit(target, control2),
    };
    const over =
      (sides.from ? pointsOnBox(curve, source, 'from') : 0) + (sides.to ? pointsOnBox(curve, target, 'to') : 0);
    if (over === 0) return curve;
    if (best === null || over < best.over) best = { curve, over };
  }
  return best!.curve;
}

/**
 * The curve a relation is drawn on between the boxes of its two ends, bent
 * by `bend`: the automatic one (`arrowCurve`, unchanged for a relation with
 * no fixed end) or the one from its fixed sides (`sideCurve`).
 */
export function relationCurve(source: Rect, target: Rect, bend: number, sides: EndSides): Curve {
  return sides.from || sides.to ? sideCurve(source, target, bend, sides) : arrowCurve(source, target, bend);
}

/**
 * How far a relation with no bend of its own bends: its slot of the fan
 * (`fanBend`). With a fixed end the sides already shape the curve, so only
 * the slots past the first bend, 40 px apart, and several relations between
 * the same two cards still fan out (ticket #500 AC5).
 */
export function autoBend(fan: { slot: number; side: 1 | -1 }, length: number, sides: EndSides): number {
  return sides.from || sides.to ? fan.side * fan.slot * PARALLEL_BEND : fanBend(fan, length);
}

/**
 * How far along the curve (0 to 1) the point `distance` from one of its
 * ends is, measured along the curve; never past the middle. Where an end
 * handle sits (ticket #500).
 */
export function curveSpotFrom(curve: Curve, end: 'from' | 'to', distance: number): number {
  const STEPS = CURVE_SAMPLES * 2;
  const at = (i: number) => pointOnCurve(curve, end === 'from' ? i / STEPS : 1 - i / STEPS);
  let walked = 0;
  let before = at(0);
  for (let i = 1; i <= STEPS / 2; i += 1) {
    const here = at(i);
    const step = Math.hypot(here.x - before.x, here.y - before.y);
    if (walked + step >= distance) {
      const reached = (i - 1 + (step === 0 ? 0 : (distance - walked) / step)) / STEPS;
      return end === 'from' ? reached : 1 - reached;
    }
    walked += step;
    before = here;
  }
  return 0.5;
}

/**
 * Which curve of the fan between two cards an arrow takes (spec 62
 * Decisions 2 and 3): every arrow joining the same two ends, in either
 * direction, takes its own slot in the order they were added, except the
 * plain lines, which share one slot as the lanes of one bundle. `side` is
 * 1 to bend to the right of the arrow's own way (see `offsetFromLine`), -1
 * to the left; a bundle's lines all bend the same way on screen, whichever
 * end each was drawn from.
 */
export function arrowFan(arrows: MapArrow[], arrow: MapArrow): { slot: number; side: 1 | -1 } {
  const a = endId(arrow.from);
  const b = endId(arrow.to);
  const pair = arrows.filter((other) => {
    const x = endId(other.from);
    const y = endId(other.to);
    return (x === a && y === b) || (x === b && y === a);
  });
  // An arrow with a bend of its own (spec 67), or a bundle whose lines have
  // one, leaves the fan: the others close up.
  const bentLines = pair.some((other) => other.direction === 'none' && other.bend !== null);
  const units: string[] = [];
  for (const other of pair) {
    if (other.direction === 'none' ? bentLines : other.bend !== null) continue;
    const unit = other.direction === 'none' ? 'lines' : other.id;
    if (!units.includes(unit)) units.push(unit);
  }
  const plain = arrow.direction === 'none';
  return {
    slot: units.indexOf(plain ? 'lines' : arrow.id),
    side: plain && a > b ? -1 : 1,
  };
}

/**
 * The bend an arrow was given by hand (spec 67), or null for the automatic
 * curve. The lines of a bundle share one: the first line that has one sets it.
 * Stored in the frame of `arrowFan`'s `side`: an arrow bends `side * bend` to
 * the right of its own way.
 */
export function ownBend(arrows: MapArrow[], arrow: MapArrow): number | null {
  if (arrow.bend !== null || arrow.direction !== 'none') return arrow.bend;
  const a = endId(arrow.from);
  const b = endId(arrow.to);
  const mate = arrows.find((other) => {
    if (other.direction !== 'none' || other.bend === null) return false;
    const x = endId(other.from);
    const y = endId(other.to);
    return (x === a && y === b) || (x === b && y === a);
  });
  return mate ? mate.bend : null;
}

/**
 * Gives an arrow the bend `bend` (how far, in its own way, its curve's
 * middle sits to the right of the line between its ends), or null for the
 * automatic curve again. The lines of a bundle all take it (spec 67
 * Decision 5), stored on the bundle's canonical side.
 */
export function setArrowBend(board: Board, arrowId: string, bend: number | null): Board {
  const arrow = board.arrows.find((candidate) => candidate.id === arrowId);
  if (!arrow) return board;
  const a = endId(arrow.from);
  const b = endId(arrow.to);
  const plain = arrow.direction === 'none';
  const stored =
    bend === null ? null : Math.max(-MAX_BEND, Math.min(MAX_BEND, bend)) * (plain && a > b ? -1 : 1);
  return {
    ...board,
    arrows: board.arrows.map((other) => {
      if (other.id === arrowId) return { ...other, bend: stored };
      if (!plain || other.direction !== 'none') return other;
      const x = endId(other.from);
      const y = endId(other.to);
      return (x === a && y === b) || (x === b && y === a) ? { ...other, bend: stored } : other;
    }),
  };
}

/**
 * The bend that puts a curve's middle at `p`, dragged by its handle: how far
 * `p` is to the side of the straight line, rounded and within the limit.
 */
export function bendThrough(from: Point, to: Point, p: Point): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return 0;
  const offset = ((p.x - from.x) * -dy + (p.y - from.y) * dx) / length;
  return Math.max(-MAX_BEND, Math.min(MAX_BEND, Math.round(offset)));
}

/**
 * The bend that puts the point `t` along a curve at `p` (ticket #499: the bend
 * handle leaves the middle when a label or the Master-only mark sits there).
 * A curve's point at `t` is `4t(1 - t)` times its bend to the side of the
 * straight line, plus the `shift` of a line in a bundle (see `parallelShift`).
 * Rounded and within the limit, like `bendThrough`, which is this at 0.5.
 */
export function bendThroughAt(from: Point, to: Point, p: Point, t: number, shift = 0): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return 0;
  const offset = ((p.x - from.x) * -dy + (p.y - from.y) * dx) / length;
  const share = 4 * t * (1 - t);
  if (share <= 0) return 0;
  return Math.max(-MAX_BEND, Math.min(MAX_BEND, Math.round((offset - shift) / share)));
}

// --- A relation's look (ticket #499) -----------------------------------------

/** The longest label a free map's arrow takes (the backend's limit; 60 until ticket #500). */
export const MAX_ARROW_LABEL_LENGTH = 120;
/** The longest label a geographic map's link takes (the backend's limit). */
export const MAX_LINK_LABEL_LENGTH = 60;

/** The line styles a relation takes, in the order they are offered. */
export const LINE_STYLES: LineStyle[] = ['solid', 'dashed', 'dotted'];
/** The arrowhead shapes, in the order they are offered. */
export const ARROW_HEADS: ArrowHead[] = ['filled', 'open', 'dot'];

/** How thick every relation is drawn, in pixels (thickness is not a choice). */
export const ARROW_STROKE = 2;
/** How long an arrowhead is, in pixels. */
export const HEAD_LENGTH = 15;
/** The radius of a dot arrowhead, in pixels. */
export const HEAD_DOT_RADIUS = 5.5;

/**
 * How much of the line an arrowhead hides at its end, in pixels: the line
 * stops inside a filled arrow so its round cap doesn't blunt the tip, and
 * runs to the tip of an open arrow and under a dot.
 */
export function headCover(head: ArrowHead | null): number {
  return head === 'filled' ? 6 : 0;
}

/**
 * The SVG dash pattern of a line style, for a 2 px line with round caps:
 * none when solid, 9 px dashes 6 px apart, or round dots every 6.5 px (a
 * dash of almost nothing, which the round caps turn into a dot).
 */
export function lineDash(style: LineStyle): string | undefined {
  if (style === 'dashed') return '9 6';
  if (style === 'dotted') return '0.1 6.5';
  return undefined;
}

/**
 * The arrowheads an arrow draws: the one at `to` unless it is a plain line,
 * the one at `from` only when it goes both ways (spec 28 Decision 5); each
 * in the shape chosen for that end.
 */
export function arrowHeads(
  arrow: Pick<MapArrow, 'direction' | 'head' | 'reverseHead'>,
): { to: ArrowHead | null; from: ArrowHead | null } {
  return {
    to: arrow.direction === 'none' ? null : arrow.head,
    from: arrow.direction === 'both' ? arrow.reverseHead : null,
  };
}

/** The way a curve arrives at one of its ends, in degrees (0 pointing right, 90 down). */
export function headAngle(curve: Curve, end: 'from' | 'to'): number {
  const at = curve[end];
  const control = end === 'to' ? (curve.control2 ?? curve.control) : curve.control;
  // A straight line's control point may sit on an end: then the other end says the way.
  const before = at.x === control.x && at.y === control.y ? curve[end === 'to' ? 'from' : 'to'] : control;
  return (Math.atan2(at.y - before.y, at.x - before.x) * 180) / Math.PI;
}

/**
 * The curve cut short by about `fromBy` pixels at its start and `toBy` at
 * its end, so a line stops inside a filled arrowhead instead of blunting its
 * tip. Never more than a quarter of the curve at either end.
 */
export function trimCurve(curve: Curve, fromBy: number, toBy: number): Curve {
  const { from, control, control2, to } = curve;
  // A quadratic curve leaves an end at twice the distance to its control point per unit of `t`,
  // a cubic one at three times.
  const share = (by: number, speed: number) => (by > 0 && speed > 0 ? Math.min(0.25, by / speed) : 0);
  if (control2) {
    const start = share(fromBy, 3 * Math.hypot(control.x - from.x, control.y - from.y));
    const end = 1 - share(toBy, 3 * Math.hypot(to.x - control2.x, to.y - control2.y));
    if (start === 0 && end === 1) return curve;
    // The part of a cubic curve between two of its points (its blossom).
    const blossom = (u: number, v: number, w: number) => {
      const first = [pointAlong(from, control, u), pointAlong(control, control2, u), pointAlong(control2, to, u)];
      const second = [pointAlong(first[0], first[1], v), pointAlong(first[1], first[2], v)];
      return pointAlong(second[0], second[1], w);
    };
    return {
      from: pointOnCurve(curve, start),
      control: blossom(start, start, end),
      control2: blossom(start, end, end),
      to: pointOnCurve(curve, end),
    };
  }
  const start = share(fromBy, 2 * Math.hypot(control.x - from.x, control.y - from.y));
  const end = 1 - share(toBy, 2 * Math.hypot(to.x - control.x, to.y - control.y));
  if (start === 0 && end === 1) return curve;
  return {
    from: pointOnCurve(curve, start),
    control: pointAlong(pointAlong(from, control, start), pointAlong(control, to, start), end),
    to: pointOnCurve(curve, end),
  };
}

/** The square of side `size` centered on `at`. */
export function squareAt(at: Point, size: number): Rect {
  return { x: at.x - size / 2, y: at.y - size / 2, width: size, height: size };
}

/**
 * How far along the curve something `clearance` pixels wide either way finds
 * room, starting from the middle and stepping toward the end (`toward` 1)
 * or the start (-1) while it would touch one of `taken`. The Master-only
 * mark steps toward the start, the bend handle toward the end (ticket #499).
 * Never past a tenth of the curve from an end: with no room at all, there.
 */
export function clearSpot(curve: Curve, taken: Rect[], clearance: number, toward: 1 | -1): number {
  const STEP = 0.01;
  const touches = (at: Point) =>
    taken.some(
      (rect) =>
        at.x > rect.x - clearance &&
        at.x < rect.x + rect.width + clearance &&
        at.y > rect.y - clearance &&
        at.y < rect.y + rect.height + clearance,
    );
  let t = 0.5;
  for (let i = 0; i < 40 && touches(pointOnCurve(curve, t)); i += 1) t = 0.5 + toward * STEP * (i + 1);
  return Math.round(t * 100) / 100;
}

/** How far an arrow of `length` in `fan` bends (see `linkCurve`). */
export function fanBend(fan: { slot: number; side: 1 | -1 }, length: number): number {
  return fan.side * (length * DEFAULT_BEND_RATIO + fan.slot * PARALLEL_BEND);
}

/** Pixels between two parallel lines drawn side by side. */
export const PARALLEL_GAP = 7;

/**
 * How far to the side of the straight line between two ends an arrow is
 * drawn. Plain lines (direction `none`) joining the same two ends sit side
 * by side, in the order they were added, centered on the straight line, so a
 * metro-style map can show several relations between two cards. Other arrows
 * (and a lone line) are not shifted. The sign is relative to the arrow's
 * own direction, so a line drawn the other way round still lands on its own
 * lane of the same bundle.
 */
export function parallelShift(arrows: MapArrow[], arrow: MapArrow): number {
  if (arrow.direction !== 'none') return 0;
  const a = endId(arrow.from);
  const b = endId(arrow.to);
  const bundle = arrows.filter((other) => {
    if (other.direction !== 'none') return false;
    const x = endId(other.from);
    const y = endId(other.to);
    return (x === a && y === b) || (x === b && y === a);
  });
  if (bundle.length < 2) return 0;
  const lane = bundle.findIndex((other) => other.id === arrow.id);
  return (lane - (bundle.length - 1) / 2) * PARALLEL_GAP * (a < b ? 1 : -1);
}

/** `from` and `to` both moved `shift` pixels to the side of the line between them. */
export function shiftParallel(from: Point, to: Point, shift: number): { from: Point; to: Point } {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const dx = (-(to.y - from.y) / length) * shift;
  const dy = ((to.x - from.x) / length) * shift;
  return { from: { x: from.x + dx, y: from.y + dy }, to: { x: to.x + dx, y: to.y + dy } };
}

/** The point a fraction `t` of the way from `from` to `to`. */
export function pointAlong(from: Point, to: Point, t: number): Point {
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
}

/** The widest a relation's label is drawn before its text wraps, in pixels (ticket #500). */
export const LABEL_MAX_WIDTH = 200;
/** A label's line height (ticket #500). */
export const LABEL_LINE_HEIGHT = 1.35;
/** How wide the sign of the card a label is towards is, beside the label's text (ticket #529). */
export const LABEL_SIGN_WIDTH = 18;
/** The gap between a dragged label and its relation past which a leader line joins them, in pixels. */
export const LEADER_GAP = 16;

/** What `labelSize` counts with: a character's rough width, the box's padding and border, a line's height. */
const LABEL_CHAR = 7;
const LABEL_EDGE = 14;
const LABEL_LINE = 17;

/**
 * Roughly how many lines a label's text takes once wrapped at
 * `LABEL_MAX_WIDTH`: its words fill each line in turn, and a word longer
 * than a line is cut.
 */
export function labelLines(text: string): number {
  const perLine = Math.floor((LABEL_MAX_WIDTH - LABEL_EDGE) / LABEL_CHAR);
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/)) {
    let length = word.length;
    if (used > 0 && used + 1 + length > perLine) {
      lines += 1;
      used = 0;
    }
    while (length > perLine) {
      lines += 1;
      length -= perLine;
    }
    used += (used > 0 ? 1 : 0) + length;
  }
  return lines;
}

/**
 * Rough size of an arrow label's box, from its text (the xs font, 1px
 * border, 6px padding): as wide as its text up to `LABEL_MAX_WIDTH`, then
 * one more line for each wrap (ticket #500).
 */
export function labelSize(text: string): { width: number; height: number } {
  const lines = labelLines(text);
  return {
    width: lines > 1 ? LABEL_MAX_WIDTH : text.length * LABEL_CHAR + LABEL_EDGE,
    height: 24 + (lines - 1) * LABEL_LINE,
  };
}

/** The way a curve goes at the point `t` along it, in degrees (0 pointing right, 90 down). */
export function curveAngleAt(curve: Curve, t: number): number {
  const STEP = 0.01;
  const before = pointOnCurve(curve, Math.max(0, t - STEP));
  const after = pointOnCurve(curve, Math.min(1, t + STEP));
  return (Math.atan2(after.y - before.y, after.x - before.x) * 180) / Math.PI;
}

/**
 * The angle a text along a line going `degrees` is turned by, so that it
 * reads left to right and is never upside down (ticket #500 AC9): the
 * line's own angle, or the opposite one, between -90 (reading upward) and
 * 90 degrees.
 */
export function readableAngle(degrees: number): number {
  // From -90 (a line going straight up or down reads upward either way) to just under 90.
  return ((((degrees + 90) % 180) + 180) % 180) - 90;
}

/** The size of the upright box around a box of `size` turned by `degrees`. */
export function turnedSize(size: Size, degrees: number): Size {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  return { width: size.width * cos + size.height * sin, height: size.width * sin + size.height * cos };
}

/**
 * The leader line of a label dragged away from its relation (ticket #500):
 * from the point of the curve nearest to the label's box (of `size`,
 * centered on `center` and turned by `degrees`) to the nearest point of that
 * box, when the gap between them is more than `LEADER_GAP`; null for a label
 * on or next to its relation. The line is drawn on to `aim`, the middle of
 * the words, which is not the box's where the label has a sign (ticket #529).
 */
export function labelLeader(
  curve: Curve,
  center: Point,
  size: Size,
  degrees = 0,
  aim = center,
): { from: Point; to: Point } | null {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // A point as the turned box sees it, and the box's point nearest to it.
  const nearestOnBox = (p: Point) => {
    const dx = p.x - center.x;
    const dy = p.y - center.y;
    const local = { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
    const on = {
      x: Math.max(-size.width / 2, Math.min(size.width / 2, local.x)),
      y: Math.max(-size.height / 2, Math.min(size.height / 2, local.y)),
    };
    return {
      gap: Math.hypot(local.x - on.x, local.y - on.y),
      at: { x: center.x + on.x * cos - on.y * sin, y: center.y + on.x * sin + on.y * cos },
    };
  };
  // Among the points of the curve as near to the box, the one nearest to `aim`: the line goes straight in.
  const from = pointOnCurve(
    curve,
    nearestOnCurve(curve, (at) => nearestOnBox(at).gap + Math.hypot(at.x - aim.x, at.y - aim.y) / 1000),
  );
  const { gap, at } = nearestOnBox(from);
  return gap > LEADER_GAP ? { from, to: at } : null;
}

/** Whether two rectangles come within `gap` pixels of each other (or overlap). */
export function overlaps(a: Rect, b: Rect, gap: number): boolean {
  return (
    a.x < b.x + b.width + gap &&
    b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap &&
    b.y < a.y + a.height + gap
  );
}

/**
 * How far along the line from `from` to `to` the point `p` falls, as a
 * fraction from 0 to 1 (a point past an end counts as that end).
 */
export function projectOnLine(from: Point, to: Point, p: Point): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return 0.5;
  const t = ((p.x - from.x) * dx + (p.y - from.y) * dy) / lengthSquared;
  return Math.min(1, Math.max(0, t));
}

/** The farthest a label may be dragged from its relation, in board pixels (the backend refuses more). */
export const MAX_LABEL_OFFSET = 2000;
/** The farthest past an end of its relation a label may be dragged, in board pixels (the backend refuses more). */
export const MAX_LABEL_PAST = 2000;

/**
 * How far, in the same units as the points, `p` is to the side of the line
 * from `from` to `to`: positive on the right of the way from `from` to `to`
 * (on screen, where y grows downward), negative on the left, 0 on the line;
 * never more than `MAX_LABEL_OFFSET` either way.
 */
export function offsetFromLine(from: Point, to: Point, p: Point): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return 0;
  const offset = ((p.x - from.x) * -dy + (p.y - from.y) * dx) / length;
  return Math.max(-MAX_LABEL_OFFSET, Math.min(MAX_LABEL_OFFSET, offset));
}

/**
 * How far `p` is to the side of the point `t` along the curve, across the
 * straight line between the curve's ends: the offset `labelOnCurve` takes
 * to put a label back at `p`, within `MAX_LABEL_OFFSET` either way.
 */
export function offsetFromCurve(curve: Curve, t: number, p: Point): number {
  const { from, to } = curve;
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length === 0) return 0;
  const base = pointOnCurve(curve, t);
  const offset = ((p.x - base.x) * -(to.y - from.y) + (p.y - base.y) * (to.x - from.x)) / length;
  return Math.max(-MAX_LABEL_OFFSET, Math.min(MAX_LABEL_OFFSET, offset));
}

/** How far along the line, in board pixels, a point of the curve may be from a dropped label and still be level with it. */
const LEVEL = 0.5;

/**
 * The place saved for a label dropped at `p` (ticket #506): the point of the
 * curve level with `p` along the line between the curve's ends, and the
 * offset across that line, so `labelOnCurve` puts the label back at `p`. The
 * curve's nearest point (`projectOnCurve`) is level with `p` only on a
 * straight relation: from it, a label dropped far from a bent one landed
 * tens of pixels away. Past an end of the relation no point is level with
 * `p`: the place is then that end and how far `past` it `p` is along the same
 * line (ticket #519), null anywhere else. Rounded as it is saved.
 */
export function labelSpotAt(curve: Curve, p: Point): { position: number; offset: number; past: number | null } {
  const { from, to } = curve;
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const along = (at: Point) => ((at.x - p.x) * (to.x - from.x) + (at.y - p.y) * (to.y - from.y)) / length;
  // A curve that turns back on itself is level with `p` more than once: the nearer point then wins.
  const t = nearestOnCurve(curve, (at) => Math.abs(along(at)) + Math.hypot(at.x - p.x, at.y - p.y) / 1000);
  if (Math.abs(along(pointOnCurve(curve, t))) > LEVEL) {
    // Before the start the start is ahead of `p`, past the finish the finish is behind it.
    const before = along(from);
    const after = -along(to);
    const past = Math.max(before, after);
    // Not past either: a very bent short relation, whose level point is much farther than its end.
    if (past > 0) {
      const end = before > after ? 0 : 1;
      return {
        position: end,
        offset: Math.round(offsetFromCurve(curve, end, p)),
        past: Math.min(MAX_LABEL_PAST, Math.round(past)),
      };
    }
  }
  const position = Math.round(t * 1000) / 1000;
  return { position, offset: Math.round(offsetFromCurve(curve, position, p)), past: null };
}

/** The point `offset` to the side of the way `t` along the line (see `offsetFromLine`). */
export function pointBeside(from: Point, to: Point, t: number, offset: number): Point {
  const along = pointAlong(from, to, t);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length === 0) return along;
  return { x: along.x + (-(to.y - from.y) / length) * offset, y: along.y + ((to.x - from.x) / length) * offset };
}

/**
 * Where an arrow's label (its center) goes: the point of the line closest to
 * `preferred` (a fraction of the way from `from` to `to`) where the label's
 * box clears every rectangle in `avoid` (the cards the arrow joins, and the
 * labels already placed), so a card never covers it. When nowhere along the
 * line is clear (a short arrow between cards), the label moves sideways, to
 * the right or the left, the least it takes to clear them, still beside the
 * arrow. The label's center never leaves `within` (the area the two cards
 * span), so it is never thrown past a card to the far side. When even that
 * finds no room, it stays at `preferred`. With `control`, "the line" is
 * the curve from `from` to `to` through it (spec 62 Decision 5), a cubic
 * one with `control2` (ticket #500). `size` is the label's box, centered on
 * the place, or what gives the box at a place (ticket #529: a sign is on one
 * side of the text). A label with a sign, which must be seen, has one more
 * chance before `preferred`: above or below the line, the least it takes,
 * also just past the cards' area.
 */
export function placeLabel(
  from: Point,
  to: Point,
  preferred: number,
  size: Size | ((at: Point) => Rect),
  avoid: Rect[],
  within: Rect,
  control?: Point,
  control2?: Point,
): Point {
  // Along the curve through `control` when there is one (spec 62), else the line.
  const along = (t: number) =>
    control ? pointOnCurve({ from, control, to, control2 }, t) : pointAlong(from, to, t);
  const STEPS = 50;
  const GAP = 6;
  const SHIFT_STEP = 8;
  const MAX_SHIFT = 400;
  const boxAt = (at: Point): Rect =>
    typeof size === 'function' ? size(at) : { x: at.x - size.width / 2, y: at.y - size.height / 2, ...size };
  const clearAt = (at: Point, upDown: boolean): boolean => {
    if (at.x < within.x || at.x > within.x + within.width) return false;
    if (!upDown && (at.y < within.y || at.y > within.y + within.height)) return false;
    const box = boxAt(at);
    return !avoid.some((rect) => overlaps(box, rect, GAP));
  };
  for (const upDown of typeof size === 'function' ? [false, true] : [false]) {
    for (let shift = 0; shift <= MAX_SHIFT; shift += SHIFT_STEP) {
      for (const by of shift === 0 ? [0] : [shift, -shift]) {
        const spot = (t: number) => {
          const at = along(t);
          return upDown ? { x: at.x, y: at.y + by } : { x: at.x + by, y: at.y };
        };
        let best: number | null = null;
        for (let i = 0; i <= STEPS; i += 1) {
          const t = i / STEPS;
          if (best !== null && Math.abs(t - preferred) >= Math.abs(best - preferred)) continue;
          if (clearAt(spot(t), upDown)) best = t;
        }
        if (best !== null) return spot(best);
      }
    }
  }
  return along(preferred);
}

/**
 * The image a card shows from its Document's `images` (favorite first): the
 * one chosen for it, else the favorite. Undefined when there are none.
 */
export function cardImage(images: StoredImage[], imageId: string | null): StoredImage | undefined {
  return images.find((image) => image.id === imageId) ?? leadImage(images);
}

/** What a Document card needs from a Document of the Room's list. */
export function toMapDocument(document: Document): MapDocument {
  return {
    id: document.id,
    name: document.name,
    subtitle: document.subtitle,
    image: leadImage(document.images) ?? null,
    tagIds: document.tagIds,
  };
}
