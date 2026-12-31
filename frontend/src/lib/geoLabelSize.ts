import { useSyncExternalStore } from 'react';
import type { LabelSize } from '../types/geoMap';
import { LABEL_SIZES } from './geoLabels';

// A member's own size for the names of a geographic map (ticket #543): kept
// in this browser, per map, and never sent to the backend. The map's size,
// which its managers set for everyone, is the map's `labelSize`.

const PREFIX = 'ttrpg.geoLabelSize.';
const listeners = new Set<() => void>();

/** The size chosen on this device for the map, or null when it follows the map's. */
export function ownLabelSize(mapId: string): LabelSize | null {
  try {
    const stored = window.localStorage.getItem(PREFIX + mapId);
    return LABEL_SIZES.find((size) => size === stored) ?? null;
  } catch {
    return null;
  }
}

/** Remembers the choice for the map on this device, or forgets it with null, and tells every reader. */
export function setOwnLabelSize(mapId: string, size: LabelSize | null): void {
  try {
    if (size) window.localStorage.setItem(PREFIX + mapId, size);
    else window.localStorage.removeItem(PREFIX + mapId);
  } catch {
    // Storage blocked: the names keep the map's size.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** The viewer's own size for the map's names, null while they follow the map's; follows a change made in another tab. */
export function useOwnLabelSize(mapId: string): LabelSize | null {
  return useSyncExternalStore(subscribe, () => ownLabelSize(mapId));
}
