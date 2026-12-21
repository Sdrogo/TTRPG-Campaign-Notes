import { useCallback, useSyncExternalStore } from 'react';
import { currentLanguage } from '../i18n';
import type { NameChoices, NameCultureId, NameGender } from '../types/nameGenerator';
import { defaultNameCulture, nameCulture } from './nameCultures';

const STORAGE_KEY = 'ttrpg.nameGenerator';
const GENDERS: readonly NameGender[] = ['any', 'female', 'male'];
/** How many nationalities "Recently used" keeps (ticket #496, design decision 2). */
export const RECENT_CULTURES = 3;
const listeners = new Set<() => void>();

/**
 * What a browser starts with: the UI language's culture, any gender, full names, Latin
 * letters, nothing recently used.
 */
function defaults(): NameChoices {
  return { culture: defaultNameCulture(currentLanguage()), gender: 'any', full: true, latin: true, recent: [] };
}

/** `ids` without repeats or unknown ids, at most `RECENT_CULTURES`. */
function recentList(ids: unknown[]): NameCultureId[] {
  const known = ids.flatMap((id) => (typeof id === 'string' && nameCulture(id) ? [nameCulture(id)!.id] : []));
  return [...new Set(known)].slice(0, RECENT_CULTURES);
}

// `useSyncExternalStore` needs the same object while nothing changed.
let cached: { raw: string | null; language: string; value: NameChoices } | null = null;

/**
 * The remembered choices, each value checked against the closed lists: anything else
 * (an old or edited entry) falls back to its default.
 */
function read(): NameChoices {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage blocked: the defaults.
  }
  const language = currentLanguage();
  if (cached && cached.raw === raw && cached.language === language) return cached.value;
  const value = defaults();
  try {
    const stored: unknown = raw ? JSON.parse(raw) : null;
    if (stored && typeof stored === 'object') {
      const entry = stored as Record<string, unknown>;
      if (typeof entry.culture === 'string' && nameCulture(entry.culture)) value.culture = nameCulture(entry.culture)!.id;
      if (GENDERS.includes(entry.gender as NameGender)) value.gender = entry.gender as NameGender;
      if (typeof entry.full === 'boolean') value.full = entry.full;
      if (typeof entry.latin === 'boolean') value.latin = entry.latin;
      // Choices saved before #496 have no list: nothing recently used yet.
      if (Array.isArray(entry.recent)) value.recent = recentList(entry.recent);
    }
  } catch {
    // Not JSON: the defaults.
  }
  cached = { raw, language, value };
  return value;
}

function write(choices: NameChoices): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(choices));
  } catch {
    // Storage blocked: the choices last until the page is closed.
    cached = { raw: null, language: currentLanguage(), value: choices };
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

/**
 * `current` with `patch` applied. A new culture goes first in `recent`, the one it
 * replaces second, so "Recently used" shows up with the first change of nationality.
 */
function changed(current: NameChoices, patch: Partial<Omit<NameChoices, 'recent'>>): NameChoices {
  const next = { ...current, ...patch };
  if (patch.culture && patch.culture !== current.culture) {
    next.recent = recentList([patch.culture, current.culture, ...current.recent]);
  }
  return next;
}

/**
 * The generator's choices on this browser (AC7, design decision 3): one set, shared by
 * the Name field and the description editor, and `update` to change some of them.
 */
export function useNameChoices(): [NameChoices, (patch: Partial<Omit<NameChoices, 'recent'>>) => void] {
  const choices = useSyncExternalStore(subscribe, read, defaults);
  const update = useCallback((patch: Partial<Omit<NameChoices, 'recent'>>) => write(changed(read(), patch)), []);
  return [choices, update];
}
