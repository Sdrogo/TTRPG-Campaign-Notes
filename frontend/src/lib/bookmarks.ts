import type {
  Bookmark,
  BookmarkGroup,
  BookmarkPlace,
  Bookmarks,
  BookmarkTarget,
  BookmarkTargetProps,
} from '../types/bookmark';

// The quick access list's own rules (ticket #450, D-54): its sections and
// where a move puts a bookmark. Pure, so the panel, its menus and its drag
// all place a bookmark the same way the backend does.

/** The target a component's `documentId` or `mapId` names (ticket #467). */
export function targetOf(props: BookmarkTargetProps): BookmarkTarget {
  return props.mapId === undefined ? { kind: 'document', id: props.documentId } : { kind: 'map', id: props.mapId };
}

/** Whether the bookmark points to that Document or map. */
export function pointsTo(bookmark: Bookmark, target: BookmarkTarget): boolean {
  return target.kind === 'map' ? bookmark.map?.id === target.id : bookmark.documentId === target.id;
}

/** Where a bookmark's row leads: its map's page or its Document's. */
export function bookmarkHref(roomId: string, bookmark: Bookmark): string {
  return bookmark.map
    ? `/rooms/${roomId}/maps/${bookmark.map.id}`
    : `/rooms/${roomId}/documents/${bookmark.documentId}`;
}

/** No group. */
export const UNGROUPED: BookmarkPlace = { groupId: null, spotlight: false };
/** The fixed "Spotlighted by the Master" group. */
export const SPOTLIGHT: BookmarkPlace = { groupId: null, spotlight: true };

/** Where the bookmark sits now. */
export function placeOf(bookmark: Bookmark): BookmarkPlace {
  return { groupId: bookmark.groupId, spotlight: bookmark.inSpotlight };
}

/** A place as one string: `spotlight`, `ungrouped` or `group:<id>`. */
export function placeKey(place: BookmarkPlace): string {
  if (place.spotlight) return 'spotlight';
  return place.groupId === null ? 'ungrouped' : `group:${place.groupId}`;
}

/** The place a `placeKey` names. */
export function placeFromKey(key: string): BookmarkPlace {
  if (key === 'spotlight') return SPOTLIGHT;
  if (key === 'ungrouped') return UNGROUPED;
  return { groupId: key.slice('group:'.length), spotlight: false };
}

/** One section of the panel: its place, its group (none for the two fixed ones) and its rows. */
export interface BookmarkSection {
  key: string;
  place: BookmarkPlace;
  group: BookmarkGroup | null;
  bookmarks: Bookmark[];
}

/** Every section, the spotlight group included even when empty. */
function allSections({ groups, bookmarks }: Bookmarks): BookmarkSection[] {
  const section = (place: BookmarkPlace, group: BookmarkGroup | null): BookmarkSection => ({
    key: placeKey(place),
    place,
    group,
    bookmarks: bookmarks.filter((bookmark) => placeKey(placeOf(bookmark)) === placeKey(place)),
  });
  return [
    section(SPOTLIGHT, null),
    ...groups.map((group) => section({ groupId: group.id, spotlight: false }, group)),
    section(UNGROUPED, null),
  ];
}

/**
 * The panel's sections in order (the design's v1): "Spotlighted by the
 * Master" first, only when it holds something; then the member's groups,
 * empty ones too; then the bookmarks in no group.
 */
export function bookmarkSections(data: Bookmarks): BookmarkSection[] {
  return allSections(data).filter((section) => !section.place.spotlight || section.bookmarks.length > 0);
}

/**
 * The list as it will be once a move is saved: the bookmark in `place`, just
 * before `beforeId` or last. Shown at once (optimistic), then replaced by the
 * backend's answer.
 */
export function moveLocally(
  data: Bookmarks,
  bookmarkId: string,
  place: BookmarkPlace,
  beforeId: string | null,
): Bookmarks {
  const moving = data.bookmarks.find((bookmark) => bookmark.id === bookmarkId);
  if (!moving) return data;
  const moved: Bookmark = { ...moving, groupId: place.groupId, inSpotlight: place.spotlight };
  const sections = allSections({ ...data, bookmarks: data.bookmarks.filter((bookmark) => bookmark.id !== bookmarkId) });
  const target = sections.find((section) => section.key === placeKey(place));
  if (target) {
    const at = target.bookmarks.findIndex((bookmark) => bookmark.id === beforeId);
    target.bookmarks.splice(at < 0 ? target.bookmarks.length : at, 0, moved);
  }
  return { ...data, bookmarks: sections.flatMap((section) => section.bookmarks) };
}

/** The bookmark's move one step up (-1) or down (1) in its place, or null at that end. */
export function stepMove(items: Bookmark[], bookmarkId: string, step: -1 | 1): { beforeId: string | null } | null {
  const at = items.findIndex((bookmark) => bookmark.id === bookmarkId);
  if (step === -1) return at > 0 ? { beforeId: items[at - 1].id } : null;
  return at >= 0 && at < items.length - 1 ? { beforeId: items[at + 2]?.id ?? null } : null;
}

/** The group ids with one moved a step up (-1) or down (1), or null at that end. */
export function stepGroup(groups: BookmarkGroup[], groupId: string, step: -1 | 1): string[] | null {
  const ids = groups.map((group) => group.id);
  const at = ids.indexOf(groupId);
  const to = at + step;
  if (at < 0 || to < 0 || to >= ids.length) return null;
  [ids[at], ids[to]] = [ids[to], ids[at]];
  return ids;
}

/** The drop zone id of a section's heading: dropping there puts a bookmark last in it. */
export function sectionDropId(key: string): string {
  return `section:${key}`;
}

/**
 * Where a dragged bookmark goes when dropped on `overId` (a row or a
 * section's heading), or null when the drop moves nothing or is not allowed:
 * only a bookmark already in the spotlight group may be placed there, as on
 * the backend. On a row it takes that row's place, before the row that
 * follows it there; on a heading it goes last in that section.
 */
export function dropTarget(
  data: Bookmarks,
  activeId: string,
  overId: string,
): { place: BookmarkPlace; beforeId: string | null } | null {
  const sections = bookmarkSections(data);
  const flat = sections.flatMap((section) => section.bookmarks);
  const active = flat.find((bookmark) => bookmark.id === activeId);
  if (!active || activeId === overId) return null;
  let target: { place: BookmarkPlace; beforeId: string | null };
  if (overId.startsWith('section:')) {
    const place = placeFromKey(overId.slice('section:'.length));
    const items = sections.find((section) => section.key === placeKey(place))?.bookmarks ?? [];
    if (items.at(-1)?.id === activeId) return null;
    target = { place, beforeId: null };
  } else {
    const to = flat.findIndex((bookmark) => bookmark.id === overId);
    if (to < 0) return null;
    // As `arrayMove` does: out of its slot, into the one it was dropped on.
    const order = flat.filter((bookmark) => bookmark.id !== activeId);
    order.splice(to, 0, active);
    const next = order[order.indexOf(active) + 1];
    const place = placeOf(flat[to]);
    target = { place, beforeId: next && placeKey(placeOf(next)) === placeKey(place) ? next.id : null };
  }
  if (target.place.spotlight && !active.inSpotlight) return null;
  return target;
}
