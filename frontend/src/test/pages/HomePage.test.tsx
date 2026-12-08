import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../lib/apiClient';
import {
  markSigningIn,
  savePendingFriendCode,
  savePendingInvite,
  savePendingNext,
} from '../../lib/pendingInvite';
import { recordRoomVisit } from '../../lib/recentRooms';
import { useSession } from '../../hooks/useSession';
import { fakeSession, rawAccount, rawMyRoom, rawRoom } from '../fixtures';
import { renderWithProviders } from '../utils';
import { HomePage } from '../../pages/HomePage';

vi.mock('../../lib/apiClient', () => ({ apiFetch: vi.fn() }));
vi.mock('../../hooks/useSession', () => ({ useSession: vi.fn() }));
vi.mock('../../lib/auth', () => ({ signIn: vi.fn() }));

const fetchMock = vi.mocked(apiFetch);
const sessionMock = vi.mocked(useSession);

type SessionState = ReturnType<typeof useSession>;

function signedIn() {
  sessionMock.mockReturnValue({ session: fakeSession(), loading: false } as SessionState);
}

function myRoom(id: string, name: string, overrides: Record<string, unknown> = {}) {
  const { room, ...rest } = overrides;
  return rawMyRoom({ room: rawRoom({ id, name, ...(room as object) }), ...rest });
}

/** `GET /rooms` answers `rooms`, `GET /account` the profile, anything else an empty list. */
function serve(rooms: unknown[]) {
  fetchMock.mockImplementation(async (path: string) => {
    if (path === '/rooms') return rooms;
    if (path === '/account') return rawAccount({ display_name: 'Andrea' });
    return [];
  });
}

function LoginSearch() {
  return <p>{useLocation().search}</p>;
}

function renderHome(route = '/') {
  return renderWithProviders(
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={<p>login page</p>} />
      <Route path="/rooms/r1/documents" element={<p>documents page</p>} />
      <Route path="/invite/:code" element={<p>invite page</p>} />
      <Route path="/friends/add/:code" element={<p>friend link page</p>} />
    </Routes>,
    { route },
  );
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  fetchMock.mockReset();
  serve([]);
  sessionMock.mockReturnValue({ session: null, loading: false } as SessionState);
});

describe('HomePage for a visitor (ticket 85_2)', () => {
  it('waits on a loader while the session is resolving', () => {
    sessionMock.mockReturnValue({ session: null, loading: true } as SessionState);

    const { container } = renderWithProviders(<HomePage />);

    expect(container.querySelector('.mantine-Loader-root')).toBeInTheDocument();
  });

  it('shows a short landing with no provider buttons, every Accedi going to the sign-in page', () => {
    renderWithProviders(<HomePage />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Il taccuino condiviso della tua campagna' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Accedi con / })).not.toBeInTheDocument();
    const signIns = screen.getAllByRole('link', { name: 'Accedi' });
    expect(signIns).toHaveLength(3);
    signIns.forEach((link) => expect(link).toHaveAttribute('href', '/login'));
    // Spec 45_2: the Demo starts with a full page load, so a plain link.
    expect(screen.getByRole('link', { name: 'Prova la demo' })).toHaveAttribute('href', '/demo');
    // Spec 31_3: the privacy notice can be read before signing in.
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
  });

  it('lists the features as a compact grid, each opening its Demo tour step', () => {
    renderWithProviders(<HomePage />);

    const links = screen.getAllByRole('link', { name: /: Guardalo nella demo$/ });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/demo?step=roomLanding',
      '/demo?step=document',
      '/demo?step=visibility',
      '/demo?step=comments',
      '/demo?step=freeMap',
      '/demo?step=sessionZero',
      '/demo?step=sections',
      '/demo?step=clocks',
      '/demo?step=alsoThere',
    ]);
    expect(screen.getByText('Ognuno vede solo ciò che deve sapere.')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  // The backend sends a failed or cancelled sign-in back with this flag.
  it('sends a failed sign-in on to the sign-in page', () => {
    renderHome('/?signInError=1');

    expect(screen.getByText('login page')).toBeInTheDocument();
  });

  it('keeps the page that asked for the sign-in when sending a failure to the sign-in page', () => {
    savePendingNext('/rooms/r1/documents');
    renderWithProviders(
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginSearch />} />
      </Routes>,
      { route: '/?signInError=1' },
    );

    expect(screen.getByText('?next=%2Frooms%2Fr1%2Fdocuments&signInError=1')).toBeInTheDocument();
  });

  // Links and bookmarks from before ticket 85.
  it('sends the old sign-in anchor to the sign-in page', () => {
    renderHome('/#sign-in');

    expect(screen.getByText('login page')).toBeInTheDocument();
  });

  // A sign-in cancelled at the provider comes back with no session: the
  // marker goes, so a later signed-in visit stays on the home.
  it('forgets a sign-in that came back without a session', () => {
    markSigningIn();
    renderWithProviders(<HomePage />);

    expect(sessionStorage.getItem('pendingSignIn')).toBeNull();
  });

  it('keeps the marker while the session is still loading', () => {
    markSigningIn();
    sessionMock.mockReturnValue({ session: null, loading: true } as SessionState);
    renderWithProviders(<HomePage />);

    expect(sessionStorage.getItem('pendingSignIn')).toBe('1');
  });
});

describe('HomePage after signing in (ticket 85 Decision 14)', () => {
  it('lets a pending invitation win over everything', () => {
    markSigningIn();
    savePendingNext('/rooms/r1/documents');
    savePendingInvite('ABC123');
    signedIn();
    renderHome();

    expect(screen.getByText('invite page')).toBeInTheDocument();
  });

  it('resumes a pending friend link', () => {
    signedIn();
    savePendingFriendCode('FRIEND1');
    renderHome();

    expect(screen.getByText('friend link page')).toBeInTheDocument();
  });

  it('goes back to the page the sign-in started from, once', () => {
    markSigningIn();
    savePendingNext('/rooms/r1/documents');
    signedIn();
    renderHome();

    expect(screen.getByText('documents page')).toBeInTheDocument();
    expect(sessionStorage.getItem('pendingSignIn')).toBeNull();
    expect(sessionStorage.getItem('pendingSignInNext')).toBeNull();
  });

  it('ignores a saved page when no sign-in was started here', async () => {
    savePendingNext('/rooms/r1/documents');
    signedIn();
    renderHome();

    expect(await screen.findByRole('heading', { level: 1, name: 'Ciao, Andrea' })).toBeInTheDocument();
  });
});

describe('HomePage for a signed-in user (ticket 85_1)', () => {
  it('greets the user and offers Crea Stanza, without the feature list', async () => {
    signedIn();
    serve([myRoom('r1', 'Tokyo by Night')]);
    renderHome();

    expect(await screen.findByRole('heading', { level: 1, name: 'Ciao, Andrea' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crea Stanza' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Il tuo account' })).toBeInTheDocument();
    expect(screen.queryByText('Cosa puoi fare')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Apri la demo' })).toHaveAttribute('href', '/demo');
  });

  it('splits the Rooms in use by role, with counts, Admin badges and links to each home', async () => {
    signedIn();
    serve([
      myRoom('r1', 'Tokyo by Night', { role: 'master', is_admin: true, room: { game_system: 'Vampire 5e' } }),
      myRoom('r2', 'La Corte di Cenere', { role: 'player', is_admin: false }),
      myRoom('r3', 'Ombre su Praga', { role: 'player', is_admin: true }),
      myRoom('r4', 'Vecchia', { role: 'master', room: { status: 'archived' } }),
    ]);
    renderHome();

    const master = await screen.findByRole('region', { name: 'Da Master' });
    const player = screen.getByRole('region', { name: 'Da Player' });
    expect(within(master).getByRole('link', { name: /Tokyo by Night/ })).toHaveAttribute('href', '/rooms/r1');
    expect(within(master).getByText('Vampire 5e')).toBeInTheDocument();
    expect(within(master).getByText('Admin')).toBeInTheDocument();
    expect(within(master).getByLabelText('1 Stanza')).toBeInTheDocument();
    expect(within(player).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'La Corte di Cenere',
      'Ombre su Praga',
    ].map((name) => expect.stringContaining(name)));
    expect(within(player).getByLabelText('2 Stanze')).toBeInTheDocument();
    // Archived Rooms are counted, not listed.
    expect(screen.queryByText('Vecchia')).not.toBeInTheDocument();
    expect(screen.getByText('1 Stanza archiviata')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tutte le Stanze \(4\)/ })).toHaveAttribute('href', '/rooms');
  });

  it('puts the Rooms opened last first, then the others by name', async () => {
    signedIn();
    serve([myRoom('a', 'Alfa'), myRoom('b', 'Beta'), myRoom('c', 'Gamma'), myRoom('d', 'Delta')]);
    recordRoomVisit('b');
    recordRoomVisit('c');
    renderHome();

    const master = await screen.findByRole('region', { name: 'Da Master' });
    // Four Rooms: the phone's "+ altre 1" (CSS hides it on a wide screen) comes last.
    expect(within(master).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/rooms/c',
      '/rooms/b',
      '/rooms/a',
      '/rooms/d',
      '/rooms',
    ]);
  });

  it('shows at most five Rooms per role, then a link to the rest', async () => {
    signedIn();
    serve(Array.from({ length: 7 }, (_, index) => myRoom(`r${index}`, `Stanza ${index}`)));
    renderHome();

    const master = await screen.findByRole('region', { name: 'Da Master' });
    expect(within(master).getAllByRole('link', { name: /^Stanza/ })).toHaveLength(5);
    expect(within(master).getByRole('link', { name: '+ altre 2' })).toHaveAttribute('href', '/rooms');
  });

  it('has a single column when the user plays one role only', async () => {
    signedIn();
    serve([myRoom('r1', 'Solo', { role: 'player', is_admin: false })]);
    renderHome();

    expect(await screen.findByRole('region', { name: 'Da Player' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Da Master' })).not.toBeInTheDocument();
  });

  it('offers the two ways to start to a user with no Room', async () => {
    signedIn();
    serve([]);
    renderHome();

    expect(await screen.findByRole('heading', { name: 'Guidi una campagna?' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Giochi in una campagna?' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Crea Stanza' })).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Prova la demo guidata' })).toHaveAttribute('href', '/demo');
    expect(screen.queryByRole('link', { name: /Tutte le Stanze/ })).not.toBeInTheDocument();
  });

  it('shows each Room image as its thumbnail', async () => {
    signedIn();
    serve([myRoom('r1', 'Con immagine', { room: { image_url: 'https://img.example/r1.webp' } })]);
    const { container } = renderHome();

    await screen.findByRole('region', { name: 'Da Master' });
    expect(container.querySelector('img.home-room-thumb')).toHaveAttribute('src', 'https://img.example/r1.webp');
  });

  it('says so when every Room is archived', async () => {
    signedIn();
    serve([myRoom('r1', 'Vecchia', { room: { status: 'archived' } })]);
    renderHome();

    expect(await screen.findByText('Tutte le tue Stanze sono archiviate.')).toBeInTheDocument();
    expect(screen.getByText('1 Stanza archiviata')).toBeInTheDocument();
  });

  it('says when the Rooms cannot be loaded', async () => {
    signedIn();
    fetchMock.mockImplementation(async (path: string) => {
      if (path === '/rooms') throw new Error('down');
      return [];
    });
    renderHome();

    expect(await screen.findByText('Errore nel caricamento delle Stanze.')).toBeInTheDocument();
    // No profile name yet: the plain heading.
    expect(screen.getByRole('heading', { level: 1, name: 'La tua home' })).toBeInTheDocument();
  });

  it.each([
    ['the heading', 0],
    ['the empty card', 1],
  ])('opens the Create Room dialog from %s', async (_where, index) => {
    const user = userEvent.setup();
    signedIn();
    serve([]);
    renderHome();

    await screen.findByRole('heading', { name: 'Guidi una campagna?' });
    await user.click(screen.getAllByRole('button', { name: 'Crea Stanza' })[index]);
    expect(await screen.findByRole('dialog', { name: 'Crea una Stanza' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
