import type { NameCultureId } from '../types/nameGenerator';
import { compareNames } from './sorting';

/**
 * How a culture's names are written: in Latin letters only, in both Latin letters and
 * its own script (the switch of AC6), or in its own script only (Korean, Arabic).
 */
export type NameScript = 'latin' | 'both' | 'hangul' | 'arabic';

/** One nationality of the picker. */
export interface NameCulture {
  id: NameCultureId;
  /** `ui`: one of the 13 cultures of the 12 UI languages, listed first; `other`: the rest. */
  group: 'ui' | 'other';
  script: NameScript;
  /**
   * The culture's own name for itself, the same in every UI language: search matches it
   * ("日本"), and a culture not written in Latin letters shows it beside its label.
   */
  native: string;
}

/**
 * The closed list of ticket #494 (Decisions 2), the same ids as the backend's. Labels
 * come from `nameGenerator.cultures.<id>` in the locale files.
 */
export const NAME_CULTURES: readonly NameCulture[] = [
  { id: 'american', group: 'ui', script: 'latin', native: 'American' },
  { id: 'british', group: 'ui', script: 'latin', native: 'British' },
  { id: 'italian', group: 'ui', script: 'latin', native: 'Italiano' },
  { id: 'german', group: 'ui', script: 'latin', native: 'Deutsch' },
  { id: 'spanish', group: 'ui', script: 'latin', native: 'Español' },
  { id: 'french', group: 'ui', script: 'latin', native: 'Français' },
  { id: 'dutch', group: 'ui', script: 'latin', native: 'Nederlands' },
  { id: 'polish', group: 'ui', script: 'latin', native: 'Polski' },
  { id: 'portuguese', group: 'ui', script: 'latin', native: 'Português' },
  { id: 'russian', group: 'ui', script: 'both', native: 'Русский' },
  { id: 'japanese', group: 'ui', script: 'both', native: '日本語' },
  { id: 'korean', group: 'ui', script: 'hangul', native: '한국어' },
  { id: 'chinese', group: 'ui', script: 'both', native: '中文' },
  { id: 'irish', group: 'other', script: 'latin', native: 'Gaeilge' },
  { id: 'swedish', group: 'other', script: 'latin', native: 'Svenska' },
  { id: 'norwegian', group: 'other', script: 'latin', native: 'Norsk' },
  { id: 'danish', group: 'other', script: 'latin', native: 'Dansk' },
  { id: 'finnish', group: 'other', script: 'latin', native: 'Suomi' },
  { id: 'czech', group: 'other', script: 'latin', native: 'Čeština' },
  { id: 'hungarian', group: 'other', script: 'latin', native: 'Magyar' },
  { id: 'greek', group: 'other', script: 'both', native: 'Ελληνικά' },
  { id: 'turkish', group: 'other', script: 'latin', native: 'Türkçe' },
  { id: 'arabic', group: 'other', script: 'arabic', native: 'العربية' },
  { id: 'indian', group: 'other', script: 'latin', native: 'भारतीय' },
  { id: 'mexican', group: 'other', script: 'latin', native: 'Mexicano' },
  { id: 'brazilian', group: 'other', script: 'latin', native: 'Brasileiro' },
];

const BY_ID = new Map(NAME_CULTURES.map((culture) => [culture.id, culture]));

/** The culture with this id, or undefined for anything outside the closed list. */
export function nameCulture(id: string): NameCulture | undefined {
  return BY_ID.get(id as NameCultureId);
}

/** The culture a first visit starts on: the one of the UI language. */
export function defaultNameCulture(language: string): NameCultureId {
  const byLanguage: Record<string, NameCultureId> = {
    it: 'italian',
    en: 'british',
    de: 'german',
    es: 'spanish',
    fr: 'french',
    nl: 'dutch',
    pl: 'polish',
    'pt-PT': 'portuguese',
    ru: 'russian',
    ja: 'japanese',
    'zh-Hans': 'chinese',
    ko: 'korean',
  };
  return byLanguage[language] ?? 'british';
}

/** `text` lowercased without accents, so "pol" finds "Polônia" and "ceca" "Čeština". */
export function foldForSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{Mn}/gu, '').toLocaleLowerCase();
}

/** Whether a search matches a culture's label in the UI language or its own name. */
export function cultureMatches(search: string, label: string, culture: NameCulture): boolean {
  const query = foldForSearch(search.trim());
  return !query || foldForSearch(label).includes(query) || foldForSearch(culture.native).includes(query);
}

/** A group of the picker: its cultures with their labels, alphabetical in the UI language. */
export interface NameCultureGroup {
  group: NameCulture['group'];
  cultures: { culture: NameCulture; label: string }[];
}

/**
 * The picker's two groups, "Ex Libris's languages" then "Others", each sorted by label
 * with the shared natural sort (#473), keeping only what `search` matches; an empty
 * group is dropped.
 */
export function nameCultureGroups(label: (id: NameCultureId) => string, search = ''): NameCultureGroup[] {
  return (['ui', 'other'] as const)
    .map((group) => ({
      group,
      cultures: NAME_CULTURES.filter((culture) => culture.group === group)
        .map((culture) => ({ culture, label: label(culture.id) }))
        .filter(({ culture, label: text }) => cultureMatches(search, text, culture))
        .sort((a, b) => compareNames(a.label, b.label)),
    }))
    .filter((entry) => entry.cultures.length > 0);
}
