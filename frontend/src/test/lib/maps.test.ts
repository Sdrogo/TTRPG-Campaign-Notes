import { describe, expect, it, vi } from 'vitest';
import {
  ARROW_SIDES,
  dotCovered,
  type StackedNode,
  arrowSides,
  autoBend,
  curveSpotFrom,
  distanceToBox,
  endAnchor,
  nearestSide,
  relationCurve,
  sideCurve,
  sideMiddle,
  DEFAULT_CARD_SIZE,
  cleanMeanings,
  replacedMeanings,
  storeLegendFolded,
  storedLegendFolded,
  GROUP_PADDING,
  absolutePosition,
  addArrow,
  addDocumentCards,
  addTextCard,
  arrowCurve,
  arrowFan,
  bendThrough,
  ownBend,
  setArrowBend,
  fanBend,
  shiftCurve,
  linkCurve,
  pointOnCurve,
  projectOnCurve,
  offsetFromCurve,
  labelSpotAt,
  labelOnCurve,
  DEFAULT_BEND_RATIO,
  MAX_BEND,
  PARALLEL_BEND,
  cardImage,
  colorValue,
  MAP_COLORS,
  dropCard,
  endId,
  endOf,
  groupCards,
  ignoreBoardChange,
  newId,
  parallelShift,
  shiftParallel,
  labelSize,
  labelLines,
  labelLeader,
  curveAngleAt,
  readableAngle,
  turnedSize,
  LABEL_MAX_WIDTH,
  LEADER_GAP,
  MAX_ARROW_LABEL_LENGTH,
  MAX_LINK_LABEL_LENGTH,
  placeLabel,
  offsetFromLine,
  pointBeside,
  projectOnLine,
  pointAlong,
  removeArrow,
  removeCards,
  removeGroup,
  resizeGroup,
  toBoardBody,
  toMap,
  toMapBody,
  toMapDetail,
  toMapDocument,
  updateArrow,
  updateCard,
  updateGroup,
  type RawMapDetail,
  curvePath,
  type Curve,
  type Rect,
  type Point,
} from '../../lib/maps';
import {
  ARROW_HEADS,
  LINE_STYLES,
  arrowDirectionPatch,
  arrowHeads,
  arrowLabelPatch,
  bendThroughAt,
  boardArrowCurve,
  clearSpot,
  headAngle,
  headCover,
  lineDash,
  squareAt,
  trimCurve,
} from '../../lib/maps';
import type { Board, MapArrow, MapCard, MapGroup } from '../../types/map';
import type { Document } from '../../types/document';
import { rawMap, rawMapDetail } from '../fixtures';

function card(id: string, overrides: Partial<MapCard> = {}): MapCard {
  return {
    id,
    documentId: null,
    text: id,
    groupId: null,
    caption: null,
    imageId: null,
    size: 'normal',
    masterOnly: false,
    color: 'default',
    struck: false,
    x: 0,
    y: 0,
    document: null,
    ...overrides,
  };
}

function group(id: string, overrides: Partial<MapGroup> = {}): MapGroup {
  return {
    id,
    title: null,
    color: 'default',
    struck: false,
    x: 100,
    y: 100,
    width: 200,
    height: 200,
    ...overrides,
  };
}

function arrow(id: string, from: string, to: string, overrides: Partial<MapArrow> = {}): MapArrow {
  return {
    id,
    from: { cardId: from, groupId: null },
    to: { cardId: to, groupId: null },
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
    ...overrides,
  };
}

describe('the wire shape', () => {
  it('sends the revision a board started from (spec 42)', () => {
    const board = { groups: [], cards: [], arrows: [] };
    expect(toBoardBody(board, 7)).toEqual({ base_revision: 7, groups: [], cards: [], arrows: [] });
    expect(toBoardBody(board)).not.toHaveProperty('base_revision');
  });

  it("sends the Players' switch only from the settings", () => {
    const values = { name: 'La Corte', description: '', visibility: 'room' as const, selectiveUserIds: [] };
    expect(toMapBody(values)).not.toHaveProperty('players_can_edit');
    expect(toMapBody({ ...values, playersCanEdit: false })).toMatchObject({ players_can_edit: false });
  });

  it('reads a map and its board', () => {
    expect(toMap(rawMap({ selective_user_ids: null, can_edit: false }) as never)).toEqual({
      id: 'map-1',
      roomId: 'room-1',
      name: 'La Corte',
      description: 'Chi serve chi',
      kind: 'free',
      planeWidth: null,
      planeHeight: null,
      visibility: 'room',
      selectiveUserIds: null,
      createdBy: 'user-1',
      createdAt: '2026-10-12T10:00:00Z',
      updatedAt: '2026-10-12T10:00:00Z',
      documentCount: 2,
      playersCanEdit: false,
      revision: 3,
      canEdit: false,
      canManage: true,
      areaLabels: null,
      // A map with no size of its own shows its names at the medium one (ticket #543).
      labelSize: 'medium',
    });
    expect(toMap(rawMap({ label_size: 'large' }) as never).labelSize).toBe('large');
    const detail = toMapDetail(rawMapDetail() as unknown as RawMapDetail);
    expect(detail.groups[0]).toMatchObject({
      id: 'group-1',
      title: 'Avversari',
      width: 300,
    });
    expect(detail.cards[0]).toMatchObject({
      documentId: 'doc-1',
      masterOnly: false,
      document: { name: 'Mira', subtitle: 'La Idol', image: null, tagIds: [] },
    });
    expect(detail.cards[1].document?.image).toEqual({
      id: 'image-1',
      url: 'http://signed/image-1.webp',
      smallUrl: null,
      isFavorite: false,
    });
    expect(detail.cards[2].document).toBeNull();
    expect(detail.arrows[0]).toEqual({
      id: 'arrow-1',
      from: { cardId: 'card-1', groupId: null },
      to: { cardId: 'card-2', groupId: null },
      direction: 'both',
      label: 'alleata',
      reverseLabel: 'alleato',
      labelPosition: null,
      reverseLabelPosition: null,
      labelOffset: null,
      reverseLabelOffset: null,
      labelPast: null,
      reverseLabelPast: null,
      bend: null,
      lineStyle: 'dashed',
      head: 'open',
      reverseHead: 'dot',
      fromSide: null,
      toSide: null,
      labelOrientation: 'horizontal',
      color: 'green',
      masterOnly: false,
    });
  });

  it("carries a relation's line style and arrowhead shapes both ways (ticket #499)", () => {
    const raw = rawMapDetail();
    const detail = toMapDetail(raw as unknown as RawMapDetail);
    expect(toBoardBody(detail).arrows[0]).toMatchObject({
      line_style: 'dashed',
      head: 'open',
      reverse_head: 'dot',
    });
    // A response cached before the ticket has none of the three.
    const { line_style: _style, head: _head, reverse_head: _reverse, ...old } = raw.arrows[0];
    const [plain] = toMapDetail({ ...raw, arrows: [old] } as unknown as RawMapDetail).arrows;
    expect([plain.lineStyle, plain.head, plain.reverseHead]).toEqual(['solid', 'filled', 'filled']);
    // A new relation is solid with filled arrowheads (AC7).
    const [board] = addArrow({ groups: [], cards: [], arrows: [] }, { cardId: 'a', groupId: null }, { cardId: 'b', groupId: null });
    expect(board.arrows[0]).toMatchObject({ lineStyle: 'solid', head: 'filled', reverseHead: 'filled' });
  });

  it('writes the board back without the Documents and drops a one-way reverse label', () => {
    const detail = toMapDetail(rawMapDetail() as unknown as RawMapDetail);
    const body = toBoardBody({
      ...detail,
      arrows: [...detail.arrows, arrow('arrow-2', 'card-1', 'card-3', { reverseLabel: 'stale' })],
    });
    expect(body.cards[0]).toEqual({
      id: 'card-1',
      document_id: 'doc-1',
      text: null,
      group_id: null,
      caption: null,
      image_id: null,
      size: 'normal',
      master_only: false,
      color: 'default',
      struck: false,
      x: 0,
      y: 0,
    });
    expect(body.groups[0]).toEqual(rawMapDetail().groups[0]);
    expect(body.arrows[0]).toMatchObject({
      from_end: { card_id: 'card-1', group_id: null },
      reverse_label: 'alleato',
    });
    expect(body.arrows[1].reverse_label).toBeNull();
  });

  it('keeps where a label was dragged to, and drops the place of a label that is gone', () => {
    const detail = toMapDetail({
      ...rawMapDetail(),
      arrows: [
        {
          ...rawMapDetail().arrows[0],
          label_position: 0.2,
          reverse_label_position: 0.7,
          label_offset: -30,
          reverse_label_offset: 12,
          label_past: 40,
          reverse_label_past: 7,
        },
      ],
    } as unknown as RawMapDetail);
    expect([detail.arrows[0].labelPosition, detail.arrows[0].reverseLabelPosition]).toEqual([
      0.2, 0.7,
    ]);
    const kept = toBoardBody(detail).arrows[0];
    expect([kept.label_position, kept.reverse_label_position]).toEqual([0.2, 0.7]);
    expect([detail.arrows[0].labelOffset, detail.arrows[0].reverseLabelOffset]).toEqual([-30, 12]);
    expect([kept.label_offset, kept.reverse_label_offset]).toEqual([-30, 12]);
    expect([detail.arrows[0].labelPast, detail.arrows[0].reverseLabelPast]).toEqual([40, 7]);
    expect([kept.label_past, kept.reverse_label_past]).toEqual([40, 7]);

    const cleared = toBoardBody({
      ...detail,
      arrows: [{ ...detail.arrows[0], label: null, direction: 'forward' as const }],
    }).arrows[0];
    expect([cleared.label_position, cleared.reverse_label_position]).toEqual([null, null]);
    expect([cleared.label_offset, cleared.reverse_label_offset]).toEqual([null, null]);
  });

  it('finds how far to the side of a line a point is, and puts a point there', () => {
    const from = { x: 0, y: 0 };
    const to = { x: 100, y: 0 };
    // y grows downward, so below the line is to the right of the way along it.
    expect(offsetFromLine(from, to, { x: 40, y: 25 })).toBe(25);
    expect(offsetFromLine(from, to, { x: 40, y: -10 })).toBe(-10);
    expect(offsetFromLine(from, from, { x: 5, y: 5 })).toBe(0);
    // Dragged farther than the board allows, it stops at the limit.
    expect(offsetFromLine(from, to, { x: 40, y: 99999 })).toBe(2000);
    expect(offsetFromLine(from, to, { x: 40, y: -99999 })).toBe(-2000);
    expect(pointBeside(from, to, 0.5, 25)).toEqual({ x: 50, y: 25 });
    expect(pointBeside(from, to, 0.5, -10)).toEqual({ x: 50, y: -10 });
    expect(pointBeside(from, from, 0.5, 25)).toEqual(from);
    const slanted = pointBeside({ x: 0, y: 0 }, { x: 0, y: 100 }, 0.5, 10);
    expect(slanted.x).toBeCloseTo(-10);
    expect(slanted.y).toBeCloseTo(50);
    expect(offsetFromLine({ x: 0, y: 0 }, { x: 0, y: 100 }, slanted)).toBeCloseTo(10);
  });

  it('finds how far along a line a point falls, clamped to the line', () => {
    const from = { x: 0, y: 0 };
    const to = { x: 100, y: 0 };
    expect(projectOnLine(from, to, { x: 25, y: 40 })).toBe(0.25);
    expect(projectOnLine(from, to, { x: -50, y: 0 })).toBe(0);
    expect(projectOnLine(from, to, { x: 500, y: 9 })).toBe(1);
    expect(projectOnLine(from, from, { x: 3, y: 3 })).toBe(0.5);
  });

  it('sends Selective grants only at the Selective level', () => {
    const values = {
      name: 'Corte',
      description: '',
      visibility: 'room' as const,
      selectiveUserIds: ['u'],
    };
    expect(toMapBody(values).selective_user_ids).toEqual([]);
    expect(toMapBody({ ...values, visibility: 'selective' }).selective_user_ids).toEqual(['u']);
  });

  it('sends a map kind only when the form chose one (spec 38 Decision 1)', () => {
    const values = { name: 'Shibuya', description: '', visibility: 'room' as const, selectiveUserIds: [] };
    expect(toMapBody(values)).not.toHaveProperty('kind');
    expect(toMapBody({ ...values, kind: 'geographic' }).kind).toBe('geographic');
  });

  it('keeps the image chosen for a card through a round trip', () => {
    const raw = rawMapDetail();
    raw.cards[1] = { ...raw.cards[1], image_id: 'image-2' } as unknown as (typeof raw.cards)[number];
    const detail = toMapDetail(raw as unknown as RawMapDetail);
    expect(detail.cards[1].imageId).toBe('image-2');
    expect(detail.cards[0].imageId).toBeNull();
    expect(toBoardBody(detail).cards[1].image_id).toBe('image-2');
  });

  it('shows the image chosen for a card, else the favorite, else none', () => {
    const images = [
      { id: 'a', url: 'a', isFavorite: true },
      { id: 'b', url: 'b', isFavorite: false },
    ];
    expect(cardImage(images, 'b')).toBe(images[1]);
    expect(cardImage(images, null)).toBe(images[0]);
    expect(cardImage(images, 'gone')).toBe(images[0]);
    expect(cardImage([], 'b')).toBeUndefined();
  });

  it('takes a Document card from the Room list, leading with its favorite image', () => {
    const document = {
      id: 'doc-1',
      name: 'Mira',
      subtitle: null,
      images: [
        { id: 'a', url: 'a', isFavorite: false },
        { id: 'b', url: 'b', isFavorite: true },
      ],
      tagIds: ['npc'],
    } as unknown as Document;
    expect(toMapDocument(document)).toEqual({
      id: 'doc-1',
      name: 'Mira',
      subtitle: null,
      image: { id: 'b', url: 'b', isFavorite: true },
      tagIds: ['npc'],
    });
    expect(toMapDocument({ ...document, images: [] }).image).toBeNull();
  });
});

describe('looks', () => {
  it("draws every color with the viewer's palette variable (spec 78)", () => {
    expect(colorValue('default')).toBe('var(--palette-default)');
    expect(colorValue('orange')).toBe('var(--palette-orange)');
    for (const color of MAP_COLORS) expect(colorValue(color)).toBe(`var(--palette-${color})`);
  });

  it('makes a fresh id each time', () => {
    expect(newId()).not.toBe(newId());
  });
});

describe('editing a board', () => {
  const board: Board = {
    groups: [group('g')],
    cards: [card('a'), card('b', { groupId: 'g', x: 10, y: 20 })],
    arrows: [arrow('ab', 'a', 'b'), arrow('ag', 'a', 'g', { to: { cardId: null, groupId: 'g' } })],
  };

  it('names an end and finds the end of a node', () => {
    expect(endId({ cardId: 'a', groupId: null })).toBe('a');
    expect(endId({ cardId: null, groupId: 'g' })).toBe('g');
    expect(endOf(board, 'g')).toEqual({ cardId: null, groupId: 'g' });
    expect(endOf(board, 'a')).toEqual({ cardId: 'a', groupId: null });
  });

  it('places a grouped card from its group corner', () => {
    expect(absolutePosition(board, board.cards[1])).toEqual({ x: 110, y: 120 });
    expect(absolutePosition(board, board.cards[0])).toEqual({ x: 0, y: 0 });
  });

  it('adds Documents around the center in rows of four', () => {
    const documents = Array.from({ length: 5 }, (_, index) => ({
      id: `d${index}`,
      name: `D${index}`,
      subtitle: null,
      image: null,
      tagIds: [],
    }));
    const next = addDocumentCards(board, documents, { x: 0, y: 0 });
    const added = next.cards.slice(2);
    expect(added.map((c) => c.documentId)).toEqual(['d0', 'd1', 'd2', 'd3', 'd4']);
    expect(added[0].y).toBe(added[3].y);
    expect(added[4].y).toBeGreaterThan(added[0].y);
    expect(added[4].x).toBe(added[0].x);
    expect(added[0].document?.name).toBe('D0');
  });

  it('adds a text card at the center', () => {
    const [next, id] = addTextCard(
      board,
      {
        text: 'Idee',
        size: 'title',
        color: 'gold',
        struck: false,
        masterOnly: true,
      },
      { x: 500, y: 50 },
    );
    expect(next.cards.find((c) => c.id === id)).toMatchObject({
      text: 'Idee',
      size: 'title',
      masterOnly: true,
      y: 50,
    });
  });

  it('changes and removes cards with the arrows touching them', () => {
    expect(updateCard(board, 'a', { struck: true }).cards[0].struck).toBe(true);
    const next = removeCards(board, ['b']);
    expect(next.cards.map((c) => c.id)).toEqual(['a']);
    expect(next.arrows.map((a) => a.id)).toEqual(['ag']);
  });

  it('removes a group, keeping its cards where they stand', () => {
    const next = removeGroup(board, 'g');
    expect(next.groups).toEqual([]);
    expect(next.cards[1]).toMatchObject({ groupId: null, x: 110, y: 120 });
    expect(next.cards[0]).toBe(board.cards[0]);
    expect(next.arrows.map((a) => a.id)).toEqual(['ab']);
  });

  it('changes a group', () => {
    expect(updateGroup(board, 'g', { title: 'Corte' }).groups[0].title).toBe('Corte');
    expect(updateGroup(board, 'other', { title: 'x' }).groups[0].title).toBeNull();
  });

  it('frames cards in a new group with room for its title', () => {
    const [next, groupId] = groupCards(
      { ...board, cards: [...board.cards, card('c', { x: 999 })] },
      ['a', 'b'],
      { a: { width: 100, height: 50 } },
    );
    expect(next.cards.find((c) => c.id === 'c')?.x).toBe(999);
    const created = next.groups.find((g) => g.id === groupId)!;
    expect(created.x).toBe(-GROUP_PADDING);
    expect(created.width).toBe(110 + DEFAULT_CARD_SIZE.width + 2 * GROUP_PADDING);
    expect(created.y).toBeLessThan(-GROUP_PADDING);
    const moved = next.cards.find((c) => c.id === 'b')!;
    expect(moved.groupId).toBe(groupId);
    expect(moved.x + created.x).toBe(110);
    expect(groupCards(board, ['missing'], {})).toEqual([board, null]);
  });

  it('drops a card into the group under its center, or out of it', () => {
    const into = dropCard(board, 'a', { x: 150, y: 150 }, { width: 40, height: 40 });
    expect(into.cards[0]).toMatchObject({ groupId: 'g', x: 50, y: 50 });
    const out = dropCard(board, 'b', { x: 900, y: 900 }, { width: 40, height: 40 });
    expect(out.cards[1]).toMatchObject({ groupId: null, x: 900, y: 900 });
  });

  // Ticket #503: a card's place is kept from its group's corner, which a
  // resize from the left or the top moves.
  describe('resizing a group', () => {
    const size = () => ({ width: 40, height: 40 });

    it('leaves the cards of the group where they are on the map when its corner moves', () => {
      const next = resizeGroup(board, 'g', { x: 60, y: 70, width: 240, height: 230 }, size);
      expect(next.groups[0]).toMatchObject({ x: 60, y: 70, width: 240, height: 230 });
      // The card was at (110, 120) on the map: (10, 20) from the corner at (100, 100).
      expect(next.cards[1]).toMatchObject({ groupId: 'g', x: 50, y: 50 });
      expect(absolutePosition(next, next.cards[1])).toEqual({ x: 110, y: 120 });
      expect(next.cards[0]).toBe(board.cards[0]);
      expect(next.arrows).toBe(board.arrows);
    });

    it('changes only the frame when the corner stays', () => {
      const next = resizeGroup(board, 'g', { x: 100, y: 100, width: 500, height: 90 }, size);
      expect(next.groups[0]).toMatchObject({ x: 100, y: 100, width: 500, height: 90 });
      expect(next.cards[1]).toMatchObject({ groupId: 'g', x: 10, y: 20 });
    });

    it('takes out of the group a card whose center the frame no longer holds, where it stands', () => {
      // The card's center is at (130, 140); the frame now starts right of it.
      const next = resizeGroup(board, 'g', { x: 140, y: 100, width: 160, height: 200 }, size);
      expect(next.cards[1]).toMatchObject({ groupId: null, x: 110, y: 120 });
      // Its relations are still drawn to it.
      expect(next.arrows).toBe(board.arrows);
    });

    it('gives a card left outside to the group it now stands in', () => {
      const two = { ...board, groups: [...board.groups, group('other', { x: 0, y: 0, width: 135, height: 300 })] };
      const next = resizeGroup(two, 'g', { x: 140, y: 100, width: 160, height: 200 }, size);
      expect(next.cards[1]).toMatchObject({ groupId: 'other', x: 110, y: 120 });
    });

    it('keeps a card the frame still holds, also where another group lies under it', () => {
      const two = { ...board, groups: [group('under', { x: 0, y: 0, width: 900, height: 900 }), ...board.groups] };
      const next = resizeGroup(two, 'g', { x: 90, y: 100, width: 210, height: 200 }, size);
      expect(next.cards[1]).toMatchObject({ groupId: 'g', x: 20, y: 20 });
    });
  });

  it('adds, changes and removes arrows', () => {
    const [next, id] = addArrow(board, { cardId: 'b', groupId: null }, { cardId: 'a', groupId: null });
    expect(next.arrows.find((a) => a.id === id)).toMatchObject({
      direction: 'forward',
      label: null,
    });
    expect(updateArrow(next, id, { label: 'padre di' }).arrows.find((a) => a.id === id)?.label).toBe('padre di');
    expect(removeArrow(next, id).arrows).toEqual(board.arrows);
  });
});

describe('drawing arrows', () => {
  it('joins two boxes edge to edge', () => {
    const { from, to } = arrowCurve(
      { x: 0, y: 0, width: 100, height: 50 },
      { x: 300, y: 0, width: 100, height: 50 },
      0,
    );
    expect(from).toEqual({ x: 100, y: 25 });
    expect(to).toEqual({ x: 300, y: 25 });
  });

  it('leaves through the top or bottom when the other box is straight above or below', () => {
    const { from, to } = arrowCurve(
      { x: 0, y: 0, width: 100, height: 50 },
      { x: 0, y: 200, width: 100, height: 50 },
      0,
    );
    expect(from).toEqual({ x: 50, y: 50 });
    expect(to).toEqual({ x: 50, y: 200 });
  });

  it('stays at the center of two boxes on top of each other', () => {
    const box = { x: 0, y: 0, width: 10, height: 10 };
    expect(arrowCurve(box, box, 0)).toEqual({
      from: { x: 5, y: 5 },
      control: { x: 5, y: 5 },
      to: { x: 5, y: 5 },
    });
  });

  it('finds a point along the line', () => {
    expect(pointAlong({ x: 0, y: 0 }, { x: 100, y: 40 }, 0.25)).toEqual({
      x: 25,
      y: 10,
    });
  });

  describe('labelSize', () => {
    it('grows with the text', () => {
      expect(labelSize('abc').width).toBeLessThan(labelSize('abcdefghij').width);
      expect(labelSize('abc').height).toBe(labelSize('abcdefghij').height);
    });

    it('stops at 200 px and takes one more line for each wrap (ticket #500 AC8)', () => {
      expect(labelSize('abc')).toEqual({ width: 35, height: 24 });
      // 26 characters still fit on one line.
      expect(labelLines('a'.repeat(26))).toBe(1);
      expect(labelSize('a'.repeat(26)).width).toBeLessThanOrEqual(LABEL_MAX_WIDTH);
      // Words fill each line in turn.
      const three = 'aaaaaaaaaa bbbbbbbbbb cccccccccc dddddddddd eeeeeeeeee';
      expect(labelLines(three)).toBe(3);
      expect(labelSize(three)).toEqual({ width: LABEL_MAX_WIDTH, height: 24 + 2 * 17 });
      // A word longer than a line is cut, and what is left shares its last line.
      expect(labelLines('a'.repeat(60))).toBe(3);
      expect(labelLines(`${'a'.repeat(60)} bb`)).toBe(3);
      expect(labelLines(`${'a'.repeat(60)} ${'b'.repeat(25)}`)).toBe(4);
      // The longest label a relation takes: five lines at most.
      expect(labelLines('a'.repeat(MAX_ARROW_LABEL_LENGTH))).toBe(5);
    });

    it('lets a relation of a free map take 120 characters and a link of a geographic map 60', () => {
      expect(MAX_ARROW_LABEL_LENGTH).toBe(120);
      expect(MAX_LINK_LABEL_LENGTH).toBe(60);
    });
  });

  describe('labels along the relation (ticket #500 AC9)', () => {
    const flat: Curve = { from: { x: 0, y: 0 }, control: { x: 100, y: 0 }, to: { x: 200, y: 0 } };

    it('reads the way a curve goes at a point', () => {
      expect(curveAngleAt(flat, 0.5)).toBeCloseTo(0);
      expect(curveAngleAt({ from: { x: 0, y: 0 }, control: { x: 0, y: 50 }, to: { x: 0, y: 100 } }, 0)).toBeCloseTo(90);
      // An arc that rises, then falls: flat at its top.
      const arc: Curve = { from: { x: 0, y: 0 }, control: { x: 100, y: -100 }, to: { x: 200, y: 0 } };
      expect(curveAngleAt(arc, 0.1)).toBeLessThan(0);
      expect(curveAngleAt(arc, 0.5)).toBeCloseTo(0);
      expect(curveAngleAt(arc, 1)).toBeGreaterThan(0);
    });

    it.each([
      [0, 0],
      [45, 45],
      [-45, -45],
      [135, -45],
      [-135, 45],
      [180, 0],
      [90, -90],
      [-90, -90],
      [270, -90],
    ])('never turns a text upside down: a line going %i degrees is read at %i', (line, text) => {
      expect(readableAngle(line)).toBeCloseTo(text);
    });

    it('measures the room a turned box takes', () => {
      expect(turnedSize({ width: 100, height: 20 }, 0)).toEqual({ width: 100, height: 20 });
      const upright = turnedSize({ width: 100, height: 20 }, -90);
      expect(upright.width).toBeCloseTo(20);
      expect(upright.height).toBeCloseTo(100);
      const slanted = turnedSize({ width: 100, height: 20 }, 45);
      expect(slanted.width).toBeCloseTo(120 * Math.SQRT1_2);
      expect(slanted.height).toBeCloseTo(120 * Math.SQRT1_2);
    });
  });

  describe('labelLeader (ticket #500 AC6)', () => {
    const flat: Curve = { from: { x: 0, y: 0 }, control: { x: 100, y: 0 }, to: { x: 200, y: 0 } };
    const size = { width: 40, height: 24 };

    it('joins a label farther than 16 px to the nearest point of its relation', () => {
      const leader = labelLeader(flat, { x: 100, y: 60 }, size)!;
      expect(leader.from.x).toBeCloseTo(100, 0);
      expect(leader.from.y).toBeCloseTo(0);
      // It ends on the side of the label's box that faces the relation.
      expect(leader.to.x).toBeCloseTo(100, 0);
      expect(leader.to.y).toBeCloseTo(48);
    });

    it('has none for a label on its relation or next to it: the gap is what counts, not the offset', () => {
      expect(labelLeader(flat, { x: 100, y: 0 }, size)).toBeNull();
      expect(labelLeader(flat, { x: 100, y: 20 }, size)).toBeNull();
      // 28 px from the curve to its center: exactly 16 px of gap, still none.
      expect(LEADER_GAP).toBe(16);
      expect(labelLeader(flat, { x: 100, y: 28 }, size)).toBeNull();
      expect(labelLeader(flat, { x: 100, y: 29 }, size)).not.toBeNull();
    });

    it('measures from the turned box of a label along the relation', () => {
      // Turned upright, the box reaches 20 px toward the relation instead of 12.
      const leader = labelLeader(flat, { x: 100, y: 60 }, size, -90)!;
      expect(leader.to.y).toBeCloseTo(40);
      expect(labelLeader(flat, { x: 100, y: 34 }, size, -90)).toBeNull();
      expect(labelLeader(flat, { x: 100, y: 34 }, size)).not.toBeNull();
    });

    it('reaches a label past the end of its relation from that end', () => {
      const leader = labelLeader(flat, { x: 300, y: 0 }, size)!;
      expect(leader.from.x).toBeCloseTo(200, 3);
      expect(leader.to).toEqual({ x: 280, y: 0 });
    });
  });

  describe('placeLabel', () => {
    const size = { width: 100, height: 24 };
    const everywhere = { x: -1e6, y: -1e6, width: 2e6, height: 2e6 };
    const clear = (at: { x: number; y: number }, rects: { x: number; y: number; width: number; height: number }[]) =>
      rects.every(
        (r) => at.x + 50 <= r.x || at.x - 50 >= r.x + r.width || at.y + 12 <= r.y || at.y - 12 >= r.y + r.height,
      );

    it('keeps the wanted spot when no card is in the way', () => {
      expect(placeLabel({ x: 0, y: 0 }, { x: 400, y: 0 }, 0.5, size, [], everywhere)).toEqual({ x: 200, y: 0 });
    });

    it('slides the label along the arrow until the card no longer covers it', () => {
      const card = { x: 330, y: -50, width: 100, height: 100 };
      const at = placeLabel({ x: 0, y: 0 }, { x: 330, y: 0 }, 0.9, size, [card], everywhere);
      expect(at.x).toBeLessThan(330 - 50);
      expect(clear(at, [card])).toBe(true);
    });

    it('moves sideways, off the cards, when the line is too short to clear them', () => {
      const a = { x: 0, y: -50, width: 100, height: 100 };
      const b = { x: 110, y: 40, width: 100, height: 100 };
      const span = { x: 0, y: -50, width: 210, height: 190 };
      const at = placeLabel({ x: 100, y: -30 }, { x: 110, y: 10 }, 0.5, size, [a, b], span);
      expect(clear(at, [a, b])).toBe(true);
      expect(at.x).toBeGreaterThanOrEqual(span.x);
      expect(at.x).toBeLessThanOrEqual(span.x + span.width);
      expect(at.y).toBeGreaterThanOrEqual(span.y);
      expect(at.y).toBeLessThanOrEqual(span.y + span.height);
    });

    it('never throws the label past the cards to their far side', () => {
      // Two cards side by side with no gap: no spot between them is clear, so
      // the label stays at its wanted spot instead of jumping beyond them.
      const a = { x: 0, y: -50, width: 100, height: 100 };
      const b = { x: 110, y: -50, width: 100, height: 100 };
      const span = { x: 0, y: -50, width: 210, height: 100 };
      const at = placeLabel({ x: 100, y: 0 }, { x: 110, y: 0 }, 0.5, size, [a, b], span);
      expect(at).toEqual({ x: 105, y: 0 });
    });

    it('slides along the curve when given its control point', () => {
      const card = { x: 330, y: -50, width: 100, height: 100 };
      const control = { x: 165, y: 80 };
      const at = placeLabel({ x: 0, y: 0 }, { x: 330, y: 0 }, 0.9, size, [card], everywhere, control);
      expect(clear(at, [card])).toBe(true);
      expect(at.y).toBeGreaterThan(0);
      expect(placeLabel({ x: 0, y: 0 }, { x: 400, y: 0 }, 0.5, size, [], everywhere, { x: 200, y: 100 })).toEqual({
        x: 200,
        y: 50,
      });
    });

    it('stays at the wanted spot when there is no room at all', () => {
      const wall = { x: -5000, y: -5000, width: 10000, height: 10000 };
      expect(placeLabel({ x: 0, y: 0 }, { x: 10, y: 0 }, 0.5, size, [wall], everywhere)).toEqual({ x: 5, y: 0 });
    });
  });
});

describe('parallel lines between the same two ends', () => {
  const line = (id: string, from: string, to: string, direction: MapArrow['direction'] = 'none'): MapArrow => ({
    ...addArrow({ groups: [], cards: [], arrows: [] }, { cardId: from, groupId: null }, { cardId: to, groupId: null })[0].arrows[0],
    id,
    direction,
  });

  it('spreads plain lines side by side, centered, whichever way they were drawn', () => {
    const arrows = [line('1', 'a', 'b'), line('2', 'b', 'a'), line('3', 'a', 'b')];
    const shifts = arrows.map((arrow) => parallelShift(arrows, arrow));
    expect(shifts[0]).toBeCloseTo(-7);
    expect(shifts[1]).toBeCloseTo(0);
    expect(shifts[2]).toBeCloseTo(7);
  });

  it('leaves a lone line, arrows with heads and other pairs alone', () => {
    const arrows = [line('1', 'a', 'b'), line('2', 'a', 'c'), line('3', 'a', 'b', 'forward')];
    expect(arrows.map((arrow) => parallelShift(arrows, arrow))).toEqual([0, 0, 0]);
  });

  it('moves both ends to the side of the line', () => {
    const { from, to } = shiftParallel({ x: 0, y: 0 }, { x: 100, y: 0 }, 7);
    expect(from.x).toBeCloseTo(0);
    expect(from.y).toBeCloseTo(7);
    expect(to.x).toBeCloseTo(100);
    expect(to.y).toBeCloseTo(7);
  });

  it('does not move ends that sit on the same point', () => {
    expect(shiftParallel({ x: 5, y: 5 }, { x: 5, y: 5 }, 7)).toEqual({
      from: { x: 5, y: 5 },
      to: { x: 5, y: 5 },
    });
  });
});

describe('curved arrows (spec 62)', () => {
  const arrow = (id: string, from: string, to: string, direction: MapArrow['direction'] = 'forward'): MapArrow => ({
    ...addArrow({ groups: [], cards: [], arrows: [] }, { cardId: from, groupId: null }, { cardId: to, groupId: null })[0].arrows[0],
    id,
    direction,
  });

  it('bends a lone arrow by the default share of its length, to its right', () => {
    const fan = arrowFan([arrow('1', 'a', 'b')], arrow('1', 'a', 'b'));
    expect(fan).toEqual({ slot: 0, side: 1 });
    expect(fanBend(fan, 100)).toBeCloseTo(100 * DEFAULT_BEND_RATIO);
    const curve = linkCurve({ x: 0, y: 0 }, { x: 100, y: 0 }, fanBend(fan, 100));
    expect(pointOnCurve(curve, 0.5).y).toBeCloseTo(12);
  });

  it('gives each arrow between the same two cards its own curve', () => {
    const arrows = [arrow('1', 'a', 'b'), arrow('2', 'a', 'b', 'both'), arrow('3', 'b', 'a'), arrow('4', 'a', 'c')];
    const fans = arrows.map((one) => arrowFan(arrows, one));
    expect(fans.map((fan) => fan.slot)).toEqual([0, 1, 2, 0]);
    expect(fanBend(fans[1], 100) - fanBend(fans[0], 100)).toBeCloseTo(PARALLEL_BEND);
  });

  it('bends A to B and B to A to opposite sides on screen', () => {
    const arrows = [arrow('1', 'a', 'b'), arrow('2', 'b', 'a')];
    const there = linkCurve({ x: 0, y: 0 }, { x: 100, y: 0 }, fanBend(arrowFan(arrows, arrows[0]), 100));
    const back = linkCurve({ x: 100, y: 0 }, { x: 0, y: 0 }, fanBend(arrowFan(arrows, arrows[1]), 100));
    expect(Math.sign(pointOnCurve(there, 0.5).y)).toBe(-Math.sign(pointOnCurve(back, 0.5).y));
  });

  it('keeps the plain lines of a bundle on one slot, bent the same way on screen', () => {
    const arrows = [arrow('1', 'a', 'b', 'none'), arrow('2', 'a', 'b'), arrow('3', 'b', 'a', 'none')];
    const fans = arrows.map((one) => arrowFan(arrows, one));
    expect(fans).toEqual([
      { slot: 0, side: 1 },
      { slot: 1, side: 1 },
      { slot: 0, side: -1 },
    ]);
    const one = linkCurve({ x: 0, y: 0 }, { x: 100, y: 0 }, fanBend(fans[0], 100));
    const other = linkCurve({ x: 100, y: 0 }, { x: 0, y: 0 }, fanBend(fans[2], 100));
    expect(pointOnCurve(one, 0.5).y).toBeCloseTo(pointOnCurve(other, 0.5).y);
  });

  it('leaves each box toward the control point', () => {
    const curve = arrowCurve(
      { x: 0, y: 0, width: 100, height: 50 },
      { x: 300, y: 0, width: 100, height: 50 },
      60,
    );
    expect(curve.control).toEqual({ x: 200, y: 145 });
    // Both ends leave through the bottom edge, toward the control point below.
    expect(curve.from.y).toBeCloseTo(50);
    expect(curve.to.y).toBeCloseTo(50);
  });

  it('moves a whole curve to the side for a plain line lane', () => {
    const curve = { from: { x: 0, y: 0 }, control: { x: 50, y: 20 }, to: { x: 100, y: 0 } };
    expect(shiftCurve(curve, 0)).toBe(curve);
    const moved = shiftCurve(curve, 7);
    expect(moved.from.y).toBeCloseTo(7);
    expect(moved.control.y).toBeCloseTo(27);
    expect(moved.to.y).toBeCloseTo(7);
  });

  it('finds the nearest point of a curve, and its ends past them', () => {
    const curve = { from: { x: 0, y: 0 }, control: { x: 50, y: 40 }, to: { x: 100, y: 0 } };
    expect(projectOnCurve(curve, { x: 50, y: 60 })).toBeCloseTo(0.5, 2);
    expect(projectOnCurve(curve, { x: -50, y: 0 })).toBeCloseTo(0, 2);
    expect(projectOnCurve(curve, { x: 150, y: 0 })).toBeCloseTo(1, 2);
  });

  it('puts a label back where it was dropped beside the curve', () => {
    const curve = { from: { x: 0, y: 0 }, control: { x: 50, y: 40 }, to: { x: 100, y: 0 } };
    const dropped = { x: 50, y: 50 };
    const t = projectOnCurve(curve, dropped);
    const offset = offsetFromCurve(curve, t, dropped);
    const back = labelOnCurve(curve.from, curve.to, curve, t, offset);
    expect(back.x).toBeCloseTo(50, 1);
    expect(back.y).toBeCloseTo(50, 1);
    expect(labelOnCurve(curve.from, curve.to, curve, 0.5, null)).toEqual({ x: 50, y: 20 });
  });

  // Ticket #506 finding F: 25 to 60 px from the pointer, from the curve's nearest point.
  it.each([
    ['bent', { from: { x: 0, y: 0 }, control: { x: 250, y: 300 }, to: { x: 500, y: 200 } }],
    ['bent the other way', { from: { x: 500, y: 0 }, control: { x: 200, y: -200 }, to: { x: 0, y: 100 } }],
    ['with fixed ends', { from: { x: 0, y: 0 }, control: { x: 0, y: -130 }, control2: { x: 630, y: 200 }, to: { x: 500, y: 200 } }],
  ])('puts a label dropped 200 px away from a %s relation back under the pointer (AC5)', (_, curve) => {
    for (const degrees of [60, 90, 120, 240, 270, 300]) {
      const middle = pointOnCurve(curve, 0.5);
      const angle = (degrees * Math.PI) / 180;
      const chord = Math.atan2(curve.to.y - curve.from.y, curve.to.x - curve.from.x);
      const dropped = { x: middle.x + 200 * Math.cos(chord + angle), y: middle.y + 200 * Math.sin(chord + angle) };
      const { position, offset } = labelSpotAt(curve, dropped);
      const back = labelOnCurve(curve.from, curve.to, curve, position, offset);
      expect(Math.hypot(back.x - dropped.x, back.y - dropped.y)).toBeLessThan(2);
    }
  });

  it('saves a label dropped past an end of its relation at that end, and how far past it (ticket #519)', () => {
    const curve = { from: { x: 0, y: 0 }, control: { x: 50, y: 40 }, to: { x: 100, y: 0 } };
    expect(labelSpotAt(curve, { x: 150, y: 30 })).toEqual({ position: 1, offset: 30, past: 50 });
    expect(labelSpotAt(curve, { x: -70, y: -20 })).toEqual({ position: 0, offset: -20, past: 70 });
    // No farther than what can be saved.
    expect(labelSpotAt(curve, { x: 1e6, y: 0 })).toMatchObject({ position: 1, past: 2000 });
    // Level with an end, or on a relation with no length: not past anything.
    expect(labelSpotAt(curve, { x: 100, y: 30 })).toEqual({ position: 1, offset: 30, past: null });
    const point = { x: 5, y: 5 };
    expect(labelSpotAt({ from: point, control: point, to: point }, { x: 9, y: 9 })).toMatchObject({
      offset: 0,
      past: null,
    });
  });

  // Ticket #519 AC1: a relation 150 px long, a label 200 px away past each end, straight on and diagonally.
  it.each([
    ['straight', { from: { x: 0, y: 0 }, control: { x: 75, y: 0 }, to: { x: 150, y: 0 } }],
    ['bent', { from: { x: 20, y: 10 }, control: { x: 60, y: 130 }, to: { x: 155, y: 75 } }],
    ['with fixed ends', { from: { x: 0, y: 0 }, control: { x: -80, y: 0 }, control2: { x: 150, y: -90 }, to: { x: 150, y: 0 } }],
  ])('puts a label dropped past an end of a %s relation back under the pointer', (_, curve) => {
    const chord = Math.atan2(curve.to.y - curve.from.y, curve.to.x - curve.from.x);
    for (const [end, degrees] of [['from', 180], ['from', 135], ['from', 225], ['to', 0], ['to', 45], ['to', -45]] as const) {
      const angle = chord + (degrees * Math.PI) / 180;
      const dropped = { x: curve[end].x + 200 * Math.cos(angle), y: curve[end].y + 200 * Math.sin(angle) };
      const { position, offset, past } = labelSpotAt(curve, dropped);
      expect(position).toBe(end === 'from' ? 0 : 1);
      const back = labelOnCurve(curve.from, curve.to, curve, position, offset, past);
      expect(Math.hypot(back.x - dropped.x, back.y - dropped.y)).toBeLessThan(1);
    }
  });

  it('never saves a label dropped between the ends as past one, however far the curve bends', () => {
    // Two cards 10 px apart, bent as far as it goes: the only point level with
    // the label is some 4000 px away, so an end wins while the label is not past it.
    const curve = linkCurve({ x: 0, y: 0 }, { x: 10, y: 0 }, MAX_BEND);
    const { position, offset, past } = labelSpotAt(curve, { x: 3, y: 0 });
    expect({ position, past }).toEqual({ position: 0, past: null });
    const back = labelOnCurve(curve.from, curve.to, curve, position, offset, past);
    expect(Math.hypot(back.x - 3, back.y)).toBeLessThan(4);
  });

  it('uses the way past an end only at that end, and draws a place without one as before', () => {
    const curve = { from: { x: 0, y: 0 }, control: { x: 50, y: 40 }, to: { x: 100, y: 0 } };
    const at = (position: number, past?: number | null) => labelOnCurve(curve.from, curve.to, curve, position, 10, past);
    expect(at(1, 60)).toEqual({ x: 160, y: 10 });
    expect(at(0, 60)).toEqual({ x: -60, y: 10 });
    expect(at(0.5, 60)).toEqual({ x: 50, y: 30 });
    expect([at(0), at(0.5), at(1, null)]).toEqual([{ x: 0, y: 10 }, { x: 50, y: 30 }, { x: 100, y: 10 }]);
  });

  it('measures no offset on a curve whose ends meet, and caps a far one', () => {
    const point = { x: 5, y: 5 };
    expect(offsetFromCurve({ from: point, control: point, to: point }, 0.5, { x: 9, y: 9 })).toBe(0);
    const curve = { from: { x: 0, y: 0 }, control: { x: 50, y: 0 }, to: { x: 100, y: 0 } };
    expect(offsetFromCurve(curve, 0.5, { x: 50, y: 1e6 })).toBe(2000);
    expect(offsetFromCurve(curve, 0.5, { x: 50, y: -1e6 })).toBe(-2000);
  });
});

describe('an arrow bent by hand (spec 67)', () => {
  const arrow = (id: string, from: string, to: string, direction: MapArrow['direction'] = 'forward', bend: number | null = null): MapArrow => ({
    ...addArrow({ groups: [], cards: [], arrows: [] }, { cardId: from, groupId: null }, { cardId: to, groupId: null })[0].arrows[0],
    id,
    direction,
    bend,
  });
  const boardOf = (arrows: MapArrow[]): Board => ({ groups: [], cards: [], arrows });

  it('leaves the fan, so the others close up', () => {
    const arrows = [arrow('1', 'a', 'b'), arrow('2', 'a', 'b', 'both', 30), arrow('3', 'b', 'a')];
    expect(arrows.map((one) => arrowFan(arrows, one).slot)).toEqual([0, -1, 1]);
    expect(ownBend(arrows, arrows[1])).toBe(30);
    expect(ownBend(arrows, arrows[0])).toBeNull();
  });

  it('is shared by the plain lines of a bundle, whichever way they were drawn', () => {
    const arrows = [arrow('1', 'a', 'b', 'none'), arrow('2', 'b', 'a', 'none', 25), arrow('3', 'a', 'b')];
    expect(ownBend(arrows, arrows[0])).toBe(25);
    expect(ownBend(arrows, arrows[1])).toBe(25);
    // The bundle leaves the fan as a whole; the arrow with a head takes the first slot.
    expect(arrows.map((one) => arrowFan(arrows, one).slot)).toEqual([-1, -1, 0]);
  });

  it('has no bend for a plain line whose bundle has none, nor for another pair', () => {
    const arrows = [arrow('1', 'a', 'b', 'none'), arrow('2', 'a', 'b', 'none'), arrow('3', 'a', 'c', 'none', 9)];
    expect(ownBend(arrows, arrows[0])).toBeNull();
  });

  it('is set on one arrow, in its own way, and cleared again', () => {
    const board = boardOf([arrow('1', 'a', 'b'), arrow('2', 'a', 'b')]);
    const bent = setArrowBend(board, '1', 45);
    expect(bent.arrows.map((one) => one.bend)).toEqual([45, null]);
    expect(setArrowBend(bent, '1', null).arrows.map((one) => one.bend)).toEqual([null, null]);
  });

  it('is set on every line of a bundle, on its canonical side', () => {
    const board = boardOf([
      arrow('1', 'a', 'b', 'none'),
      arrow('2', 'b', 'a', 'none'),
      arrow('3', 'a', 'b'),
      arrow('4', 'a', 'c', 'none'),
    ]);
    const bent = setArrowBend(board, '2', 45);
    // Drawn from b to a, the line bends 45 to its right: 45 to the left on the canonical way.
    expect(bent.arrows.map((one) => one.bend)).toEqual([-45, -45, null, null]);
    expect(setArrowBend(bent, '1', null).arrows.map((one) => one.bend)).toEqual([null, null, null, null]);
  });

  it('is kept within the limit, and an unknown arrow changes nothing', () => {
    const board = boardOf([arrow('1', 'a', 'b')]);
    expect(setArrowBend(board, '1', 99999).arrows[0].bend).toBe(MAX_BEND);
    expect(setArrowBend(board, '1', -99999).arrows[0].bend).toBe(-MAX_BEND);
    expect(setArrowBend(board, 'x', 5)).toBe(board);
  });

  it('is what the handle gives: how far the pointer is to the right of the way', () => {
    const from = { x: 0, y: 0 };
    const to = { x: 100, y: 0 };
    expect(bendThrough(from, to, { x: 50, y: 30.4 })).toBe(30);
    expect(bendThrough(from, to, { x: 50, y: -30 })).toBe(-30);
    expect(bendThrough(from, to, { x: 50, y: 0 })).toBe(0);
    expect(bendThrough(from, to, { x: 50, y: 99999 })).toBe(MAX_BEND);
    expect(bendThrough(from, from, { x: 5, y: 5 })).toBe(0);
  });

  it('travels with the wire shape, and a new arrow has none', () => {
    const [board] = addArrow(boardOf([]), { cardId: 'a', groupId: null }, { cardId: 'b', groupId: null });
    expect(board.arrows[0].bend).toBeNull();
    const body = toBoardBody(boardOf([{ ...board.arrows[0], bend: -12.5 }]));
    expect(body.arrows[0].bend).toBe(-12.5);
  });
});

describe('ignoreBoardChange', () => {
  it('does nothing with a read-only board', () => {
    expect(ignoreBoardChange()).toBeUndefined();
  });
});

describe('the color legend (spec 68)', () => {
  it('remembers the folded legend per map, and forgets nothing when storage is blocked', () => {
    storeLegendFolded('map-1', true);
    expect(storedLegendFolded('map-1')).toBe(true);
    expect(storedLegendFolded('map-2')).toBe(false);
    storeLegendFolded('map-1', false);
    expect(storedLegendFolded('map-1')).toBe(false);

    const blocked = () => {
      throw new Error('blocked');
    };
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    expect(storedLegendFolded('map-1')).toBe(false);
    expect(() => storeLegendFolded('map-1', true)).not.toThrow();
    get.mockRestore();
    set.mockRestore();
  });

  it('counts the meanings a preset would change', () => {
    expect(replacedMeanings({ red: 'A', green: 'B' }, { red: 'A', blue: 'C' })).toBe(1);
    expect(cleanMeanings({ red: ' A ', green: '  ' })).toEqual({ red: 'A' });
  });
});

describe("a relation's look (ticket #499)", () => {
  const curve = { from: { x: 0, y: 0 }, control: { x: 100, y: 100 }, to: { x: 200, y: 0 } };

  it('draws solid, dashed and dotted lines', () => {
    expect(LINE_STYLES).toEqual(['solid', 'dashed', 'dotted']);
    expect(ARROW_HEADS).toEqual(['filled', 'open', 'dot']);
    expect(lineDash('solid')).toBeUndefined();
    expect(lineDash('dashed')).toBe('9 6');
    expect(lineDash('dotted')).toBe('0.1 6.5');
  });

  it('gives an arrowhead to the ends the direction says, each in its own shape (AC8)', () => {
    const look = { head: 'open', reverseHead: 'dot' } as const;
    expect(arrowHeads({ ...look, direction: 'forward' })).toEqual({ to: 'open', from: null });
    expect(arrowHeads({ ...look, direction: 'both' })).toEqual({ to: 'open', from: 'dot' });
    expect(arrowHeads({ ...look, direction: 'none' })).toEqual({ to: null, from: null });
  });

  it('points each arrowhead the way the curve arrives', () => {
    expect(headAngle(curve, 'to')).toBeCloseTo(-45);
    expect(headAngle(curve, 'from')).toBeCloseTo(-135);
    // A straight line whose control point sits on an end still has a way.
    const straight = { from: { x: 0, y: 0 }, control: { x: 50, y: 0 }, to: { x: 50, y: 0 } };
    expect(headAngle(straight, 'to')).toBeCloseTo(0);
    expect(headAngle({ ...straight, control: straight.from }, 'from')).toBeCloseTo(180);
  });

  it('stops the line inside a filled arrowhead only', () => {
    expect([headCover('filled'), headCover('open'), headCover('dot'), headCover(null)]).toEqual([6, 0, 0, 0]);
    expect(trimCurve(curve, 0, 0)).toBe(curve);
    const cut = trimCurve(curve, 0, 6);
    expect(cut.from).toEqual(curve.from);
    // About 6 px short of the end, still on the curve.
    expect(Math.hypot(cut.to.x - 200, cut.to.y - 0)).toBeGreaterThan(5);
    expect(Math.hypot(cut.to.x - 200, cut.to.y - 0)).toBeLessThan(7);
    const both = trimCurve(curve, 6, 6);
    expect(both.from.x).toBeGreaterThan(3);
    expect(both.control.x).toBeCloseTo(100);
    // Never more than a quarter of a short curve, and nothing of a curve with no length.
    const short = { from: { x: 0, y: 0 }, control: { x: 2, y: 0 }, to: { x: 4, y: 0 } };
    expect(trimCurve(short, 0, 50).to.x).toBeCloseTo(3);
    const still = { from: { x: 1, y: 1 }, control: { x: 1, y: 1 }, to: { x: 1, y: 1 } };
    expect(trimCurve(still, 6, 6)).toBe(still);
  });

  it('finds room on the curve past what sits on its middle', () => {
    expect(squareAt({ x: 10, y: 10 }, 4)).toEqual({ x: 8, y: 8, width: 4, height: 4 });
    expect(clearSpot(curve, [], 10, 1)).toBe(0.5);
    // A label on the middle (100, 50): the handle goes toward the end, the mark toward the start.
    const label = { x: 80, y: 40, width: 40, height: 20 };
    const after = clearSpot(curve, [label], 5, 1);
    const before = clearSpot(curve, [label], 5, -1);
    expect(after).toBeGreaterThan(0.5);
    expect(before).toBeLessThan(0.5);
    expect(after).toBeCloseTo(1 - before);
    // Nowhere to go: it stops a tenth from the end.
    expect(clearSpot(curve, [{ x: -500, y: -500, width: 1000, height: 1000 }], 0, 1)).toBe(0.9);
  });

  it('bends a curve through the handle wherever on the curve it is picked up', () => {
    const from = { x: 0, y: 0 };
    const to = { x: 100, y: 0 };
    // At the middle it is `bendThrough`; at a quarter the curve is 3/4 of its bend away.
    expect(bendThroughAt(from, to, { x: 50, y: 30 }, 0.5)).toBe(bendThrough(from, to, { x: 50, y: 30 }));
    expect(bendThroughAt(from, to, { x: 25, y: 30 }, 0.25)).toBe(40);
    // A lane's shift is not bend.
    expect(bendThroughAt(from, to, { x: 50, y: 37 }, 0.5, 7)).toBe(30);
    expect(bendThroughAt(from, to, { x: 50, y: 99999 }, 0.5)).toBe(MAX_BEND);
    expect(bendThroughAt(from, from, { x: 5, y: 5 }, 0.5)).toBe(0);
    expect(bendThroughAt(from, to, { x: 0, y: 30 }, 0)).toBe(0);
  });

  it('removes an emptied label with its place, and the second label of an arrow no longer two-way', () => {
    expect(arrowLabelPatch('label', '  teme ')).toEqual({ label: 'teme' });
    expect(arrowLabelPatch('reverse', 'serve')).toEqual({ reverseLabel: 'serve' });
    expect(arrowLabelPatch('label', '   ')).toEqual({ label: null, labelPosition: null, labelOffset: null, labelPast: null });
    expect(arrowLabelPatch('reverse', null)).toEqual({
      reverseLabel: null,
      reverseLabelPosition: null,
      reverseLabelOffset: null,
      reverseLabelPast: null,
    });
    expect(arrowDirectionPatch('both')).toEqual({ direction: 'both' });
    expect(arrowDirectionPatch('none')).toEqual({
      direction: 'none',
      reverseLabel: null,
      reverseLabelPosition: null,
      reverseLabelOffset: null,
      reverseLabelPast: null,
    });
  });

  it('knows the curve an arrow of the board is drawn on', () => {
    const a = { x: 0, y: 0, width: 100, height: 50 };
    const b = { x: 300, y: 0, width: 100, height: 50 };
    const automatic = arrow('x', 'a', 'b');
    const bent = arrow('y', 'a', 'b', { bend: 60 });
    expect(boardArrowCurve([automatic], automatic, a, b)).toEqual(arrowCurve(a, b, 300 * DEFAULT_BEND_RATIO));
    expect(boardArrowCurve([bent], bent, a, b)).toEqual(arrowCurve(a, b, 60));
  });
});

describe('an end fixed to a side (ticket #500)', () => {
  const box = (cx: number, cy: number): Rect => ({ x: cx - 80, y: cy - 45, width: 160, height: 90 });
  const source = box(0, 0);
  const inside = (rect: Rect, p: Point) =>
    p.x > rect.x + 1 && p.x < rect.x + rect.width - 1 && p.y > rect.y + 1 && p.y < rect.y + rect.height - 1;
  const samples = (curve: Curve) => Array.from({ length: 199 }, (_, i) => pointOnCurve(curve, (i + 1) / 200));

  it('carries the two sides both ways, automatic when absent and on a new relation (AC13, AC15)', () => {
    const raw = rawMapDetail();
    const fixed = { ...raw.arrows[0], from_side: 'top', to_side: null };
    const [read] = toMapDetail({ ...raw, arrows: [fixed] } as unknown as RawMapDetail).arrows;
    expect(arrowSides(read)).toEqual({ from: 'top', to: null });
    expect(toBoardBody({ groups: [], cards: [], arrows: [{ ...read, toSide: 'left' }] }).arrows[0]).toMatchObject({
      from_side: 'top',
      to_side: 'left',
    });
    // The labels' orientation rides with them (AC9), horizontal when absent.
    const [turned] = toMapDetail({
      ...raw,
      arrows: [{ ...raw.arrows[0], label_orientation: 'along' }],
    } as unknown as RawMapDetail).arrows;
    expect(turned.labelOrientation).toBe('along');
    expect(toBoardBody({ groups: [], cards: [], arrows: [turned] }).arrows[0]).toMatchObject({
      label_orientation: 'along',
    });
    expect(read.labelOrientation).toBe('horizontal');
    expect(addArrow({ groups: [], cards: [], arrows: [] }, read.from, read.to)[0].arrows[0].labelOrientation).toBe(
      'horizontal',
    );
    // A response cached before the ticket has neither.
    const [old] = toMapDetail(raw as unknown as RawMapDetail).arrows;
    expect(arrowSides(old)).toEqual({ from: null, to: null });
    const [board] = addArrow({ groups: [], cards: [], arrows: [] }, { cardId: 'a', groupId: null }, { cardId: 'b', groupId: null });
    expect(arrowSides(board.arrows[0])).toEqual({ from: null, to: null });
  });

  it('puts a fixed end on the middle of its side and an automatic one on the center', () => {
    expect(ARROW_SIDES.map((side) => sideMiddle(source, side))).toEqual([
      { x: 0, y: -45 },
      { x: 80, y: 0 },
      { x: 0, y: 45 },
      { x: -80, y: 0 },
    ]);
    expect(endAnchor(source, 'left')).toEqual({ x: -80, y: 0 });
    expect(endAnchor(source, null)).toEqual({ x: 0, y: 0 });
  });

  it('finds the side a dragged end means, only near the card (AC4)', () => {
    expect(distanceToBox(source, { x: 0, y: 0 })).toBe(0);
    expect(distanceToBox(source, { x: 83, y: 49 })).toBe(5);
    // Inside the card the nearest border counts.
    expect(nearestSide(source, { x: 0, y: -30 }, 48)).toBe('top');
    expect(nearestSide(source, { x: 60, y: 10 }, 48)).toBe('right');
    expect(nearestSide(source, { x: -10, y: 80 }, 48)).toBe('bottom');
    expect(nearestSide(source, { x: -120, y: -20 }, 48)).toBe('left');
    // Past a corner both sides are as near: the one the pointer is farther out from.
    expect(nearestSide(source, { x: 90, y: 75 }, 48)).toBe('bottom');
    expect(nearestSide(source, { x: 110, y: 55 }, 48)).toBe('right');
    expect(nearestSide(source, { x: -110, y: -55 }, 48)).toBe('left');
    expect(nearestSide(source, { x: -90, y: -75 }, 48)).toBe('top');
    // Farther than the reach from the card: no side, a drop changes nothing.
    expect(nearestSide(source, { x: 129, y: 0 }, 48)).toBeNull();
    expect(nearestSide(source, { x: 128, y: 0 }, 48)).toBe('right');
  });

  it('leaves the middle of the fixed side going outward, and arrives on the other', () => {
    const target = box(500, 0);
    const curve = sideCurve(source, target, 0, { from: 'right', to: 'top' });
    expect(curve.from).toEqual({ x: 80, y: 0 });
    expect(curve.to).toEqual({ x: 500, y: -45 });
    // Control points 40 to 130 px out: 35% of the way here is past the 130.
    expect(curve.control).toEqual({ x: 210, y: 0 });
    expect(curve.control2).toEqual({ x: 500, y: -175 });
    expect(headAngle(curve, 'from')).toBe(180);
    expect(headAngle(curve, 'to')).toBe(90);
    expect(curvePath(curve)).toBe('M 80,0 C 210,0 500,-175 500,-45');
    // Near cards keep the control points at least 40 px out.
    const near = sideCurve(source, box(200, 0), 0, { from: 'right', to: 'left' });
    expect(near.control).toEqual({ x: 120, y: 0 });
    expect(near.control2).toEqual({ x: 80, y: 0 });
  });

  it('draws an automatic end of a half-fixed relation from the border of its card', () => {
    const target = box(500, 300);
    const curve = sideCurve(source, target, 0, { from: 'bottom', to: null });
    expect(curve.from).toEqual({ x: 0, y: 45 });
    // The automatic end aims a third of the way back and leaves its box that way.
    expect(curve.control2!.x).toBeCloseTo(500 - 500 / 3);
    expect(curve.control2!.y).toBeCloseTo(300 - 255 / 3);
    expect(curve.to.x === 420 || curve.to.y === 255).toBe(true);
    expect(inside(target, curve.to)).toBe(false);
    const other = sideCurve(source, target, 0, { from: null, to: 'left' });
    expect(other.to).toEqual({ x: 420, y: 300 });
    expect(other.from.x === 80 || other.from.y === 45).toBe(true);
  });

  it('never runs through the card or group of a fixed end, wherever the other one is', () => {
    const sides = [null, ...ARROW_SIDES];
    for (const distance of [260, 600]) {
      for (let angle = 0; angle < 360; angle += 45) {
        const target = box(
          Math.round(distance * Math.cos((angle * Math.PI) / 180)),
          Math.round(distance * Math.sin((angle * Math.PI) / 180)),
        );
        for (const from of sides) {
          for (const to of sides) {
            if (!from && !to) continue;
            for (const bend of [0, 60, -60]) {
              const points = samples(sideCurve(source, target, bend, { from, to }));
              const where = `${from} to ${to} at ${angle} deg, ${distance} px, bend ${bend}`;
              if (from) expect(points.filter((p) => inside(source, p)), where).toEqual([]);
              if (to) expect(points.filter((p) => inside(target, p)), where).toEqual([]);
            }
          }
        }
      }
    }
  });

  it('goes round its own card toward the other end when that is behind the side', () => {
    // Fixed to the right side with the other card on the left: out to the right, then round.
    const below = sideCurve(source, box(-400, 60), 0, { from: 'right', to: null });
    expect(below.control.x).toBeGreaterThan(80 + 20);
    expect(below.control.y).toBeGreaterThan(45);
    const above = sideCurve(source, box(-400, -60), 0, { from: 'right', to: null });
    expect(above.control.y).toBeLessThan(-45);
  });

  it('gives up going round after a few tries when the two boxes overlap', () => {
    const curve = sideCurve(source, box(20, 10), 0, { from: 'right', to: 'left' });
    expect(curve.from).toEqual({ x: 80, y: 0 });
    expect(curve.to).toEqual({ x: -60, y: 10 });
  });

  it("moves the curve's middle by the bend, and the point at t by 4t(1 - t) of it (AC5)", () => {
    const target = box(500, 0);
    const sides = { from: 'right', to: 'left' } as const;
    const flat = sideCurve(source, target, 0, sides);
    const bent = sideCurve(source, target, 60, sides);
    // To the right of the way from left to right is down.
    expect(pointOnCurve(bent, 0.5).y - pointOnCurve(flat, 0.5).y).toBeCloseTo(60);
    expect(pointOnCurve(bent, 0.5).x).toBeCloseTo(pointOnCurve(flat, 0.5).x);
    expect(pointOnCurve(bent, 0.25).y - pointOnCurve(flat, 0.25).y).toBeCloseTo(45);
    expect(pointOnCurve(sideCurve(source, target, -60, sides), 0.5).y).toBeCloseTo(-60);
  });

  it('still leaves its side going outward under a bend that pulls the other way', () => {
    // Fixed to the top with the other card on the right: a bend to the right pulls down, into the card.
    const curve = sideCurve(source, box(500, -45), 300, { from: 'top', to: null });
    expect(curve.from).toEqual({ x: 0, y: -45 });
    expect(curve.control.y).toBe(-45 - 20);
    expect(headAngle(curve, 'from')).toBeGreaterThan(0);
    expect(headAngle(curve, 'from')).toBeLessThan(180);
  });

  it('keeps the automatic curve of a relation with no fixed end (AC15)', () => {
    const target = box(500, 200);
    expect(relationCurve(source, target, 40, { from: null, to: null })).toEqual(arrowCurve(source, target, 40));
    expect(relationCurve(source, target, 40, { from: null, to: 'top' }).control2).toBeDefined();
    expect(relationCurve(source, target, 40, { from: 'top', to: null }).control2).toBeDefined();
  });

  it('fans several relations between the same two cards out with fixed ends too (AC5)', () => {
    const none = { from: null, to: null };
    const fixed = { from: 'right', to: null } as const;
    expect(autoBend({ slot: 1, side: 1 }, 500, none)).toBe(fanBend({ slot: 1, side: 1 }, 500));
    // The sides shape the first curve; the next ones bend 40 px apart.
    expect(autoBend({ slot: 0, side: 1 }, 500, fixed)).toBe(0);
    expect(autoBend({ slot: 1, side: 1 }, 500, fixed)).toBe(PARALLEL_BEND);
    expect(autoBend({ slot: 2, side: -1 }, 500, { from: null, to: 'left' })).toBe(-2 * PARALLEL_BEND);

    const target = box(500, 0);
    const first = arrow('1', 'a', 'b', { fromSide: 'right', toSide: 'left' });
    const second = arrow('2', 'a', 'b', { fromSide: 'right', toSide: 'left' });
    const curves = [first, second].map((each) => boardArrowCurve([first, second], each, source, target));
    expect(curves.map((curve) => curve.from)).toEqual([{ x: 80, y: 0 }, { x: 80, y: 0 }]);
    expect(pointOnCurve(curves[0], 0.5).y).toBeCloseTo(0);
    expect(pointOnCurve(curves[1], 0.5).y).toBeCloseTo(40);
    // Its own bend, as on an automatic curve.
    const bent = arrow('3', 'a', 'b', { fromSide: 'right', toSide: 'left', bend: -70 });
    expect(pointOnCurve(boardArrowCurve([bent], bent, source, target), 0.5).y).toBeCloseTo(-70);
  });

  it('finds the spot a distance from either end', () => {
    // A cubic curve that is a straight line 300 long, at an even pace.
    const straight: Curve = {
      from: { x: 0, y: 0 },
      control: { x: 100, y: 0 },
      control2: { x: 200, y: 0 },
      to: { x: 300, y: 0 },
    };
    expect(curveSpotFrom(straight, 'from', 30)).toBeCloseTo(0.1);
    expect(curveSpotFrom(straight, 'to', 30)).toBeCloseTo(0.9);
    // Never past the middle: the two handles of a short line meet there.
    expect(curveSpotFrom(straight, 'from', 200)).toBe(0.5);
    expect(curveSpotFrom(straight, 'to', 200)).toBe(0.5);
    const quadratic = arrowCurve({ x: 0, y: 0, width: 100, height: 50 }, { x: 300, y: 0, width: 100, height: 50 }, 0);
    const at = pointOnCurve(quadratic, curveSpotFrom(quadratic, 'to', 22));
    expect(at.x).toBeCloseTo(278);
    // A curve with no length at all.
    const dot = { from: { x: 5, y: 5 }, control: { x: 5, y: 5 }, to: { x: 5, y: 5 } };
    expect(curveSpotFrom(dot, 'from', 0)).toBe(0);
    expect(curveSpotFrom(dot, 'to', 0)).toBe(1);
  });

  it('trims, shifts and labels a cubic curve as it does a quadratic one', () => {
    const target = box(500, 0);
    const curve = sideCurve(source, target, 0, { from: 'right', to: 'left' });
    expect(trimCurve(curve, 0, 0)).toBe(curve);
    const trimmed = trimCurve(curve, 6, 6);
    expect(trimmed.from.x).toBeCloseTo(86, 0);
    expect(trimmed.to.x).toBeCloseTo(414, 0);
    expect(trimmed.control2).toBeDefined();
    // Still the same curve: its middle has not moved.
    expect(pointOnCurve(trimmed, 0.5).x).toBeCloseTo(250, 0);
    expect(pointOnCurve(trimmed, 0.5).y).toBeCloseTo(0);
    const lowered = sideCurve(source, target, 30, { from: 'right', to: 'left' });
    const part = trimCurve(lowered, 0, 6);
    expect(part.from).toEqual(lowered.from);
    const onPart = pointOnCurve(part, 0.5);
    const back = projectOnCurve(lowered, onPart);
    expect(Math.hypot(pointOnCurve(lowered, back).x - onPart.x, pointOnCurve(lowered, back).y - onPart.y)).toBeLessThan(0.5);

    const shifted = shiftCurve(curve, 7);
    expect(shifted.from).toEqual({ x: 80, y: 7 });
    expect(shifted.control).toEqual({ x: curve.control.x, y: 7 });
    expect(shifted.control2).toEqual({ x: curve.control2!.x, y: 7 });
    expect(shiftCurve(arrowCurve(source, target, 0), 7)).not.toHaveProperty('control2');

    // A label placed by the board rides the cubic curve.
    const high = sideCurve(source, target, 0, { from: 'top', to: 'top' });
    const size = { width: 60, height: 24 };
    const within = { x: -80, y: -400, width: 660, height: 500 };
    const at = placeLabel(high.from, high.to, 0.5, size, [source, target], within, high.control, high.control2);
    expect(at).toEqual(pointOnCurve(high, 0.5));
    expect(at.y).toBeLessThan(-100);
  });
});

describe('a connection dot under another card (ticket #500, QA re-check)', () => {
  const node = (id: string, x: number, y: number, z = 0, type = 'textCard'): StackedNode => ({
    id,
    type,
    internals: { z, positionAbsolute: { x, y } },
    measured: { width: 160, height: 40 },
  });
  // Its dot, 12 px across, is on the middle of its right side: 200, 80.
  const self = node('self', 40, 60);

  it('is covered by a card drawn after it that lies on the dot', () => {
    expect(dotCovered(self, [self, node('other', 190, 70)])).toBe(true);
    // Nowhere near.
    expect(dotCovered(self, [self, node('other', 400, 70)])).toBe(false);
    expect(dotCovered(self, [self])).toBe(false);
  });

  it('is covered as soon as the card touches the dot, on any side of it', () => {
    // The dot reaches from 194 to 206 and from 74 to 86.
    expect(dotCovered(self, [self, node('other', 205, 70)])).toBe(true);
    expect(dotCovered(self, [self, node('other', 206, 70)])).toBe(false);
    expect(dotCovered(self, [self, node('other', 35, 70)])).toBe(true);
    expect(dotCovered(self, [self, node('other', 34, 70)])).toBe(false);
    expect(dotCovered(self, [self, node('other', 190, 85)])).toBe(true);
    expect(dotCovered(self, [self, node('other', 190, 86)])).toBe(false);
    expect(dotCovered(self, [self, node('other', 190, 35)])).toBe(true);
    expect(dotCovered(self, [self, node('other', 190, 34)])).toBe(false);
  });

  it('is not covered by a card drawn under it: one drawn before it, or with a lower z-index', () => {
    expect(dotCovered(self, [node('other', 190, 70), self])).toBe(false);
    const selected = node('self', 40, 60, 1000);
    expect(dotCovered(selected, [selected, node('other', 190, 70)])).toBe(false);
  });

  it('is covered by a card with a higher z-index, wherever it is in the drawing order', () => {
    expect(dotCovered(self, [node('other', 190, 70, 1000), self])).toBe(true);
  });

  it('is never covered by a group, which holds cards and lies on none', () => {
    expect(dotCovered(self, [self, node('frame', 0, 0, 999, 'mapGroup')])).toBe(false);
  });

  it('takes a card not measured yet as covering nothing, and a dot not measured as on its corner', () => {
    const unmeasured: StackedNode = { ...node('other', 190, 70), measured: {} };
    expect(dotCovered(self, [self, unmeasured])).toBe(false);
    const corner: StackedNode = { ...node('self', 40, 60), measured: {} };
    expect(dotCovered(corner, [corner, node('other', 30, 50)])).toBe(true);
    expect(dotCovered(corner, [corner, node('other', 190, 70)])).toBe(false);
  });
});
