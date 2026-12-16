import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../../lib/apiClient';
import { notifySuccess } from '../../../lib/notify';
import { SpotlightButton } from '../../../components/bookmarks/SpotlightButton';
import type { Member } from '../../../types/member';
import { renderWithProviders } from '../../utils';

// Partial: the Room stream (useRoomEvents) checks `instanceof ApiError`.
vi.mock('../../../lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));
vi.mock('../../../lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));

const fetchMock = vi.mocked(apiFetch);

const MEMBERS: Member[] = [
  { userId: 'p1', displayName: 'Lucia V.', email: null, pronouns: null, bio: null, avatarUrl: null, role: 'player', isAdmin: false },
];

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation((path: string, init?: { method?: string }) => {
    if (path === '/rooms/room-1/documents') return Promise.resolve([]);
    if (init?.method === 'POST') return Promise.resolve({ user_ids: ['p1'] });
    return Promise.resolve({ players: [{ user_id: 'p1', sees_document: true }] });
  });
  vi.mocked(notifySuccess).mockClear();
});

// Two stars, as on the Documents page with two cards (AC4).
function renderStars() {
  renderWithProviders(
    <>
      <SpotlightButton roomId="room-1" documentId="doc-1" documentName="Ireena Kolyana" members={MEMBERS} size="xs" />
      <SpotlightButton roomId="room-1" documentId="doc-2" documentName="Strahd" members={MEMBERS} size="xs" />
    </>,
  );
  return screen.getAllByRole('button', { name: 'Metti in evidenza' });
}

// Opens the dialog from the star with the keyboard (AC1), as a keyboard user would.
async function openFrom(star: HTMLElement) {
  const user = userEvent.setup();
  star.focus();
  await user.keyboard('{Enter}');
  const dialog = screen.getByRole('dialog', { name: 'Metti in evidenza' });
  await within(dialog).findByRole('checkbox', { name: 'Lucia V.' });
  return { user, dialog };
}

// Ticket #464 (WCAG 2.2 2.4.3): whichever way the dialog closes, focus goes
// back to the star it was opened from, never to the page.
describe('the spotlight star', () => {
  it('gets focus back when the dialog is closed with Esc (AC1)', async () => {
    const [, second] = renderStars();
    const { user } = await openFrom(second);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(second);
  });

  it('gets focus back after the close button (AC2)', async () => {
    const [first] = renderStars();
    const { user, dialog } = await openFrom(first);
    await user.click(dialog.closest('.mantine-Modal-root')!.querySelector('.mantine-Modal-close')!);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(first);
  });

  it('gets focus back after Annulla (AC2)', async () => {
    const [, second] = renderStars();
    const { user, dialog } = await openFrom(second);
    await user.click(within(dialog).getByRole('button', { name: 'Annulla' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(second);
  });

  it('gets focus back after confirming a spotlight (AC2)', async () => {
    const [first] = renderStars();
    const { user, dialog } = await openFrom(first);
    await user.click(within(dialog).getByRole('button', { name: 'Metti in evidenza' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(notifySuccess).toHaveBeenCalledWith('In evidenza per 1 Player');
    expect(document.activeElement).toBe(first);
  });

  it('gets focus back, without scrolling the page, after a click outside (AC5)', async () => {
    const [, second] = renderStars();
    const { user, dialog } = await openFrom(second);
    const focus = vi.spyOn(second, 'focus');
    await user.click(dialog.closest('.mantine-Modal-root')!.querySelector('.mantine-Modal-overlay')!);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(second);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});
