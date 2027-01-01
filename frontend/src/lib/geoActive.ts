import { useSyncExternalStore } from 'react';

/**
 * What the pointer and the keyboard are on, on a geographic map: the item
 * under the pointer and the place that has the keyboard's focus, each as
 * `kind:id` (`labelItemKey`), null for none.
 */
export interface GeoActive {
  hovered: string | null;
  focused: string | null;
}

/**
 * Where a geographic map keeps `GeoActive` (ticket #569): outside the
 * board's own state, so a hover or focus change draws again only what reads
 * it and sees a different answer (the place that gains the ring, the one
 * that loses it, the names), not the whole board with its strip and legend.
 */
export interface GeoActiveStore {
  get: () => GeoActive;
  /** Changes what is given; tells the readers only if something did change. */
  set: (change: Partial<GeoActive>) => void;
  /**
   * Has every reader look again though nothing here changed: what they work
   * out from it did (the names were placed again, so whether the hovered
   * place has a name to show may differ).
   */
  refresh: () => void;
  /** Calls `listener` at each change or refresh, until the function returned is called. */
  subscribe: (listener: () => void) => () => void;
}

/** A store with nothing hovered and nothing focused. */
export function createGeoActiveStore(): GeoActiveStore {
  let active: GeoActive = { hovered: null, focused: null };
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((listener) => listener());
  return {
    get: () => active,
    set: (change) => {
      const next = { ...active, ...change };
      if (next.hovered === active.hovered && next.focused === active.focused) return;
      active = next;
      tell();
    },
    refresh: tell,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * What `select` makes of the store, followed as it changes: the component
 * is drawn again only when the answer is a different one, so `select` gives
 * a string, a number, a boolean or null (or the same object for the same
 * answer).
 */
export function useGeoActive<T>(store: GeoActiveStore, select: (active: GeoActive) => T): T {
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}
