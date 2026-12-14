/**
 * One of the member's bookmarks (ticket #450, D-54), with what its row in the
 * quick access list shows of its Document. Only bookmarks of Documents the
 * member sees now ever arrive (AC12): the others stay stored on the backend
 * and come back by themselves.
 */
export interface Bookmark {
  id: string;
  documentId: string;
  /** Its group, or null: no group (or the spotlight group, see `inSpotlight`). */
  groupId: string | null;
  /** In the fixed "Spotlighted by the Master" group. */
  inSpotlight: boolean;
  /** Spotlighted and not opened since: the panel's dot. */
  isNew: boolean;
  name: string;
  subtitle: string | null;
  tagIds: string[];
  /** The Document's favourite image, when it has one the member sees. */
  imageUrl: string | null;
}

/** One of the member's own groups (one level, D-54). */
export interface BookmarkGroup {
  id: string;
  name: string;
}

/** The member's quick access list: groups in order, bookmarks in display order. */
export interface Bookmarks {
  groups: BookmarkGroup[];
  bookmarks: Bookmark[];
}

/**
 * Where a bookmark sits: the spotlight group, one of the member's groups, or
 * no group (`groupId` null, `spotlight` false).
 */
export interface BookmarkPlace {
  groupId: string | null;
  spotlight: boolean;
}

/** A Player the Master can spotlight a Document for, and whether they see it now (AC15). */
export interface SpotlightPlayer {
  userId: string;
  seesDocument: boolean;
}
