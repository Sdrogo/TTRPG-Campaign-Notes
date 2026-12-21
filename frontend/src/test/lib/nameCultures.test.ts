import { describe, expect, it } from 'vitest';
import i18n, { setLanguage } from '../../i18n';
import {
  NAME_CULTURES,
  cultureMatches,
  defaultNameCulture,
  foldForSearch,
  nameCulture,
  nameCultureGroups,
} from '../../lib/nameCultures';
import type { NameCultureId } from '../../types/nameGenerator';

const label = (id: NameCultureId) => i18n.t(`nameGenerator.cultures.${id}`);

describe('nameCultures', () => {
  // The backend's closed list (app/domain/name_generator.py), in the same order.
  it('keeps the same ids as the backend', () => {
    expect(NAME_CULTURES.map((culture) => culture.id)).toEqual([
      'american', 'british', 'italian', 'german', 'spanish', 'french', 'dutch', 'polish',
      'portuguese', 'russian', 'japanese', 'korean', 'chinese', 'irish', 'swedish',
      'norwegian', 'danish', 'finnish', 'czech', 'hungarian', 'greek', 'turkish', 'arabic',
      'indian', 'mexican', 'brazilian',
    ]);
  });

  // AC5: the 13 cultures of the 12 UI languages come first.
  it('puts the UI languages first, each group alphabetical in the UI language', () => {
    const groups = nameCultureGroups(label);
    expect(groups.map((entry) => entry.group)).toEqual(['ui', 'other']);
    expect(groups[0].cultures.map((entry) => entry.label)).toEqual([
      'Americana', 'Britannica', 'Cinese', 'Coreana', 'Francese', 'Giapponese', 'Italiana',
      'Olandese', 'Polacca', 'Portoghese', 'Russa', 'Spagnola', 'Tedesca',
    ]);
    expect(groups[1].cultures[0].label).toBe('Araba');
    expect(groups[1].cultures).toHaveLength(13);
  });

  it('sorts in the language shown', async () => {
    await setLanguage('en');
    const [ui] = nameCultureGroups(label);
    expect(ui.cultures.slice(0, 3).map((entry) => entry.label)).toEqual(['American', 'British', 'Chinese']);
  });

  it('searches without accents, by label or by the culture own name', () => {
    expect(nameCultureGroups(label, 'GIAP')[0].cultures.map((entry) => entry.culture.id)).toEqual(['japanese']);
    expect(nameCultureGroups(label, '日本')[0].cultures.map((entry) => entry.culture.id)).toEqual(['japanese']);
    // "Čeština" and "Türkçe" found without their accents.
    expect(nameCultureGroups(label, 'cestina').flatMap((g) => g.cultures.map((c) => c.culture.id))).toEqual(['czech']);
    expect(cultureMatches('turkce', 'Turca', nameCulture('turkish')!)).toBe(true);
    expect(cultureMatches('', 'Turca', nameCulture('turkish')!)).toBe(true);
    // A group with nothing matching is dropped; nothing at all leaves no group.
    expect(nameCultureGroups(label, 'Svedese').map((g) => g.group)).toEqual(['other']);
    expect(nameCultureGroups(label, 'klingon')).toEqual([]);
  });

  it('folds accents and case', () => {
    expect(foldForSearch('Português')).toBe('portugues');
  });

  it('knows only the closed list', () => {
    expect(nameCulture('greek')?.script).toBe('both');
    expect(nameCulture('korean')?.script).toBe('hangul');
    expect(nameCulture('arabic')?.script).toBe('arabic');
    expect(nameCulture('klingon')).toBeUndefined();
  });

  // AC6: only Japanese, Chinese, Russian and Greek have both scripts.
  it('offers Latin letters or the original script for four cultures', () => {
    expect(NAME_CULTURES.filter((culture) => culture.script === 'both').map((culture) => culture.id)).toEqual([
      'russian', 'japanese', 'chinese', 'greek',
    ]);
  });

  it('starts on the culture of the UI language', () => {
    expect(defaultNameCulture('it')).toBe('italian');
    expect(defaultNameCulture('zh-Hans')).toBe('chinese');
    expect(defaultNameCulture('pt-PT')).toBe('portuguese');
    expect(defaultNameCulture('xx')).toBe('british');
  });
});
