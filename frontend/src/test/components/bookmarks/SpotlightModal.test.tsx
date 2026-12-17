import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../../lib/apiClient';
import { notifyError, notifySuccess } from '../../../lib/notify';
import { SpotlightButton } from '../../../components/bookmarks/SpotlightButton';
import type { Member } from '../../../types/member';
import { rawDocument } from '../../fixtures';
import { renderWithProviders } from '../../utils';

// Partial: the Room stream (useRoomEvents) checks `instanceof ApiError`.
vi.mock('../../../lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));
vi.mock('../../../lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));

const fetchMock = vi.mocked(apiFetch);

const member = (userId: string, displayName: string, role: 'master' | 'player' = 'player'): Member => ({
  userId,
  displayName,
  email: null,
  pronouns: null,
  bio: null,
  avatarUrl: null,
  role,
  isAdmin: false,
});

const MEMBERS = [member('m1', 'Morgan', 'master'), member('p1', 'Lucia V.'), member('p2', 'Marco R.'), member('p3', 'Giulia T.')];

let players: { user_id: string; sees_document: boolean }[];

beforeEach(() => {
  players = [
    { user_id: 'p1', sees_document: true },
    { user_id: 'p2', sees_document: true },
    { user_id: 'p3', sees_document: false },
  ];
  fetchMock.mockReset();
  fetchMock.mockImplementation((path: string, init?: { method?: string; json?: unknown }) => {
    if (path === '/rooms/room-1/documents') {
      return Promise.resolve([rawDocument({ id: 'c1', name: 'Rudolph', played_by: 'p1' })]);
    }
    if (init?.method === 'POST') return Promise.resolve({ user_ids: (init.json as { user_ids: string[] | null }).user_ids ?? ['p1', 'p2', 'p3'] });
    return Promise.resolve({ players });
  });
  vi.mocked(notifySuccess).mockClear();
  vi.mocked(notifyError).mockClear();
});

async function open() {
  const user = userEvent.setup();
  renderWithProviders(<SpotlightButton roomId="room-1" documentId="doc-1" name="Ireena Kolyana" members={MEMBERS} />);
  await user.click(screen.getByRole('button', { name: 'Metti in evidenza' }));
  const dialog = screen.getByRole('dialog', { name: 'Metti in evidenza' });
  return { user, dialog };
}

// UC-38, AC6: the Master spotlights a Document for every Player or the chosen ones.
describe('the spotlight dialog', () => {
  // Ticket #467, AC4: a map, on its own route, with its own waiting note.
  it('spotlights a map on the map route', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SpotlightButton roomId="room-1" mapId="map-1" name="Barovia" members={MEMBERS} />);
    await user.click(screen.getByRole('button', { name: 'Metti in evidenza' }));
    const dialog = screen.getByRole('dialog', { name: 'Metti in evidenza' });
    expect(dialog).toHaveTextContent('«Barovia» comparirà tra i segnalibri dei Player scelti');
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/maps/map-1/spotlight');
    await within(dialog).findByRole('checkbox', { name: 'Lucia V.' });
    expect(dialog).toHaveTextContent('Giulia T. non può ancora vedere questa mappa');

    await user.click(within(dialog).getByRole('button', { name: 'Metti in evidenza' }));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/maps/map-1/spotlight', { method: 'POST', json: { user_ids: null } });
    await waitFor(() => expect(notifySuccess).toHaveBeenCalledWith('In evidenza per 3 Player'));
  });

  it('lists each Player with their Character, and marks who cannot see it yet (AC15)', async () => {
    const { dialog } = await open();
    expect(dialog).toHaveTextContent(
      '«Ireena Kolyana» comparirà tra i segnalibri dei Player scelti, nel gruppo «In evidenza dal Master».',
    );
    // QA of #450: the group's name in the spotlight gold, as in the design.
    expect(dialog.querySelector('.spotlight-group-name')).toHaveTextContent(/^In evidenza dal Master$/);
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/documents/doc-1/spotlight');

    const lucia = (await within(dialog).findByRole('checkbox', { name: 'Lucia V.' })).closest('.spotlight-player')!;
    expect(lucia).toHaveTextContent('Rudolph');
    const giulia = within(dialog).getByRole('checkbox', { name: 'Giulia T.' }).closest('.spotlight-player')!;
    expect(giulia).toHaveTextContent('non lo vede ancora');
    expect(within(dialog).getByRole('checkbox', { name: 'Marco R.' })).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Marco R.' })).toBeDisabled();
    expect(dialog).toHaveTextContent('Giulia T. non può ancora vedere questo Documento');
  });

  it('spotlights for every Player and says for how many', async () => {
    const { user, dialog } = await open();
    await within(dialog).findByRole('checkbox', { name: 'Lucia V.' });
    await user.click(within(dialog).getByRole('button', { name: 'Metti in evidenza' }));

    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/documents/doc-1/spotlight', { method: 'POST', json: { user_ids: null } });
    await waitFor(() => expect(notifySuccess).toHaveBeenCalledWith('In evidenza per 3 Player'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('spotlights for the chosen Players only, and needs at least one', async () => {
    const { user, dialog } = await open();
    await within(dialog).findByRole('checkbox', { name: 'Lucia V.' });
    await user.click(within(dialog).getByText('Scegli i Player'));
    const confirm = within(dialog).getByRole('button', { name: 'Metti in evidenza' });
    expect(confirm).toBeDisabled();
    expect(dialog).not.toHaveTextContent('non può ancora vedere');

    await user.click(within(dialog).getByRole('checkbox', { name: 'Giulia T.' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Marco R.' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Marco R.' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Lucia V.' }));
    expect(dialog).toHaveTextContent('Giulia T. non può ancora vedere');
    await user.click(confirm);

    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/documents/doc-1/spotlight', { method: 'POST', json: { user_ids: ['p1', 'p3'] } });
    await waitFor(() => expect(notifySuccess).toHaveBeenCalledWith('In evidenza per 2 Player'));
  });

  it('says when the Room has no Player, or the list fails, and gives up with Annulla', async () => {
    players = [];
    const { user, dialog } = await open();
    expect(await within(dialog).findByText('Nella Stanza non ci sono Player.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Metti in evidenza' })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Annulla' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says when the Players cannot be read', async () => {
    fetchMock.mockImplementation((path: string) =>
      path.endsWith('/spotlight') ? Promise.reject(new Error('403')) : Promise.resolve([]),
    );
    const first = await open();
    expect(await within(first.dialog).findByText('Non è stato possibile caricare i Player.')).toBeInTheDocument();
  });

  it('shows a write error and stays open', async () => {
    const { user, dialog } = await open();
    await within(dialog).findByRole('checkbox', { name: 'Lucia V.' });
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    await user.click(within(dialog).getByRole('button', { name: 'Metti in evidenza' }));
    await waitFor(() => expect(notifyError).toHaveBeenCalled());
    expect(screen.getByRole('dialog', { name: 'Metti in evidenza' })).toBeInTheDocument();
  });
});
