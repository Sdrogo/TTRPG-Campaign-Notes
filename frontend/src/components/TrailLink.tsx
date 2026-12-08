import { forwardRef } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { useBackState } from '../lib/backNav';

/**
 * A router `Link` that always carries the back trail (`useBackState`, spec 66),
 * so the page it opens goes back here. Use it as `component={TrailLink}` for any
 * link that opens a page of the Room from another page (ticket 84 Decision 2);
 * a `state` given by the caller wins.
 */
export const TrailLink = forwardRef<HTMLAnchorElement, LinkProps>(function TrailLink({ state, ...props }, ref) {
  const backState = useBackState();
  return <Link ref={ref} state={state ?? backState} {...props} />;
});
