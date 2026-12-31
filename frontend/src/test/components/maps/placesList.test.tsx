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

  // QA L2: the list steps aside for the pane, and the focus fell to the page.
  it("gives the focus to the chosen place's marker, or to the map for an area", async () => {
    const { user } = render({ onSelectPlace: vi.fn(), onSelectDocument: vi.fn() });
    await user.click(luoghi());
    // An area has no marker of its own.
    await user.click(row(/Il bosco/));
    expect(board()).toHaveFocus();
    await user.click(search());
    await user.keyboard('109{Enter}');
    expect(within(board()).getByRole('button', { name: 'Shibuya 109' })).toHaveFocus();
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

  // Product owner, fix round of #544: the focus goes back to "Luoghi", not to the map.
  it('closes on Escape, the focus back on "Luoghi", and only the next Escape leaves full screen (AC9)', async () => {
    const report = watchSize();
    const { user } = render({ full: true });
    report(600, 500);
    await user.click(luoghi());
    expect(search()).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(popover()).not.toBeInTheDocument();
    expect(luoghi()).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Esci da schermo intero' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Schermo intero' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Schermo intero' }));
    // With the focus outside the list too.
    await user.click(luoghi());
    act(() => luoghi().focus());
    await user.keyboard('{Escape}');
    expect(popover()).not.toBeInTheDocument();
    expect(luoghi()).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Esci da schermo intero' })).toBeInTheDocument();
    // Another key is not its business.
    await user.click(luoghi());
    act(() => luoghi().focus());
    await user.keyboard('a');
    expect(popover()).toBeInTheDocument();
    await user.click(luoghi());
    await user.click(luoghi());
    await user.click(within(popover()!).getByRole('button', { name: 'Chiudi' }));
    expect(popover()).not.toBeInTheDocument();
    // Its own close button leaves the focus where Escape does.
    expect(luoghi()).toHaveFocus();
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

  it('opens the sheet without the focus in the search field, and closes it on Escape, the focus back on "Luoghi"', async () => {
    const { user } = render({ phone: true, full: true });
    await user.click(luoghi());
    // No on-screen keyboard over the list: the field is focused when tapped.
    expect(search()).not.toHaveFocus();
    expect(sheet()!.querySelector('[data-geo-places]')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(sheet()).toBeNull();
    expect(luoghi()).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Esci da schermo intero' })).toBeInTheDocument();
    // From the field, once tapped, too.
    await user.click(luoghi());
    await user.click(search());
    await user.keyboard('{Escape}');
    expect(sheet()).toBeNull();
    expect(luoghi()).toHaveFocus();
  });

  it('leaves Escape to a menu open over the list', async () => {
    const { user } = render({ phone: true });
    await user.click(luoghi());
    const menu = document.body.appendChild(document.createElement('div'));
    menu.setAttribute('role', 'menu');
    // The focus is in what is open over the list, not in the list.
    act(() => luoghi().focus());
    await user.keyboard('{Escape}');
    expect(sheet()).not.toBeNull();
    menu.remove();
    await user.keyboard('{Escape}');
    expect(sheet()).toBeNull();
  });

  // QA M1: under a Document's tall sheet an area was fitted into the strip
  // left free, and every later choice started from that zoom.
  it('never shows a chosen place from farther than the whole plane, nor keeps a zoom a tall sheet forced', async () => {
    const onSelectPlace = vi.fn();
    const { user, rerender } = render({ phone: true, paneItem: { kind: 'pin', id: 'pin-2' }, sheetHeight: 300, onSelectPlace });
    expectView(400 - 800 * 0.776, 234 - 700 * 0.776, 0.776);
    // The sheet dragged tall: 148 px of the canvas left.
    rerender(<Harness phone paneItem={{ kind: 'pin', id: 'pin-2' }} sheetHeight={620} onSelectPlace={onSelectPlace} />);
    expectView(400 - 800 * 0.776, 74 - 700 * 0.776, 0.776);
    // "Il bosco" is 400 units tall: in 100 px it would show at 0.25, less than the whole plane's 0.388.
    await user.click(luoghi());
    await user.click(row(/Il bosco/));
    expectView(400 - 1200 * 0.388, 74 - 300 * 0.388, 0.388);
    // Its own sheet is shorter: back at the zoom the reader had.
    rerender(<Harness phone paneItem={{ kind: 'area', id: 'area-2' }} sheetHeight={300} onSelectPlace={onSelectPlace} />);
    expectView(400 - 1200 * 0.776, 234 - 300 * 0.776, 0.776);
    // And so for every choice after it, over and over.
    for (const [name, x, y] of [
      [/Shibuya 109/, 800, 700],
      [/Il bosco/, 1200, 300],
      [/Shibuya Sky/, 300, 250],
      [/Il bosco/, 1200, 300],
    ] as const) {
      await user.click(luoghi());
      await user.click(row(name));
      expectView(400 - x * 0.776, 234 - y * 0.776, 0.776);
    }
  });

  it('keeps a zoom the reader chose after a tall sheet forced another', async () => {
    const { user, rerender } = render({ phone: true, paneItem: { kind: 'pin', id: 'pin-2' }, sheetHeight: 620, onSelectPlace: vi.fn() });
    await user.click(luoghi());
    await user.click(row(/Il bosco/));
    expectView(400 - 1200 * 0.388, 74 - 300 * 0.388, 0.388);
    // Zoomed by hand from there: that is the zoom to keep now.
    fireEvent.wheel(board(), { deltaY: -100, clientX: 400, clientY: 74 });
    const k = Number(/scale\((\S+)\)/.exec(board().querySelector('g')!.getAttribute('transform')!)![1]);
    expect(k).not.toBeCloseTo(0.388);
    rerender(<Harness phone paneItem={{ kind: 'area', id: 'area-2' }} sheetHeight={300} onSelectPlace={vi.fn()} />);
    expectView(400 - 1200 * k, 234 - 300 * k, k);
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

  it("centres all the areas of a tapped Document above the sheet, no farther than the whole plane", () => {
    const { rerender } = render({ phone: true, board: twoAreas, paneItem: null });
    rerender(<Harness phone board={twoAreas} paneItem={{ kind: 'area', id: 'area-1' }} sheetHeight={300} />);
    // 1800 × 1200 in 800 × 468 with 24 px around would be 0.35: no farther
    // than the whole plane's 0.388, the areas together in the middle.
    expectView(400 - 1000 * 0.388, 234 - 700 * 0.388, 0.388);
  });

  // QA N1: at the whole-plane zoom two areas far apart were centred together,
  // the tapped one under the sheet and the other above the canvas.
  it('centres the tapped area above the sheet when the areas of its Document do not fit there together (AC6)', () => {
    const report = watchSize();
    const { rerender } = render({ phone: true, board: twoAreas, paneItem: null });
    // 1200 units at 0.388 are 466 px; a sheet 400 px tall leaves 368.
    rerender(<Harness phone board={twoAreas} paneItem={{ kind: 'area', id: 'area-3' }} sheetHeight={400} />);
    expectView(400 - 1700 * 0.388, 184 - 1100 * 0.388, 0.388);
    // The sheet dragged tall, 148 px left: the area is 155 px there, its centre in the strip.
    rerender(<Harness phone board={twoAreas} paneItem={{ kind: 'area', id: 'area-3' }} sheetHeight={620} />);
    expectView(400 - 1700 * 0.388, 74 - 1100 * 0.388, 0.388);
    // Short again, the two fit: together in the middle.
    rerender(<Harness phone board={twoAreas} paneItem={{ kind: 'area', id: 'area-3' }} sheetHeight={300} />);
    expectView(400 - 1000 * 0.388, 234 - 700 * 0.388, 0.388);
    // The canvas changing size (full screen) under a taller sheet: the whole
    // plane is at 0.338 in 700 x 768, the areas 406 px there and 368 left.
    rerender(<Harness phone board={twoAreas} paneItem={{ kind: 'area', id: 'area-3' }} sheetHeight={400} />);
    report(700, 768);
    expectView(350 - 1700 * 0.338, 184 - 1100 * 0.338, 0.338);
  });

  // The pane stands for a Document by its first area: the one tapped stays the selected one.
  it("centres the area that was tapped, not the first one the Document's pane stands for", () => {
    const { rerender } = render({ phone: true, board: twoAreas, paneItem: null });
    const second = screen.getAllByRole('button', { name: 'Incrocio' })[1];
    fireEvent.pointerDown(second, { button: 0, pointerId: 1, clientX: 700, clientY: 450 });
    fireEvent.pointerUp(board(), { pointerId: 1, clientX: 700, clientY: 450 });
    expect(second).toHaveAttribute('aria-pressed', 'true');
    rerender(<Harness phone board={twoAreas} paneItem={{ kind: 'area', id: 'area-1' }} sheetHeight={400} />);
    expect(second).toHaveAttribute('aria-pressed', 'true');
    expectView(400 - 1700 * 0.388, 184 - 1100 * 0.388, 0.388);
    // Another Document's place in the pane is followed as before.
    rerender(<Harness phone board={twoAreas} paneItem={{ kind: 'pin', id: 'pin-1' }} sheetHeight={400} />);
    expect(second).toHaveAttribute('aria-pressed', 'false');
    expectView(400 - 300 * 0.776, 184 - 250 * 0.776, 0.776);
  });

  it('centres the first area of a Document chosen from the list when its areas do not fit above the sheet', async () => {
    const onSelectDocument = vi.fn();
    const { user } = render({ phone: true, board: twoAreas, paneItem: { kind: 'pin', id: 'pin-2' }, sheetHeight: 400, onSelectDocument });
    expectView(400 - 800 * 0.776, 184 - 700 * 0.776, 0.776);
    await user.click(luoghi());
    await user.click(row(/Incrocio/));
    expectView(400 - 300 * 0.388, 184 - 250 * 0.388, 0.388);
    expect(onSelectDocument).toHaveBeenCalledWith('doc-1');
    // The whole-plane zoom was for that place only: the next is at the reader's zoom again.
    await user.click(luoghi());
    await user.click(row(/Shibuya 109/));
    expectView(400 - 800 * 0.776, 184 - 700 * 0.776, 0.776);
    await user.click(luoghi());
    await user.click(row(/Incrocio/));
    expectView(400 - 300 * 0.388, 184 - 250 * 0.388, 0.388);
  });

  it('gives the focus back to "Luoghi" from the close button of the sheet', async () => {
    const { user } = render({ phone: true });
    await user.click(luoghi());
    await user.click(within(sheet()!).getByRole('button', { name: 'Chiudi' }));
    expect(sheet()).toBeNull();
    expect(luoghi()).toHaveFocus();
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
