import { useCallback, useSyncExternalStore } from 'react';
import { currentLanguage } from '../i18n';
import type { NameChoices, NameGender } from '../types/nameGenerator';
import { defaultNameCulture, nameCulture } from './nameCultures';

const STORAGE_KEY = 'ttrpg.nameGenerator';
const GENDERS: readonly NameGender[] = ['any', 'female', 'male'];
const listeners = new Set<() => void>();

/** What a browser starts with: the UI language's culture, any gender, full names, Latin letters. */
function defaults(): NameChoices {
  return { culture: defaultNameCulture(currentLanguage()), gender: 'any', full: true, latin: true };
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
 * The generator's choices on this browser (AC7, design decision 3): one set, shared by
 * the Name field and the description editor, and `update` to change some of them.
 */
export function useNameChoices(): [NameChoices, (patch: Partial<NameChoices>) => void] {
  const choices = useSyncExternalStore(subscribe, read, defaults);
  const update = useCallback((patch: Partial<NameChoices>) => write({ ...read(), ...patch }), []);
  return [choices, update];
}
