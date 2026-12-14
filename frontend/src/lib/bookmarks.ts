// Document bookmarks (ticket 90): the wire shapes, and the arrangement rules the panel
// applies before the server answers (optimistic updates).

import type { MapColor } from '../types/map';
import type {
  Bookmark,
  BookmarkGroup,
  BookmarkLayout,
  Bookmarks,
  DocumentHighlight,
} from '../types/bookmark';

/** `GET /rooms/{id}/bookmarks` as the API sends it. */
export interface RawBookmarks {
  groups: { id: string; name: string; color: MapColor | null; collapsed: boolean; kind: 'custom' | 'master' }[];
  bookmarks: {
    id: string;
    group_id: string | null;
    is_new: boolean;
    document: { id: string; name: string; subtitle: string | null; tag_ids: string[]; image_url: string | null };
  }[];
  read_only: boolean;
}

/** `GET .../documents/{id}/highlight` as the API sends it. */
export interface RawHighlight {
  highlighted_user_ids: string[];
  eligible_user_ids: string[];
}

/** The API's list in the app's shape. */
export function toBookmarks(raw: RawBookmarks): Bookmarks {
  return {
    groups: raw.groups.map((group) => ({ ...group })),
    bookmarks: raw.bookmarks.map((bookmark) => ({
      id: bookmark.id,
      groupId: bookmark.group_id,
      isNew: bookmark.is_new,
      document: {
        id: bookmark.document.id,
        name: bookmark.document.name,
        subtitle: bookmark.document.subtitle,
        tagIds: bookmark.document.tag_ids,
        imageUrl: bookmark.document.image_url,
      },
    })),
    readOnly: raw.read_only,
  };
}

/** The dialog's state in the app's shape. */
export function toHighlight(raw: RawHighlight): DocumentHighlight {
  return { highlightedUserIds: raw.highlighted_user_ids, eligibleUserIds: raw.eligible_user_ids };
}

/** The ungrouped bookmarks (shown first, with no heading), in order. */
export function ungroupedOf(list: Bookmarks): Bookmark[] {
  return list.bookmarks.filter((bookmark) => bookmark.groupId === null);
}

/** One group's bookmarks, in order. */
export function bookmarksIn(list: Bookmarks, groupId: string): Bookmark[] {
  return list.bookmarks.filter((bookmark) => bookmark.groupId === groupId);
}

/** The current arrangement, as `PUT .../layout` takes it. */
export function layoutOf(list: Bookmarks): BookmarkLayout {
  return {
    groups: list.groups.map((group) => ({ id: group.id, bookmarkIds: bookmarksIn(list, group.id).map((b) => b.id) })),
    ungrouped: ungroupedOf(list).map((b) => b.id),
  };
}

/** The list rearranged as `layout` says, to show before the server answers. */
export function applyLayout(list: Bookmarks, layout: BookmarkLayout): Bookmarks {
  const byId = new Map(list.bookmarks.map((b) => [b.id, b]));
  const groupsById = new Map(list.groups.map((g) => [g.id, g]));
  const place = (ids: string[], groupId: string | null) =>
    ids.flatMap((id) => {
      const bookmark = byId.get(id);
      return bookmark ? [{ ...bookmark, groupId }] : [];
    });
  return {
    ...list,
    groups: layout.groups.flatMap((g) => {
      const group = groupsById.get(g.id);
      return group ? [group] : [];
    }),
    bookmarks: [
      ...place(layout.ungrouped, null),
      ...layout.groups.flatMap((g) => place(g.bookmarkIds, g.id)),
    ],
  };
}

/** The layout with one bookmark moved to the end of a group (or of the ungrouped ones). */
export function moveToGroup(list: Bookmarks, bookmarkId: string, groupId: string | null): BookmarkLayout {
  const layout = layoutOf(list);
  const strip = (ids: string[]) => ids.filter((id) => id !== bookmarkId);
  const groups = layout.groups.map((g) => ({
    id: g.id,
    bookmarkIds: g.id === groupId ? [...strip(g.bookmarkIds), bookmarkId] : strip(g.bookmarkIds),
  }));
  const ungrouped = groupId === null ? [...strip(layout.ungrouped), bookmarkId] : strip(layout.ungrouped);
  return { groups, ungrouped };
}

/** The layout with one bookmark moved one place up (-1) or down (+1) inside its container. */
export function moveWithin(list: Bookmarks, bookmarkId: string, step: -1 | 1): BookmarkLayout {
  const shift = (ids: string[]) => {
    const from = ids.indexOf(bookmarkId);
    const to = from + step;
    if (from < 0 || to < 0 || to >= ids.length) return ids;
    const next = [...ids];
    [next[from], next[to]] = [next[to], next[from]];
    return next;
  };
  const layout = layoutOf(list);
  return {
    groups: layout.groups.map((g) => ({ id: g.id, bookmarkIds: shift(g.bookmarkIds) })),
    ungrouped: shift(layout.ungrouped),
  };
}

/** The layout with the groups in a new order. */
export function reorderGroups(list: Bookmarks, groupIds: string[]): BookmarkLayout {
  const layout = layoutOf(list);
  const byId = new Map(layout.groups.map((g) => [g.id, g]));
  return { ...layout, groups: groupIds.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])) };
}

/** The drag-and-drop id of the ungrouped container, beside each group's id. */
export const UNGROUPED = '__ungrouped__';

/**
 * Where a dragged bookmark lands: the container (a group id, or `UNGROUPED`) and its
 * index there, for a drop on another bookmark or on a container itself (its end).
 */
export function dropLayout(
  list: Bookmarks,
  activeId: string,
  overId: string,
): BookmarkLayout | null {
  if (activeId === overId) return null;
  const layout = layoutOf(list);
  const containers: { id: string; ids: string[] }[] = [
    { id: UNGROUPED, ids: layout.ungrouped },
    ...layout.groups.map((g) => ({ id: g.id, ids: g.bookmarkIds })),
  ];
  const from = containers.find((c) => c.ids.includes(activeId));
  const to = containers.find((c) => c.id === overId || c.ids.includes(overId));
  if (!from || !to) return null;
  const without = (ids: string[]) => ids.filter((id) => id !== activeId);
  let targetIds: string[];
  if (to.id === overId) {
    targetIds = [...without(to.ids), activeId];
  } else if (from === to) {
    const overIndex = to.ids.indexOf(overId);
    targetIds = without(to.ids);
    targetIds.splice(overIndex, 0, activeId);
  } else {
    targetIds = without(to.ids);
    targetIds.splice(to.ids.indexOf(overId), 0, activeId);
  }
  const next = containers.map((c) => {
    if (c === to) return { ...c, ids: targetIds };
    if (c === from) return { ...c, ids: without(c.ids) };
    return c;
  });
  return {
    ungrouped: next[0].ids,
    groups: next.slice(1).map((c) => ({ id: c.id, bookmarkIds: c.ids })),
  };
}

/** Whether a group is the "In evidenza dal Master" one. */
export function isMasterGroup(group: BookmarkGroup): boolean {
  return group.kind === 'master';
}
