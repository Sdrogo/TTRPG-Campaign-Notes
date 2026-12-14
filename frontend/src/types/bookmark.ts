import type { MapColor } from './map';

/** What the bookmarks panel shows of a bookmarked Document the viewer sees (ticket 90). */
export interface BookmarkDocument {
  id: string;
  name: string;
  subtitle: string | null;
  tagIds: string[];
  /** The favorite visible image, else the first; null without one. */
  imageUrl: string | null;
}

/**
 * One of the viewer's bookmarks. `groupId` null is "Nessun gruppo". `isNew` marks one the
 * Master put in evidence that the viewer hasn't seen in the panel yet (Decision 12).
 */
export interface Bookmark {
  id: string;
  groupId: string | null;
  isNew: boolean;
  document: BookmarkDocument;
}

/** `custom` is a group the member made; `master` is "In evidenza dal Master" (Decision 12). */
export type BookmarkGroupKind = 'custom' | 'master';

/** A group of bookmarks: one level, a name and an optional palette color (Decision 6). */
export interface BookmarkGroup {
  id: string;
  /** Empty for the master group, named in the UI's language. */
  name: string;
  color: MapColor | null;
  collapsed: boolean;
  kind: BookmarkGroupKind;
}

/**
 * The viewer's bookmarks in a Room: groups in order, bookmarks in order (the ungrouped
 * first). The backend leaves out every bookmark on a Document hidden from the viewer
 * (Decision 2). `readOnly` while the Master views the Room as a Player (Decision 9).
 */
export interface Bookmarks {
  groups: BookmarkGroup[];
  bookmarks: Bookmark[];
  readOnly: boolean;
}

/** The arrangement `PUT .../bookmarks/layout` saves: every group in order and every bookmark once. */
export interface BookmarkLayout {
  groups: { id: string; bookmarkIds: string[] }[];
  ungrouped: string[];
}

/** The Master's "Metti in evidenza" dialog state for one Document (Decision 12). */
export interface DocumentHighlight {
  /** The Players it is in evidence for. */
  highlightedUserIds: string[];
  /** The Players who see it now, the only ones who can be picked. */
  eligibleUserIds: string[];
}
