import { describe, expect, it } from 'vitest';
import {
  LABEL_SIZES,
  LABEL_STYLES,
  clampBox,
  labelFont,
  labelShift,
  linkLabelSpots,
  placeLabels,
  segmentInBox,
  shorten,
  wholeBox,
  type PlacedLabel,
} from '../../lib/geoLabels';
import { overlap, type LabelBox } from '../../lib/geoMaps';
import type { Corner, GeoArea, GeoBoard, GeoLink, GeoPin, LabelSize } from '../../types/geoMap';

// Every character is 10 px wide, whatever the font, and one plane unit is
// one pixel unless a test zooms: the plates' sizes can be read off the names.
const measure = (text: string) => text.length * 10;
const style = LABEL_STYLES.medium;
/** A medium place's plate: 6 px each side of the name, 20 px tall. */
const plate = (name: string) => ({ width: name.length * 10 + 12, height: 20 });

function pin(id: string, x: number, y: number, overrides: Partial<GeoPin> = {}): GeoPin {
  return { id, documentId: null, name: id, note: null, x, y, labelSide: 'right', color: 'default', masterOnly: false, document: null, ...overrides };
}

function area(id: string, points: Corner[], overrides: Partial<GeoArea> = {}): GeoArea {
  return {
    id,
    documentId: null,
    name: id,
    subtitle: null,
    note: null,
    points,
    color: 'blue',
    dashed: false,
    filled: true,
    masterOnly: false,
    document: null,
    ...overrides,
  };
}

function link(id: string, from: string, to: string, overrides: Partial<GeoLink> = {}): GeoLink {
  return {
    id,
    from: { areaId: null, pinId: from },
    to: { areaId: null, pinId: to },
    direction: 'forward',
    label: id,
    reverseLabel: null,
    bend: 0,
    labelPosition: null,
    reverseLabelPosition: null,
    labelOffset: null,
    reverseLabelOffset: null,
    color: 'gold',
    masterOnly: false,
    ...overrides,
  };
}

const rect = (x: number, y: number, width: number, height: number): Corner[] => [
  [x, y],
  [x + width, y],
  [x + width, y + height],
  [x, y + height],
];

interface Setup {
  s?: number;
  size?: LabelSize;
  plane?: [number, number];
  named?: string[];
}

function place(board: Partial<GeoBoard>, { s = 1, size = 'medium', plane = [2000, 2000], named }: Setup = {}) {
  const whole: GeoBoard = { areas: [], pins: [], links: [], ...board };
  const labels = placeLabels({
    board: whole,
    named: new Set(named ?? whole.areas.map((item) => item.id)),
    planeWidth: plane[0],
    planeHeight: plane[1],
    s,
    style: LABEL_STYLES[size],
    measure,
  });
  return Object.fromEntries(labels.map((label) => [label.key, label])) as Record<string, PlacedLabel>;
}

const shown = (labels: Record<string, PlacedLabel>) =>
  Object.values(labels)
    .filter((label) => !label.hidden)
    .map((label) => label.key);

/** No two drawn plates share any surface, and none covers a place's marker. */
function expectClear(labels: Record<string, PlacedLabel>, pins: GeoPin[] = [], s = 1) {
  const drawn = Object.values(labels).filter((label) => !label.hidden);
  drawn.forEach((label, index) => {
    for (const other of drawn.slice(index + 1)) expect(overlap(label.box, other.box), `${label.key} on ${other.key}`).toBe(0);
    for (const marker of pins) {
      const box = { x: marker.x - 11 * s, y: marker.y - 11 * s, width: 22 * s, height: 22 * s };
      expect(overlap(label.box, box), `${label.key} on the marker ${marker.id}`).toBe(0);
    }
  });
}

describe('the sizes of the names (ticket #543)', () => {
  it('has three sizes, each scaling every kind of name together', () => {
    expect(LABEL_SIZES).toEqual(['small', 'medium', 'large']);
    // The handoff's measures: places 11 / 13 / 16, areas 14 / 16 / 20, subtitles 11 / 12 / 15, links 11 / 12.5 / 15.5.
    expect(LABEL_SIZES.map((size) => LABEL_STYLES[size].place.font)).toEqual([11, 13, 16]);
    expect(LABEL_SIZES.map((size) => LABEL_STYLES[size].area.font)).toEqual([14, 16, 20]);
    expect(LABEL_SIZES.map((size) => LABEL_STYLES[size].subtitle.font)).toEqual([11, 12, 15]);
    expect(LABEL_SIZES.map((size) => LABEL_STYLES[size].link.font)).toEqual([11, 12.5, 15.5]);
    // A name is cut past 168 px, 210 px when large.
    expect([style.maxWidth, LABEL_STYLES.large.maxWidth]).toEqual([168, 210]);
  });

  it('writes each kind of name in its own font', () => {
    expect(labelFont('place', style)).toBe("500 13px 'Inter', sans-serif");
    expect(labelFont('area', style)).toBe("600 16px 'EB Garamond', serif");
    expect(labelFont('subtitle', style)).toBe("400 12px 'Inter', sans-serif");
    expect(labelFont('link', LABEL_STYLES.large)).toBe("italic 400 15.5px 'Inter', sans-serif");
  });

  it('cuts a name that is too wide with an ellipsis, never under one character', () => {
    expect(shorten('Ginza', 50, '', measure)).toBe('Ginza');
    // Nine characters and the ellipsis make 100 px; the space before it is dropped.
    expect(shorten('Il parco di Ikebukuro', 100, '', measure)).toBe('Il parco…');
    expect(shorten('Ikebukuro', 60, '', measure)).toBe('Ikebu…');
    expect(shorten('Ikebukuro', 5, '', measure)).toBe('I…');
  });
});

describe('boxes', () => {
  const box: LabelBox = { x: 10, y: 10, width: 20, height: 10 };

  it('moves a box inside the plane as little as it takes', () => {
    expect(clampBox({ ...box, x: -5, y: 95 }, 100, 100)).toEqual({ x: 0, y: 90, width: 20, height: 10 });
    expect(clampBox(box, 100, 100)).toEqual(box);
    // Wider than the plane: it starts at its edge.
    expect(clampBox({ ...box, width: 300 }, 100, 100).x).toBe(0);
  });

  it('measures how much of a segment lies in a box', () => {
    expect(segmentInBox([0, 15], [40, 15], box)).toBe(20);
    expect(segmentInBox([15, 0], [15, 40], box)).toBe(10);
    // Inside from end to end.
    expect(segmentInBox([12, 12], [16, 15], box)).toBe(5);
    // Beside it, parallel to a side, on a side, and stopping short of it.
    expect(segmentInBox([0, 5], [40, 5], box)).toBe(0);
    expect(segmentInBox([0, 10], [40, 10], box)).toBe(0);
    expect(segmentInBox([0, 0], [5, 5], box)).toBe(0);
  });
});

describe('where a link has its labels', () => {
  it('writes a one-way label in the middle, two-way labels near the end each is towards', () => {
    expect(linkLabelSpots(link('l', 'a', 'b', { label: null }))).toEqual([]);
    expect(linkLabelSpots(link('l', 'a', 'b', { label: 'serve' }))).toEqual([{ key: 'label', text: 'serve', position: 0.5, offset: null }]);
    const both = link('l', 'a', 'b', { direction: 'both', label: 'protegge', reverseLabel: 'serve' });
    expect(linkLabelSpots(both).map((spot) => [spot.key, spot.position])).toEqual([
      ['label', 0.75],
      ['reverse', 0.25],
    ]);
    expect(linkLabelSpots({ ...both, label: null }).map((spot) => spot.key)).toEqual(['reverse']);
    expect(linkLabelSpots({ ...both, reverseLabel: null }).map((spot) => spot.key)).toEqual(['label']);
    const placed = { ...both, labelPosition: 0.6, labelOffset: 12, reverseLabelPosition: 0.4, reverseLabelOffset: -8 };
    expect(linkLabelSpots(placed)).toEqual([
      { key: 'label', text: 'protegge', position: 0.6, offset: 12 },
      { key: 'reverse', text: 'serve', position: 0.4, offset: -8 },
    ]);
    expect(linkLabelSpots(link('l', 'a', 'b', { labelPosition: 0.3, labelOffset: 20 }))[0]).toMatchObject({ position: 0.3, offset: 20 });
  });
});

describe("placing the places' names", () => {
  it('writes a name on the side chosen for it, clear of its marker', () => {
    const pins = [
      pin('Destra', 500, 200),
      pin('Sinistra', 500, 400, { labelSide: 'left' }),
      pin('Sopra', 500, 600, { labelSide: 'above' }),
      pin('Sotto', 500, 800, { labelSide: 'below' }),
    ];
    const labels = place({ pins });
    expect(labels['pin:Destra']).toMatchObject({ box: { x: 515, y: 190, ...plate('Destra') }, anchor: 'start', text: 'Destra', hidden: false });
    expect(labels['pin:Sinistra']).toMatchObject({ box: { x: 485 - plate('Sinistra').width, y: 390 }, anchor: 'end' });
    expect(labels['pin:Sopra']).toMatchObject({ box: { x: 500 - plate('Sopra').width / 2, y: 600 - 14 - 20 }, anchor: 'middle' });
    expect(labels['pin:Sotto']).toMatchObject({ box: { x: 500 - plate('Sotto').width / 2, y: 814 }, anchor: 'middle' });
    expectClear(labels, pins);
  });

  it('keeps the screen size at every zoom: twice the plane units at half the zoom', () => {
    const labels = place({ pins: [pin('Ginza', 500, 500)] }, { s: 2 });
    expect(labels['pin:Ginza'].box).toEqual({ x: 530, y: 480, width: 2 * plate('Ginza').width, height: 40 });
  });

  it('skips a place with no name, and counts the crossed eye of a Master-only one', () => {
    const labels = place({ pins: [pin('a', 100, 100, { name: null }), pin('Covo', 500, 500, { masterOnly: true })] });
    expect(Object.keys(labels)).toEqual(['pin:Covo']);
    // 13 px of eye and 5 of gap before the name.
    expect(labels['pin:Covo']).toMatchObject({ masterOnly: true, box: { width: plate('Covo').width + 18 } });
  });

  it('cuts a name past the widest plate, the eye counted in', () => {
    const name = "L'ultimo posto noto del Registro";
    const labels = place({ pins: [pin('long', 500, 500, { name }), pin('secret', 500, 900, { name, masterOnly: true })] });
    // 168 px less the padding leaves 156: fourteen characters and the ellipsis.
    expect(labels['pin:long']).toMatchObject({ text: "L'ultimo posto…", full: name });
    expect(labels['pin:long'].box.width).toBeLessThanOrEqual(168);
    expect(labels['pin:secret'].text).toBe("L'ultimo pos…");
    expect(labels['pin:secret'].box.width).toBeLessThanOrEqual(168);
  });

  it('moves a name to another side when its own is taken or would leave the plane', () => {
    // On the right edge: the name would leave the plane, so it goes left.
    const edge = place({ pins: [pin('Odaiba', 990, 500)] }, { plane: [1000, 1000] });
    expect(edge['pin:Odaiba']).toMatchObject({ anchor: 'end', hidden: false });
    expect(edge['pin:Odaiba'].box.x + edge['pin:Odaiba'].box.width).toBeLessThanOrEqual(1000);
    // Two places side by side: the first one's name is where the second's marker is, so it moves.
    const pins = [pin('Shibuya', 500, 500), pin('Ginza', 540, 500)];
    const crowded = place({ pins });
    expect(crowded['pin:Shibuya'].anchor).toBe('end');
    expect(crowded['pin:Ginza'].anchor).toBe('start');
    expectClear(crowded, pins);
  });

  it('hides a name with no free side, keeping where it would be for a hover', () => {
    // Four places around a fifth, each marker where one of its sides is.
    const pins = [pin('Centro', 500, 500), pin('e', 530, 500), pin('w', 470, 500), pin('n', 500, 470), pin('s', 500, 530)];
    const labels = place({ pins });
    expect(labels['pin:Centro']).toMatchObject({ hidden: true, anchor: 'start', box: { x: 515, y: 490 } });
    expectClear(labels, pins);
  });

  it("keeps a name off an area's outline when another side is free, and crosses it when none is", () => {
    // The outline runs under the name on the right: it goes left instead.
    const along = place({ pins: [pin('Ginza', 500, 500)], areas: [area('', rect(500, 500, 400, 300))] });
    expect(along['pin:Ginza'].anchor).toBe('end');
    // An outline straight across the name is no reason to move.
    const across = place({ pins: [pin('Ginza', 500, 500)], areas: [area('', rect(540, 300, 400, 400))] });
    expect(across['pin:Ginza'].anchor).toBe('start');
    // Every side runs along an outline: the chosen side is kept.
    const lines: GeoArea[] = [area('', rect(0, 500, 2000, 1)), area('', rect(0, 475, 2000, 50))];
    expect(place({ pins: [pin('Ginza', 500, 500)], areas: lines })['pin:Ginza']).toMatchObject({ anchor: 'start', hidden: false });
  });
});

describe("placing the areas' names", () => {
  it('writes a name at the centre of its area, with its subtitle on the same plate', () => {
    const labels = place({ areas: [area('Shibuya', rect(100, 100, 400, 300), { subtitle: 'Mille telefoni' })] });
    const label = labels['area:Shibuya'];
    expect(label).toMatchObject({ text: 'Shibuya', subtitle: 'Mille telefoni', hidden: false, anchor: 'middle' });
    // The plate is as wide as the subtitle (the longer line) and holds both lines: 25 for the name, 15 for the subtitle.
    expect(label.box).toEqual({ x: 300 - (140 + 16) / 2, y: 250 - 20, width: 156, height: 40 });
  });

  it('follows the map setting on which areas are named, and skips a nameless one', () => {
    const areas = [area('Nord', rect(100, 100, 300, 300)), area('Sud', rect(100, 600, 300, 300)), area('', rect(600, 100, 300, 300))];
    expect(Object.keys(place({ areas }, { named: ['Sud', ''] }))).toEqual(['area:Sud']);
  });

  it('moves a name off a place in the middle of its area, staying inside', () => {
    const pins = [pin('Bar', 300, 250)];
    const labels = place({ areas: [area('Shibuya', rect(100, 100, 400, 300))], pins });
    const { box } = labels['area:Shibuya'];
    expect(labels['area:Shibuya'].hidden).toBe(false);
    expect(box.x >= 100 && box.x + box.width <= 500 && box.y >= 100 && box.y + box.height <= 400).toBe(true);
    expectClear(labels, pins);
  });

  it("names a Document's largest area that has room, and leaves its small one without", () => {
    const document = { id: 'doc-1', name: 'Porto di Odaiba', subtitle: 'Dove la città incontra la baia', image: null, tagIds: [] };
    const areas = [
      area('small', rect(100, 100, 120, 120), { documentId: 'doc-1', document }),
      area('large', rect(600, 100, 500, 400), { documentId: 'doc-1', document }),
    ];
    const labels = place({ areas });
    expect(labels['area:large']).toMatchObject({ text: 'Porto di Odaiba', subtitle: 'Dove la città…', hidden: false });
    // The small one keeps its full name for a hover.
    expect(labels['area:small']).toMatchObject({ hidden: true, full: 'Porto di Odaiba' });
    // With room on both, both are named.
    const roomy = place({ areas: [area('a', rect(100, 100, 500, 400), { documentId: 'doc-1', document }), areas[1]] });
    expect(shown(roomy).sort()).toEqual(['area:a', 'area:large']);
  });

  it('writes a name up to half as wide again as its area whole, over its edges', () => {
    // 'Porto container' needs 166 px; the area is 150 wide.
    const labels = place({ areas: [area('Porto container', rect(500, 500, 150, 200), { subtitle: 'La baia' })] });
    const label = labels['area:Porto container'];
    expect(label).toMatchObject({ text: 'Porto container', subtitle: 'La baia', hidden: false });
    expect(label.box.x).toBeLessThan(500);
    expect(label.box.x + label.box.width / 2).toBe(575);
  });

  it('cuts a name much wider than its area to fit inside, with no subtitle', () => {
    const labels = place({ areas: [area('Porto container di Odaiba', rect(500, 500, 150, 200), { subtitle: 'La baia' })] });
    const label = labels['area:Porto container di Odaiba'];
    expect(label).toMatchObject({ text: 'Porto conta…', full: 'Porto container di Odaiba', subtitle: null, hidden: false });
    expect(label.box.x >= 500 && label.box.x + label.box.width <= 650).toBe(true);
  });

  it('writes the name whole beside an area too small for any of it, inside the plane', () => {
    // 60 px wide: not even the shortest cut fits.
    const labels = place({ areas: [area('Porto container Odaiba', rect(0, 500, 60, 60))] }, { plane: [1000, 1000] });
    const label = labels['area:Porto container Odaiba'];
    expect(label).toMatchObject({ text: 'Porto container Odaiba', hidden: false });
    expect(label.box.x).toBe(0);
    // A name of four characters or fewer is never cut: it goes beside too.
    expect(place({ areas: [area('Nord', rect(500, 500, 30, 30))] })['area:Nord']).toMatchObject({ text: 'Nord', hidden: false });
  });

  it('keeps a name beside its area out of the area next to it', () => {
    const areas = [area('Porto container di Odaiba', rect(500, 500, 40, 40)), area('', rect(540, 300, 400, 400))];
    const { box } = place({ areas })['area:Porto container di Odaiba'];
    // Its centre is not in the neighbour.
    expect(box.x + box.width / 2).toBeLessThan(540);
  });

  it('cuts a name past one and a half times a place\'s widest plate', () => {
    const name = 'Il grande porto dei container della baia di Odaiba';
    const label = place({ areas: [area(name, rect(100, 100, 900, 600))] })[`area:${name}`];
    // 252 px less the padding leaves 236: twenty-two characters and the ellipsis.
    expect(label.text).toBe('Il grande porto dei co…');
  });

  it('hides a name when its area and everything around it is taken', () => {
    // A tiny area under a crowd of places: no spot is free.
    const pins: GeoPin[] = [];
    for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) pins.push(pin(`p${i}-${j}`, 380 + i * 20, 380 + j * 20, { name: null }));
    const labels = place({ areas: [area('Covo', rect(480, 480, 40, 40), { masterOnly: true })], pins });
    expect(labels['area:Covo']).toMatchObject({ hidden: true, masterOnly: true, text: 'Covo' });
  });

  it('places an area that is a single point', () => {
    const label = place({ areas: [area('Faro', [[500, 500], [500, 500], [500, 500]])] })['area:Faro'];
    expect(label.hidden).toBe(false);
    expect(label.box.x + label.box.width / 2).toBe(500);
  });

  it('leaves a subtitle out when the taller plate has no room, and cuts a long one', () => {
    // Under the name, a place's marker.
    const blocked = place({
      areas: [area('Shibuya', rect(100, 100, 400, 300), { subtitle: 'Mille telefoni' })],
      pins: [pin('p', 300, 270, { name: null })],
    });
    expect(blocked['area:Shibuya']).toMatchObject({ hidden: false, subtitle: null });
    // At the bottom of the plane.
    const low = place({ areas: [area('Shibuya', rect(100, 970, 400, 30), { subtitle: 'Mille telefoni' })] }, { plane: [1000, 1000] });
    expect(low['area:Shibuya']).toMatchObject({ hidden: false, subtitle: null });
    // A subtitle is as wide as a place's widest plate at most.
    const long = place({ areas: [area('Shibuya', rect(100, 100, 600, 300), { subtitle: 'Dove mille telefoni squillano insieme' })] });
    expect(long['area:Shibuya'].subtitle).toBe('Dove mille tel…');
    expect(long['area:Shibuya'].box.width).toBeLessThanOrEqual(168);
  });
});

describe("placing the links' labels", () => {
  const pins = [pin('a', 200, 500, { name: null }), pin('b', 800, 500, { name: null })];

  it('writes a label beside its curve, in the link color', () => {
    const labels = place({ pins, links: [link('serve', 'a', 'b')] });
    const label = labels['link:serve:label'];
    expect(label).toMatchObject({ kind: 'link', itemId: 'serve', color: 'gold', text: 'serve', hidden: false });
    // Centred along the line, its plate 4 px clear of it.
    expect(label.box.x + label.box.width / 2).toBeCloseTo(500);
    expect(Math.min(Math.abs(label.box.y - 500), Math.abs(label.box.y + label.box.height - 500))).toBeCloseTo(4);
  });

  it('keeps a spot chosen by hand when it is free', () => {
    const labels = place({ pins, links: [link('serve', 'a', 'b', { labelPosition: 0.3, labelOffset: 60 })] });
    const { box } = labels['link:serve:label'];
    // 30% of the way along the line, which stops short of both markers, and 60 px off it.
    expect(box.x + box.width / 2).toBeCloseTo(385.2);
    expect(Math.abs(box.y + box.height / 2 - 500)).toBeCloseTo(60);
  });

  it('writes both labels of a two-way link, a crossed eye before a Master-only one, and cuts a long one', () => {
    const both = link('l', 'a', 'b', { direction: 'both', label: 'protegge', reverseLabel: 'una promessa fatta molto tempo fa', masterOnly: true });
    const labels = place({ pins, links: [both] });
    expect(shown(labels)).toEqual(['link:l:label', 'link:l:reverse']);
    expect(labels['link:l:label']).toMatchObject({ masterOnly: true, box: { width: 80 + 18 + 12 } });
    expect(labels['link:l:reverse'].text).toBe('una promessa…');
    expectClear(labels, pins);
  });

  it('skips a link whose end is gone', () => {
    expect(place({ pins, links: [link('persa', 'a', 'gone')] })).toEqual({});
  });

  it("never writes a label on an area's outline: it slides along the curve", () => {
    // An outline right where the label would be, on both sides of the line.
    const areas = [area('', rect(470, 300, 60, 400))];
    const labels = place({ pins, areas, links: [link('serve', 'a', 'b')] }, { named: [] });
    const { box, hidden } = labels['link:serve:label'];
    expect(hidden).toBe(false);
    expect(box.x + box.width <= 470 || box.x >= 530).toBe(true);
  });

  it('writes a label over its line when there is no room beside it', () => {
    // Walls along the line, above and under it, leave only the line free.
    const areas = [area('', rect(150, 440, 700, 50)), area('', rect(150, 512, 700, 50))];
    const labels = place({ pins, areas, links: [link('serve', 'a', 'b')] }, { named: [] });
    const { box, hidden } = labels['link:serve:label'];
    expect(hidden).toBe(false);
    expect(box.y + box.height / 2).toBeCloseTo(500);
  });

  it('hides a label with no free spot, and brings it back when zooming in makes room', () => {
    // Two places 60 units apart: at this zoom their link's label has nowhere to go.
    const near = [pin('Porta', 500, 500), pin('Kissa', 560, 500)];
    const links = [link('debiti pagati in contanti', 'Porta', 'Kissa')];
    const far = place({ pins: near, links }, { plane: [1000, 520] });
    expect(far['link:debiti pagati in contanti:label'].hidden).toBe(true);
    expect(shown(far)).toEqual(['pin:Porta', 'pin:Kissa']);
    // Eight times closer the same names take an eighth of the plane each.
    const close = place({ pins: near, links }, { plane: [1000, 520], s: 1 / 8 });
    expect(close['link:debiti pagati in contanti:label'].hidden).toBe(false);
    expectClear(close, near, 1 / 8);
  });

  it('places the label of a link between two places on the same point', () => {
    const same = [pin('a', 500, 500, { name: null }), pin('b', 500, 500, { name: null })];
    expect(place({ pins: same, links: [link('serve', 'a', 'b')] })['link:serve:label']).toBeDefined();
  });
});

describe('what hides when there is no room (AC4)', () => {
  // A crowded district: an area with a subtitle, three places and two links in it.
  const pins = [pin('La Porta Rossa', 300, 220), pin('Il manga kissa', 300, 380), pin('Ginza', 620, 300)];
  const areas = [area('Shibuya', rect(100, 100, 800, 400), { subtitle: 'Mille telefoni' })];
  const links = [link('debiti pagati', 'La Porta Rossa', 'Il manga kissa'), link('la Corte si riunisce', 'La Porta Rossa', 'Ginza')];
  const at = (s: number) => shown(place({ pins, areas, links }, { s, plane: [1000, 600] }));
  const kinds = (keys: string[]) => ({
    places: keys.filter((key) => key.startsWith('pin:')).length,
    areas: keys.filter((key) => key.startsWith('area:')).length,
    links: keys.filter((key) => key.startsWith('link:')).length,
  });

  it('shows everything when zoomed in', () => {
    const labels = place({ pins, areas, links }, { s: 0.5, plane: [1000, 600] });
    expect(kinds(shown(labels))).toEqual({ places: 3, areas: 1, links: 2 });
    expect(labels['area:Shibuya'].subtitle).toBe('Mille telefoni');
    expectClear(labels, pins, 0.5);
  });

  it('hides the link labels first, then the subtitle and the area name; the places last', () => {
    const steps = [0.5, 1.6, 2.6, 4, 6].map((s) => {
      const labels = place({ pins, areas, links }, { s, plane: [1000, 600] });
      expectClear(labels, pins, s);
      return { ...kinds(shown(labels)), subtitle: labels['area:Shibuya'].subtitle !== null };
    });
    expect(steps[0]).toEqual({ places: 3, areas: 1, links: 2, subtitle: true });
    // Zooming out never brings a name back.
    steps.forEach((step, index) => {
      const before = steps[index - 1] ?? step;
      expect(step.places).toBeLessThanOrEqual(before.places);
      expect(step.areas).toBeLessThanOrEqual(before.areas);
      expect(step.links).toBeLessThanOrEqual(before.links);
      // A place's name is the last to go: while one is missing, nothing else is written.
      if (step.places < 3) expect(step.areas + step.links).toBe(0);
      // The area's name outlives its subtitle and the links' labels.
      if (step.areas === 0) expect([step.subtitle, step.links]).toEqual([false, 0]);
    });
    expect(steps.at(-1)).toMatchObject({ areas: 0, links: 0 });
    expect(steps.at(-1)!.places).toBeGreaterThan(0);
    // Zooming back in brings them all back.
    expect(kinds(at(0.5))).toEqual({ places: 3, areas: 1, links: 2 });
  });

  it('gives each name its spot before any name of lower priority is looked at', () => {
    for (const s of [0.5, 1, 1.6, 2.6, 4]) {
      const all = place({ pins, areas, links }, { s, plane: [1000, 600] });
      const noLinks = place({ pins, areas }, { s, plane: [1000, 600] });
      const placesOnly = place({ pins }, { s, plane: [1000, 600] });
      // The places' names are where they would be on a map with nothing else to name.
      for (const key of Object.keys(placesOnly)) expect(all[key]).toEqual(placesOnly[key]);
      // The area's name and its subtitle are where they would be with no link label.
      expect(all['area:Shibuya']).toEqual(noLinks['area:Shibuya']);
    }
  });

  it('gives a spot two names want to the one of higher priority', () => {
    // A link runs right under the area's name, where the subtitle goes: the subtitle is written, the label moves off it.
    const ends = [pin('a', 150, 262, { name: null }), pin('b', 450, 262, { name: null })];
    const named = [area('Shibuya', rect(100, 100, 400, 300), { subtitle: 'Mille telefoni' })];
    const labels = place({ pins: ends, areas: named, links: [link('serve', 'a', 'b')] });
    expect(labels['area:Shibuya'].subtitle).toBe('Mille telefoni');
    expectClear(labels, ends);
    // A place in the middle of a small area: the place is named beside its marker, the area's name goes around it.
    const middle = [pin('La Porta Rossa', 300, 250)];
    const small = place({ pins: middle, areas: [area('Shibuya', rect(220, 200, 260, 100))] });
    expect(small['pin:La Porta Rossa']).toMatchObject({ hidden: false, anchor: 'start' });
    expectClear(small, middle);
  });

  it('keeps every name inside the plane and apart at each size (AC2, AC3, AC9)', () => {
    for (const size of LABEL_SIZES) {
      for (const s of [0.5, 1, 2, 4]) {
        const labels = place({ pins, areas, links }, { s, size, plane: [1000, 600] });
        expectClear(labels, pins, s);
        for (const label of Object.values(labels)) {
          const { box } = label;
          expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1000 && box.y + box.height <= 600, `${label.key} at ${size} ${s}`).toBe(true);
        }
      }
    }
  });

  it('places a full map quickly: 60 areas, 300 places, 400 links (AC8)', () => {
    const many: GeoBoard = { areas: [], pins: [], links: [] };
    for (let i = 0; i < 60; i++) many.areas.push(area(`Quartiere ${i}`, rect(50 + (i % 10) * 390, 50 + Math.floor(i / 10) * 390, 340, 340), { subtitle: 'Zona' }));
    for (let i = 0; i < 300; i++) many.pins.push(pin(`Luogo ${i}`, 80 + (i % 20) * 195, 90 + Math.floor(i / 20) * 155));
    for (let i = 0; i < 400; i++) many.links.push(link(`legame ${i}`, `Luogo ${i % 300}`, `Luogo ${(i * 7 + 3) % 300}`));
    const started = performance.now();
    const labels = place(many, { s: 4, plane: [4000, 2500] });
    // One pass per zoom step, never per pan frame: it has to stay well under a frame's worth of lag.
    expect(performance.now() - started).toBeLessThan(1500);
    expect(Object.keys(labels)).toHaveLength(60 + 300 + 400);
    expectClear(labels, many.pins, 4);
  });
});

describe('a name shown whole (AC5)', () => {
  const name = "L'ultimo posto noto del Registro";

  it('grows from the side the name is anchored on, inside the plane', () => {
    const right = place({ pins: [pin('p', 300, 500, { name })] })['pin:p'];
    const whole = wholeBox(right, 1, style, measure, 2000, 2000);
    expect(whole).toEqual({ ...right.box, width: name.length * 10 + 12 });
    const left = place({ pins: [pin('p', 900, 500, { name, labelSide: 'left', masterOnly: true })] })['pin:p'];
    const grown = wholeBox(left, 1, style, measure, 2000, 2000);
    expect(grown.x + grown.width).toBe(left.box.x + left.box.width);
    expect(grown.width).toBe(name.length * 10 + 18 + 12);
    const below = place({ pins: [pin('p', 900, 500, { name, labelSide: 'below' })] })['pin:p'];
    const centred = wholeBox(below, 1, style, measure, 2000, 2000);
    expect(centred.x + centred.width / 2).toBe(900);
    // Near the edge it is moved inside the plane.
    expect(wholeBox(right, 1, style, measure, 400, 2000).x).toBe(400 - (name.length * 10 + 12));
  });

  it("keeps an area's plate when its name is whole, and widens a link's", () => {
    const areaLabel = place({ areas: [area('Shibuya', rect(100, 100, 400, 300), { subtitle: 'Mille telefoni' })] })['area:Shibuya'];
    expect(wholeBox(areaLabel, 1, style, measure, 2000, 2000)).toEqual(areaLabel.box);
    const pins = [pin('a', 200, 500, { name: null }), pin('b', 800, 500, { name: null })];
    const linkLabel = place({ pins, links: [link('una promessa fatta molto tempo fa', 'a', 'b')] })['link:una promessa fatta molto tempo fa:label'];
    expect(wholeBox(linkLabel, 1, style, measure, 2000, 2000).width).toBe(33 * 10 + 12);
  });
});

describe('names that follow a drag', () => {
  const board: GeoBoard = {
    pins: [pin('a', 200, 500), pin('b', 800, 500)],
    areas: [area('Shibuya', rect(100, 100, 400, 300))],
    links: [link('serve', 'a', 'b')],
  };
  const labels = place(board);

  it("moves a place's name with it, and its links' labels by half", () => {
    const moved = { ...board, pins: [{ ...board.pins[0], x: 260, y: 540 }, board.pins[1]] };
    expect(labelShift(labels['pin:a'], board, moved)).toEqual({ x: 60, y: 40 });
    expect(labelShift(labels['pin:b'], board, moved)).toEqual({ x: 0, y: 0 });
    const shift = labelShift(labels['link:serve:label'], board, moved);
    expect(shift.x).toBeCloseTo(30);
    expect(shift.y).toBeCloseTo(20);
    expect(labelShift(labels['area:Shibuya'], board, moved)).toEqual({ x: 0, y: 0 });
  });

  it("moves an area's name with its centre", () => {
    const moved = { ...board, areas: [{ ...board.areas[0], points: rect(150, 80, 400, 300) }] };
    expect(labelShift(labels['area:Shibuya'], board, moved)).toEqual({ x: 50, y: -20 });
  });

  it('leaves alone the name of what is no longer there', () => {
    const empty: GeoBoard = { pins: [], areas: [], links: [] };
    for (const key of ['pin:a', 'area:Shibuya', 'link:serve:label']) expect(labelShift(labels[key], board, empty)).toEqual({ x: 0, y: 0 });
    // A link that lost an end.
    expect(labelShift(labels['link:serve:label'], board, { ...board, pins: [board.pins[0]] })).toEqual({ x: 0, y: 0 });
  });
});
