import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDocumentColumns } from '../../hooks/useDocumentColumns';

// One callback per observer, fired by hand as a resize would.
let callbacks: (() => void)[] = [];
class ResizeObserverMock {
  private readonly callback: () => void;
  constructor(callback: () => void) {
    this.callback = callback;
    callbacks.push(callback);
  }
  observe() {}
  disconnect() {
    callbacks = callbacks.filter((callback) => callback !== this.callback);
  }
}

function sized(element: HTMLElement, size: () => { width?: number; height?: number; top?: number }) {
  element.getBoundingClientRect = () => ({ width: 0, height: 0, top: 0, ...size() }) as DOMRect;
  return element;
}

let width = 1600;
let asideHeight = 300;
let textHeight = 1000;
const body = sized(document.createElement('div'), () => ({ width }));
const aside = sized(document.createElement('div'), () => ({ height: asideHeight }));
const text = sized(document.createElement('div'), () => ({ height: textHeight }));
text.innerHTML = '<div class="note-item"></div><div class="note-item"></div>';
const [noteA, noteB] = Array.from(text.querySelectorAll<HTMLElement>('.note-item'));
sized(noteA, () => ({ top: 100 }));
sized(noteB, () => ({ top: 650 }));

const refs = { body: { current: body }, text: { current: text }, aside: { current: aside } };

function render(enabled = true, content: unknown = 'doc') {
  return renderHook(
    ({ on, value }) => useDocumentColumns(on, refs.body, refs.text, refs.aside, value),
    { initialProps: { on: enabled, value: content } },
  );
}

const resize = () => act(() => callbacks.forEach((callback) => callback()));

beforeEach(() => {
  callbacks = [];
  width = 1600;
  asideHeight = 300;
  textHeight = 1000;
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('useDocumentColumns (ticket 86)', () => {
  it('splits a wide Document where the columns even out', () => {
    const { result } = render();
    resize();

    expect(result.current).toEqual({ columns: true, split: { index: 1, block: 0 } });
  });

  it('stays in one column when narrow, and measures again when it widens', () => {
    width = 900;
    const { result } = render();
    resize();
    expect(result.current).toEqual({ columns: false, split: null });

    width = 1600;
    resize();
    expect(result.current.split).toEqual({ index: 1, block: 0 });
  });

  it('ignores a resize that changes nothing, and measures again for taller images', () => {
    const { result } = render();
    resize();
    resize();
    expect(result.current.split).toEqual({ index: 1, block: 0 });

    asideHeight = 2000;
    resize();
    expect(result.current.split).toBeNull();
  });

  it('measures again when the text itself changes height, not for its own split', () => {
    const { result } = render();
    resize();
    resize();
    expect(result.current.split).toEqual({ index: 1, block: 0 });

    // A web font or an image in a Note: the text grows, the split moves.
    textHeight = 400;
    resize();
    expect(result.current.split).toBeNull();
  });

  it('measures again for new content', () => {
    const { result, rerender } = render();
    resize();
    rerender({ on: true, value: 'other' });

    expect(result.current.split).toEqual({ index: 1, block: 0 });
  });

  it('does nothing when off, or before its elements exist', () => {
    const { result } = render(false);
    expect(callbacks).toHaveLength(0);
    expect(result.current).toEqual({ columns: false, split: null });

    const missing = { current: null };
    renderHook(() => useDocumentColumns(true, missing, refs.text, refs.aside, 'doc'));
    expect(callbacks).toHaveLength(0);
  });
});
