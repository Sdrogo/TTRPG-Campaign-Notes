import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/apiClient';
import { notifyError } from '../lib/notify';
import { moveLocally } from '../lib/bookmarks';
import type { RoomEvent } from '../lib/roomEvents';
import type { MapKind } from '../types/map';
import type { Bookmark, BookmarkPlace, Bookmarks, BookmarkTarget, SpotlightPlayer } from '../types/bookmark';
import { useRoomEvents } from './useRoomEvents';

interface RawBookmark {
  id: string;
  document_id: string | null;
  /** Set, with `map_kind`, for a map's bookmark (#467); absent from older answers. */
  map_id?: string | null;
  map_kind?: MapKind | null;
  group_id: string | null;
  in_spotlight: boolean;
  is_new: boolean;
  name: string;
  subtitle: string | null;
  tag_ids: string[];
  image_url: string | null;
}

interface RawBookmarks {
  groups: { id: string; name: string }[];
  bookmarks: RawBookmark[];
}

/** Maps the list from the backend's wire shape (`BookmarksResponse`). */
function toBookmarks(raw: RawBookmarks): Bookmarks {
  return {
    groups: raw.groups.map((group) => ({ id: group.id, name: group.name })),
    bookmarks: raw.bookmarks.map(
      (bookmark): Bookmark => ({
        id: bookmark.id,
        documentId: bookmark.document_id,
        // The backend sets `map_kind` whenever it sets `map_id`.
        ...(bookmark.map_id ? { map: { id: bookmark.map_id, kind: bookmark.map_kind as MapKind } } : {}),
        groupId: bookmark.group_id,
        inSpotlight: bookmark.in_spotlight,
        isNew: bookmark.is_new,
        name: bookmark.name,
        subtitle: bookmark.subtitle,
        tagIds: bookmark.tag_ids,
        imageUrl: bookmark.image_url,
      }),
    ),
  };
}

/** The cache key of the caller's bookmarks in a Room. */
export function bookmarksQueryKey(roomId: string) {
  return ['rooms', roomId, 'bookmarks'] as const;
}

/**
 * The caller's quick access list in the Room (ticket #450, FR-D17): their
 * groups and the bookmarks whose Document they see now (AC12). Empty while
 * the Master previews the Room as a member: bookmarks are private.
 */
export function useBookmarks(roomId: string, enabled: boolean) {
  return useQuery<Bookmarks>({
    queryKey: bookmarksQueryKey(roomId),
    queryFn: async () => toBookmarks(await apiFetch<RawBookmarks>(`/rooms/${roomId}/bookmarks`)),
    enabled,
  });
}

/** The key the Room's reordering writes share (moves of bookmarks, the groups' order): one queue. */
export const bookmarkReorderKey = (roomId: string) => ['rooms', roomId, 'bookmarks', 'reorder'];

/**
 * The mounted `useBookmarkEvents` callers, per query client and Room, in
 * mount order. Every `BookmarkButton` calls it, so a page of cards has dozens
 * (ticket #470): only the first one re-reads, the others stay quiet, and the
 * next one takes over when it leaves.
 */
const bookmarkListeners = new WeakMap<QueryClient, Map<string, object[]>>();

function listenersOf(queryClient: QueryClient): Map<string, object[]> {
  let rooms = bookmarkListeners.get(queryClient);
  if (!rooms) {
    rooms = new Map();
    bookmarkListeners.set(queryClient, rooms);
  }
  return rooms;
}

/** The Rooms, per query client, waiting for the running read to settle before reading again (#470). */
const dirtyRooms = new WeakMap<QueryClient, Set<string>>();

/**
 * Reads the Room's list again, or once the running read settles if one runs:
 * an event that came in meanwhile may not be in its answer. Later events of
 * the same wait add nothing. Skipped while reordering writes are queued, then
 * and when the wait ends (see `useBookmarkEvents`).
 */
function refreshBookmarks(queryClient: QueryClient, roomId: string) {
  if (queryClient.isMutating({ mutationKey: bookmarkReorderKey(roomId) }) > 0) return;
  const queryKey = bookmarksQueryKey(roomId);
  if (queryClient.isFetching({ queryKey, exact: true }) === 0) {
    void queryClient.invalidateQueries({ queryKey, exact: true }, { cancelRefetch: false });
    return;
  }
  let dirty = dirtyRooms.get(queryClient);
  if (!dirty) {
    dirty = new Set();
    dirtyRooms.set(queryClient, dirty);
  }
  if (dirty.has(roomId)) return;
  dirty.add(roomId);
  const rooms = dirty;
  const unsubscribe = queryClient.getQueryCache().subscribe(() => {
    if (queryClient.isFetching({ queryKey, exact: true }) > 0) return;
    unsubscribe();
    rooms.delete(roomId);
    refreshBookmarks(queryClient, roomId);
  });
}

/**
 * Reads the list again when the Room stream says it may have changed: a
 * `bookmarks` event (the caller's own change on another tab or device, a
 * spotlight) or a `document` one, since a visibility change, a Reveal, an
 * Ownership or a Selective grant is how a hidden bookmark comes back or
 * goes (AC13, AC14). Also after the stream was down.
 *
 * Once per Room whatever the number of callers (ticket #470), and never
 * cancelling a read already running: an event that comes in during a read
 * marks the Room and one more read follows when that one settles (that read
 * may have been answered before the change was saved), so a burst of events
 * makes at most two requests, never one per event.
 *
 * Not while reordering writes are queued: each answered move sends a
 * `bookmarks` event, and a list read then lacks the moves still waiting, so
 * they would jump back on screen (re-QA of #450). Nothing is lost: the last
 * write of the queue puts the server's whole list in the cache, other tabs'
 * changes and visibility included, or reads it again if it fails.
 */
export function useBookmarkEvents(roomId: string) {
  const queryClient = useQueryClient();
  const [self] = useState(() => ({}));

  useEffect(() => {
    const rooms = listenersOf(queryClient);
    rooms.set(roomId, [...(rooms.get(roomId) ?? []), self]);
    return () => {
      const rest = rooms.get(roomId)!.filter((listener) => listener !== self);
      if (rest.length > 0) rooms.set(roomId, rest);
      else rooms.delete(roomId);
    };
  }, [queryClient, roomId, self]);

  const reread = () => {
    if (listenersOf(queryClient).get(roomId)?.[0] === self) refreshBookmarks(queryClient, roomId);
  };
  useRoomEvents(
    roomId,
    (event: RoomEvent) => {
      if (event.topic === 'bookmarks' || event.topic === 'document') reread();
    },
    reread,
  );
}

/** A write that answers with the whole list: it goes straight into the cache. */
function useListWrite<Input>(roomId: string, send: (input: Input) => Promise<RawBookmarks>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Input) => toBookmarks(await send(input)),
    onSuccess: (data) => queryClient.setQueryData(bookmarksQueryKey(roomId), data),
  });
}

/** Changes the cached list before a write is answered, and puts it back if the write fails. */
async function optimistic(queryClient: QueryClient, roomId: string, change: (data: Bookmarks) => Bookmarks) {
  const queryKey = bookmarksQueryKey(roomId);
  await queryClient.cancelQueries({ queryKey });
  const previous = queryClient.getQueryData<Bookmarks>(queryKey);
  if (previous) queryClient.setQueryData(queryKey, change(previous));
  return { previous };
}

/** Puts back the list from before a failed optimistic write, and reads it again. */
function rollback(queryClient: QueryClient, roomId: string, previous: Bookmarks | undefined) {
  const queryKey = bookmarksQueryKey(roomId);
  if (previous) queryClient.setQueryData(queryKey, previous);
  void queryClient.invalidateQueries({ queryKey });
}

/**
 * A reordering write (a move of a bookmark, the groups' order), shown at once
 * and saved in the order made: the writes of a Room share a mutation key and a
 * scope, so they queue. TanStack runs `onMutate` when a write is made, even
 * while it waits, so a later write is already on screen when an earlier one is
 * answered. Only the last write of the queue settles the list: an earlier
 * answer (which doesn't have the later writes yet) or an earlier failure
 * (whose snapshot doesn't have them either) would make them jump back. The
 * last answer is the server's list after every write that went through, an
 * earlier failed one included; if the last write fails, its snapshot goes
 * back and the list is read again (`rollback`), which also drops an earlier
 * failed write still shown.
 */
function useReorderWrite<Input>(
  roomId: string,
  send: (input: Input) => Promise<RawBookmarks>,
  change: (data: Bookmarks, input: Input) => Bookmarks,
) {
  const queryClient = useQueryClient();
  const mutationKey = bookmarkReorderKey(roomId);
  // Inside a write's own callbacks it still counts itself: 1 means no other is waiting.
  const isLast = () => queryClient.isMutating({ mutationKey }) === 1;
  return useMutation({
    mutationKey,
    scope: { id: `bookmarks-${roomId}` },
    mutationFn: async (input: Input) => toBookmarks(await send(input)),
    onMutate: (input) => optimistic(queryClient, roomId, (data) => change(data, input)),
    onSuccess: (data) => {
      if (isLast()) queryClient.setQueryData(bookmarksQueryKey(roomId), data);
    },
    // Every failed write says so (a callback given to `mutate` would only run
    // for the latest call). Not last: the later writes stay on screen; the
    // last one settles the list.
    onError: (error, _input, context) => {
      notifyError(error);
      if (isLast()) rollback(queryClient, roomId, context?.previous);
    },
  });
}

/**
 * Bookmarks a Document or a map (AC1, #467), last in no group. Bookmarking it
 * again changes nothing; 409 beyond 200 bookmarks, 404 for one the caller
 * can't see (or a mention map).
 */
export function useAddBookmark(roomId: string) {
  return useListWrite(roomId, (target: BookmarkTarget) =>
    apiFetch<RawBookmarks>(`/rooms/${roomId}/bookmarks`, {
      method: 'POST',
      json: target.kind === 'map' ? { map_id: target.id } : { document_id: target.id },
    }),
  );
}

/** The spotlight route of a Document or of a map (#467): the two answer alike. */
function spotlightPath(roomId: string, target: BookmarkTarget): string {
  return target.kind === 'map'
    ? `/rooms/${roomId}/maps/${target.id}/spotlight`
    : `/rooms/${roomId}/documents/${target.id}/spotlight`;
}

/** Removes one of the caller's bookmarks (AC1, AC8), a spotlighted one too: gone from the list at once. */
export function useRemoveBookmark(roomId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (bookmarkId: string) => {
      await apiFetch<void>(`/rooms/${roomId}/bookmarks/${bookmarkId}`, { method: 'DELETE' });
    },
    onMutate: (bookmarkId) =>
      optimistic(queryClient, roomId, (data) => ({
        ...data,
        bookmarks: data.bookmarks.filter((bookmark) => bookmark.id !== bookmarkId),
      })),
    onError: (_error, _id, context) => rollback(queryClient, roomId, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: bookmarksQueryKey(roomId) }),
  });
}

/** A move of one bookmark: to a place, just before `beforeId` there or last. */
export interface BookmarkMove {
  bookmarkId: string;
  place: BookmarkPlace;
  beforeId: string | null;
}

/**
 * Moves a bookmark into a group, out of every group, or inside its place
 * (AC3, AC4, AC8). Shown at once, so a drop never jumps back while the
 * request runs, nor when an earlier move is answered (see `useReorderWrite`).
 */
export function useMoveBookmark(roomId: string) {
  return useReorderWrite(
    roomId,
    ({ bookmarkId, place, beforeId }: BookmarkMove) =>
      apiFetch<RawBookmarks>(`/rooms/${roomId}/bookmarks/${bookmarkId}`, {
        method: 'PATCH',
        json: { group_id: place.groupId, in_spotlight: place.spotlight, before_id: beforeId },
      }),
    (data, { bookmarkId, place, beforeId }) => moveLocally(data, bookmarkId, place, beforeId),
  );
}

/** A new, empty group after the others (AC4); 422 for a blank name or one over 60 characters, 409 beyond 50. */
export function useCreateBookmarkGroup(roomId: string) {
  return useListWrite(roomId, (name: string) =>
    apiFetch<RawBookmarks>(`/rooms/${roomId}/bookmarks/groups`, { method: 'POST', json: { name } }),
  );
}

/** Renames one of the caller's groups (AC4). */
export function useRenameBookmarkGroup(roomId: string) {
  return useListWrite(roomId, ({ groupId, name }: { groupId: string; name: string }) =>
    apiFetch<RawBookmarks>(`/rooms/${roomId}/bookmarks/groups/${groupId}`, { method: 'PATCH', json: { name } }),
  );
}

/** Puts the caller's groups in a new order (AC4): every group id, once; queued with the moves. */
export function useOrderBookmarkGroups(roomId: string) {
  return useReorderWrite(
    roomId,
    (ids: string[]) => apiFetch<RawBookmarks>(`/rooms/${roomId}/bookmarks/groups/order`, { method: 'PUT', json: { ids } }),
    (data, ids) => ({ ...data, groups: ids.flatMap((id) => data.groups.filter((group) => group.id === id)) }),
  );
}

/** Deletes one of the caller's groups (AC4): its bookmarks stay, in no group. */
export function useDeleteBookmarkGroup(roomId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (groupId: string) => {
      await apiFetch<void>(`/rooms/${roomId}/bookmarks/groups/${groupId}`, { method: 'DELETE' });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: bookmarksQueryKey(roomId) }),
  });
}

/**
 * For the Master's spotlight dialog (UC-38): every Player of the Room and
 * whether they see the Document or map now (the map route keeps the field
 * `sees_document`). 403 for a Player (AC6).
 */
export function useSpotlightPlayers(roomId: string, target: BookmarkTarget, enabled: boolean) {
  return useQuery<SpotlightPlayer[]>({
    queryKey: ['rooms', roomId, target.kind === 'map' ? 'maps' : 'documents', target.id, 'spotlight'],
    queryFn: async () =>
      (
        await apiFetch<{ players: { user_id: string; sees_document: boolean }[] }>(spotlightPath(roomId, target))
      ).players.map((player) => ({ userId: player.user_id, seesDocument: player.sees_document })),
    enabled,
  });
}

/**
 * The Master puts the Document or map in the spotlight for some Players, or
 * every Player with null (AC6, AC9). Resolves to the Players it was for. The
 * Master's own list doesn't change, so nothing is read again.
 */
export function useSpotlight(roomId: string, target: BookmarkTarget) {
  return useMutation({
    mutationFn: async (userIds: string[] | null) =>
      (
        await apiFetch<{ user_ids: string[] }>(spotlightPath(roomId, target), {
          method: 'POST',
          json: { user_ids: userIds },
        })
      ).user_ids,
  });
}
