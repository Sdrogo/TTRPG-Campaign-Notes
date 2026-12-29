import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * How long a control a press has just shown under the pointer takes no
 * press, in milliseconds: the time a double click may take.
 */
export const DOUBLE_CLICK_TIME = 500;

/**
 * How far from a control's box the press still counts as on it, in screen
 * pixels: the second press of a double click is not exactly on the first,
 * least of all with a finger. Measured with real touches (ticket #506): with
 * 40 px a tap on the label of a relation 150 px long held back both end
 * handles, 23 px from the finger; a double tap that strays farther than this
 * still opens the label under the handle it lands on (`EndHandle`).
 */
const PRESS_SLOP = { mouse: 8, touch: 12 };

/** The last press on a map's board: where, when, and with what. */
let lastPress: { x: number; y: number; at: number; slop: number } | null = null;

/**
 * Remembers a press on a map's board (`MapBoard` calls it for every pointer
 * down inside it, before anything else hears of it): the controls it brings
 * up read it in `usePressableSoon`.
 */
export function recordPress(event: { clientX: number; clientY: number; pointerType: string }): void {
  lastPress = {
    x: event.clientX,
    y: event.clientY,
    at: Date.now(),
    slop: event.pointerType === 'mouse' ? PRESS_SLOP.mouse : PRESS_SLOP.touch,
  };
}

/**
 * For a control that a press on a map's board brings up (the relation card,
 * the selected relation's handles): whether it may take a press yet. The
 * click that selects a relation may be the first of a double click on one of
 * its labels: the second must still reach the label, to edit it, and never a
 * control the first one has just put under the pointer (ticket #500 after
 * QA: an arrowhead changed, a fixed end was given back).
 *
 * So a control that appears where the board was just pressed takes no press
 * until `DOUBLE_CLICK_TIME` after that press; one that appears anywhere else
 * takes them at once, and a relation selected and grabbed by a handle
 * straight away is not ignored (ticket #500, QA re-check). `target` is the
 * control's element, measured when `shown` becomes true: pass false until it
 * is where it will stay. False while `shown` is.
 */
export function usePressableSoon(target: RefObject<Element | null>, shown: boolean): boolean {
  const [held, setHeld] = useState(false);
  // Before the browser paints, so the control never takes a press it must not.
  useLayoutEffect(() => {
    const element = target.current;
    if (!shown || !element || !lastPress) return;
    const { x, y, at, slop } = lastPress;
    const wait = at + DOUBLE_CLICK_TIME - Date.now();
    const box = element.getBoundingClientRect();
    // A control with no box on screen is under no pointer.
    const under =
      box.width > 0 &&
      box.height > 0 &&
      x >= box.left - slop &&
      x <= box.right + slop &&
      y >= box.top - slop &&
      y <= box.bottom + slop;
    if (wait <= 0 || !under) return;
    // oxlint-disable-next-line react/set-state-in-effect
    setHeld(true);
    const timer = setTimeout(() => setHeld(false), wait);
    return () => {
      clearTimeout(timer);
      setHeld(false);
    };
  }, [shown, target]);
  return shown && !held;
}
