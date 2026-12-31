import { lazy, Suspense } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import { PageErrorBoundary } from './components/PageErrorBoundary';
import { useTranslation } from 'react-i18next';
import { HomePage } from './pages/HomePage';
import { MyRoomsPage } from './pages/MyRoomsPage';
import { useScrollbarReveal } from './hooks/useScrollbarReveal';
import { useRecordRoomVisit } from './hooks/useRecordRoomVisit';
import { ViewAsProvider } from './components/ViewAsProvider';

const AcceptInvitePage = lazy(() =>
  import('./pages/AcceptInvitePage').then((m) => ({ default: m.AcceptInvitePage })),
);
const RoomMembersRedirect = lazy(() =>
  import('./pages/RoomSetupPage').then((m) => ({ default: m.RoomMembersRedirect })),
);
const RoomSetupPage = lazy(() =>
  import('./pages/RoomSetupPage').then((m) => ({ default: m.RoomSetupPage })),
);
const RoomDocumentsPage = lazy(() =>
  import('./pages/RoomDocumentsPage').then((m) => ({ default: m.RoomDocumentsPage })),
);
const DocumentDetailPage = lazy(() =>
  import('./pages/DocumentDetailPage').then((m) => ({ default: m.DocumentDetailPage })),
);
const AccountPage = lazy(() =>
  import('./pages/AccountPage').then((m) => ({ default: m.AccountPage })),
);
// Ticket 75: only for the users the backend lists as admins.
const AdminPage = lazy(() =>
  import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })),
);
const AddFriendPage = lazy(() =>
  import('./pages/AddFriendPage').then((m) => ({ default: m.AddFriendPage })),
);
const PrivacyPage = lazy(() =>
  import('./pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
);
const RoomMapsPage = lazy(() =>
  import('./pages/RoomMapsPage').then((m) => ({ default: m.RoomMapsPage })),
);
const RelationshipMapPage = lazy(() =>
  import('./pages/RelationshipMapPage').then((m) => ({ default: m.RelationshipMapPage })),
);
const RoomClocksPage = lazy(() =>
  import('./pages/RoomClocksPage').then((m) => ({ default: m.RoomClocksPage })),
);
const RoomToolsPage = lazy(() =>
  import('./pages/RoomToolsPage').then((m) => ({ default: m.RoomToolsPage })),
);
const RoomGlossaryPage = lazy(() =>
  import('./pages/RoomGlossaryPage').then((m) => ({ default: m.RoomGlossaryPage })),
);
const SessionZeroPage = lazy(() =>
  import('./pages/SessionZeroPage').then((m) => ({ default: m.SessionZeroPage })),
);
const RoomLandingPage = lazy(() =>
  import('./pages/RoomLandingPage').then((m) => ({ default: m.RoomLandingPage })),
);
const RoomSectionPage = lazy(() =>
  import('./pages/RoomSectionPage').then((m) => ({ default: m.RoomSectionPage })),
);
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const DemoPage = lazy(() => import('./pages/DemoPage').then((m) => ({ default: m.DemoPage })));
const MentionMapPage = lazy(() =>
  import('./pages/MentionMapPage').then((m) => ({ default: m.MentionMapPage })),
);
// Ticket #551: the page for an address no route below knows.
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
);

/**
 * The route table. Every page but the landing page (`/`) and the Rooms list
 * (`/rooms`) is loaded on demand so the
 * entry chunk stays small (the map pages pull in @xyflow/react). Every page
 * checks the session itself and shows a sign-in prompt when there is none,
 * except the public privacy notice (spec 31_3). `ViewAsProvider` turns a
 * Room's pages into the Master's read-only preview as a member when the URL
 * asks (spec 22b). The last route catches every address the others don't
 * know (ticket #551), so a new page goes above it.
 */
function App() {
  // Subscribes the whole tree to language changes: every page re-renders in
  // the new language, including components that read their strings through
  // plain helpers (`userDisplayName`, `formatRelativeTime`) rather than a hook.
  useTranslation();
  // Every page's scrollbar is hidden until the page scrolls (`index.css`).
  useScrollbarReveal();
  // The home page lists the Rooms opened last first (ticket 85).
  useRecordRoomVisit();
  // A page that throws while drawing shows a message instead of a blank
  // screen; any navigation tries again, even to the same path.
  const location = useLocation();

  return (
    <ViewAsProvider>
      <PageErrorBoundary resetKey={location.key}>
      <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/rooms" element={<MyRoomsPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/invite/:code" element={<AcceptInvitePage />} />
        <Route path="/friends/add/:code" element={<AddFriendPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/demo" element={<DemoPage />} />
        <Route path="/rooms/:roomId" element={<RoomLandingPage />} />
        <Route path="/rooms/:roomId/sections/:sectionId" element={<RoomSectionPage />} />
        <Route path="/rooms/:roomId/setup" element={<RoomSetupPage />} />
        <Route path="/rooms/:roomId/members" element={<RoomMembersRedirect />} />
        <Route path="/rooms/:roomId/documents" element={<RoomDocumentsPage />} />
        <Route path="/rooms/:roomId/documents/:documentId" element={<DocumentDetailPage />} />
        <Route path="/rooms/:roomId/documents/:documentId/mention-map" element={<MentionMapPage />} />
        <Route path="/rooms/:roomId/maps" element={<RoomMapsPage />} />
        <Route path="/rooms/:roomId/maps/:mapId" element={<RelationshipMapPage />} />
        <Route path="/rooms/:roomId/session-zero" element={<SessionZeroPage />} />
        <Route path="/rooms/:roomId/clocks" element={<RoomClocksPage />} />
        <Route path="/rooms/:roomId/glossary" element={<RoomGlossaryPage />} />
        <Route path="/rooms/:roomId/tools" element={<RoomToolsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      </Suspense>
      </PageErrorBoundary>
    </ViewAsProvider>
  );
}

export default App;
