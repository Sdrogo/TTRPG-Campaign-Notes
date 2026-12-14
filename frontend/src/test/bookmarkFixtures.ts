import type { RawBookmarks } from '../lib/bookmarks';

type RawBookmark = RawBookmarks['bookmarks'][number];

/** One bookmark as the API sends it. */
export function rawBookmark(id: string, groupId: string | null = null, overrides: Partial<RawBookmark> = {}): RawBookmark {
  return {
    id,
    group_id: groupId,
    is_new: false,
    document: { id: `doc-${id}`, name: `Doc ${id}`, subtitle: null, tag_ids: [], image_url: null },
    ...overrides,
  };
}

/** A list with two groups (g1 custom, gm master) and three bookmarks: a ungrouped, b and c in g1. */
export function rawBookmarks(overrides: Partial<RawBookmarks> = {}): RawBookmarks {
  return {
    groups: [
      { id: 'g1', name: 'Sessione 12', color: 'gold', collapsed: false, kind: 'custom' },
      { id: 'gm', name: '', color: null, collapsed: false, kind: 'master' },
    ],
    bookmarks: [rawBookmark('a'), rawBookmark('b', 'g1'), rawBookmark('c', 'g1')],
    read_only: false,
    ...overrides,
  };
}
