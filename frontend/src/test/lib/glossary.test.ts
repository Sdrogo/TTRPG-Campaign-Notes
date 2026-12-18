import { describe, expect, it } from 'vitest';
import {
  filterGlossary,
  glossaryFormValues,
  glossaryLetter,
  groupByLetter,
  splitGlossaryTerms,
  termKey,
  toGlossaryBody,
} from '../../lib/glossary';
import type { GlossaryEntry } from '../../types/glossary';

function entry(over: Partial<GlossaryEntry> & { id: string; term: string }): GlossaryEntry {
  return {
    aliases: [],
    definition: '',
    visibility: 'room',
    selectiveUserIds: [],
    highlight: true,
    tagIds: [],
    documents: [],
    createdAt: '',
    updatedAt: '',
    canEdit: false,
    canDelete: false,
    ...over,
  };
}

const mist = entry({ id: 'mist', term: 'Mist', aliases: ['The Fog'] });
const strahd = entry({ id: 'strahd', term: 'Strahd von Zarovich', aliases: ['Strahd'] });

describe('termKey', () => {
  it('ignores case, accents and spacing', () => {
    expect(termKey('  Bärovia   MIST ')).toBe('barovia mist');
  });
});

describe('splitGlossaryTerms', () => {
  it('finds whole words, ignoring case, and keeps the written text', () => {
    const runs = splitGlossaryTerms('Beware the mist, and the THE FOG.', [mist], false);
    expect(runs.filter((run) => run.kind === 'glossary').map((run) => run.text)).toEqual([
      'mist',
      'THE FOG',
    ]);
    expect(runs.map((run) => run.text).join('')).toBe('Beware the mist, and the THE FOG.');
  });

  it('does not match inside another word or after a mention sign', () => {
    const runs = splitGlossaryTerms('Mistral and #Mist and @Mist and Mist.', [mist], false);
    expect(runs.filter((run) => run.kind === 'glossary')).toHaveLength(1);
  });

  it('highlights only the first occurrence of each entry across one text', () => {
    const used = new Set<string>();
    const first = splitGlossaryTerms('Mist, then mist.', [mist], true, used);
    const second = splitGlossaryTerms('More mist.', [mist], true, used);
    expect(first.filter((run) => run.kind === 'glossary')).toHaveLength(1);
    expect(second.filter((run) => run.kind === 'glossary')).toHaveLength(0);
  });

  it('prefers the longest word where two overlap', () => {
    const runs = splitGlossaryTerms('Strahd von Zarovich rules.', [strahd], false);
    expect(runs.find((run) => run.kind === 'glossary')?.text).toBe('Strahd von Zarovich');
  });

  it('skips entries that opt out', () => {
    const quiet = entry({ id: 'q', term: 'Mist', highlight: false });
    expect(splitGlossaryTerms('Mist.', [quiet])).toEqual([{ kind: 'text', text: 'Mist.' }]);
  });

  it('does not ignore accents: Tantō never lights up the word tanto', () => {
    const tanto = entry({ id: 't', term: 'Tantō', aliases: ['wakizashi'] });
    const marked = (text: string) =>
      splitGlossaryTerms(text, [tanto], false)
        .filter((run) => run.kind === 'glossary')
        .map((run) => run.text);
    expect(marked('Ogni tanto il migliore')).toEqual([]);
    expect(marked('Un TANTŌ e un tantō.')).toEqual(['TANTŌ', 'tantō']);
    expect(marked('Un caffè non è un Cafe')).toEqual([]);
  });

  it('matches a decomposed accent and keeps its offsets', () => {
    const cafe = entry({ id: 'c', term: 'Café' });
    const runs = splitGlossaryTerms('Un cafe\u0301 ok', [cafe], false);
    expect(runs.map((run) => run.text)).toEqual(['Un ', 'cafe\u0301', ' ok']);
    expect(splitGlossaryTerms('Un cafe ok', [cafe], false)).toHaveLength(1);
  });

  it('reads a lone accent mark, and a mark after a term makes another word', () => {
    const cafe = entry({ id: 'c', term: 'Cafe' });
    expect(splitGlossaryTerms('\u0301 cafe ok', [cafe], false).map((run) => run.kind)).toEqual([
      'text',
      'glossary',
      'text',
    ]);
    expect(splitGlossaryTerms('cafe\u0301 ok', [cafe], false)).toEqual([
      { kind: 'text', text: 'cafe\u0301 ok' },
    ]);
  });
});

describe('listing', () => {
  const entries = [mist, strahd, entry({ id: 'a', term: 'Àlpha', tagIds: ['t1'] }), entry({ id: 'n', term: '3 coins' })];

  it('files a term under its first letter without accents, symbols first', () => {
    expect(glossaryLetter('Àlpha')).toBe('A');
    expect(glossaryLetter('3 coins')).toBe('#');
    expect(groupByLetter(entries).map((group) => group.letter)).toEqual(['#', 'A', 'M', 'S']);
  });

  it('orders numbered terms by value within a letter (#473)', () => {
    const numbered = [entry({ id: 'p10', term: 'Patto 10' }), entry({ id: 'p2', term: 'Patto 2' })];
    expect(groupByLetter(numbered)[0].entries.map((e) => e.id)).toEqual(['p2', 'p10']);
  });

  it('filters by typed word on terms and aliases, and by every picked Tag', () => {
    expect(filterGlossary(entries, 'fog', []).map((e) => e.id)).toEqual(['mist']);
    expect(filterGlossary(entries, '', ['t1']).map((e) => e.id)).toEqual(['a']);
    expect(filterGlossary(entries, '', ['t1', 't2'])).toEqual([]);
  });
});

describe('glossaryFormValues', () => {
  it('turns an entry into the form values, linked Documents as ids', () => {
    const linked = entry({
      id: 'g',
      term: 'Mist',
      aliases: ['Fog'],
      tagIds: ['t1'],
      documents: [{ id: 'd1', name: 'Castle' }],
    });
    expect(glossaryFormValues(linked)).toMatchObject({
      term: 'Mist',
      aliases: ['Fog'],
      tagIds: ['t1'],
      documentIds: ['d1'],
      visibility: 'room',
      highlight: true,
    });
  });
});

describe('smaller cases', () => {
  it('ignores a word with no letters and finds a term that ends the text', () => {
    const runs = splitGlossaryTerms('the mist', [entry({ id: 'x', term: ' ' }), mist]);
    expect(runs.map((run) => run.text)).toEqual(['the ', 'mist']);
  });

  it('puts terms that start with no letter first, under #', () => {
    const groups = groupByLetter([mist, entry({ id: 'n', term: '9 Lives' })]);
    expect(groups.map((group) => group.letter)).toEqual(['#', 'M']);
  });

  it('keeps Selective grants in the body only for a Selective entry', () => {
    const values = { ...glossaryFormValues(mist), selectiveUserIds: ['u2'] };
    expect(toGlossaryBody({ ...values, visibility: 'selective' }).selective_user_ids).toEqual(['u2']);
    expect(toGlossaryBody({ ...values, visibility: 'room' }).selective_user_ids).toEqual([]);
  });
});
