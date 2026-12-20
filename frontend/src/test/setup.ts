import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import i18n from '../i18n';
import { NEAR_SCREEN_MARGIN } from '../hooks/useNearScreen';

// jsdom implements none of these, and Mantine's primitives (Modal, Select,
// Carousel, anything responsive) call them during a normal render.
class ObserverStub {
  observe(_target?: Element) {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

globalThis.ResizeObserver ??= ObserverStub;

// Embla, behind Mantine's Carousel, sets one up on mount and gets no entries.
// `useNearScreen` (spec 81) gets one at once: everything is on screen in a
// test, so card images render as before. A test that needs otherwise stubs
// IntersectionObserver itself.
class IntersectionObserverStub extends ObserverStub {
  private readonly callback: IntersectionObserverCallback;
  private readonly options?: IntersectionObserverInit;

  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    super();
    this.callback = callback;
    this.options = options;
  }

  observe(target: Element) {
    if (this.options?.rootMargin !== NEAR_SCREEN_MARGIN) return;
    const entry = { isIntersecting: true, target, boundingClientRect: { top: 0, bottom: 1 } };
    this.callback([entry as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}
globalThis.IntersectionObserver ??= IntersectionObserverStub as unknown as typeof IntersectionObserver;

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }),
});

// Pointer capture is used by Mantine's Combobox/Select and by the map and
// split-view drags. Always a no-op here: since 31.3 jsdom implements it and
// throws NotFoundError for any pointer but the mouse (id 1), because
// synthetic events never make a touch pointer "active". A browser captures
// the pointer of its own pointerdown, which is always active.
Element.prototype.hasPointerCapture = () => false;
Element.prototype.setPointerCapture = () => {};
Element.prototype.releasePointerCapture = () => {};
Element.prototype.scrollIntoView ??= () => {};

// Mantine's autosize Textarea re-measures when webfonts finish loading;
// jsdom has no FontFaceSet at all.
if (!document.fonts) {
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { addEventListener() {}, removeEventListener() {}, ready: Promise.resolve() },
  });
}

// `URL.createObjectURL` backs every image preview in the app. The
// environment does provide one, but it throws on a File built inside a test
// ("Cannot read properties of undefined (reading '_buffer')"), so this
// replaces it outright rather than filling a gap. A real blob: URL would
// mean nothing here; the previews only need a stable, unique string.
let objectUrlCount = 0;
globalThis.URL.createObjectURL = () => `blob:preview-${++objectUrlCount}`;
globalThis.URL.revokeObjectURL = () => {};

// The suite asserts the Italian strings, the app's original language, so
// every test starts in Italian whatever language jsdom reports or an earlier
// test switched to. A test that checks English switches explicitly.
beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage('it');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
