import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import {
  clearPendingNext,
  clearSigningIn,
  loginPath,
  readPendingFriendCode,
  readPendingInvite,
  readPendingNext,
  readSigningIn,
} from '../lib/pendingInvite';
import { useSession } from '../hooks/useSession';
import { FullPageLoader } from '../components/PageState';
import { LandingPage } from './LandingPage';
import { SignedInHome } from './SignedInHome';

/**
 * `/`: the landing page for a visitor (spec 45, shortened by ticket 85), the
 * home with their Rooms for a signed-in user (ticket 85). The backend's
 * sign-in round trip comes back here: a failure goes on to the sign-in page,
 * a success to a pending invite or friend link first, then to the page the
 * sign-in started from, else stays on the home.
 */
export function HomePage() {
  const { session, loading: sessionLoading } = useSession();
  const { hash, search } = useLocation();
  // Read once: the markers are cleared below once the session is known.
  const [justSignedIn] = useState(readSigningIn);
  const [next] = useState(readPendingNext);

  // Signed in, they have done their job; signed out once the session has
  // loaded (the backend has set its cookie before that), the sign-in was
  // cancelled and must not redirect a later visit.
  useEffect(() => {
    if (sessionLoading) return;
    clearSigningIn();
    if (session) clearPendingNext();
  }, [session, sessionLoading]);

  if (sessionLoading) {
    return <FullPageLoader />;
  }

  if (!session) {
    // The backend sends a failed or cancelled sign-in back here with this flag.
    if (new URLSearchParams(search).has('signInError')) {
      // Keep the page that asked for the sign-in, so a retry still goes back there.
      const login = loginPath(next);
      return <Navigate to={`${login}${login.includes('?') ? '&' : '?'}signInError=1`} replace />;
    }
    // Links and bookmarks from before ticket 85 point at the old sign-in block.
    if (hash === '#sign-in') {
      return <Navigate to="/login" replace />;
    }
    return <LandingPage />;
  }

  // Signed in right after opening an invite link: finish joining the Room.
  const pendingInvite = readPendingInvite();
  if (pendingInvite) {
    return <Navigate to={`/invite/${encodeURIComponent(pendingInvite)}`} replace />;
  }

  // Signed in right after opening a friend link: finish sending the request.
  const pendingFriendCode = readPendingFriendCode();
  if (pendingFriendCode) {
    return <Navigate to={`/friends/add/${encodeURIComponent(pendingFriendCode)}`} replace />;
  }

  // Signed in from a page that asked for it: back there.
  if (justSignedIn && next) {
    return <Navigate to={next} replace />;
  }

  return <SignedInHome userId={session.user.id} />;
}
