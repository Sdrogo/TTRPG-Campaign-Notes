import { useState } from 'react';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GeographicBoard, type GeographicBoardProps } from '../../../components/maps/GeographicBoard';
import { toGeoMapDetail, type RawGeoMapDetail } from '../../../lib/geoMaps';
import type { Document } from '../../../types/document';
import type { GeoBoard } from '../../../types/geoMap';
import { rawGeoMapDetail } from '../../fixtures';
import { renderWithProviders } from '../../utils';

// The places list on the board (ticket #544). The list itself is in
// `GeoPlacesList.test.tsx`, its rows in `lib/geoPlaces.test.ts`.

const map = toGeoMapDetail(rawGeoMapDetail() as unknown as RawGeoMapDetail);
const initial: GeoBoard = { areas: map.areas, pins: map.pins, links: map.links };
// The Document of `area-1` with a second area, far from the first.
const twoAreas: GeoBoard = {
  ...initial,
  areas: [
    ...initial.areas,
    {
      ...initial.areas[0],
      id: 'area-3',
      points: [
        [1500, 900],
        [1900, 900],
        [1900, 1300],
      ],
    },
  ],
};
const tags = [{ id: 'tag-1', name: 'Camarilla', category: null, mainPosition: null }];

type HarnessProps = Partial<GeographicBoardProps> & { full?: boolean };

function Harness({ board = initial, full, ...props }: HarnessProps) {
  const [current, setCurrent] = useState(board);
  const [on, setOn] = useState(full ?? false);
  return (
    <GeographicBoard
      roomId="room-1"
      mapId="map-1"
      planeWidth={2000}
      planeHeight={1400}
      backgroundUrl={null}
      editable={false}
      isMaster
      documents={[] as Document[]}
      tags={tags}
      fullScreen={full === undefined ? undefined : { on, onToggle: () => setOn((value) => !value), name: 'Tokyo di notte' }}
      {...props}
      board={current}
      onChange={setCurrent}
    />
  );
}

function render(props: HarnessProps = {}) {
  const result = renderWithProviders(<Harness {...props} />);
  return { user: userEvent.setup(), ...result };
}

function board() {
  return screen.getByRole('application', { name: 'Mappa geografica' });
}

// jsdom lays nothing out: the canvas is the fallback 800 × 600, where the
// whole plane (2000 × 1400) shows at 0.388, shifted by (12, 28.4).
function expectView(x: number, y: number, k: number) {
  const [, ...shown] = /^translate\((\S+) (\S+)\) scale\((\S+)\)$/.exec(board().querySelector('g')!.getAttribute('transform')!)!;
  [x, y, k].forEach((value, index) => expect(Number(shown[index])).toBeCloseTo(value, 6));
}

/** Reports a size for the board's canvas, as the browser would. */
function watchSize() {
  const observers: { callback: ResizeObserverCallback; targets: Element[] }[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      entry: { callback: ResizeObserverCallback; targets: Element[] };
      constructor(callback: ResizeObserverCallback) {
        this.entry = { callback, targets: [] };
        observers.push(this.entry);
      }
      observe(target: Element) {
        this.entry.targets.push(target);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  return (width: number, height: number) =>
    act(() =>
      observers
        .filter((observer) => observer.targets.includes(board().parentElement!))
        .forEach((observer) =>
          observer.callback([{ contentRect: { width, height } } as ResizeObserverEntry], {} as ResizeObserver),
        ),
    );
}

const luoghi = () => screen.getByRole('button', { name: 'Luoghi' });
const docked = () => screen.queryByRole('region', { name: 'Luoghi' });
const popover = () => screen.queryByRole('dialog', { name: 'Luoghi' });
const rows = () => screen.getAllByRole('option').map((row) => row.textContent);
const row = (name: RegExp) => screen.getByRole('option', { name });
const search = () => screen.getByRole('textbox', { name: 'Cerca un luogo' });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GeographicBoard: the places list on a wide board (ticket #544)', () => {
  it('is closed on opening, and docks left of the canvas from "Luoghi" (AC1)', async () => {
    const { user } = render({ board: twoAreas });
    expect(docked()).not.toBeInTheDocument();
    expect(luoghi()).toHaveAttribute('aria-pressed', 'false');
    const wrapper = board().parentElement!.parentElement!;
    expect(wrapper.style.gridTemplateColumns).toBe('minmax(0px, 1fr)');

    await user.click(luoghi());
    expect(luoghi()).toHaveAttribute('aria-pressed', 'true');
    // Beside the canvas, not over it: a column of its own, so both fits use what is left.
    expect(wrapper.style.gridTemplateColumns).toBe('312px minmax(0px, 1fr)');
    expect(docked()!.parentElement).toBe(wrapper);
    expect(popover()).not.toBeInTheDocument();
    // Every area and place once, a Document with two areas too.
    expect(rows()).toEqual(['Il boscoSacroArea', 'IncrocioIl cuore2 aree', 'Shibuya 109Luogo', 'Shibuya SkyDocumento']);
    expect(search()).toHaveFocus();

    await user.click(luoghi());
    expect(docked()).not.toBeInTheDocument();
    await user.click(luoghi());
    await user.click(within(docked()!).getByRole('button', { name: 'Chiudi' }));
    expect(docked()).not.toBeInTheDocument();
    expect(luoghi()).toHaveAttribute('aria-pressed', 'false');
  });

  it("centres the map on a chosen Document's place, opens it as a click would, and stays open (AC2)", async () => {
    const onSelectDocument = vi.fn();
    const onSelectPlace = vi.fn();
    const { user } = render({ onSelectDocument, onSelectPlace });
    expectView(12, 28.4, 0.388);
    await user.click(luoghi());
    await user.click(row(/Shibuya Sky/));
    // The pin at (300, 250) in the middle of the 800 × 600 canvas, at the same zoom.
    expectView(400 - 300 * 0.388, 300 - 250 * 0.388, 0.388);
    expect(onSelectDocument).toHaveBeenCalledWith('doc-2');
    expect(onSelectPlace).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Shibuya Sky' })).toHaveAttribute('aria-pressed', 'true');
    // The docked list stays, with the chosen place's row marked.
    expect(docked()).toBeInTheDocument();
    expect(row(/Shibuya Sky/)).toHaveAttribute('aria-selected', 'true');
    expect(row(/Il bosco/)).toHaveAttribute('aria-selected', 'false');
  });

  it('opens a plain place in the pane, centred on an area (AC2)', async () => {
    const onSelectDocument = vi.fn();
    const onSelectPlace = vi.fn();
    const { user } = render({ onSelectDocument, onSelectPlace });
    await user.click(luoghi());
    await user.click(row(/Il bosco/));
    // The area spans 1000-1400 × 100-500: its middle in the middle, and it fits at this zoom.
    expectView(400 - 1200 * 0.388, 300 - 300 * 0.388, 0.388);
    expect(onSelectPlace).toHaveBeenCalledWith({ kind: 'area', id: 'area-2' });
    expect(onSelectDocument).not.toHaveBeenCalled();
  });

  it("zooms out so all the areas of a Document fit (AC2)", async () => {
    const onSelectDocument = vi.fn();
    const { user } = render({ board: twoAreas, onSelectDocument });
    await user.click(screen.getByRole('button', { name: 'Ingrandisci' }));
    await user.click(screen.getByRole('button', { name: 'Ingrandisci' }));
    await user.click(luoghi());
    await user.click(row(/Incrocio/));
    // 100-1900 × 100-1300 in 800 × 600 with 24 px around: the width decides.
    const k = 752 / 1800;
    expectView(400 - 1000 * k, 300 - 700 * k, k);
    expect(onSelectDocument).toHaveBeenCalledWith('doc-1');
    // Its first area is the one selected, and the row stands for both.
    expect(row(/Incrocio/)).toHaveAttribute('aria-selected', 'true');
  });

  it('shows the place on its card where there is no pane', async () => {
    const { user } = render();
    await user.click(luoghi());
    await user.click(row(/Shibuya 109/));
    expect(screen.getByText('Il cilindro argentato.')).toBeInTheDocument();
  });

  it('selects the place while editing, putting a drawing tool away first', async () => {
    const onSelectPlace = vi.fn();
    const { user } = render({ editable: true, onSelectPlace });
    await user.click(screen.getByRole('button', { name: 'Modifica la mappa' }));
    await user.click(screen.getByRole('radio', { name: 'Luogo' }));
    await user.click(luoghi());
    await user.click(row(/Shibuya 109/));
    expect(screen.getByRole('radio', { name: 'Seleziona' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Shibuya 109' })).toHaveAttribute('aria-pressed', 'true');
    // Editing, a plain place is on its card, not in the pane.
    expect(onSelectPlace).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Modifica' })).toBeInTheDocument();
  });

  // VR-07: the list has what the board response has for this viewer, and nothing else.
  it("holds only what the viewer's board holds (AC3)", async () => {
    const forPlayer: GeoBoard = {
      areas: initial.areas.filter((area) => area.id !== 'area-1'),
      pins: initial.pins.filter((pin) => !pin.masterOnly),
      links: [],
    };
    const { user } = render({ board: forPlayer, isMaster: false });
    await user.click(luoghi());
    expect(rows()).toEqual(['Il boscoSacroArea', 'Shibuya SkyDocumento']);
    expect(screen.queryByText('Shibuya 109')).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Visibile solo ai Master' })).not.toBeInTheDocument();
  });

  it('lists only what the Tag filter leaves lit, counted against the whole map (AC4)', async () => {
    const { user } = render();
    await user.click(luoghi());
    expect(rows()).toHaveLength(4);
    await user.click(screen.getByRole('combobox', { name: 'Filtra per Tag' }));
    await user.click(await screen.findByRole('option', { name: 'Camarilla' }));
    expect(within(docked()!).getAllByRole('option').map((option) => option.textContent)).toEqual(['IncrocioIl cuoreArea']);
    expect(within(docked()!).getByText('1 di 4')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Togli il filtro'));
    expect(within(docked()!).getAllByRole('option')).toHaveLength(4);
  });

  it('gives the focus back to the map on Escape, and stays open (AC9)', async () => {
    const { user } = render();
    await user.click(luoghi());
    await user.keyboard('{Escape}');
    expect(board()).toHaveFocus();
    expect(docked()).toBeInTheDocument();
  });

  it('keeps full screen when Escape is pressed in the docked list', async () => {
    const { user } = render({ full: true });
    await user.click(luoghi());
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Esci da schermo intero' })).toBeInTheDocument();
    expect(board()).toHaveFocus();
    // From the map, Escape leaves full screen as before.
    fireEvent.keyDown(board(), { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Schermo intero' })).toBeInTheDocument();
  });

  it("has no list on a Document's small map", () => {
    render({ narrowToolbar: true });
    expect(screen.queryByRole('button', { name: 'Luoghi' })).not.toBeInTheDocument();
  });
});

describe('GeographicBoard: the places list on a narrow board (ticket #544)', () => {
  it('is a popover over the canvas, which a choice closes', async () => {
    const report = watchSize();
    const onSelectPlace = vi.fn();
    const { user } = render({ onSelectPlace });
    report(600, 500);
    await user.click(luoghi());
    expect(docked()).not.toBeInTheDocument();
    expect(popover()!.parentElement).toBe(board().parentElement);
    expect(luoghi()).toHaveAttribute('aria-pressed', 'true');
    await user.click(row(/Shibuya 109/));
    expect(onSelectPlace).toHaveBeenCalledWith({ kind: 'pin', id: 'pin-2' });
    expect(popover()).not.toBeInTheDocument();
    expect(luoghi()).toHaveAttribute('aria-pressed', 'false');
    // In the middle of the 600 × 500 canvas, at the zoom that showed the whole plane there.
    const k = 576 / 2000;
    expectView(300 - 800 * k, 250 - 700 * k, k);
    // "Luoghi" opens it again.
    await user.click(luoghi());
    expect(popover()).toBeInTheDocument();
  });

  it('closes on Escape, the focus back on the map, without leaving full screen (AC9)', async () => {
    const report = watchSize();
    const { user } = render({ full: true });
    report(600, 500);
    await user.click(luoghi());
    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(popover()).not.toBeInTheDocument();
    expect(board()).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Esci da schermo intero' })).toBeInTheDocument();
    await user.click(luoghi());
    await user.click(within(popover()!).getByRole('button', { name: 'Chiudi' }));
    expect(popover()).not.toBeInTheDocument();
  });

  // The split pane a choice opens makes a wide board narrow: the docked list
  // gives way to the map, and is back when the pane closes.
  it('steps aside when a choice narrows the board, and is back docked when it is wide again', async () => {
    const report = watchSize();
    const { user } = render({ onSelectPlace: vi.fn() });
    report(1300, 600);
    await user.click(luoghi());
    await user.click(row(/Shibuya 109/));
    expect(docked()).toBeInTheDocument();
    report(650, 600);
    expect(docked()).not.toBeInTheDocument();
    expect(popover()).not.toBeInTheDocument();
    expect(luoghi()).toHaveAttribute('aria-pressed', 'false');
    report(1300, 600);
    expect(docked()).toBeInTheDocument();
  });
});

describe('GeographicBoard: places on a phone (ticket #544)', () => {
  const sheet = () => document.querySelector<HTMLElement>('[data-bottom-sheet]');

  it('lists the places in a sheet, which a choice closes, bringing the place closer from the whole plane (AC2)', async () => {
    const onSelectDocument = vi.fn();
    const { user } = render({ phone: true, onSelectDocument });
    expect(sheet()).toBeNull();
    await user.click(luoghi());
    expect(popover()).toBe(sheet());
    expect(sheet()!.style.height).toBe('75dvh');
    expect(rows()).toHaveLength(4);
    await user.click(row(/Shibuya Sky/));
    expect(sheet()).toBeNull();
    expect(onSelectDocument).toHaveBeenCalledWith('doc-2');
    // Twice the whole-plane zoom, the pin in the middle of the canvas.
    expectView(400 - 300 * 0.776, 300 - 250 * 0.776, 0.776);
    // Once the view has moved, another choice keeps the zoom.
    await user.click(luoghi());
    await user.click(row(/Shibuya 109/));
    expectView(400 - 800 * 0.776, 300 - 700 * 0.776, 0.776);
  });

  it('closes the sheet on Escape', async () => {
    const { user } = render({ phone: true });
    await user.click(luoghi());
    await user.keyboard('{Escape}');
    expect(sheet()).toBeNull();
    expect(board()).toHaveFocus();
  });

  // jsdom's window is 768 px tall and the canvas starts at its top: a sheet
  // 300 px tall leaves the canvas its upper 468 px.
  it('moves a tapped place above the sheet that opens for it, closer from the whole plane (AC6)', () => {
    const { rerender } = render({ phone: true, paneItem: null });
    expectView(12, 28.4, 0.388);
    // The place is in the pane before the sheet has a height: nothing moves yet.
    rerender(<Harness phone paneItem={{ kind: 'pin', id: 'pin-2' }} />);
    expectView(12, 28.4, 0.388);
    rerender(<Harness phone paneItem={{ kind: 'pin', id: 'pin-2' }} sheetHeight={300} />);
    expectView(400 - 800 * 0.776, 234 - 700 * 0.776, 0.776);
    // A taller sheet: the place moves up with what is left, at the same zoom.
    rerender(<Harness phone paneItem={{ kind: 'pin', id: 'pin-2' }} sheetHeight={400} />);
    expectView(400 - 800 * 0.776, 184 - 700 * 0.776, 0.776);
    // Dragged to the top it leaves no room: the map stays.
    rerender(<Harness phone paneItem={{ kind: 'pin', id: 'pin-2' }} sheetHeight={700} />);
    expectView(400 - 800 * 0.776, 184 - 700 * 0.776, 0.776);
    // Another place in the same sheet.
    rerender(<Harness phone paneItem={{ kind: 'pin', id: 'pin-1' }} sheetHeight={400} />);
    expectView(400 - 300 * 0.776, 184 - 250 * 0.776, 0.776);
    // Closing the sheet keeps the view.
    rerender(<Harness phone paneItem={null} sheetHeight={0} />);
    expectView(400 - 300 * 0.776, 184 - 250 * 0.776, 0.776);
  });

  it("shows all the areas of a tapped Document above the sheet", () => {
    const { rerender } = render({ phone: true, board: twoAreas, paneItem: null });
    rerender(<Harness phone board={twoAreas} paneItem={{ kind: 'area', id: 'area-1' }} sheetHeight={300} />);
    // 1800 × 1200 in 800 × 468 with 24 px around: the height decides.
    const k = 420 / 1200;
    expectView(400 - 1000 * k, 234 - 700 * k, k);
  });

  it('centres a place chosen from the list above a sheet already open', async () => {
    const onSelectPlace = vi.fn();
    const { user } = render({ phone: true, paneItem: { kind: 'pin', id: 'pin-2' }, sheetHeight: 300, onSelectPlace });
    expectView(400 - 800 * 0.776, 234 - 700 * 0.776, 0.776);
    await user.click(luoghi());
    await user.click(row(/Il bosco/));
    expectView(400 - 1200 * 0.776, 234 - 300 * 0.776, 0.776);
    expect(onSelectPlace).toHaveBeenCalledWith({ kind: 'area', id: 'area-2' });
  });

  it('keeps the place above the sheet when the canvas changes size (full screen)', () => {
    const report = watchSize();
    render({ phone: true, paneItem: { kind: 'pin', id: 'pin-2' }, sheetHeight: 300 });
    expectView(400 - 800 * 0.776, 234 - 700 * 0.776, 0.776);
    // 375 × 700: above the sheet the canvas keeps 468 px.
    report(375, 700);
    expectView(187.5 - 800 * 0.776, 234 - 700 * 0.776, 0.776);
  });

  it('leaves the map alone for a place that is not on it', () => {
    const { rerender } = render({ phone: true, paneItem: null });
    rerender(<Harness phone paneItem={{ kind: 'pin', id: 'pin-9' }} sheetHeight={300} />);
    expectView(12, 28.4, 0.388);
  });

  it("goes by the pane's place while a link is what is selected", async () => {
    const { user, rerender } = render({ editable: true, paneItem: null });
    await user.click(screen.getByRole('button', { name: 'Modifica la mappa' }));
    await user.click(screen.getByRole('button', { name: 'Collegamento da Shibuya Sky a Shibuya 109' }));
    await screen.findByRole('dialog');
    rerender(<Harness editable paneItem={{ kind: 'pin', id: 'pin-2' }} sheetHeight={300} />);
    expectView(400 - 800 * 0.776, 234 - 700 * 0.776, 0.776);
  });
});
