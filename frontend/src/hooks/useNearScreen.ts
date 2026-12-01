import { useCallback, useEffect, useRef, useState } from 'react';

// How far outside the screen an element counts as "near" (spec 81): one
// screen height above and below. The browser's own `loading="lazy"` starts
// 1250-2500 px ahead, which on a grid of cards means many rows at once.
export const NEAR_SCREEN_MARGIN = '100% 0px 100% 0px';

export interface NearScreen {
  /** The element has come within one screen of the viewport (it stays true). */
  near: boolean;
  /** It was on screen itself when first seen, so its images go first. */
  onScreen: boolean;
}

/** Watches one element and reports when it first comes near the screen
 *  (spec 81). Without IntersectionObserver everything counts as near and
 *  on screen, so images still show. */
export function useNearScreen<T extends Element>(): [(node: T | null) => void, NearScreen] {
  const supported = typeof IntersectionObserver !== 'undefined';
  const [state, setState] = useState<NearScreen>(
    supported ? { near: false, onScreen: false } : { near: true, onScreen: true },
  );
  const [node, setNode] = useState<T | null>(null);
  const done = useRef(!supported);

  useEffect(() => {
    if (!node || done.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.find((e) => e.isIntersecting);
        if (!entry || done.current) return;
        done.current = true;
        const box = entry.boundingClientRect;
        const onScreen = box.bottom > 0 && box.top < window.innerHeight;
        setState({ near: true, onScreen });
        observer.disconnect();
      },
      { rootMargin: NEAR_SCREEN_MARGIN },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  const ref = useCallback((element: T | null) => setNode(element), []);
  return [ref, state];
}
