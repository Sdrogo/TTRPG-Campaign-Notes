import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../lib/apiClient';
import { notifyError } from '../lib/notify';
import { applyLayout, isMasterGroup, toBookmarks, toHighlight, type RawBookmarks, type RawHighlight } from '../lib/bookmarks';
import type { MapColor } from '../types/map';
import type { BookmarkGroup, BookmarkLayout, Bookmarks, DocumentHighlight } from '../types/bookmark';

/**
 * The cache key of the viewer's bookmarks in a Room (ticket 90). Under the Documents
 * list's key on purpose: whatever reloads the Room's Documents (a change of visibility, a
 * deletion, a push event) reloads the bookmarks too, so a Document that became hidden drops
 * out of the panel (Decision 11).
 */
export function bookmarksQueryKey(roomId: string) {
  return ['rooms', roomId, 'documents', 'bookmarks'] as const;
}

/**
 * The viewer's bookmarks and groups in the Room, only on Documents they see now (Decision 2).
 * Read again when the window regains focus, so a bookmark added on the phone shows on the
 * laptop (Decision 11).
 */
export function useBookmarks(roomId: string, enabled = true) {
  return useQuery<Bookmarks>({
    queryKey: bookmarksQueryKey(roomId),
    queryFn: async () => toBookmarks(await apiFetch<RawBookmarks>(`/rooms/${roomId}/bookmarks`)),
    enabled,
    refetchOnWindowFocus: true,
    // A side feature: a failure never blocks the page.
    retry: false,
  });
}

interface BookmarkWrite {
  path: string;
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  json?: unknown;
  /** What to show at once, before the server answers; reverted on error. */
  optimistic?: (current: Bookmarks) => Bookmarks;
}

/**
 * Every change to the bookmarks: the server answers with the whole list, which replaces the
 * cached one. With `optimistic`, the panel changes at once and goes back with a toast if
 * the server refuses (Decision 5: no Save button).
 */
function useBookmarkWrite<T>(roomId: string, build: (input: T) => BookmarkWrite) {
  const queryClient = useQueryClient();
  const key = bookmarksQueryKey(roomId);
  return useMutation({
    mutationFn: async (input: T) => {
      const { path, method, json } = build(input);
      return toBookmarks(await apiFetch<RawBookmarks>(`/rooms/${roomId}${path}`, { method, json }));
    },
    onMutate: async (input: T) => {
      const { optimistic } = build(input);
      const previous = queryClient.getQueryData<Bookmarks>(key);
      if (optimistic && previous) {
        await queryClient.cancelQueries({ queryKey: key, exact: true });
        queryClient.setQueryData(key, optimistic(previous));
      }
      return { previous };
    },
    onError: (error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
      notifyError(error);
    },
    onSuccess: (list) => {
      queryClient.setQueryData(key, list);
    },
  });
}

/** Bookmarks a Document, at the end of a group or of the ungrouped ones. */
export function useAddBookmark(roomId: string) {
  return useBookmarkWrite(roomId, ({ documentId, groupId = null }: { documentId: string; groupId?: string | null }) => ({
    path: '/bookmarks',
    method: 'POST',
    json: { document_id: documentId, group_id: groupId },
  }));
}

/** Removes a bookmark ("Rimuovi segnalibro", "Smetti di seguire"), at once. */
export function useRemoveBookmark(roomId: string) {
  return useBookmarkWrite(roomId, (bookmarkId: string) => ({
    path: `/bookmarks/${bookmarkId}`,
    method: 'DELETE',
    optimistic: (list) => ({ ...list, bookmarks: list.bookmarks.filter((b) => b.id !== bookmarkId) }),
  }));
}

/** The toggle's "Rimuovi dai segnalibri", by Document, at once. */
export function useRemoveDocumentBookmark(roomId: string) {
  return useBookmarkWrite(roomId, (documentId: string) => ({
    path: `/documents/${documentId}/bookmark`,
    method: 'DELETE',
    optimistic: (list) => ({ ...list, bookmarks: list.bookmarks.filter((b) => b.document.id !== documentId) }),
  }));
}

/** A new group after the others. 409 for a name already used or past 30 groups. */
export function useCreateBookmarkGroup(roomId: string) {
  return useBookmarkWrite(roomId, ({ name, color = null }: { name: string; color?: MapColor | null }) => ({
    path: '/bookmark-groups',
    method: 'POST',
    json: { name, color },
  }));
}

/** Renames, recolors (null removes the color) or folds a group; folding shows at once. */
export function useUpdateBookmarkGroup(roomId: string) {
  return useBookmarkWrite(
    roomId,
    ({ groupId, ...changes }: { groupId: string; name?: string; color?: MapColor | null; collapsed?: boolean }) => ({
      path: `/bookmark-groups/${groupId}`,
      method: 'PATCH',
      json: changes,
      optimistic: (list) => ({
        ...list,
        groups: list.groups.map((g) => (g.id === groupId ? { ...g, ...changes } : g)),
      }),
    }),
  );
}

/** Deletes a group; its bookmarks go to "Nessun gruppo", or with it when `removeBookmarks`. */
export function useDeleteBookmarkGroup(roomId: string) {
  return useBookmarkWrite(roomId, ({ groupId, removeBookmarks }: { groupId: string; removeBookmarks: boolean }) => ({
    path: `/bookmark-groups/${groupId}?remove_bookmarks=${removeBookmarks}`,
    method: 'DELETE',
  }));
}

/** Saves a new order and grouping at once (drag and drop, "Sposta in…"), reverted on error. */
export function useSaveBookmarkLayout(roomId: string) {
  return useBookmarkWrite(roomId, (layout: BookmarkLayout) => ({
    path: '/bookmarks/layout',
    method: 'PUT',
    json: {
      groups: layout.groups.map((g) => ({ id: g.id, bookmark_ids: g.bookmarkIds })),
      ungrouped: layout.ungrouped,
    },
    optimistic: (list) => applyLayout(list, layout),
  }));
}

/**
 * Clears "Nuovo" once the panel has been opened (Decision 12). Quiet on failure (the Demo
 * refuses every write): the marks simply stay for the next opening.
 */
export function useMarkBookmarksSeen(roomId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      toBookmarks(await apiFetch<RawBookmarks>(`/rooms/${roomId}/bookmarks/seen`, { method: 'POST' })),
    onSuccess: (list) => queryClient.setQueryData(bookmarksQueryKey(roomId), list),
  });
}

function highlightQueryKey(roomId: string, documentId: string) {
  return ['rooms', roomId, 'documents', documentId, 'highlight'] as const;
}

/** The Master's "In evidenza" state for one Document (Decision 12). */
export function useDocumentHighlight(roomId: string, documentId: string, enabled: boolean) {
  return useQuery<DocumentHighlight>({
    queryKey: highlightQueryKey(roomId, documentId),
    queryFn: async () =>
      toHighlight(await apiFetch<RawHighlight>(`/rooms/${roomId}/documents/${documentId}/highlight`)),
    enabled,
  });
}

/** "Metti in evidenza" for every Player who sees it (`userIds` null) or the ones named. */
export function useAddHighlight(roomId: string, documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userIds: string[] | null) =>
      toHighlight(
        await apiFetch<RawHighlight>(`/rooms/${roomId}/documents/${documentId}/highlight`, {
          method: 'POST',
          json: userIds === null ? { all_players: true } : { user_ids: userIds },
        }),
      ),
    onSuccess: (state) => queryClient.setQueryData(highlightQueryKey(roomId, documentId), state),
  });
}

/** "Togli evidenza" for one Player, or for everyone it is in evidence for (`userId` null). */
export function useRemoveHighlight(roomId: string, documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string | null) =>
      toHighlight(
        await apiFetch<RawHighlight>(
          `/rooms/${roomId}/documents/${documentId}/highlight${userId ? `?user_id=${userId}` : ''}`,
          { method: 'DELETE' },
        ),
      ),
    onSuccess: (state) => queryClient.setQueryData(highlightQueryKey(roomId, documentId), state),
  });
}

/** The group name to show: the master group's in the UI's language (Decision 12). */
export function useGroupName() {
  const { t } = useTranslation();
  return (group: BookmarkGroup) => (isMasterGroup(group) ? t('bookmarks.masterGroup') : group.name);
}
