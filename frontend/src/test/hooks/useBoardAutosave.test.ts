import { act } from '@testing-library/react';
import { useMutation, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SAVE_DELAY_MS, useBoardAutosave } from '../../hooks/useBoardAutosave';
import { ApiError } from '../../lib/apiClient';
import { forgetBoard } from '../../lib/boardSaver';
import { setDemoMode } from '../../lib/demo/demoMode';
import { notifyError } from '../../lib/notify';
import type { ChangesSave } from '../../types/boardChanges';
import { createTestQueryClient, renderHookWithProviders } from '../utils';

vi.mock('../../lib/notify', () => ({ notifyError: vi.fn() }));

interface Item {
  id: string;
  x: number;
}
interface Toy {
  items: Item[];
}
interface Saved {
  revision: number;
  items: Item[];
}

const body = (board: Toy) => ({ items: board.items.map((item) => ({ ...item })) });
const a = { id: 'a', x: 1 };
const b = { id: 'b', x: 2 };

let send: ReturnType<typeof vi.fn<(save: ChangesSave<Toy>) => Promise<Saved>>>;

/** What the page passes in: the stored board and its revision. */
let props: { stored: Toy; revision: number; mayEdit: boolean };

function setup(stored: Toy = { items: [a] }, revision = 1, queryClient?: QueryClient) {
  props = { stored, revision, mayEdit: true };
  const rendered = renderHookWithProviders(
    () =>
      useBoardAutosave<Toy, Saved>(
        props.stored,
        props.revision,
        useMutation({ mutationFn: (save: ChangesSave<Toy>) => send(save) }),
        body,
        (saved) => ({ items: saved.items }),
        'map-1',
        props.mayEdit,
      ),
    { queryClient },
  );
  /** The stored board moves on (a refresh, spec 43_2). */
  const store = (next: Toy, nextRevision: number) => {
    props = { ...props, stored: next, revision: nextRevision };
    rendered.rerender();
  };
  /** The Master lets the viewer edit the map, or no longer does. */
  const allow = (mayEdit: boolean) => {
    props = { ...props, mayEdit };
    rendered.rerender();
  };
  return { ...rendered, store, allow };
}

/** Lets the save delay pass and the save's answer land. */
async function settle() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS + 10);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  send = vi.fn((save: ChangesSave<Toy>) =>
    Promise.resolve({ revision: save.baseRevision + 1, items: [a, ...save.changes.items.changed] }),
  );
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useBoardAutosave (spec 43)', () => {
  it('saves only what changed, then takes the answer', async () => {
    send.mockResolvedValueOnce({ revision: 2, items: [a, b, { id: 'z', x: 0 }] });
    const { result } = setup();
    act(() => result.current.change({ items: [a, b] }));
    expect(result.current.saveState).toBe('pending');
    await settle();

    expect(send).toHaveBeenCalledWith({
      changes: { items: { changed: [b], createdIds: ['b'], deletedIds: [] } },
      baseRevision: 1,
    });
    expect(result.current.saveState).toBe('saved');
    // Someone else's item, in the answer, is drawn too.
    expect(result.current.value.items.map((item) => item.id)).toEqual(['a', 'b', 'z']);
  });

  it('lays unsaved changes over a newer stored board, and ignores an older one', async () => {
    const { result, store } = setup();
    act(() => result.current.change({ items: [{ ...a, x: 5 }] }));
    store({ items: [a, b] }, 3);
    expect(result.current.value).toEqual({ items: [{ ...a, x: 5 }, b] });
    store({ items: [] }, 2);
    expect(result.current.value).toEqual({ items: [{ ...a, x: 5 }, b] });

    await settle();
    expect(send).toHaveBeenCalledWith({
      changes: { items: { changed: [{ ...a, x: 5 }], createdIds: [], deletedIds: [] } },
      baseRevision: 3,
    });
  });

  it('takes other content at the same revision, but not the same lists again', () => {
    const initial = { items: [a] };
    const { result, store } = setup(initial, 1);
    act(() => result.current.change({ items: [{ ...a, x: 5 }] }));
    // A mention map following the mentions: same revision, another card.
    const followed = { items: [a, b] };
    store(followed, 1);
    expect(result.current.value).toEqual({ items: [{ ...a, x: 5 }, b] });
    // Read again unchanged: the query keeps the same list, nothing moves.
    const drawn = result.current.value;
    store({ items: followed.items }, 1);
    expect(result.current.value).toBe(drawn);
  });

  it('waits for a released pointer before redrawing a newer board', () => {
    const { result, store } = setup();
    act(() => {
      window.dispatchEvent(new Event('pointerdown'));
    });
    store({ items: [a, b] }, 2);
    expect(result.current.value).toEqual({ items: [a] });
    act(() => {
      window.dispatchEvent(new Event('pointercancel'));
    });
    expect(result.current.value).toEqual({ items: [a, b] });
  });

  it('sends a change made during a save once the save answers', async () => {
    let answer: (saved: Saved) => void = () => {};
    send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const { result } = setup();
    act(() => result.current.change({ items: [a, b] }));
    await settle();
    expect(result.current.saveState).toBe('saving');

    act(() => result.current.change({ items: [b] }));
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => {
      answer({ revision: 2, items: [a, b] });
    });
    await settle();
    expect(send).toHaveBeenLastCalledWith({
      changes: { items: { changed: [], createdIds: [], deletedIds: ['a'] } },
      baseRevision: 2,
    });
    expect(result.current.saveState).toBe('saved');
  });

  it('says it is still pending when a change waits after an answer', async () => {
    let answer: (saved: Saved) => void = () => {};
    send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const { result } = setup();
    act(() => result.current.change({ items: [a, b] }));
    await settle();
    act(() => result.current.change({ items: [b] }));
    await act(async () => {
      answer({ revision: 2, items: [a, b] });
    });
    expect(result.current.saveState).toBe('pending');
  });

  // Ticket #501: an undo pressed while the change it takes back is being saved.
  it('keeps a change taken back while it was being saved, and saves it', async () => {
    let answer: (saved: Saved) => void = () => {};
    send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const { result, store } = setup({ items: [a, b] });
    act(() => result.current.change({ items: [{ ...a, x: 9 }] }));
    await settle();
    act(() => result.current.change({ items: [a, b] }));
    // The live event of that same save comes before its answer: nothing jumps.
    store({ items: [{ ...a, x: 9 }] }, 2);
    expect(result.current.value).toEqual({ items: [a, b] });
    await act(async () => {
      answer({ revision: 2, items: [{ ...a, x: 9 }] });
    });
    expect(result.current.value).toEqual({ items: [a, b] });
    await settle();
    expect(send).toHaveBeenLastCalledWith({
      changes: { items: { changed: [a, b], createdIds: ['b'], deletedIds: [] } },
      baseRevision: 2,
    });
  });

  it('waits for the pointer to take the answer in, then saves what was taken back', async () => {
    let answer: (saved: Saved) => void = () => {};
    send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    send.mockResolvedValueOnce({ revision: 3, items: [a] });
    const { result } = setup();
    act(() => result.current.change({ items: [{ ...a, x: 9 }] }));
    await settle();
    act(() => {
      window.dispatchEvent(new Event('pointerdown'));
    });
    act(() => result.current.change({ items: [a] }));
    await act(async () => {
      answer({ revision: 2, items: [{ ...a, x: 9 }] });
    });
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => {
      window.dispatchEvent(new Event('pointerup'));
    });
    expect(send).toHaveBeenLastCalledWith({
      changes: { items: { changed: [a], createdIds: [], deletedIds: [] } },
      baseRevision: 2,
    });
    expect(result.current.value).toEqual({ items: [a] });
  });

  it('reports a failed save, retries it, and has nothing to save when nothing changed', async () => {
    send.mockRejectedValueOnce(new Error('Troppe carte'));
    const { result } = setup();
    act(() => result.current.change({ items: [a, b] }));
    await settle();
    expect(result.current.saveState).toBe('error');

    await act(async () => {
      result.current.retry();
    });
    expect(result.current.saveState).toBe('saved');
    expect(send).toHaveBeenCalledTimes(2);

    act(() => result.current.change(result.current.value));
    await settle();
    expect(send).toHaveBeenCalledTimes(2);
    expect(result.current.saveState).toBe('saved');
  });
});

/** A save that waits until `answer` or `refuse` is called. */
function heldSave() {
  const held = { answer: (_saved: Saved) => {}, refuse: (_error: Error) => {} };
  send.mockImplementationOnce(
    () =>
      new Promise((resolve, reject) => {
        held.answer = resolve;
        held.refuse = reject;
      }),
  );
  return held;
}

const moved = (x: number) => ({ items: [{ ...a, x }] });
const savedItems = () => send.mock.calls.map(([save]) => save.changes.items.changed);

/** Closing or reloading the tab; true when the browser is told to ask first. */
function closeTab(): boolean {
  const event = new Event('beforeunload', { cancelable: true });
  act(() => {
    window.dispatchEvent(event);
  });
  return event.defaultPrevented;
}

/** The page goes behind another tab or app, or comes back. */
function showPage(state: 'hidden' | 'visible') {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

describe('leaving the page (ticket #527)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.mocked(notifyError).mockReset();
    queryClient = createTestQueryClient();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setDemoMode(false);
  });

  it('saves a waiting change at once, and only once', async () => {
    const { result, unmount } = setup();
    act(() => result.current.change(moved(5)));
    unmount();
    await act(async () => {});
    expect(savedItems()).toEqual([[{ ...a, x: 5 }]]);
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('sends nothing when nothing was changed, or everything is saved', async () => {
    setup().unmount();
    await settle();
    expect(send).not.toHaveBeenCalled();

    const { result, unmount } = setup();
    act(() => result.current.change(moved(5)));
    await settle();
    unmount();
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('sends what was changed during a save once that save answers', async () => {
    const first = heldSave();
    const { result, unmount } = setup();
    act(() => result.current.change(moved(5)));
    await settle();
    act(() => result.current.change(moved(9)));
    unmount();
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => first.answer({ revision: 2, ...moved(5) }));
    expect(savedItems()).toEqual([[{ ...a, x: 5 }], [{ ...a, x: 9 }]]);
    expect(send.mock.lastCall![0].baseRevision).toBe(2);
  });

  it('sends what waits for a pointer that is still down', async () => {
    const first = heldSave();
    const { result, unmount } = setup();
    act(() => result.current.change(moved(5)));
    await settle();
    act(() => result.current.change(moved(9)));
    act(() => {
      window.dispatchEvent(new Event('pointerdown'));
    });
    await act(async () => first.answer({ revision: 2, ...moved(5) }));
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    unmount();
    await act(async () => {});
    expect(savedItems()).toEqual([[{ ...a, x: 5 }], [{ ...a, x: 9 }]]);
  });

  it('saves a change made as the page goes, such as a label still being typed', async () => {
    const { result, unmount } = setup();
    const { change } = result.current;
    unmount();
    act(() => change(moved(5)));
    await act(async () => {});
    expect(savedItems()).toEqual([[{ ...a, x: 5 }]]);
  });

  it('shows the change to whoever comes back before it is saved', async () => {
    const leaving = heldSave();
    const { result, unmount } = setup(undefined, 1, queryClient);
    act(() => result.current.change(moved(5)));
    unmount();
    await act(async () => {});

    // The page opens on the stored board of before, and reads it again.
    const back = setup(undefined, 1, queryClient);
    expect(back.result.current.value).toEqual(moved(5));
    expect(back.result.current.saveState).toBe('saving');
    back.store({ items: [{ ...a }] }, 1);
    expect(back.result.current.value).toEqual(moved(5));
    await act(async () => leaving.answer({ revision: 2, ...moved(5) }));
    expect(back.result.current.value).toEqual(moved(5));
    expect(back.result.current.saveState).toBe('saved');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('shows the stored board to whoever comes back once it is saved, or with other rights', async () => {
    const { result, unmount } = setup(undefined, 1, queryClient);
    act(() => result.current.change(moved(5)));
    unmount();
    // "View as" reads through a cache of its own.
    expect(setup(undefined, 1, createTestQueryClient()).result.current.value).toEqual({ items: [a] });
    await act(async () => {});
    expect(setup(moved(7), 3, queryClient).result.current.value).toEqual(moved(7));
  });

  it('says so when the save sent on leaving fails', async () => {
    send.mockRejectedValue(new Error('boom'));
    const { result, unmount } = setup(undefined, 1, queryClient);
    act(() => result.current.change(moved(5)));
    unmount();
    await act(async () => {});
    expect(notifyError).toHaveBeenCalledExactlyOnceWith('Le ultime modifiche alla mappa non sono state salvate.');
    expect(setup(undefined, 1, queryClient).result.current.value).toEqual({ items: [a] });
  });

  it('shows the error on the page, not in a notification, to whoever is back on it', async () => {
    const leaving = heldSave();
    const { result, unmount } = setup(undefined, 1, queryClient);
    act(() => result.current.change(moved(5)));
    unmount();
    await act(async () => {});
    const back = setup(undefined, 1, queryClient);
    await act(async () => leaving.refuse(new Error('boom')));
    expect(back.result.current.saveState).toBe('error');
    expect(back.result.current.error?.message).toBe('boom');
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('tries once more on leaving after a save that failed, before or after it', async () => {
    send.mockRejectedValueOnce(new Error('boom'));
    const { result, unmount } = setup();
    act(() => result.current.change(moved(5)));
    await settle();
    expect(result.current.saveState).toBe('error');
    unmount();
    await act(async () => {});
    expect(send).toHaveBeenCalledTimes(2);

    send.mockClear();
    const first = heldSave();
    const other = setup();
    act(() => other.result.current.change(moved(5)));
    await settle();
    other.unmount();
    await act(async () => first.refuse(new Error('boom')));
    expect(send).toHaveBeenCalledTimes(2);
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('forgets the changes to a map that is deleted', async () => {
    send.mockRejectedValue(new Error('gone'));
    const { result, unmount } = setup(undefined, 1, queryClient);
    act(() => result.current.change(moved(5)));
    forgetBoard(queryClient, 'map-1');
    forgetBoard(queryClient, 'map-2');
    forgetBoard(createTestQueryClient(), 'map-1');
    unmount();
    await settle();
    expect(send).not.toHaveBeenCalled();

    // Deleted while the save sent on leaving is on its way.
    const leaving = heldSave();
    const other = setup(undefined, 1, queryClient);
    act(() => other.result.current.change(moved(5)));
    other.unmount();
    await act(async () => {});
    forgetBoard(queryClient, 'map-1');
    await act(async () => leaving.refuse(new Error('gone')));
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('has the browser ask before the tab closes with something unsaved, and saves it', async () => {
    const { result, unmount } = setup();
    expect(closeTab()).toBe(false);
    act(() => result.current.change(moved(5)));
    expect(closeTab()).toBe(true);
    await act(async () => {});
    expect(savedItems()).toEqual([[{ ...a, x: 5 }]]);
    expect(result.current.saveState).toBe('saved');
    expect(closeTab()).toBe(false);
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    unmount();
    expect(closeTab()).toBe(false);
  });

  it('asks while a save is on its way, also once the page is left', async () => {
    const first = heldSave();
    const { result, unmount } = setup();
    act(() => result.current.change(moved(5)));
    await settle();
    expect(closeTab()).toBe(true);
    unmount();
    expect(closeTab()).toBe(true);
    await act(async () => first.answer({ revision: 2, ...moved(5) }));
    expect(closeTab()).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('asks after a save that failed, and tries again', async () => {
    send.mockRejectedValueOnce(new Error('boom'));
    const { result } = setup();
    act(() => result.current.change(moved(5)));
    await settle();
    expect(closeTab()).toBe(true);
    await act(async () => {});
    expect(send).toHaveBeenCalledTimes(2);
    expect(result.current.saveState).toBe('saved');
    expect(result.current.error).toBeNull();
  });

  it('does not ask for a change taken back before it was saved', () => {
    const { result } = setup();
    act(() => result.current.change(moved(5)));
    act(() => result.current.change({ items: [{ ...a }] }));
    expect(closeTab()).toBe(false);
  });

  it('saves a waiting change as soon as the page is hidden', async () => {
    const { result } = setup();
    showPage('hidden');
    expect(result.current.saveState).toBe('idle');
    act(() => result.current.change(moved(5)));
    showPage('visible');
    expect(send).not.toHaveBeenCalled();
    showPage('hidden');
    await act(async () => {});
    expect(savedItems()).toEqual([[{ ...a, x: 5 }]]);
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('neither asks nor sends anything on leaving in the Demo, which saves nothing', async () => {
    setDemoMode(true);
    const { result, unmount } = setup();
    act(() => result.current.change(moved(5)));
    // "Exit the Demo" turns it off, then loads the page anew.
    setDemoMode(false);
    expect(closeTab()).toBe(false);
    showPage('hidden');
    unmount();
    await settle();
    expect(send).not.toHaveBeenCalled();
    expect(notifyError).not.toHaveBeenCalled();
  });

  // The map closed to Players with a change of theirs waiting (QA of PR #530).
  describe('once the viewer may no longer edit the map', () => {
    const LOST = 'Le ultime modifiche alla mappa non sono state salvate.';

    it('says once that the change is not saved, and no longer asks', async () => {
      send.mockRejectedValue(new Error('refused'));
      const { result, allow, unmount } = setup();
      act(() => result.current.change(moved(5)));
      await settle();
      // A failure that may pass, as far as the page knows.
      expect(closeTab()).toBe(true);
      await act(async () => {});
      expect(notifyError).not.toHaveBeenCalled();

      allow(false);
      expect(notifyError).toHaveBeenCalledExactlyOnceWith(LOST);
      expect(closeTab()).toBe(false);
      expect(result.current.saveState).toBe('error');

      // Tried again by hand, then left: nothing new to say.
      act(() => result.current.retry());
      unmount();
      await settle();
      expect(send).toHaveBeenCalledTimes(3);
      expect(notifyError).toHaveBeenCalledTimes(1);
    });

    it('takes a 403 for it, also when the page is not told of the lost right', async () => {
      send.mockRejectedValue(new ApiError(403, 'Not a member'));
      const { result, allow } = setup();
      act(() => result.current.change(moved(5)));
      await settle();
      expect(notifyError).toHaveBeenCalledExactlyOnceWith(LOST);
      expect(closeTab()).toBe(false);
      act(() => result.current.retry());
      await act(async () => {});
      allow(false);
      expect(notifyError).toHaveBeenCalledTimes(1);

      // The right is back: the change can be saved, so closing asks again.
      allow(true);
      expect(closeTab()).toBe(true);
      await act(async () => {});
    });

    it('still tries to save, and asks until that is refused', async () => {
      const refused = heldSave();
      const { result, allow } = setup();
      act(() => result.current.change(moved(5)));
      allow(false);
      expect(closeTab()).toBe(true);
      await act(async () => {});
      expect(savedItems()).toEqual([[{ ...a, x: 5 }]]);
      expect(notifyError).not.toHaveBeenCalled();
      await act(async () => refused.refuse(new Error('refused')));
      expect(notifyError).toHaveBeenCalledExactlyOnceWith(LOST);
      expect(closeTab()).toBe(false);
    });

    it('says nothing when the save went through, or the change was taken back', async () => {
      const { result, allow } = setup();
      act(() => result.current.change(moved(5)));
      allow(false);
      await settle();
      expect(result.current.saveState).toBe('saved');

      allow(true);
      send.mockRejectedValueOnce(new Error('refused'));
      act(() => result.current.change(moved(9)));
      act(() => void vi.advanceTimersByTime(SAVE_DELAY_MS));
      act(() => result.current.change({ items: [{ ...a, x: 5 }] }));
      await act(async () => {});
      expect(result.current.saveState).toBe('error');
      allow(false);
      expect(notifyError).not.toHaveBeenCalled();
    });

    it('keeps the change for a map opened again: asks, and saves it on a retry', async () => {
      send.mockRejectedValueOnce(new Error('refused'));
      const { result, allow } = setup();
      act(() => result.current.change(moved(5)));
      allow(false);
      await settle();
      expect(closeTab()).toBe(false);

      allow(true);
      expect(result.current.value).toEqual(moved(5));
      act(() => result.current.retry());
      expect(closeTab()).toBe(true);
      await act(async () => {});
      expect(result.current.saveState).toBe('saved');

      // A later change that is lost is told of too.
      send.mockRejectedValueOnce(new Error('refused'));
      act(() => result.current.change(moved(9)));
      allow(false);
      await settle();
      expect(notifyError).toHaveBeenCalledTimes(2);
    });
  });
});
