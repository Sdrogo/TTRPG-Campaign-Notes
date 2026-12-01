import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useNearScreen } from '../../hooks/useNearScreen';

describe('useNearScreen (spec 81)', () => {
  afterEach(() => vi.unstubAllGlobals());

  // A browser without IntersectionObserver still shows every image.
  it('counts everything as near and on screen without IntersectionObserver', () => {
    vi.stubGlobal('IntersectionObserver', undefined);

    const { result } = renderHook(() => useNearScreen<HTMLDivElement>());

    expect(result.current[1]).toEqual({ near: true, onScreen: true });
  });

  it('ignores entries that are not intersecting, then reports the first that is', () => {
    let callback: IntersectionObserverCallback = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: IntersectionObserverCallback) {
          callback = cb;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    const { result } = renderHook(() => useNearScreen<HTMLDivElement>());
    act(() => result.current[0](document.createElement('div')));

    const entry = (isIntersecting: boolean) =>
      ({ isIntersecting, boundingClientRect: { top: 0, bottom: 10 } }) as unknown as IntersectionObserverEntry;
    act(() => callback([entry(false)], {} as IntersectionObserver));
    expect(result.current[1].near).toBe(false);

    act(() => callback([entry(true)], {} as IntersectionObserver));
    expect(result.current[1]).toEqual({ near: true, onScreen: true });

    // A late entry after the first one changes nothing.
    act(() => callback([entry(true)], {} as IntersectionObserver));
    expect(disconnect).toHaveBeenCalled();
  });
});
