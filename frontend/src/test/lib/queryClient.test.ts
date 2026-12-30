import { onlineManager } from '@tanstack/react-query';
import { act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSaveBoard } from '../../hooks/useMaps';
import { useSaveGeo } from '../../hooks/useGeoMap';
import { useSaveMentionCards } from '../../hooks/useMentionMap';
import { useSaveBlocks, useToolWrite, useUpdateSection } from '../../hooks/useLanding';
import { useSessionZeroWrite } from '../../hooks/useSessionZero';
import { useRemoveBookmark } from '../../hooks/useBookmarks';
import { useSaveFullDocument } from '../../hooks/useDocuments';
import { createQueryClient } from '../../lib/queryClient';
import { notifySentWhenOnline } from '../../lib/notify';
import { renderHookWithProviders } from '../utils';

vi.mock('../../lib/notify', () => ({ notifySentWhenOnline: vi.fn(), notifyError: vi.fn() }));
vi.mock('../../lib/auth', () => ({ getSession: vi.fn().mockResolvedValue(null), refreshSession: vi.fn() }));

afterEach(() => {
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
  vi.mocked(notifySentWhenOnline).mockClear();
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

  // Their text has left the page by then: failing would lose it.
  it.each([
    ['a Session 0 write', () => useSessionZeroWrite('room-1'), { write: { path: '/x', method: 'POST' } }],
    ['a Session 0 write from a Section', () => useToolWrite('room-1', 's-1'), { path: '/x', method: 'POST' }],
    ["a Section's text", () => useUpdateSection('room-1'), { id: 's-1', title: 'Nuovo' }],
    ["a Section's blocks", () => useSaveBlocks('room-1', 's-1'), []],
  ])('waits for the connection and says so when it is %s', async (_, hook, input) => {
    const fetchMock = offline();
    const { result } = renderHookWithProviders(hook as () => { mutate: (input: unknown) => void; isPaused: boolean }, {
      queryClient: createQueryClient(),
    });

    act(() => result.current.mutate(input));

    await waitFor(() => expect(result.current.isPaused).toBe(true));
    expect(notifySentWhenOnline).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it('is sent after the ones before it, so the last one wins', async () => {
    offline();
    const answers: (() => void)[] = [];
    const titles: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => {
        titles.push((JSON.parse(init.body as string) as { title: string }).title);
        return new Promise<Response>((resolve) => answers.push(() => resolve(new Response('{"blocks":[]}'))));
      }),
    );
    const { result } = renderHookWithProviders(() => useUpdateSection('room-1'), { queryClient: createQueryClient() });

    act(() => ['Uno', 'Due', 'Tre'].forEach((title) => result.current.mutate({ id: 's-1', title })));
    act(() => onlineManager.setOnline(true));

    for (const sent of [['Uno'], ['Uno', 'Due'], ['Uno', 'Due', 'Tre']]) {
      await waitFor(() => expect(titles).toEqual(sent));
      answers[sent.length - 1]();
    }
  });

  it('says nothing of waiting while the connection is on', async () => {
    offline();
    onlineManager.setOnline(true);
    const { result } = renderHookWithProviders(() => useUpdateSection('room-1'), { queryClient: createQueryClient() });

    act(() => result.current.mutate({ id: 's-1', title: 'Nuovo' }));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(notifySentWhenOnline).not.toHaveBeenCalled();
  });

  it.each([
    ['free', () => useSaveBoard('room-1', 'map-1')],
    ['geographic', () => useSaveGeo('room-1', 'map-1')],
    ['mention', () => useSaveMentionCards('room-1', 'doc-1')],
  ])('waits for the connection when it saves a %s map, as before', async (_, hook) => {
    const fetchMock = offline();
    const { result } = renderHookWithProviders(hook as () => { mutate: (input: unknown) => void; isPaused: boolean }, {
      queryClient: createQueryClient(),
    });

    act(() => result.current.mutate({}));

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
