import { useLayoutEffect, useRef } from 'react';

/** One kind of gesture on a map's board, a drag or a resize, as `useBoardGesture` follows it. */
export interface BoardGesture {
  start: () => void;
  /** The pointer was released, or React Flow gave the gesture up. */
  end: () => void;
  isGoing: () => boolean;
  /** Whether what React Flow reports belongs to a gesture given up and not yet released. */
  isGivenUp: () => boolean;
  /** Whether the last gesture may be saved: false for one given up, also after its release. */
  counts: () => boolean;
}

/**
 * Follows a drag or a resize on a map's board, and gives it up when the board
 * turns read-only, or goes away, before the release (ticket #523). React Flow
 * keeps such a gesture going whatever the board says, and reports its moves
 * and its end: the board leaves them out while `isGivenUp`, and saves only
 * what `counts`. A gesture given up stays so if the board can be edited again
 * before the release; the next `start` begins afresh.
 *
 * Kept in refs, not in state: React Flow may still call the handlers of an
 * earlier render, even of a control or a page no longer there.
 */
export function useBoardGesture(editable: boolean): BoardGesture {
  const going = useRef(false);
  const fate = useRef<'counts' | 'givenUp' | 'over'>('counts');
  useLayoutEffect(() => {
    if (!editable) return;
    // Runs when the board turns read-only, and when it goes away.
    return () => {
      if (going.current) fate.current = 'givenUp';
      going.current = false;
    };
  }, [editable]);
  return {
    start: () => {
      going.current = true;
      fate.current = 'counts';
    },
    end: () => {
      going.current = false;
      if (fate.current === 'givenUp') fate.current = 'over';
    },
    isGoing: () => going.current,
    isGivenUp: () => fate.current === 'givenUp',
    counts: () => fate.current === 'counts',
  };
}
