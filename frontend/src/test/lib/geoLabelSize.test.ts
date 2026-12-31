import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ownLabelSize, setOwnLabelSize, useOwnLabelSize } from '../../lib/geoLabelSize';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("a member's own size for a map's names (ticket #543)", () => {
  it('is kept in this browser, for that map only', () => {
    expect(ownLabelSize('map-1')).toBeNull();
    setOwnLabelSize('map-1', 'large');
    expect(ownLabelSize('map-1')).toBe('large');
    expect(window.localStorage.getItem('ttrpg.geoLabelSize.map-1')).toBe('large');
    // Another map still follows its own size (AC10).
    expect(ownLabelSize('map-2')).toBeNull();
    setOwnLabelSize('map-1', null);
    expect(ownLabelSize('map-1')).toBeNull();
    expect(window.localStorage.getItem('ttrpg.geoLabelSize.map-1')).toBeNull();
  });

  it('reads anything but one of the three sizes as no choice', () => {
    window.localStorage.setItem('ttrpg.geoLabelSize.map-1', 'huge');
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
      window.localStorage.setItem('ttrpg.geoLabelSize.map-1', 'large');
      window.dispatchEvent(new StorageEvent('storage'));
    });
    expect(result.current).toBe('large');
    unmount();
    // Nobody is listening any more.
    expect(() => setOwnLabelSize('map-1', null)).not.toThrow();
  });
});
