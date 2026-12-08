import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../lib/apiClient';
import { useSession } from '../../hooks/useSession';
import { ViewAsContext } from '../../hooks/useViewAs';
import { fakeSession, rawAccount, rawMember, rawRoom } from '../fixtures';
import { renderWithProviders } from '../utils';
import { RoomToolsPage } from '../../pages/RoomToolsPage';

vi.mock('../../lib/apiClient', async (original) => ({
  ...(await original<typeof import('../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));
vi.mock('../../hooks/useSession', () => ({ useSession: vi.fn() }));

const navigate = vi.fn();
vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}));

/** A dialog stand-in: its name, and buttons for the callbacks the page passes. */
function stub(name: string) {
  return (props: { opened?: boolean; onClose: () => void; onLeft?: () => void; onImported?: (map: { id: string }) => void }) =>
    props.opened === false ? null : (
      <div role="dialog" aria-label={name}>
        <button type="button" onClick={props.onClose}>
          chiudi
        </button>
        {props.onLeft && (
          <button type="button" onClick={props.onLeft}>
            uscito
          </button>
        )}
        {props.onImported && (
          <button type="button" onClick={() => props.onImported?.({ id: 'map-9' })}>
            importata
          </button>
        )}
      </div>
    );
}
vi.mock('../../components/importing/ImportDocumentsModal', () => ({ ImportDocumentsModal: stub('import-documents') }));
vi.mock('../../components/maps/MapImportModal', () => ({ MapImportModal: stub('import-map') }));
vi.mock('../../components/ExportRoomModal', () => ({ ExportRoomModal: stub('export') }));
vi.mock('../../components/mentions/GenerateMentionsModal', () => ({ GenerateMentionsModal: stub('mentions') }));
vi.mock('../../components/InviteModal', () => ({ InviteModal: stub('invite') }));
vi.mock('../../components/DuplicateRoomModal', () => ({ DuplicateRoomModal: stub('duplicate') }));
vi.mock('../../components/LeaveRoomModal', () => ({ LeaveRoomModal: stub('leave') }));

const fetchMock = vi.mocked(apiFetch);
const sessionMock = vi.mocked(useSession);
type SessionState = ReturnType<typeof useSession>;

const state = { role: 'master' as 'master' | 'player', isAdmin: true, playersCreate: true };

function render(viewAs?: string) {
  const page = (
    <Routes>
      <Route path="/rooms/:roomId/tools" element={<RoomToolsPage />} />
    </Routes>
  );
  renderWithProviders(
    viewAs ? (
      <ViewAsContext.Provider value={{ roomId: 'room-1', userId: viewAs }}>{page}</ViewAsContext.Provider>
    ) : (
      page
    ),
    { route: '/rooms/room-1/tools' },
  );
  return { user: userEvent.setup() };
}

beforeEach(() => {
  fetchMock.mockReset();
  navigate.mockReset();
  state.role = 'master';
  state.isAdmin = true;
  state.playersCreate = true;
  sessionMock.mockReturnValue({ session: fakeSession('user-1'), loading: false } as SessionState);
  fetchMock.mockImplementation((path: string) => {
    if (path === '/rooms/room-1/members')
      return Promise.resolve([rawMember({ user_id: 'user-1', role: state.role, is_admin: state.isAdmin })]);
    if (path === '/rooms/room-1') return Promise.resolve(rawRoom({ players_can_create_documents: state.playersCreate }));
    if (path === '/account') return Promise.resolve(rawAccount());
    return Promise.resolve([]);
  });
});

const row = (name: string) => screen.queryByRole('button', { name });

describe('RoomToolsPage', () => {
  it('asks to sign in without a session, and waits for it', () => {
    sessionMock.mockReturnValue({ session: null, loading: false } as SessionState);
    render();
    expect(screen.getByText(/Accedi/)).toBeInTheDocument();
  });

  it('renders nothing without a Room in the URL', () => {
    renderWithProviders(<RoomToolsPage />);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the loader while the session loads', () => {
    sessionMock.mockReturnValue({ session: null, loading: true } as SessionState);
    render();
    expect(screen.queryByRole('heading', { name: 'Strumenti' })).not.toBeInTheDocument();
  });

  it('gives the Master every tool in four cards, under the Room in the breadcrumb', async () => {
    render();
    expect(await screen.findByRole('heading', { level: 1, name: 'Strumenti' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'La Cripta' })).toHaveAttribute('href', '/rooms/room-1');
    for (const card of ['Importa', 'Esporta', 'Contenuti', 'Stanza']) {
      expect(await screen.findByRole('region', { name: card })).toBeInTheDocument();
    }
    for (const name of ['Importa Documenti', 'Importa mappa', 'Esporta la Stanza', 'Genera menzioni', 'Invita', 'Duplica', 'Esci']) {
      expect(row(name)).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'Tag e raggruppamenti' })).toHaveAttribute('href', '/rooms/room-1/setup');
  });

  it('opens each dialog from its row and closes it', async () => {
    const { user } = render();
    const pairs: [string, string][] = [
      ['Importa Documenti', 'import-documents'],
      ['Importa mappa', 'import-map'],
      ['Esporta la Stanza', 'export'],
      ['Genera menzioni', 'mentions'],
      ['Invita', 'invite'],
      ['Duplica', 'duplicate'],
      ['Esci', 'leave'],
    ];
    await screen.findByRole('region', { name: 'Stanza' });
    for (const [button, dialog] of pairs) {
      await user.click(row(button)!);
      await user.click(await screen.findByRole('button', { name: 'chiudi' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: dialog })).not.toBeInTheDocument());
    }
  });

  it('opens an imported map, and leaves for My Rooms once out of the Room', async () => {
    const { user } = render();
    await user.click((await screen.findByRole('button', { name: 'Importa mappa' })));
    await user.click(await screen.findByRole('button', { name: 'importata' }));
    expect(navigate).toHaveBeenCalledWith('/rooms/room-1/maps/map-9');

    await user.click(row('Esci')!);
    await user.click(await screen.findByRole('button', { name: 'uscito' }));
    expect(navigate).toHaveBeenCalledWith('/rooms');
  });

  it('keeps the Master-only and Administrator-only rows from a Player', async () => {
    state.role = 'player';
    state.isAdmin = false;
    state.playersCreate = false;
    render();
    expect(await screen.findByRole('region', { name: 'Esporta' })).toBeInTheDocument();
    expect(row('Genera menzioni')).toBeInTheDocument();
    expect(row('Esci')).toBeInTheDocument();
    for (const name of ['Importa Documenti', 'Importa mappa', 'Invita', 'Duplica']) {
      expect(row(name)).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('link', { name: 'Tag e raggruppamenti' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Importa' })).not.toBeInTheDocument();
  });

  it('offers only the export while the Master previews the Room as a member', async () => {
    render('user-2');
    expect(await screen.findByRole('region', { name: 'Esporta' })).toBeInTheDocument();
    expect(screen.getAllByRole('region')).toHaveLength(1);
  });
});
