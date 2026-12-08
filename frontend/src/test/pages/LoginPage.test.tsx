import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signIn } from '../../lib/auth';
import { readPendingNext, readSigningIn } from '../../lib/pendingInvite';
import { useSession } from '../../hooks/useSession';
import { fakeSession } from '../fixtures';
import { renderWithProviders } from '../utils';
import { LoginPage } from '../../pages/LoginPage';

vi.mock('../../lib/apiClient', () => ({ apiFetch: vi.fn().mockResolvedValue([]) }));
vi.mock('../../hooks/useSession', () => ({ useSession: vi.fn() }));
vi.mock('../../lib/auth', () => ({ signIn: vi.fn() }));

const sessionMock = vi.mocked(useSession);
const signInMock = vi.mocked(signIn);

type SessionState = ReturnType<typeof useSession>;

function renderLogin(route = '/login') {
  return renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<p>home page</p>} />
      <Route path="/rooms/r1" element={<p>room page</p>} />
    </Routes>,
    { route },
  );
}

beforeEach(() => {
  sessionStorage.clear();
  signInMock.mockReset();
  sessionMock.mockReturnValue({ session: null, loading: false } as SessionState);
});

describe('LoginPage (ticket 85_3)', () => {
  it('waits on a loader while the session is resolving', () => {
    sessionMock.mockReturnValue({ session: null, loading: true } as SessionState);

    const { container } = renderLogin();

    expect(container.querySelector('.mantine-Loader-root')).toBeInTheDocument();
  });

  it('offers every enabled provider, Google filled first', () => {
    renderLogin();

    expect(screen.getByRole('heading', { level: 1, name: 'Accedi a Ex Libris' })).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: /^Accedi con / });
    expect(buttons.map((button) => button.textContent)).toEqual([
      'Accedi con Google',
      'Accedi con Discord',
      'Accedi con GitHub',
    ]);
    // D-07: Google is the preferred login, so it's the one filled button.
    expect(buttons.filter((button) => button.getAttribute('data-variant') === 'filled')).toEqual([buttons[0]]);
    expect(screen.getByRole('link', { name: 'Torna alla home' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
    // No "Accedi" in the bar on the sign-in page itself.
    expect(screen.queryByRole('link', { name: 'Accedi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['Google', 'google'],
    ['Discord', 'discord'],
    ['GitHub', 'github'],
  ])('signs in with %s and marks the sign-in as started', async (label, provider) => {
    const user = userEvent.setup();
    renderLogin();

    await user.click(screen.getByRole('button', { name: `Accedi con ${label}` }));

    expect(signInMock).toHaveBeenCalledWith(provider);
    expect(readSigningIn()).toBe(true);
  });

  it('says a sign-in failed', () => {
    renderLogin('/login?signInError=1');

    expect(screen.getByRole('alert')).toHaveTextContent("L'accesso non è andato a buon fine.");
  });

  it('keeps the page to go back to, only if it is a page of this site', () => {
    const { unmount } = renderLogin('/login?next=%2Frooms%2Fr1');
    expect(readPendingNext()).toBe('/rooms/r1');
    unmount();

    renderLogin('/login?next=%2F%2Fevil.example');
    expect(readPendingNext()).toBeNull();
  });

  it('sends a signed-in user on to the page asked for, else home', () => {
    sessionMock.mockReturnValue({ session: fakeSession(), loading: false } as SessionState);
    const { unmount } = renderLogin('/login?next=%2Frooms%2Fr1');
    expect(screen.getByText('room page')).toBeInTheDocument();
    unmount();

    renderLogin('/login?next=https%3A%2F%2Fevil.example');
    expect(screen.getByText('home page')).toBeInTheDocument();
  });
});
