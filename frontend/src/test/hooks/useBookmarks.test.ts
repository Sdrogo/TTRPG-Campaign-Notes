import { act, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch } from '../../lib/apiClient';
import { moveToGroup, toBookmarks } from '../../lib/bookmarks';
import { rawBookmarks } from '../bookmarkFixtures';
import { createTestQueryClient, renderHookWithProviders } from '../utils';
import {
  bookmarksQueryKey,
  useAddBookmark,
  useAddHighlight,
  useBookmarks,
  useDeleteBookmarkGroup,
  useRemoveBookmark,
  useRemoveHighlight,
  useSaveBookmarkLayout,
  useUpdateBookmarkGroup,
} from '../../hooks/useBookmarks';
import type { Bookmarks } from '../../types/bookmark';

vi.mock('../../lib/apiClient', async (original) => ({
  ...(await original<typeof import('../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));

const fetchMock = vi.mocked(apiFetch);
const KEY = bookmarksQueryKey('room-1');

function seeded() {
  const queryClient = createTestQueryClient();
  queryClient.setDefaultOptions({ queries: { gcTime: Infinity } });
  queryClient.setQueryData(KEY, toBookmarks(rawBookmarks()));
  return queryClient;
}

beforeEach(() => fetchMock.mockReset());

describe('useBookmarks (ticket 90)', () => {
  it('reads the Room bookmarks under the Documents key, so their reloads refresh it', async () => {
    fetchMock.mockResolvedValueOnce(rawBookmarks());
    const { result } = renderHookWithProviders(() => useBookmarks('room-1'));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks');
    expect(result.current.data?.bookmarks).toHaveLength(3);
    expect(KEY.slice(0, 3)).toEqual(['rooms', 'room-1', 'documents']);
  });

  it('adds a bookmark and takes the whole list the server answers', async () => {
    const queryClient = seeded();
    const answer = rawBookmarks({ bookmarks: [] });
    fetchMock.mockResolvedValueOnce(answer);
    const { result } = renderHookWithProviders(() => useAddBookmark('room-1'), { queryClient });
    await act(() => result.current.mutateAsync({ documentId: 'doc-x', groupId: 'g1' }));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks', {
      method: 'POST',
      json: { document_id: 'doc-x', group_id: 'g1' },
    });
    expect(queryClient.getQueryData<Bookmarks>(KEY)?.bookmarks).toEqual([]);
  });

  it('removes at once, and puts the bookmark back with the error when the server refuses', async () => {
    const queryClient = seeded();
    let fail: (error: Error) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)));
    const { result } = renderHookWithProviders(() => useRemoveBookmark('room-1'), { queryClient });
    act(() => result.current.mutate('a'));
    await waitFor(() => expect(queryClient.getQueryData<Bookmarks>(KEY)?.bookmarks).toHaveLength(2));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/a', { method: 'DELETE', json: undefined });
    act(() => fail(new ApiError(500, 'boom')));
    await waitFor(() => expect(queryClient.getQueryData<Bookmarks>(KEY)?.bookmarks).toHaveLength(3));
  });

  it('shows the error and changes nothing when the list was never read', async () => {
    fetchMock.mockRejectedValueOnce(new ApiError(409, 'dup'));
    const { result, queryClient } = renderHookWithProviders(() => useAddBookmark('room-1'));
    await act(() => result.current.mutateAsync({ documentId: 'doc-x' }).catch(() => undefined));
    expect(queryClient.getQueryData(KEY)).toBeUndefined();
  });

  it('folds a group at once and saves a layout as the API takes it', async () => {
    const queryClient = seeded();
    fetchMock.mockReturnValueOnce(new Promise(() => {}));
    const fold = renderHookWithProviders(() => useUpdateBookmarkGroup('room-1'), { queryClient });
    act(() => fold.result.current.mutate({ groupId: 'g1', collapsed: true }));
    await waitFor(() => expect(queryClient.getQueryData<Bookmarks>(KEY)?.groups[0].collapsed).toBe(true));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmark-groups/g1', {
      method: 'PATCH',
      json: { collapsed: true },
    });

    const list = queryClient.getQueryData<Bookmarks>(KEY)!;
    fetchMock.mockResolvedValueOnce(rawBookmarks());
    const save = renderHookWithProviders(() => useSaveBookmarkLayout('room-1'), { queryClient });
    await act(() => save.result.current.mutateAsync(moveToGroup(list, 'a', 'gm')));
    expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/bookmarks/layout', {
      method: 'PUT',
      json: {
        groups: [
          { id: 'g1', bookmark_ids: ['b', 'c'] },
          { id: 'gm', bookmark_ids: ['a'] },
        ],
        ungrouped: [],
      },
    });
  });

  it('deletes a group, keeping or removing its bookmarks', async () => {
    const queryClient = seeded();
    fetchMock.mockResolvedValueOnce(rawBookmarks());
    const { result } = renderHookWithProviders(() => useDeleteBookmarkGroup('room-1'), { queryClient });
    await act(() => result.current.mutateAsync({ groupId: 'g1', removeBookmarks: true }));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmark-groups/g1?remove_bookmarks=true', {
      method: 'DELETE',
      json: undefined,
    });
  });

  it('puts a Document in evidence for everyone or for chosen Players, and takes it away', async () => {
    const state = { highlighted_user_ids: ['p1'], eligible_user_ids: ['p1', 'p2'] };
    fetchMock.mockResolvedValue(state);
    const add = renderHookWithProviders(() => useAddHighlight('room-1', 'doc-1'));
    await act(() => add.result.current.mutateAsync(null));
    expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/documents/doc-1/highlight', {
      method: 'POST',
      json: { all_players: true },
    });
    await act(() => add.result.current.mutateAsync(['p1']));
    expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/documents/doc-1/highlight', {
      method: 'POST',
      json: { user_ids: ['p1'] },
    });
    const remove = renderHookWithProviders(() => useRemoveHighlight('room-1', 'doc-1'));
    await act(() => remove.result.current.mutateAsync('p1'));
    expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/documents/doc-1/highlight?user_id=p1', {
      method: 'DELETE',
    });
    await act(() => remove.result.current.mutateAsync(null));
    expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/documents/doc-1/highlight', { method: 'DELETE' });
  });
});
