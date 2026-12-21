import { describe, expect, it } from 'vitest';
import { CARD_GAP, CARD_MARGIN, keepInside, placeRelationCard } from '../../lib/relationCard';

const card = { width: 292, height: 400 };
const board = { width: 1040, height: 750 };
const along = (from: { x: number; y: number }, to: { x: number; y: number }) =>
  Array.from({ length: 21 }, (_, i) => ({
    x: from.x + ((to.x - from.x) * i) / 20,
    y: from.y + ((to.y - from.y) * i) / 20,
  }));

// Ticket #499, design handoff "Placement".
describe('where the relation card opens', () => {
  it('opens below the middle of the relation when there is room, centered on it', () => {
    const middle = { x: 518, y: 217 };
    const at = placeRelationCard(card, { board, middle, points: along({ x: 274, y: 217 }, { x: 765, y: 217 }) });
    expect(at).toEqual({ x: 518 - 146, y: 217 + CARD_GAP });
  });

  it('opens above when it would not fit below', () => {
    const middle = { x: 518, y: 600 };
    const at = placeRelationCard(card, { board, middle, points: along({ x: 274, y: 600 }, { x: 765, y: 600 }) });
    expect(at).toEqual({ x: 518 - 146, y: 600 - CARD_GAP - 400 });
  });

  it('opens beside a vertical relation, on the freer side', () => {
    const points = along({ x: 300, y: 100 }, { x: 300, y: 650 });
    const onTheRight = placeRelationCard(card, { board, middle: { x: 300, y: 375 }, points });
    expect(onTheRight).toEqual({ x: 300 + CARD_GAP, y: 375 - 200 });
    const far = along({ x: 800, y: 100 }, { x: 800, y: 650 });
    const onTheLeft = placeRelationCard(card, { board, middle: { x: 800, y: 375 }, points: far });
    expect(onTheLeft).toEqual({ x: 800 - CARD_GAP - 292, y: 375 - 200 });
  });

  it('stays inside the board, and covers the least it can of a relation it cannot avoid', () => {
    const small = { width: 320, height: 300 };
    const points = along({ x: 20, y: 150 }, { x: 300, y: 150 });
    const at = placeRelationCard(card, { board: small, middle: { x: 160, y: 150 }, points });
    // Centered on the relation as far as the board lets it, its top at the board's margin.
    expect(at).toEqual({ x: 160 - 146, y: CARD_MARGIN });
    // Near the right edge the card is pushed back in rather than cut.
    const edge = placeRelationCard(card, {
      board,
      middle: { x: 1000, y: 100 },
      points: along({ x: 900, y: 100 }, { x: 1030, y: 100 }),
    });
    expect(edge).toEqual({ x: 1040 - 292 - CARD_MARGIN, y: 100 + CARD_GAP });
  });

  it('keeps a dragged card inside the board', () => {
    expect(keepInside({ x: -50, y: 900 }, card, board)).toEqual({ x: CARD_MARGIN, y: 750 - 400 - CARD_MARGIN });
    expect(keepInside({ x: 100, y: 100 }, card, board)).toEqual({ x: 100, y: 100 });
  });
});
