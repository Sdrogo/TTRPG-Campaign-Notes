import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GeographicBoard } from '../../../components/maps/GeographicBoard';
import { toGeoMapDetail, type RawGeoMapDetail } from '../../../lib/geoMaps';
import { rawGeoMapDetail } from '../../fixtures';
import { GEO_PERF_BOARDS, extendGeoMap, type GeoPerfTotals } from '../../geoPerfBoard';
import { renderWithProviders } from '../../utils';

// Ticket #569 (AC12): the work of a hover change, of a focus change and of a
// drag step is counted, not timed (timings differ from one machine to
// another). What is counted is what is drawn again: a place's marker each
// time `GeoPinMarker` runs, a link each time its curve is turned into a path
// (`curvePath`, once per link drawn). Both are counted around the real ones.
const drawn = vi.hoisted(() => ({ markers: 0, links: 0 }));

vi.mock('../../../components/maps/GeoPinMarker', async (original) => {
  const actual = await original<typeof import('../../../components/maps/GeoPinMarker')>();
  return {
    ...actual,
    GeoPinMarker: (props: Parameters<typeof actual.GeoPinMarker>[0]) => {
      drawn.markers += 1;
      return actual.GeoPinMarker(props);
    },
  };
});

vi.mock('../../../lib/geoMaps', async (original) => {
  const actual = await original<typeof import('../../../lib/geoMaps')>();
  return {
    ...actual,
    curvePath: (...args: Parameters<typeof actual.curvePath>) => {
      drawn.links += 1;
      return actual.curvePath(...args);
    },
  };
});

vi.mock('../../../lib/auth', async (original) => ({
  ...(await original<typeof import('../../../lib/auth')>()),
  signedInUserId: () => 'user-1',
}));

/** The fixture's map (plane 2000 × 1400) filled to `totals` items in all. */
function boardOf(totals: GeoPerfTotals) {
  const raw = rawGeoMapDetail() as unknown as RawGeoMapDetail;
  const map = toGeoMapDetail(extendGeoMap(raw, totals));
  expect([map.areas.length, map.pins.length, map.links.length]).toEqual([totals.areas, totals.pins, totals.links]);
  return { areas: map.areas, pins: map.pins, links: map.links };
}

/** The board with `totals` items in all, for reading unless `editable`. Nothing is counted yet. */
function renderBoard(totals: GeoPerfTotals, editable = false) {
  const shown = boardOf(totals);
  renderWithProviders(
    <GeographicBoard
      roomId="room-1"
      mapId="map-1"
      board={shown}
      planeWidth={2000}
      planeHeight={1400}
      backgroundUrl={null}
      editable={editable}
      isMaster
      documents={[]}
      tags={[]}
      onChange={vi.fn()}
    />,
  );
  return shown;
}

const board = () => screen.getByRole('application', { name: 'Mappa geografica' });
const place = (index: number) => board().querySelectorAll<SVGGElement>('[data-pin]')[index];
const plane = () => board().querySelector('rect')!;
const view = () => board().querySelector('g')!.getAttribute('transform');

/** What a step draws again, and the count set back for the next one. */
function redrawn() {
  const counted = { ...drawn };
  drawn.markers = 0;
  drawn.links = 0;
  return counted;
}

/** The steps of the ticket on a board of `totals`: what each draws again. */
function steps(totals: GeoPerfTotals) {
  // One board at a time in the page, also when a test asks for two.
  cleanup();
  renderBoard(totals);
  // Every place and link was drawn once to begin with: exactly once.
  expect(redrawn()).toEqual({ markers: totals.pins, links: totals.links });
  const counts: Record<string, { markers: number; links: number }> = {};

  // The pointer onto a place: it takes the hover look.
  fireEvent.pointerOver(place(40).querySelector('circle')!);
  expect(place(40).querySelector('[data-ring="hover"]')).not.toBeNull();
  counts.hoverOn = redrawn();
  // From that place straight onto another.
  fireEvent.pointerOver(place(41).querySelector('circle')!, { relatedTarget: place(40) });
  expect(place(40).querySelector('[data-ring]')).toBeNull();
  expect(place(41).querySelector('[data-ring="hover"]')).not.toBeNull();
  counts.hoverAcross = redrawn();
  // And off, onto the empty plane.
  fireEvent.pointerOver(plane(), { relatedTarget: place(41) });
  expect(board().querySelector('[data-ring]')).toBeNull();
  counts.hoverOff = redrawn();

  // The keyboard's focus from one place to the next.
  fireEvent.focus(place(40));
  expect(place(40).querySelector('[data-ring="focus"]')).not.toBeNull();
  counts.focusOn = redrawn();
  fireEvent.blur(place(40));
  fireEvent.focus(place(41));
  expect(place(40).querySelector('[data-ring]')).toBeNull();
  expect(place(41).querySelector('[data-ring="focus"]')).not.toBeNull();
  counts.focusNext = redrawn();
  fireEvent.blur(place(41));
  counts.focusOff = redrawn();

  // A drag of the map: every pointer move shifts the view.
  fireEvent.pointerDown(plane(), { button: 0, pointerId: 1, clientX: 400, clientY: 300 });
  for (let move = 1; move <= 10; move += 1) {
    const before = view();
    fireEvent.pointerMove(board(), { pointerId: 1, clientX: 400 - move * 10, clientY: 300 });
    expect(view()).not.toBe(before);
  }
  fireEvent.pointerUp(board(), { pointerId: 1, clientX: 300, clientY: 300 });
  counts.drag = redrawn();
  return counts;
}

describe('GeographicBoard: the work of a hover, a focus change and a drag (ticket #569)', () => {
  beforeEach(() => {
    drawn.markers = 0;
    drawn.links = 0;
  });

  it('draws again only the place that gains or loses the look, and nothing during a drag, on a 300-place board', () => {
    const counts = steps(GEO_PERF_BOARDS[300]);
    // One place changes its ring, or two: never a number that follows the board's size. No link is drawn again.
    expect(counts.hoverOn).toEqual({ markers: 1, links: 0 });
    expect(counts.hoverAcross).toEqual({ markers: 2, links: 0 });
    expect(counts.hoverOff).toEqual({ markers: 1, links: 0 });
    expect(counts.focusOn).toEqual({ markers: 1, links: 0 });
    expect(counts.focusNext).toEqual({ markers: 2, links: 0 });
    expect(counts.focusOff).toEqual({ markers: 1, links: 0 });
    // Ten pointer moves of a drag: no place and no link drawn again.
    expect(counts.drag).toEqual({ markers: 0, links: 0 });
  });

  it('does the same work whatever the number of places', () => {
    expect(steps(GEO_PERF_BOARDS[50])).toEqual(steps(GEO_PERF_BOARDS[300]));
  });
});

describe('GeographicBoard: the work of opening, of a zoom step and of dragging a place (ticket #569)', () => {
  beforeEach(() => {
    drawn.markers = 0;
    drawn.links = 0;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('draws the content once the canvas is measured, and not for the fallback size first', () => {
    // A canvas the browser lays out: its size comes with the first `ResizeObserver` entry.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 1000, height: 700, top: 0, left: 0 } as DOMRect);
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
    const totals = GEO_PERF_BOARDS[300];
    renderBoard(totals);
    // The frame and the plane are there; no place, no link and no name yet.
    expect(plane()).not.toBeNull();
    expect(board().querySelector('[data-pin], [data-hover], [data-label]')).toBeNull();
    expect(redrawn()).toEqual({ markers: 0, links: 0 });

    act(() =>
      observers
        .filter((observer) => observer.targets.includes(board().parentElement!))
        .forEach((observer) => observer.callback([{ contentRect: { width: 1000, height: 700 } } as ResizeObserverEntry], {} as ResizeObserver)),
    );
    // Everything at once, for the zoom that fits the canvas: 2000 × 1400 in 1000 × 700, 12 px clear of its edges.
    expect(view()).toBe(`translate(${(1000 - 2000 * (676 / 1400)) / 2} 12) scale(${676 / 1400})`);
    expect(board().querySelectorAll('[data-pin]')).toHaveLength(totals.pins);
    expect(board().querySelector('[data-label]')).not.toBeNull();
    expect(redrawn()).toEqual({ markers: totals.pins, links: totals.links });
  });

  it('draws every place and every link once at a zoom step, not twice', () => {
    const totals = GEO_PERF_BOARDS[300];
    renderBoard(totals);
    redrawn();
    fireEvent.wheel(board(), { deltaY: 100, clientX: 400, clientY: 300 });
    expect(redrawn()).toEqual({ markers: totals.pins, links: totals.links });
    // The markers keep their size on screen: 15 px for a Document's diamond, at the new zoom.
    const k = Number(/scale\((\S+)\)/.exec(view()!)![1]);
    expect(Number(screen.getByRole('button', { name: 'Shibuya Sky' }).querySelector('rect')!.getAttribute('width')) * k).toBeCloseTo(15);
  });

  it('draws again, while a place is dragged to a new spot, only that place and the links that end on it', async () => {
    const totals = GEO_PERF_BOARDS[300];
    const shown = renderBoard(totals, true);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Modifica la mappa' }));
    const pin = shown.pins[40];
    const ends = shown.links.filter((link) => link.from.pinId === pin.id || link.to.pinId === pin.id).length;
    expect(ends).toBeGreaterThan(0);
    redrawn();
    // The fixture's view: scale 0.388, shifted by (12, 28.4).
    const at = (x: number, y: number) => ({ clientX: 12 + x * 0.388, clientY: 28.4 + y * 0.388 });
    fireEvent.pointerDown(place(40), { button: 0, pointerId: 1, ...at(pin.x, pin.y) });
    fireEvent.pointerMove(board(), { pointerId: 1, ...at(pin.x + 50, pin.y + 50) });
    expect(redrawn()).toEqual({ markers: 1, links: ends });
    fireEvent.pointerMove(board(), { pointerId: 1, ...at(pin.x + 100, pin.y + 100) });
    expect(redrawn()).toEqual({ markers: 1, links: ends });
    fireEvent.pointerUp(board(), { pointerId: 1, ...at(pin.x + 100, pin.y + 100) });
  });
});
