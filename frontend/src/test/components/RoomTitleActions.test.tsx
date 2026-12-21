import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../lib/apiClient';
import { notifySuccess } from '../../lib/notify';
import { renderWithProviders } from '../utils';
import { RoomTitleActions } from '../../components/RoomTitleActions';
import type { Member } from '../../types/member';

const navigate = vi.fn();
vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual<typeof import('react-router-dom')>('react-router-dom')),
  useNavigate: () => navigate,
}));

vi.mock('../../lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));
vi.mock('../../lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));

const onLeft = vi.fn();

function render(
  isAdmin = false,
  canImport = false,
  extra: { isMaster?: boolean; viewAsMembers?: Member[]; createActions?: { key: string; label: string; onClick: () => void }[] } = {},
) {
  renderWithProviders(
    <RoomTitleActions
      roomId="room-1"
      roomName="La Cripta"
      isAdmin={isAdmin}
      canImport={canImport}
      currentUserId="me"
      onLeft={onLeft}
      {...extra}
    />,
  );
  return { user: userEvent.setup() };
}

const toggle = () => screen.getByRole('button', { name: 'Azioni per la Stanza La Cripta' });

/** The screen counts as wide (`sm` and up) for the next render. */
function wideScreen() {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({ matches: true, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList,
  );
}

const marco = { userId: 'u-marco', role: 'player', displayName: 'Marco' } as Member;

beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
  vi.mocked(notifySuccess).mockClear();
  onLeft.mockReset();
  navigate.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

// Ticket 84 Decision 8: one labelled, grouped Actions menu instead of a row of icons.
describe('RoomTitleActions', () => {
  it('shows one labelled Actions button, its menu closed', () => {
    render(true);

    expect(toggle()).toHaveTextContent('Azioni');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('groups setup and leave for an Administrator, invite on top on a phone, and links all the tools', async () => {
    const { user } = render(true);

    await user.click(toggle());

    const menu = screen.getByRole('menu');
    expect(within(menu).getByText('Condividi')).toBeInTheDocument();
    expect(within(menu).getByText('Importa ed esporta')).toBeInTheDocument();
    expect(within(menu).getByText('Contenuti')).toBeInTheDocument();
    expect(within(menu).getByText('Stanza')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Impostazioni' })).toHaveAttribute('href', '/rooms/room-1/setup');
    expect(screen.getByRole('menuitem', { name: 'Invita' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Esci' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tutti gli strumenti' })).toHaveAttribute('href', '/rooms/room-1/tools');
    // Only the Master duplicates a Room (spec 33).
    expect(screen.queryByRole('menuitem', { name: 'Duplica' })).not.toBeInTheDocument();
  });

  it('offers a member who is neither Administrator nor Master no setup and no invite', async () => {
    const { user } = render(false);

    await user.click(toggle());

    expect(screen.getByRole('menuitem', { name: 'Esci' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Impostazioni' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Invita' })).not.toBeInTheDocument();
    expect(screen.queryByText('Condividi')).not.toBeInTheDocument();
  });

  it('shows invite and view as as labelled buttons on a wide screen, not in the menu', async () => {
    wideScreen();
    const { user } = render(true, false, { isMaster: true, viewAsMembers: [marco] });

    await user.click(screen.getByRole('button', { name: 'Invita' }));
    expect(await screen.findByRole('dialog', { name: 'Invita nella Stanza' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Vedi come un membro' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Marco' }));
    expect(navigate).toHaveBeenCalledWith({ search: '?as=u-marco' });

    await user.click(toggle());
    expect(screen.queryByRole('menuitem', { name: 'Invita' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Marco' })).not.toBeInTheDocument();
  });

  it('lists the members to view as inside the menu on a phone', async () => {
    const { user } = render(false, false, { isMaster: true, viewAsMembers: [marco] });

    await user.click(toggle());
    await user.click(screen.getByRole('menuitem', { name: 'Marco' }));

    expect(navigate).toHaveBeenCalledWith({ search: '?as=u-marco' });
  });

  // Ticket #488: a custom Section's create actions.
  it('shows the create actions as filled buttons first on a wide screen, not in the menu', async () => {
    wideScreen();
    const onCreate = vi.fn();
    const { user } = render(true, false, {
      isMaster: true,
      viewAsMembers: [marco],
      createActions: [{ key: 'document', label: 'Crea Documento', onClick: onCreate }],
    });

    const buttons = screen.getAllByRole('button').map((button) => button.textContent);
    expect(buttons.slice(0, 3)).toEqual(['Crea Documento', 'Vedi come un membro', 'Invita']);
    await user.click(screen.getByRole('button', { name: 'Crea Documento' }));
    expect(onCreate).toHaveBeenCalledOnce();

    await user.click(toggle());
    expect(screen.queryByRole('menuitem', { name: 'Crea Documento' })).not.toBeInTheDocument();
  });

  it('puts the create actions at the top of the menu on a phone', async () => {
    const onCreate = vi.fn();
    const { user } = render(true, false, {
      createActions: [
        { key: 'document', label: 'Crea Documento', onClick: vi.fn() },
        { key: 'map', label: 'Nuova mappa', onClick: onCreate },
      ],
    });

    expect(screen.queryByRole('button', { name: 'Nuova mappa' })).not.toBeInTheDocument();
    await user.click(toggle());
    const items = screen.getAllByRole('menuitem').map((item) => item.textContent);
    expect(items.slice(0, 3)).toEqual(['Crea Documento', 'Nuova mappa', 'Invita']);
    await user.click(screen.getByRole('menuitem', { name: 'Nuova mappa' }));
    expect(onCreate).toHaveBeenCalledOnce();
  });

  it('lets the Master duplicate the Room', async () => {
    vi.mocked(apiFetch).mockResolvedValue([]);
    const { user } = render(false, false, { isMaster: true });

    await user.click(toggle());
    await user.click(screen.getByRole('menuitem', { name: 'Duplica' }));

    expect(await screen.findByRole('dialog', { name: /Duplica/ })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens the generated mentions dialog for the whole Room, and closes it', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ sources: [] });
    const { user } = render(false);

    await user.click(toggle());
    await user.click(screen.getByRole('menuitem', { name: /Genera menzioni/ }));

    expect(await screen.findByRole('dialog', { name: 'Genera menzioni' })).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith('/rooms/room-1/mention-suggestions');
    await user.click(screen.getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens the invite dialog, and closes it', async () => {
    vi.mocked(apiFetch).mockResolvedValue([]);
    const { user } = render(true);

    await user.click(toggle());
    await user.click(screen.getByRole('menuitem', { name: 'Invita' }));

    expect(await screen.findByRole('dialog', { name: 'Invita nella Stanza' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('offers everyone the export of the Room, and closes the dialog again (spec 23)', async () => {
    vi.mocked(apiFetch).mockResolvedValue([]);
    const { user } = render(false);

    await user.click(toggle());
    await user.click(screen.getByRole('menuitem', { name: /Esporta la Stanza/ }));

    expect(await screen.findByRole('dialog', { name: 'Esporta la Stanza' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('withholds the import of Documents from whoever may not create them (spec 27)', async () => {
    const { user } = render(false, false);

    await user.click(toggle());

    expect(screen.queryByRole('menuitem', { name: /Importa Documenti/ })).not.toBeInTheDocument();
  });

  it('opens the import dialog from its entry', async () => {
    vi.mocked(apiFetch).mockResolvedValue([]);
    const { user } = render(false, true);

    await user.click(toggle());
    await user.click(screen.getByRole('menuitem', { name: /Importa Documenti/ }));

    expect(await screen.findByRole('dialog', { name: 'Importa Documenti' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('leaves the Room after confirming, then calls onLeft', async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);
    const { user } = render(false);

    await user.click(toggle());
    await user.click(screen.getByRole('menuitem', { name: 'Esci' }));
    const dialog = await screen.findByRole('dialog', { name: 'Uscire da "La Cripta"?' });
    await user.click(within(dialog).getByRole('button', { name: 'Esci' }));

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/rooms/room-1/members/me', { method: 'DELETE' }),
    );
    await waitFor(() => expect(onLeft).toHaveBeenCalledOnce());
    expect(notifySuccess).toHaveBeenCalledWith('Hai lasciato "La Cripta"');
  });
});
