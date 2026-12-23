import { useMemo, useState } from 'react';
import { EMPTY_HISTORY, recordStep, takeStep, type BoardHistory } from '../lib/boardHistory';
import type { Board } from '../types/map';

/** Undo and redo as the board offers them (ticket #501): each is null when there is nothing to do. */
export interface BoardHistoryControls {
  undo: (() => void) | null;
  redo: (() => void) | null;
}

/**
 * The history of the editor's own changes to a free map since the page was
 * opened (ticket #501), around `useBoardAutosave`: every change goes through
 * the returned `change`, which remembers it and passes it on. Undo and redo
 * are ordinary changes, saved and sent to the other members like any other.
 * Letters typed in one go in a field pass the same `typing` object and are
 * undone together.
 */
export function useBoardHistory(
  value: Board,
  save: (next: Board) => void,
): { change: (next: Board, typing?: object) => void; history: BoardHistoryControls } {
  const [steps, setSteps] = useState<BoardHistory>(EMPTY_HISTORY);
  const undone = useMemo(() => takeStep(steps.done, value), [steps.done, value]);
  const redone = useMemo(() => takeStep(steps.undone, value), [steps.undone, value]);

  return {
    change: (next, typing) => {
      save(next);
      setSteps((current) => recordStep(current, value, next, typing));
    },
    history: {
      undo:
        undone &&
        (() => {
          save(undone.board);
          setSteps({ done: undone.rest, undone: [...steps.undone, { before: value, after: undone.board }] });
        }),
      redo:
        redone &&
        (() => {
          save(redone.board);
          setSteps({ done: [...steps.done, { before: value, after: redone.board }], undone: redone.rest });
        }),
    },
  };
}
