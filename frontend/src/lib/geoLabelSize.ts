import { useSyncExternalStore } from 'react';
import type { LabelSize } from '../types/geoMap';
import { signedInUserId } from './auth';
import { DEMO_USER_ID, isDemoMode } from './demo/demoMode';
import { LABEL_SIZES } from './geoLabels';
import { viewAsUser } from './viewAs';

// A member's own size for the names of a geographic map (ticket #543): kept
// in this browser, per member and per map, and never sent to the backend.
// The map's size, which its managers set for everyone, is the map's
// `labelSize`.

const PREFIX = 'ttrpg.geoLabelSize.';
const listeners = new Set<() => void>();

/**
 * Whose choice is read and written: the signed-in member (the sample Room's
 * Master in the Demo), so another member using the same browser starts from
 * the map's size. While the Master previews the Room as a member ("View
 * as") it is the preview's own, kept apart from the Master's and from what
 * that member chooses when signed in here. Null when nobody is signed in.
 */
function viewer(): string | null {
  const userId = isDemoMode() ? DEMO_USER_ID : signedInUserId();
  const previewed = viewAsUser();
  return userId && previewed ? `${userId}.as.${previewed}` : userId;
}

function keyOf(mapId: string): string | null {
  const who = viewer();
  return who && `${PREFIX}${who}.${mapId}`;
}

/** The size the viewer chose on this device for the map, or null when it follows the map's. */
export function ownLabelSize(mapId: string): LabelSize | null {
  const key = keyOf(mapId);
  if (!key) return null;
  try {
    const stored = window.localStorage.getItem(key);
    return LABEL_SIZES.find((size) => size === stored) ?? null;
  } catch {
    return null;
  }
}

/** Remembers the viewer's choice for the map on this device, or forgets it with null, and tells every reader. */
export function setOwnLabelSize(mapId: string, size: LabelSize | null): void {
  const key = keyOf(mapId);
  try {
    if (key && size) window.localStorage.setItem(key, size);
    else if (key) window.localStorage.removeItem(key);
    // The key had no member in it before the feature was released: whoever it was for, it is dropped.
    window.localStorage.removeItem(PREFIX + mapId);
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
