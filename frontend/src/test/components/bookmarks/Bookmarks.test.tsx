import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../../lib/apiClient';
import { BookmarksButton } from '../../../components/bookmarks/BookmarksButton';
import { BookmarkToggle } from '../../../components/bookmarks/BookmarkToggle';
import { ViewAsContext } from '../../../hooks/useViewAs';
import type { RawBookmarks } from '../../../lib/bookmarks';
import { rawBookmark, rawBookmarks } from '../../bookmarkFixtures';
import { renderWithProviders } from '../../utils';

vi.mock('../../../lib/apiClient', async (original) => ({
  ...(await original<typeof import('../../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));

const fetchMock = vi.mocked(apiFetch);

/** Answers like the API: `list` for the bookmarks, nothing for the tags. */
function serve(list: RawBookmarks) {
  fetchMock.mockImplementation(async (path: string) => {
    if (String(path).endsWith('/tags')) return [] as never;
    return list as never;
  });
}

beforeEach(() => fetchMock.mockReset());
afterEach(() => vi.useRealTimers());

describe('BookmarksButton and panel (ticket 90)', () => {
  it('shows the count, opens with Alt+B, and lists groups and bookmarks', async () => {
    serve(rawBookmarks());
    renderWithProviders(<BookmarksButton roomId="room-1" />, { route: '/rooms/room-1/documents/doc-a' });
    expect(await screen.findByLabelText('Segnalibri: 3')).toBeInTheDocument();

    fireEvent.keyDown(document.documentElement, { key: 'b', code: 'KeyB', altKey: true });
    const panel = await screen.findByRole('dialog', { name: 'Segnalibri' });
    expect(within(panel).getByText('Doc a')).toBeInTheDocument();
    expect(within(panel).getByText('Sessione 12')).toBeInTheDocument();
    // The empty master group stays out of sight; the current Document is already bookmarked.
    expect(within(panel).queryByText('In evidenza dal Master')).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Aggiungi questo Documento' })).not.toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Nuovo gruppo' })).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Segnalibri' })).not.toBeInTheDocument());
  });

  it('offers to add the Document on screen, and explains an empty list', async () => {
    serve(rawBookmarks({ bookmarks: [], groups: [] }));
    renderWithProviders(<BookmarksButton roomId="room-1" />, { route: '/rooms/room-1/documents/doc-z' });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Segnalibri' }))[0]);
    const panel = await screen.findByRole('dialog', { name: 'Segnalibri' });
    expect(await within(panel).findByText(/Segna un Documento con il segnalibro/)).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Aggiungi questo Documento' }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks', {
        method: 'POST',
        json: { document_id: 'doc-z', group_id: null },
      }),
    );
  });

  it("marks the Master's highlights as new, shows them once, then clears them", async () => {
    serve(
      rawBookmarks({
        bookmarks: [rawBookmark('m', 'gm', { is_new: true })],
      }),
    );
    renderWithProviders(<BookmarksButton roomId="room-1" />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Segnalibri: novità dal Master' }))[0]);
    const panel = await screen.findByRole('dialog', { name: 'Segnalibri' });
    expect(await within(panel).findByText('In evidenza dal Master')).toBeInTheDocument();
    expect(await within(panel).findByText('Nuovo')).toBeInTheDocument();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/seen', { method: 'POST' }));
  });

  it('is read only in a preview as a Player', async () => {
    serve(rawBookmarks({ read_only: true }));
    renderWithProviders(<BookmarksButton roomId="room-1" />, {
      wrapper: ({ children }) => (
        <ViewAsContext.Provider value={{ roomId: 'room-1', userId: 'p1' }}>{children}</ViewAsContext.Provider>
      ),
    });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Segnalibri' }))[0]);
    const panel = await screen.findByRole('dialog', { name: 'Segnalibri' });
    expect(await within(panel).findByText(/in sola lettura/)).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Nuovo gruppo' })).not.toBeInTheDocument();
  });
});

describe('BookmarkToggle (ticket 90 Decision 7)', () => {
  it('adds the Document, then offers a group for 4 seconds', async () => {
    serve(rawBookmarks({ bookmarks: [] }));
    renderWithProviders(<BookmarkToggle roomId="room-1" documentId="doc-x" />);
    const toggle = await screen.findByRole('button', { name: 'Aggiungi ai segnalibri' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    serve(rawBookmarks({ bookmarks: [rawBookmark('x')] }));
    fireEvent.click(toggle);
    expect(await screen.findByText('Aggiunto ai segnalibri')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks', {
      method: 'POST',
      json: { document_id: 'doc-x', group_id: null },
    });
    expect(await screen.findByRole('button', { name: 'Rimuovi dai segnalibri' })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(screen.queryByText('Aggiunto ai segnalibri')).not.toBeInTheDocument(), {
      timeout: 6000,
    });
  }, 10_000);

  it('removes a bookmark by Document', async () => {
    serve(rawBookmarks());
    renderWithProviders(<BookmarkToggle roomId="room-1" documentId="doc-a" />);
    await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Rimuovi dai segnalibri' })));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/documents/doc-a/bookmark', {
      method: 'DELETE',
      json: undefined,
    });
  });

  it('is hidden while the Master views the Room as someone else', () => {
    serve(rawBookmarks());
    renderWithProviders(<BookmarkToggle roomId="room-1" documentId="doc-a" />, {
      wrapper: ({ children }) => (
        <ViewAsContext.Provider value={{ roomId: 'room-1', userId: 'p1' }}>{children}</ViewAsContext.Provider>
      ),
    });
    expect(screen.queryByRole('button', { name: /segnalibri/ })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
