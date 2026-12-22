import { useEffect, useState } from 'react';

/**
 * How long a control a click has just shown takes no press, in milliseconds:
 * the time a double click may take.
 */
export const DOUBLE_CLICK_TIME = 500;

/**
 * For a control that a click on a map's board brings up under the pointer
 * (the relation card, the selected relation's handles): whether it may take
 * a press yet. The click that selects a relation may be the first of a
 * double click on one of its labels: the second must still reach the label,
 * to edit it, and never a control the first one has just put there (ticket
 * #500 after QA: an arrowhead changed, a fixed end was given back). False
 * for `DOUBLE_CLICK_TIME` after `shown` becomes true, and while it is false.
 */
export function usePressableSoon(shown: boolean): boolean {
  const [since, setSince] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setSince(true), DOUBLE_CLICK_TIME);
    return () => {
      clearTimeout(timer);
      setSince(false);
    };
  }, [shown]);
  return shown && since;
}
