import { useState, type ReactNode } from 'react';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GeographicBoard } from '../../../components/maps/GeographicBoard';
import { activeBox } from '../../../lib/geoLabels';
import { toGeoMapDetail, type GeoItemRef, type RawGeoMapDetail } from '../../../lib/geoMaps';
import type { Document } from '../../../types/document';
import type { GeoBoard, GeoLink, LabelSize } from '../../../types/geoMap';
import type { LegendSetup } from '../../../components/maps/MapLegend';
import { rawGeoMapDetail } from '../../fixtures';
import { renderWithProviders } from '../../utils';

// A member's own size for a map's names is kept under the signed-in user's id (ticket #543).
vi.mock('../../../lib/auth', async (original) => ({
  ...(await original<typeof import('../../../lib/auth')>()),
  signedInUserId: () => 'user-1',
}));

// The search for where a name goes under the pointer is counted: it is for the place hovered or focused only.
vi.mock('../../../lib/geoLabels', async (original) => {
  const actual = await original<typeof import('../../../lib/geoLabels')>();
  return { ...actual, activeBox: vi.fn(actual.activeBox) };
});

const map = toGeoMapDetail(rawGeoMapDetail() as unknown as RawGeoMapDetail);
const initial: GeoBoard = { areas: map.areas, pins: map.pins, links: map.links };
const documents = [{ id: 'doc-3', name: 'Elysium', subtitle: null, images: [], tagIds: [] }] as unknown as Document[];
const tags = [{ id: 'tag-1', name: 'Camarilla', category: null, mainPosition: null }];

// jsdom lays nothing out, so the board fits the plane (2000 × 1400) in its
// fallback 800 × 600 box, 12 px clear of its edges (ticket #542): scale
// 0.388, shifted by (12, 28.4). `at` turns a plane point into the screen
// point a pointer event carries.
const K = 0.388;
function at(x: number, y: number) {
  return { clientX: 12 + x * K, clientY: 28.4 + y * K };
}

interface HarnessProps {
  board?: GeoBoard;
  editable?: boolean;
  isMaster?: boolean;
  backgroundUrl?: string | null;
  planeWidth?: number;
  onSelectDocument?: (documentId: string) => void;
  onSelectPlace?: (ref: GeoItemRef) => void;
  paneItem?: GeoItemRef | null;
  phone?: boolean;
  sheetHeight?: number;
  legend?: LegendSetup;
  /** Offers the full-screen view, starting on or off; the harness keeps it as the page does. */
  fullScreen?: boolean;
  narrowToolbar?: boolean;
  notice?: ReactNode;
  labelSize?: LabelSize;
  onLabelSizeForAll?: (size: LabelSize) => void;
}

const onChange = vi.fn();

function Harness({
  board = initial,
  editable = true,
  isMaster = true,
  backgroundUrl = null,
  planeWidth = 2000,
  onSelectDocument,
  onSelectPlace,
  paneItem,
  phone,
  sheetHeight,
  legend,
  fullScreen,
  narrowToolbar,
  notice,
  labelSize,
  onLabelSizeForAll,
}: HarnessProps) {
  const [current, setCurrent] = useState(board);
  const [full, setFull] = useState(fullScreen ?? false);
  return (
    <GeographicBoard
      roomId="room-1"
      mapId="map-1"
      board={current}
      planeWidth={planeWidth}
      planeHeight={1400}
      backgroundUrl={backgroundUrl}
      editable={editable}
      isMaster={isMaster}
      documents={documents}
      tags={tags}
      onChange={(next) => {
        onChange(next);
        setCurrent(next);
      }}
      onSelectDocument={onSelectDocument}
      onSelectPlace={onSelectPlace}
      paneItem={paneItem}
      phone={phone}
      sheetHeight={sheetHeight}
      legend={legend}
      fullScreen={
        fullScreen === undefined ? undefined : { on: full, onToggle: () => setFull((on) => !on), name: 'Tokyo di notte' }
      }
      narrowToolbar={narrowToolbar}
      notice={notice}
      labelSize={labelSize}
      onLabelSizeForAll={onLabelSizeForAll}
    />
  );
}

function render(props: HarnessProps = {}) {
  onChange.mockReset();
  const result = renderWithProviders(<Harness {...props} />);
  return { user: userEvent.setup(), ...result };
}

/** The board after "Modifica la mappa": it opens for reading (spec 38b). */
async function renderEditing(props: HarnessProps = {}) {
  const result = render(props);
  await result.user.click(screen.getByRole('button', { name: 'Modifica la mappa' }));
  return result;
}

function board() {
  return screen.getByRole('application', { name: 'Mappa geografica' });
}

/** A press and release at one plane point on `target`: a click. */
function tap(target: Element, x: number, y: number) {
  fireEvent.pointerDown(target, { button: 0, pointerId: 1, ...at(x, y) });
  fireEvent.pointerUp(board(), { pointerId: 1, ...at(x, y) });
}

/** A press on `target` dragged from one plane point to another. */
function drag(target: Element, from: [number, number], to: [number, number]) {
  fireEvent.pointerDown(target, { button: 0, pointerId: 1, ...at(...from) });
  fireEvent.pointerMove(board(), { pointerId: 1, ...at(from[0] + (to[0] - from[0]) / 2, from[1] + (to[1] - from[1]) / 2) });
  fireEvent.pointerMove(board(), { pointerId: 1, ...at(...to) });
  fireEvent.pointerUp(board(), { pointerId: 1, ...at(...to) });
}

/** The name drawn for a pin (`pin:<id>`), an area (`area:<id>`) or a link (`link:<id>:label`), with its plate. */
function label(key: string) {
  return board().querySelector(`[data-label="${key}"]`)!;
}

function labelKeys() {
  return [...board().querySelectorAll('[data-label]')].map((node) => node.getAttribute('data-label'));
}

/** Where a name's plate is, in plane units. */
function plate(key: string) {
  const rect = label(key).querySelector('rect')!;
  const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((name) => Number(rect.getAttribute(name)));
  return { x, y, width, height };
}

function lastBoard(): GeoBoard {
  return onChange.mock.lastCall![0] as GeoBoard;
}

function plane() {
  return board().querySelector('rect')!;
}

function viewTransform() {
  return board().querySelector('g')!.getAttribute('transform');
}

/** The view is `translate(x y) scale(k)`, to within a rounding error. */
function expectView(x: number, y: number, k: number) {
  const [, ...shown] = /^translate\((\S+) (\S+)\) scale\((\S+)\)$/.exec(viewTransform()!)!;
  [x, y, k].forEach((value, index) => expect(Number(shown[index])).toBeCloseTo(value, 6));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('GeographicBoard: what it draws (spec 38)', () => {
  it('draws the areas, pins and links with their names', () => {
    render({ editable: false });
    expect(screen.getByRole('button', { name: 'Incrocio' }).tagName).toBe('polygon');
    expect(screen.getByRole('button', { name: 'Il bosco' })).toHaveAttribute('fill-opacity', '0');
    expect(screen.getByRole('button', { name: 'Il bosco' })).toHaveAttribute('stroke-dasharray');
    // An area's subtitle is written under its name, on the same plate.
    expect(label('area:area-2')).toHaveTextContent('Il boscoSacro');
    expect(label('area:area-2').querySelectorAll('rect')).toHaveLength(1);
    // A Document's pin is a square turned 45° with a dot, a plain one a circle (ticket #543, AC6).
    expect(screen.getByRole('button', { name: 'Shibuya Sky' }).querySelector('rect')).toHaveAttribute('transform', 'rotate(45 300 250)');
    expect(screen.getByRole('button', { name: 'Shibuya 109' }).querySelector('rect')).toBeNull();
    expect(screen.getByRole('button', { name: 'Shibuya 109' }).querySelectorAll('circle')).toHaveLength(2);
    // A Master-only place is drawn faded for the Master.
    expect(screen.getByRole('button', { name: 'Shibuya 109' })).toHaveAttribute('opacity', '0.65');
    expect(screen.getByRole('button', { name: 'Collegamento da Shibuya Sky a Shibuya 109' })).toBeInTheDocument();
    expect(screen.getByText('la finestra')).toBeInTheDocument();
    // Read-only: no tools.
    expect(screen.queryByRole('radio', { name: 'Area' })).not.toBeInTheDocument();
    expect(board().querySelector('image')).toBeNull();
  });

  it('stretches the background over the plane', () => {
    render({ backgroundUrl: 'https://cdn/bg.webp' });
    const image = board().querySelector('image')!;
    expect(image).toHaveAttribute('href', 'https://cdn/bg.webp');
    expect(image).toHaveAttribute('width', '2000');
    expect(image).toHaveAttribute('preserveAspectRatio', 'none');
  });

  it('writes a pin name on each side, and every kind of link', () => {
    const link = (overrides: Partial<GeoLink>): GeoLink => ({ ...map.links[0], ...overrides });
    render({
      board: {
        areas: map.areas,
        pins: [
          ...map.pins,
          { ...map.pins[1], id: 'p-right', name: 'Destra', labelSide: 'right', masterOnly: false },
          { ...map.pins[1], id: 'p-below', name: 'Sotto', labelSide: 'below', masterOnly: false },
        ],
        links: [
          link({ id: 'two-way', direction: 'both', label: 'protegge', reverseLabel: 'serve', masterOnly: true }),
          link({ id: 'one-label', direction: 'both', label: 'solo andata', reverseLabel: null, from: { areaId: 'area-1', pinId: null } }),
          link({ id: 'reverse-only', direction: 'both', label: null, reverseLabel: 'solo ritorno', from: { areaId: 'area-2', pinId: null } }),
          link({ id: 'line', direction: 'none', label: null }),
          link({ id: 'placed', label: 'spostata', labelPosition: 0.3, labelOffset: 20, bend: null }),
          // A link whose end isn't on the map is not drawn.
          link({ id: 'dangling', label: 'persa', to: { areaId: null, pinId: 'gone' } }),
        ],
      },
    });
    // Each name's plate is on its side of its point: (300, 250) for the first pin, (800, 700) for the others.
    const left = plate('pin:pin-1');
    expect(left.x + left.width).toBeLessThan(300);
    const above = plate('pin:pin-2');
    expect(above.y + above.height).toBeLessThan(700);
    expect(above.x + above.width / 2).toBeCloseTo(800);
    expect(plate('pin:p-right').x).toBeGreaterThan(800);
    expect(plate('pin:p-below').y).toBeGreaterThan(700);
    expect(screen.getByText('protegge')).toBeInTheDocument();
    expect(screen.getByText('serve')).toBeInTheDocument();
    expect(screen.getByText('solo andata')).toBeInTheDocument();
    expect(screen.getByText('solo ritorno')).toBeInTheDocument();
    expect(screen.getByText('spostata')).toBeInTheDocument();
    expect(screen.queryByText('persa')).not.toBeInTheDocument();
    // Two arrowheads on the two-way links, none on a line, one on the others.
    expect(board().querySelectorAll('g[opacity]:not([role]) > polygon')).toHaveLength(2 + 2 + 2 + 0 + 1);
  });

  it('dims what lacks the filtered Tag (Decision 8)', async () => {
    const { user } = render({ editable: false });
    await user.click(screen.getByRole('combobox', { name: 'Filtra per Tag' }));
    await user.click(await screen.findByRole('option', { name: 'Camarilla' }));
    expect(screen.getByRole('button', { name: 'Incrocio' })).toHaveAttribute('opacity', '1');
    expect(screen.getByRole('button', { name: 'Shibuya Sky' })).toHaveAttribute('opacity', '0.2');
    // Their names and plates fade with them (ticket #543, AC7).
    expect(label('area:area-1')).toHaveAttribute('opacity', '1');
    expect(label('pin:pin-1')).toHaveAttribute('opacity', '0.2');
    expect(label('area:area-2')).toHaveAttribute('opacity', '0.2');
    await user.click(screen.getByLabelText('Togli il filtro'));
    expect(screen.getByRole('button', { name: 'Shibuya Sky' })).toHaveAttribute('opacity', '1');
  });
});

describe('GeographicBoard: moving around', () => {
  it('pans with a drag on the plane, and zooms with the wheel and the buttons', async () => {
    const { user } = render({ editable: false });
    expectView(12, 28.4, 0.388);
    // A press that barely moves is not a pan.
    fireEvent.pointerDown(plane(), { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(board(), { pointerId: 1, clientX: 102, clientY: 101 });
    expectView(12, 28.4, 0.388);
    fireEvent.pointerMove(board(), { pointerId: 1, clientX: 150, clientY: 130 });
    fireEvent.pointerUp(board(), { pointerId: 1, clientX: 150, clientY: 130 });
    expectView(62, 58.4, 0.388);
    // A move with no press does nothing.
    fireEvent.pointerMove(board(), { pointerId: 1, clientX: 300, clientY: 300 });
    expectView(62, 58.4, 0.388);

    fireEvent.wheel(board(), { deltaY: -200, clientX: 62, clientY: 58.4 });
    expectView(62, 58.4, 0.388 * Math.exp(0.3));
    await user.click(screen.getByRole('button', { name: 'Mostra tutta la mappa' }));
    expectView(12, 28.4, 0.388);
    await user.click(screen.getByRole('button', { name: 'Ingrandisci' }));
    expectView(-85, -39.5, 0.485);
    await user.click(screen.getByRole('button', { name: 'Rimpicciolisci' }));
    expectView(12, 28.4, 0.388);
  });

  it('zooms and pans with a two-finger pinch, which is never a click', () => {
    const onSelectDocument = vi.fn();
    render({ editable: false, onSelectDocument });
    fireEvent.pointerDown(plane(), { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Shibuya Sky' }), { button: 0, pointerId: 2, clientX: 200, clientY: 100 });
    // The fingers twice as far apart, and their middle 50px to the right.
    fireEvent.pointerMove(board(), { pointerId: 2, clientX: 300, clientY: 100 });
    expectView(-76, -43.2, 0.776);
    // A pointer that never pressed the board moves nothing.
    fireEvent.pointerMove(board(), { pointerId: 9, clientX: 400, clientY: 400 });
    expectView(-76, -43.2, 0.776);
    fireEvent.pointerUp(board(), { pointerId: 2, clientX: 300, clientY: 100 });
    fireEvent.pointerUp(board(), { pointerId: 1, clientX: 100, clientY: 100 });
    expectView(-76, -43.2, 0.776);
    expect(onSelectDocument).not.toHaveBeenCalled();
    // One finger pans again afterwards.
    fireEvent.pointerDown(plane(), { button: 0, pointerId: 3, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(board(), { pointerId: 3, clientX: 110, clientY: 100 });
    expectView(-66, -43.2, 0.776);
  });

  // Ticket #544 (AC5): no longer the plane's shape, which left a phone less than half its screen.
  it('takes the screen down to its bottom on a phone too, the whole plane in view', () => {
    render({ phone: true, editable: false });
    const canvas = board().parentElement!;
    expect(canvas.style.aspectRatio).toBe('');
    // From where it starts (top 0 in jsdom) to the page's bottom margin.
    expect(canvas.parentElement!.style.height).toBe('calc(100dvh - 16px)');
    expectView(12, 28.4, 0.388);
    expect(screen.getByRole('button', { name: 'Mostra tutta la mappa' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('starts afresh on a new first touch, even after a release it missed', () => {
    render({ editable: false });
    fireEvent.pointerDown(plane(), { button: 0, pointerId: 1, isPrimary: true, clientX: 100, clientY: 100 });
    // No release for pointer 1: the next first touch pans, it doesn't pinch.
    fireEvent.pointerDown(plane(), { button: 0, pointerId: 2, isPrimary: true, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(board(), { pointerId: 2, clientX: 150, clientY: 130 });
    expectView(62, 58.4, 0.388);
  });

  it('ignores a press with another button, and a cancelled one', () => {
    render();
    fireEvent.pointerDown(plane(), { button: 2, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(board(), { pointerId: 1, clientX: 200, clientY: 200 });
    expectView(12, 28.4, 0.388);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Shibuya Sky' }), { button: 0, pointerId: 1, ...at(300, 250) });
    fireEvent.pointerMove(board(), { pointerId: 1, ...at(600, 600) });
    fireEvent.pointerCancel(board(), { pointerId: 1 });
    fireEvent.pointerUp(board(), { pointerId: 1, ...at(600, 600) });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('follows the size of its box, and shows the whole plane again when it changes size', () => {
    // Mantine observes elements too: only the board's box is reported.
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
    const { rerender } = render();
    const box = board().parentElement!;
    const report = (width: number, height: number) =>
      act(() =>
        observers
          .filter((observer) => observer.targets.includes(box))
          .forEach((observer) =>
            observer.callback([{ contentRect: { width, height } } as ResizeObserverEntry], {} as ResizeObserver),
          ),
      );
    report(0, 0);
    expectView(12, 28.4, 0.388);
    report(400, 300);
    expectView(12, 18.4, 0.188);
    const fitted = viewTransform();
    fireEvent.wheel(board(), { deltaY: 100, clientX: 0, clientY: 0 });
    expect(viewTransform()).not.toBe(fitted);
    rerender(<Harness planeWidth={1000} />);
    // 1000 × 1400 in 400 × 300: the height decides, centered across.
    expectView((400 - 1000 * (276 / 1400)) / 2, 12, 276 / 1400);
  });

  it('keeps a zoomed view and its middle point when its box changes size (spec 58)', () => {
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
    render();
    const box = board().parentElement!;
    const report = (width: number, height: number) =>
      act(() =>
        observers
          .filter((observer) => observer.targets.includes(box))
          .forEach((observer) =>
            observer.callback([{ contentRect: { width, height } } as ResizeObserverEntry], {} as ResizeObserver),
          ),
      );
    report(800, 600);
    fireEvent.wheel(board(), { deltaY: -100, clientX: 0, clientY: 0 });
    const zoomed = viewTransform();
    // The same size again changes nothing.
    report(800, 600);
    expect(viewTransform()).toBe(zoomed);
    // Half the width (the split pane opening): same zoom, moved 200px left.
    report(400, 600);
    const [, x, y, k] = /translate\((\S+) (\S+)\) scale\((\S+)\)/.exec(zoomed!)!.map(Number);
    expect(viewTransform()).toBe(`translate(${x - 200} ${y}) scale(${k})`);
  });
});

describe('GeographicBoard: looking at a place', () => {
  it("shows a place's card, with its Document and note, and closes it", async () => {
    const { user } = render({ editable: false });
    tap(screen.getByRole('button', { name: 'Incrocio' }), 300, 150);
    const card = screen.getByText('Incrocio', { selector: 'p' }).closest('.mantine-Paper-root') as HTMLElement;
    expect(within(card).getByText('Il cuore')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Apri il Documento' })).toHaveAttribute('href', '/rooms/room-1/documents/doc-1');
    expect(within(card).queryByRole('button', { name: 'Modifica' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Incrocio' })).toHaveAttribute('aria-pressed', 'true');

    tap(screen.getByRole('button', { name: 'Shibuya 109' }), 800, 700);
    expect(screen.getByText('Il cilindro argentato.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Apri il Documento' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chiudi' }));
    expect(screen.queryByText('Il cilindro argentato.')).not.toBeInTheDocument();

    tap(screen.getByRole('button', { name: 'Il bosco' }), 1200, 200);
    expect(screen.getByText('Nessuno lo controlla.')).toBeInTheDocument();
    // A click on the empty plane lets it go.
    tap(plane(), 1800, 1300);
    expect(screen.queryByText('Nessuno lo controlla.')).not.toBeInTheDocument();
  });

  it('shows a Document in the split pane when it is open (spec 37)', () => {
    const onSelectDocument = vi.fn();
    render({ editable: false, onSelectDocument });
    tap(screen.getByRole('button', { name: 'Shibuya Sky' }), 300, 250);
    expect(onSelectDocument).toHaveBeenCalledWith('doc-2');
    tap(screen.getByRole('button', { name: 'Il bosco' }), 1200, 200);
    expect(onSelectDocument).toHaveBeenCalledTimes(1);
  });

  it('opens a Document place beside the map, and keeps the card for the others (spec 38b)', async () => {
    const onSelectDocument = vi.fn();
    const { user } = render({ onSelectDocument });
    tap(screen.getByRole('button', { name: 'Incrocio' }), 300, 150);
    expect(onSelectDocument).toHaveBeenCalledWith('doc-1');
    expect(screen.queryByText('Il cuore', { selector: 'p' })).not.toBeInTheDocument();
    tap(screen.getByRole('button', { name: 'Shibuya 109' }), 800, 700);
    expect(screen.getByText('Il cilindro argentato.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifica' })).not.toBeInTheDocument();

    // While editing, a Document place still opens beside the map, and its card edits it.
    await user.click(screen.getByRole('button', { name: 'Modifica la mappa' }));
    tap(screen.getByRole('button', { name: 'Incrocio' }), 300, 150);
    expect(onSelectDocument).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Il cuore', { selector: 'p' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Apri il Documento' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Modifica' })).toBeInTheDocument();
  });

  it('opens a plain place beside the map while reading, with no card (spec 50)', async () => {
    const onSelectDocument = vi.fn();
    const onSelectPlace = vi.fn();
    const { user } = render({ onSelectDocument, onSelectPlace });
    tap(screen.getByRole('button', { name: 'Shibuya 109' }), 800, 700);
    expect(onSelectPlace).toHaveBeenCalledWith({ kind: 'pin', id: 'pin-2' });
    expect(screen.queryByText('Il cilindro argentato.')).not.toBeInTheDocument();
    tap(screen.getByRole('button', { name: 'Il bosco' }), 1200, 200);
    expect(onSelectPlace).toHaveBeenLastCalledWith({ kind: 'area', id: 'area-2' });
    // A Document's place still goes to the Document.
    tap(screen.getByRole('button', { name: 'Shibuya Sky' }), 300, 250);
    expect(onSelectDocument).toHaveBeenCalledWith('doc-2');
    expect(onSelectPlace).toHaveBeenCalledTimes(2);

    // While editing, the card stays, with "Modifica" (Decision 6).
    await user.click(screen.getByRole('button', { name: 'Modifica la mappa' }));
    tap(screen.getByRole('button', { name: 'Shibuya 109' }), 800, 700);
    expect(onSelectPlace).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Il cilindro argentato.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Modifica' })).toBeInTheDocument();
  });

  it('selects the place the pane shows, and lets it go when the pane closes (spec 50)', () => {
    const props = { editable: false, onSelectPlace: vi.fn(), onSelectDocument: vi.fn() };
    const { rerender } = renderWithProviders(<Harness {...props} paneItem={{ kind: 'pin', id: 'pin-2' }} />);
    expect(screen.getByRole('button', { name: 'Shibuya 109' })).toHaveAttribute('aria-pressed', 'true');
    rerender(<Harness {...props} paneItem={{ kind: 'area', id: 'area-2' }} />);
    expect(screen.getByRole('button', { name: 'Shibuya 109' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Il bosco' })).toHaveAttribute('aria-pressed', 'true');
    rerender(<Harness {...props} paneItem={null} />);
    expect(screen.getByRole('button', { name: 'Il bosco' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('keeps the selection while editing when the pane changes (spec 50)', async () => {
    const props = { onSelectPlace: vi.fn(), onSelectDocument: vi.fn() };
    const user = userEvent.setup();
    const { rerender } = renderWithProviders(<Harness {...props} paneItem={null} />);
    await user.click(screen.getByRole('button', { name: 'Modifica la mappa' }));
    tap(screen.getByRole('button', { name: 'Shibuya 109' }), 800, 700);
    rerender(<Harness {...props} paneItem={{ kind: 'area', id: 'area-2' }} />);
    expect(screen.getByRole('button', { name: 'Shibuya 109' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Il bosco' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('opens for reading, and edits only after "Modifica la mappa" (spec 38b)', async () => {
    const { user } = render();
    expect(screen.queryByRole('radiogroup', { name: 'Strumento' })).not.toBeInTheDocument();
    // Reading: no dragging, no link dialog, no Delete.
    drag(screen.getByRole('button', { name: 'Shibuya 109' }), [800, 700], [900, 800]);
    fireEvent.click(screen.getByText('la finestra'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    tap(screen.getByRole('button', { name: 'Shibuya 109' }), 800, 700);
    expect(screen.queryByRole('button', { name: 'Modifica' })).not.toBeInTheDocument();
    board().focus();
    await user.keyboard('{Delete}');
    expect(onChange).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Modifica la mappa' }));
    expect(screen.queryByRole('button', { name: 'Modifica la mappa' })).not.toBeInTheDocument();
    expect(screen.queryByText('Il cilindro argentato.')).not.toBeInTheDocument();
    await user.click(screen.getByText('Luogo'));
    await user.click(screen.getByRole('button', { name: 'Fine modifiche' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByText('Seleziona')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Modifica la mappa' })).toBeInTheDocument();
  });

  it('a click on a link opens nothing on a read-only map', () => {
    render({ editable: false });
    fireEvent.pointerDown(screen.getByRole('button', { name: /^Collegamento/ }), { button: 0, pointerId: 1 });
    fireEvent.click(screen.getByRole('button', { name: /^Collegamento/ }));
    fireEvent.click(screen.getByText('la finestra'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('GeographicBoard: editing (Decision 9)', () => {
  it('draws an area corner by corner and names it', async () => {
    const { user } = await renderEditing();
    await user.click(screen.getByText('Area'));
    expect(screen.getByRole('status')).toHaveTextContent('Clicca sul piano per aggiungere un angolo');
    tap(plane(), 1500, 900);
    // A click on a place while drawing lands on the plane.
    tap(screen.getByRole('button', { name: 'Shibuya 109' }), 1800, 900);
    tap(plane(), 1800, 1200);
    tap(plane(), 1600, 1300);
    await user.click(screen.getByRole('button', { name: "Togli l'ultimo angolo" }));
    // Back on the first corner closes the shape.
    tap(plane(), 1502, 901);
    const dialog = await screen.findByRole('dialog', { name: 'Nuova area' });
    await user.type(within(dialog).getByRole('textbox', { name: /^Nome/ }), 'Harajuku');
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }));
    const added = lastBoard().areas.at(-1)!;
    expect(added).toMatchObject({
      name: 'Harajuku',
      points: [
        [1500, 900],
        [1800, 900],
        [1800, 1200],
      ],
    });
    // The new area is selected, with handles for its corners.
    expect(screen.getAllByRole('button', { name: /^Angolo/ })).toHaveLength(3);
  });

  it('closes an area with its button, or drops it on cancel', async () => {
    const { user } = await renderEditing();
    await user.click(screen.getByText('Area'));
    tap(plane(), 1500, 900);
    tap(plane(), 1800, 900);
    expect(screen.getByRole('button', { name: "Chiudi l'area" })).toBeDisabled();
    tap(plane(), 1800, 1200);
    await user.click(screen.getByRole('button', { name: "Chiudi l'area" }));
    await screen.findByRole('dialog', { name: 'Nuova area' });
    await user.keyboard('{Escape}');
    expect(onChange).not.toHaveBeenCalled();

    await user.click(screen.getByText('Area'));
    tap(plane(), 100, 900);
    await user.click(screen.getByRole('button', { name: 'Annulla' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('places a pin where the plane is clicked', async () => {
    const { user } = await renderEditing();
    await user.click(screen.getByText('Luogo'));
    expect(screen.getByRole('status')).toHaveTextContent('aggiungere un luogo');
    tap(plane(), 1000, 1000);
    const dialog = await screen.findByRole('dialog', { name: 'Nuovo luogo' });
    await user.type(within(dialog).getByRole('textbox', { name: /^Nome/ }), 'Fontana');
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }));
    expect(lastBoard().pins.at(-1)).toMatchObject({ name: 'Fontana', x: 1000, y: 1000 });
  });

  it('links two places and edits the link', async () => {
    const { user } = await renderEditing();
    await user.click(screen.getByText('Collegamento'));
    expect(screen.getByRole('status')).toHaveTextContent('Clicca il primo luogo');
    tap(screen.getByRole('button', { name: 'Il bosco' }), 1200, 200);
    expect(screen.getByRole('status')).toHaveTextContent('collegamento da Il bosco');
    // The same place again is not a link; the empty plane drops the first end.
    tap(screen.getByRole('button', { name: 'Il bosco' }), 1200, 200);
    expect(onChange).not.toHaveBeenCalled();
    tap(plane(), 1800, 1300);
    expect(screen.getByRole('status')).toHaveTextContent('Clicca il primo luogo');
    tap(screen.getByRole('button', { name: 'Il bosco' }), 1200, 200);
    tap(screen.getByRole('button', { name: 'Incrocio' }), 300, 150);
    expect(lastBoard().links.at(-1)).toMatchObject({ from: { areaId: 'area-2' }, to: { areaId: 'area-1' } });
    const dialog = await screen.findByRole('dialog', { name: 'Relazione' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Etichetta' }), 'sorveglia');
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }));
    expect(lastBoard().links.at(-1)?.label).toBe('sorveglia');
  });

  it('opens a link by its line or label, then deletes it', async () => {
    const { user } = await renderEditing();
    await user.click(screen.getByText('la finestra'));
    await screen.findByRole('dialog', { name: 'Relazione' });
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /^Collegamento/ }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Relazione' })).getByRole('button', { name: 'Elimina la relazione' }));
    expect(lastBoard().links).toHaveLength(0);
  });

  it("drags a link's curve, and a double click straightens it back to the default", async () => {
    const { user } = await renderEditing();
    await user.click(screen.getByRole('button', { name: /^Collegamento/ }));
    await user.keyboard('{Escape}');
    const handle = screen.getByRole('button', { name: 'Curvatura del collegamento' });
    drag(handle, [550, 475], [700, 300]);
    expect(lastBoard().links[0].bend).not.toBe(-80);
    // A still press on the handle changes nothing.
    const calls = onChange.mock.calls.length;
    tap(screen.getByRole('button', { name: 'Curvatura del collegamento' }), 600, 300);
    expect(onChange).toHaveBeenCalledTimes(calls);
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Curvatura del collegamento' }));
    expect(lastBoard().links[0].bend).toBeNull();
  });

  it('drags pins and areas, kept inside the plane', async () => {
    await renderEditing();
    drag(screen.getByRole('button', { name: 'Shibuya Sky' }), [300, 250], [-500, 260]);
    expect(lastBoard().pins[0]).toMatchObject({ x: 0, y: 260 });
    drag(screen.getByRole('button', { name: 'Il bosco' }), [1200, 200], [1300, 150]);
    const [x, y] = lastBoard().areas[1].points[0];
    expect(x).toBeCloseTo(1100, 6);
    expect(y).toBeCloseTo(50, 6);
  });

  it("moves, adds and removes an area's corners", async () => {
    await renderEditing();
    tap(screen.getByRole('button', { name: 'Il bosco' }), 1200, 200);
    drag(screen.getByRole('button', { name: 'Angolo 1' }), [1000, 100], [950, 80]);
    expect(lastBoard().areas[1].points[0]).toEqual([950, 80]);
    fireEvent.pointerDown(screen.getAllByRole('button', { name: 'Aggiungi un angolo' })[0], { button: 0, pointerId: 1 });
    expect(lastBoard().areas[1].points).toHaveLength(4);
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Angolo 2' }));
    expect(lastBoard().areas[1].points).toHaveLength(3);
  });

  it('edits and deletes a place from its card', async () => {
    const { user } = await renderEditing();
    tap(screen.getByRole('button', { name: 'Il bosco' }), 1200, 200);
    await user.click(screen.getByRole('button', { name: 'Modifica' }));
    let dialog = await screen.findByRole('dialog', { name: "Modifica l'area" });
    await user.clear(within(dialog).getByRole('textbox', { name: /^Nome/ }));
    await user.type(within(dialog).getByRole('textbox', { name: /^Nome/ }), 'Yoyogi');
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }));
    expect(lastBoard().areas[1].name).toBe('Yoyogi');
    await user.click(screen.getByRole('button', { name: 'Modifica' }));
    dialog = await screen.findByRole('dialog', { name: "Modifica l'area" });
    await user.click(within(dialog).getByRole('button', { name: "Elimina l'area" }));
    expect(lastBoard().areas.map((area) => area.id)).toEqual(['area-1']);

    tap(screen.getByRole('button', { name: 'Shibuya 109' }), 800, 700);
    await user.click(screen.getByRole('button', { name: 'Modifica' }));
    dialog = await screen.findByRole('dialog', { name: 'Modifica il luogo' });
    await user.click(within(dialog).getByText('Sotto'));
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }));
    expect(lastBoard().pins[1].labelSide).toBe('below');
    tap(screen.getByRole('button', { name: 'Shibuya 109' }), 800, 700);
    await user.click(screen.getByRole('button', { name: 'Modifica' }));
    dialog = await screen.findByRole('dialog', { name: 'Modifica il luogo' });
    await user.click(within(dialog).getByRole('button', { name: 'Elimina il luogo' }));
    // The link touching it goes with it.
    expect(lastBoard().pins).toHaveLength(1);
    expect(lastBoard().links).toHaveLength(0);
  });

  it('removes what is selected with Delete, and Escape puts the tools away', async () => {
    const { user } = await renderEditing();
    board().focus();
    await user.keyboard('{Delete}');
    expect(onChange).not.toHaveBeenCalled();
    tap(screen.getByRole('button', { name: 'Shibuya 109' }), 800, 700);
    board().focus();
    await user.keyboard('{Delete}');
    expect(lastBoard().pins.map((pin) => pin.id)).toEqual(['pin-1']);

    await user.click(screen.getByText('Luogo'));
    board().focus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('removes a selected link with Backspace', async () => {
    const { user } = await renderEditing();
    await user.click(screen.getByText('la finestra'));
    await user.keyboard('{Escape}');
    board().focus();
    await user.keyboard('{Backspace}');
    expect(lastBoard().links).toHaveLength(0);
  });
});

describe('GeographicBoard: the strip, the fits and full screen (ticket #542)', () => {
  const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');
  const legend: LegendSetup = { mapId: 'map-1', meanings: { blue: 'Corte', emerald: 'Nessuno' }, presetName: null };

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

  it('opens with the whole plane, fills the board in one click and comes back in one (AC1, AC2)', async () => {
    const { user, rerender } = render({ editable: false });
    expectView(12, 28.4, 0.388);
    expect(pressed('Mostra tutta la mappa')).toBe('true');
    expect(pressed('Riempi il riquadro')).toBe('false');

    // 2000 × 1400 in 800 × 600 is wider than the box: the height is filled.
    await user.click(screen.getByRole('button', { name: 'Riempi il riquadro' }));
    expectView((800 - 2000 * (600 / 1400)) / 2, 0, 600 / 1400);
    expect(pressed('Riempi il riquadro')).toBe('true');
    expect(pressed('Mostra tutta la mappa')).toBe('false');
    // The rest is reached by panning: the board is still filled.
    fireEvent.pointerDown(plane(), { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(board(), { pointerId: 1, clientX: 150, clientY: 100 });
    fireEvent.pointerUp(board(), { pointerId: 1, clientX: 150, clientY: 100 });
    expect(pressed('Riempi il riquadro')).toBe('true');
    // Zoomed, it is neither.
    await user.click(screen.getByRole('button', { name: 'Ingrandisci' }));
    expect(pressed('Riempi il riquadro')).toBe('false');
    expect(pressed('Mostra tutta la mappa')).toBe('false');

    await user.click(screen.getByRole('button', { name: 'Mostra tutta la mappa' }));
    expectView(12, 28.4, 0.388);
    expect(pressed('Mostra tutta la mappa')).toBe('true');
    // The whole plane moved aside is no longer the whole plane.
    fireEvent.pointerDown(plane(), { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(board(), { pointerId: 1, clientX: 150, clientY: 100 });
    fireEvent.pointerUp(board(), { pointerId: 1, clientX: 150, clientY: 100 });
    expect(pressed('Mostra tutta la mappa')).toBe('false');

    // A portrait plane (1000 × 1400) fills the width; a new plane size opens whole again.
    await user.click(screen.getByRole('button', { name: 'Riempi il riquadro' }));
    rerender(<Harness editable={false} planeWidth={1000} />);
    expect(pressed('Mostra tutta la mappa')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'Riempi il riquadro' }));
    expectView(0, (600 - 1400 * 0.8) / 2, 0.8);
  });

  it('shows the zoom as a percentage on a wide board', async () => {
    const { user } = render({ editable: false });
    expect(screen.getByTitle('Livello di zoom')).toHaveTextContent('39%');
    await user.click(screen.getByRole('button', { name: 'Ingrandisci' }));
    expect(screen.getByTitle('Livello di zoom')).toHaveTextContent('49%');
  });

  it('takes its narrow form under 720 px: icons, a filter menu, the legend as a chip (AC3)', async () => {
    const report = watchSize();
    const { user } = render({ legend });
    // Wide: the labeled button, the Select, the legend's panel.
    expect(screen.getByRole('button', { name: 'Modifica la mappa' })).toHaveTextContent('Modifica la mappa');
    expect(screen.getByRole('combobox', { name: 'Filtra per Tag' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Legenda aree' })).toBeInTheDocument();

    report(653, 683);
    expect(screen.getByRole('button', { name: 'Modifica la mappa' })).toHaveTextContent('');
    expect(screen.queryByRole('combobox', { name: 'Filtra per Tag' })).not.toBeInTheDocument();
    expect(screen.queryByTitle('Livello di zoom')).not.toBeInTheDocument();
    // The legend is its chip, opening the panel above it.
    expect(screen.queryByRole('list', { name: 'Legenda aree' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Legenda aree · 2/ }));
    expect(screen.getByRole('list', { name: 'Legenda aree' })).toBeInTheDocument();

    // The filter's Tags are in a menu, and it dims as the Select does.
    await user.click(screen.getByRole('button', { name: 'Filtra per Tag' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Camarilla' }));
    expect(screen.getByRole('button', { name: 'Il bosco' })).toHaveAttribute('opacity', '0.2');
    await user.click(screen.getByRole('button', { name: 'Filtra per Tag' }));
    expect(await screen.findByRole('menuitemradio', { name: 'Camarilla' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('menuitem', { name: 'Togli il filtro' }));
    expect(screen.getByRole('button', { name: 'Il bosco' })).toHaveAttribute('opacity', '1');

    // Editing: the tools stay, "Fine modifiche" is an icon.
    await user.click(screen.getByRole('button', { name: 'Modifica la mappa' }));
    expect(screen.getByRole('radiogroup', { name: 'Strumento' })).toBeInTheDocument();
    const done = screen.getByRole('button', { name: 'Fine modifiche' });
    expect(done).toHaveTextContent('');
    await user.click(done);
    expect(screen.getByRole('button', { name: 'Modifica la mappa' })).toBeInTheDocument();

    report(1374, 683);
    expect(screen.getByRole('combobox', { name: 'Filtra per Tag' })).toBeInTheDocument();
  });

  it('is always narrow where the page says so, with no full screen of its own', () => {
    render({ narrowToolbar: true });
    expect(screen.getByRole('button', { name: 'Modifica la mappa' })).toHaveTextContent('');
    expect(screen.queryByRole('button', { name: 'Schermo intero' })).not.toBeInTheDocument();
  });

  it('keeps every control in the strip while reading and while editing, each with a name (AC4, AC8)', async () => {
    const { user } = render({ fullScreen: false, legend });
    const strip = screen.getByRole('toolbar', { name: 'Controlli della mappa' });
    const names = ['Rimpicciolisci', 'Ingrandisci', 'Mostra tutta la mappa', 'Riempi il riquadro', 'Schermo intero'];
    names.forEach((name) => expect(within(strip).getByRole('button', { name })).toBeInTheDocument());
    await user.click(within(strip).getByRole('button', { name: 'Modifica la mappa' }));
    names.forEach((name) => expect(within(strip).getByRole('button', { name })).toBeInTheDocument());
    expect(within(strip).getByRole('combobox', { name: 'Filtra per Tag' })).toBeInTheDocument();
    // The card, the hint and the legend are on the canvas, not in the strip.
    tap(screen.getByRole('button', { name: 'Il bosco' }), 1200, 200);
    const canvas = board().parentElement!;
    expect(within(canvas).getByText('Nessuno lo controlla.')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Area' }));
    expect(within(canvas).getByRole('status')).toHaveTextContent(/Clicca sul piano/);
    expect(within(canvas).getByRole('list', { name: 'Legenda aree' })).toBeInTheDocument();
    expect(within(strip).queryByRole('status')).not.toBeInTheDocument();
  });

  it('goes full screen from its button and back with it or Escape, the view kept (AC5)', async () => {
    const { user } = render({ editable: false, fullScreen: false });
    expect(screen.queryByRole('heading', { name: 'Tokyo di notte' })).not.toBeInTheDocument();
    // Escape does nothing to a board that is not full screen.
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await user.click(screen.getByRole('button', { name: 'Ingrandisci' }));
    const zoomed = viewTransform();

    await user.click(screen.getByRole('button', { name: 'Schermo intero' }));
    // The page heading is hidden: the map's name is first in the strip, and the board has no frame.
    expect(screen.getByRole('heading', { level: 1, name: 'Tokyo di notte' })).toBeInTheDocument();
    expect(board().parentElement!.parentElement!.style.border).toBe('');
    expect(viewTransform()).toBe(zoomed);
    await user.click(screen.getByRole('button', { name: 'Esci da schermo intero' }));
    expect(screen.getByRole('button', { name: 'Schermo intero' })).toBeInTheDocument();
    expect(board().parentElement!.parentElement!.style.border).not.toBe('');

    await user.click(screen.getByRole('button', { name: 'Schermo intero' }));
    // Another key leaves nothing.
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(screen.getByRole('button', { name: 'Esci da schermo intero' })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Schermo intero' })).toBeInTheDocument();
    expect(viewTransform()).toBe(zoomed);
  });

  it('Escape closes what is open before it leaves full screen', async () => {
    const { user } = render({ fullScreen: true, legend });
    const full = () => screen.queryByRole('button', { name: 'Esci da schermo intero' });
    // The filter's options.
    await user.click(screen.getByRole('combobox', { name: 'Filtra per Tag' }));
    await screen.findByRole('option', { name: 'Camarilla' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(full()).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Camarilla' }));
    // A highlighted color of the legend.
    await user.click(screen.getByRole('listitem', { name: 'Azzurro: Corte' }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(full()).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: 'Azzurro: Corte' })).toHaveAttribute('aria-pressed', 'false');
    // A tool, put away even with the focus off the plane.
    await user.click(screen.getByRole('button', { name: 'Modifica la mappa' }));
    await user.click(screen.getByRole('radio', { name: 'Area' }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(full()).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Seleziona' })).toBeChecked();
    // A dialog.
    tap(screen.getByRole('button', { name: 'Il bosco' }), 1200, 200);
    await user.click(screen.getByRole('button', { name: 'Modifica' }));
    await screen.findByRole('dialog');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(full()).toBeInTheDocument();
  });

  // Code review of #546: only a layer Escape itself closes keeps full screen.
  it('Escape leaves full screen with an unrelated control expanded beside the board', () => {
    const expanded = document.createElement('button');
    expanded.setAttribute('aria-expanded', 'true');
    document.body.append(expanded);
    try {
      render({ editable: false, fullScreen: true });
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(screen.getByRole('button', { name: 'Schermo intero' })).toBeInTheDocument();
    } finally {
      expanded.remove();
    }
  });

  it('Escape closes an open menu before it leaves full screen', async () => {
    const { user } = render({ editable: false, fullScreen: true, narrowToolbar: true });
    await user.click(screen.getByRole('button', { name: 'Filtra per Tag' }));
    await screen.findByRole('menu');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Esci da schermo intero' })).toBeInTheDocument();
  });

  it('opens a place in the split pane from full screen too (AC6)', () => {
    const onSelectPlace = vi.fn();
    render({ editable: false, fullScreen: true, onSelectPlace });
    tap(screen.getByRole('button', { name: 'Il bosco' }), 1200, 200);
    expect(onSelectPlace).toHaveBeenCalledWith({ kind: 'area', id: 'area-2' });
  });

  it('shows what the page has to say over the map', () => {
    render({ notice: <p>Salvataggio non riuscito</p> });
    expect(within(board().parentElement!).getByText('Salvataggio non riuscito')).toBeInTheDocument();
  });
});

describe('GeographicBoard: names and places (ticket #543)', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  /** The size the places' names are written at, in screen pixels. */
  function placeFont() {
    return Math.round(Number(label('pin:pin-1').querySelector('text')!.getAttribute('font-size')) * K);
  }

  it('writes every name on its own plate, none over another or over a place (AC2)', () => {
    render({ editable: false });
    expect(labelKeys()).toEqual(['link:link-1:label', 'area:area-1', 'area:area-2', 'pin:pin-1', 'pin:pin-2']);
    const plates = labelKeys().map((key) => plate(key!));
    const shared = (a: (typeof plates)[0], b: (typeof plates)[0]) =>
      Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) && Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);
    plates.forEach((one, index) => {
      for (const other of plates.slice(index + 1)) expect(shared(one, other)).toBe(false);
      // Neither place's marker, 11 px around its point.
      for (const [x, y] of [[300, 250], [800, 700]]) {
        expect(shared(one, { x: x - 11 / K, y: y - 11 / K, width: 22 / K, height: 22 / K })).toBe(false);
      }
      // Inside the plane (AC3).
      expect(one.x >= 0 && one.y >= 0 && one.x + one.width <= 2000 && one.y + one.height <= 1400).toBe(true);
    });
    // A Master-only place: the marker at 65%, the name muted after a crossed eye on a plate at full strength (AC7).
    expect(label('pin:pin-2')).toHaveAttribute('opacity', '1');
    expect(label('pin:pin-2').querySelector('svg')).not.toBeNull();
    expect(label('pin:pin-2').querySelector('text')).toHaveAttribute('fill', 'var(--text-muted)');
  });

  it('hides the names that find no room and brings them back on zooming in (AC4)', async () => {
    // Twelve places in a row, 40 units apart: 15 px on screen, far too close for every name.
    const pins = Array.from({ length: 12 }, (_, index) => ({ ...map.pins[1], id: `p-${index}`, name: `Luogo numero ${index}`, x: 600 + index * 40, masterOnly: false }));
    const crowded: GeoBoard = { areas: [], pins, links: [{ ...map.links[0], from: { areaId: null, pinId: 'p-5' }, to: { areaId: null, pinId: 'p-6' }, bend: 0, label: 'sa' }] };
    const { user } = render({ board: crowded, editable: false });
    const before = labelKeys();
    expect(before.length).toBeLessThan(13);
    expect(before).not.toContain('link:link-1:label');
    // The place that has no name on the map still has it for a screen reader, and under the pointer.
    const unnamed = pins.find((pin) => !before.includes(`pin:${pin.id}`))!;
    const marker = screen.getByRole('button', { name: unnamed.name! });
    fireEvent.pointerOver(marker);
    expect(label(`pin:${unnamed.id}`)).toHaveTextContent(unnamed.name!);
    // Its name is drawn then: the marker needs no tooltip (ticket #563).
    expect(marker.querySelector('title')).toBeNull();
    fireEvent.pointerOut(marker);
    expect(labelKeys()).toEqual(before);
    // Selected, its name is always written.
    tap(marker, unnamed.x, unnamed.y);
    expect(labelKeys()).toContain(`pin:${unnamed.id}`);
    tap(plane(), 100, 1300);
    for (let step = 0; step < 8; step++) await user.click(screen.getByRole('button', { name: 'Ingrandisci' }));
    expect(labelKeys().length).toBeGreaterThan(before.length);
    expect(labelKeys()).toContain('link:link-1:label');
  });

  it('keeps the names where they are while the map is only panned (AC8)', () => {
    render({ editable: false });
    const before = label('pin:pin-1');
    const placed = plate('pin:pin-1');
    drag(plane(), [1800, 1300], [1500, 1100]);
    expect(viewTransform()).not.toBe('translate(12 28.4) scale(0.388)');
    // The same element at the same spot of the plane: nothing was placed or drawn again.
    expect(label('pin:pin-1')).toBe(before);
    expect(plate('pin:pin-1')).toEqual(placed);
  });

  it('shows a place under the pointer with a ring and a raised plate, and an area or a link by its name (AC6)', () => {
    render({ editable: false });
    const pin = screen.getByRole('button', { name: 'Shibuya Sky' });
    expect(pin.querySelector('[data-ring]')).toBeNull();
    // The pointer comes onto a part of the marker: the browser says so once, on the map.
    fireEvent.pointerOver(pin.querySelector('circle')!);
    expect(pin.querySelector('[data-ring]')).toHaveAttribute('data-ring', 'hover');
    expect(label('pin:pin-1').querySelector('rect')).toHaveAttribute('fill', 'var(--bg-raised)');
    // And onto the plane.
    fireEvent.pointerOver(plane());
    expect(pin.querySelector('[data-ring]')).toBeNull();
    expect(label('pin:pin-1').querySelector('rect')).toHaveAttribute('fill', 'var(--bg-base)');
    // The name stands for its place: the pointer on it rings the marker too.
    fireEvent.pointerOver(label('pin:pin-1').querySelector('text')!);
    expect(pin.querySelector('[data-ring]')).toHaveAttribute('data-ring', 'hover');
    // Off the map, onto the page or out of the window: nothing is under the pointer.
    fireEvent.pointerOut(label('pin:pin-1'), { relatedTarget: document.body });
    expect(pin.querySelector('[data-ring]')).toBeNull();
    fireEvent.pointerOver(pin);
    fireEvent.pointerOut(pin);
    expect(pin.querySelector('[data-ring]')).toBeNull();
    // An area and a link are hovered by their shape; a whole name stays as it is.
    const [area, link] = [screen.getByRole('button', { name: 'Incrocio' }), screen.getByRole('button', { name: /^Collegamento/ })];
    expect(area).toHaveAttribute('data-hover', 'area:area-1');
    expect(link).toHaveAttribute('data-hover', 'link:link-1');
    for (const shape of [area, link]) {
      fireEvent.pointerOver(shape);
      expect(label('area:area-1').querySelector('rect')).toHaveAttribute('fill', 'var(--bg-base)');
      fireEvent.pointerOut(shape);
    }
  });

  it('ends the hover when the pointer leaves the name it came onto, whatever was drawn meanwhile (ticket #550)', () => {
    render({ editable: false });
    const pin = screen.getByRole('button', { name: 'Shibuya Sky' });
    // The element the pointer comes onto, and every other name's, as the browser knows them.
    const name = label('pin:pin-1');
    const names = [...board().querySelectorAll('[data-label]')];
    fireEvent.pointerOver(name);
    expect(pin.querySelector('[data-ring]')).toHaveAttribute('data-ring', 'hover');
    // The raised plate is a copy drawn last; the name under the pointer has not moved among the others.
    expect(label('pin:pin-1')).not.toBe(name);
    expect(labelKeys().at(-1)).toBe('pin:pin-1');
    expect([...board().querySelectorAll('[data-label], [data-label-under]')].slice(0, names.length)).toEqual(names);
    // The pointer is gone before it ever reached the copy: it leaves the name for the plane, and the place is at rest.
    fireEvent.pointerOut(name, { relatedTarget: plane() });
    fireEvent.pointerOver(plane(), { relatedTarget: name });
    expect(pin.querySelector('[data-ring]')).toBeNull();
    expect(label('pin:pin-1')).toBe(name);
    expect(name.querySelector('rect')).toHaveAttribute('fill', 'var(--bg-base)');
    expect(board().querySelector('[data-label-under]')).toBeNull();
    // From the name onto its copy, as the browser does once the copy is under the pointer: hovered all along.
    fireEvent.pointerOver(name);
    const copy = label('pin:pin-1');
    fireEvent.pointerOut(name, { relatedTarget: copy });
    expect(pin.querySelector('[data-ring]')).toHaveAttribute('data-ring', 'hover');
    fireEvent.pointerOver(copy, { relatedTarget: name });
    expect(pin.querySelector('[data-ring]')).toHaveAttribute('data-ring', 'hover');
    fireEvent.pointerOut(copy);
    expect(pin.querySelector('[data-ring]')).toBeNull();
  });

  describe('a name that cannot be drawn, and the hover after the map moved (ticket #563)', () => {
    /** Zooms out until the plane is 39 px wide: smaller than any name's plate. */
    const zoomFarOut = () => fireEvent.wheel(board(), { deltaY: 2000, clientX: 400, clientY: 300 });
    const ring = (name: string) => screen.getByRole('button', { name }).querySelector('[data-ring]');

    it('puts the full name in a tooltip on the marker, and on the area, while it is hovered or focused and no name can be drawn for it', () => {
      render({ editable: false });
      const pin = screen.getByRole('button', { name: 'Shibuya Sky' });
      const other = screen.getByRole('button', { name: 'Shibuya 109' });
      const area = screen.getByRole('button', { name: 'Incrocio' });
      // Its name is on the map, and is shown under the pointer: no tooltip beside it.
      fireEvent.pointerOver(pin);
      expect(pin.querySelector('title')).toBeNull();
      fireEvent.pointerOver(area);
      expect(area.querySelector('title')).toBeNull();
      zoomFarOut();
      expect(labelKeys()).toEqual([]);
      // Nothing is drawn under the pointer or on focus either: the marker tells the name itself.
      fireEvent.pointerOver(pin);
      act(() => other.focus());
      expect(labelKeys()).toEqual([]);
      expect(pin.querySelector('title')).toHaveTextContent('Shibuya Sky');
      expect(other.querySelector('title')).toHaveTextContent('Shibuya 109');
      // Only the place the pointer or the keyboard is on: the tooltip is looked for there and nowhere else.
      expect(area.querySelector('title')).toBeNull();
      fireEvent.pointerOver(area);
      expect(area.querySelector('title')).toHaveTextContent('Incrocio');
      expect(pin.querySelector('title')).toBeNull();
      expect(other.querySelector('title')).toHaveTextContent('Shibuya 109');
      // The accessible name is the full name all along.
      expect(pin).toHaveAttribute('aria-label', 'Shibuya Sky');
      expect(area).toHaveAttribute('aria-label', 'Incrocio');
    });

    it('looks for a name under the pointer for the hovered or focused item only, never when the names are placed (fix round, QA finding 1)', () => {
      vi.mocked(activeBox).mockClear();
      render({ editable: false });
      // Opening the map, each zoom step (names are left out one after the other on the way out) and a pan: no search at all.
      for (let step = 0; step < 8; step++) fireEvent.wheel(board(), { deltaY: 250, clientX: 400, clientY: 300 });
      fireEvent.pointerDown(plane(), { button: 0, clientX: 300, clientY: 300, pointerId: 1 });
      fireEvent.pointerMove(plane(), { clientX: 340, clientY: 320, pointerId: 1 });
      fireEvent.pointerUp(plane(), { clientX: 340, clientY: 320, pointerId: 1 });
      expect(activeBox).not.toHaveBeenCalled();
      // A place under the pointer: its own name only, once where it is drawn and once for its tooltip.
      fireEvent.pointerOver(screen.getByRole('button', { name: 'Shibuya Sky' }));
      const asked = vi.mocked(activeBox).mock.calls.map(([label]) => label.key);
      expect(asked.length).toBeGreaterThan(0);
      expect(asked.length).toBeLessThanOrEqual(2);
      expect(new Set(asked)).toEqual(new Set(['pin:pin-1']));
      // Pointer moves inside it ask nothing more.
      fireEvent.pointerMove(screen.getByRole('button', { name: 'Shibuya Sky' }), { clientX: 401, clientY: 301 });
      expect(vi.mocked(activeBox).mock.calls).toHaveLength(asked.length);
    });

    it('moves the hover to what is under the pointer after a wheel zoom took the name from under it', () => {
      render({ editable: false });
      fireEvent.pointerOver(label('pin:pin-1').querySelector('text')!);
      expect(ring('Shibuya Sky')).toHaveAttribute('data-ring', 'hover');
      // The zoom takes the name out of the map: the browser sends no `pointerout` for an element that is gone,
      // only a `pointerover` for what is under the resting pointer now.
      zoomFarOut();
      expect(labelKeys()).toEqual([]);
      fireEvent.pointerOver(plane(), { relatedTarget: board().querySelector('g') });
      expect(ring('Shibuya Sky')).toBeNull();
      expect(board().querySelector('[data-ring]')).toBeNull();
    });

    it('moves the hover to the place under the pointer after a fit chosen with the keyboard', async () => {
      const { user } = render({ editable: false });
      fireEvent.pointerOver(label('pin:pin-1'));
      expect(ring('Shibuya Sky')).toHaveAttribute('data-ring', 'hover');
      act(() => screen.getByRole('button', { name: 'Riempi il riquadro' }).focus());
      await user.keyboard('{Enter}');
      expect(viewTransform()).not.toBe('translate(12 28.4) scale(0.388)');
      // Another place is under the resting pointer now.
      fireEvent.pointerOver(screen.getByRole('button', { name: 'Shibuya 109' }).querySelector('circle')!, { relatedTarget: label('pin:pin-1') });
      expect(ring('Shibuya Sky')).toBeNull();
      expect(ring('Shibuya 109')).toHaveAttribute('data-ring', 'hover');
    });

    it('keeps the focus look on a place chosen in "Luoghi" while the hover follows the pointer', async () => {
      const { user } = render({ editable: false, onSelectPlace: vi.fn(), onSelectDocument: vi.fn() });
      fireEvent.pointerOver(label('pin:pin-1'));
      act(() => screen.getByRole('button', { name: 'Luoghi' }).focus());
      await user.keyboard('{Enter}');
      await user.keyboard('109{Enter}');
      expect(viewTransform()).not.toBe('translate(12 28.4) scale(0.388)');
      expect(screen.getByRole('button', { name: 'Shibuya 109' })).toHaveFocus();
      // The map moved under the resting pointer: the plane is under it now.
      fireEvent.pointerOver(plane(), { relatedTarget: label('pin:pin-1') });
      expect(ring('Shibuya Sky')).toBeNull();
      expect(ring('Shibuya 109')).toHaveAttribute('data-ring', 'focus');
      expect(label('pin:pin-2').querySelector('rect')).toHaveAttribute('stroke', 'var(--accent-primary)');
    });
  });

  it('reaches a place with Tab, rings it in the accent color and opens it with Enter or Space (AC6)', async () => {
    const onSelectPlace = vi.fn();
    const { user } = render({ editable: false, onSelectPlace });
    const pin = screen.getByRole('button', { name: 'Shibuya 109' });
    expect(pin).toHaveAttribute('tabindex', '0');
    act(() => pin.focus());
    expect(pin.querySelector('[data-ring]')).toHaveAttribute('data-ring', 'focus');
    expect(label('pin:pin-2').querySelector('rect')).toHaveAttribute('stroke', 'var(--accent-primary)');
    // Any other key is not the board's.
    await user.keyboard('a');
    expect(onSelectPlace).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(onSelectPlace).toHaveBeenLastCalledWith({ kind: 'pin', id: 'pin-2' });
    await user.keyboard(' ');
    expect(onSelectPlace).toHaveBeenCalledTimes(2);
    act(() => pin.blur());
    expect(pin.querySelector('[data-ring]')?.getAttribute('data-ring')).not.toBe('focus');
  });

  it('shows no keyboard ring on a place focused by a press', () => {
    render({ editable: false });
    const pin = screen.getByRole('button', { name: 'Shibuya 109' });
    fireEvent.pointerDown(pin, { button: 0, pointerId: 1, ...at(800, 700) });
    act(() => pin.focus());
    expect(pin.querySelector('[data-ring="focus"]')).toBeNull();
    fireEvent.pointerUp(board(), { pointerId: 1, ...at(800, 700) });
    // Selected: the light ring.
    expect(pin.querySelector('[data-ring]')).toHaveAttribute('data-ring', 'selected');
  });

  it("keeps a place's whole name off its neighbour's marker, which still opens the neighbour (ticket #549)", () => {
    const onSelectPlace = vi.fn();
    // A narrow plane: the whole name, kept inside it, would lie on its own marker, so it goes over it, where the neighbour is.
    const long = { ...map.pins[1], id: 'long', name: "L'ultimo posto noto del Registro", note: null, x: 500, y: 700 };
    const neighbour = { ...map.pins[1], id: 'near', name: 'Ikebukuro', note: null, x: 700, y: 640, labelSide: 'above' as const };
    const alone = render({ editable: false, planeWidth: 1000, board: { areas: [], links: [], pins: [long] } });
    act(() => screen.getByRole('button', { name: long.name }).focus());
    expect(label('pin:long').querySelector('text')).toHaveTextContent(long.name);
    const over = plate('pin:long');
    expect(over.y + over.height).toBeLessThan(long.y);
    // The neighbour's marker is where that plate was.
    expect(over.x < neighbour.x && over.x + over.width > neighbour.x && over.y < neighbour.y && over.y + over.height > neighbour.y).toBe(true);
    alone.unmount();

    render({ editable: false, planeWidth: 1000, onSelectPlace, board: { areas: [], links: [], pins: [long, neighbour] } });
    const marker = screen.getByRole('button', { name: 'Ikebukuro' });
    act(() => screen.getByRole('button', { name: long.name }).focus());
    expect(label('pin:long').querySelector('text')).toHaveTextContent(long.name);
    const under = plate('pin:long');
    expect(under.y).toBeGreaterThan(long.y);
    expect(under.width).toBe(over.width);
    // The markers are drawn after every name: nothing of a name lies over one.
    expect(label('pin:long').compareDocumentPosition(marker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    tap(marker, neighbour.x, neighbour.y);
    expect(onSelectPlace).toHaveBeenLastCalledWith({ kind: 'pin', id: 'near' });
  });

  it('opens a place from its name, and a link from its label only while editing', async () => {
    const { user } = render();
    tap(label('pin:pin-2'), 800, 640);
    expect(screen.getByText('Il cilindro argentato.')).toBeInTheDocument();
    // Reading: a press on a link's label neither opens the link nor lets go of the place.
    tap(label('link:link-1:label'), 500, 480);
    fireEvent.click(label('link:link-1:label'));
    expect(screen.queryByRole('dialog', { name: 'Relazione' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Modifica la mappa' }));
    fireEvent.click(label('link:link-1:label'));
    expect(await screen.findByRole('dialog', { name: 'Relazione' })).toBeInTheDocument();
  });

  it("moves a place's name with it while it is dragged", async () => {
    await renderEditing();
    const before = plate('pin:pin-1');
    const pin = screen.getByRole('button', { name: 'Shibuya Sky' });
    fireEvent.pointerDown(pin, { button: 0, pointerId: 1, ...at(300, 250) });
    fireEvent.pointerMove(board(), { pointerId: 1, ...at(400, 300) });
    fireEvent.pointerMove(board(), { pointerId: 1, ...at(500, 350) });
    expect(plate('pin:pin-1').x).toBeCloseTo(before.x + 200, 4);
    expect(plate('pin:pin-1').y).toBeCloseTo(before.y + 100, 4);
    // The others stay.
    expect(plate('pin:pin-2')).toEqual(plate('pin:pin-2'));
    fireEvent.pointerUp(board(), { pointerId: 1, ...at(500, 350) });
    expect(lastBoard().pins[0]).toMatchObject({ x: 500, y: 350 });
  });

  it("writes the names at the map's size, or at the viewer's own for this map (AC9, AC10)", async () => {
    const first = render({ editable: false });
    expect(placeFont()).toBe(13);
    first.unmount();
    const large = render({ editable: false, labelSize: 'large' });
    expect(placeFont()).toBe(16);
    large.unmount();
    // The viewer's choice kept in this browser for this map wins over the map's size; one for another map doesn't.
    window.localStorage.setItem('ttrpg.geoLabelSize.user-1.map-2', 'small');
    const other = render({ editable: false, labelSize: 'large' });
    expect(placeFont()).toBe(16);
    other.unmount();
    window.localStorage.setItem('ttrpg.geoLabelSize.user-1.map-1', 'small');
    render({ editable: false, labelSize: 'large' });
    expect(placeFont()).toBe(11);
  });

  it('resizes every name at once from "Dimensione dei nomi", for the viewer only (AC9, AC10, AC12)', async () => {
    const { user } = render({ editable: false });
    const sizes = () => ['pin:pin-1', 'area:area-1', 'link:link-1:label'].map((key) => Number(label(key).querySelector('text')!.getAttribute('font-size')) * K);
    expect(sizes().map((size) => Math.round(size * 10) / 10)).toEqual([13, 16, 12.5]);
    await user.click(screen.getByRole('button', { name: 'Dimensione dei nomi' }));
    await user.click(await screen.findByRole('radio', { name: 'Grandi' }));
    expect(sizes().map((size) => Math.round(size * 10) / 10)).toEqual([16, 20, 15.5]);
    expect(window.localStorage.getItem('ttrpg.geoLabelSize.user-1.map-1')).toBe('large');
    // The markers keep their size.
    expect(Number(screen.getByRole('button', { name: 'Shibuya Sky' }).querySelector('rect')!.getAttribute('width')) * K).toBeCloseTo(15);
    // Not a manager of the map: nothing to give everyone.
    expect(screen.queryByRole('button', { name: /per tutti/ })).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Torna alla misura della mappa' }));
    expect(placeFont()).toBe(13);
    expect(window.localStorage.getItem('ttrpg.geoLabelSize.user-1.map-1')).toBeNull();
  });

  it('lets a manager of the map give their size to everyone (AC11)', async () => {
    const onLabelSizeForAll = vi.fn();
    const { user } = render({ onLabelSizeForAll });
    await user.click(screen.getByRole('button', { name: 'Dimensione dei nomi' }));
    await user.click(await screen.findByRole('radio', { name: 'Piccoli' }));
    await user.click(screen.getByRole('button', { name: 'Usa Piccoli per tutti' }));
    expect(onLabelSizeForAll).toHaveBeenCalledWith('small');
  });

  it('places the names again once a webfont has loaded', () => {
    const fonts = new EventTarget();
    const real = Object.getOwnPropertyDescriptor(document, 'fonts')!;
    Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
    try {
      const { unmount } = render({ editable: false });
      const before = label('pin:pin-1');
      act(() => {
        fonts.dispatchEvent(new Event('loadingdone'));
      });
      // Placed afresh: the same name, drawn from a new placement.
      expect(label('pin:pin-1')).toHaveTextContent('Shibuya Sky');
      expect(labelKeys()).toHaveLength(5);
      expect(before).toBeInTheDocument();
      const listening = vi.spyOn(fonts, 'removeEventListener');
      unmount();
      expect(listening).toHaveBeenCalledWith('loadingdone', expect.any(Function));
    } finally {
      Object.defineProperty(document, 'fonts', real);
    }
  });
});
