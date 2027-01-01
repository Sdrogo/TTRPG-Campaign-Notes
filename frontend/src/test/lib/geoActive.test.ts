import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createGeoActiveStore, useGeoActive } from '../../lib/geoActive';

describe('createGeoActiveStore (ticket #569)', () => {
  it('starts with nothing hovered or focused, and keeps what it is given', () => {
    const store = createGeoActiveStore();
    expect(store.get()).toEqual({ hovered: null, focused: null });
    store.set({ hovered: 'pin:a' });
    store.set({ focused: 'pin:b' });
    expect(store.get()).toEqual({ hovered: 'pin:a', focused: 'pin:b' });
  });

  it('tells its readers of a change only, until they leave', () => {
    const store = createGeoActiveStore();
    const listener = vi.fn();
    const leave = store.subscribe(listener);
    store.set({ hovered: 'pin:a' });
    expect(listener).toHaveBeenCalledTimes(1);
    // The same again: nothing changed, nobody is told.
    const before = store.get();
    store.set({ hovered: 'pin:a' });
    store.set({ focused: null });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get()).toBe(before);
    // A refresh has them look again, with nothing changed here.
    store.refresh();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.get()).toBe(before);
    leave();
    store.set({ hovered: null });
    store.refresh();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('useGeoActive (ticket #569)', () => {
  it('draws its component again only when its own answer changes', () => {
    const store = createGeoActiveStore();
    let draws = 0;
    const { result } = renderHook(() => {
      draws += 1;
      return useGeoActive(store, (active) => active.hovered === 'pin:a');
    });
    expect(result.current).toBe(false);
    const first = draws;
    // Another place under the pointer: not this reader's business.
    act(() => store.set({ hovered: 'pin:b' }));
    act(() => store.set({ focused: 'pin:a' }));
    expect(draws).toBe(first);
    act(() => store.set({ hovered: 'pin:a' }));
    expect(result.current).toBe(true);
    expect(draws).toBe(first + 1);
  });

  it('looks again at a refresh: what the answer is worked out from may have changed', () => {
    const store = createGeoActiveStore();
    let nameless = false;
    const { result } = renderHook(() => useGeoActive(store, (active) => active.hovered === 'pin:a' && nameless));
    act(() => store.set({ hovered: 'pin:a' }));
    expect(result.current).toBe(false);
    nameless = true;
    act(() => store.refresh());
    expect(result.current).toBe(true);
  });
});
