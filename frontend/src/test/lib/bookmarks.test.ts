import { describe, expect, it } from 'vitest';
import {
  applyLayout,
  bookmarksIn,
  dropLayout,
  layoutOf,
  moveToGroup,
  moveWithin,
  reorderGroups,
  toBookmarks,
  toHighlight,
  ungroupedOf,
  UNGROUPED,
} from '../../lib/bookmarks';
import { rawBookmark, rawBookmarks } from '../bookmarkFixtures';

const list = toBookmarks(rawBookmarks());

describe('bookmarks arrangement (ticket 90)', () => {
  it('reads the API shape', () => {
    const one = toBookmarks(rawBookmarks({ bookmarks: [rawBookmark('x', 'gm', { is_new: true })], read_only: true }));
    expect(one.readOnly).toBe(true);
    expect(one.bookmarks[0]).toMatchObject({ id: 'x', groupId: 'gm', isNew: true, document: { id: 'doc-x', tagIds: [] } });
    expect(toHighlight({ highlighted_user_ids: ['u1'], eligible_user_ids: ['u1', 'u2'] })).toEqual({
      highlightedUserIds: ['u1'],
      eligibleUserIds: ['u1', 'u2'],
    });
  });

  it('splits ungrouped and grouped bookmarks', () => {
    expect(ungroupedOf(list).map((b) => b.id)).toEqual(['a']);
    expect(bookmarksIn(list, 'g1').map((b) => b.id)).toEqual(['b', 'c']);
    expect(layoutOf(list)).toEqual({
      groups: [
        { id: 'g1', bookmarkIds: ['b', 'c'] },
        { id: 'gm', bookmarkIds: [] },
      ],
      ungrouped: ['a'],
    });
  });

  it('moves a bookmark to the end of another group, and back to no group', () => {
    const moved = moveToGroup(list, 'a', 'gm');
    expect(moved.ungrouped).toEqual([]);
    expect(moved.groups[1].bookmarkIds).toEqual(['a']);
    expect(moveToGroup(list, 'b', null).ungrouped).toEqual(['a', 'b']);
  });

  it('moves a bookmark up or down inside its group, never past the ends', () => {
    expect(moveWithin(list, 'c', -1).groups[0].bookmarkIds).toEqual(['c', 'b']);
    expect(moveWithin(list, 'c', 1).groups[0].bookmarkIds).toEqual(['b', 'c']);
  });

  it('reorders the groups', () => {
    expect(reorderGroups(list, ['gm', 'g1']).groups.map((g) => g.id)).toEqual(['gm', 'g1']);
  });

  it('applies a layout to show before the server answers', () => {
    const next = applyLayout(list, moveToGroup(list, 'a', 'g1'));
    expect(bookmarksIn(next, 'g1').map((b) => b.id)).toEqual(['b', 'c', 'a']);
    expect(ungroupedOf(next)).toEqual([]);
  });

  it('skips ids it does not know, in a layout and in a new group order', () => {
    const next = applyLayout(list, { groups: [{ id: 'g1', bookmarkIds: ['b', 'zz'] }, { id: 'gone', bookmarkIds: [] }], ungrouped: ['a'] });
    expect(next.groups.map((g) => g.id)).toEqual(['g1']);
    expect(next.bookmarks.map((b) => b.id)).toEqual(['a', 'b']);
    expect(reorderGroups(list, ['gm', 'gone']).groups.map((g) => g.id)).toEqual(['gm']);
  });

  it('drops a dragged bookmark on another bookmark or on a container', () => {
    expect(dropLayout(list, 'a', 'a')).toBeNull();
    expect(dropLayout(list, 'c', 'b')?.groups[0].bookmarkIds).toEqual(['c', 'b']);
    const onOther = dropLayout(list, 'a', 'c');
    expect(onOther?.ungrouped).toEqual([]);
    expect(onOther?.groups[0].bookmarkIds).toEqual(['b', 'a', 'c']);
    const onContainer = dropLayout(list, 'b', UNGROUPED);
    expect(onContainer?.ungrouped).toEqual(['a', 'b']);
    expect(dropLayout(list, 'a', 'gm')?.groups[1].bookmarkIds).toEqual(['a']);
    expect(dropLayout(list, 'zzz', 'a')).toBeNull();
  });
});
