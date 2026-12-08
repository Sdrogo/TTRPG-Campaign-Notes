import { describe, expect, it } from 'vitest';

// Ticket 84 Decision 2: a link that opens a page of a Room from another page
// carries the back trail (`TrailLink`, or `state={...}` on a plain `Link`), so
// back returns where the reader came from. Only these openers start a fresh
// trail on purpose: the app's top level, the Room Index (a sideways jump,
// spec 66) and pages outside a Room.
const FRESH_TRAIL = [
  'components/AppHeader.tsx',
  'components/QuickNavMenu.tsx',
  'components/RoomIndex.tsx',
  'components/RoomCard.tsx',
  'components/PublicTopBar.tsx',
  'components/home/HomeRoomsCard.tsx',
  'components/PageHeading.tsx',
  'components/PageState.tsx',
  'components/PageErrorBoundary.tsx',
  'components/account/AccountButton.tsx',
  'components/account/PrivacySection.tsx',
  'pages/AcceptInvitePage.tsx',
  'pages/AddFriendPage.tsx',
  'pages/AccountPage.tsx',
  'pages/LandingPage.tsx',
  'pages/LoginPage.tsx',
  'pages/SignedInHome.tsx',
  'pages/PrivacyPage.tsx',
];

const sources = import.meta.glob(['../../components/**/*.tsx', '../../pages/**/*.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

/** Each `component={Link}` / `<Link` with the lines up to its closing `>`. */
function openers(source: string): string[] {
  const found: string[] = [];
  const pattern = /component=\{Link\}|<Link\b/g;
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    const start = source.lastIndexOf('<', match.index);
    const end = source.indexOf('>', match.index);
    found.push(source.slice(start, end));
  }
  return found;
}

describe('Room links carry the back trail', () => {
  it('finds the sources', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
  });

  it('has no plain Link without a state outside the fresh-trail openers', () => {
    const missing = Object.entries(sources).flatMap(([path, source]) => {
      const file = path.replace('../../', '');
      if (FRESH_TRAIL.includes(file)) return [];
      return openers(source)
        .filter((opener) => !/\bstate=/.test(opener))
        .map((opener) => `${file}: ${opener.replace(/\s+/g, ' ').slice(0, 80)}`);
    });
    expect(missing).toEqual([]);
  });
});
