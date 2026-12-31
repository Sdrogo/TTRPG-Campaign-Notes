import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../utils';
import { SplitView } from '../../../components/layout/SplitView';
import { SPLIT_STORAGE_KEY } from '../../../lib/splitView';

describe('SplitView (spec 37 Decision 3)', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      width: 1000,
    } as DOMRect);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it('starts at half and moves with the arrow keys, remembering the width', () => {
    renderWithProviders(<SplitView left={<p>Mappa</p>} right={<p>Thorn</p>} />);
    const divider = screen.getByRole('separator', { name: 'Ridimensiona i pannelli' });
    expect(divider).toHaveAttribute('aria-valuenow', '50');
    fireEvent.keyDown(divider, { key: 'ArrowRight' });
    expect(divider).toHaveAttribute('aria-valuenow', '55');
    fireEvent.keyDown(divider, { key: 'ArrowLeft' });
    fireEvent.keyDown(divider, { key: 'ArrowLeft' });
    expect(divider).toHaveAttribute('aria-valuenow', '45');
    fireEvent.keyDown(divider, { key: 'Enter' });
    expect(divider).toHaveAttribute('aria-valuenow', '45');
    expect(window.localStorage.getItem(SPLIT_STORAGE_KEY)).toBe('0.45');
    expect(screen.getByText('Mappa')).toBeInTheDocument();
    expect(screen.getByText('Thorn')).toBeInTheDocument();
  });

  it('bounds the right pane to the left one with fitRight, so a map page never scrolls', () => {
    renderWithProviders(<SplitView fitRight left={<p>Mappa</p>} right={<p>Thorn</p>} />);
    const holder = screen.getByText('Thorn').parentElement!;
    expect(holder.style.position).toBe('absolute');
    expect(holder.style.getPropertyValue('--split-pane-max-height')).toBe('100%');
    expect(holder.parentElement!.style.position).toBe('relative');
  });

  // Ticket #542: a map's full screen.
  it('covers the window with both panes when asked to, the same elements as before', () => {
    const { rerender } = renderWithProviders(<SplitView fitRight left={<p>Mappa</p>} right={<p>Thorn</p>} />);
    const layer = screen.getByRole('separator').parentElement!;
    const left = screen.getByText('Mappa');
    expect(layer.style.position).toBe('');
    rerender(<SplitView fitRight cover left={<p>Mappa</p>} right={<p>Thorn</p>} />);
    expect(screen.getByText('Mappa')).toBe(left);
    expect(layer.style.position).toBe('fixed');
    expect(layer.style.inset).toBe('0px');
    // Under the phone's lower pane (150) and Mantine's dialogs (200).
    expect(Number(layer.style.zIndex)).toBeLessThan(150);
    // The pane keeps clear of the window's edges.
    expect(screen.getByText('Thorn').parentElement!.style.paddingTop).not.toBe('');
  });

  // Ticket 84 Decision 4: open without fitRight, each half scrolls on its own and the window stays put.
  it('fills the screen below its top and lets each half scroll on its own', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 120, width: 1000 } as DOMRect);
    const scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
    vi.stubGlobal('scrollY', 300);
    renderWithProviders(<SplitView left={<p>Mappa</p>} right={<p>Thorn</p>} />);
    const holder = screen.getByText('Thorn').parentElement!;
    const split = holder.parentElement!;
    const left = screen.getByText('Mappa').parentElement!;

    expect(holder.style.position).toBe('');
    expect(holder.style.getPropertyValue('--split-pane-max-height')).toBe('100%');
    expect(split).toHaveClass('split-view-independent');
    expect(split.style.height).toBe('calc(100dvh - 120px - var(--mantine-spacing-md))');
    expect(left).toHaveClass('split-pane-scroll');
    // The page's scroll moves into the left half.
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(left.scrollTop).toBe(300);
  });

  it('measures again when the window is resized', () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 120, width: 1000 } as DOMRect);
    vi.stubGlobal('scrollTo', vi.fn());
    renderWithProviders(<SplitView left={<p>Mappa</p>} right={<p>Thorn</p>} />);
    rect.mockReturnValue({ left: 0, top: 80, width: 1000 } as DOMRect);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(screen.getByText('Thorn').parentElement!.parentElement!.style.height).toBe(
      'calc(100dvh - 80px - var(--mantine-spacing-md))',
    );
  });

  it('gives the scroll of the left half back to the page on closing', () => {
    const scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => callback());
    const { rerender } = renderWithProviders(<SplitView left={<p>Mappa</p>} right={<p>Thorn</p>} />);
    const left = screen.getByText('Mappa').parentElement!;
    left.scrollTop = 640;

    rerender(<SplitView left={<p>Mappa</p>} />);

    expect(scrollTo).toHaveBeenLastCalledWith(0, 640);
    expect(left).not.toHaveClass('split-pane-scroll');
    expect(left.parentElement!.style.height).toBe('');
  });

  it('leaves the page alone while closed', () => {
    const scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
    renderWithProviders(<SplitView left={<p>Mappa</p>} />);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(screen.getByText('Mappa').parentElement!.parentElement).not.toHaveClass('split-view-independent');
  });

  it('fits a width remembered on a wider screen, without forgetting it', () => {
    window.localStorage.setItem(SPLIT_STORAGE_KEY, '0.9');
    renderWithProviders(<SplitView left={<p>Mappa</p>} right={<p>Thorn</p>} />);
    expect(screen.getByRole('separator')).toHaveAttribute('aria-valuenow', '68');
    expect(window.localStorage.getItem(SPLIT_STORAGE_KEY)).toBe('0.9');
  });

  it('fits the panes while the window is narrower, and gives the choice back when it widens', () => {
    let resized = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    window.localStorage.setItem(SPLIT_STORAGE_KEY, '0.65');
    const { unmount } = renderWithProviders(<SplitView left={<p>Mappa</p>} right={<p>Thorn</p>} />);
    const divider = screen.getByRole('separator');
    expect(divider).toHaveAttribute('aria-valuenow', '65');

    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockReturnValue({ left: 0, width: 800 } as DOMRect);
    act(() => resized());
    expect(divider).toHaveAttribute('aria-valuenow', '60');

    // Wide again: the choice comes back.
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockReturnValue({ left: 0, width: 1000 } as DOMRect);
    act(() => resized());
    expect(divider).toHaveAttribute('aria-valuenow', '65');
    unmount();
  });

  it('follows the pointer while dragged, within the panes minimum width', () => {
    // jsdom has no PointerEvent, so the coordinates would be dropped.
    class FakePointerEvent extends MouseEvent {
      pointerId: number;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
      }
    }
    vi.stubGlobal('PointerEvent', FakePointerEvent);
    let captured = false;
    vi.spyOn(Element.prototype, 'setPointerCapture').mockImplementation(() => {
      captured = true;
    });
    vi.spyOn(Element.prototype, 'hasPointerCapture').mockImplementation(() => captured);
    renderWithProviders(<SplitView left={<p>Mappa</p>} right={<p>Thorn</p>} />);
    const divider = screen.getByRole('separator');

    // Moving without having grabbed it does nothing.
    fireEvent.pointerMove(divider, { clientX: 700, pointerId: 1 });
    expect(divider).toHaveAttribute('aria-valuenow', '50');

    fireEvent.pointerDown(divider, { clientX: 500, pointerId: 1 });
    fireEvent.pointerMove(divider, { clientX: 600, pointerId: 1 });
    expect(divider).toHaveAttribute('aria-valuenow', '60');
    fireEvent.pointerMove(divider, { clientX: 950, pointerId: 1 });
    expect(divider).toHaveAttribute('aria-valuenow', '68');
  });
});
