import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch } from '../../lib/apiClient';
import { useSession } from '../../hooks/useSession';
import { ViewAsContext } from '../../hooks/useViewAs';
import { fakeSession, rawAccount, rawGeoMapDetail, rawMap, rawMapDetail, rawMember, rawRoom } from '../fixtures';
import { renderWithProviders } from '../utils';
import { RoomMapsPage } from '../../pages/RoomMapsPage';

vi.mock('../../lib/apiClient', async (original) => ({
  ...(await original<typeof import('../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));
vi.mock('../../hooks/useSession', () => ({ useSession: vi.fn() }));
vi.mock('../../hooks/useRoomEvents', () => ({ useRoomEvents: vi.fn(() => 'open') }));

const navigate = vi.fn();
vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual<typeof import('react-router-dom')>('react-router-dom')),
  useNavigate: () => navigate,
}));

const fetchMock = vi.mocked(apiFetch);
const sessionMock = vi.mocked(useSession);
type SessionState = ReturnType<typeof useSession>;

const importReport = {
  name: 'Shibuya di notte',
  description: '',
  plane_width: 2000,
  plane_height: 1400,
  areas: 1,
  pins: 2,
  links: 0,
  matched: 0,
  not_found: [],
  ambiguous: [],
  repeated: [],
};

async function importFile(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Azioni' }));
  await user.click(await screen.findByRole('menuitem', { name: /Importa mappa/ }));
  const file = new File(['{"schema_version": 1}'], 'shibuya.json', { type: 'application/json' });
  await user.upload(document.querySelector('input[type="file"]') as HTMLInputElement, file);
  await screen.findByText('Aree: 1 · Luoghi: 2 · Collegamenti: 0');
}

const routes = {
  maps: () => Promise.resolve([rawMap(), rawMap({ id: 'map-2', name: 'Vuota', description: '', document_count: 1 })]) as Promise<unknown>,
  create: () => Promise.resolve(rawMapDetail({ id: 'map-9' })) as Promise<unknown>,
  room: rawRoom() as unknown,
  members: [rawMember({ user_id: 'user-1', role: 'player' })] as unknown,
};

function render(previewing = false, route = '/rooms/room-1/maps') {
  renderWithProviders(
    <Routes>
      <Route path="/rooms/:roomId/maps" element={<RoomMapsPage />} />
      <Route path="/rooms/:roomId" element={<RoomMapsPage />} />
    </Routes>,
    {
      route,
      wrapper: previewing
        ? ({ children }) => (
            <ViewAsContext.Provider value={{ roomId: 'room-1', userId: 'user-2' }}>{children}</ViewAsContext.Provider>
          )
        : undefined,
    },
  );
  return { user: userEvent.setup() };
}

beforeEach(() => {
  fetchMock.mockReset();
  navigate.mockReset();
  routes.maps = () => Promise.resolve([rawMap(), rawMap({ id: 'map-2', name: 'Vuota', description: '', document_count: 1 })]);
  routes.create = () => Promise.resolve(rawMapDetail({ id: 'map-9' }));
  routes.room = rawRoom();
  routes.members = [rawMember({ user_id: 'user-1', role: 'player' })];
  sessionMock.mockReturnValue({ session: fakeSession('user-1'), loading: false } as SessionState);
  fetchMock.mockImplementation((path: string, init?: { method?: string }) => {
    if (path === '/rooms/room-1/maps' && init?.method === 'POST') return routes.create();
    if (path === '/rooms/room-1/maps/import/preview') return Promise.resolve(importReport);
    if (path === '/rooms/room-1/maps/import') return Promise.resolve(rawGeoMapDetail({ id: 'map-7' }));
    if (path === '/rooms/room-1/maps') return routes.maps();
    if (path === '/rooms/room-1/bookmarks' && init?.method === 'POST') return Promise.resolve({ groups: [], bookmarks: [] });
    if (path === '/rooms/room-1/bookmarks') return Promise.resolve({ groups: [], bookmarks: [] });
    if (path === '/rooms/room-1/members') return Promise.resolve(routes.members);
    if (path === '/rooms/room-1') return Promise.resolve(routes.room);
    if (path === '/account') return Promise.resolve(rawAccount());
    return Promise.resolve([]);
  });
});

describe('RoomMapsPage', () => {
  it('waits for the session, then asks to sign in without one', () => {
    sessionMock.mockReturnValue({ session: null, loading: true } as SessionState);
    const { container } = renderWithProviders(
      <Routes>
        <Route path="/rooms/:roomId/maps" element={<RoomMapsPage />} />
      </Routes>,
      { route: '/rooms/room-1/maps' },
    );
    expect(container.querySelector('.mantine-Loader-root')).toBeInTheDocument();
  });

  it('asks to sign in without a session', () => {
    sessionMock.mockReturnValue({ session: null, loading: false } as SessionState);
    render();
    expect(screen.getByText('Accedi per vedere le mappe di questa Stanza.')).toBeInTheDocument();
  });

  it('renders nothing without a Room in the URL', () => {
    renderWithProviders(<RoomMapsPage />);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('lists the maps with their counts, linking to each', async () => {
    render();
    const link = await screen.findByRole('link', { name: /La Corte/ });
    expect(link).toHaveAttribute('href', '/rooms/room-1/maps/map-1');
    expect(screen.getByText('Chi serve chi')).toBeInTheDocument();
    expect(screen.getByText(/2 Documenti/)).toBeInTheDocument();
    expect(screen.getByText(/1 Documento/)).toBeInTheDocument();
  });

  it('marks a geographic map in the list, and creates one (spec 38 Decision 1)', async () => {
    routes.maps = () => Promise.resolve([rawMap({ kind: 'geographic', plane_width: 2000, plane_height: 1400 })]);
    const { user } = render();
    expect(await screen.findByText('Geografica')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nuova mappa' }));
    await user.click(screen.getByText('Mappa geografica'));
    await user.type(screen.getByRole('textbox', { name: /Nome/ }), 'Shibuya di notte');
    await user.click(screen.getAllByRole('button', { name: 'Nuova mappa' }).at(-1)!);
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/rooms/room-1/maps',
        expect.objectContaining({ method: 'POST', json: expect.objectContaining({ kind: 'geographic' }) }),
      ),
    );
  });

  it('says when there are no maps, or they could not be loaded', async () => {
    routes.maps = () => Promise.resolve([]);
    render();
    expect(await screen.findByText('Ancora nessuna mappa.')).toBeInTheDocument();
  });

  it('says when the maps could not be loaded', async () => {
    routes.maps = () => Promise.reject(new ApiError(500, 'boom'));
    render();
    expect(await screen.findByText('Impossibile caricare le mappe.')).toBeInTheDocument();
  });

  it('creates a map at the Room default visibility and opens it', async () => {
    routes.room = rawRoom({ default_visibility: 'master' });
    const { user } = render();
    await user.click(await screen.findByRole('button', { name: 'Nuova mappa' }));
    expect(screen.getByRole('combobox', { name: 'Visibilità' })).toHaveValue('Solo Master (e te)');
    await user.type(screen.getByRole('textbox', { name: /Nome/ }), 'Kindred');
    await user.click(screen.getAllByRole('button', { name: 'Nuova mappa' }).at(-1)!);

    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/rooms/room-1/maps/map-9'));
    expect(fetchMock).toHaveBeenCalledWith(
      '/rooms/room-1/maps',
      expect.objectContaining({ method: 'POST', json: expect.objectContaining({ name: 'Kindred', visibility: 'master' }) }),
    );
  });

  it('opens the new map dialog from the Room page link (?new=1)', async () => {
    render(false, '/rooms/room-1/maps?new=1');

    expect(await screen.findByRole('textbox', { name: /Nome/ })).toBeInTheDocument();
  });

  it('closes the dialog opened by ?new=1 for good', async () => {
    render(false, '/rooms/room-1/maps?new=1');
    const user = userEvent.setup();
    await screen.findByRole('textbox', { name: /Nome/ });

    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('textbox', { name: /Nome/ })).not.toBeInTheDocument());
  });

  it('ignores ?new=1 for who may not create maps', async () => {
    routes.room = rawRoom({ players_can_create_documents: false });
    render(false, '/rooms/room-1/maps?new=1');
    await screen.findByText('La Corte');

    expect(screen.queryByRole('textbox', { name: /Nome/ })).not.toBeInTheDocument();
  });

  it('imports a map from a file at the Room default visibility and opens it (spec 38_3)', async () => {
    routes.room = rawRoom({ default_visibility: 'master' });
    const { user } = render();
    await importFile(user);
    expect(screen.getByRole('combobox', { name: 'Visibilità' })).toHaveValue('Solo Master (e te)');
    await user.click(screen.getByRole('button', { name: 'Importa' }));
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/rooms/room-1/maps/map-7'));
  });

  it('closes the import without creating anything', async () => {
    const { user } = render();
    await user.click(await screen.findByRole('button', { name: 'Azioni' }));
  await user.click(await screen.findByRole('menuitem', { name: /Importa mappa/ }));
    await user.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByText('Nessun file scelto')).not.toBeInTheDocument());
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows why a map could not be created, and forgets it on close', async () => {
    routes.create = () => Promise.reject(new ApiError(409, 'Troppe mappe'));
    const { user } = render();
    await user.click(await screen.findByRole('button', { name: 'Nuova mappa' }));
    await user.type(screen.getByRole('textbox', { name: /Nome/ }), 'Kindred');
    await user.click(screen.getAllByRole('button', { name: 'Nuova mappa' }).at(-1)!);
    expect(await screen.findByText('Troppe mappe')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Nuova mappa' }));
    expect(screen.queryByText('Troppe mappe')).not.toBeInTheDocument();
  });

  it('offers no creation when Players cannot create Documents, nor in a preview', async () => {
    routes.room = rawRoom({ players_can_create_documents: false });
    render();
    await screen.findByRole('link', { name: /La Corte/ });
    expect(screen.queryByRole('button', { name: 'Nuova mappa' })).not.toBeInTheDocument();
  });

  it('offers no creation while the Master previews a member', async () => {
    routes.members = [rawMember({ user_id: 'user-1', role: 'master' })];
    render(true);
    await screen.findByRole('link', { name: /La Corte/ });
    expect(screen.queryByRole('button', { name: 'Nuova mappa' })).not.toBeInTheDocument();
  });

  // Ticket #467, AC1, AC4, AC10: each card's bookmark, the Master's star, none in a preview.
  describe('the bookmark and spotlight buttons', () => {
    const cardOf = (name: string) => screen.getByRole('link', { name }).closest('.maps-page-card') as HTMLElement;
    const buttonsOf = (name: string) =>
      within(cardOf(name)).queryAllByRole('button').map((button) => button.getAttribute('aria-label'));

    it('gives a Player the bookmark on every card, without opening the map', async () => {
      routes.maps = () => Promise.resolve([rawMap(), rawMap({ id: 'map-2', name: 'Atlante', kind: 'geographic' })]);
      const { user } = render();
      await screen.findByRole('link', { name: 'La Corte' });
      expect(buttonsOf('La Corte')).toEqual(['Aggiungi ai segnalibri']);
      expect(buttonsOf('Atlante')).toEqual(['Aggiungi ai segnalibri']);
      const add = within(cardOf('Atlante')).getByRole('button', { name: 'Aggiungi ai segnalibri' });
      await waitFor(() => expect(add).toBeEnabled());
      await user.click(add);
      expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks', { method: 'POST', json: { map_id: 'map-2' } });
      expect(navigate).not.toHaveBeenCalled();
    });

    it('gives the Master the star too', async () => {
      routes.members = [rawMember({ user_id: 'user-1', role: 'master' })];
      render();
      await waitFor(() => expect(buttonsOf('La Corte')).toEqual(['Aggiungi ai segnalibri', 'Metti in evidenza']));
    });

    it('lets Tab reach the card link before its buttons, as on a Document card', async () => {
      routes.members = [rawMember({ user_id: 'user-1', role: 'master' })];
      const { user } = render();
      const link = await screen.findByRole('link', { name: 'La Corte' });
      await waitFor(() => expect(buttonsOf('La Corte')).toHaveLength(2));
      expect(cardOf('La Corte').querySelector('a, button')).toBe(link);
      link.focus();
      await user.tab();
      expect(within(cardOf('La Corte')).getByRole('button', { name: 'Aggiungi ai segnalibri' })).toHaveFocus();
      await user.tab();
      expect(within(cardOf('La Corte')).getByRole('button', { name: 'Metti in evidenza' })).toHaveFocus();
    });

    it('shows the visibility as an icon on phones, so it fits next to the buttons', async () => {
      const originalMatchMedia = window.matchMedia;
      window.matchMedia = ((query: string) => ({
        ...originalMatchMedia(query),
        matches: query === '(max-width: 48em)',
      })) as typeof window.matchMedia;
      try {
        routes.members = [rawMember({ user_id: 'user-1', role: 'master' })];
        render();
        await waitFor(() => expect(buttonsOf('La Corte')).toHaveLength(2));
        const badge = within(cardOf('La Corte')).getByRole('img', { name: 'Stanza' });
        expect(badge).not.toHaveTextContent('Stanza');
      } finally {
        window.matchMedia = originalMatchMedia;
      }
    });

    it('spells the visibility out on wider screens', async () => {
      render();
      await screen.findByRole('link', { name: 'La Corte' });
      expect(within(cardOf('La Corte')).getByText('Stanza')).toBeInTheDocument();
      expect(within(cardOf('La Corte')).queryByRole('img', { name: 'Stanza' })).toBeNull();
    });

    it('shows nothing while the Master previews a member', async () => {
      routes.members = [rawMember({ user_id: 'user-1', role: 'master' })];
      render(true);
      await screen.findByRole('link', { name: 'La Corte' });
      expect(buttonsOf('La Corte')).toEqual([]);
    });
  });

  it('starts a new map at Room level until the Room loads', async () => {
    routes.room = new Promise(() => {});
    fetchMock.mockImplementation((path: string) => {
      if (path === '/rooms/room-1/maps/import/preview') return Promise.resolve(importReport);
      if (path === '/rooms/room-1') return new Promise(() => {});
      if (path === '/rooms/room-1/maps') return routes.maps();
      if (path === '/rooms/room-1/members') return Promise.resolve([rawMember({ user_id: 'user-1', role: 'master' })]);
      return Promise.resolve([]);
    });
    const { user } = render();
    await user.click(await screen.findByRole('button', { name: 'Nuova mappa' }));
    expect(screen.getByRole('combobox', { name: 'Visibilità' })).toHaveValue('Stanza (tutti i membri)');
    await user.keyboard('{Escape}');
    await importFile(user);
    expect(screen.getByRole('combobox', { name: 'Visibilità' })).toHaveValue('Stanza (tutti i membri)');
  });

});
