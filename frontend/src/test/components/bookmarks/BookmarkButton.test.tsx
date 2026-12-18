import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../../lib/apiClient';
import { notifyError } from '../../../lib/notify';
import { BookmarkButton } from '../../../components/bookmarks/BookmarkButton';
import { renderWithProviders } from '../../utils';

// Partial: the Room stream (useRoomEvents) checks `instanceof ApiError`.
vi.mock('../../../lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));
vi.mock('../../../lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));
vi.mock('../../../hooks/useRoomEvents', () => ({ useRoomEvents: vi.fn(() => 'open') }));

const fetchMock = vi.mocked(apiFetch);

const row = (id: string, documentId: string, spotlight = false) => ({
  id,
  document_id: documentId,
  group_id: null,
  in_spotlight: spotlight,
  is_new: false,
  name: documentId,
  subtitle: null,
  tag_ids: [],
  image_url: null,
});

let list: { groups: never[]; bookmarks: ReturnType<typeof row>[] };

beforeEach(() => {
  list = { groups: [], bookmarks: [] };
  fetchMock.mockReset();
  fetchMock.mockImplementation((_path: string, init?: { method?: string }) => {
    if (init?.method === 'DELETE') {
      list = { groups: [], bookmarks: [] };
      return Promise.resolve(undefined);
    }
    if (init?.method === 'POST') list = { groups: [], bookmarks: [row('b1', 'doc-1')] };
    return Promise.resolve(list);
  });
  vi.mocked(notifyError).mockClear();
});

// AC1: the button shows whether the Document is bookmarked, and toggles it.
describe('BookmarkButton', () => {
  it('adds the Document, then removes it', async () => {
    const user = userEvent.setup();
    renderWithProviders(<BookmarkButton roomId="room-1" documentId="doc-1" />);

    const off = await screen.findByRole('button', { name: 'Aggiungi ai segnalibri' });
    expect(off.querySelector('svg')).not.toHaveAttribute('fill', 'var(--accent-primary)');
    await user.click(off);
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks', { method: 'POST', json: { document_id: 'doc-1' } });

    const on = await screen.findByRole('button', { name: 'Togli dai segnalibri' });
    // QA of #450: a filled icon in the accent red itself, as in the design.
    expect(on.querySelector('svg')).toHaveAttribute('fill', 'var(--accent-primary)');
    await user.click(on);
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/b1', { method: 'DELETE' });
    expect(await screen.findByRole('button', { name: 'Aggiungi ai segnalibri' })).toBeInTheDocument();
  });

  // A spotlighted bookmark is a bookmark like any other (D-54).
  it('shows a spotlighted Document as bookmarked', async () => {
    list = { groups: [], bookmarks: [row('b9', 'doc-1', true)] };
    renderWithProviders(<BookmarkButton roomId="room-1" documentId="doc-1" size="xs" />);
    expect(await screen.findByRole('button', { name: 'Togli dai segnalibri' })).toBeEnabled();
  });

  // Ticket #467, AC1: a map is bookmarked by its id, and a Document with the same id is not it.
  it('adds a map, and tells a map from a Document', async () => {
    const mapRow = { ...row('m1', 'ignored'), document_id: null, map_id: 'map-1', map_kind: 'free' };
    fetchMock.mockImplementation((_path: string, init?: { method?: string }) =>
      Promise.resolve(init?.method === 'POST' ? { groups: [], bookmarks: [mapRow] } : { groups: [], bookmarks: [row('b1', 'map-1')] }),
    );
    const user = userEvent.setup();
    renderWithProviders(<BookmarkButton roomId="room-1" mapId="map-1" />);

    const off = await screen.findByRole('button', { name: 'Aggiungi ai segnalibri' });
    await waitFor(() => expect(off).toBeEnabled());
    await user.click(off);
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks', { method: 'POST', json: { map_id: 'map-1' } });
    expect(await screen.findByRole('button', { name: 'Togli dai segnalibri' })).toBeInTheDocument();
  });

  it('waits for the list before it can be used, and says so when a write fails', async () => {
    fetchMock.mockReturnValueOnce(new Promise(() => {}));
    const first = renderWithProviders(<BookmarkButton roomId="room-1" documentId="doc-1" />);
    expect(screen.getByRole('button', { name: 'Aggiungi ai segnalibri' })).toBeDisabled();
    first.unmount();

    const user = userEvent.setup();
    renderWithProviders(<BookmarkButton roomId="room-1" documentId="doc-1" />);
    const button = await screen.findByRole('button', { name: 'Aggiungi ai segnalibri' });
    await waitFor(() => expect(button).toBeEnabled());
    fetchMock.mockRejectedValueOnce(new Error('Sola lettura'));
    await user.click(button);
    await waitFor(() => expect(notifyError).toHaveBeenCalled());
  });
});
