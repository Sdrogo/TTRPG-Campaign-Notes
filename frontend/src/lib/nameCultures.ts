import type { NameCultureId } from '../types/nameGenerator';
import { compareNames } from './sorting';

/**
 * How a culture's names are written: in Latin letters only, in both Latin letters and
 * its own script (the switch), or in its own script only (Arabic, Hebrew, Hindi...).
 */
export type NameScript = 'latin' | 'both' | 'only';

/** A script other than the Latin one: the row's tag (`nameGenerator.scripts.<id>`). */
export type NameWriting =
  | 'cyrillic'
  | 'greek'
  | 'arabic'
  | 'persian'
  | 'hebrew'
  | 'armenian'
  | 'georgian'
  | 'devanagari'
  | 'gujarati'
  | 'odia'
  | 'tamil'
  | 'sinhala'
  | 'bengali'
  | 'thai'
  | 'japanese'
  | 'hangul'
  | 'chinese';

/**
 * The picker's groups (ticket #496, design direction A): the cultures of the 12 UI
 * languages, then seven areas (`nameGenerator.groups.<area>`).
 */
export type NameArea = 'ui' | 'europe' | 'caucasus' | 'mena' | 'southAsia' | 'eastAsia' | 'africa' | 'americas';

/** The order of the groups under "Recently used". */
export const NAME_AREAS: readonly NameArea[] = [
  'ui',
  'europe',
  'caucasus',
  'mena',
  'southAsia',
  'eastAsia',
  'africa',
  'americas',
];

/** The scripts a culture is written only in ("Arabic script only", `nameGenerator.only.<id>`). */
export type NameOnlyWriting = Extract<
  NameWriting,
  'arabic' | 'persian' | 'hebrew' | 'devanagari' | 'gujarati' | 'odia' | 'tamil' | 'sinhala' | 'bengali'
>;

/** One nationality of the picker. */
export interface NameCulture {
  id: NameCultureId;
  area: NameArea;
  script: NameScript;
  /** The script that isn't Latin, for `both` and `only`; null for `latin`. */
  writing: NameWriting | null;
  /**
   * The culture's own name for itself, the same in every UI language: search matches it
   * ("日本", "ქართ"), and a culture not written in Latin letters shows it on its row.
   */
  native: string;
  /**
   * Faker has one list of first names for both genders in Latin letters (Thai, `en_TH`;
   * #496 answer): there the picker shows no gender control.
   */
  latinUngendered?: boolean;
}

function culture(
  id: NameCultureId,
  area: NameArea,
  native: string,
  script: NameScript = 'latin',
  writing: NameWriting | null = null,
): NameCulture {
  return { id, area, script, writing, native };
}

/**
 * The closed list of tickets #494 and #496, the same ids in the same order as the
 * backend's. Labels come from `nameGenerator.cultures.<id>` in the locale files.
 */
export const NAME_CULTURES: readonly NameCulture[] = [
  culture('american', 'ui', 'American'),
  culture('british', 'ui', 'British'),
  culture('italian', 'ui', 'Italiano'),
  culture('german', 'ui', 'Deutsch'),
  culture('spanish', 'ui', 'Español'),
  culture('french', 'ui', 'Français'),
  culture('dutch', 'ui', 'Nederlands'),
  culture('polish', 'ui', 'Polski'),
  culture('portuguese', 'ui', 'Português'),
  culture('russian', 'ui', 'Русский', 'both', 'cyrillic'),
  culture('japanese', 'ui', '日本語', 'both', 'japanese'),
  // Since #537: the backend romanizes Hangul with its own table.
  culture('korean', 'ui', '한국어', 'both', 'hangul'),
  culture('chinese', 'ui', '中文', 'both', 'chinese'),
  culture('irish', 'europe', 'Gaeilge'),
  culture('swedish', 'europe', 'Svenska'),
  culture('norwegian', 'europe', 'Norsk'),
  culture('danish', 'europe', 'Dansk'),
  culture('finnish', 'europe', 'Suomi'),
  culture('czech', 'europe', 'Čeština'),
  culture('hungarian', 'europe', 'Magyar'),
  culture('greek', 'europe', 'Ελληνικά', 'both', 'greek'),
  culture('turkish', 'mena', 'Türkçe'),
  culture('arabic', 'mena', 'العربية', 'only', 'arabic'),
  culture('indian', 'southAsia', 'भारतीय'),
  culture('mexican', 'americas', 'Mexicano'),
  culture('brazilian', 'americas', 'Brasileiro'),
  // Ticket #496.
  culture('austrian', 'europe', 'Österreichisch'),
  culture('swiss_german', 'europe', 'Schweizerisch'),
  culture('liechtensteiner', 'europe', 'Liechtensteinisch'),
  culture('luxembourgish', 'europe', 'Lëtzebuergesch'),
  culture('belgian_french', 'europe', 'Belge'),
  culture('swiss_french', 'europe', 'Suisse romand'),
  culture('flemish', 'europe', 'Vlaams'),
  culture('irish_english', 'europe', 'Irish English'),
  culture('catalan', 'europe', 'Català'),
  culture('icelandic', 'europe', 'Íslenska'),
  culture('estonian', 'europe', 'Eesti'),
  culture('latvian', 'europe', 'Latviešu'),
  culture('lithuanian', 'europe', 'Lietuvių'),
  culture('slovak', 'europe', 'Slovenčina'),
  culture('slovenian', 'europe', 'Slovenščina'),
  culture('croatian', 'europe', 'Hrvatski'),
  culture('romanian', 'europe', 'Română'),
  culture('bulgarian', 'europe', 'Български', 'both', 'cyrillic'),
  culture('macedonian', 'europe', 'Македонски', 'both', 'cyrillic'),
  culture('ukrainian', 'europe', 'Українська', 'both', 'cyrillic'),
  culture('armenian', 'caucasus', 'Հայերեն', 'both', 'armenian'),
  culture('georgian', 'caucasus', 'ქართული', 'both', 'georgian'),
  culture('azerbaijani', 'caucasus', 'Azərbaycanca'),
  culture('uzbek', 'caucasus', 'Oʻzbekcha'),
  culture('algerian_arabic', 'mena', 'جزائري', 'only', 'arabic'),
  culture('algerian_french', 'mena', 'Algérien'),
  culture('palestinian', 'mena', 'فلسطيني', 'only', 'arabic'),
  culture('saudi', 'mena', 'سعودي', 'only', 'arabic'),
  culture('persian', 'mena', 'فارسی', 'only', 'persian'),
  culture('israeli', 'mena', 'עברית', 'only', 'hebrew'),
  culture('hindi', 'southAsia', 'हिन्दी', 'only', 'devanagari'),
  culture('marathi', 'southAsia', 'मराठी', 'only', 'devanagari'),
  culture('gujarati', 'southAsia', 'ગુજરાતી', 'only', 'gujarati'),
  culture('odia', 'southAsia', 'ଓଡ଼ିଆ', 'only', 'odia'),
  culture('tamil', 'southAsia', 'தமிழ்', 'only', 'tamil'),
  culture('nepali', 'southAsia', 'नेपाली', 'only', 'devanagari'),
  culture('sinhalese', 'southAsia', 'සිංහල', 'only', 'sinhala'),
  culture('bangladeshi', 'southAsia', 'বাংলা', 'only', 'bengali'),
  culture('taiwanese', 'eastAsia', '臺灣', 'both', 'chinese'),
  { ...culture('thai', 'eastAsia', 'ไทย', 'both', 'thai'), latinUngendered: true },
  culture('vietnamese', 'eastAsia', 'Tiếng Việt'),
  culture('indonesian', 'eastAsia', 'Bahasa Indonesia'),
  culture('kenyan', 'africa', 'Kenyan'),
  culture('nigerian', 'africa', 'Nigerian'),
  culture('hausa', 'africa', 'Hausa'),
  culture('igbo', 'africa', 'Igbo'),
  culture('yoruba', 'africa', 'Yorùbá'),
  culture('ghanaian', 'africa', 'Twi'),
  culture('swahili', 'africa', 'Kiswahili'),
  culture('zulu', 'africa', 'isiZulu'),
  culture('canadian_french', 'americas', 'Canadien français'),
  culture('argentinian', 'americas', 'Argentino'),
  culture('chilean', 'americas', 'Chileno'),
  culture('colombian', 'americas', 'Colombiano'),
  culture('new_zealander', 'americas', 'New Zealander'),
];

const BY_ID = new Map(NAME_CULTURES.map((entry) => [entry.id, entry]));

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

/**
 * Where `search` is found in `text`, folded as `foldForSearch` does: the [start, end)
 * offsets in `text`, or null. The picker shows that part in bold.
 */
export function matchRange(text: string, search: string): [number, number] | null {
  const query = foldForSearch(search.trim());
  if (!query) return null;
  let folded = '';
  // For each code unit of `folded`, the offset in `text` of the character it comes from.
  const origin: number[] = [];
  let offset = 0;
  for (const char of text) {
    const piece = foldForSearch(char);
    folded += piece;
    for (let i = 0; i < piece.length; i++) origin.push(offset);
    offset += char.length;
  }
  origin.push(offset);
  const start = folded.indexOf(query);
  if (start < 0) return null;
  const last = origin[start + query.length - 1];
  const end = last + String.fromCodePoint(text.codePointAt(last)!).length;
  return [origin[start], end];
}

/** Whether a search matches a culture's label in the UI language or its own name. */
export function cultureMatches(search: string, label: string, entry: NameCulture): boolean {
  const query = foldForSearch(search.trim());
  return !query || foldForSearch(label).includes(query) || foldForSearch(entry.native).includes(query);
}

/** A group of the picker: its cultures with their labels. */
export interface NameCultureGroup {
  group: NameArea | 'recent';
  cultures: { culture: NameCulture; label: string }[];
}

/**
 * The picker's groups (ticket #496, direction A): "Recently used" (the `recent` ids, most
 * recent first) only while nothing is searched, then the UI languages and the seven areas,
 * each sorted by label with the shared natural sort (#473), keeping only what `search`
 * matches; an empty group is dropped.
 */
export function nameCultureGroups(
  label: (id: NameCultureId) => string,
  search = '',
  recent: readonly NameCultureId[] = [],
): NameCultureGroup[] {
  const groups: NameCultureGroup[] = [];
  if (!search.trim()) {
    groups.push({
      group: 'recent',
      cultures: recent.flatMap((id) => {
        const entry = nameCulture(id);
        return entry ? [{ culture: entry, label: label(id) }] : [];
      }),
    });
  }
  for (const area of NAME_AREAS) {
    groups.push({
      group: area,
      cultures: NAME_CULTURES.filter((entry) => entry.area === area)
        .map((entry) => ({ culture: entry, label: label(entry.id) }))
        .filter(({ culture: entry, label: text }) => cultureMatches(search, text, entry))
        .sort((a, b) => compareNames(a.label, b.label)),
    });
  }
  return groups.filter((entry) => entry.cultures.length > 0);
}
