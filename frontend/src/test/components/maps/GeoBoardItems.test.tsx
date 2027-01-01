import { act, fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GeoAreaShapes, GeoLinkShapes, GeoPinShapes } from '../../../components/maps/GeoBoardItems';
import { createGeoActiveStore } from '../../../lib/geoActive';
import { linkLine, placeName, toGeoMapDetail, trimLink, type RawGeoMapDetail } from '../../../lib/geoMaps';
import { rawGeoMapDetail } from '../../fixtures';

// The board's own tests cover what these draw through the board; here, what
// each layer does with what it is given (ticket #569).
const map = toGeoMapDetail(rawGeoMapDetail() as unknown as RawGeoMapDetail);
const inSvg = (children: React.ReactNode) => render(<svg>{children}</svg>);

describe('GeoAreaShapes', () => {
  const props = {
    areas: map.areas,
    s: 1,
    selected: null,
    linkStart: null,
    outlinedDocumentId: null,
    tagId: null,
    highlight: null,
    named: new Set(map.areas.map((area) => area.id)),
    active: createGeoActiveStore(),
    isNameless: () => false,
    shaping: false,
    onPress: vi.fn(),
  };

  it('fades what a legend row or the Tag filter leaves out, and mutes what only the Master sees', () => {
    const [first, second] = map.areas;
    const areas = [first, { ...second, masterOnly: true, color: first.color === 'red' ? ('blue' as const) : ('red' as const) }];
    const { container, rerender } = inSvg(<GeoAreaShapes {...props} areas={areas} />);
    const opacities = () => [...container.querySelectorAll('polygon')].map((shape) => shape.getAttribute('opacity'));
    expect(opacities()).toEqual(['1', '0.65']);
    // The first area's color is highlighted: the other steps back (spec 77b Decision 7).
    rerender(<svg><GeoAreaShapes {...props} areas={areas} highlight={first.color} /></svg>);
    expect(opacities()).toEqual(['1', '0.2']);
    // No area has the Tag: both do.
    rerender(<svg><GeoAreaShapes {...props} areas={areas} tagId="no-such-tag" /></svg>);
    expect(opacities()).toEqual(['0.2', '0.2']);
  });

  it('thickens the selected area and the first end of a link being drawn, and presses as its item', () => {
    const onPress = vi.fn();
    const [first, second] = map.areas;
    const { container } = inSvg(<GeoAreaShapes {...props} selected={`area:${first.id}`} linkStart={`area:${second.id}`} shaping onPress={onPress} />);
    const shapes = container.querySelectorAll('polygon');
    expect([...shapes].slice(0, 2).map((shape) => [shape.getAttribute('stroke-width'), shape.getAttribute('aria-pressed')])).toEqual([['4', 'true'], ['4', 'true']]);
    expect(shapes[0].style.cursor).toBe('move');
    fireEvent.pointerDown(shapes[1]);
    expect(onPress).toHaveBeenCalledWith(expect.anything(), { kind: 'area', id: second.id });
  });

  it('tells a name with a tooltip when it is not written on the map, or cannot be drawn under the pointer', () => {
    const active = createGeoActiveStore();
    const [first] = map.areas;
    const isNameless = vi.fn(() => true);
    const { container, rerender } = inSvg(<GeoAreaShapes {...props} areas={[first]} active={active} isNameless={isNameless} />);
    expect(container.querySelector('title')).toBeNull();
    // Asked only for the item the pointer is on.
    act(() => active.set({ hovered: 'area:other' }));
    expect(isNameless).not.toHaveBeenCalled();
    act(() => active.set({ hovered: `area:${first.id}` }));
    expect(isNameless).toHaveBeenCalledWith(`area:${first.id}`);
    expect(container.querySelector('title')).toHaveTextContent(placeName(first));
    act(() => active.set({ hovered: null }));
    expect(container.querySelector('title')).toBeNull();
    // An area whose name is not written on the map tells it all along.
    rerender(<svg><GeoAreaShapes {...props} areas={[first]} active={active} isNameless={isNameless} named={new Set()} /></svg>);
    expect(container.querySelector('title')).toHaveTextContent(placeName(first));
  });
});

describe('GeoLinkShapes', () => {
  const link = map.links[0];
  const shapes = [{ link, curve: trimLink(map, link, linkLine(map, link)!, 10) }];

  it('draws a link again when its curve is another one, not when the same curve is worked out again', () => {
    const onOpen = vi.fn();
    const { container, rerender } = inSvg(<GeoLinkShapes shapes={shapes} board={map} s={1} selectedId={null} opens onOpen={onOpen} />);
    const path = () => container.querySelector('path')!;
    const before = path().getAttribute('d');
    const again = [{ link, curve: trimLink(map, link, linkLine(map, link)!, 10) }];
    rerender(<svg><GeoLinkShapes shapes={again} board={map} s={1} selectedId={null} opens onOpen={onOpen} /></svg>);
    expect(path().getAttribute('d')).toBe(before);
    const moved = [{ link, curve: { ...again[0].curve, control: { x: again[0].curve.control.x + 30, y: again[0].curve.control.y } } }];
    rerender(<svg><GeoLinkShapes shapes={moved} board={map} s={1} selectedId={link.id} opens onOpen={onOpen} /></svg>);
    expect(path().getAttribute('d')).not.toBe(before);
    fireEvent.click(path());
    expect(onOpen).toHaveBeenCalledWith(link.id);
  });
});

describe('GeoPinShapes', () => {
  it('follows the pointer and the keyboard from the store, each place for itself', () => {
    const active = createGeoActiveStore();
    const handlers = { onPress: vi.fn(), onFocus: vi.fn(), onBlur: vi.fn(), onOpen: vi.fn() };
    const [first, second] = map.pins;
    const { container } = inSvg(
      <GeoPinShapes pins={[first, second]} s={1} active={active} selected={null} linkStart={`pin:${second.id}`} tagId={null} isNameless={(item) => item === `pin:${first.id}`} shaping={false} {...handlers} />,
    );
    const pins = container.querySelectorAll<SVGGElement>('[data-pin]');
    const rings = () => [...pins].map((pin) => pin.querySelector('[data-ring]')?.getAttribute('data-ring') ?? null);
    // The first end of a link being drawn looks selected.
    expect(rings()).toEqual([null, 'selected']);
    // The store says what is hovered and focused; a nameless place under the pointer tells its name with a tooltip.
    act(() => active.set({ hovered: `pin:${first.id}`, focused: `pin:${second.id}` }));
    expect(rings()).toEqual(['hover', 'focus']);
    expect(pins[0].querySelector('title')).toHaveTextContent(placeName(first));
    expect(pins[1].querySelector('title')).toBeNull();
    act(() => active.set({ hovered: `pin:${second.id}` }));
    expect(rings()).toEqual([null, 'hover']);
    expect(pins[0].querySelector('title')).toBeNull();
    act(() => active.set({ hovered: null, focused: null }));
    expect(rings()).toEqual([null, 'selected']);
    // The place's own handlers go to the board.
    fireEvent.pointerDown(pins[0]);
    expect(handlers.onPress).toHaveBeenCalledWith(expect.anything(), { kind: 'pin', id: first.id });
    fireEvent.focus(pins[1]);
    expect(handlers.onFocus).toHaveBeenCalledWith(`pin:${second.id}`);
    fireEvent.blur(pins[1]);
    expect(handlers.onBlur).toHaveBeenCalled();
    fireEvent.keyDown(pins[1], { key: 'a' });
    expect(handlers.onOpen).not.toHaveBeenCalled();
    fireEvent.keyDown(pins[1], { key: ' ' });
    expect(handlers.onOpen).toHaveBeenCalledWith(second);
  });
});
