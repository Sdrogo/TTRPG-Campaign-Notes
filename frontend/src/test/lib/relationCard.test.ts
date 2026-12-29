import { describe, expect, it } from 'vitest';
import { CARD_GAP, CARD_MARGIN, coversControls, keepInside, placeRelationCard } from '../../lib/relationCard';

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

  // Ticket #500, QA finding B: in 5 selections of 6 the card covered an end handle.
  describe('clear of what the relation shows to be pressed', () => {
    const slanted = along({ x: 300, y: 150 }, { x: 700, y: 450 });
    const middle = { x: 500, y: 300 };

    it('goes below the whole of a slanted relation, whose lower end a card next to its middle would cover', () => {
      const tall = { width: 1040, height: 1000 };
      const at = placeRelationCard(card, { board: tall, middle, points: slanted });
      expect(at).toEqual({ x: 500 - 146, y: 450 + CARD_GAP });
    });

    it('goes beside the whole relation when the board has no room below nor above it', () => {
      const at = placeRelationCard(card, { board, middle, points: slanted });
      // Not next to the middle, where it would cover the lower end: past the right end.
      expect(at).toEqual({ x: 700 + CARD_GAP, y: 300 - 200 });
    });

    it('opens under a label that sits below the middle, not on it', () => {
      const points = along({ x: 274, y: 217 }, { x: 765, y: 217 });
      const label = { x: 468, y: 240, width: 100, height: 24 };
      const at = placeRelationCard(card, { board, middle: { x: 518, y: 217 }, points, controls: [label] });
      expect(at).toEqual({ x: 518 - 146, y: 264 + CARD_GAP });
    });

    it('keeps clear of the end handles, which reach past the ends of the line', () => {
      // A vertical relation near the left edge: beside it on the right, but its
      // lower handle is dragged out to the right (a box 28 px wide at x 330).
      const points = along({ x: 300, y: 100 }, { x: 300, y: 650 });
      const handle = { x: 330, y: 361, width: 28, height: 28 };
      const at = placeRelationCard(card, { board, middle: { x: 300, y: 375 }, points, controls: [handle] });
      expect(at).toEqual({ x: 358 + CARD_GAP, y: 375 - 200 });
    });

    it('covers the fewest controls where it cannot avoid them all, before the least of the line', () => {
      const small = { width: 320, height: 420 };
      const low = { width: 292, height: 200 };
      const points = along({ x: 20, y: 210 }, { x: 300, y: 210 });
      const ends = [
        { x: 28, y: 196, width: 28, height: 28 },
        { x: 264, y: 196, width: 28, height: 28 },
      ];
      const label = { x: 110, y: 250, width: 100, height: 24 };
      // Below it would cover both end handles and the label; above, the handles only.
      const at = placeRelationCard(low, { board: small, middle: { x: 160, y: 210 }, points, controls: [...ends, label] });
      expect(at).toEqual({ x: 160 - 146, y: CARD_MARGIN });
      // With the label above the line instead, below covers one control less.
      const above = { ...label, y: 150 };
      const under = placeRelationCard(low, { board: small, middle: { x: 160, y: 210 }, points, controls: [...ends, above] });
      expect(under).toEqual({ x: 160 - 146, y: 420 - 200 - CARD_MARGIN });
    });

    it('covers the least of the line among places that cover as many controls', () => {
      // A board too low and too narrow to leave the relation uncovered: pushed
      // against the right edge the card covers 15 of the line's 21 points, elsewhere all.
      const tight = { width: 400, height: 300 };
      const points = along({ x: 20, y: 150 }, { x: 300, y: 150 });
      const at = placeRelationCard(card, { board: tight, middle: { x: 160, y: 150 }, points });
      expect(at).toEqual({ x: 400 - 292 - CARD_MARGIN, y: CARD_MARGIN });
    });
  });

  // Ticket #506: an end is dropped on the sides of its card.
  describe('the two cards the relation joins', () => {
    const points = along({ x: 400, y: 217 }, { x: 640, y: 217 });
    const middle = { x: 520, y: 217 };
    const ends = [
      { x: 240, y: 180, width: 160, height: 90 },
      { x: 640, y: 180, width: 160, height: 90 },
    ];

    it('are left in view when the board has a place for that', () => {
      expect(placeRelationCard(card, { board, middle, points, ends })).toEqual({ x: 520 - 146, y: 270 + CARD_GAP });
    });

    it('come after the controls', () => {
      // Too low a board to clear the two cards above or below: beside them there is room, on the right.
      const wide = { width: 1400, height: 420 };
      const low = { width: 292, height: 330 };
      expect(placeRelationCard(low, { board: wide, middle, points, ends }).x).toBe(800 + CARD_GAP);
      // With a handle out there it covers one of the cards rather than the handle.
      const controls = [{ x: 1340, y: 100, width: 28, height: 28 }];
      const at = placeRelationCard(low, { board: { ...wide, width: 1380 }, middle, points, ends, controls });
      expect(at.x + low.width).toBeLessThan(1340);
    });
  });

  it('says whether the card covers a control wherever it goes (ticket #506)', () => {
    const points = along({ x: 20, y: 150 }, { x: 300, y: 150 });
    const place = { board: { width: 320, height: 300 }, middle: { x: 160, y: 150 }, points };
    const controls = [{ x: 28, y: 136, width: 28, height: 28 }];
    expect(coversControls(card, { ...place, controls })).toBe(true);
    expect(coversControls({ width: 292, height: 80 }, { ...place, controls })).toBe(false);
    expect(coversControls(card, place)).toBe(false);
  });

  it('keeps a dragged card inside the board', () => {
    expect(keepInside({ x: -50, y: 900 }, card, board)).toEqual({ x: CARD_MARGIN, y: 750 - 400 - CARD_MARGIN });
    expect(keepInside({ x: 100, y: 100 }, card, board)).toEqual({ x: 100, y: 100 });
  });
});
