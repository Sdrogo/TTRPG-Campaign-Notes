import { useMediaQuery } from '@mantine/hooks';

/**
 * Below 48em (768 px), where Session 0's heading is its phone layout (#552).
 * Strictly below: from 768 px up the heading is the desktop one (AC11), so
 * this is not the app's usual `(max-width: 48em)`. The `.sz-*` rules in
 * `index.css` that go with it use the same query.
 */
export const SZ_PHONE_QUERY = '(max-width: 47.99em)';

/** Whether the viewport is a phone's for Session 0's heading (`SZ_PHONE_QUERY`), known on the first render. */
export function useSessionZeroPhone(): boolean {
  return useMediaQuery(SZ_PHONE_QUERY, false, { getInitialValueInEffect: false });
}
