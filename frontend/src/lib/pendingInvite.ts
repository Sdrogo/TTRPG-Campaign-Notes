const INVITE_KEY = 'pendingInviteCode';
const FRIEND_KEY = 'pendingFriendCode';
const SIGN_IN_KEY = 'pendingSignIn';

/*
 * Remembers a code from a shared link, or that a sign-in was just started,
 * across the sign-in round trip. OAuth
 * sends the user back to the site origin, so the `/invite/:code` or
 * `/friends/add/:code` URL is otherwise lost. Storage can be unavailable
 * (private window, blocked site data): every access is guarded and the link
 * then simply has to be reopened after signing in.
 */

function save(key: string, code: string): void {
  try {
    sessionStorage.setItem(key, code);
  } catch {
    // Nothing to do: the user reopens the link after signing in.
  }
}

function read(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function clear(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Nothing to do.
  }
}

/** Remembers an invitation code until the user is signed in. */
export function savePendingInvite(code: string): void {
  save(INVITE_KEY, code);
}

/** The invitation code saved before sign-in, if any. */
export function readPendingInvite(): string | null {
  return read(INVITE_KEY);
}

/** Forgets the saved invitation code once it has been handed to the invite page. */
export function clearPendingInvite(): void {
  clear(INVITE_KEY);
}

/** Remembers a Friend code from a friend link until the user is signed in. */
export function savePendingFriendCode(code: string): void {
  save(FRIEND_KEY, code);
}

/** The Friend code saved before sign-in, if any. */
export function readPendingFriendCode(): string | null {
  return read(FRIEND_KEY);
}

/** Forgets the saved Friend code once it has been handed to the friend-link page. */
export function clearPendingFriendCode(): void {
  clear(FRIEND_KEY);
}

/**
 * Remembers that a sign-in button was just pressed, so the round trip back to
 * the site origin can go on to the page the sign-in started from (spec 45,
 * ticket 85 Decision 14).
 */
export function markSigningIn(): void {
  save(SIGN_IN_KEY, '1');
}

/** Whether a sign-in was started on this tab and not yet followed through. */
export function readSigningIn(): boolean {
  return read(SIGN_IN_KEY) !== null;
}

/** Forgets the started sign-in once the user is signed in. */
export function clearSigningIn(): void {
  clear(SIGN_IN_KEY);
}

const NEXT_KEY = 'pendingSignInNext';

/**
 * Whether `path` is a page of this site, safe to send the user to after
 * signing in: a path starting with one `/`, never another origin (`//host`,
 * `/\host`) and never the sign-in page itself.
 */
export function isSafeNextPath(path: string | null | undefined): path is string {
  return (
    typeof path === 'string' &&
    path.startsWith('/') &&
    !path.startsWith('//') &&
    !path.startsWith('/\\') &&
    !path.startsWith('/login')
  );
}

/** Remembers the page to go back to once the sign-in round trip is over (ticket 85 Decision 14). */
export function savePendingNext(path: string | null | undefined): void {
  if (isSafeNextPath(path)) save(NEXT_KEY, path);
  else clear(NEXT_KEY);
}

/** The page saved before sign-in, if any and if still safe. */
export function readPendingNext(): string | null {
  const path = read(NEXT_KEY);
  return isSafeNextPath(path) ? path : null;
}

/** Forgets the page saved before sign-in. */
export function clearPendingNext(): void {
  clear(NEXT_KEY);
}

/** The sign-in page's link, coming back to `next` afterwards when it is a page of this site. */
export function loginPath(next?: string | null): string {
  return isSafeNextPath(next) && next !== '/' ? `/login?next=${encodeURIComponent(next)}` : '/login';
}
