import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/apiClient';
import { moveLocally } from '../lib/bookmarks';
import type { RoomEvent } from '../lib/roomEvents';
import type { Bookmark, BookmarkPlace, Bookmarks, SpotlightPlayer } from '../types/bookmark';
import { useRoomEvents } from './useRoomEvents';

interface RawBookmark {
  id: string;
  document_id: string;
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

/**
 * Reads the list again when the Room stream says it may have changed: a
 * `bookmarks` event (the caller's own change on another tab or device, a
 * spotlight) or a `document` one, since a visibility change, a Reveal, an
 * Ownership or a Selective grant is how a hidden bookmark comes back or
 * goes (AC13, AC14). Also after the stream was down.
 */
export function useBookmarkEvents(roomId: string) {
  const queryClient = useQueryClient();
  const reread = () => void queryClient.invalidateQueries({ queryKey: bookmarksQueryKey(roomId) });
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
 * Bookmarks a Document (AC1), last in no group. Bookmarking it again changes
 * nothing; 409 beyond 200 bookmarks, 404 for a Document the caller can't see.
 */
export function useAddBookmark(roomId: string) {
  return useListWrite(roomId, (documentId: string) =>
    apiFetch<RawBookmarks>(`/rooms/${roomId}/bookmarks`, { method: 'POST', json: { document_id: documentId } }),
  );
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
 * request runs; the moves share a scope, so they are saved in the order made.
 */
export function useMoveBookmark(roomId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: `bookmarks-${roomId}` },
    mutationFn: async ({ bookmarkId, place, beforeId }: BookmarkMove) =>
      toBookmarks(
        await apiFetch<RawBookmarks>(`/rooms/${roomId}/bookmarks/${bookmarkId}`, {
          method: 'PATCH',
          json: { group_id: place.groupId, in_spotlight: place.spotlight, before_id: beforeId },
        }),
      ),
    onMutate: ({ bookmarkId, place, beforeId }) =>
      optimistic(queryClient, roomId, (data) => moveLocally(data, bookmarkId, place, beforeId)),
    onError: (_error, _move, context) => rollback(queryClient, roomId, context?.previous),
    onSuccess: (data) => queryClient.setQueryData(bookmarksQueryKey(roomId), data),
  });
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

/** Puts the caller's groups in a new order (AC4): every group id, once. */
export function useOrderBookmarkGroups(roomId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: `bookmarks-${roomId}` },
    mutationFn: async (ids: string[]) =>
      toBookmarks(
        await apiFetch<RawBookmarks>(`/rooms/${roomId}/bookmarks/groups/order`, { method: 'PUT', json: { ids } }),
      ),
    onMutate: (ids) =>
      optimistic(queryClient, roomId, (data) => ({
        ...data,
        groups: ids.flatMap((id) => data.groups.filter((group) => group.id === id)),
      })),
    onError: (_error, _ids, context) => rollback(queryClient, roomId, context?.previous),
    onSuccess: (data) => queryClient.setQueryData(bookmarksQueryKey(roomId), data),
  });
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
 * whether they see the Document now. 403 for a Player (AC6).
 */
export function useSpotlightPlayers(roomId: string, documentId: string, enabled: boolean) {
  return useQuery<SpotlightPlayer[]>({
    queryKey: ['rooms', roomId, 'documents', documentId, 'spotlight'],
    queryFn: async () =>
      (
        await apiFetch<{ players: { user_id: string; sees_document: boolean }[] }>(
          `/rooms/${roomId}/documents/${documentId}/spotlight`,
        )
      ).players.map((player) => ({ userId: player.user_id, seesDocument: player.sees_document })),
    enabled,
  });
}

/**
 * The Master puts the Document in the spotlight for some Players, or every
 * Player with null (AC6, AC9). Resolves to the Players it was for. The
 * Master's own list doesn't change, so nothing is read again.
 */
export function useSpotlightDocument(roomId: string, documentId: string) {
  return useMutation({
    mutationFn: async (userIds: string[] | null) =>
      (
        await apiFetch<{ user_ids: string[] }>(`/rooms/${roomId}/documents/${documentId}/spotlight`, {
          method: 'POST',
          json: { user_ids: userIds },
        })
      ).user_ids,
  });
}
