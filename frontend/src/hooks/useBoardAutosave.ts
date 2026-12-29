import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { boardSaver } from '../lib/boardSaver';
import type { BoardBody, BoardShape, ChangesSave } from '../types/boardChanges';

export { SAVE_DELAY_MS, type SaveState } from '../lib/boardSaver';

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
 *
 * Leaving the page or hiding it sends what is waiting at once, and closing the
 * tab with something unsaved has the browser ask first (ticket #527), unless
 * the save failed and the viewer has lost the right to it (a 403, or `mayEdit`,
 * which is not the page being read-only for its width): then they are told
 * once. The copy and its saves are a `BoardSaver`, which outlives the page
 * until they are done; `mapKey` finds it again when the page comes back before
 * that.
 */
export function useBoardAutosave<B extends BoardShape<B>, S extends { revision: number }>(
  stored: B,
  storedRevision: number,
  mutation: UseMutationResult<S, Error, ChangesSave<B>>,
  toBody: (board: B) => BoardBody<B>,
  boardOf: (saved: S) => B,
  mapKey: string,
  mayEdit: boolean,
) {
  const queryClient = useQueryClient();
  const [saver] = useState(() => boardSaver<B, S>(queryClient, mapKey, stored, storedRevision));
  const { held, released } = usePointerHeld();
  useEffect(() => saver.wire({ send: mutation.mutateAsync, toBody, boardOf, mayEdit, held }));
  const copy = useSyncExternalStore(saver.open, saver.read);

  useEffect(() => {
    saver.learn(stored, storedRevision);
    // A save that waited for the pointer, or for the answer to be taken in.
    saver.resume();
    // `stored` is built anew at every render: `learn` compares its lists. It
    // runs again when a pointer is released.
  }, [saver, stored, storedRevision, released]);

  return { ...copy, change: saver.change, retry: saver.save };
}
