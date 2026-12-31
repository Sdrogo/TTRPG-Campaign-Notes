import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSession } from '../../hooks/useSession';
import { setLanguage } from '../../i18n';
import { renderWithProviders } from '../utils';
import { NotFoundPage } from '../../pages/NotFoundPage';

vi.mock('../../hooks/useSession', () => ({ useSession: vi.fn() }));

function mockSession(value: { session: unknown; loading: boolean }) {
  vi.mocked(useSession).mockReturnValue(value as ReturnType<typeof useSession>);
}

beforeEach(() => {
  mockSession({ session: null, loading: false });
});

describe('NotFoundPage', () => {
  // Ticket #551 AC1 and AC2: a message, in one `main` under one `h1`.
  it('says the page was not found, in one main with one heading', () => {
    renderWithProviders(<NotFoundPage />, { route: '/nope' });

    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Pagina non trovata' })).toBeInTheDocument();
    expect(screen.getByText('Questo indirizzo non porta a nessuna pagina.')).toBeInTheDocument();
  });

  // AC3: a signed-out visitor goes back to the home page.
  it('sends a signed-out visitor to the home page', () => {
    renderWithProviders(<NotFoundPage />, { route: '/nope' });

    expect(screen.getByRole('link', { name: 'Torna alla home' })).toHaveAttribute('href', '/');
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  // AC3: a signed-in user goes back to My Rooms.
  it('sends a signed-in user to My Rooms', () => {
    mockSession({ session: { user: { id: 'u1' } }, loading: false });
    renderWithProviders(<NotFoundPage />, { route: '/rooms/room-1/nope' });

    expect(screen.getByRole('link', { name: 'Torna alle mie Stanze' })).toHaveAttribute(
      'href',
      '/rooms',
    );
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  // The button depends on the session, so nothing is offered before it is known.
  it('waits for the session before offering a way back', () => {
    mockSession({ session: null, loading: true });
    const { container } = renderWithProviders(<NotFoundPage />, { route: '/nope' });

    expect(container.querySelector('.mantine-Loader-root')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  it('is translated', async () => {
    await setLanguage('en');
    renderWithProviders(<NotFoundPage />, { route: '/nope' });

    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/');
  });
});
