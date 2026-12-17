import type { MapKind } from './map';

/**
 * What a bookmark or a spotlight points to (ticket #467): a Document, or a
 * free or geographic map, never both. A mention map is part of its Document
 * and is never one (D-31).
 */
export type BookmarkTarget = { kind: 'document'; id: string } | { kind: 'map'; id: string };

/**
 * The props naming a component's target: `documentId` or `mapId`, exactly one.
 * See `targetOf` (`lib/bookmarks.ts`).
 */
export type BookmarkTargetProps = { documentId: string; mapId?: undefined } | { mapId: string; documentId?: undefined };

/**
 * One of the member's bookmarks (ticket #450, D-54), with what its row in the
 * quick access list shows of its Document or, since #467, of its map. Only
 * bookmarks of Documents and maps the member sees now ever arrive (AC12): the
 * others stay stored on the backend and come back by themselves.
 */
export interface Bookmark {
  id: string;
  /** Its Document; null for a map's bookmark. */
  documentId: string | null;
  /** Its map, for a map's bookmark (#467): no subtitle, Tags or image then, never new. */
  map?: { id: string; kind: MapKind };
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

/** A Player the Master can spotlight a Document or map for, and whether they see it now (AC15). */
export interface SpotlightPlayer {
  userId: string;
  seesDocument: boolean;
}
