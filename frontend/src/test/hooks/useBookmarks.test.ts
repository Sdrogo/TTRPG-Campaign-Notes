import { waitFor } from '@testing-library/react';
import type { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../lib/apiClient';
import { notifyError } from '../../lib/notify';
import type { RoomEvent } from '../../lib/roomEvents';
import { useRoomEvents } from '../../hooks/useRoomEvents';
import { createTestQueryClient, renderHookWithProviders } from '../utils';
import {
  useAddBookmark,
  useBookmarkEvents,
  useBookmarks,
  useCreateBookmarkGroup,
  useDeleteBookmarkGroup,
  useMoveBookmark,
  useOrderBookmarkGroups,
  useRemoveBookmark,
  useRenameBookmarkGroup,
  useSpotlight,
  useSpotlightPlayers,
} from '../../hooks/useBookmarks';
import type { Bookmarks } from '../../types/bookmark';

// Partial: the Room stream (useRoomEvents) checks `instanceof ApiError`.
vi.mock('../../lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));
vi.mock('../../hooks/useRoomEvents', () => ({ useRoomEvents: vi.fn(() => 'open') }));
vi.mock('../../lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));

const fetchMock = vi.mocked(apiFetch);
const eventsMock = vi.mocked(useRoomEvents);
const KEY = ['rooms', 'room-1', 'bookmarks'];

/** The backend's wire shape (`BookmarksResponse`). */
function raw(bookmarks: { id: string; group_id?: string | null; in_spotlight?: boolean }[], groups = [{ id: 'g1', name: 'Cast' }]) {
  return {
    groups,
    bookmarks: bookmarks.map((b) => ({
      id: b.id,
      document_id: `doc-${b.id}`,
      group_id: b.group_id ?? null,
      in_spotlight: b.in_spotlight ?? false,
      is_new: b.in_spotlight ?? false,
      name: `Name ${b.id}`,
      subtitle: null,
      tag_ids: ['t1'],
      image_url: b.id === 'b1' ? 'https://img.test/b1.webp' : null,
    })),
  };
}

const LIST: Bookmarks = {
  groups: [{ id: 'g1', name: 'Cast' }],
  bookmarks: ['b1', 'b2', 'b3'].map((id) => ({
    id,
    documentId: `doc-${id}`,
    groupId: null,
    inSpotlight: false,
    isNew: false,
    name: `Name ${id}`,
    subtitle: null,
    tagIds: ['t1'],
    imageUrl: id === 'b1' ? 'https://img.test/b1.webp' : null,
  })),
};

/** A write hook beside a disabled reader of the list, which keeps the cached list alive as the panel does. */
function renderWithList<T>(hook: () => T) {
  return renderHookWithProviders(() => ({ hook: hook(), list: useBookmarks('room-1', false) }));
}

beforeEach(() => {
  vi.mocked(notifyError).mockClear();
  fetchMock.mockReset();
  eventsMock.mockClear();
});

describe('useBookmarks', () => {
  it("reads the caller's list and maps it from the wire shape", async () => {
    fetchMock.mockResolvedValue(raw([{ id: 'b1', in_spotlight: true }, { id: 'b2', group_id: 'g1' }]));
    const { result } = renderHookWithProviders(() => useBookmarks('room-1', true));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks');
    expect(result.current.data).toEqual({
      groups: [{ id: 'g1', name: 'Cast' }],
      bookmarks: [
        { id: 'b1', documentId: 'doc-b1', groupId: null, inSpotlight: true, isNew: true, name: 'Name b1', subtitle: null, tagIds: ['t1'], imageUrl: 'https://img.test/b1.webp' },
        { id: 'b2', documentId: 'doc-b2', groupId: 'g1', inSpotlight: false, isNew: false, name: 'Name b2', subtitle: null, tagIds: ['t1'], imageUrl: null },
      ],
    });
  });

  // Ticket #467, AC2: a map's row carries its map and kind instead of a Document.
  it("maps a map's bookmark with its map and kind", async () => {
    fetchMock.mockResolvedValue({
      groups: [],
      bookmarks: [
        { id: 'm1', document_id: null, map_id: 'map-1', map_kind: 'geographic', group_id: null, in_spotlight: false, is_new: false, name: 'Barovia', subtitle: null, tag_ids: [], image_url: null },
      ],
    });
    const { result } = renderHookWithProviders(() => useBookmarks('room-1', true));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.bookmarks).toEqual([
      { id: 'm1', documentId: null, map: { id: 'map-1', kind: 'geographic' }, groupId: null, inSpotlight: false, isNew: false, name: 'Barovia', subtitle: null, tagIds: [], imageUrl: null },
    ]);
  });

  it('does not read while disabled', () => {
    renderHookWithProviders(() => useBookmarks('room-1', false));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// AC13: a Reveal or a visibility change arrives as a `document` event, and is
// how a hidden bookmark comes back in an open tab.
describe('useBookmarkEvents', () => {
  it('reads the list again on `bookmarks` and `document` events and after a reopen, not on others', () => {
    const { queryClient } = renderHookWithProviders(() => useBookmarkEvents('room-1'));
    const [roomId, onEvent, onReopen] = eventsMock.mock.calls[0];
    expect(roomId).toBe('room-1');
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const event = (topic: RoomEvent['topic']) => onEvent({ topic, kind: 'changed', id: null, revision: null });

    event('clock');
    event('comments');
    expect(invalidate).not.toHaveBeenCalled();
    event('bookmarks');
    event('document');
    onReopen();
    expect(invalidate).toHaveBeenCalledTimes(3);
    // #470: a read already running is not cancelled and started again.
    expect(invalidate).toHaveBeenCalledWith({ queryKey: KEY, exact: true }, { cancelRefetch: false });
  });

  // #470: one re-read per Room whatever the number of callers; the next takes over when the first leaves.
  it('re-reads once for several callers, also after the first one leaves', () => {
    const queryClient = createTestQueryClient();
    const first = renderHookWithProviders(() => useBookmarkEvents('room-1'), { queryClient });
    renderHookWithProviders(() => useBookmarkEvents('room-1'), { queryClient });
    const [firstReopen, secondReopen] = eventsMock.mock.calls.map(([, , onReopen]) => onReopen);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    firstReopen();
    secondReopen();
    expect(invalidate).toHaveBeenCalledTimes(1);

    first.unmount();
    invalidate.mockClear();
    secondReopen();
    expect(invalidate).toHaveBeenCalledTimes(1);
  });
});

describe('the writes that answer with the list', () => {
  it('adds a bookmark and stores the answer', async () => {
    fetchMock.mockResolvedValue(raw([{ id: 'b1' }]));
    const { result, queryClient } = renderWithList(() => useAddBookmark('room-1'));
    await result.current.hook.mutateAsync({ kind: 'document', id: 'doc-b1' });

    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks', { method: 'POST', json: { document_id: 'doc-b1' } });
    expect(queryClient.getQueryData<Bookmarks>(KEY)?.bookmarks.map((b) => b.id)).toEqual(['b1']);
  });

  // Ticket #467, AC1.
  it('bookmarks a map by its map_id', async () => {
    fetchMock.mockResolvedValue(raw([]));
    const { result } = renderWithList(() => useAddBookmark('room-1'));
    await result.current.hook.mutateAsync({ kind: 'map', id: 'map-1' });

    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks', { method: 'POST', json: { map_id: 'map-1' } });
  });

  it('creates and renames a group', async () => {
    fetchMock.mockResolvedValue(raw([], [{ id: 'g2', name: 'Piste' }]));
    const create = renderWithList(() => useCreateBookmarkGroup('room-1'));
    await create.result.current.hook.mutateAsync('Piste');
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/groups', { method: 'POST', json: { name: 'Piste' } });
    expect(create.queryClient.getQueryData<Bookmarks>(KEY)?.groups).toEqual([{ id: 'g2', name: 'Piste' }]);

    const rename = renderWithList(() => useRenameBookmarkGroup('room-1'));
    await rename.result.current.hook.mutateAsync({ groupId: 'g2', name: 'Indizi' });
    expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/bookmarks/groups/g2', { method: 'PATCH', json: { name: 'Indizi' } });
  });
});

describe('useMoveBookmark', () => {
  it('sends the place and the bookmark to go before, then stores the answer', async () => {
    fetchMock.mockResolvedValue(raw([{ id: 'b2', in_spotlight: true }]));
    const { result, queryClient } = renderWithList(() => useMoveBookmark('room-1'));
    await result.current.hook.mutateAsync({ bookmarkId: 'b2', place: { groupId: null, spotlight: true }, beforeId: 'b1' });

    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/b2', {
      method: 'PATCH',
      json: { group_id: null, in_spotlight: true, before_id: 'b1' },
    });
    expect(queryClient.getQueryData<Bookmarks>(KEY)?.bookmarks[0].inSpotlight).toBe(true);
  });

  // A drop must not jump back while the request runs.
  it('shows the move at once, and puts the list back if it fails', async () => {
    let fail: (error: Error) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)));
    const { result, queryClient } = renderWithList(() => useMoveBookmark('room-1'));
    queryClient.setQueryData(KEY, LIST);

    result.current.hook.mutate({ bookmarkId: 'b3', place: { groupId: 'g1', spotlight: false }, beforeId: null });
    await waitFor(() =>
      expect(queryClient.getQueryData<Bookmarks>(KEY)?.bookmarks.map((b) => `${b.groupId}/${b.id}`)).toEqual(['g1/b3', 'null/b1', 'null/b2']),
    );
    fetchMock.mockResolvedValue(raw([{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }]));
    fail(new Error('boom'));
    await waitFor(() => expect(result.current.hook.isError).toBe(true));
    expect(queryClient.getQueryData<Bookmarks>(KEY)?.bookmarks.map((b) => b.id)).toEqual(['b1', 'b2', 'b3']);
  });

  // Code review of #450: TanStack runs onMutate when a move is made, even while
  // it waits behind another, so the second move is on screen before the first
  // is answered; neither the first answer nor a first failure may undo it.
  describe('two moves in a row', () => {
    const ids = (queryClient: QueryClient) => queryClient.getQueryData<Bookmarks>(KEY)!.bookmarks.map((b) => b.id);

    function deferred() {
      let resolve: (value: unknown) => void = () => {};
      let reject: (error: Error) => void = () => {};
      const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    async function twoMoves() {
      const first = deferred();
      const second = deferred();
      fetchMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
      eventsMock.mockClear();
      const rendered = renderHookWithProviders(() => {
        useBookmarkEvents('room-1');
        return { hook: useMoveBookmark('room-1'), list: useBookmarks('room-1', false) };
      });
      rendered.queryClient.setQueryData(KEY, LIST);
      const onEvent = eventsMock.mock.calls[0][1];
      const event = (topic: RoomEvent['topic']) => onEvent({ topic, kind: 'changed', id: null, revision: null });
      const ungrouped = { groupId: null, spotlight: false };
      rendered.result.current.hook.mutate({ bookmarkId: 'b3', place: ungrouped, beforeId: 'b1' });
      rendered.result.current.hook.mutate({ bookmarkId: 'b2', place: ungrouped, beforeId: 'b3' });
      // Both on screen at once; the second waits for the first to be answered.
      await waitFor(() => expect(ids(rendered.queryClient)).toEqual(['b2', 'b3', 'b1']));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      return { ...rendered, first, second, event };
    }

    // Re-QA of #450: each answered move sends a `bookmarks` event; a list read
    // then would lack the move still queued and show it jumping back.
    it('reads nothing on a stream event while moves are queued, and again once they are done', async () => {
      const { queryClient, first, second, event } = await twoMoves();
      const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
      first.resolve(raw([{ id: 'b3' }, { id: 'b1' }, { id: 'b2' }]));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      event('bookmarks');
      event('document');
      expect(invalidate).not.toHaveBeenCalled();
      expect(ids(queryClient)).toEqual(['b2', 'b3', 'b1']);

      // The last answer is the server's whole list.
      second.resolve(raw([{ id: 'b2' }, { id: 'b3' }, { id: 'b1' }]));
      await waitFor(() => expect(queryClient.isMutating()).toBe(0));
      expect(ids(queryClient)).toEqual(['b2', 'b3', 'b1']);
      // AC13 unchanged with nothing queued: an event reads the list again.
      event('document');
      expect(invalidate).toHaveBeenCalledWith({ queryKey: KEY, exact: true }, { cancelRefetch: false });
    });

    // #470 review: an event during a running read waits for it, but a move
    // queued meanwhile wins: its answer is the server's list, no read follows.
    it('drops the read owed to an event during a read when a move is queued before it settles', async () => {
      const read = deferred();
      const move = deferred();
      fetchMock.mockReturnValueOnce(read.promise).mockReturnValueOnce(move.promise);
      eventsMock.mockClear();
      const { queryClient, result } = renderHookWithProviders(() => {
        useBookmarkEvents('room-1');
        return { hook: useMoveBookmark('room-1'), list: useBookmarks('room-1', true) };
      });
      await waitFor(() => expect(queryClient.isFetching({ queryKey: KEY })).toBe(1));
      eventsMock.mock.calls[0][1]({ topic: 'bookmarks', kind: 'changed', id: null, revision: null });
      result.current.hook.mutate({ bookmarkId: 'b3', place: { groupId: null, spotlight: false }, beforeId: 'b1' });
      await waitFor(() => expect(queryClient.isFetching({ queryKey: KEY })).toBe(0));
      move.resolve(raw([{ id: 'b3' }, { id: 'b1' }, { id: 'b2' }]));
      await waitFor(() => expect(queryClient.isMutating()).toBe(0));
      expect(ids(queryClient)).toEqual(['b3', 'b1', 'b2']);
      expect(fetchMock.mock.calls.filter(([path]) => path === '/rooms/room-1/bookmarks')).toHaveLength(1);
    });

    // Re-QA of #450: a callback given to `mutate` only runs for the latest call.
    it('says so once when the first of two queued moves fails', async () => {
      const { queryClient, first, second } = await twoMoves();
      first.reject(new Error('boom'));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      expect(notifyError).toHaveBeenCalledTimes(1);
      expect(notifyError).toHaveBeenCalledWith(new Error('boom'));
      second.resolve(raw([{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }]));
      await waitFor(() => expect(queryClient.isMutating()).toBe(0));
      expect(notifyError).toHaveBeenCalledTimes(1);
    });

    it('keeps the second move on screen when the first is answered', async () => {
      const { queryClient, first, second } = await twoMoves();
      first.resolve(raw([{ id: 'b3' }, { id: 'b1' }, { id: 'b2' }]));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/bookmarks/b2', {
        method: 'PATCH',
        json: { group_id: null, in_spotlight: false, before_id: 'b3' },
      });
      expect(ids(queryClient)).toEqual(['b2', 'b3', 'b1']);

      // The last answer settles the list.
      second.resolve(raw([{ id: 'b2' }, { id: 'b1' }, { id: 'b3' }]));
      await waitFor(() => expect(ids(queryClient)).toEqual(['b2', 'b1', 'b3']));
    });

    it('keeps the second move on screen when the first fails, then shows what the server has', async () => {
      const { queryClient, result, first, second } = await twoMoves();
      first.reject(new Error('boom'));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      // No flash back to the list from before the second move.
      expect(ids(queryClient)).toEqual(['b2', 'b3', 'b1']);

      // The server never got the first move: its answer to the second is the truth.
      // (b2 before b3 on the unmoved list changes nothing.)
      second.resolve(raw([{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }]));
      await waitFor(() => expect(result.current.hook.isSuccess).toBe(true));
      expect(ids(queryClient)).toEqual(['b1', 'b2', 'b3']);
    });
  });

  it('sends the move even with nothing cached yet', async () => {
    fetchMock.mockRejectedValue(new Error('boom'));
    const { result, queryClient } = renderWithList(() => useMoveBookmark('room-1'));
    await expect(result.current.hook.mutateAsync({ bookmarkId: 'b1', place: { groupId: null, spotlight: false }, beforeId: null })).rejects.toThrow('boom');
    expect(queryClient.getQueryData(KEY)).toBeUndefined();
  });
});

describe('useRemoveBookmark', () => {
  it('takes the bookmark out at once and reads the list again', async () => {
    fetchMock.mockResolvedValueOnce(undefined).mockResolvedValue(raw([{ id: 'b2' }]));
    const { result, queryClient } = renderWithList(() => useRemoveBookmark('room-1'));
    queryClient.setQueryData(KEY, LIST);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await result.current.hook.mutateAsync('b1');
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/b1', { method: 'DELETE' });
    expect(queryClient.getQueryData<Bookmarks>(KEY)?.bookmarks.map((b) => b.id)).toEqual(['b2', 'b3']);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: KEY });
  });

  it('puts it back when the removal fails', async () => {
    fetchMock.mockRejectedValue(new Error('boom'));
    const { result, queryClient } = renderWithList(() => useRemoveBookmark('room-1'));
    queryClient.setQueryData(KEY, LIST);

    await expect(result.current.hook.mutateAsync('b1')).rejects.toThrow('boom');
    expect(queryClient.getQueryData<Bookmarks>(KEY)?.bookmarks.map((b) => b.id)).toEqual(['b1', 'b2', 'b3']);
  });
});

describe('the groups', () => {
  it('orders the groups at once, then stores the answer; puts the order back on failure', async () => {
    const two = { ...LIST, groups: [{ id: 'g1', name: 'Cast' }, { id: 'g2', name: 'Piste' }] };
    fetchMock.mockResolvedValue(raw([], [{ id: 'g2', name: 'Piste' }, { id: 'g1', name: 'Cast' }]));
    const { result, queryClient } = renderWithList(() => useOrderBookmarkGroups('room-1'));
    queryClient.setQueryData(KEY, two);

    await result.current.hook.mutateAsync(['g2', 'g1']);
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/groups/order', { method: 'PUT', json: { ids: ['g2', 'g1'] } });
    expect(queryClient.getQueryData<Bookmarks>(KEY)?.groups.map((g) => g.id)).toEqual(['g2', 'g1']);

    queryClient.setQueryData(KEY, two);
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    await expect(result.current.hook.mutateAsync(['g2', 'g1'])).rejects.toThrow('boom');
    expect(queryClient.getQueryData<Bookmarks>(KEY)?.groups.map((g) => g.id)).toEqual(['g1', 'g2']);
  });

  it('deletes a group and reads the list again', async () => {
    fetchMock.mockResolvedValue(undefined);
    const { result, queryClient } = renderWithList(() => useDeleteBookmarkGroup('room-1'));
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await result.current.hook.mutateAsync('g1');

    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/groups/g1', { method: 'DELETE' });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: KEY });
  });
});

// UC-38, AC6: the Master's spotlight dialog.
describe('the spotlight', () => {
  it('reads the Players and whether they see the Document', async () => {
    fetchMock.mockResolvedValue({ players: [{ user_id: 'p1', sees_document: false }] });
    const { result } = renderHookWithProviders(() => useSpotlightPlayers('room-1', { kind: 'document', id: 'doc-1' }, true));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/documents/doc-1/spotlight');
    expect(result.current.data).toEqual([{ userId: 'p1', seesDocument: false }]);
  });

  it('spotlights for every Player (null) or the chosen ones, and resolves to whom', async () => {
    fetchMock.mockResolvedValue({ user_ids: ['p1', 'p2'] });
    const { result } = renderHookWithProviders(() => useSpotlight('room-1', { kind: 'document', id: 'doc-1' }));

    await expect(result.current.mutateAsync(null)).resolves.toEqual(['p1', 'p2']);
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/documents/doc-1/spotlight', { method: 'POST', json: { user_ids: null } });
    await result.current.mutateAsync(['p2']);
    expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/documents/doc-1/spotlight', { method: 'POST', json: { user_ids: ['p2'] } });
  });

  // Ticket #467, AC4: a map's spotlight has its own route, read alike.
  it("reads and writes a map's spotlight on the map route", async () => {
    fetchMock.mockResolvedValue({ players: [{ user_id: 'p1', sees_document: true }] });
    const players = renderHookWithProviders(() => useSpotlightPlayers('room-1', { kind: 'map', id: 'map-1' }, true));
    await waitFor(() => expect(players.result.current.isSuccess).toBe(true));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/maps/map-1/spotlight');
    expect(players.result.current.data).toEqual([{ userId: 'p1', seesDocument: true }]);

    fetchMock.mockResolvedValue({ user_ids: ['p1'] });
    const write = renderHookWithProviders(() => useSpotlight('room-1', { kind: 'map', id: 'map-1' }));
    await expect(write.result.current.mutateAsync(null)).resolves.toEqual(['p1']);
    expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/maps/map-1/spotlight', { method: 'POST', json: { user_ids: null } });
  });
});
