import type { QueryClient } from '@tanstack/react-query';
import i18n from '../i18n';
import type { BoardBody, BoardShape, ChangesSave } from '../types/boardChanges';
import { ApiError } from './apiClient';
import { applyChanges, diffBoard, isUnchanged } from './boardChanges';
import { isDemoMode } from './demo/demoMode';
import { notifyError } from './notify';

/** How long the board waits after the last change before saving it. */
export const SAVE_DELAY_MS = 800;

/** Where the page's copy of a board stands with the server. */
export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

/**
 * A board the server sent, at the revision it was sent at. `seen` counts the
 * boards taken in, so one at the same revision but with other content (a
 * Document renamed, a mention written elsewhere) is still newer.
 */
interface Known<B> {
  board: B;
  revision: number;
  seen: number;
}

/** What the page draws. */
export interface BoardCopy<B> {
  value: B;
  saveState: SaveState;
  /** Why the last save failed. */
  error: Error | null;
}

/** What the page gives the saver to work with, renewed at every render. */
export interface BoardWiring<B extends BoardShape<B>, S> {
  send: (save: ChangesSave<B>) => Promise<S>;
  toBody: (board: B) => BoardBody<B>;
  boardOf: (saved: S) => B;
  /** Whether the viewer has the right to save, whatever the width of the page. */
  mayEdit: boolean;
  /** Whether a finger or a mouse button is down on the page. */
  held: { readonly current: boolean };
}

/** Whether `next` holds other lists than `known`: the query keeps a list that didn't change. */
function differs<B extends object>(next: B, known: B): boolean {
  return (Object.keys(next) as (keyof B)[]).some((kind) => next[kind] !== known[kind]);
}

/** The savers of the maps open now or left with something unsaved, per cache. */
const savers = new WeakMap<QueryClient, Map<string, unknown>>();

function saversOf(queryClient: QueryClient): Map<string, unknown> {
  let all = savers.get(queryClient);
  if (!all) {
    all = new Map();
    savers.set(queryClient, all);
  }
  return all;
}

/**
 * The page's own copy of a map's board and its saves, `useBoardAutosave`
 * without the page: it lives on after the page is left until what was changed
 * is saved or refused (ticket #527), and a page that opens the map again
 * meanwhile goes on with it (`boardSaver`).
 */
export class BoardSaver<B extends BoardShape<B>, S extends { revision: number }> {
  private copy: BoardCopy<B>;
  private wiring: BoardWiring<B, S> | null = null;
  /** The page that draws the copy; null once it is left. */
  private page: (() => void) | null = null;
  private base: Known<B>;
  private latest: Known<B>;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private inFlight = false;
  private queued = false;
  /** The copy as the last save sent it, until its answer is taken in. */
  private sent: B | null = null;
  /** Nobody misses what is unsaved: the Demo saves nothing, a deleted map has nowhere to save it. */
  private expendable = isDemoMode();
  /** The last save was refused for want of the right to it: no live event says it to a demoted or removed member. */
  private barred = false;
  /** The viewer knows that the last change is not saved. */
  private told = false;

  private readonly all: Map<string, unknown>;
  private readonly mapKey: string;

  constructor(stored: B, revision: number, all: Map<string, unknown>, mapKey: string) {
    this.all = all;
    this.mapKey = mapKey;
    this.copy = { value: stored, saveState: 'idle', error: null };
    this.base = { board: stored, revision, seen: 0 };
    this.latest = this.base;
  }

  /** The page opens: `redraw` is called at every change. Returns what to do when it is left. */
  open = (redraw: () => void): (() => void) => {
    this.page = redraw;
    this.watch();
    return () => {
      this.page = null;
      this.leave();
    };
  };

  read = (): BoardCopy<B> => this.copy;

  wire(wiring: BoardWiring<B, S>) {
    // The map is opened again to the viewer.
    if (wiring.mayEdit && this.wiring?.mayEdit === false) this.barred = false;
    this.wiring = wiring;
    this.tellIfLost();
  }

  /** The stored board, read again or sent back by a save. */
  learn(board: B, revision: number) {
    const known = this.latest;
    if (revision > known.revision || (revision === known.revision && differs(board, known.board))) {
      this.latest = { board, revision, seen: known.seen + 1 };
    }
    this.sync();
  }

  /** Sends a save that waited for the pointer, or for an answer to be taken in. */
  resume() {
    if (this.queued && !this.inFlight) {
      this.queued = false;
      this.save();
    }
  }

  change = (next: B) => {
    this.told = false;
    this.draw({ value: next, saveState: 'pending' });
    clearTimeout(this.timer);
    if (!this.page) {
      this.leave();
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.save();
    }, SAVE_DELAY_MS);
  };

  save = () => {
    // With an answer still to take in (a pointer is down) the board it would
    // be compared with is the one of before that save.
    if (this.inFlight || this.sent) {
      this.queued = true;
      return;
    }
    const changes = this.own();
    if (isUnchanged(changes)) {
      this.draw({ saveState: 'saved' });
      return;
    }
    this.inFlight = true;
    this.sent = this.copy.value;
    this.draw({ saveState: 'saving', error: null });
    this.wiring!.send({ changes, baseRevision: this.latest.revision }).then(this.succeed, this.fail);
  };

  /** Drops what is unsaved, without a word: the map was deleted. */
  forget() {
    this.expendable = true;
    this.end();
  }

  private draw(copy: Partial<BoardCopy<B>>) {
    this.copy = { ...this.copy, ...copy };
    this.page?.();
  }

  /** The editor's changes not saved yet. */
  private own() {
    return diffBoard(this.base.board, this.copy.value, this.wiring!.toBody);
  }

  /** Rebases the copy on the newest board known, unless a pointer is down on the page. */
  private sync(underPointer = this.page === null) {
    if (this.inFlight || (this.wiring!.held.current && !underPointer)) return;
    const since = this.sent && diffBoard(this.sent, this.copy.value, this.wiring!.toBody);
    this.sent = null;
    if (this.latest.seen <= this.base.seen) return;
    const own = this.own();
    this.base = this.latest;
    const rebased = applyChanges(this.latest.board, own);
    this.draw({ value: since ? applyChanges(rebased, since) : rebased });
  }

  private succeed = (saved: S) => {
    this.inFlight = false;
    this.learn(this.wiring!.boardOf(saved), saved.revision);
    if (this.queued) this.resume();
    else this.draw({ saveState: this.timer === undefined ? 'saved' : 'pending' });
    this.endIfLeft();
  };

  private fail = (error: Error) => {
    this.inFlight = false;
    this.barred = error instanceof ApiError && error.status === 403;
    // The page was left during this save: what it asked to send then is still to be tried.
    const again = this.queued && !this.page;
    this.queued = false;
    this.sent = null;
    this.sync();
    if (again) this.save();
    else this.draw({ saveState: 'error', error });
    this.tellIfLost();
    this.endIfLeft();
  };

  /** Whether the viewer has no right to save. */
  private isBarred(): boolean {
    return this.barred || !this.wiring!.mayEdit;
  }

  /**
   * Says that a change whose save failed is lost: the page was left, or the
   * viewer may no longer edit the map. The second is said once; the change
   * stays on the page, to be tried again if the map is opened again.
   */
  private tellIfLost() {
    if (this.copy.saveState !== 'error' || this.expendable) return;
    if (this.isBarred() ? this.told : this.page) return;
    if (isUnchanged(this.own())) return;
    this.told = true;
    notifyError(i18n.t('maps.leftUnsaved'));
  }

  /** Whether closing the page now would lose something. */
  private unsaved(): boolean {
    if (this.expendable || (this.told && this.isBarred())) return false;
    if (this.inFlight) return true;
    this.sync(true);
    return !isUnchanged(this.own());
  }

  /** Sends what is unsaved without waiting; what a save on its way leaves out goes after it. */
  private flush() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.sync(true);
    this.save();
  }

  private leave() {
    if (!this.unsaved()) {
      this.end();
      return;
    }
    this.watch();
    this.flush();
  }

  private endIfLeft() {
    if (!this.page && !this.inFlight) this.end();
  }

  private onHidden = () => {
    if (document.visibilityState === 'hidden' && this.timer !== undefined && !this.expendable) this.flush();
  };

  private onClose = (event: BeforeUnloadEvent) => {
    if (!this.unsaved()) return;
    this.flush();
    // The browser asks whether to leave, in its own words.
    event.preventDefault();
  };

  private watch() {
    this.all.set(this.mapKey, this);
    document.addEventListener('visibilitychange', this.onHidden);
    window.addEventListener('beforeunload', this.onClose);
  }

  private end() {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.all.get(this.mapKey) === this) this.all.delete(this.mapKey);
    document.removeEventListener('visibilitychange', this.onHidden);
    window.removeEventListener('beforeunload', this.onClose);
  }
}

/**
 * The saver for the map `mapKey`: the one a page left with something still on
 * its way, else a new one on the stored board. One per cache, so a "View as"
 * preview, which has a cache of its own, never draws the Master's copy.
 */
export function boardSaver<B extends BoardShape<B>, S extends { revision: number }>(
  queryClient: QueryClient,
  mapKey: string,
  stored: B,
  revision: number,
): BoardSaver<B, S> {
  const all = saversOf(queryClient);
  return (all.get(mapKey) as BoardSaver<B, S> | undefined) ?? new BoardSaver(stored, revision, all, mapKey);
}

/** The map `mapKey` was deleted: what was changed on it is not saved, and nobody is told. */
export function forgetBoard(queryClient: QueryClient, mapKey: string) {
  (saversOf(queryClient).get(mapKey) as { forget: () => void } | undefined)?.forget();
}
