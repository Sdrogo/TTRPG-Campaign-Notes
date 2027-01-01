import { act, fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GeoLabelLayer, type GeoLabelLayerProps } from '../../../components/maps/GeoLabelLayer';
import { LABEL_STYLES, labelItemKey, type PlacedLabel } from '../../../lib/geoLabels';

// Ten pixels a character, one plane unit a pixel.
const measure = (text: string) => text.length * 10;

function placed(overrides: Partial<PlacedLabel> = {}): PlacedLabel {
  return {
    key: 'pin:pin-1',
    kind: 'pin',
    itemId: 'pin-1',
    box: { x: 100, y: 100, width: 62, height: 20 },
    anchor: 'start',
    text: 'Ginza',
    full: 'Ginza',
    subtitle: null,
    masterOnly: false,
    color: null,
    hidden: false,
    ...overrides,
  };
}

const cut = placed({ key: 'pin:long', itemId: 'long', text: "L'ultimo posto…", full: "L'ultimo posto noto del Registro", box: { x: 300, y: 100, width: 162, height: 20 } });
const areaName = placed({ key: 'area:area-1', kind: 'area', itemId: 'area-1', anchor: 'middle', text: 'Shibuya', full: 'Shibuya', subtitle: 'Mille telefoni', box: { x: 100, y: 300, width: 156, height: 40 } });
const linkLabel = placed({ key: 'link:link-1:label', kind: 'link', itemId: 'link-1', anchor: 'middle', text: 'serve', full: 'serve', color: 'gold', box: { x: 100, y: 500, width: 74, height: 20 } });

function layer(props: Partial<GeoLabelLayerProps> = {}) {
  const handlers = { onPress: vi.fn(), onOpenLink: vi.fn() };
  const tree = (changes: Partial<GeoLabelLayerProps>) => (
    <svg>
      <GeoLabelLayer
        labels={[placed()]}
        s={1}
        style={LABEL_STYLES.medium}
        measure={measure}
        planeWidth={2000}
        planeHeight={1400}
        markers={[]}
        hovered={null}
        focused={null}
        selected={null}
        faded={new Set()}
        shifts={null}
        linksOpen={false}
        shaping={false}
        {...handlers}
        {...props}
        {...changes}
      />
    </svg>
  );
  const { container, rerender } = render(tree({}));
  const label = (key: string) => container.querySelector(`[data-label="${key}"]`);
  const keys = () => [...container.querySelectorAll('[data-label]')].map((node) => node.getAttribute('data-label'));
  /** The name left in place, unseen, under its raised or focused copy. */
  const under = (key: string) => container.querySelector(`[data-label-under="${key}"]`);
  return { ...handlers, label, keys, under, container, update: (changes: Partial<GeoLabelLayerProps>) => rerender(tree(changes)) };
}

describe('GeoLabelLayer (ticket #543)', () => {
  it("names an item by its kind and id, whichever of a link's labels it is", () => {
    expect(labelItemKey(linkLabel)).toBe('link:link-1');
    expect(labelItemKey(placed())).toBe('pin:pin-1');
  });

  it('writes each name on a plate of the page color at 90%', () => {
    const { label } = layer({ labels: [linkLabel, areaName, placed()] });
    const plate = label('pin:pin-1')!.querySelector('rect')!;
    expect(plate).toHaveAttribute('fill', 'var(--bg-base)');
    expect(plate).toHaveAttribute('fill-opacity', '0.9');
    expect(plate).toHaveAttribute('rx', '3');
    expect(plate).not.toHaveAttribute('stroke');
    const name = label('pin:pin-1')!.querySelector('text')!;
    expect(name).toHaveTextContent('Ginza');
    expect(name).toHaveAttribute('font-size', '13');
    expect(name).toHaveAttribute('font-weight', '500');
    expect(name).toHaveAttribute('fill', 'var(--text-primary)');
    // Centred on its plate: 6 px in.
    expect(name).toHaveAttribute('x', '106');
    expect(label('pin:pin-1')).toHaveAttribute('opacity', '1');
    expect(label('pin:pin-1')!.querySelector('title')).toBeNull();
  });

  it("writes an area's name in the display font with its subtitle under it, on one plate", () => {
    const { label } = layer({ labels: [areaName] });
    const [name, subtitle] = label('area:area-1')!.querySelectorAll('text');
    expect(label('area:area-1')!.querySelectorAll('rect')).toHaveLength(1);
    expect(name).toHaveAttribute('font-weight', '600');
    expect(name.getAttribute('style')).toContain('font-family: var(--font-display)');
    expect(subtitle).toHaveTextContent('Mille telefoni');
    expect(subtitle).toHaveAttribute('fill', 'var(--text-muted)');
    expect(subtitle).toHaveAttribute('text-anchor', 'middle');
    expect(subtitle).toHaveAttribute('x', '178');
  });

  it("writes a link's label in italics in the text color after a dot in the link's color, and opens the link only while editing", () => {
    const reading = layer({ labels: [linkLabel] });
    const text = reading.label('link:link-1:label')!.querySelector('text')!;
    expect(text).toHaveAttribute('font-style', 'italic');
    // Readable whatever the link's color (fix round, decision 1): the color is the dot's.
    expect(text).toHaveAttribute('fill', 'var(--text-primary)');
    const dot = reading.label('link:link-1:label')!.querySelector('[data-link-dot]')!;
    expect(dot).toHaveAttribute('fill', 'var(--palette-gold)');
    // 7 px across, 6 px in from the plate's edge, 5 px before the text: all inside the plate.
    expect(dot).toHaveAttribute('r', '3.5');
    expect(dot).toHaveAttribute('cx', '109.5');
    expect(dot).toHaveAttribute('cy', '510');
    expect(text).toHaveAttribute('x', '118');
    // A place's name has no dot.
    expect(layer().label('pin:pin-1')!.querySelector('[data-link-dot]')).toBeNull();
    // A Master-only link: the dot, the crossed eye, then the muted label.
    const secret = layer({ labels: [{ ...linkLabel, masterOnly: true, box: { ...linkLabel.box, width: 92 } }] }).label('link:link-1:label')!;
    expect(secret.querySelector('[data-link-dot]')).toHaveAttribute('cx', '109.5');
    expect(secret.querySelector('svg')).toHaveAttribute('x', '118');
    expect(secret.querySelector('text')).toHaveAttribute('x', '136');
    expect(secret.querySelector('text')).toHaveAttribute('fill', 'var(--text-muted)');
    expect(reading.label('link:link-1:label')).toHaveStyle({ cursor: 'default' });
    fireEvent.click(reading.label('link:link-1:label')!);
    expect(reading.onOpenLink).toHaveBeenCalledWith('link-1');
    const editing = layer({ labels: [linkLabel], linksOpen: true });
    expect(editing.label('link:link-1:label')).toHaveStyle({ cursor: 'pointer' });
  });

  it('stands for its item: a press, and the item the board reads when the pointer is over it (ticket #563)', () => {
    const { label, onPress, onOpenLink } = layer({ shaping: true });
    const node = label('pin:pin-1')!;
    expect(node).toHaveStyle({ cursor: 'move' });
    fireEvent.pointerDown(node);
    expect(onPress.mock.lastCall![1]).toMatchObject({ key: 'pin:pin-1' });
    expect(node).toHaveAttribute('data-hover', 'pin:pin-1');
    // Both of a link's labels name the link.
    expect(layer({ labels: [linkLabel] }).label('link:link-1:label')).toHaveAttribute('data-hover', 'link:link-1');
    // A click on a place's name opens no link.
    fireEvent.click(node);
    expect(onOpenLink).not.toHaveBeenCalled();
    expect(layer().label('pin:pin-1')).toHaveStyle({ cursor: 'pointer' });
  });

  it('mutes a Master-only name after a crossed eye, the plate at full strength (AC7)', () => {
    const { label } = layer({ labels: [placed({ masterOnly: true, box: { x: 100, y: 100, width: 80, height: 20 } })] });
    const node = label('pin:pin-1')!;
    expect(node.querySelector('text')).toHaveAttribute('fill', 'var(--text-muted)');
    const eye = node.querySelector('svg')!;
    expect(eye).toHaveAttribute('width', '13');
    expect(eye).toHaveAttribute('x', '106');
    // The name starts after the eye and its gap.
    expect(node.querySelector('text')).toHaveAttribute('x', '124');
    expect(node.querySelector('rect')).toHaveAttribute('fill-opacity', '0.9');
    expect(node).toHaveAttribute('opacity', '1');
  });

  it('fades the name of what the Tag filter leaves out to 20% (AC7)', () => {
    const { label } = layer({ labels: [placed(), cut], faded: new Set(['pin:pin-1']) });
    expect(label('pin:pin-1')).toHaveAttribute('opacity', '0.2');
    expect(label('pin:long')).toHaveAttribute('opacity', '1');
  });

  it('keeps the full text of a cut name as its title, and shows it whole and raised under the pointer (AC5)', () => {
    const resting = layer({ labels: [cut, placed()] });
    expect(resting.label('pin:long')!.querySelector('title')).toHaveTextContent("L'ultimo posto noto del Registro");
    expect(resting.label('pin:long')!.querySelector('text')).toHaveTextContent("L'ultimo posto…");

    const hovered = layer({ labels: [cut, placed()], hovered: 'pin:long' });
    const node = hovered.label('pin:long')!;
    expect(node.querySelector('text')).toHaveTextContent("L'ultimo posto noto del Registro");
    const plate = node.querySelector('rect')!;
    expect(plate).toHaveAttribute('fill', 'var(--bg-raised)');
    expect(plate).toHaveAttribute('fill-opacity', '1');
    expect(plate).toHaveAttribute('stroke', 'var(--text-primary)');
    expect(plate).toHaveAttribute('stroke-width', '1');
    // As wide as the whole name, from the side it is anchored on.
    expect(plate).toHaveAttribute('x', '300');
    expect(plate).toHaveAttribute('width', '332');
    // Drawn over the other names.
    expect(hovered.keys()).toEqual(['pin:pin-1', 'pin:long']);
  });

  it('raises a whole place name under the pointer, and leaves an area name as it is', () => {
    const { label } = layer({ labels: [areaName, placed({ masterOnly: true })], hovered: 'pin:pin-1' });
    expect(label('pin:pin-1')!.querySelector('rect')).toHaveAttribute('fill', 'var(--bg-raised)');
    // Raised, a Master-only name is written at full strength.
    expect(label('pin:pin-1')!.querySelector('text')).toHaveAttribute('fill', 'var(--text-primary)');
    const area = layer({ labels: [areaName], hovered: 'area:area-1' });
    expect(area.label('area:area-1')!.querySelector('rect')).toHaveAttribute('fill', 'var(--bg-base)');
  });

  it('shows a cut name whole with the accent ring on keyboard focus', () => {
    const { label, keys } = layer({ labels: [cut, placed()], focused: 'pin:long' });
    const plate = label('pin:long')!.querySelector('rect')!;
    expect(label('pin:long')!.querySelector('text')).toHaveTextContent("L'ultimo posto noto del Registro");
    expect(plate).toHaveAttribute('stroke', 'var(--accent-primary)');
    expect(plate).toHaveAttribute('stroke-width', '2');
    // Not raised: that is the pointer's.
    expect(plate).toHaveAttribute('fill', 'var(--bg-base)');
    expect(keys()).toEqual(['pin:pin-1', 'pin:long']);
  });

  it('shows the whole name over its own marker on a narrow plane, the pointer still on the name it came from (QA fix round, note 2)', () => {
    // The plane is 400 px wide and the whole name 332: beside its place at (285, 110) it would lie on the marker.
    const beside = { ...cut, marker: { x: 285, y: 110 } };
    const { label } = layer({ labels: [beside], planeWidth: 400, hovered: 'pin:long' });
    const plate = label('pin:long')!.querySelector('rect')!;
    expect(plate).toHaveAttribute('x', '68');
    expect(plate).toHaveAttribute('y', String(110 - 14 - 20));
    expect(label('pin:long')!.querySelector('text')).toHaveAttribute('y', String(110 - 14 - 20 + 10));
    // Where the cut name was stays part of the name: the pointer does not leave it.
    // And so does the way from there to the plate (ticket #549): a straight line between the two never leaves the name.
    const rest = label('pin:long')!.querySelector('[data-label-rest]')!;
    expect(rest).toHaveAttribute('fill', 'transparent');
    expect(rest).toHaveAttribute('points', '68,76 400,76 462,100 462,120 300,120 68,96');
    // On a plane wide enough the whole name stays beside its place, with nothing more.
    const wide = layer({ labels: [beside], hovered: 'pin:long' });
    expect(wide.label('pin:long')!.querySelector('rect')).toHaveAttribute('y', '100');
    expect(wide.label('pin:long')!.querySelector('[data-label-rest]')).toBeNull();
  });

  it("puts the whole name where it covers no other place's marker, or leaves the name as at rest (ticket #549)", () => {
    const beside = { ...cut, marker: { x: 285, y: 110 } };
    // A neighbour where the plate would go, over its own marker: it goes under instead.
    const neighbour = { x: 120, y: 80 };
    const { label } = layer({ labels: [beside], planeWidth: 400, markers: [beside.marker, neighbour], focused: 'pin:long' });
    const plate = label('pin:long')!.querySelector('rect')!;
    expect(plate).toHaveAttribute('y', String(110 + 14));
    expect(label('pin:long')!.querySelector('text')).toHaveTextContent("L'ultimo posto noto del Registro");
    expect(label('pin:long')!.querySelector('[data-label-rest]')).toHaveAttribute('points', '300,100 462,100 462,120 400,144 68,144 68,124');
    // Neighbours on every line near it: the name stays cut where it is, with its full text as its title.
    const crowded = [beside.marker, ...[-64, -30, 30, 64].map((dy) => ({ x: 120, y: 110 + dy }))];
    for (const state of [{ hovered: 'pin:long' }, { focused: 'pin:long' }]) {
      const kept = layer({ labels: [beside], planeWidth: 400, markers: crowded, ...state }).label('pin:long')!;
      expect(kept.querySelector('text')).toHaveTextContent("L'ultimo posto…");
      expect(kept.querySelector('title')).toHaveTextContent("L'ultimo posto noto del Registro");
      expect(kept.querySelector('rect')).toHaveAttribute('x', '300');
      expect(kept.querySelector('rect')).toHaveAttribute('width', '162');
      expect(kept.querySelector('[data-label-rest]')).toBeNull();
    }
    // With room, a name left out at rest comes whole on a free line; nothing was there at rest, so nothing else takes the pointer.
    const hidden = { ...beside, hidden: true };
    const shown = layer({ labels: [hidden], planeWidth: 400, markers: [beside.marker, neighbour], hovered: 'pin:long' }).label('pin:long')!;
    expect(shown.querySelector('rect')).toHaveAttribute('y', String(110 + 14));
    expect(shown.querySelector('[data-label-rest]')).toBeNull();
  });

  describe('a name left out at rest whose whole name has no spot (ticket #563)', () => {
    // The plane is 300 px wide, the whole name 332: only the cut name (162 px) fits, beside its place at (113, 110).
    const hidden = { ...cut, hidden: true, box: { x: 128, y: 100, width: 162, height: 20 }, marker: { x: 113, y: 110 } };

    it.each([
      ['under the pointer', { hovered: 'pin:long' }, 'var(--bg-raised)', 'var(--text-primary)'],
      ['on keyboard focus', { focused: 'pin:long' }, 'var(--bg-base)', 'var(--accent-primary)'],
    ])('is drawn cut %s, with its full name as its title', (_when, state, fill, stroke) => {
      const { label, keys, under } = layer({ labels: [hidden, placed()], planeWidth: 300, markers: [hidden.marker], ...state });
      const node = label('pin:long')!;
      expect(node.querySelector('text')).toHaveTextContent("L'ultimo posto…");
      expect(node.querySelector('title')).toHaveTextContent("L'ultimo posto noto del Registro");
      // The tooltip is for the pointer: assistive technology has the name on the place's marker already (QA finding 2).
      expect(node).toHaveAttribute('aria-hidden', 'true');
      const plate = node.querySelector('rect')!;
      expect(plate).toHaveAttribute('x', '128');
      expect(plate).toHaveAttribute('y', '100');
      expect(plate).toHaveAttribute('width', '162');
      expect(plate).toHaveAttribute('fill', fill);
      expect(plate).toHaveAttribute('stroke', stroke);
      // Over the other names, once: it had no plate at rest.
      expect(keys()).toEqual(['pin:pin-1', 'pin:long']);
      expect(under('pin:long')).toBeNull();
      expect(node.querySelector('[data-label-rest]')).toBeNull();
    });

    it("moves off a neighbour's marker, and is not drawn when no line near it is free or the plane is smaller than its plate", () => {
      // A neighbour under the cut name: the line under its marker.
      const neighbour = { x: 250, y: 105 };
      const moved = layer({ labels: [hidden], planeWidth: 300, markers: [hidden.marker, neighbour], hovered: 'pin:long' }).label('pin:long')!;
      expect(moved.querySelector('rect')).toHaveAttribute('y', String(105 + 14));
      expect(moved.querySelector('text')).toHaveTextContent("L'ultimo posto…");
      // Markers on every line near it: nothing is drawn, under the pointer or on focus (the board's marker tells the name).
      const crowded = [hidden.marker, ...[-64, -30, 0, 30, 64].map((dy) => ({ x: 250, y: 110 + dy }))];
      for (const state of [{ hovered: 'pin:long' }, { focused: 'pin:long' }]) {
        expect(layer({ labels: [hidden], planeWidth: 300, markers: crowded, ...state }).keys()).toEqual([]);
      }
      expect(layer({ labels: [hidden], planeWidth: 150, markers: [], hovered: 'pin:long' }).keys()).toEqual([]);
      // Selected, it is drawn where it was, at rest and under the pointer.
      const selected = layer({ labels: [hidden], planeWidth: 300, markers: crowded, hovered: 'pin:long', selected: 'pin:long' });
      expect(selected.label('pin:long')!.querySelector('rect')).toHaveAttribute('y', '100');
      expect(selected.under('pin:long')!.querySelector('rect')).toHaveAttribute('y', '100');
      // And it does not leave its plate for another line while it is selected.
      const kept = layer({ labels: [hidden], planeWidth: 300, markers: [hidden.marker, neighbour], hovered: 'pin:long', selected: 'pin:long' });
      expect(kept.label('pin:long')!.querySelector('rect')).toHaveAttribute('y', '100');
    });

    it("brings back an area's name and a link's label the same way", () => {
      // Neither whole name fits a plane 200 px wide.
      const area = { ...areaName, hidden: true, subtitle: null, text: 'Porto…', full: 'Porto container di Odaiba', box: { x: 100, y: 300, width: 76, height: 25 } };
      const link = { ...linkLabel, hidden: true, text: 'la Corte…', full: 'la Corte si riunisce lì', box: { x: 50, y: 500, width: 114, height: 20 } };
      const props = { labels: [link, area], planeWidth: 200 };
      expect(layer({ ...props }).keys()).toEqual([]);
      const shown = layer({ ...props, hovered: 'area:area-1' }).label('area:area-1')!;
      expect(shown.querySelector('text')).toHaveTextContent('Porto…');
      expect(shown.querySelector('rect')).toHaveAttribute('y', '300');
      // The area tells its name itself: the cut name's title is for the pointer only.
      expect(shown.querySelector('title')).toHaveTextContent('Porto container di Odaiba');
      expect(shown).toHaveAttribute('aria-hidden', 'true');
      // Off a place's marker: the line under it, 14 px from its point.
      const moved = layer({ ...props, markers: [{ x: 100, y: 505 }], hovered: 'link:link-1' }).label('link:link-1:label')!;
      expect(moved.querySelector('text')).toHaveTextContent('la Corte…');
      expect(moved.querySelector('rect')).toHaveAttribute('y', String(505 + 14));
      // A link says which places it joins, not its label: the label's title is the only place its full text is told.
      expect(moved.querySelector('title')).toHaveTextContent('la Corte si riunisce lì');
      expect(moved).not.toHaveAttribute('aria-hidden');
    });
  });

  it('follows its item with the way to its whole plate while it is dragged', () => {
    const beside = { ...cut, marker: { x: 285, y: 110 } };
    const { label } = layer({ labels: [beside], planeWidth: 400, hovered: 'pin:long', shifts: new Map([['pin:long', { x: 10, y: 20 }]]) });
    expect(label('pin:long')!.querySelector('rect')).toHaveAttribute('y', String(76 + 20));
    expect(label('pin:long')!.querySelector('[data-label-rest]')).toHaveAttribute('points', '78,96 410,96 472,120 472,140 310,140 78,116');
  });

  it('leaves out a name with no room, until its item is hovered, focused or selected', () => {
    const hidden = placed({ hidden: true });
    expect(layer({ labels: [hidden] }).keys()).toEqual([]);
    const hovered = layer({ labels: [hidden], hovered: 'pin:pin-1' });
    expect(hovered.label('pin:pin-1')!.querySelector('rect')).toHaveAttribute('fill', 'var(--bg-raised)');
    expect(layer({ labels: [hidden], focused: 'pin:pin-1' }).keys()).toEqual(['pin:pin-1']);
    // The selected item's name is always shown, at rest.
    const selected = layer({ labels: [hidden], selected: 'pin:pin-1' });
    expect(selected.label('pin:pin-1')!.querySelector('rect')).toHaveAttribute('fill', 'var(--bg-base)');
    // A hidden area's name comes back raised under the pointer.
    const area = layer({ labels: [{ ...areaName, hidden: true }], hovered: 'area:area-1' });
    expect(area.label('area:area-1')!.querySelector('rect')).toHaveAttribute('fill', 'var(--bg-raised)');
  });

  it('draws no plate larger than the plane, and keeps a cut name cut when the plane is too narrow for it whole (QA finding 6)', () => {
    // The plane is 150 px wide: the whole name needs 332.
    const narrow = layer({ labels: [{ ...cut, box: { x: 0, y: 100, width: 142, height: 20 } }], hovered: 'pin:long', planeWidth: 150 });
    expect(narrow.label('pin:long')!.querySelector('text')).toHaveTextContent("L'ultimo posto…");
    expect(narrow.label('pin:long')!.querySelector('rect')).toHaveAttribute('width', '142');
    // A plate wider or taller than the plane is not drawn, even for the item under the pointer.
    expect(layer({ labels: [{ ...placed(), hidden: true }], hovered: 'pin:pin-1', planeWidth: 50 }).keys()).toEqual([]);
    expect(layer({ labels: [placed()], planeHeight: 15 }).keys()).toEqual([]);
  });

  it('moves a name with its item while it is dragged', () => {
    const { label } = layer({ labels: [placed(), cut], shifts: new Map([['pin:pin-1', { x: 40, y: -10 }]]) });
    expect(label('pin:pin-1')!.querySelector('rect')).toHaveAttribute('x', '140');
    expect(label('pin:pin-1')!.querySelector('rect')).toHaveAttribute('y', '90');
    expect(label('pin:long')!.querySelector('rect')).toHaveAttribute('x', '300');
  });

  it('draws at the size it is given', () => {
    const { label } = layer({ style: LABEL_STYLES.large, s: 2 });
    expect(label('pin:pin-1')!.querySelector('text')).toHaveAttribute('font-size', '32');
  });

  describe('the pointer comes onto a name and leaves at once (ticket #550)', () => {
    /** Every element the layer took out of the document while `change` ran. */
    async function removedBy(container: HTMLElement, change: () => void) {
      const removed: Node[] = [];
      const observer = new MutationObserver((records) => records.forEach((record) => removed.push(...record.removedNodes)));
      observer.observe(container, { childList: true, subtree: true });
      change();
      // The records are delivered in a microtask.
      await act(async () => {});
      observer.disconnect();
      return removed;
    }

    it.each([
      ['a place', 'pin:pin-1', { hovered: 'pin:pin-1' }],
      ['a place reached with the keyboard', 'pin:pin-1', { focused: 'pin:pin-1' }],
      ['a cut name shown whole', 'pin:long', { hovered: 'pin:long' }],
      ["an area's cut name", 'area:cut', { hovered: 'area:cut' }],
      ["a link's cut label", 'link:cut:label', { hovered: 'link:cut' }],
    ])('never takes the name of %s out of the document to draw it over the others', async (_name, key, state) => {
      const cutArea = { ...areaName, key: 'area:cut', itemId: 'cut', text: 'Porto…', full: 'Porto container di Odaiba' };
      const cutLink = { ...linkLabel, key: 'link:cut:label', itemId: 'cut', text: 'la Corte…', full: 'la Corte si riunisce lì' };
      // Each of them is followed by another name, so drawing it last would mean moving it.
      const { label, keys, under, container, update } = layer({ labels: [cutLink, cutArea, cut, placed(), areaName] });
      const before = label(key)!;
      const order = [...container.querySelectorAll('[data-label]')];
      const others = keys().filter((other) => other !== key);
      // The browser drops an element that left the document from what the pointer is on, and sends no `pointerout` for it.
      // Only a cut name's `<title>` goes (ticket #563): it is nothing the pointer can be on.
      const removed = await removedBy(container, () => update(state));
      expect(removed.filter((node) => node.nodeName !== 'title')).toEqual([]);
      expect(removed.length).toBeLessThan(2);
      // The same elements in the same order, the one under the pointer among them, unseen under its copy.
      expect(under(key)).toBe(before);
      expect(before).toHaveAttribute('opacity', '0');
      expect([...container.querySelectorAll('[data-label], [data-label-under]')].slice(0, 5)).toEqual(order);
      // The copy is drawn after every other name.
      expect(keys()).toEqual([...others, key]);
      expect(label(key)).not.toBe(before);
      // Both stand for the same item under the pointer.
      expect(before.getAttribute('data-hover')).toBe(label(key)!.getAttribute('data-hover'));
      // And nothing leaves the document but the copy when the state ends.
      const copy = label(key)!;
      expect(await removedBy(container, () => update({ hovered: null, focused: null }))).toEqual([copy]);
      expect(label(key)).toBe(before);
      expect(before).toHaveAttribute('opacity', '1');
      expect(under(key)).toBeNull();
    });

    it('keeps the copy in place while the pointer and the keyboard come and go on it', async () => {
      const { label, container, update } = layer({ labels: [cut, placed()], focused: 'pin:long' });
      const copy = label('pin:long')!;
      // The pointer comes onto the focused name, then the focus leaves: the element under the pointer is the same.
      expect(await removedBy(container, () => update({ focused: 'pin:long', hovered: 'pin:long' }))).toEqual([]);
      expect(await removedBy(container, () => update({ focused: null, hovered: 'pin:long' }))).toEqual([]);
      expect(label('pin:long')).toBe(copy);
      // Another name rises before it in the list: nothing moves.
      expect(await removedBy(container, () => update({ focused: 'pin:pin-1', hovered: 'pin:long' }))).toEqual([]);
      expect(label('pin:long')).toBe(copy);
    });

    it('stands for its item from the copy as from the name under it', () => {
      const { label, under, onPress, onOpenLink } = layer({ labels: [{ ...linkLabel, text: 'ser…' }, placed()], hovered: 'link:link-1', faded: new Set(['link:link-1']) });
      const [copy, rest] = [label('link:link-1:label')!, under('link:link-1:label')!];
      // The copy looks as the name did: faded with its item, the name under it unseen whatever its item is.
      expect(copy).toHaveAttribute('opacity', '0.2');
      expect(rest).toHaveAttribute('opacity', '0');
      for (const node of [copy, rest]) {
        expect(node).toHaveAttribute('data-hover', 'link:link-1');
        fireEvent.pointerDown(node);
        expect(onPress.mock.lastCall![1]).toMatchObject({ key: 'link:link-1:label' });
        fireEvent.click(node);
      }
      expect(onOpenLink).toHaveBeenCalledTimes(2);
      // The name under the copy stays as at rest: cut, on the plain plate.
      expect(rest.querySelector('text')).toHaveTextContent('ser…');
      expect(rest.querySelector('rect')).toHaveAttribute('fill', 'var(--bg-base)');
      expect(copy.querySelector('rect')).toHaveAttribute('fill', 'var(--bg-raised)');
    });

    it('hides the name under its copy from assistive technology, without its title (ticket #563)', () => {
      const resting = layer({ labels: [cut, placed()] });
      expect(resting.label('pin:long')).not.toHaveAttribute('aria-hidden');
      expect(resting.label('pin:long')!.querySelector('title')).toHaveTextContent("L'ultimo posto noto del Registro");
      for (const state of [{ hovered: 'pin:long' }, { focused: 'pin:long' }]) {
        const { label, under } = layer({ labels: [cut, placed()], ...state });
        const rest = under('pin:long')!;
        expect(rest).toHaveAttribute('aria-hidden', 'true');
        expect(rest.querySelector('title')).toBeNull();
        // Still in the document, unseen, taking the pointer.
        expect(rest).toHaveAttribute('opacity', '0');
        expect(rest).not.toHaveStyle({ display: 'none' });
        // The copy on top shows the whole name: it needs no title and is not hidden.
        expect(label('pin:long')).not.toHaveAttribute('aria-hidden');
        expect(label('pin:long')!.querySelector('title')).toBeNull();
      }
      // A name that stays cut under the pointer keeps its title on the copy the pointer is on, once: a tooltip for
      // the pointer, hidden from assistive technology like the name under it (the marker tells the name, QA finding 2).
      const crowded = [{ x: 285, y: 110 }, ...[-64, -30, 30, 64].map((dy) => ({ x: 120, y: 110 + dy }))];
      const kept = layer({ labels: [{ ...cut, marker: crowded[0] }], planeWidth: 400, markers: crowded, hovered: 'pin:long' });
      expect(kept.label('pin:long')!.querySelector('title')).toHaveTextContent("L'ultimo posto noto del Registro");
      expect(kept.under('pin:long')!.querySelector('title')).toBeNull();
      expect(kept.container.querySelectorAll('title')).toHaveLength(1);
      expect(kept.label('pin:long')).toHaveAttribute('aria-hidden', 'true');
      expect(kept.under('pin:long')).toHaveAttribute('aria-hidden', 'true');
    });

    it('draws a name left out at rest once, with nothing under it', () => {
      const { under, keys } = layer({ labels: [placed({ hidden: true }), cut], hovered: 'pin:pin-1' });
      expect(keys()).toEqual(['pin:long', 'pin:pin-1']);
      expect(under('pin:pin-1')).toBeNull();
      // Selected, it has its plate at rest, and the copy over it.
      const selected = layer({ labels: [placed({ hidden: true }), cut], hovered: 'pin:pin-1', selected: 'pin:pin-1' });
      expect(selected.under('pin:pin-1')).not.toBeNull();
      expect(selected.keys()).toEqual(['pin:long', 'pin:pin-1']);
    });
  });
});
