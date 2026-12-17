import { describe, expect, it } from 'vitest';
import {
  bookmarkHref,
  bookmarkSections,
  dropTarget,
  moveLocally,
  placeFromKey,
  placeKey,
  pointsTo,
  sectionDropId,
  SPOTLIGHT,
  stepGroup,
  stepMove,
  targetOf,
  UNGROUPED,
} from '../../lib/bookmarks';
import type { Bookmark, Bookmarks } from '../../types/bookmark';

function bookmark(id: string, place: { groupId?: string; spotlight?: boolean } = {}): Bookmark {
  return {
    id,
    documentId: `doc-${id}`,
    groupId: place.groupId ?? null,
    inSpotlight: place.spotlight ?? false,
    isNew: false,
    name: id,
    subtitle: null,
    tagIds: [],
    imageUrl: null,
  };
}

// s1 in the spotlight group; a1, a2 in "A"; b1 in "B"; u1, u2 in no group.
const DATA: Bookmarks = {
  groups: [
    { id: 'A', name: 'Alfa' },
    { id: 'B', name: 'Beta' },
  ],
  bookmarks: [
    bookmark('s1', { spotlight: true }),
    bookmark('a1', { groupId: 'A' }),
    bookmark('a2', { groupId: 'A' }),
    bookmark('b1', { groupId: 'B' }),
    bookmark('u1'),
    bookmark('u2'),
  ],
};

const ids = (data: Bookmarks) => data.bookmarks.map((b) => `${placeKey({ groupId: b.groupId, spotlight: b.inSpotlight })}/${b.id}`);

describe('places', () => {
  it('names each place by one key and back', () => {
    for (const place of [SPOTLIGHT, UNGROUPED, { groupId: 'A', spotlight: false }]) {
      expect(placeFromKey(placeKey(place))).toEqual(place);
    }
    expect(placeKey(SPOTLIGHT)).toBe('spotlight');
    expect(placeKey({ groupId: 'A', spotlight: false })).toBe('group:A');
    expect(sectionDropId('ungrouped')).toBe('section:ungrouped');
  });
});

describe('bookmarkSections', () => {
  it('puts the spotlight group first, then the groups in order (empty ones too), then no group', () => {
    const sections = bookmarkSections({ ...DATA, groups: [...DATA.groups, { id: 'C', name: 'Vuoto' }] });
    expect(sections.map((s) => [s.key, s.bookmarks.map((b) => b.id)])).toEqual([
      ['spotlight', ['s1']],
      ['group:A', ['a1', 'a2']],
      ['group:B', ['b1']],
      ['group:C', []],
      ['ungrouped', ['u1', 'u2']],
    ]);
    expect(sections[1].group).toEqual({ id: 'A', name: 'Alfa' });
  });

  // Design v1: the spotlight group shows only when it holds something.
  it('leaves out an empty spotlight group but keeps "no group"', () => {
    const sections = bookmarkSections({ groups: [], bookmarks: [] });
    expect(sections.map((s) => s.key)).toEqual(['ungrouped']);
  });
});

describe('moveLocally', () => {
  it('moves a bookmark before another of a different place', () => {
    expect(ids(moveLocally(DATA, 'u2', { groupId: 'A', spotlight: false }, 'a2'))).toEqual([
      'spotlight/s1', 'group:A/a1', 'group:A/u2', 'group:A/a2', 'group:B/b1', 'ungrouped/u1',
    ]);
  });

  it('puts it last when there is no bookmark to go before, or an unknown one', () => {
    expect(ids(moveLocally(DATA, 'a1', UNGROUPED, null)).at(-1)).toBe('ungrouped/a1');
    expect(ids(moveLocally(DATA, 'a1', { groupId: 'B', spotlight: false }, 'gone'))).toContain('group:B/a1');
  });

  it('changes nothing for a bookmark it does not have, or a place that does not exist', () => {
    expect(moveLocally(DATA, 'zzz', UNGROUPED, null)).toBe(DATA);
    expect(ids(moveLocally(DATA, 'u1', { groupId: 'gone', spotlight: false }, null))).not.toContain('ungrouped/u1');
  });
});

describe('stepMove', () => {
  const items = DATA.bookmarks.slice(1, 3).concat(bookmark('a3', { groupId: 'A' }));

  it('moves up before the previous one, down before the one after the next', () => {
    expect(stepMove(items, 'a2', -1)).toEqual({ beforeId: 'a1' });
    expect(stepMove(items, 'a1', 1)).toEqual({ beforeId: 'a3' });
    expect(stepMove(items, 'a2', 1)).toEqual({ beforeId: null });
  });

  it('refuses at either end and for one not in the list', () => {
    expect(stepMove(items, 'a1', -1)).toBeNull();
    expect(stepMove(items, 'a3', 1)).toBeNull();
    expect(stepMove(items, 'zzz', 1)).toBeNull();
  });
});

describe('stepGroup', () => {
  it('swaps a group with its neighbour, and refuses at the ends', () => {
    expect(stepGroup(DATA.groups, 'B', -1)).toEqual(['B', 'A']);
    expect(stepGroup(DATA.groups, 'A', 1)).toEqual(['B', 'A']);
    expect(stepGroup(DATA.groups, 'A', -1)).toBeNull();
    expect(stepGroup(DATA.groups, 'B', 1)).toBeNull();
    expect(stepGroup(DATA.groups, 'zzz', 1)).toBeNull();
  });
});

describe('dropTarget', () => {
  it('drops on a row of another place: into it, before the row that follows', () => {
    // Dragged up onto a1: before it, in A.
    expect(dropTarget(DATA, 'u1', 'a1')).toEqual({ place: { groupId: 'A', spotlight: false }, beforeId: 'a1' });
    // Dragged down onto b1, the last of B: after it, last in B.
    expect(dropTarget(DATA, 'a1', 'b1')).toEqual({ place: { groupId: 'B', spotlight: false }, beforeId: null });
  });

  it('reorders inside a place', () => {
    expect(dropTarget(DATA, 'u2', 'u1')).toEqual({ place: UNGROUPED, beforeId: 'u1' });
    expect(dropTarget(DATA, 'a1', 'a2')).toEqual({ place: { groupId: 'A', spotlight: false }, beforeId: null });
  });

  it("drops on a section's heading: last in it", () => {
    expect(dropTarget(DATA, 'u1', 'section:group:B')).toEqual({ place: { groupId: 'B', spotlight: false }, beforeId: null });
    expect(dropTarget(DATA, 'a1', 'section:group:C')).toEqual({ place: { groupId: 'C', spotlight: false }, beforeId: null });
  });

  it('ignores a drop that moves nothing or is unknown', () => {
    expect(dropTarget(DATA, 'u1', 'u1')).toBeNull();
    expect(dropTarget(DATA, 'u2', 'section:ungrouped')).toBeNull();
    expect(dropTarget(DATA, 'zzz', 'u1')).toBeNull();
    expect(dropTarget(DATA, 'u1', 'zzz')).toBeNull();
  });

  // As on the backend: only a bookmark already spotlighted may be placed there.
  it('refuses to put a bookmark into the spotlight group, but lets a spotlighted one out', () => {
    expect(dropTarget(DATA, 'a1', 's1')).toBeNull();
    expect(dropTarget(DATA, 'a1', 'section:spotlight')).toBeNull();
    expect(dropTarget(DATA, 's1', 'u1')).toEqual({ place: UNGROUPED, beforeId: 'u2' });
  });
});

// Ticket #467: a bookmark points to a Document or a map, never both.
describe('targets', () => {
  const mapBookmark: Bookmark = { ...bookmark('m1'), documentId: null, map: { id: 'map-1', kind: 'free' } };

  it('reads the target from documentId or mapId', () => {
    expect(targetOf({ documentId: 'doc-1' })).toEqual({ kind: 'document', id: 'doc-1' });
    expect(targetOf({ mapId: 'map-1' })).toEqual({ kind: 'map', id: 'map-1' });
  });

  it('tells a map from a Document with the same id', () => {
    expect(pointsTo(mapBookmark, { kind: 'map', id: 'map-1' })).toBe(true);
    expect(pointsTo(mapBookmark, { kind: 'document', id: 'map-1' })).toBe(false);
    expect(pointsTo(bookmark('a1'), { kind: 'document', id: 'doc-a1' })).toBe(true);
    expect(pointsTo(bookmark('a1'), { kind: 'map', id: 'doc-a1' })).toBe(false);
  });

  it("leads to the map's page or the Document's", () => {
    expect(bookmarkHref('room-1', mapBookmark)).toBe('/rooms/room-1/maps/map-1');
    expect(bookmarkHref('room-1', bookmark('a1'))).toBe('/rooms/room-1/documents/doc-a1');
  });
});
