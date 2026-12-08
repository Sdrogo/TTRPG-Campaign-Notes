import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_RECENT_POST_AS,
  characterRank,
  highlightMatch,
  mentionedDocumentIds,
  postAsSections,
  pushRecentPostAs,
  readRecentPostAs,
  searchCharacters,
  withTag,
} from '../../lib/postAs';
import { character } from '../fixtures';

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('recent speakers (spec 88 D3)', () => {
  it('starts empty, and puts the latest first without repeats', () => {
    expect(readRecentPostAs('room-1')).toEqual([]);

    pushRecentPostAs('room-1', 'a');
    pushRecentPostAs('room-1', 'b');
    pushRecentPostAs('room-1', 'a');

    expect(readRecentPostAs('room-1')).toEqual(['a', 'b']);
    expect(readRecentPostAs('room-2')).toEqual([]);
  });

  it('keeps at most a few, and ignores writing as yourself', () => {
    for (let i = 0; i < MAX_RECENT_POST_AS + 2; i += 1) pushRecentPostAs('room-1', `d${i}`);
    pushRecentPostAs('room-1', null);

    expect(readRecentPostAs('room-1')).toEqual(['d6', 'd5', 'd4', 'd3', 'd2']);
  });

  it('reads junk or a non-list as nothing, and skips what is not an id', () => {
    localStorage.setItem('postAsRecent:room-1', '{oops');
    expect(readRecentPostAs('room-1')).toEqual([]);
    localStorage.setItem('postAsRecent:room-1', '{"a":1}');
    expect(readRecentPostAs('room-1')).toEqual([]);
    localStorage.setItem('postAsRecent:room-1', '["a", 3]');
    expect(readRecentPostAs('room-1')).toEqual(['a']);
  });

  it('survives storage that refuses writes', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });

    expect(() => pushRecentPostAs('room-1', 'a')).not.toThrow();
  });
});

describe('mentionedDocumentIds', () => {
  it('lists each mentioned Document once, in order, and skips other text', () => {
    expect(
      mentionedDocumentIds([
        `Vedi #[B](doc:${ID_B}) e #[A](doc:${ID_A})`,
        `Ancora #[B](doc:${ID_B})`,
        'niente',
      ]),
    ).toEqual([ID_B, ID_A]);
  });
});

describe('filtering and ranking', () => {
  const kaito = character({ documentId: 'k', name: 'Kaito', subtitle: 'Fixer', tagIds: ['npc'] });
  const aria = character({ documentId: 'a', name: 'Aria', subtitle: null });
  const zed = character({ documentId: 'z', name: 'Zed Okai', subtitle: 'Il kaiser' });

  it('filters by Main Tag, or keeps all without one', () => {
    expect(withTag([kaito, aria], 'npc')).toEqual([kaito]);
    expect(withTag([kaito, aria], null)).toEqual([kaito, aria]);
  });

  it('ranks the name before the subtitle, and misses as null', () => {
    expect(characterRank(kaito, 'kai')).toBe(0);
    expect(characterRank(zed, 'okai')).toBe(1);
    expect(characterRank(kaito, 'fix')).toBe(3);
    expect(characterRank(aria, 'fix')).toBeNull();
    expect(characterRank(kaito, 'zzz')).toBeNull();
  });

  it('searches best match first, then A-Z; a blank query keeps all A-Z', () => {
    expect(searchCharacters([zed, aria, kaito], 'kai')).toEqual([kaito, zed]);
    expect(searchCharacters([zed, kaito, aria], '  ')).toEqual([aria, kaito, zed]);
  });

  it('splits into recent, mentioned and all, skipping unknown ids', () => {
    expect(postAsSections([zed, aria, kaito], ['k', 'gone'], ['a'])).toEqual({
      recent: [kaito],
      mentioned: [aria],
      all: [aria, kaito, zed],
    });
  });
});

describe('highlightMatch', () => {
  it('cuts around the match, accents and case ignored', () => {
    expect(highlightMatch('Città Alta', 'citta')).toEqual([
      { text: 'Città', match: true },
      { text: ' Alta', match: false },
    ]);
    expect(highlightMatch('Kaito', 'ait')).toEqual([
      { text: 'K', match: false },
      { text: 'ait', match: true },
      { text: 'o', match: false },
    ]);
  });

  it('returns the whole text when there is no query or no match', () => {
    expect(highlightMatch('Kaito', ' ')).toEqual([{ text: 'Kaito', match: false }]);
    expect(highlightMatch('Kaito', 'zz')).toEqual([{ text: 'Kaito', match: false }]);
  });
});
