import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { setLanguage } from '../../i18n';
import { useNameChoices } from '../../lib/nameGeneratorChoices';

const KEY = 'ttrpg.nameGenerator';

describe('useNameChoices', () => {
  it('starts on the UI language culture, any gender, full names, Latin letters', async () => {
    const { result } = renderHook(() => useNameChoices());
    expect(result.current[0]).toEqual({ culture: 'italian', gender: 'any', full: true, latin: true, recent: [] });

    await act(() => setLanguage('ja'));
    const { result: japanese } = renderHook(() => useNameChoices());
    expect(japanese.current[0].culture).toBe('japanese');
  });

  // AC7: the choices survive a reload, and the Name field and the editor share them.
  it('remembers the choices on the browser, for every reader', () => {
    const field = renderHook(() => useNameChoices());
    const editor = renderHook(() => useNameChoices());

    act(() => field.result.current[1]({ culture: 'greek', gender: 'female' }));
    act(() => field.result.current[1]({ full: false }));

    const expected = { culture: 'greek', gender: 'female', full: false, latin: true, recent: ['greek', 'italian'] };
    expect(editor.result.current[0]).toEqual(expected);
    expect(JSON.parse(window.localStorage.getItem(KEY)!)).toEqual(expected);
    field.unmount();
    editor.unmount();
    const reloaded = renderHook(() => useNameChoices());
    expect(reloaded.result.current[0]).toEqual(expected);
  });

  it('drops a stored value outside the closed lists', () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ culture: 'klingon', gender: 'other', full: 'yes', latin: false, recent: 'greek' }),
    );
    const { result } = renderHook(() => useNameChoices());
    expect(result.current[0]).toEqual({ culture: 'italian', gender: 'any', full: true, latin: false, recent: [] });
  });

  // Ticket #496: choices saved before "Recently used" keep loading.
  it('reads the choices saved before ticket #496', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ culture: 'greek', gender: 'male', full: false, latin: false }));
    const { result } = renderHook(() => useNameChoices());
    expect(result.current[0]).toEqual({ culture: 'greek', gender: 'male', full: false, latin: false, recent: [] });
  });

  // Design decision 2: the last 3 nationalities chosen, most recent first.
  it('keeps the last three nationalities chosen', () => {
    const { result } = renderHook(() => useNameChoices());
    act(() => result.current[1]({ gender: 'female' }));
    expect(result.current[0].recent).toEqual([]);
    act(() => result.current[1]({ culture: 'italian' }));
    expect(result.current[0].recent).toEqual([]);

    act(() => result.current[1]({ culture: 'georgian' }));
    expect(result.current[0].recent).toEqual(['georgian', 'italian']);
    act(() => result.current[1]({ culture: 'thai' }));
    act(() => result.current[1]({ culture: 'zulu' }));
    expect(result.current[0].recent).toEqual(['zulu', 'thai', 'georgian']);
    act(() => result.current[1]({ culture: 'georgian' }));
    expect(result.current[0].recent).toEqual(['georgian', 'zulu', 'thai']);
  });

  it('drops unknown or repeated ids from a stored list', () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ culture: 'thai', recent: ['thai', 7, 'klingon', 'thai', 'zulu', 'greek', 'irish'] }),
    );
    const { result } = renderHook(() => useNameChoices());
    expect(result.current[0].recent).toEqual(['thai', 'zulu', 'greek']);
  });

  it('ignores an entry that is not JSON', () => {
    window.localStorage.setItem(KEY, '{nope');
    const { result } = renderHook(() => useNameChoices());
    expect(result.current[0].culture).toBe('italian');
  });

  it('keeps the choices for the page when storage is blocked', () => {
    const original = Storage.prototype.setItem;
    const getItem = Storage.prototype.getItem;
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
    Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
    try {
      const { result } = renderHook(() => useNameChoices());
      act(() => result.current[1]({ culture: 'irish' }));
      expect(result.current[0].culture).toBe('irish');
    } finally {
      Storage.prototype.setItem = original;
      Storage.prototype.getItem = getItem;
    }
  });
});
