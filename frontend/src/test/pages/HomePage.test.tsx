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
import { LandingPreviewLoading } from '../../pages/LandingPage';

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

  it('shows the landing with one sign-in call besides the top bar, and no provider buttons (ticket #459)', async () => {
    renderWithProviders(<HomePage />);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Scrivete la campagna insieme. Ognuno legge solo ciò che il suo personaggio sa.',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Accedi con / })).not.toBeInTheDocument();
    // AC10: the top bar's "Accedi", then the page's single call to sign in.
    const signIns = screen.getAllByRole('link', { name: /^Accedi/ });
    expect(signIns.map((link) => link.textContent)).toEqual(['Accedi', 'Accedi e crea una Stanza']);
    signIns.forEach((link) => expect(link).toHaveAttribute('href', '/login'));
    // Spec 45_2: the Demo starts with a full page load, so a plain link, the hero's main button.
    expect(screen.getByRole('link', { name: 'Prova la demo' })).toHaveAttribute('href', '/demo');
    expect(screen.getByText('Senza account. Niente viene salvato.')).toBeInTheDocument();
    // Spec 31_3: the privacy notice can be read before signing in.
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
    // The live preview comes in its own chunk.
    expect(await screen.findByRole('region', { name: 'Anteprima della Demo: Hoshino Mirai' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the page short: the hero, four sections and the footer', async () => {
    const { container } = renderWithProviders(<HomePage />);
    await screen.findByRole('region', { name: 'Anteprima della Demo: Hoshino Mirai' });

    const main = container.querySelector('main')!;
    const sections = [...main.querySelectorAll(':scope > div > section')];
    expect(sections.map((section) => section.getAttribute('aria-labelledby'))).toEqual([
      'landing-title',
      'landing-roles',
      'landing-compare',
      'landing-features',
      'landing-start',
    ]);
    expect(main.querySelector('footer')).toBeInTheDocument();
    expect(screen.queryByText('Come funziona')).not.toBeInTheDocument();
  });

  it('gives the Master and the Players a column each, of four reasons', () => {
    renderWithProviders(<HomePage />);

    for (const [title, first] of [
      ['Per il Master', 'Prepara i segreti'],
      ['Per i Player', 'Le tue note, le tue teorie'],
    ]) {
      const column = screen.getByRole('heading', { level: 3, name: title }).closest('.landing-role') as HTMLElement;
      const reasons = within(column).getAllByRole('listitem');
      expect(reasons).toHaveLength(4);
      expect(reasons[0]).toHaveTextContent(first);
    }
    expect(screen.getByText('Un PDF della Stanza in quattro stili.')).toBeInTheDocument();
  });

  it('puts each reason\'s title on its own line, the muted text under it, so they never run together', () => {
    renderWithProviders(<HomePage />);

    const column = screen.getByRole('heading', { level: 3, name: 'Per il Master' }).closest('.landing-role') as HTMLElement;
    const third = within(column).getAllByRole('listitem')[2];
    const title = within(third).getByText('Tutta la campagna in un posto');
    // The title alone, not the start of a run-on line.
    expect(title.textContent).toBe('Tutta la campagna in un posto');
    expect(title.tagName).toBe('P');
    const text = title.nextElementSibling as HTMLElement;
    expect(text.tagName).toBe('P');
    expect(text.textContent).toMatch(/^PNG, luoghi/);
    expect(text.getAttribute('style')).toContain('var(--mantine-color-dimmed)');
    // The folio number stays in front of it.
    expect(third).toHaveTextContent(/^03/);
  });

  it('makes both primary buttons large text, so the accent\'s 3:1 meets AA (ticket #459 review)', () => {
    renderWithProviders(<HomePage />);

    for (const name of ['Prova la demo', 'Accedi e crea una Stanza']) {
      const button = screen.getByRole('link', { name });
      expect(button).toHaveAttribute('data-size', 'lg');
      expect(button).toHaveStyle({ fontWeight: '700' });
    }
  });

  it('holds the preview\'s place while it loads: busy and named', () => {
    renderWithProviders(<LandingPreviewLoading />);

    const placeholder = screen.getByRole('region', { name: 'Caricamento dell\'anteprima della Demo' });
    expect(placeholder).toHaveAttribute('aria-busy', 'true');
    expect(placeholder).toHaveClass('landing-preview-loading');
  });

  it('compares Ex Libris with a shared document, a group chat and a wiki, naming no product', async () => {
    renderWithProviders(<HomePage />);
    await screen.findByRole('region', { name: 'Anteprima della Demo: Hoshino Mirai' });

    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Cosa serve',
      'Un documento condiviso',
      'Una chat di gruppo',
      'Una wiki',
      'Ex Libris',
    ]);
    expect(within(table).getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual([
      'Ognuno vede solo ciò che il suo personaggio sa',
      'Il Master rivela al momento giusto',
      'Luoghi, PNG ed eventi collegati',
      'Discussione su ogni voce',
      'Un manuale da stampare',
    ]);
    const firstRow = within(table).getAllByRole('row')[1];
    expect(within(firstRow).getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
      'Notutti leggono tutto',
      'A manoun canale per segreto',
      'Per paginanon per paragrafo',
      'Sìper Documento, Nota e Commento',
    ]);
    // On a phone, one card per tool and one for Ex Libris instead of the table.
    const cards = screen.getByTestId('landing-compare-cards');
    expect(within(cards).getAllByRole('heading', { level: 3, hidden: true }).map((h) => h.textContent)).toEqual([
      'Un documento condiviso',
      'Una chat di gruppo',
      'Una wiki',
      'Ex Libris',
    ]);
    // AC8: the comparison (desktop table and phone cards) names no product or brand besides the app's own name.
    const comparison = screen.getByRole('region', { name: 'Invece di…' });
    expect(comparison).toContainElement(table);
    expect(comparison).toContainElement(cards);
    expect(comparison.textContent).not.toMatch(/Google|Discord|GitHub|Notion|Slack|WhatsApp|Telegram|Obsidian|Fandom/);
  });

  it('names the sign-in providers where the page says how to sign in (AC8)', () => {
    renderWithProviders(<HomePage />);

    expect(screen.getByText('Un link dal tuo Master, e accedi con Google, Discord o GitHub.')).toBeInTheDocument();
    const start = screen.getByRole('region', { name: 'Inizia la tua campagna' });
    expect(start).toHaveTextContent('Crea una Stanza e invita il tuo gruppo. Accedi con Google, Discord o GitHub.');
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
    // AC11: the Room PDF has four styles.
    expect(screen.getByText('PDF in quattro stili, JSON e Markdown.')).toBeInTheDocument();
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

describe('HomePage for a signed-in user (ticket 85_1, variant B)', () => {
  /** The Room cards' links in a role's group, in order. */
  function roomLinks(group: HTMLElement) {
    return within(group)
      .getAllByRole('link')
      .filter((link) => link.classList.contains('room-card-link'));
  }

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

  it('groups the Rooms in use by role as the usual Room cards, with counts', async () => {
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
    expect(roomLinks(master).map((link) => link.getAttribute('href'))).toEqual(['/rooms/r1']);
    expect(within(master).getByText('Vampire 5e')).toBeInTheDocument();
    // The Room card is unchanged: its role badges and its menu are there.
    expect(within(master).getByText('Admin')).toBeInTheDocument();
    expect(within(master).getByRole('button', { name: /Tokyo by Night/ })).toBeInTheDocument();
    expect(within(master).getByLabelText('1 Stanza')).toBeInTheDocument();
    expect(roomLinks(player).map((link) => link.getAttribute('aria-label'))).toEqual([
      'La Corte di Cenere',
      'Ombre su Praga',
    ]);
    expect(within(player).getByLabelText('2 Stanze')).toBeInTheDocument();
    // Archived Rooms are counted, not shown; no "All Rooms" when nothing is cut.
    expect(screen.queryByText('Vecchia')).not.toBeInTheDocument();
    expect(screen.getByText('1 Stanza archiviata')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mostra' })).toHaveAttribute('href', '/rooms');
    expect(screen.queryByRole('link', { name: /Tutte le Stanze/ })).not.toBeInTheDocument();
  });

  it('puts the Rooms opened last first, then the others by name', async () => {
    signedIn();
    serve([myRoom('a', 'Alfa'), myRoom('b', 'Beta'), myRoom('c', 'Gamma'), myRoom('d', 'Delta')]);
    recordRoomVisit('b');
    recordRoomVisit('c');
    renderHome();

    const master = await screen.findByRole('region', { name: 'Da Master' });
    expect(roomLinks(master).map((link) => link.getAttribute('href'))).toEqual([
      '/rooms/c',
      '/rooms/b',
      '/rooms/a',
      '/rooms/d',
    ]);
  });

  it('shows at most six Rooms per role, then a link to all of them', async () => {
    signedIn();
    serve(Array.from({ length: 8 }, (_, index) => myRoom(`r${index}`, `Stanza ${index}`)));
    renderHome();

    const master = await screen.findByRole('region', { name: 'Da Master' });
    expect(roomLinks(master)).toHaveLength(6);
    expect(within(master).getByRole('link', { name: 'Tutte le Stanze (8)' })).toHaveAttribute('href', '/rooms');
  });

  it('has a single group when the user plays one role only', async () => {
    signedIn();
    serve([myRoom('r1', 'Solo', { role: 'player', is_admin: false })]);
    renderHome();

    expect(await screen.findByRole('region', { name: 'Da Player' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Da Master' })).not.toBeInTheDocument();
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

  it('offers the two ways to start to a user with no Room', async () => {
    signedIn();
    serve([]);
    renderHome();

    expect(await screen.findByRole('heading', { name: 'Guidi una campagna?' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Giochi in una campagna?' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Le tue Stanze' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Crea Stanza' })).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Prova la demo guidata' })).toHaveAttribute('href', '/demo');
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
