import { describe, expect, it } from 'vitest';
import { EMPTY_HISTORY, HISTORY_LIMIT, recordStep, revertStep, takeStep } from '../../lib/boardHistory';
import {
  addArrow,
  addTextCard,
  groupCards,
  removeArrow,
  removeCards,
  removeGroup,
  resizeGroup,
  updateArrow,
  updateCard,
  updateGroup,
} from '../../lib/maps';
import type { Board, MapCard, MapDocument } from '../../types/map';

const document: MapDocument = { id: 'doc', name: 'Mira', subtitle: null, image: null, tagIds: [] };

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

const group = { id: 'g', title: 'Corte', color: 'red' as const, struck: false, x: 100, y: 100, width: 300, height: 300 };
const size = () => ({ width: 100, height: 50 });
const end = (cardId: string) => ({ cardId, groupId: null });

const empty: Board = {
  groups: [group],
  cards: [card('a'), card('b', { x: 500 }), card('in', { groupId: 'g', x: 10, y: 20 })],
  arrows: [],
};
const [board, arrowId] = addArrow(empty, end('a'), end('b'));
const cardOf = (on: Board, id: string) => on.cards.find((item) => item.id === id);
const move = (on: Board, id: string, x: number, y = 0) => updateCard(on, id, { x, y });

describe('revertStep (ticket #501)', () => {
  it('puts back only what the step changed, keeping what others did since', () => {
    const after = move(board, 'a', 40);
    const now = updateCard(move(after, 'b', 900), 'a', { color: 'red' });
    const undone = revertStep(now, { before: board, after });
    expect(cardOf(undone, 'a')).toMatchObject({ x: 0, color: 'red' });
    expect(cardOf(undone, 'b')).toMatchObject({ x: 900 });
  });

  it('leaves alone what someone changed again, or deleted', () => {
    const after = move(board, 'a', 40);
    const step = { before: board, after };
    const movedAgain = move(after, 'a', 70);
    expect(revertStep(movedAgain, step)).toBe(movedAgain);
    const deleted = removeCards(after, ['a']);
    expect(revertStep(deleted, step)).toBe(deleted);
    const groupStep = { before: board, after: updateGroup(board, 'g', { title: 'Altro' }) };
    const ungrouped = removeGroup(groupStep.after, 'g');
    expect(revertStep(ungrouped, groupStep)).toBe(ungrouped);
  });

  it('brings a deleted card back with its relations (AC2), without those whose other end is gone', () => {
    const step = { before: board, after: removeCards(board, ['a']) };
    expect(revertStep(step.after, step).arrows).toEqual(board.arrows);
    const alone = revertStep(removeCards(step.after, ['b']), step);
    expect(cardOf(alone, 'a')).toBeDefined();
    expect(alone.arrows).toEqual([]);
    // Undone twice, it is there once.
    expect(revertStep(board, step)).toBe(board);
  });

  it('does not bring back a Document someone put on the map again', () => {
    const before = { ...board, cards: [...board.cards, card('mira', { documentId: 'doc', document })] };
    const step = { before, after: removeCards(before, ['mira']) };
    expect(cardOf(revertStep(step.after, step), 'mira')).toBeDefined();
    const again = { ...step.after, cards: [...step.after.cards, card('mira-2', { documentId: 'doc', document })] };
    expect(revertStep(again, step)).toBe(again);
  });

  it('takes off what the step created, with what others tied to it, and redoes it', () => {
    const [after, id] = addTextCard(board, { text: 'x', size: 'normal', color: 'default', struck: false, masterOnly: false }, { x: 0, y: 0 });
    const [now] = addArrow(after, end(id), end('b'));
    const undone = revertStep(now, { before: board, after });
    expect(undone).toEqual(board);
    expect(revertStep(undone, { before: now, after: undone })).toEqual(now);
    const [drawn] = addArrow(board, end('b'), end('a'));
    expect(revertStep(drawn, { before: board, after: drawn })).toEqual(board);
  });

  it('undoes a group and its removal, its cards staying in their place', () => {
    const [grouped] = groupCards(board, ['a', 'b'], {});
    expect(revertStep(grouped, { before: board, after: grouped })).toEqual(board);
    const removed = removeGroup(board, 'g');
    expect(revertStep(removed, { before: board, after: removed })).toEqual(board);
  });

  it('keeps the cards where they are when the resized group was moved by someone else', () => {
    const after = resizeGroup(board, 'g', { x: 60, y: 100, width: 340, height: 300 }, size);
    const step = { before: board, after };
    expect(cardOf(revertStep(after, step), 'in')).toMatchObject({ x: 10 });
    const now = updateGroup(after, 'g', { x: 0 });
    expect(revertStep(now, step)).toBe(now);
  });

  it('undoes a card dragged out of a group that has been deleted since: where it was, out of any group', () => {
    const after = updateCard(board, 'in', { groupId: null, x: 700, y: 0 });
    const undone = revertStep(removeGroup(after, 'g'), { before: board, after });
    expect(cardOf(undone, 'in')).toMatchObject({ groupId: null, x: 110, y: 120 });
  });

  it('leaves a card in a group moved and deleted since where it is', () => {
    const after = resizeGroup(board, 'g', { x: 60, y: 100, width: 340, height: 300 }, size);
    const now = { ...after, groups: [] };
    expect(revertStep(now, { before: board, after })).toBe(now);
  });

  it('takes back a label with its place, unless someone wrote another', () => {
    const labelled = updateArrow(board, arrowId, { label: 'odia', labelPosition: 1, labelOffset: 5, labelPast: 90 });
    const after = updateArrow(labelled, arrowId, { label: null, labelPosition: null, labelOffset: null, labelPast: null });
    const step = { before: labelled, after };
    expect(revertStep(after, step)).toEqual(labelled);
    const other = updateArrow(after, arrowId, { label: 'ama' });
    expect(revertStep(other, step)).toBe(other);
    const gone = removeArrow(after, arrowId);
    expect(revertStep(gone, step)).toBe(gone);
  });

  it('takes a label dropped past an end back and forth (ticket #519)', () => {
    const before = updateArrow(board, arrowId, { label: 'odia', labelPosition: 1, labelOffset: 5, labelPast: 90 });
    const after = updateArrow(before, arrowId, { labelPast: 200 });
    const undone = revertStep(after, { before, after });
    expect(undone).toEqual(before);
    expect(revertStep(undone, { before: after, after: before })).toEqual(after);
  });

  it('knows its own text once the server has tidied its spaces', () => {
    const after = updateCard(board, 'a', { text: 'due  parole ' });
    const saved = updateCard(board, 'a', { text: 'due parole' });
    expect(cardOf(revertStep(saved, { before: board, after }), 'a')).toMatchObject({ text: 'a' });
  });

  it("puts a card's image back with the picture it shows", () => {
    const image = { id: 'one', url: 'one.webp' } as unknown as NonNullable<MapDocument['image']>;
    const before = { ...board, cards: [card('mira', { documentId: 'doc', document: { ...document, image } })] };
    const after = updateCard(before, 'mira', { imageId: 'two', document });
    expect(revertStep(after, { before, after })).toEqual(before);
  });
});

describe('recordStep and takeStep (ticket #501)', () => {
  const drag = (from: Board, x: number) => move(from, 'a', x);

  it(`keeps the last ${HISTORY_LIMIT} changes`, () => {
    let history = EMPTY_HISTORY;
    let now = board;
    for (let x = 1; x <= HISTORY_LIMIT + 5; x += 1) {
      const next = drag(now, x);
      history = recordStep(history, now, next);
      now = next;
    }
    expect(history.done).toHaveLength(HISTORY_LIMIT);
  });

  it('records no change that changes nothing, and keeps what can be redone', () => {
    const history = { done: [], undone: [{ before: board, after: drag(board, 1) }] };
    expect(recordStep(history, board, move(board, 'a', 0))).toBe(history);
    // AC7: a real one empties it.
    expect(recordStep(history, board, drag(board, 5)).undone).toEqual([]);
  });

  it('counts a drag told twice once', () => {
    const once = recordStep(EMPTY_HISTORY, board, drag(board, 5));
    expect(recordStep(once, board, drag(board, 5)).done).toHaveLength(1);
  });

  it("joins the letters typed in one go, leaving out someone else's change in between", () => {
    const typing = {};
    const one = updateArrow(board, arrowId, { label: 'o' });
    const elsewhere = move(one, 'b', 900);
    const two = updateArrow(elsewhere, arrowId, { label: 'od' });
    const history = recordStep(recordStep(EMPTY_HISTORY, board, one, typing), elsewhere, two, typing);
    expect(history.done).toHaveLength(1);
    const undone = takeStep(history.done, two)!.board;
    expect(undone.arrows[0].label).toBeNull();
    expect(cardOf(undone, 'b')).toMatchObject({ x: 900 });
    // Typed again later: another step.
    expect(recordStep(history, two, updateArrow(two, arrowId, { label: 'odi' }), {}).done).toHaveLength(2);
  });

  it('passes over the steps with nothing left to undo', () => {
    const first = move(board, 'b', 600);
    const second = drag(first, 5);
    const history = recordStep(recordStep(EMPTY_HISTORY, board, first), first, second);
    const now = removeCards(second, ['a']);
    const taken = takeStep(history.done, now)!;
    expect(cardOf(taken.board, 'b')).toMatchObject({ x: 500 });
    expect(taken.rest).toEqual([]);
    expect(takeStep(history.done, removeCards(now, ['b']))).toBeNull();
  });
});
