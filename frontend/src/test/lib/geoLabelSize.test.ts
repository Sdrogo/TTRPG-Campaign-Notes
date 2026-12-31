import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signedInUserId } from '../../lib/auth';
import { DEMO_USER_ID, setDemoMode } from '../../lib/demo/demoMode';
import { ownLabelSize, setOwnLabelSize, useOwnLabelSize } from '../../lib/geoLabelSize';
import { setViewAsUser } from '../../lib/viewAs';

vi.mock('../../lib/auth', async (original) => ({
  ...(await original<typeof import('../../lib/auth')>()),
  signedInUserId: vi.fn(),
}));

const signedIn = vi.mocked(signedInUserId);

beforeEach(() => {
  signedIn.mockReturnValue('master-1');
});

afterEach(() => {
  vi.restoreAllMocks();
  setViewAsUser(null);
  setDemoMode(false);
  window.localStorage.clear();
});

describe("a member's own size for a map's names (ticket #543)", () => {
  it('is kept in this browser, for that member and that map only', () => {
    expect(ownLabelSize('map-1')).toBeNull();
    setOwnLabelSize('map-1', 'large');
    expect(ownLabelSize('map-1')).toBe('large');
    expect(window.localStorage.getItem('ttrpg.geoLabelSize.master-1.map-1')).toBe('large');
    // Another map still follows its own size (AC10).
    expect(ownLabelSize('map-2')).toBeNull();
    setOwnLabelSize('map-1', null);
    expect(ownLabelSize('map-1')).toBeNull();
    expect(window.localStorage.getItem('ttrpg.geoLabelSize.master-1.map-1')).toBeNull();
  });

  it('is not inherited by another member who signs in on the same browser (fix round, decision 2)', () => {
    setOwnLabelSize('map-1', 'large');
    signedIn.mockReturnValue('player-1');
    expect(ownLabelSize('map-1')).toBeNull();
    setOwnLabelSize('map-1', 'small');
    expect(ownLabelSize('map-1')).toBe('small');
    // Each keeps their own.
    signedIn.mockReturnValue('master-1');
    expect(ownLabelSize('map-1')).toBe('large');
  });

  it('is not inherited by the Master\'s "View as", which has a choice of its own, apart from that member\'s', () => {
    setOwnLabelSize('map-1', 'large');
    setViewAsUser('player-1');
    expect(ownLabelSize('map-1')).toBeNull();
    setOwnLabelSize('map-1', 'small');
    expect(window.localStorage.getItem('ttrpg.geoLabelSize.master-1.as.player-1.map-1')).toBe('small');
    // The preview over, the Master's own choice is untouched; the member signed in here has none.
    setViewAsUser(null);
    expect(ownLabelSize('map-1')).toBe('large');
    signedIn.mockReturnValue('player-1');
    expect(ownLabelSize('map-1')).toBeNull();
  });

  it("is the sample Room's Master's in the Demo, whoever is signed in underneath", () => {
    setDemoMode(true);
    setOwnLabelSize('map-1', 'small');
    expect(window.localStorage.getItem(`ttrpg.geoLabelSize.${DEMO_USER_ID}.map-1`)).toBe('small');
    signedIn.mockReturnValue(null);
    expect(ownLabelSize('map-1')).toBe('small');
    // Out of the Demo the signed-in member has no choice of their own.
    setDemoMode(false);
    signedIn.mockReturnValue('master-1');
    expect(ownLabelSize('map-1')).toBeNull();
  });

  it('follows the map, and keeps nothing, when nobody is signed in', () => {
    signedIn.mockReturnValue(null);
    setOwnLabelSize('map-1', 'small');
    expect(ownLabelSize('map-1')).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });

  it('never reads the key that had no member in it, and drops it at the next choice for that map', () => {
    window.localStorage.setItem('ttrpg.geoLabelSize.map-1', 'large');
    expect(ownLabelSize('map-1')).toBeNull();
    setOwnLabelSize('map-1', 'small');
    expect(window.localStorage.getItem('ttrpg.geoLabelSize.map-1')).toBeNull();
    expect(ownLabelSize('map-1')).toBe('small');
  });

  it('reads anything but one of the three sizes as no choice', () => {
    window.localStorage.setItem('ttrpg.geoLabelSize.master-1.map-1', 'huge');
    expect(ownLabelSize('map-1')).toBeNull();
  });

  it('follows the map when the storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => setOwnLabelSize('map-1', 'small')).not.toThrow();
    expect(ownLabelSize('map-1')).toBeNull();
  });

  it('tells its readers of a choice made here or in another tab', () => {
    const { result, unmount } = renderHook(() => useOwnLabelSize('map-1'));
    expect(result.current).toBeNull();
    act(() => setOwnLabelSize('map-1', 'small'));
    expect(result.current).toBe('small');
    // Another tab changed it: the browser says so with a storage event.
    act(() => {
      window.localStorage.setItem('ttrpg.geoLabelSize.master-1.map-1', 'large');
      window.dispatchEvent(new StorageEvent('storage'));
    });
    expect(result.current).toBe('large');
    unmount();
    // Nobody is listening any more.
    expect(() => setOwnLabelSize('map-1', null)).not.toThrow();
  });
});
