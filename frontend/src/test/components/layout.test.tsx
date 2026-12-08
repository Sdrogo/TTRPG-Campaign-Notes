// The thin layout wrappers, covered together: each is a handful of lines
// with one thing worth asserting, and a file apiece would be noise.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch } from '../../lib/apiClient';
import { rawAccount, rawDirectInvitation, rawDocument, rawFriend, rawFriends, rawMyReveal } from '../fixtures';
import { MantineProvider } from '@mantine/core';
import { MemoryRouter } from 'react-router-dom';
import { theme } from '../../theme/theme';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient, renderWithProviders } from '../utils';
import { AppHeader } from '../../components/AppHeader';
import { PageCard } from '../../components/PageCard';
import { PageLayout } from '../../components/PageLayout';
import { AccountSection } from '../../components/account/AccountSection';
import { AccountButton } from '../../components/account/AccountButton';

vi.mock('../../lib/apiClient', async () => ({
  ...(await vi.importActual<typeof import('../../lib/apiClient')>('../../lib/apiClient')),
  apiFetch: vi.fn(),
}));

const navigate = vi.fn();
vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual<typeof import('react-router-dom')>('react-router-dom')),
  useNavigate: () => navigate,
}));

const fetchMock = vi.mocked(apiFetch);

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation((path: string) =>
    path.endsWith('/tags') ? Promise.resolve([]) : Promise.resolve(rawAccount()),
  );
  navigate.mockReset();
  // jsdom's `window.history` persists across tests in this file (MemoryRouter
  // never touches it), so each test starts from a clean, "no app history" state.
  window.history.replaceState(null, '', '/');
});


describe('PageCard', () => {
  it('renders its content', () => {
    renderWithProviders(
      <PageCard>
        <p>Contenuto</p>
      </PageCard>,
    );

    expect(screen.getByText('Contenuto')).toBeInTheDocument();
  });
});

describe('PageLayout', () => {
  it('renders the back button (forwarded to the header) and the content', () => {
    renderWithProviders(
      <PageLayout backTo="/rooms/room-1/documents" backLabel="Documenti">
        <p>Contenuto</p>
      </PageLayout>,
    );

    expect(screen.getByRole('button', { name: 'Documenti' })).toBeInTheDocument();
    expect(screen.getByText('Contenuto')).toBeInTheDocument();
  });

  it('includes the app header', () => {
    renderWithProviders(
      <PageLayout backTo="/" backLabel="Indietro">
        <p>Contenuto</p>
      </PageLayout>,
    );

    expect(screen.getByRole('banner')).toBeInTheDocument();
  });

  it('wraps the page body in the main landmark', () => {
    renderWithProviders(
      <PageLayout backTo="/" backLabel="Indietro">
        <p>Contenuto</p>
      </PageLayout>,
    );

    expect(within(screen.getByRole('main')).getByText('Contenuto')).toBeInTheDocument();
  });

  it('pins the app header to the top of the page', () => {
    renderWithProviders(
      <PageLayout backTo="/" backLabel="Indietro">
        <p>Contenuto</p>
      </PageLayout>,
    );

    // `.app-header` (index.css) makes it sticky at the top.
    expect(screen.getByRole('banner')).toHaveClass('app-header');
  });

  it('hides the app header while scrolling down and brings it back on scroll up', async () => {
    const scrollTo = (y: number) =>
      act(() => {
        Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
        fireEvent.scroll(window);
      });
    renderWithProviders(
      <PageLayout backTo="/" backLabel="Indietro">
        <p>Contenuto</p>
      </PageLayout>,
    );
    const header = screen.getByRole('banner');
    expect(header).not.toHaveAttribute('data-hidden');

    scrollTo(100);
    scrollTo(400);
    await waitFor(() => expect(header).toHaveAttribute('data-hidden'));

    // The first event up only registers the turn; the next one shows it.
    scrollTo(390);
    scrollTo(380);
    await waitFor(() => expect(header).not.toHaveAttribute('data-hidden'));

    scrollTo(0);
  });

  // Spec 44: the Room's Index is a tab on the left edge of the Room's Documents page.
  it('shows the Room Index tab on the page that asks for it', () => {
    renderWithProviders(
      <PageLayout backTo="/" backLabel="Indietro" roomId="room-1" showIndex>
        <p>Contenuto</p>
      </PageLayout>,
    );

    expect(screen.getByRole('button', { name: /Apri l.indice della Stanza/ })).toBeInTheDocument();
  });

  // Spec 46c Decision 1: every other Room page goes without it.
  it('shows no Room Index tab on other Room pages', () => {
    renderWithProviders(
      <PageLayout backTo="/" backLabel="Indietro" roomId="room-1">
        <p>Contenuto</p>
      </PageLayout>,
    );

    expect(screen.queryByRole('button', { name: /indice della Stanza/ })).not.toBeInTheDocument();
  });

  it('shows no Room Index tab without a Room', () => {
    renderWithProviders(
      <PageLayout backTo="/" backLabel="Indietro">
        <p>Contenuto</p>
      </PageLayout>,
    );

    expect(screen.queryByRole('button', { name: /indice della Stanza/ })).not.toBeInTheDocument();
  });

  it('opens the Room Index from the tab and closes it when a Section is picked', async () => {
    fetchMock.mockImplementation((path: string) =>
      path.endsWith('/sections')
        ? Promise.resolve([
            { id: 's-1', kind: 'page_documents', position: 0, title: null, description: '', image_url: null, blocks: [], can_edit: false },
          ])
        : Promise.resolve(rawAccount()),
    );
    renderWithProviders(
      <PageLayout backTo="/" backLabel="Indietro" roomId="room-1" showIndex>
        <p>Contenuto</p>
      </PageLayout>,
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: /Apri l.indice della Stanza/ }));
    await user.click(await screen.findByRole('link', { name: 'Documenti' }));

    await waitFor(() => expect(screen.queryByText('Indice della Stanza')).not.toBeInTheDocument());
  });
});

describe('AppHeader', () => {
  it('links the app name back to the Rooms list', () => {
    renderWithProviders(<AppHeader />);

    expect(screen.getByRole('link', { name: 'Ex Libris' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('shows the account button', () => {
    renderWithProviders(<AppHeader />);

    expect(screen.getByRole('link', { name: 'Il tuo account' })).toBeInTheDocument();
  });

  // Given by every nested page through PageLayout; the Rooms list
  // (`MyRoomsPage`) renders AppHeader without it since it has no parent.
  it('offers no back button without a backTo', () => {
    renderWithProviders(<AppHeader />);

    expect(screen.queryByRole('button', { name: /Indietro|Documenti/ })).not.toBeInTheDocument();
  });

  describe('with a back destination', () => {
    // Back is hierarchical: it climbs to the page's parent, never through the
    // browser history, so a map or a split view in between cannot derail it.
    it('goes up to backTo, replacing the current entry', async () => {
      renderWithProviders(<AppHeader backTo="/rooms/room-1/documents" backLabel="Documenti" />);
      const user = userEvent.setup();

      await user.click(screen.getByRole('button', { name: 'Documenti' }));

      expect(navigate).toHaveBeenCalledWith('/rooms/room-1/documents', { replace: true, state: { restoreScroll: true } });
    });

    it('returns to the page it was opened from, under a generic name', async () => {
      render(
        <MantineProvider theme={theme} forceColorScheme="dark" env="test">
          <QueryClientProvider client={createTestQueryClient()}>
            <MemoryRouter initialEntries={[{ pathname: '/x', state: { from: '/rooms/r1/maps/m1' } }]}>
              <AppHeader backTo="/rooms/room-1/documents" backLabel="Documenti" />
            </MemoryRouter>
          </QueryClientProvider>
        </MantineProvider>,
      );
      const user = userEvent.setup();

      expect(screen.queryByRole('button', { name: 'Documenti' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /Back|Indietro/ }));

      await waitFor(() => expect(navigate).toHaveBeenCalledWith('/rooms/r1/maps/m1', { replace: true, state: { restoreScroll: true } }));
    });

    // Ticket 84 Decision 3: with a Document open beside the page, back closes it first.
    it('closes the split pane first, keeping the trail and the other parameters', async () => {
      const trail = { from: '/rooms/r1/sections/s1' };
      render(
        <MantineProvider theme={theme} forceColorScheme="dark" env="test">
          <QueryClientProvider client={createTestQueryClient()}>
            <MemoryRouter initialEntries={[{ pathname: '/rooms/r1/documents', search: '?tag=t1&side=d1', state: trail }]}>
              <AppHeader backTo="/rooms/r1" backLabel="Home" />
            </MemoryRouter>
          </QueryClientProvider>
        </MantineProvider>,
      );
      const user = userEvent.setup();

      await user.click(screen.getByRole('button', { name: /Back|Indietro/ }));

      expect(navigate).toHaveBeenCalledWith({ search: '?tag=t1' }, { replace: true, state: trail });
    });

    it('closes a pane that is the only parameter, leaving no search', async () => {
      render(
        <MantineProvider theme={theme} forceColorScheme="dark" env="test">
          <QueryClientProvider client={createTestQueryClient()}>
            <MemoryRouter initialEntries={[{ pathname: '/rooms/r1/maps/m1', search: '?side=' }]}>
              <AppHeader backTo="/rooms/r1/maps" backLabel="Mappe" />
            </MemoryRouter>
          </QueryClientProvider>
        </MantineProvider>,
      );
      const user = userEvent.setup();

      await user.click(screen.getByRole('button', { name: 'Mappe' }));

      expect(navigate).toHaveBeenCalledWith({ search: '' }, { replace: true, state: null });
    });

    function renderOpenedFrom(state: unknown) {
      render(
        <MantineProvider theme={theme} forceColorScheme="dark" env="test">
          <QueryClientProvider client={createTestQueryClient()}>
            <MemoryRouter initialEntries={[{ pathname: '/x', state }]}>
              <AppHeader backTo="/rooms/r1/documents" backLabel="Documenti" />
            </MemoryRouter>
          </QueryClientProvider>
        </MantineProvider>,
      );
    }

    // Andrea, 2026-10-25: a deleted Document or map on the way back is skipped.
    it('skips a deleted Document and keeps walking the trail', async () => {
      fetchMock.mockImplementation((path: string) =>
        path === '/rooms/r1/documents/gone'
          ? Promise.reject(new ApiError(404, 'Not found'))
          : Promise.resolve(rawAccount()),
      );
      renderOpenedFrom({ from: '/rooms/r1/documents/gone', backStack: ['/rooms/r1/documents', '/rooms/r1/maps/m1'] });
      const user = userEvent.setup();

      await user.click(screen.getByRole('button', { name: /Back|Indietro/ }));

      await waitFor(() =>
        expect(navigate).toHaveBeenCalledWith('/rooms/r1/maps/m1', {
          replace: true,
          state: { from: '/rooms/r1/documents', restoreScroll: true },
        }),
      );
      expect(navigate).toHaveBeenCalledTimes(1);
    });

    // Spec 66: the Sections come as one list, so a deleted one is missing from it.
    const rawSection = (id: string) => ({
      id, kind: 'custom', position: 0, title: id, description: '', image_url: null, blocks: [], can_edit: false,
    });

    it('skips a Section deleted since and goes on along the trail', async () => {
      fetchMock.mockImplementation((path: string) =>
        path === '/rooms/r1/sections' ? Promise.resolve([rawSection('s-here')]) : Promise.resolve(rawAccount()),
      );
      renderOpenedFrom({ from: '/rooms/r1/sections/s-gone', backStack: ['/rooms/r1/maps'] });
      const user = userEvent.setup();

      await user.click(screen.getByRole('button', { name: /Back|Indietro/ }));

      await waitFor(() =>
        expect(navigate).toHaveBeenCalledWith('/rooms/r1/maps', { replace: true, state: { restoreScroll: true } }),
      );
      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('goes back to a Section that is still there', async () => {
      fetchMock.mockImplementation((path: string) =>
        path === '/rooms/r1/sections' ? Promise.resolve([rawSection('s-here')]) : Promise.resolve(rawAccount()),
      );
      renderOpenedFrom({ from: '/rooms/r1/sections/s-here' });
      const user = userEvent.setup();

      await user.click(screen.getByRole('button', { name: /Back|Indietro/ }));

      await waitFor(() =>
        expect(navigate).toHaveBeenCalledWith('/rooms/r1/sections/s-here', {
          replace: true,
          state: { restoreScroll: true },
        }),
      );
    });

    it('goes to a Document still there, reading it afresh', async () => {
      fetchMock.mockImplementation(() => Promise.resolve(rawDocument({ id: 'd1' })));
      renderOpenedFrom({ from: '/rooms/r1/documents/d1', backStack: ['/rooms/r1/maps'] });
      const user = userEvent.setup();

      await user.click(screen.getByRole('button', { name: /Back|Indietro/ }));

      await waitFor(() =>
        expect(navigate).toHaveBeenCalledWith('/rooms/r1/documents/d1', {
          replace: true,
          state: { from: '/rooms/r1/maps', restoreScroll: true },
        }),
      );
      expect(fetchMock).toHaveBeenCalledWith('/rooms/r1/documents/d1');
    });

    it('navigates once on a double click while the check runs', async () => {
      let answer: (value: unknown) => void = () => {};
      fetchMock.mockImplementation((path: string) =>
        path === '/rooms/r1/documents/d1'
          ? new Promise((resolve) => (answer = resolve))
          : Promise.resolve(rawAccount()),
      );
      const checks = () => fetchMock.mock.calls.filter(([path]) => path === '/rooms/r1/documents/d1').length;
      renderOpenedFrom({ from: '/rooms/r1/documents/d1' });
      const user = userEvent.setup();

      await user.dblClick(screen.getByRole('button', { name: /Back|Indietro/ }));
      answer(rawDocument({ id: 'd1' }));

      await waitFor(() => expect(navigate).toHaveBeenCalledWith('/rooms/r1/documents/d1', { replace: true, state: { restoreScroll: true } }));
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(checks()).toBe(1);

      // Once it has gone, the arrow works again.
      await user.click(screen.getByRole('button', { name: /Back|Indietro/ }));
      await waitFor(() => expect(checks()).toBe(2));
    });

    it('goes to a list page on the trail without checking it', async () => {
      renderOpenedFrom({ from: '/rooms/r1/maps' });
      const user = userEvent.setup();

      await user.click(screen.getByRole('button', { name: /Back|Indietro/ }));

      await waitFor(() => expect(navigate).toHaveBeenCalledWith('/rooms/r1/maps', { replace: true, state: { restoreScroll: true } }));
      expect(fetchMock).not.toHaveBeenCalledWith('/rooms/r1/maps');
    });

    it('falls back to the parent when everything on the trail is gone', async () => {
      fetchMock.mockImplementation(() => Promise.reject(new ApiError(404, 'Not found')));
      renderOpenedFrom({ from: '/rooms/r1/maps/m1', backStack: ['/rooms/r1/documents/d1/mention-map'] });
      const user = userEvent.setup();

      await user.click(screen.getByRole('button', { name: /Back|Indietro/ }));

      await waitFor(() => expect(navigate).toHaveBeenCalledWith('/rooms/r1/documents', { replace: true, state: { restoreScroll: true } }));
      expect(fetchMock).toHaveBeenCalledWith('/rooms/r1/maps/m1');
      expect(fetchMock).toHaveBeenCalledWith('/rooms/r1/documents/d1');
    });

    it('ignores browser history even when there is some', async () => {
      window.history.pushState({ idx: 1 }, '', '/somewhere-else');
      renderWithProviders(<AppHeader backTo="/rooms/room-1/documents" backLabel="Documenti" />);
      const user = userEvent.setup();

      await user.click(screen.getByRole('button', { name: 'Documenti' }));

      expect(navigate).not.toHaveBeenCalledWith(-1);
      expect(navigate).toHaveBeenCalledWith('/rooms/room-1/documents', { replace: true, state: { restoreScroll: true } });
    });

  });

  // Spec 44: the Room's Index left the header for a tab on the page's edge.
  it('has no burger on a Room page', () => {
    renderWithProviders(<AppHeader roomId="room-1" />);

    expect(screen.queryByRole('button', { name: /indice/i })).not.toBeInTheDocument();
  });
});

describe('AccountButton', () => {
  it('links to the Account page', () => {
    renderWithProviders(<AccountButton />);

    expect(screen.getByRole('link', { name: 'Il tuo account' })).toHaveAttribute(
      'href',
      '/account',
    );
  });

  it('is not marked current on another page', () => {
    renderWithProviders(<AccountButton />, { route: '/rooms' });

    expect(screen.getByRole('link', { name: 'Il tuo account' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  // Friend requests received, Room invitations from Friends, and content
  // revealed to the user they haven't opened (spec 22).
  it('counts what waits on the Account page', async () => {
    fetchMock.mockImplementation((path: string) => {
      if (path === '/friends') {
        return Promise.resolve(
          rawFriends({ incoming: [rawFriend(), rawFriend({ friendship_id: 'friendship-2' })] }),
        );
      }
      if (path === '/invitations/mine') return Promise.resolve([rawDirectInvitation()]);
      if (path === '/reveals/mine') return Promise.resolve([rawMyReveal()]);
      return Promise.resolve(rawAccount());
    });

    renderWithProviders(<AccountButton />);

    const link = await screen.findByRole('link', { name: 'Il tuo account: 4 da vedere' });
    expect(within(link).getByText('4')).toBeInTheDocument();
  });

  it('shows no count when nothing waits', async () => {
    fetchMock.mockImplementation((path: string) => {
      if (path === '/friends') return Promise.resolve(rawFriends({ friends: [rawFriend()] }));
      if (path === '/invitations/mine') return Promise.resolve([]);
      return Promise.resolve(rawAccount());
    });

    renderWithProviders(<AccountButton />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/invitations/mine'));
    expect(screen.getByRole('link', { name: 'Il tuo account' })).toBeInTheDocument();
  });

  it('marks itself as the current page on /account', () => {
    renderWithProviders(<AccountButton />, { route: '/account' });

    expect(screen.getByRole('link', { name: 'Il tuo account' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

describe('AccountSection', () => {
  it('titles the section and renders its content', () => {
    renderWithProviders(
      <AccountSection title="Profilo">
        <p>Contenuto</p>
      </AccountSection>,
    );

    expect(screen.getByRole('heading', { name: 'Profilo' })).toBeInTheDocument();
    expect(screen.getByText('Contenuto')).toBeInTheDocument();
  });

  it('adds a description when given one', () => {
    renderWithProviders(
      <AccountSection title="Profilo" description="Come ti vedono gli altri">
        <p>Contenuto</p>
      </AccountSection>,
    );

    expect(screen.getByText('Come ti vedono gli altri')).toBeInTheDocument();
  });
});
