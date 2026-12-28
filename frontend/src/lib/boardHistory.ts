/**
 * Undo and redo of a free map's board (ticket #501). A step holds the board
 * before and after one of the editor's own changes. Undoing it puts back only
 * what that change touched, on the board as it is now, so what other members
 * did since stays: a value someone else changed after it, or an item they
 * deleted, is left alone. Redoing is the same with the undo as the step.
 */

import { absolutePosition, endId, removeArrow, removeCards, removeGroup } from './maps';
import type { Board, MapArrow, MapCard, MapGroup } from '../types/map';

/** How many of the editor's last changes can be undone. */
export const HISTORY_LIMIT = 50;

/** One change made by the editor: the board it was made on and the board it gave. */
export interface HistoryStep {
  before: Board;
  after: Board;
  /** The typing it belongs to: the letters typed in one go in a field are one step. */
  typing?: object;
}

/** What can be undone and redone, the latest last. */
export interface BoardHistory {
  done: HistoryStep[];
  undone: HistoryStep[];
}

export const EMPTY_HISTORY: BoardHistory = { done: [], undone: [] };

/**
 * The fields that change together, per kind: when someone else changed one of
 * those a step changed, the step leaves the whole set alone. A card's place
 * is not here (`revertCards`), nor is its `document`, which the server fills.
 */
const GROUP_FIELDS: (keyof MapGroup)[][] = [['title'], ['color'], ['struck'], ['x', 'y', 'width', 'height']];
const CARD_FIELDS: (keyof MapCard)[][] = [
  ['text'],
  ['caption'],
  ['imageId'],
  ['size'],
  ['masterOnly'],
  ['color'],
  ['struck'],
];
const ARROW_FIELDS: (keyof MapArrow)[][] = [
  ['label', 'labelPosition', 'labelOffset', 'labelPast'],
  ['direction', 'reverseLabel', 'reverseLabelPosition', 'reverseLabelOffset', 'reverseLabelPast'],
  ['bend'],
  ['lineStyle'],
  ['head'],
  ['reverseHead'],
  ['fromSide'],
  ['toSide'],
  ['labelOrientation'],
  ['color'],
  ['masterOnly'],
];

/** Whether two values are the same once saved: the server tidies the spaces of a text. */
function same(a: unknown, b: unknown): boolean {
  if (typeof a === 'string' && typeof b === 'string') {
    return a.split(/\s+/).join(' ').trim() === b.split(/\s+/).join(' ').trim();
  }
  return a === b;
}

/** `now` with the fields the step changed put back, except those changed again since. */
function revertFields<T extends object>(now: T, before: T, after: T, sets: (keyof T)[][]): T {
  let next = now;
  for (const set of sets) {
    const touched = set.filter((field) => !same(before[field], after[field]));
    if (touched.length === 0 || touched.some((field) => !same(now[field], after[field]))) continue;
    next = { ...next, ...Object.fromEntries(touched.map((field) => [field, before[field]])) };
  }
  return next;
}

function byId<T extends { id: string }>(items: T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

/**
 * One kind's items with the step undone: those it changed through `revertItem`,
 * those it deleted back at the end (`restore`, null to leave one out). What it
 * created is taken off by `revertStep`. The same list when nothing changes.
 */
function revertItems<T extends { id: string }>(
  now: T[],
  before: T[],
  after: T[],
  revertItem: (now: T, before: T, after: T) => T,
  restore: (item: T) => T | null,
): T[] {
  const olds = byId(before);
  const news = byId(after);
  const present = byId(now);
  let changed = false;
  const items = now.map((item) => {
    const old = olds.get(item.id);
    const made = news.get(item.id);
    if (!old || !made || old === made) return item;
    const next = revertItem(item, old, made);
    changed ||= next !== item;
    return next;
  });
  const back = before
    .filter((item) => !news.has(item.id) && !present.has(item.id))
    .flatMap((item) => restore(item) ?? []);
  return changed || back.length > 0 ? [...items, ...back] : now;
}

/** The cards with the step undone, their places and the groups holding them included. */
function revertCards(board: Board, { before, after }: HistoryStep): MapCard[] {
  const groups = byId(board.groups);
  const oldGroups = byId(before.groups);
  const newGroups = byId(after.groups);
  const documents = new Set(board.cards.map((card) => card.documentId).filter(Boolean));

  // A group whose corner the step moved and could not put back (someone moved
  // it again): its cards' places are kept from that corner, so they stay too.
  const stuck = (id: string | null) => {
    const old = id && oldGroups.get(id);
    const made = id && newGroups.get(id);
    if (!old || !made || (old.x === made.x && old.y === made.y)) return false;
    const now = groups.get(old.id);
    return !now || now.x !== old.x || now.y !== old.y;
  };
  // Where the card was; out of its group, at the same place, when that group has been deleted since.
  const place = (card: MapCard): Pick<MapCard, 'groupId' | 'x' | 'y'> =>
    card.groupId && oldGroups.has(card.groupId) && !groups.has(card.groupId)
      ? { groupId: null, ...absolutePosition(before, card) }
      : { groupId: card.groupId, x: card.x, y: card.y };
  const samePlace = (a: MapCard, b: MapCard) => a.groupId === b.groupId && a.x === b.x && a.y === b.y;

  return revertItems(
    board.cards,
    before.cards,
    after.cards,
    (now, old, made) => {
      let next = revertFields(now, old, made, CARD_FIELDS);
      if (next.imageId !== now.imageId && next.document && old.document) {
        next = { ...next, document: { ...next.document, image: old.document.image } };
      }
      const moved = !samePlace(old, made) && samePlace(now, made) && !stuck(old.groupId) && !stuck(made.groupId);
      return moved ? { ...next, ...place(old) } : next;
    },
    // A Document is on a map once: someone may have added it again meanwhile.
    (card) => (card.documentId && documents.has(card.documentId) ? null : { ...card, ...place(card) }),
  );
}

/**
 * `board` with one step undone, or `board` itself when the step has nothing
 * left to undo there. A deleted card comes back with the relations deleted
 * with it, those whose other end is still on the map; what the step created
 * goes, with the relations others drew to it.
 */
export function revertStep(board: Board, step: HistoryStep): Board {
  const { before, after } = step;
  const groups = revertItems(
    board.groups,
    before.groups,
    after.groups,
    (now, old, made) => revertFields(now, old, made, GROUP_FIELDS),
    (group) => group,
  );
  const cards = revertCards({ ...board, groups }, step);
  const ends = new Set([...groups, ...cards].map((item) => item.id));
  const arrows = revertItems(
    board.arrows,
    before.arrows,
    after.arrows,
    (now, old, made) => revertFields(now, old, made, ARROW_FIELDS),
    (arrow) => (ends.has(endId(arrow.from)) && ends.has(endId(arrow.to)) ? arrow : null),
  );

  let next =
    groups === board.groups && cards === board.cards && arrows === board.arrows ? board : { groups, cards, arrows };
  const created = <T extends { id: string }>(now: T[], old: T[], made: T[]) => {
    const olds = byId(old);
    const present = byId(now);
    return made.filter((item) => !olds.has(item.id) && present.has(item.id)).map((item) => item.id);
  };
  for (const id of created(board.arrows, before.arrows, after.arrows)) next = removeArrow(next, id);
  const newCards = created(board.cards, before.cards, after.cards);
  if (newCards.length > 0) next = removeCards(next, newCards);
  for (const id of created(board.groups, before.groups, after.groups)) next = removeGroup(next, id);
  return next;
}

/**
 * The history once the editor turned `before` into `after`: one more step to
 * undo (the last `HISTORY_LIMIT` are kept) and nothing left to redo. A change
 * that changes nothing is no step. Letters of the same `typing` join its step.
 */
export function recordStep(history: BoardHistory, before: Board, after: Board, typing?: object): BoardHistory {
  if (revertStep(after, { before, after }) === after) return history;
  const last = history.done.at(-1);
  // The end of one drag can be told twice: made on the same board, the second replaces the first.
  if (last?.before === before) return { done: [...history.done.slice(0, -1), { before, after, typing }], undone: [] };
  if (last && typing && last.typing === typing) {
    // Someone else's changes may have come in between: only the editor's own are undone.
    return { done: [...history.done.slice(0, -1), { before: revertStep(before, last), after, typing }], undone: [] };
  }
  return { done: [...history.done, { before, after, typing }].slice(-HISTORY_LIMIT), undone: [] };
}

/**
 * The latest of `steps` that still changes something on `board`, undone, and
 * the steps left under it; null when there is none. The steps passed over
 * (what they changed is gone, or was changed again by someone else) are
 * dropped.
 */
export function takeStep(steps: HistoryStep[], board: Board): { board: Board; rest: HistoryStep[] } | null {
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    const next = revertStep(board, steps[index]);
    if (next !== board) return { board: next, rest: steps.slice(0, index) };
  }
  return null;
}
