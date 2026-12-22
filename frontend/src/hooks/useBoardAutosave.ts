import { useEffect, useRef, useState } from 'react';
import type { UseMutationResult } from '@tanstack/react-query';
import { applyChanges, diffBoard, isUnchanged } from '../lib/boardChanges';
import type { BoardBody, BoardShape, ChangesSave } from '../types/boardChanges';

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

/** Whether `next` holds other lists than `known`: the query keeps a list that didn't change. */
function differs<B extends object>(next: B, known: B): boolean {
  return (Object.keys(next) as (keyof B)[]).some((kind) => next[kind] !== known[kind]);
}

/** True while a finger or a mouse button is down anywhere on the page. */
function usePointerHeld() {
  const held = useRef(false);
  const [released, setReleased] = useState(0);
  useEffect(() => {
    const press = () => {
      held.current = true;
    };
    const release = () => {
      held.current = false;
      setReleased((count) => count + 1);
    };
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    return () => {
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
    };
  }, []);
  return { held, released };
}

/**
 * The page's own copy of a map's board (spec 43), saved `SAVE_DELAY_MS` after
 * the last change. A save sends only what changed since the board the copy is
 * based on (`diffBoard`), so it never touches what someone else did. Whenever
 * a newer board arrives, in a save's answer or from the stored map (read again
 * on a live event, spec 52), the copy is rebased on it, also when it comes at
 * the same revision with other content (a Document renamed or a mention map's
 * cards following the mentions): the editor's own
 * unsaved changes laid over it (`applyChanges`). Rebasing waits while a
 * pointer is down, so nothing moves under a drag, and while a save is on its
 * way: until it is answered no board says whether what it holds is there. A
 * change taken back after it was sent (ticket #501, undo) looks like none from
 * the board of before, so what changed since it was sent is laid over the
 * answer too.
 */
export function useBoardAutosave<B extends BoardShape<B>, S extends { revision: number }>(
  stored: B,
  storedRevision: number,
  saver: UseMutationResult<S, Error, ChangesSave<B>>,
  toBody: (board: B) => BoardBody<B>,
  boardOf: (saved: S) => B,
) {
  const [value, setValue] = useState<B>(stored);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const drawn = useRef(stored);
  // Both refs start on one board, built once by a lazy state so that the
  // second ref need not read the first during render.
  const [initial] = useState<Known<B>>(() => ({
    board: stored,
    revision: storedRevision,
    seen: 0,
  }));
  const base = useRef<Known<B>>(initial);
  const latest = useRef<Known<B>>(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef(false);
  const queued = useRef(false);
  // The copy as the last save sent it, until its answer is taken in.
  const sent = useRef<B | null>(null);
  const pointer = usePointerHeld();
  useEffect(() => () => clearTimeout(timer.current), []);

  const draw = (next: B) => {
    drawn.current = next;
    setValue(next);
  };

  // Rebases the copy on the newest board known, unless a pointer is down.
  const sync = () => {
    if (inFlight.current || pointer.held.current) return;
    const since = sent.current && diffBoard(sent.current, drawn.current, toBody);
    sent.current = null;
    if (latest.current.seen <= base.current.seen) return;
    const own = diffBoard(base.current.board, drawn.current, toBody);
    base.current = latest.current;
    const rebased = applyChanges(latest.current.board, own);
    draw(since ? applyChanges(rebased, since) : rebased);
  };

  const learn = (board: B, revision: number) => {
    const known = latest.current;
    if (revision > known.revision || (revision === known.revision && differs(board, known.board))) {
      latest.current = { board, revision, seen: known.seen + 1 };
    }
    sync();
  };

  useEffect(() => {
    learn(stored, storedRevision);
    // A save that waited for the pointer, or for the answer to be taken in.
    if (queued.current && !inFlight.current) {
      queued.current = false;
      save();
    }
    // `learn` reads refs only; it runs again when a pointer is released.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [stored, storedRevision, pointer.released]);

  function save() {
    // With an answer still to take in (a pointer is down) the board it would
    // be compared with is the one of before that save.
    if (inFlight.current || sent.current) {
      queued.current = true;
      return;
    }
    const changes = diffBoard(base.current.board, drawn.current, toBody);
    if (isUnchanged(changes)) {
      setSaveState('saved');
      return;
    }
    inFlight.current = true;
    sent.current = drawn.current;
    setSaveState('saving');
    saver.mutate(
      { changes, baseRevision: latest.current.revision },
      {
        onSuccess: (saved) => {
          inFlight.current = false;
          learn(boardOf(saved), saved.revision);
          if (queued.current) {
            queued.current = false;
            save();
          } else {
            setSaveState(timer.current === undefined ? 'saved' : 'pending');
          }
        },
        onError: () => {
          inFlight.current = false;
          queued.current = false;
          sent.current = null;
          sync();
          setSaveState('error');
        },
      },
    );
  }

  const change = (next: B) => {
    draw(next);
    setSaveState('pending');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      save();
    }, SAVE_DELAY_MS);
  };

  return { value, saveState, change, retry: save, error: saver.error };
}
