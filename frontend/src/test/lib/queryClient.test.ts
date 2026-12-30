import { onlineManager } from '@tanstack/react-query';
import { act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSaveBoard } from '../../hooks/useMaps';
import { useRemoveBookmark } from '../../hooks/useBookmarks';
import { useSaveFullDocument } from '../../hooks/useDocuments';
import { createQueryClient } from '../../lib/queryClient';
import { renderHookWithProviders } from '../utils';

vi.mock('../../lib/auth', () => ({ getSession: vi.fn().mockResolvedValue(null), refreshSession: vi.fn() }));

afterEach(() => {
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

function offline() {
  onlineManager.setOnline(false);
  const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

// Ticket #535: left to its default, the library holds a change made offline in silence.
describe('a change made offline', () => {
  it('fails at once with the translated message', async () => {
    offline();
    const { result } = renderHookWithProviders(() => useRemoveBookmark('room-1'), { queryClient: createQueryClient() });

    act(() => result.current.mutate('mark-1'));

    await waitFor(() => expect(result.current.error?.message).toMatch(/^Impossibile raggiungere il server/));
  });

  it('waits for the connection when it is a map save, as before', async () => {
    const fetchMock = offline();
    const { result } = renderHookWithProviders(() => useSaveBoard('room-1', 'map-1'), { queryClient: createQueryClient() });

    act(() => result.current.mutate({} as never));

    await waitFor(() => expect(result.current.isPaused).toBe(true));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // The form then shows "Connection lost, trying again…" (failureCount > 0).
  it('is tried once, then waits for the connection, when it is a full Document save', async () => {
    const fetchMock = offline();
    const { result } = renderHookWithProviders(() => useSaveFullDocument('room-1', 'doc-1'), {
      queryClient: createQueryClient(),
    });

    act(() => result.current.mutate({} as never));

    await waitFor(() => expect(result.current.isPaused).toBe(true), { timeout: 3000 });
    expect(result.current.failureCount).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
