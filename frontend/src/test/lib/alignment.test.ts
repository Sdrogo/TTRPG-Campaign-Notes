import { describe, expect, it } from 'vitest';
import { alignCards, distributeCards, snapToCards, type AlignEdge } from '../../lib/alignment';
import { absolutePosition } from '../../lib/maps';
import type { Board, MapCard } from '../../types/map';

const box = (x: number, y: number, width = 100, height = 50) => ({ x, y, width, height });

describe('snapToCards (ticket #501, AC10)', () => {
  it('snaps an edge to an edge and shows the line along both cards', () => {
    const { shift, guides } = snapToCards(box(104, 200), [box(100, 0, 160)], 6);
    expect(shift).toEqual({ x: -4, y: 0 });
    expect(guides).toEqual([{ axis: 'x', at: 100, from: 0, to: 250 }]);
  });

  it('snaps the center to the center, and an edge to the opposite edge', () => {
    expect(snapToCards(box(133, 200), [box(100, 0, 160)], 6)).toMatchObject({
      shift: { x: -3, y: 0 },
      guides: [{ axis: 'x', at: 180 }],
    });
    // The right edge on the other's left one.
    expect(snapToCards(box(-3, 200), [box(100, 0, 160)], 6).shift.x).toBe(3);
  });

  it('snaps both ways at once, to the nearest line, then to the nearest card', () => {
    const { shift, guides } = snapToCards(box(102, 48), [box(300, 50, 80), box(100, 400, 160), box(105, 900, 160)], 6);
    expect(shift).toEqual({ x: -2, y: 2 });
    expect(guides.map((guide) => guide.axis)).toEqual(['x', 'y']);
    expect(snapToCards(box(0, 100), [box(2, 900, 60), box(-2, 300, 60)], 6).shift.x).toBe(-2);
  });

  it('leaves a box with nothing near', () => {
    expect(snapToCards(box(50, 200), [box(1000, 0)], 6)).toEqual({ shift: { x: 0, y: 0 }, guides: [] });
  });
});

function card(id: string, x: number, y: number, groupId: string | null = null): MapCard {
  return {
    id,
    documentId: null,
    text: id,
    groupId,
    caption: null,
    imageId: null,
    size: 'normal',
    masterOnly: false,
    color: 'default',
    struck: false,
    x,
    y,
    document: null,
  };
}

// On the map: a at (0, 0) 100x50, b at (300, 120) 60x30 in a group, c at (200, 400) 100x100.
const board: Board = {
  groups: [{ id: 'g', title: null, color: 'default', struck: false, x: 250, y: 100, width: 200, height: 200 }],
  cards: [card('a', 0, 0), card('b', 50, 20, 'g'), card('c', 200, 400), card('other', 7, 7)],
  arrows: [],
};
const sizes: Record<string, { width: number; height: number }> = {
  a: { width: 100, height: 50 },
  b: { width: 60, height: 30 },
  c: { width: 100, height: 100 },
};
const sizeOf = (id: string) => sizes[id];
const places = (on: Board) => on.cards.slice(0, 3).map((item) => absolutePosition(on, item));

describe('alignCards (ticket #501, AC12, AC14)', () => {
  it.each<[AlignEdge, 'x' | 'y', number[]]>([
    ['left', 'x', [0, 0, 0]],
    ['center', 'x', [130, 150, 130]],
    ['right', 'x', [260, 300, 260]],
    ['top', 'y', [0, 0, 0]],
    ['middle', 'y', [225, 235, 200]],
    ['bottom', 'y', [450, 470, 400]],
  ])('lines up %s', (edge, axis, expected) => {
    const next = alignCards(board, ['a', 'b', 'c'], edge, sizeOf);
    expect(places(next).map((place) => place[axis])).toEqual(expected);
    const other = axis === 'x' ? 'y' : 'x';
    expect(places(next).map((place) => place[other])).toEqual(places(board).map((place) => place[other]));
    expect(next.cards[1].groupId).toBe('g');
    expect(next.cards[3]).toBe(board.cards[3]);
  });
});

describe('distributeCards (ticket #501, AC12)', () => {
  it('makes the gaps equal, the first and the last card staying', () => {
    const across = distributeCards(board, ['a', 'b', 'c'], 'horizontal', sizeOf);
    // From 0 to 360: 260 of cards, 50 between each. Left to right: a, c, b.
    expect(places(across).map((place) => place.x)).toEqual([0, 300, 150]);
    const down = distributeCards(board, ['a', 'b', 'c'], 'vertical', sizeOf);
    expect(places(down).map((place) => place.y)).toEqual([0, 210, 400]);
    expect(down.cards[1].groupId).toBe('g');
  });
});
