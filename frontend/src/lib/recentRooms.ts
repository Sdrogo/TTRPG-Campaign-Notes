import { compareNames } from './sorting';

/**
 * The Rooms opened on this device, newest first (ticket 85 Decision 5), so
 * the home page's Rooms card lists the ones in play first. Kept in
 * `localStorage` only: nothing goes to the server. Storage can be missing or
 * full (private window, blocked site data): every access is guarded and the
 * card then falls back to the names' order.
 */

const STORAGE_KEY = 'ttrpg.recentRooms';
/** More than anyone has Rooms; old ids fall off the end. */
const MAX_REMEMBERED = 50;

/** The ids of the Rooms opened here, newest first. */
export function readRecentRooms(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** Puts `roomId` first, once. */
export function recordRoomVisit(roomId: string): void {
  const ids = [roomId, ...readRecentRooms().filter((id) => id !== roomId)].slice(0, MAX_REMEMBERED);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Nothing to do: the card keeps the names' order.
  }
}

/**
 * `items` ordered by when their Room was last opened here, newest first;
 * Rooms never opened here follow, by name.
 */
export function sortByRecent<T>(items: T[], idOf: (item: T) => string, nameOf: (item: T) => string): T[] {
  const rank = new Map(readRecentRooms().map((id, index) => [id, index]));
  return [...items].sort((a, b) => {
    const ra = rank.get(idOf(a));
    const rb = rank.get(idOf(b));
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return compareNames(nameOf(a), nameOf(b));
  });
}
