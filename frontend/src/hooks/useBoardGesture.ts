import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** One kind of gesture on a map's board, a drag or a resize, as `useBoardGesture` follows it. */
export interface BoardGesture {
  start: () => void;
  /** The pointer was released, or React Flow gave the gesture up. */
  end: () => void;
  isGoing: () => boolean;
  /** Whether what React Flow reports belongs to a gesture given up and not yet released. */
  isGivenUp: () => boolean;
  /** Whether a pointer still holds it, given up or not. */
  isHeld: () => boolean;
  /** Whether the last gesture may be saved: false for one given up, also after its release. */
  counts: () => boolean;
  /** How many gestures a second finger gave up: when it grows, the board puts everything back. */
  interruptions: number;
}

/**
 * Follows a drag or a resize on a map's board, and gives it up when the board
 * turns read-only, or goes away, before the release (ticket #523), or when a
 * second finger touches the screen (ticket #525). React Flow keeps such a
 * gesture going, or stops it where it is without a word, and reports its moves
 * and its end: the board leaves them out while `isGivenUp`, and saves only
 * what `counts`. A gesture given up stays so if the board can be edited again
 * before the release; the next `start` begins afresh, unless a finger of a
 * touch with two is still down.
 *
 * Kept in refs, not in state: React Flow may still call the handlers of an
 * earlier render, even of a control or a page no longer there.
 */
export function useBoardGesture(editable: boolean): BoardGesture {
  const going = useRef(false);
  const fate = useRef<'counts' | 'givenUp' | 'over'>('counts');
  // From the second finger down until all are lifted.
  const crowded = useRef(false);
  const [interruptions, setInterruptions] = useState(0);
  useLayoutEffect(() => {
    if (!editable) return;
    // Runs when the board turns read-only, and when it goes away.
    return () => {
      if (going.current) fate.current = 'givenUp';
      going.current = false;
    };
  }, [editable]);

  const release = () => {
    if (fate.current === 'givenUp') fate.current = 'over';
  };
  useEffect(() => {
    // Heard before React Flow, which keeps the events of its gestures to itself.
    const count = ({ type, touches }: TouchEvent) => {
      if (touches.length > 1) crowded.current = true;
      else if (type === 'touchstart') crowded.current = false;
      if (crowded.current && going.current) {
        going.current = false;
        fate.current = 'givenUp';
        setInterruptions((times) => times + 1);
      }
      // Over only once all are lifted and React Flow has heard it too: with two
      // fingers on a card it tells the end more than once, or not at all.
      if (touches.length === 0) {
        setTimeout(() => {
          crowded.current = false;
          release();
        });
      }
    };
    const kinds = ['touchstart', 'touchend', 'touchcancel'] as const;
    for (const kind of kinds) window.addEventListener(kind, count, { capture: true, passive: true });
    return () => {
      for (const kind of kinds) window.removeEventListener(kind, count, { capture: true });
    };
  }, []);

  return {
    start: () => {
      going.current = !crowded.current;
      fate.current = crowded.current ? 'givenUp' : 'counts';
    },
    end: () => {
      going.current = false;
      if (!crowded.current) release();
    },
    isGoing: () => going.current,
    isGivenUp: () => fate.current === 'givenUp',
    isHeld: () => going.current || fate.current === 'givenUp',
    counts: () => fate.current === 'counts',
    interruptions,
  };
}
