import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DOUBLE_CLICK_TIME, usePressableSoon } from '../../hooks/usePressableSoon';

describe('usePressableSoon (ticket #500, QA finding B)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('takes no press for the time of a double click after the control is shown', () => {
    const { result } = renderHook(() => usePressableSoon(true));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(DOUBLE_CLICK_TIME - 1));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(true);
  });

  it('never takes a press while the control is not shown', () => {
    const { result } = renderHook(() => usePressableSoon(false));
    act(() => vi.advanceTimersByTime(DOUBLE_CLICK_TIME * 2));
    expect(result.current).toBe(false);
  });

  it('waits again each time the control is shown', () => {
    const { result, rerender } = renderHook(({ shown }) => usePressableSoon(shown), {
      initialProps: { shown: true },
    });
    act(() => vi.advanceTimersByTime(DOUBLE_CLICK_TIME));
    expect(result.current).toBe(true);
    rerender({ shown: false });
    expect(result.current).toBe(false);
    rerender({ shown: true });
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(DOUBLE_CLICK_TIME));
    expect(result.current).toBe(true);
  });

  it('drops a wait cut short: hidden and shown again, the time starts over', () => {
    const { result, rerender } = renderHook(({ shown }) => usePressableSoon(shown), {
      initialProps: { shown: true },
    });
    act(() => vi.advanceTimersByTime(DOUBLE_CLICK_TIME - 100));
    rerender({ shown: false });
    rerender({ shown: true });
    act(() => vi.advanceTimersByTime(100));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(DOUBLE_CLICK_TIME - 100));
    expect(result.current).toBe(true);
  });
});
