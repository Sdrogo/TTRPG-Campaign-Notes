import { describe, expect, it } from 'vitest';
import i18n, { setLanguage } from '../../i18n';
import {
  NAME_AREAS,
  NAME_CULTURES,
  cultureMatches,
  defaultNameCulture,
  foldForSearch,
  matchRange,
  nameCulture,
  nameCultureGroups,
} from '../../lib/nameCultures';
import type { NameCultureId } from '../../types/nameGenerator';

const label = (id: NameCultureId) => i18n.t(`nameGenerator.cultures.${id}`);
const ids = (search: string) => nameCultureGroups(label, search).flatMap((g) => g.cultures.map((c) => c.culture.id));

describe('nameCultures', () => {
  // The backend's closed list (app/domain/name_generator.py), in the same order (AC1).
  it('keeps the same ids as the backend', () => {
    expect(NAME_CULTURES.map((culture) => culture.id)).toEqual([
      'american', 'british', 'italian', 'german', 'spanish', 'french', 'dutch', 'polish',
      'portuguese', 'russian', 'japanese', 'korean', 'chinese', 'irish', 'swedish',
      'norwegian', 'danish', 'finnish', 'czech', 'hungarian', 'greek', 'turkish', 'arabic',
      'indian', 'mexican', 'brazilian',
      // Ticket #496.
      'austrian', 'swiss_german', 'liechtensteiner', 'luxembourgish', 'belgian_french',
      'swiss_french', 'flemish', 'irish_english', 'catalan', 'icelandic', 'estonian',
      'latvian', 'lithuanian', 'slovak', 'slovenian', 'croatian', 'romanian', 'bulgarian',
      'macedonian', 'ukrainian', 'armenian', 'georgian', 'azerbaijani', 'uzbek',
      'algerian_arabic', 'algerian_french', 'palestinian', 'saudi', 'persian', 'israeli',
      'hindi', 'marathi', 'gujarati', 'odia', 'tamil', 'nepali', 'sinhalese', 'bangladeshi',
      'taiwanese', 'thai', 'vietnamese', 'indonesian', 'kenyan', 'nigerian',
      'hausa', 'igbo', 'yoruba', 'ghanaian', 'swahili', 'zulu', 'canadian_french',
      'argentinian', 'chilean', 'colombian', 'new_zealander',
    ]);
    expect(NAME_CULTURES).toHaveLength(81);
  });

  // AC2: "Ex Libris's languages" first, then the seven areas, each alphabetical.
  it('puts the UI languages first, then the areas, each alphabetical in the UI language', () => {
    const groups = nameCultureGroups(label);
    expect(groups.map((entry) => entry.group)).toEqual(NAME_AREAS);
    expect(groups.map((entry) => entry.cultures.length)).toEqual([13, 28, 4, 8, 9, 4, 8, 7]);
    expect(groups[0].cultures.map((entry) => entry.label)).toEqual([
      'Americana', 'Britannica', 'Cinese', 'Coreana', 'Francese', 'Giapponese', 'Italiana',
      'Olandese', 'Polacca', 'Portoghese', 'Russa', 'Spagnola', 'Tedesca',
    ]);
    expect(groups[2].cultures.map((entry) => entry.label)).toEqual(['Armena', 'Azera', 'Georgiana', 'Uzbeka']);
    // Every culture in exactly one group.
    const listed = groups.flatMap((entry) => entry.cultures.map((c) => c.culture.id));
    expect(new Set(listed).size).toBe(81);
    expect(listed).toHaveLength(81);
  });

  // AC2: the 13 former "Others" are each in their area.
  it('moves the former "Others" to their areas', () => {
    const area = (id: NameCultureId) => nameCulture(id)!.area;
    for (const id of ['irish', 'swedish', 'norwegian', 'danish', 'finnish', 'czech', 'hungarian', 'greek'] as const) {
      expect(area(id)).toBe('europe');
    }
    expect([area('turkish'), area('arabic')]).toEqual(['mena', 'mena']);
    expect(area('indian')).toBe('southAsia');
    expect([area('mexican'), area('brazilian')]).toEqual(['americas', 'americas']);
  });

  it('sorts in the language shown', async () => {
    await setLanguage('en');
    const [ui, europe] = nameCultureGroups(label);
    expect(ui.cultures.slice(0, 3).map((entry) => entry.label)).toEqual(['American', 'British', 'Chinese']);
    expect(europe.cultures.slice(0, 2).map((entry) => entry.label)).toEqual(['Bulgarian', 'Catalan']);
  });

  // Design decision 2: "Recently used" first, most recent first, and only with no search.
  it('shows the recently used nationalities on top while nothing is searched', () => {
    const groups = nameCultureGroups(label, '', ['georgian', 'italian']);
    expect(groups[0].group).toBe('recent');
    expect(groups[0].cultures.map((entry) => entry.label)).toEqual(['Georgiana', 'Italiana']);
    expect(groups.slice(1).map((entry) => entry.group)).toEqual(NAME_AREAS);
    expect(nameCultureGroups(label, 'georg', ['georgian']).map((entry) => entry.group)).toEqual(['caucasus']);
    expect(nameCultureGroups(label, '', [])[0].group).toBe('ui');
    expect(nameCultureGroups(label, '', ['klingon' as NameCultureId])[0].group).toBe('ui');
  });

  // AC3: by the label in the UI language or the culture's own name, in any group.
  it('searches without accents, by label or by the culture own name', () => {
    expect(ids('GIAP')).toEqual(['japanese']);
    expect(ids('日本')).toEqual(['japanese']);
    expect(ids('ქართ')).toEqual(['georgian']);
    expect(ids('Ελλ')).toEqual(['greek']);
    expect(ids('Հայ')).toEqual(['armenian']);
    expect(ids('zulu')).toEqual(['zulu']);
    expect(ids('tedesca')).toEqual(['german', 'austrian', 'liechtensteiner', 'swiss_german']);
    // "Čeština" and "Türkçe" found without their accents.
    expect(ids('cestina')).toEqual(['czech']);
    expect(cultureMatches('turkce', 'Turca', nameCulture('turkish')!)).toBe(true);
    expect(cultureMatches('', 'Turca', nameCulture('turkish')!)).toBe(true);
    // A group with nothing matching is dropped; nothing at all leaves no group.
    expect(nameCultureGroups(label, 'Svedese').map((g) => g.group)).toEqual(['europe']);
    expect(nameCultureGroups(label, 'klingon')).toEqual([]);
  });

  it('folds accents and case', () => {
    expect(foldForSearch('Português')).toBe('portugues');
  });

  // Design: the match in bold, found as the search finds it.
  it('finds where a search matches, accents ignored', () => {
    expect(matchRange('Georgiana', 'gior')).toBeNull();
    expect(matchRange('Georgiana', 'GEOR')).toEqual([0, 4]);
    expect(matchRange('Čeština', 'stin')).toEqual([2, 6]);
    expect(matchRange('Türkçe', 'urkc')).toEqual([1, 5]);
    expect(matchRange('ქართული', 'ქართ')).toEqual([0, 4]);
    // Outside the Basic Multilingual Plane, the whole character is kept.
    expect(matchRange('a𝔸b', '𝔸')).toEqual([1, 3]);
    expect(matchRange('Turca', '  ')).toBeNull();
  });

  it('knows only the closed list', () => {
    expect(nameCulture('greek')?.script).toBe('both');
    // #537: Korean has Latin letters too.
    expect(nameCulture('korean')).toMatchObject({ script: 'both', writing: 'hangul' });
    expect(nameCulture('arabic')).toMatchObject({ script: 'only', writing: 'arabic' });
    expect(nameCulture('italian')).toMatchObject({ script: 'latin', writing: null });
    expect(nameCulture('klingon')).toBeUndefined();
  });

  // AC5 and AC6: which cultures have both scripts, which only their own.
  it('offers Latin letters or the original script for twelve cultures', () => {
    const by = (script: string) => NAME_CULTURES.filter((culture) => culture.script === script).map((c) => c.id);
    expect(by('both')).toEqual([
      'russian', 'japanese', 'korean', 'chinese', 'greek', 'bulgarian', 'macedonian', 'ukrainian',
      'armenian', 'georgian', 'taiwanese', 'thai',
    ]);
    expect(by('only')).toEqual([
      'arabic', 'algerian_arabic', 'palestinian', 'saudi', 'persian', 'israeli',
      'hindi', 'marathi', 'gujarati', 'odia', 'tamil', 'nepali', 'sinhalese', 'bangladeshi',
    ]);
    // A culture not in Latin letters always says which script it is in.
    expect(NAME_CULTURES.every((culture) => (culture.script === 'latin') === (culture.writing === null))).toBe(true);
  });

  it('starts on the culture of the UI language', () => {
    expect(defaultNameCulture('it')).toBe('italian');
    expect(defaultNameCulture('zh-Hans')).toBe('chinese');
    expect(defaultNameCulture('pt-PT')).toBe('portuguese');
    expect(defaultNameCulture('xx')).toBe('british');
  });
});
