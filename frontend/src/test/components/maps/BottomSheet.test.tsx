import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BottomSheet, type BottomSheetProps } from '../../../components/maps/BottomSheet';
import { renderWithProviders } from '../../utils';

function render(props: Partial<BottomSheetProps> = {}, header = true) {
  const result = renderWithProviders(
    <>
      {header && <header />}
      <BottomSheet size="half" {...props}>
        <p>Contenuto</p>
      </BottomSheet>
    </>,
  );
  const sheet = document.querySelector<HTMLElement>('[data-bottom-sheet]')!;
  return { ...result, sheet, user: userEvent.setup() };
}

/** jsdom lays nothing out: the sheet measures what the test says. */
function measures(element: Element, height: number) {
  element.getBoundingClientRect = () => ({ height, bottom: height }) as DOMRect;
}

// The whole screen with no header above; jsdom writes the sum its own way.
const FULL = /^calc\(100dvh [-+] 0px\)$/;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('BottomSheet (ticket #544)', () => {
  it('opens as tall as its content, half the screen at most, or at a fixed share of it', () => {
    const { sheet, unmount } = render({ size: 'content' });
    expect(sheet.style.maxHeight).toBe('50dvh');
    expect(sheet.style.height).toBe('');
    expect(sheet.style.zIndex).toBe('150');
    expect(screen.getByText('Contenuto')).toBeInTheDocument();
    // Not a dialog unless it is named as one, and with no button on a handle that does nothing.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    unmount();
    expect(render({ size: 'half' }).sheet.style.height).toBe('50dvh');
  });

  it('is a named dialog for the places list, three quarters high, over the other sheet', () => {
    const { sheet } = render({ size: 'tall', dialogLabel: 'Luoghi', zIndex: 160, flush: true });
    expect(screen.getByRole('dialog', { name: 'Luoghi' })).toBe(sheet);
    expect(sheet.style.height).toBe('75dvh');
    expect(sheet.style.zIndex).toBe('160');
  });

  it('grows to the whole screen under the header when its handle is pressed, and back', async () => {
    const { sheet, user } = render({ expandable: true });
    measures(document.querySelector('header')!, 56);
    const handle = screen.getByRole('button', { name: 'Ingrandisci il pannello' });
    expect(handle).toHaveAttribute('aria-expanded', 'false');
    await user.click(handle);
    expect(sheet.style.height).toBe('calc(100dvh - 56px)');
    const smaller = screen.getByRole('button', { name: 'Riduci il pannello' });
    expect(smaller).toHaveAttribute('aria-expanded', 'true');
    // By keyboard too.
    smaller.focus();
    await user.keyboard('{Enter}');
    expect(sheet.style.height).toBe('50dvh');
  });

  it('follows the handle while dragged, and stays expanded when left near the top', () => {
    // No header in the way here (a map's full screen).
    const { sheet } = render({ expandable: true }, false);
    measures(sheet, 384);
    const handle = screen.getByRole('button', { name: 'Ingrandisci il pannello' });
    // A move with no press, and a press that barely moves, change nothing.
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 100 });
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 384 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 382 });
    expect(sheet.style.height).toBe('50dvh');
    // jsdom's window is 768 px tall.
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 184 });
    expect(sheet.style.height).toBe('584px');
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: -400 });
    expect(sheet.style.height).toBe('768px');
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(sheet.style.height).toMatch(FULL);
    // The click that ends the drag is not a tap on the handle.
    fireEvent.click(handle);
    expect(sheet.style.height).toMatch(FULL);
    fireEvent.click(handle);
    expect(sheet.style.height).toBe('50dvh');
  });

  // QA L1: a touch drag ends with no click, and the next tap on the handle was taken for it.
  it('toggles on the first tap after a drag by touch, which no click follows', () => {
    vi.useFakeTimers();
    const { sheet } = render({ expandable: true }, false);
    measures(sheet, 384);
    const handle = screen.getByRole('button', { name: 'Ingrandisci il pannello' });
    const dragUp = () => {
      fireEvent.pointerDown(handle, { pointerId: 1, clientY: 384 });
      fireEvent.pointerMove(handle, { pointerId: 1, clientY: 0 });
      fireEvent.pointerUp(handle, { pointerId: 1 });
    };
    dragUp();
    expect(sheet.style.height).toMatch(FULL);
    // A tap: a press and a release in place, then its click.
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 20 });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    fireEvent.click(handle);
    expect(sheet.style.height).toBe('50dvh');
    // Enter and Space click with no press before: after a drag by touch they toggle too.
    dragUp();
    vi.runAllTimers();
    fireEvent.click(handle);
    expect(sheet.style.height).toBe('50dvh');
    vi.useRealTimers();
  });

  it('goes back to its size when left low, and never shorter than its handle and a line', () => {
    const { sheet } = render({ expandable: true });
    measures(sheet, 384);
    const handle = screen.getByRole('button', { name: 'Ingrandisci il pannello' });
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 384 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 760 });
    expect(sheet.style.height).toBe('120px');
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(sheet.style.height).toBe('50dvh');
    // A release with no drag, and a cancelled drag, leave it as it is.
    fireEvent.pointerUp(handle, { pointerId: 1 });
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 384 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 100 });
    fireEvent.pointerCancel(handle, { pointerId: 1 });
    expect(sheet.style.height).toBe('50dvh');
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 50 });
    expect(sheet.style.height).toBe('50dvh');
  });

  it('tells its height as it changes, and 0 when it goes', () => {
    const observed: ResizeObserverCallback[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          observed.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    const onHeight = vi.fn();
    const { sheet, unmount } = render({ onHeight });
    expect(onHeight).toHaveBeenLastCalledWith(0);
    expect(onHeight).toHaveBeenCalledTimes(1);
    measures(sheet, 406);
    observed.forEach((callback) => callback([], {} as ResizeObserver));
    expect(onHeight).toHaveBeenLastCalledWith(406);
    unmount();
    expect(onHeight).toHaveBeenLastCalledWith(0);
  });
});
