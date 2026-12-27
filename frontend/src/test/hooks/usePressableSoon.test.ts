import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DOUBLE_CLICK_TIME, recordPress, usePressableSoon } from '../../hooks/usePressableSoon';

/** A control whose box on screen is the given one. */
function control(left: number, top: number, width: number, height: number) {
  const element = document.createElement('button');
  element.getBoundingClientRect = () =>
    ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
  return { current: element };
}

const mouse = (clientX: number, clientY: number) => recordPress({ clientX, clientY, pointerType: 'mouse' });

describe('usePressableSoon (ticket #500, QA finding B and re-check finding 3)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Whatever an earlier test pressed is long past.
    vi.advanceTimersByTime(DOUBLE_CLICK_TIME);
  });
  afterEach(() => vi.useRealTimers());

  // First in the file: nothing has been pressed yet.
  it('takes a press at once when the board was never pressed', () => {
    expect(renderHook(() => usePressableSoon(control(0, 0, 28, 28), true)).result.current).toBe(true);
  });

  it('takes no press for the time of a double click when it is shown under the press', () => {
    const target = control(100, 100, 28, 28);
    mouse(110, 110);
    const { result } = renderHook(() => usePressableSoon(target, true));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(DOUBLE_CLICK_TIME - 1));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(true);
  });

  it('counts the time from the press, not from when the control is shown', () => {
    const target = control(100, 100, 28, 28);
    mouse(110, 110);
    vi.advanceTimersByTime(200);
    const { result } = renderHook(() => usePressableSoon(target, true));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(DOUBLE_CLICK_TIME - 200));
    expect(result.current).toBe(true);
  });

  it('takes a press at once when it is shown away from the press: a handle grabbed right after selecting', () => {
    mouse(110, 110);
    // 8 px of slack around the control with a mouse: 9 px away is not on it.
    for (const target of [control(300, 100, 28, 28), control(119, 100, 28, 28), control(100, 119, 28, 28)]) {
      expect(renderHook(() => usePressableSoon(target, true)).result.current).toBe(true);
    }
    for (const target of [control(73, 100, 28, 28), control(100, 73, 28, 28)]) {
      expect(renderHook(() => usePressableSoon(target, true)).result.current).toBe(true);
    }
    // Within the slack on each side, it is under the press.
    for (const target of [control(118, 100, 28, 28), control(100, 118, 28, 28), control(74, 100, 28, 28), control(100, 74, 28, 28)]) {
      expect(renderHook(() => usePressableSoon(target, true)).result.current).toBe(false);
    }
  });

  it('gives a finger more slack than a mouse', () => {
    const target = control(120, 100, 44, 44);
    recordPress({ clientX: 110, clientY: 110, pointerType: 'touch' });
    expect(renderHook(() => usePressableSoon(target, true)).result.current).toBe(false);
    mouse(110, 110);
    expect(renderHook(() => usePressableSoon(target, true)).result.current).toBe(true);
  });

  // Ticket #506 AC7: the label of a relation 150 px long tapped on its middle, 23 px from both end handles.
  it('lets a handle the finger is not on be dragged at once', () => {
    recordPress({ clientX: 75, clientY: 22, pointerType: 'touch' });
    for (const target of [control(8, 0, 44, 44), control(98, 0, 44, 44)]) {
      expect(renderHook(() => usePressableSoon(target, true)).result.current).toBe(true);
    }
  });

  it('takes a press at once when the last press is older than a double click', () => {
    const target = control(100, 100, 28, 28);
    mouse(110, 110);
    vi.advanceTimersByTime(DOUBLE_CLICK_TIME);
    expect(renderHook(() => usePressableSoon(target, true)).result.current).toBe(true);
  });

  it('takes a press at once when it has no box on screen, or no element', () => {
    mouse(0, 0);
    expect(renderHook(() => usePressableSoon(control(0, 0, 0, 28), true)).result.current).toBe(true);
    expect(renderHook(() => usePressableSoon(control(0, 0, 28, 0), true)).result.current).toBe(true);
    expect(renderHook(() => usePressableSoon({ current: null }, true)).result.current).toBe(true);
  });

  it('never takes a press while the control is not shown, and is measured when it is', () => {
    const target = control(100, 100, 28, 28);
    const { result, rerender } = renderHook(({ shown }) => usePressableSoon(target, shown), {
      initialProps: { shown: false },
    });
    expect(result.current).toBe(false);
    mouse(110, 110);
    rerender({ shown: true });
    expect(result.current).toBe(false);
    // Hidden before the time is up, and shown again later: nothing is left of the wait.
    rerender({ shown: false });
    act(() => vi.advanceTimersByTime(DOUBLE_CLICK_TIME));
    rerender({ shown: true });
    expect(result.current).toBe(true);
  });
});
