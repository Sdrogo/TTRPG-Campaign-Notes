import type { ReactNode } from 'react';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch } from '../../lib/apiClient';
import { useSession } from '../../hooks/useSession';
import { ViewAsContext } from '../../hooks/useViewAs';
import type { Board } from '../../types/map';
import type { GeoBoard } from '../../types/geoMap';
import { fakeSession, rawGeoMapDetail, rawMapCard, rawMapDetail, rawMember } from '../fixtures';
import { renderWithProviders } from '../utils';
import { RelationshipMapPage } from '../../pages/RelationshipMapPage';
import { saveBlob } from '../../lib/roomExport';
import { notifyError } from '../../lib/notify';
import type { RoomEvent } from '../../lib/roomEvents';

vi.mock('../../lib/apiClient', async (original) => ({
  ...(await original<typeof import('../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));
vi.mock('../../hooks/useSession', () => ({ useSession: vi.fn() }));
// A member's own size for a map's names is kept under the signed-in user's id (ticket #543).
vi.mock('../../lib/auth', async (original) => ({
  ...(await original<typeof import('../../lib/auth')>()),
  signedInUserId: () => 'user-1',
}));
vi.mock('../../lib/roomExport', async (original) => ({
  ...(await original<typeof import('../../lib/roomExport')>()),
  saveBlob: vi.fn(),
}));
vi.mock('../../lib/notify', () => ({ notifyError: vi.fn() }));

// The Room stream (spec 52): open at once, its events sent by the tests.
const stream: { send?: (event: RoomEvent) => void } = {};
vi.mock('../../lib/roomEvents', () => ({
  readRoomEvents: vi.fn((_roomId: string, _signal: AbortSignal, onOpen: () => void, onEvent: (event: RoomEvent) => void) => {
    stream.send = onEvent;
    onOpen();
    return new Promise<void>(() => {});
  }),
}));

// The board has its own tests: here it only reports how it was drawn, and
// makes one change when asked.
vi.mock('../../components/maps/MapBoard', () => ({
  MapBoard: ({
    board,
    editable,
    isMaster,
    onChange,
    onSelectDocument,
    legend,
  }: {
    board: Board;
    editable: boolean;
    isMaster: boolean;
    onChange: (board: Board) => void;
    onSelectDocument?: (documentId: string) => void;
    legend?: { presetName: string | null; compact?: boolean; onEdit?: () => void };
  }) => (
    <div
      data-testid="board"
      data-editable={String(editable)}
      data-master={String(isMaster)}
      data-legend={`${legend?.presetName ?? 'own'}:${String(legend?.compact)}`}
    >
      {board.cards.length} cards
      {legend?.onEdit && (
        <button type="button" onClick={legend.onEdit}>
          legend
        </button>
      )}
      <button type="button" onClick={() => onChange({ ...board, cards: board.cards.slice(1) })}>
        change
      </button>
      {onSelectDocument && (
        <button type="button" onClick={() => onSelectDocument('doc-9')}>
          select
        </button>
      )}
    </div>
  ),
}));

vi.mock('../../components/maps/GeographicBoard', () => ({
  GeographicBoard: ({
    board,
    editable,
    planeWidth,
    tags,
    onChange,
    onSelectDocument,
    onSelectPlace,
    paneItem,
    legend,
    fullScreen,
    height,
    phone,
    sheetHeight,
    notice,
    mapId,
    labelSize,
    onLabelSizeForAll,
    labelSizeSaving,
  }: {
    mapId: string;
    labelSize?: string;
    onLabelSizeForAll?: (size: 'small' | 'medium' | 'large') => void;
    labelSizeSaving?: boolean;
    legend?: { onEdit?: () => void };
    fullScreen?: { on: boolean; onToggle: () => void; name: string };
    height?: string | number;
    phone?: boolean;
    sheetHeight?: number;
    notice?: ReactNode;
    board: GeoBoard;
    editable: boolean;
    planeWidth: number;
    tags: unknown[];
    onChange: (board: GeoBoard) => void;
    onSelectDocument?: (documentId: string) => void;
    onSelectPlace?: (ref: { kind: 'area' | 'pin'; id: string }) => void;
    paneItem?: { kind: string; id: string } | null;
  }) => (
    <div
      data-testid="geo-board"
      data-editable={String(editable)}
      data-plane={planeWidth}
      data-tags={tags.length}
      data-pane={paneItem ? `${paneItem.kind}:${paneItem.id}` : ''}
      data-full={`${String(fullScreen?.on)}:${fullScreen?.name}`}
      data-height={String(height)}
      data-phone={`${String(phone)}:${String(sheetHeight)}`}
      data-names={`${mapId}:${labelSize}:${String(labelSizeSaving)}`}
    >
      {board.areas.length} areas
      {onLabelSizeForAll && (
        <button type="button" onClick={() => onLabelSizeForAll('large')}>
          names for all
        </button>
      )}
      {notice}
      <button type="button" onClick={fullScreen?.onToggle}>
        full screen
      </button>
      <button type="button" onClick={() => onChange({ ...board, areas: board.areas.slice(1) })}>
        change
      </button>
      {legend?.onEdit && (
        <button type="button" onClick={legend.onEdit}>
          edit legend
        </button>
      )}
      {onSelectDocument && (
        <button type="button" onClick={() => onSelectDocument('doc-9')}>
          select
        </button>
      )}
      {onSelectPlace && (
        <button type="button" onClick={() => onSelectPlace({ kind: 'pin', id: 'pin-2' })}>
          select place
        </button>
      )}
    </div>
  ),
}));

const navigate = vi.fn();
vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual<typeof import('react-router-dom')>('react-router-dom')),
  useNavigate: () => navigate,
}));

const fetchMock = vi.mocked(apiFetch);
const sessionMock = vi.mocked(useSession);
type SessionState = ReturnType<typeof useSession>;
type Init = { method?: string; json?: unknown };

const routes = {
  map: () => Promise.resolve(rawMapDetail()) as Promise<unknown>,
  geo: () => Promise.resolve(rawGeoMapDetail()) as Promise<unknown>,
  saveGeo: () => Promise.resolve(rawGeoMapDetail()) as Promise<unknown>,
  save: () => Promise.resolve(rawMapDetail()) as Promise<unknown>,
  update: () => Promise.resolve(rawMapDetail({ name: 'La Corte rinnovata' })) as Promise<unknown>,
  remove: () => Promise.resolve(undefined) as Promise<unknown>,
  exportMap: () => Promise.resolve({ schema_version: 1 }) as Promise<unknown>,
  members: [rawMember({ user_id: 'user-1', role: 'master' })] as unknown,
};

const originalMatchMedia = window.matchMedia;

function wideScreen() {
  window.matchMedia = ((query: string) => ({
    ...originalMatchMedia(query),
    matches: true,
  })) as typeof window.matchMedia;
}

function render(previewing = false, route = '/rooms/room-1/maps/map-1') {
  renderWithProviders(
    <Routes>
      <Route path="/rooms/:roomId/maps/:mapId" element={<RelationshipMapPage />} />
      <Route path="/rooms/:roomId/maps" element={<RelationshipMapPage />} />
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
  routes.map = () => Promise.resolve(rawMapDetail());
  routes.geo = () => Promise.resolve(rawGeoMapDetail());
  routes.saveGeo = () => Promise.resolve(rawGeoMapDetail());
  routes.save = () => Promise.resolve(rawMapDetail());
  routes.update = () => Promise.resolve(rawMapDetail({ name: 'La Corte rinnovata' }));
  routes.remove = () => Promise.resolve(undefined);
  routes.exportMap = () => Promise.resolve({ schema_version: 1 });
  routes.members = [rawMember({ user_id: 'user-1', role: 'master' })];
  sessionMock.mockReturnValue({ session: fakeSession('user-1'), loading: false } as SessionState);
  fetchMock.mockImplementation((path: string, init?: Init) => {
    if (path === '/rooms/room-1/maps/map-1/board') return routes.save();
    if (path === '/rooms/room-1/maps/map-1/export') return routes.exportMap();
    if (path === '/rooms/room-1/maps/map-1/geo' && init?.method === 'PATCH') return routes.saveGeo();
    if (path === '/rooms/room-1/maps/map-1/geo') return routes.geo();
    if (path === '/rooms/room-1/tags') return Promise.resolve([{ id: 'tag-1', name: 'Camarilla', category: null, main_position: null }]);
    if (path === '/rooms/room-1/maps/map-1' && init?.method === 'PATCH') return routes.update();
    if (path === '/rooms/room-1/maps/map-1' && init?.method === 'DELETE') return routes.remove();
    if (path === '/rooms/room-1/maps/map-1') return routes.map();
    if (path === '/rooms/room-1/members') return Promise.resolve(routes.members);
    if (path === '/rooms/room-1/bookmarks') return Promise.resolve({ groups: [], bookmarks: [] });
    if (path === '/rooms/room-1/maps/map-1/spotlight') return Promise.resolve({ players: [] });
    return Promise.resolve([]);
  });
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

type User = ReturnType<typeof userEvent.setup>;

/** Unfolds the map's ⋮ menu. */
async function openActions(user: User) {
  await user.click(await screen.findByRole('button', { name: /^Azioni per la mappa/ }));
}

/** An entry of the map's ⋮ menu, unfolding it first. */
async function menuItem(user: User, name: string) {
  await openActions(user);
  return screen.findByRole('menuitem', { name });
}

// Ticket #467, AC1, AC4, AC10: the bookmark and the Master's star beside the map's name.
describe("the map page's bookmark and spotlight", () => {
  it("gives the Master both on a free map, the star opening the map's spotlight", async () => {
    const { user } = render();
    const add = await screen.findByRole('button', { name: 'Aggiungi ai segnalibri' });
    await vi.waitFor(() => expect(add).toBeEnabled());
    await user.click(add);
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks', { method: 'POST', json: { map_id: 'map-1' } });
    await user.click(await screen.findByRole('button', { name: 'Metti in evidenza' }));
    await screen.findByRole('dialog', { name: 'Metti in evidenza' });
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/maps/map-1/spotlight');
  });

  it('gives a Player the bookmark only, on a geographic map', async () => {
    routes.map = () =>
      Promise.resolve(rawMapDetail({ kind: 'geographic', plane_width: 2000, plane_height: 1400, groups: [], cards: [], arrows: [] }));
    routes.members = [rawMember({ user_id: 'user-1', role: 'player' })];
    render();
    await screen.findByTestId('geo-board');
    expect(screen.getByRole('button', { name: 'Aggiungi ai segnalibri' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Metti in evidenza' })).toBeNull();
  });

  // QA: beside the buttons a phone kept only a few letters of the name.
  it('gives the name a row of its own on a phone', async () => {
    render();
    expect((await screen.findByRole('heading', { name: 'La Corte' })).style.flex).toBe('1 1 100%');
  });

  it('keeps the name on one row with the buttons on a wide screen', async () => {
    wideScreen();
    render();
    expect((await screen.findByRole('heading', { name: 'La Corte' })).style.flex).toBe('0 1 auto');
  });

  it('shows neither while the Master previews a member', async () => {
    render(true);
    await screen.findByTestId('board');
    expect(screen.queryByRole('button', { name: 'Aggiungi ai segnalibri' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Metti in evidenza' })).toBeNull();
  });
});

describe('RelationshipMapPage', () => {
  it('waits for the session, and asks to sign in without one', () => {
    sessionMock.mockReturnValue({ session: null, loading: true } as SessionState);
    render();
    expect(document.querySelector('.mantine-Loader-root')).toBeInTheDocument();
  });

  it('asks to sign in without a session', () => {
    sessionMock.mockReturnValue({ session: null, loading: false } as SessionState);
    render();
    expect(screen.getByText('Accedi per vedere le mappe di questa Stanza.')).toBeInTheDocument();
  });

  it('renders nothing without a map in the URL', () => {
    render(false, '/rooms/room-1/maps');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('says when the map cannot be found', async () => {
    routes.map = () => Promise.reject(new ApiError(404, 'Not found'));
    render();
    expect(await screen.findByText('Mappa non trovata.')).toBeInTheDocument();
  });

  it('says the map is gone once it is deleted (spec 52)', async () => {
    render();
    expect(await screen.findByRole('heading', { name: 'La Corte' })).toBeInTheDocument();
    act(() => stream.send!({ topic: 'map', revision: 9, kind: 'deleted', id: 'map-1' }));
    expect(await screen.findByText('Mappa non trovata.')).toBeInTheDocument();
  });

  it('says the map is not found once it is hidden from the viewer (spec 52)', async () => {
    render();
    expect(await screen.findByRole('heading', { name: 'La Corte' })).toBeInTheDocument();
    routes.map = () => Promise.reject(new ApiError(404, 'Not found'));
    act(() => stream.send!({ topic: 'map', revision: 99, kind: 'changed', id: 'map-1' }));
    expect(await screen.findByText('Mappa non trovata.')).toBeInTheDocument();
  });

  it('shows the map read-only on a phone', async () => {
    render();
    expect(await screen.findByRole('heading', { name: 'La Corte' })).toBeInTheDocument();
    expect(screen.getByText('Chi serve chi')).toBeInTheDocument();
    expect(await screen.findByText(/sola lettura/)).toBeInTheDocument();
    expect(screen.getByTestId('board')).toHaveAttribute('data-editable', 'false');
  });

  it('gives the board a read-only legend chip on a phone (spec 68)', async () => {
    render();
    const board = await screen.findByTestId('board');
    expect(board).toHaveAttribute('data-legend', 'own:true');
    expect(screen.queryByRole('button', { name: 'legend' })).not.toBeInTheDocument();
  });

  it("opens the legend dialog from the board's legend for who edits it (spec 68)", async () => {
    wideScreen();
    routes.map = () =>
      Promise.resolve(rawMapDetail({ color_legend: { green: 'Alleato' }, legend_preset: { id: 'preset-1', name: 'Corte' } }));
    const { user } = render();
    const board = await screen.findByTestId('board');
    expect(board).toHaveAttribute('data-legend', 'Corte:false');
    await user.click(screen.getByRole('button', { name: 'legend' }));
    const dialog = await screen.findByRole('dialog', { name: 'Legenda dei colori' });
    expect(dialog).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Annulla' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog', { name: 'Legenda dei colori' })).not.toBeInTheDocument());
  });

  it('cuts the description short until a tap or a key opens it, and closes it again', async () => {
    const { user } = render();
    const description = await screen.findByRole('button', { name: 'Chi serve chi' });
    expect(description).toHaveAttribute('aria-expanded', 'false');
    await user.click(description);
    expect(description).toHaveAttribute('aria-expanded', 'true');
    await user.click(description);
    expect(description).toHaveAttribute('aria-expanded', 'false');
    description.focus();
    await user.keyboard('{Enter}');
    expect(description).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard(' ');
    expect(description).toHaveAttribute('aria-expanded', 'false');
    await user.keyboard('a');
    expect(description).toHaveAttribute('aria-expanded', 'false');
  });

  it('saves the board shortly after a change and says so', async () => {
    wideScreen();
    const { user } = render();
    const board = await screen.findByTestId('board');
    expect(board).toHaveAttribute('data-editable', 'true');
    await vi.waitFor(() => expect(board).toHaveAttribute('data-master', 'true'));

    await user.click(screen.getByRole('button', { name: 'change' }));
    expect(screen.getByRole('status')).toHaveTextContent('Modifiche non salvate');
    expect(board).toHaveTextContent('2 cards');
    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Salvato'), { timeout: 2000 });
    expect(fetchMock).toHaveBeenCalledWith(
      '/rooms/room-1/maps/map-1/board',
      expect.objectContaining({ method: 'PATCH', json: expect.objectContaining({ deleted_ids: ['card-1'] }) }),
    );
  });

  it('shows why a save failed and retries it', async () => {
    wideScreen();
    routes.save = () => Promise.reject(new ApiError(409, 'Troppe carte'));
    const { user } = render();
    await user.click(await screen.findByRole('button', { name: 'change' }));
    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Troppe carte'), { timeout: 2000 });

    routes.save = () => Promise.resolve(rawMapDetail());
    await user.click(screen.getByRole('button', { name: 'Riprova' }));
    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Salvato'));
  });

  // Ticket #527, QA: the map closed to Players while a change of theirs waits.
  it.each([
    ['a free map', (lost: boolean) => {
      routes.map = () => Promise.resolve(rawMapDetail({ revision: lost ? 9 : 1, can_edit: !lost }));
      routes.save = () => Promise.reject(new ApiError(500, 'Guasto'));
    }],
    ['a geographic map', (lost: boolean) => {
      routes.map = () => Promise.resolve(rawMapDetail({ kind: 'geographic' }));
      routes.geo = () => Promise.resolve(rawGeoMapDetail({ revision: lost ? 9 : 1, can_edit: !lost }));
      routes.saveGeo = () => Promise.reject(new ApiError(500, 'Guasto'));
    }],
  ])('says that a change is lost on %s once the viewer may no longer edit it', async (_, serve) => {
    wideScreen();
    vi.mocked(notifyError).mockReset();
    serve(false);
    const { user } = render();
    await user.click(await screen.findByRole('button', { name: 'change' }));
    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Guasto'), { timeout: 2000 });
    expect(notifyError).not.toHaveBeenCalled();
    serve(true);
    act(() => stream.send?.({ topic: 'map', revision: 9, kind: 'changed', id: 'map-1' }));
    await vi.waitFor(() =>
      expect(notifyError).toHaveBeenCalledExactlyOnceWith('Le ultime modifiche alla mappa non sono state salvate.'),
    );
  });

  // Ticket #486: a long error (the Demo's read-only sentence) gets a line of
  // its own under the title row; the short states stay in the row.
  it('puts a save error and its retry on their own line under the title row', async () => {
    wideScreen();
    routes.save = () => Promise.reject(new ApiError(403, 'La demo è in sola lettura'));
    const { user } = render();
    const titleRow = (await screen.findByRole('heading', { name: 'La Corte' })).parentElement!;
    await user.click(await screen.findByRole('button', { name: 'change' }));
    expect(titleRow).toContainElement(screen.getByRole('status'));

    await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('La demo è in sola lettura'), {
      timeout: 2000,
    });
    const status = screen.getByRole('status');
    expect(titleRow).not.toContainElement(status);
    expect(titleRow).not.toContainElement(screen.getByRole('button', { name: 'Riprova' }));
    expect(status.parentElement).toContainElement(screen.getByRole('button', { name: 'Riprova' }));

    routes.save = () => Promise.resolve(rawMapDetail());
    await user.click(screen.getByRole('button', { name: 'Riprova' }));
    await vi.waitFor(() => expect(titleRow).toContainElement(screen.getByRole('status')));
    expect(screen.getByRole('status')).toHaveTextContent('Salvato');
    expect(screen.queryByRole('button', { name: 'Riprova' })).toBeNull();
  });

  it('falls back to a generic message when a save fails without one', async () => {
    wideScreen();
    routes.save = () => Promise.reject(new ApiError(500, ''));
    const { user } = render();
    await user.click(await screen.findByRole('button', { name: 'change' }));
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Riprova' })).toBeInTheDocument(), {
      timeout: 2000,
    });
    expect(screen.getByRole('status')).toHaveTextContent('Non salvato');
  });

  it('changes the map settings', async () => {
    const { user } = render();
    await user.click(await menuItem(user, 'Impostazioni della mappa'));
    const name = screen.getByRole('textbox', { name: /Nome/ });
    await user.clear(name);
    await user.type(name, 'La Corte rinnovata');
    await user.click(screen.getByRole('button', { name: 'Salva' }));
    await vi.waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/rooms/room-1/maps/map-1',
        expect.objectContaining({ method: 'PATCH', json: expect.objectContaining({ name: 'La Corte rinnovata' }) }),
      ),
    );
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: 'Salva' })).not.toBeInTheDocument());
  });

  it('shows why the settings were refused, and forgets it on close', async () => {
    routes.update = () => Promise.reject(new ApiError(422, 'Nome già usato'));
    const { user } = render();
    await user.click(await menuItem(user, 'Impostazioni della mappa'));
    await user.click(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText('Nome già usato')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(await menuItem(user, 'Impostazioni della mappa'));
    expect(screen.queryByText('Nome già usato')).not.toBeInTheDocument();
  });

  it('deletes the map after confirming, then goes back to the maps', async () => {
    const { user } = render();
    await user.click(await menuItem(user, 'Elimina mappa'));
    await user.click(screen.getByRole('button', { name: 'Annulla' }));
    await user.click(await menuItem(user, 'Elimina mappa'));
    await user.click(await screen.findByRole('button', { name: 'Elimina' }));
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/rooms/room-1/maps'));
  });

  it('shows why the map could not be deleted', async () => {
    routes.remove = () => Promise.reject(new ApiError(403, 'Non puoi'));
    const { user } = render();
    await user.click(await menuItem(user, 'Elimina mappa'));
    await user.click(await screen.findByRole('button', { name: 'Elimina' }));
    expect(await screen.findByText('Non puoi')).toBeInTheDocument();
  });

  it('offers no editing in a preview, nor to whoever cannot edit', async () => {
    wideScreen();
    render(true);
    const board = await screen.findByTestId('board');
    expect(board).toHaveAttribute('data-editable', 'false');
    expect(board).toHaveAttribute('data-master', 'false');
    // Nothing left for the ⋮ menu: the split has its own button (spec 62c).
    expect(screen.queryByRole('button', { name: /^Azioni per la mappa/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anteprima', pressed: false })).toBeInTheDocument();
    expect(screen.queryByText(/sola lettura/)).not.toBeInTheDocument();
  });

  it('shows a map without a description to someone who cannot edit it', async () => {
    routes.map = () => Promise.resolve(rawMapDetail({ description: '', can_edit: false, can_manage: false }));
    render();
    await screen.findByRole('heading', { name: 'La Corte' });
    // On a phone, with nothing to manage, there is no ⋮ at all.
    expect(screen.queryByRole('button', { name: /^Azioni per la mappa/ })).not.toBeInTheDocument();
  });

  it('opens the settings before the members load, with no selective list', async () => {
    routes.map = () => Promise.resolve(rawMapDetail({ selective_user_ids: null }));
    routes.members = new Promise(() => {});
    const { user } = render();
    await user.click(await menuItem(user, 'Impostazioni della mappa'));
    expect(screen.getByRole('textbox', { name: /Nome/ })).toHaveValue('La Corte');
  });

  it('draws the board before the Room Documents and Tags load', async () => {
    const answer = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((path: string, init?: Init) =>
      /\/(documents|tags)/.test(path) ? new Promise(() => {}) : answer(path, init),
    );
    render();
    expect(await screen.findByTestId('board')).toHaveTextContent('cards');
  });

  it('closes the delete confirmation with Escape', async () => {
    const { user } = render();
    await user.click(await menuItem(user, 'Elimina mappa'));
    expect(await screen.findByText('Eliminare questa mappa?')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByText('Eliminare questa mappa?')).not.toBeInTheDocument());
  });

  it('opens the Document of a card beside the map with a click, and splits with the Anteprima button (spec 37, 62b, 62c)', async () => {
    wideScreen();
    const { user } = render(false, '/rooms/room-1/maps/map-1');
    expect(await screen.findByTestId('board')).toBeInTheDocument();

    // A click on a card opens the pane straight away, even while it is closed.
    await user.click(screen.getByRole('button', { name: 'select' }));
    expect(await screen.findByRole('link', { name: 'Apri il Documento' })).toHaveAttribute(
      'href',
      '/rooms/room-1/documents/doc-9',
    );

    const toggle = screen.getByRole('button', { name: 'Anteprima', pressed: true });
    expect(toggle).toHaveTextContent('Anteprima');
    await user.click(toggle);
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Anteprima', pressed: false }));
    expect(await screen.findByText('Seleziona una card per vederne le info')).toBeInTheDocument();

    // The split no longer hides in the ⋮ menu.
    await openActions(user);
    expect(screen.queryByRole('menuitem', { name: /pannello affiancato|Anteprima/ })).not.toBeInTheDocument();
  });

  describe('a geographic map (spec 38)', () => {
    const geographic = () =>
      Promise.resolve(rawMapDetail({ kind: 'geographic', plane_width: 2000, plane_height: 1400, groups: [], cards: [], arrows: [] }));

    it('draws its plane, with the Tag filter for everyone, and saves a change', async () => {
      wideScreen();
      routes.map = geographic;
      const { user } = render();
      const board = await screen.findByTestId('geo-board');
      expect(board).toHaveAttribute('data-plane', '2000');
      expect(board).toHaveTextContent('2 areas');
      await vi.waitFor(() => expect(board).toHaveAttribute('data-tags', '1'));
      await user.click(screen.getByRole('button', { name: 'change' }));
      expect(board).toHaveTextContent('1 areas');
      await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Salvato'), { timeout: 2000 });
      expect(fetchMock).toHaveBeenCalledWith(
        '/rooms/room-1/maps/map-1/geo',
        expect.objectContaining({ method: 'PATCH', json: expect.objectContaining({ areas: [], deleted_ids: ['area-1'] }) }),
      );
    });

    it('opens the area legend dialog for an editor (spec 77b)', async () => {
      wideScreen();
      routes.map = geographic;
      const { user } = render();
      await user.click(await screen.findByRole('button', { name: 'edit legend' }));
      expect(await screen.findByRole('dialog', { name: 'Legenda dei colori delle aree' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Annulla' }));
      await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('opens the plane dialog for whoever manages the map', async () => {
      wideScreen();
      routes.map = geographic;
      const { user } = render();
      await user.click(await menuItem(user, 'Mappa'));
      expect(await screen.findByRole('textbox', { name: 'Larghezza' })).toHaveValue('2000');
      await user.keyboard('{Escape}');
      await vi.waitFor(() => expect(screen.queryByRole('textbox', { name: 'Larghezza' })).not.toBeInTheDocument());
    });

    it('offers no plane dialog to whoever cannot edit, and shows its Documents in the split', async () => {
      wideScreen();
      routes.map = () => geographic().then((map) => ({ ...map, can_edit: false, can_manage: false }));
      routes.geo = () => Promise.resolve(rawGeoMapDetail({ can_edit: false, can_manage: false }));
      const { user } = render();
      expect(await screen.findByTestId('geo-board')).toHaveAttribute('data-editable', 'false');
      await openActions(user);
      expect(screen.queryByRole('menuitem', { name: 'Mappa' })).not.toBeInTheDocument();
      await user.keyboard('{Escape}');
      await user.click(await screen.findByRole('button', { name: 'select' }));
      expect(await screen.findByRole('link', { name: 'Apri il Documento' })).toHaveAttribute('href', '/rooms/room-1/documents/doc-9');
    });

    it('opens a plain place beside the map, and its linked Document from there (spec 50)', async () => {
      wideScreen();
      routes.map = () => geographic().then((map) => ({ ...map, can_edit: false, can_manage: false }));
      routes.geo = () => Promise.resolve(rawGeoMapDetail({ can_edit: false, can_manage: false }));
      const { user } = render();
      await user.click(await screen.findByRole('button', { name: 'select place' }));
      const pane = await screen.findByRole('complementary', { name: 'Luogo aperto accanto alla mappa' });
      expect(pane).toHaveTextContent('Shibuya 109');
      expect(pane).toHaveTextContent('Il cilindro argentato.');
      expect(screen.getByTestId('geo-board')).toHaveAttribute('data-pane', 'pin:pin-2');

      // Shibuya Sky is doc-2's pin: it opens the Document, still selected on the map.
      await user.click(screen.getByRole('button', { name: /Shibuya Sky/ }));
      expect(await screen.findByRole('complementary', { name: 'Documento affiancato' })).toBeInTheDocument();
      expect(screen.getByTestId('geo-board')).toHaveAttribute('data-pane', 'pin:pin-1');

      await user.click(screen.getByRole('button', { name: 'Chiudi il pannello' }));
      expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
      expect(screen.getByTestId('geo-board')).toHaveAttribute('data-pane', '');
    });

    it('reopens a place from the address', async () => {
      wideScreen();
      routes.map = geographic;
      render(false, '/rooms/room-1/maps/map-1?side=place:area:area-2');
      const pane = await screen.findByRole('complementary', { name: 'Luogo aperto accanto alla mappa' });
      expect(pane).toHaveTextContent('Il bosco');
      expect(pane).toHaveTextContent('Sacro');
      expect(screen.getByTestId('geo-board')).toHaveAttribute('data-pane', 'area:area-2');
    });

    it('opens a linked plain place in the pane', async () => {
      wideScreen();
      routes.map = geographic;
      const raw = rawGeoMapDetail();
      // Il bosco (plain) links to Shibuya 109 (plain).
      const link = { ...raw.links[0], from_end: { area_id: 'area-2', pin_id: null } };
      routes.geo = () => Promise.resolve(rawGeoMapDetail({ links: [link] }));
      const { user } = render(false, '/rooms/room-1/maps/map-1?side=place:area:area-2');
      await screen.findByRole('complementary', { name: 'Luogo aperto accanto alla mappa' });
      await user.click(screen.getByRole('button', { name: /Shibuya 109/ }));
      await vi.waitFor(() => expect(screen.getByTestId('geo-board')).toHaveAttribute('data-pane', 'pin:pin-2'));
      expect(screen.getByRole('complementary')).toHaveTextContent('Il cilindro argentato.');
    });

    // Ticket #542: the description on the name's line, so the board is taller.
    it('puts the description beside the name on a wide screen, whole in a tooltip (AC1)', async () => {
      wideScreen();
      routes.map = geographic;
      const { user } = render();
      const titleRow = (await screen.findByRole('heading', { name: 'Shibuya di notte' })).parentElement!;
      const description = within(titleRow).getByText('Chi serve chi');
      // One line, cut short: no longer the button that unfolds it.
      expect(screen.queryByRole('button', { name: 'Chi serve chi' })).not.toBeInTheDocument();
      description.focus();
      expect(description).toHaveFocus();
      expect(await screen.findByRole('tooltip')).toHaveTextContent('Chi serve chi');
      await user.tab();
    });

    describe('on a phone (ticket #544)', () => {
      const sheet = () => document.querySelector<HTMLElement>('[data-bottom-sheet]');

      // AC5: the heading is one row, so the map takes the screen.
      it('has a one-row heading: the name, the bookmark, the spotlight and the actions as an icon', async () => {
        routes.map = geographic;
        const { user } = render();
        const name = await screen.findByRole('heading', { name: 'Shibuya di notte' });
        expect(name.style.flex).toBe('1 1 auto');
        expect(name.parentElement!.style.getPropertyValue('--group-wrap')).toBe('nowrap');
        const row = within(name.parentElement!);
        expect(row.getByRole('button', { name: 'Aggiungi ai segnalibri' })).toBeInTheDocument();
        expect(await row.findByRole('button', { name: 'Metti in evidenza' })).toBeInTheDocument();
        // No description, no badge, and no line of its own for the read-only sentence.
        expect(screen.queryByText('Chi serve chi')).not.toBeInTheDocument();
        expect(screen.queryByText('Stanza')).not.toBeInTheDocument();
        expect(screen.queryByText(/sola lettura/)).not.toBeInTheDocument();
        const actions = row.getByRole('button', { name: 'Azioni per la mappa Shibuya di notte' });
        expect(actions).toHaveTextContent('');
        // Spec 38 Decision 12 still holds: the sentence is first in the menu, for who could edit.
        await user.click(actions);
        const menu = await screen.findByRole('menu');
        expect(within(menu).getByText('Su uno schermo così piccolo la mappa è in sola lettura.')).toBeInTheDocument();
        expect(within(menu).getByRole('menuitem', { name: 'Esporta la mappa (JSON)' })).toBeInTheDocument();
        const board = screen.getByTestId('geo-board');
        expect(board).toHaveAttribute('data-editable', 'false');
        expect(board).toHaveAttribute('data-phone', 'true:0');
        expect(board).toHaveAttribute('data-height', 'undefined');
      });

      it('says nothing about editing to who could not edit the map anyway', async () => {
        routes.map = () => geographic().then((map) => ({ ...map, can_edit: false, can_manage: false }));
        routes.geo = () => Promise.resolve(rawGeoMapDetail({ can_edit: false, can_manage: false }));
        const { user } = render();
        await openActions(user);
        const menu = await screen.findByRole('menu');
        expect(within(menu).queryByText(/sola lettura/)).not.toBeInTheDocument();
      });

      it('keeps the wide heading and no sheet on a wide screen', async () => {
        wideScreen();
        routes.map = geographic;
        render(false, '/rooms/room-1/maps/map-1?side=place:area:area-2');
        await screen.findByRole('complementary', { name: 'Luogo aperto accanto alla mappa' });
        expect(sheet()).toBeNull();
        expect(screen.getByTestId('geo-board')).toHaveAttribute('data-phone', 'false:0');
        expect(screen.getByRole('button', { name: 'Azioni per la mappa Shibuya di notte' })).toHaveTextContent('Azioni');
      });

      // AC6: a plain place in a sheet as tall as what it says; the board is told how much it covers.
      it('opens a plain place in a bottom sheet, tells the board its height, and closes it', async () => {
        routes.map = geographic;
        routes.geo = () => Promise.resolve(rawGeoMapDetail({ color_legend: { emerald: 'Terra di nessuno' } }));
        const measure = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ height: 212, top: 0 } as DOMRect);
        try {
          const { user } = render();
          await user.click(await screen.findByRole('button', { name: 'select place' }));
          const pane = await screen.findByRole('complementary', { name: 'Luogo aperto accanto alla mappa' });
          expect(sheet()).toContainElement(pane);
          expect(sheet()!.style.maxHeight).toBe('50dvh');
          // Not dragged taller: it is as tall as its content.
          expect(screen.queryByRole('button', { name: 'Ingrandisci il pannello' })).not.toBeInTheDocument();
          expect(pane).toHaveTextContent('Shibuya 109');
          expect(pane).toHaveTextContent('Luogo sulla mappa');
          const board = screen.getByTestId('geo-board');
          await vi.waitFor(() => expect(board).toHaveAttribute('data-phone', 'true:212'));
          expect(board).toHaveAttribute('data-pane', 'pin:pin-2');
          // The page under it is not pushed up for a lower half.
          expect(screen.getAllByRole('complementary')).toHaveLength(1);

          await user.click(screen.getByRole('button', { name: 'Chiudi il pannello' }));
          expect(sheet()).toBeNull();
          expect(board).toHaveAttribute('data-phone', 'true:0');
          expect(board).toHaveAttribute('data-pane', '');
        } finally {
          measure.mockRestore();
        }
      });

      it("says what an area's color means in its sheet", async () => {
        routes.map = geographic;
        routes.geo = () => Promise.resolve(rawGeoMapDetail({ color_legend: { emerald: 'Terra di nessuno' } }));
        render(false, '/rooms/room-1/maps/map-1?side=place:area:area-2');
        const pane = await screen.findByRole('complementary', { name: 'Luogo aperto accanto alla mappa' });
        expect(pane).toHaveTextContent('Area sulla mappa · Terra di nessuno');
      });

      it("opens a Document's place in a sheet half the screen tall, which drags taller", async () => {
        routes.map = geographic;
        const { user } = render();
        await user.click(await screen.findByRole('button', { name: 'select' }));
        const pane = await screen.findByRole('complementary', { name: 'Documento affiancato' });
        expect(sheet()).toContainElement(pane);
        expect(sheet()!.style.height).toBe('50dvh');
        await user.click(screen.getByRole('button', { name: 'Ingrandisci il pannello' }));
        expect(sheet()!.style.height).toMatch(/^calc\(100dvh [-+] \d+px\)$/);
        // From a plain place to a Document's: a new sheet, at its own size.
        await user.click(screen.getByRole('button', { name: 'select place' }));
        expect(await screen.findByRole('complementary', { name: 'Luogo aperto accanto alla mappa' })).toBeInTheDocument();
        expect(sheet()!.style.maxHeight).toBe('50dvh');
      });

      it('opens no sheet for an address that names no place, or nothing', async () => {
        routes.map = geographic;
        render(false, '/rooms/room-1/maps/map-1?side=place:zone:x');
        await screen.findByTestId('geo-board');
        expect(sheet()).toBeNull();
      });

      it('opens no sheet for an empty side', async () => {
        routes.map = geographic;
        render(false, '/rooms/room-1/maps/map-1?side=');
        await screen.findByTestId('geo-board');
        expect(sheet()).toBeNull();
      });
    });

    it('keeps the description on its own line on a phone on a free map', async () => {
      render();
      expect(await screen.findByRole('button', { name: 'Chi serve chi' })).toHaveAttribute('aria-expanded', 'false');
    });

    describe('full screen (ticket #542)', () => {
      it('hides the top bar and the heading, keeps the split pane, and comes back (AC5, AC6)', async () => {
        wideScreen();
        routes.map = geographic;
        const { user } = render();
        const board = await screen.findByTestId('geo-board');
        expect(board).toHaveAttribute('data-full', 'false:Shibuya di notte');
        expect(board).toHaveAttribute('data-height', 'undefined');
        expect(screen.getByRole('banner')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'full screen' }));
        // The same board, not a new one: it keeps its zoom and position.
        expect(screen.getByTestId('geo-board')).toBe(board);
        expect(board).toHaveAttribute('data-full', 'true:Shibuya di notte');
        expect(board).toHaveAttribute('data-height', '100dvh');
        expect(screen.queryByRole('banner')).not.toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: 'Shibuya di notte' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Anteprima' })).not.toBeInTheDocument();
        // The page, with its pane, lies over the window.
        const layer = board.closest('.split-view') as HTMLElement;
        expect(layer.style.position).toBe('fixed');

        // A place still opens beside the map.
        await user.click(screen.getByRole('button', { name: 'select place' }));
        const pane = await screen.findByRole('complementary', { name: 'Luogo aperto accanto alla mappa' });
        expect(layer).toContainElement(pane);
        expect(screen.getByTestId('geo-board')).toBe(board);

        await user.click(screen.getByRole('button', { name: 'full screen' }));
        expect(screen.getByTestId('geo-board')).toBe(board);
        expect(board).toHaveAttribute('data-full', 'false:Shibuya di notte');
        expect(screen.getByRole('banner')).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Shibuya di notte' })).toBeInTheDocument();
        expect(layer.style.position).toBe('');
        expect(screen.getByRole('complementary', { name: 'Luogo aperto accanto alla mappa' })).toBeInTheDocument();
      });

      it('says a failed save over the map, with its retry', async () => {
        wideScreen();
        routes.map = geographic;
        routes.saveGeo = () => Promise.reject(new ApiError(403, 'La demo è in sola lettura'));
        const { user } = render();
        await user.click(await screen.findByRole('button', { name: 'full screen' }));
        await user.click(screen.getByRole('button', { name: 'change' }));
        const board = screen.getByTestId('geo-board');
        await vi.waitFor(() => expect(within(board).getByRole('status')).toHaveTextContent('La demo è in sola lettura'), {
          timeout: 2000,
        });
        routes.saveGeo = () => Promise.resolve(rawGeoMapDetail());
        await user.click(within(board).getByRole('button', { name: 'Riprova' }));
        await vi.waitFor(() => expect(within(board).queryByRole('status')).not.toBeInTheDocument());
      });

      it('falls back to a generic message over the map too', async () => {
        wideScreen();
        routes.map = geographic;
        routes.saveGeo = () => Promise.reject(new ApiError(500, ''));
        const { user } = render();
        await user.click(await screen.findByRole('button', { name: 'full screen' }));
        await user.click(screen.getByRole('button', { name: 'change' }));
        const board = screen.getByTestId('geo-board');
        await vi.waitFor(() => expect(within(board).getByRole('status')).toHaveTextContent('Non salvato'), {
          timeout: 2000,
        });
      });

      // Ticket #544: the place's sheet lies over the map, which keeps the whole window.
      it('keeps the whole window with a place open on a phone, its sheet over the map', async () => {
        routes.map = geographic;
        const { user } = render(false, '/rooms/room-1/maps/map-1?side=place:area:area-2');
        const board = await screen.findByTestId('geo-board');
        await user.click(screen.getByRole('button', { name: 'full screen' }));
        expect(board).toHaveAttribute('data-height', '100dvh');
        expect(document.querySelector('[data-bottom-sheet]')).toContainElement(
          screen.getByRole('complementary', { name: 'Luogo aperto accanto alla mappa' }),
        );
        // The heading goes, and the actions with it.
        expect(screen.queryByRole('button', { name: /^Azioni per la mappa/ })).not.toBeInTheDocument();
      });
    });

    describe('the size of its names (ticket #543)', () => {
      afterEach(() => {
        window.localStorage.clear();
      });

      it("draws the names at the map's size", async () => {
        routes.map = geographic;
        routes.geo = () => Promise.resolve(rawGeoMapDetail({ label_size: 'small' }));
        render();
        expect(await screen.findByTestId('geo-board')).toHaveAttribute('data-names', 'map-1:small:false');
      });

      it("saves a manager's size as the map's, for everyone, and lets go of their own (AC11)", async () => {
        window.localStorage.setItem('ttrpg.geoLabelSize.user-1.map-1', 'large');
        wideScreen();
        routes.map = geographic;
        const { user } = render();
        await user.click(await screen.findByRole('button', { name: 'names for all' }));
        await vi.waitFor(() =>
          expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/maps/map-1', { method: 'PATCH', json: { label_size: 'large' } }),
        );
        // Their own choice is everyone's now: they follow the map again.
        await vi.waitFor(() => expect(window.localStorage.getItem('ttrpg.geoLabelSize.user-1.map-1')).toBeNull());
        expect(notifyError).not.toHaveBeenCalled();
      });

      it('says why the size could not be saved, and keeps the choice', async () => {
        window.localStorage.setItem('ttrpg.geoLabelSize.user-1.map-1', 'large');
        vi.mocked(notifyError).mockReset();
        wideScreen();
        routes.map = geographic;
        routes.update = () => Promise.reject(new ApiError(403, 'Solo chi gestisce la mappa può farlo'));
        const { user } = render();
        await user.click(await screen.findByRole('button', { name: 'names for all' }));
        await vi.waitFor(() => expect(notifyError).toHaveBeenCalledWith(new ApiError(403, 'Solo chi gestisce la mappa può farlo')));
        expect(window.localStorage.getItem('ttrpg.geoLabelSize.user-1.map-1')).toBe('large');
      });

      it('gives it to a manager only: not to a Player, even one who can edit the map (AC12)', async () => {
        wideScreen();
        routes.map = () => geographic().then((map) => ({ ...map, can_edit: true, can_manage: false }));
        routes.geo = () => Promise.resolve(rawGeoMapDetail({ can_edit: true, can_manage: false }));
        render();
        expect(await screen.findByTestId('geo-board')).toHaveAttribute('data-editable', 'true');
        expect(screen.queryByRole('button', { name: 'names for all' })).not.toBeInTheDocument();
      });
    });

    it('downloads the map as a JSON file for whoever sees it (spec 38_3)', async () => {
      routes.map = () => geographic().then((map) => ({ ...map, can_edit: false, can_manage: false }));
      routes.geo = () => Promise.resolve(rawGeoMapDetail({ can_edit: false, can_manage: false }));
      const { user } = render();
      await user.click(await menuItem(user, 'Esporta la mappa (JSON)'));
      await vi.waitFor(() => expect(saveBlob).toHaveBeenCalled());
      const [blob, name] = vi.mocked(saveBlob).mock.calls[0] as [Blob, string];
      expect(name).toMatch(/^shibuya-di-notte-\d{4}-\d{2}-\d{2}\.json$/);
      expect(JSON.parse(await blob.text())).toEqual({ schema_version: 1 });
    });

    it('says why the map could not be exported', async () => {
      routes.map = geographic;
      routes.exportMap = () => Promise.reject(new ApiError(404, 'Mappa non trovata'));
      const { user } = render();
      await user.click(await menuItem(user, 'Esporta la mappa (JSON)'));
      await vi.waitFor(() => expect(notifyError).toHaveBeenCalledWith(new ApiError(404, 'Mappa non trovata')));
    });

    it('waits for its content, and says when it cannot be found', async () => {
      routes.map = geographic;
      routes.geo = () => new Promise(() => {});
      render();
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/maps/map-1/geo'));
      expect(document.querySelector('.mantine-Loader-root')).toBeInTheDocument();
    });

    it('says the map is not found when its content fails to load', async () => {
      routes.map = geographic;
      routes.geo = () => Promise.reject(new ApiError(404, 'Not found'));
      render();
      expect(await screen.findByText('Mappa non trovata.')).toBeInTheDocument();
    });
  });

  describe('maps editable by players (spec 42)', () => {
    it('lets a Player edit an unlocked map, without its settings or deletion', async () => {
      wideScreen();
      routes.members = [rawMember({ user_id: 'user-1', role: 'player' })];
      routes.map = () =>
        Promise.resolve(rawMapDetail({ players_can_edit: true, can_edit: true, can_manage: false, selective_user_ids: null }));
      render();
      expect(await screen.findByTestId('board')).toHaveAttribute('data-editable', 'true');
      expect(screen.getByText('Modificabile dai Player')).toBeInTheDocument();
      // No settings nor deletion, so no ⋮ menu at all.
      expect(screen.queryByRole('button', { name: /^Azioni per la mappa/ })).not.toBeInTheDocument();
    });

    it('unlocks the map from its settings', async () => {
      const { user } = render();
      await user.click(await menuItem(user, 'Impostazioni della mappa'));
      await user.click(screen.getByRole('switch', { name: /I Player possono modificare la mappa/ }));
      await user.click(screen.getByRole('button', { name: 'Salva' }));
      await vi.waitFor(() =>
        expect(fetchMock).toHaveBeenCalledWith(
          '/rooms/room-1/maps/map-1',
          expect.objectContaining({ method: 'PATCH', json: expect.objectContaining({ players_can_edit: true }) }),
        ),
      );
    });

    it('saves from the last revision, one save at a time', async () => {
      wideScreen();
      let answer: (value: unknown) => void = () => {};
      routes.save = () => new Promise((resolve) => (answer = resolve));
      const { user } = render();
      await user.click(await screen.findByRole('button', { name: 'change' }));
      await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Salvataggio'), { timeout: 2000 });
      await user.click(screen.getByRole('button', { name: 'change' }));
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const saves = () => fetchMock.mock.calls.filter(([path]) => path === '/rooms/room-1/maps/map-1/board');
      expect(saves()).toHaveLength(1);
      expect(saves()[0][1]).toMatchObject({ json: { base_revision: 3 } });

      routes.save = () => Promise.resolve(rawMapDetail({ revision: 5 }));
      answer(rawMapDetail({ revision: 4 }));
      await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Salvato'));
      expect(saves()).toHaveLength(2);
      expect(saves()[1][1]).toMatchObject({ json: { base_revision: 4 } });
      expect(screen.getByTestId('board')).toHaveTextContent('1 cards');
    });

    it("keeps another editor's card from a save's answer and the editor's own deletion (spec 43)", async () => {
      wideScreen();
      const theirs = rawMapCard({ id: 'card-9', document_id: null, text: 'Il debito di Mira', document: null });
      routes.save = () => Promise.resolve(rawMapDetail({ revision: 5, cards: [...rawMapDetail().cards, theirs] }));
      const { user } = render();
      await user.click(await screen.findByRole('button', { name: 'change' }));
      expect(screen.getByTestId('board')).toHaveTextContent('2 cards');

      await vi.waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Salvato'), { timeout: 2000 });
      // The answer still has card-1 (as mocked) and adds card-9: card-1 stays deleted here.
      expect(screen.getByTestId('board')).toHaveTextContent('3 cards');
      expect(notifyError).not.toHaveBeenCalled();

      // The next save is based on the answer, which (as mocked) still had card-1.
      await user.click(screen.getByRole('button', { name: 'change' }));
      await vi.waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith(
        '/rooms/room-1/maps/map-1/board',
        expect.objectContaining({ json: expect.objectContaining({ base_revision: 5, deleted_ids: ['card-1', 'card-2'] }) }),
      ), { timeout: 2000 });
    });
  });
});
