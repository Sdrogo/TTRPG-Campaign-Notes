import { describe, expect, it } from 'vitest';
import {
  LABEL_SIZES,
  LABEL_STYLES,
  bridgeOutline,
  clampBox,
  labelFont,
  labelShift,
  linkLabelSpots,
  placeLabels,
  segmentInBox,
  shorten,
  wholeBox,
  activeBox,
  widestText,
  type Measure,
  type PlacedLabel,
} from '../../lib/geoLabels';
import { insideShape, overlap, type LabelBox } from '../../lib/geoMaps';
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
    // A place's name is cut past 156 px of text at the medium size (a plate of 168 px), and at the same character at every size.
    expect(LABEL_SIZES.map((size) => widestText('place', LABEL_STYLES[size]))).toEqual([132, 156, 192]);
    for (const kind of ['place', 'area', 'subtitle', 'link'] as const) {
      const ems = LABEL_SIZES.map((size) => widestText(kind, LABEL_STYLES[size]) / LABEL_STYLES[size][kind].font);
      expect(ems[0]).toBeCloseTo(ems[1], 10);
      expect(ems[2]).toBeCloseTo(ems[1], 10);
    }
    // The dot before a link's label grows with the names.
    expect(LABEL_SIZES.map((size) => LABEL_STYLES[size].dot)).toEqual([6, 7, 9]);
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

  it('cuts a name past its widest, at the same character with a crossed eye before it', () => {
    const name = "L'ultimo posto noto del Registro";
    const labels = place({ pins: [pin('long', 500, 500, { name }), pin('secret', 500, 900, { name, masterOnly: true })] });
    // 156 px of text: fourteen characters and the ellipsis, on a plate of 168 px at most.
    expect(labels['pin:long']).toMatchObject({ text: "L'ultimo posto…", full: name });
    expect(labels['pin:long'].box.width).toBeLessThanOrEqual(168);
    // The eye and its gap (18 px) are added to the plate, not taken from the name.
    expect(labels['pin:secret'].text).toBe("L'ultimo posto…");
    expect(labels['pin:secret'].box.width).toBe(labels['pin:long'].box.width + 18);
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
    expect(labels['area:large']).toMatchObject({ text: 'Porto di Odaiba', subtitle: 'Dove la città i…', hidden: false });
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

  it('writes a name much wider than its area whole beside it, and cuts it to fit inside only when the whole name has no free spot', () => {
    const areas = [area('Porto container Odaiba', rect(500, 500, 150, 200), { subtitle: 'La baia' })];
    // Nothing around: whole, with its subtitle, though it is wider than one and a half times the area (QA finding 2).
    expect(place({ areas })['area:Porto container Odaiba']).toMatchObject({ text: 'Porto container Odaiba', subtitle: 'La baia', hidden: false });
    // A row of places down each side of the area: the whole name (236 px) fits nowhere, a cut one fits between them.
    const pins: GeoPin[] = [];
    for (let y = 480; y <= 720; y += 20) pins.push(pin(`l${y}`, 490, y, { name: null }), pin(`r${y}`, 660, y, { name: null }));
    const label = place({ areas, pins })['area:Porto container Odaiba'];
    expect(label).toMatchObject({ text: 'Porto conta…', full: 'Porto container Odaiba', subtitle: null, hidden: false });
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

  it('moves a name to where its subtitle has room too, leaves the subtitle out when nowhere has, and cuts a long one', () => {
    // A place's marker just under the centre: the name moves so that the subtitle clears it.
    const pins = [pin('p', 300, 270, { name: null })];
    const moved = place({ areas: [area('Shibuya', rect(100, 100, 400, 300), { subtitle: 'Mille telefoni' })], pins });
    expect(moved['area:Shibuya']).toMatchObject({ hidden: false, subtitle: 'Mille telefoni' });
    expectClear(moved, pins);
    // An area only as tall as the name, with places under it and over it: the name stays inside, the subtitle has no room.
    const row = [150, 250, 350, 450].map((x) => pin(`p${x}`, x, 345, { name: null }));
    const rows = [...row, ...[150, 250, 350, 450].map((x) => pin(`q${x}`, x, 285, { name: null }))];
    const blocked = place({ areas: [area('Shibuya', rect(100, 300, 400, 30), { subtitle: 'Mille telefoni' })], pins: rows });
    expect(blocked['area:Shibuya']).toMatchObject({ hidden: false, subtitle: null });
    expect(blocked['area:Shibuya'].box.y).toBeGreaterThanOrEqual(300);
    expectClear(blocked, rows);
    // At the bottom of the plane: the name goes over the area's top edge, where the subtitle is still in the plane.
    const low = place({ areas: [area('Shibuya', rect(100, 970, 400, 30), { subtitle: 'Mille telefoni' })] }, { plane: [1000, 1000] });
    expect(low['area:Shibuya']).toMatchObject({ hidden: false, subtitle: 'Mille telefoni' });
    expect(low['area:Shibuya'].box.y + low['area:Shibuya'].box.height).toBeLessThanOrEqual(1000);
    // A plane only as tall as the name: no room for the subtitle anywhere.
    const flat = place({ areas: [area('Shibuya', rect(100, 0, 400, 30), { subtitle: 'Mille telefoni' })] }, { plane: [1000, 30] });
    expect(flat['area:Shibuya']).toMatchObject({ hidden: false, subtitle: null });
    // A subtitle is 168 px of text at most, whatever its name's width.
    const long = place({ areas: [area('Shibuya', rect(100, 100, 600, 300), { subtitle: 'Dove mille telefoni squillano insieme' })] });
    expect(long['area:Shibuya'].subtitle).toBe('Dove mille tele…');
    expect(long['area:Shibuya'].box.width).toBeLessThanOrEqual(168 + 16);
  });
});

describe('second fix round of ticket #543: a name goes where its subtitle has room too', () => {
  const shibuya = area('Shibuya', rect(100, 300, 400, 30), { subtitle: 'Mille telefoni' });
  // Places just under the area: inside it the name fits alone, the subtitle under it would lie on their markers.
  const row = [150, 250, 350, 450].map((x) => pin(`p${x}`, x, 345, { name: null }));

  it("writes the name over its area's edge, with its subtitle, before inside it without (QA fix round, finding 1)", () => {
    const labels = place({ areas: [shibuya], pins: row });
    expect(labels['area:Shibuya']).toMatchObject({ hidden: false, text: 'Shibuya', subtitle: 'Mille telefoni' });
    // Over the top edge, its centre still in the area, clear of the markers.
    const { box } = labels['area:Shibuya'];
    expect(box.y).toBeLessThan(300);
    expect(box.y + 25 / 2).toBeGreaterThanOrEqual(300);
    expectClear(labels, row);
  });

  it('keeps a spot inside with the subtitle before one over the edge', () => {
    const labels = place({ areas: [area('Shibuya', rect(100, 100, 400, 300), { subtitle: 'Mille telefoni' })] });
    expect(labels['area:Shibuya'].box).toEqual({ x: 300 - 78, y: 250 - 20, width: 156, height: 40 });
  });

  it('never takes the spot of a place for it: the place keeps its name, the area goes without its subtitle', () => {
    // The only room for the subtitle is over the top edge, where a place's name already is.
    const above = pin("L'ultimo posto", 80, 285, { labelSide: 'right' });
    const wide = pin('Un posto molto lontano', 300, 285, { labelSide: 'right' });
    const labels = place({ areas: [shibuya], pins: [...row, above, wide] });
    expect(labels["pin:L'ultimo posto"].hidden).toBe(false);
    expect(labels['pin:Un posto molto lontano'].hidden).toBe(false);
    expect(labels['area:Shibuya']).toMatchObject({ hidden: false, text: 'Shibuya', subtitle: null });
    expectClear(labels, [...row, above, wide]);
  });

  it("leaves the name of a Document's smaller area inside it", () => {
    const large = area('big', rect(600, 100, 600, 600), { documentId: 'd', name: 'Shibuya', subtitle: 'Mille telefoni' });
    const small = { ...shibuya, documentId: 'd' };
    const labels = place({ areas: [large, small], pins: row });
    expect(labels['area:Shibuya']).toMatchObject({ hidden: false, subtitle: null });
    expect(labels['area:Shibuya'].box.y).toBeGreaterThanOrEqual(300);
  });

  it("finds the one spot left for the name and its subtitle, against the plane's edge (the Demo's map on a phone, Grandi)", () => {
    // An area at the plane's left edge, places under it and one at its right end: the plate of 156 px has room
    // only over the top edge and against the plane's edge, between the search's steps.
    const pins = [pin('under', 50, 345, { name: null }), pin('beside', 170, 310, { name: null })];
    const labels = place({ areas: [area('Shibuya', rect(0, 300, 170, 30), { subtitle: 'Mille telefoni' })], pins }, { plane: [1000, 1000] });
    expect(labels['area:Shibuya']).toMatchObject({ hidden: false, text: 'Shibuya', subtitle: 'Mille telefoni' });
    const { box } = labels['area:Shibuya'];
    expect(box.x).toBe(0);
    expect(box.width).toBe(156);
    expect(box.y).toBeLessThan(300);
    expect(insideShape({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, rect(0, 300, 170, 30))).toBe(true);
    expectClear(labels, pins);
  });

  it('shows the subtitle at each zoom step once it has been shown, at the three sizes', () => {
    for (const size of LABEL_SIZES) {
      const subtitles = ZOOMS.map((s) => placeScaled(sampleBoard(), size, s)['area:Shibuya'].subtitle);
      const first = subtitles.findIndex((subtitle) => subtitle !== null);
      expect(first, size).toBeGreaterThanOrEqual(0);
      expect(subtitles.slice(first), size).not.toContain(null);
    }
  });
});

describe("placing the links' labels", () => {
  const pins = [pin('a', 200, 500, { name: null }), pin('b', 800, 500, { name: null })];

  it("writes a label beside its curve, with room for the dot in the link's color", () => {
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
    // The dot and its gap (12 px), the eye and its gap (18 px), the label, the padding.
    expect(labels['link:l:label']).toMatchObject({ masterOnly: true, box: { width: 12 + 18 + 80 + 12 } });
    expect(labels['link:l:reverse'].text).toBe('una promessa f…');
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
    const steps = [0.5, 1.3, 2.6, 4, 5, 6].map((s) => {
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
    const grown = wholeBox(left, 1, style, measure, 2000, 2000)!;
    expect(grown.x + grown.width).toBe(left.box.x + left.box.width);
    expect(grown.width).toBe(name.length * 10 + 18 + 12);
    const below = place({ pins: [pin('p', 900, 500, { name, labelSide: 'below' })] })['pin:p'];
    const centred = wholeBox(below, 1, style, measure, 2000, 2000)!;
    expect(centred.x + centred.width / 2).toBe(900);
    // Near the edge it is moved inside the plane.
    expect(wholeBox(right, 1, style, measure, 400, 2000)!.x).toBe(400 - (name.length * 10 + 12));
  });

  it('goes over or under its own marker when the plane is too narrow to stay beside it (QA fix round, note 2)', () => {
    const covered = (box: { x: number; y: number; width: number; height: number }, at: { x: number; y: number }) =>
      overlap(box, { x: at.x - 11, y: at.y - 11, width: 22, height: 22 });
    // A phone: the plane is 400 px wide, the whole name 332 px, the place in the middle.
    const middle = place({ pins: [pin('p', 200, 500, { name })] }, { plane: [400, 2000] })['pin:p'];
    expect(middle.marker).toEqual({ x: 200, y: 500 });
    const over = wholeBox(middle, 1, style, measure, 400, 2000)!;
    expect(over).toEqual({ x: 400 - 332, y: 500 - 14 - 20, width: 332, height: 20 });
    expect(covered(over, { x: 200, y: 500 })).toBe(0);
    // No room over it at the top of the plane: under it.
    const top = place({ pins: [pin('p', 200, 20, { name })] }, { plane: [400, 2000] })['pin:p'];
    const under = wholeBox(top, 1, style, measure, 400, 2000)!;
    expect(under.y).toBe(20 + 14);
    expect(covered(under, { x: 200, y: 20 })).toBe(0);
    // A plane too low for either: no whole name, it stays as at rest (ticket #549).
    const low = place({ pins: [pin('p', 200, 20, { name })] }, { plane: [400, 40] })['pin:p'];
    expect(wholeBox(low, 1, style, measure, 400, 40)).toBeNull();
    // Twice the plane units at half the zoom.
    const far = place({ pins: [pin('p', 400, 1000, { name })] }, { plane: [800, 4000], s: 2 })['pin:p'];
    expect(wholeBox(far, 2, style, measure, 800, 4000)!.y).toBe(1000 - 28 - 40);
  });

  it("keeps an area's plate when its name is whole, and widens a link's", () => {
    const areaLabel = place({ areas: [area('Shibuya', rect(100, 100, 400, 300), { subtitle: 'Mille telefoni' })] })['area:Shibuya'];
    expect(wholeBox(areaLabel, 1, style, measure, 2000, 2000)).toEqual(areaLabel.box);
    const pins = [pin('a', 200, 500, { name: null }), pin('b', 800, 500, { name: null })];
    const linkLabel = place({ pins, links: [link('una promessa fatta molto tempo fa', 'a', 'b')] })['link:una promessa fatta molto tempo fa:label'];
    expect(wholeBox(linkLabel, 1, style, measure, 2000, 2000)!.width).toBe(12 + 33 * 10 + 12);
  });

  describe("next to other places' markers (ticket #549)", () => {
    const covered = (box: LabelBox, at: { x: number; y: number }) => overlap(box, { x: at.x - 11, y: at.y - 11, width: 22, height: 22 });
    // A phone: the plane is 400 px wide, the whole name 332 px, so its plate runs from 68 to 400 whatever the line.
    const own = { x: 200, y: 500 };
    const board = (others: { x: number; y: number }[]) => ({
      pins: [pin('p', own.x, own.y, { name }), ...others.map((at, index) => pin(`n${index}`, at.x, at.y, { name: null }))],
    });
    const whole = (others: { x: number; y: number }[], plane: [number, number] = [400, 2000]) => {
      const label = place(board(others), { plane })['pin:p'];
      expect(label.box.y).toBe(490);
      return wholeBox(label, 1, style, measure, plane[0], plane[1], [own, ...others]);
    };

    it('goes under its marker when the line over it lies on a neighbour, and the other way round', () => {
      // Over its marker the plate (466 to 486) would lie on the neighbour at (120, 470).
      const over = { x: 120, y: 470 };
      const under = whole([over])!;
      expect(under).toEqual({ x: 68, y: 500 + 14, width: 332, height: 20 });
      expect(covered(under, over) + covered(under, own)).toBe(0);
      // A neighbour under it only: over its marker, as before.
      expect(whole([{ x: 120, y: 530 }])!.y).toBe(500 - 14 - 20);
      // A neighbour the plate does not reach changes nothing.
      expect(whole([{ x: 30, y: 470 }])!.y).toBe(500 - 14 - 20);
    });

    it('goes one line further, over the neighbour, when neither side of its marker is free', () => {
      const [over, under] = [
        { x: 120, y: 470 },
        { x: 120, y: 530 },
      ];
      const box = whole([over, under])!;
      // Over the neighbour that is over it: 14 px from its point, as over its own.
      expect(box.y).toBe(470 - 14 - 20);
      for (const at of [own, over, under]) expect(covered(box, at)).toBe(0);
      // No room over that one at the top of the plane: under the lower neighbour.
      const low = pin('p', 200, 60, { name });
      const label = place({ pins: [low] }, { plane: [400, 2000] })['pin:p'];
      const markers = [
        { x: 120, y: 30 },
        { x: 120, y: 90 },
      ];
      expect(wholeBox(label, 1, style, measure, 400, 2000, markers)!.y).toBe(90 + 14);
    });

    it('gives no whole name when every line near it lies on a marker: the name stays as at rest', () => {
      // Two markers over it and two under: the first free lines are 88 px away, more than three plates.
      const stack = [-64, -30, 30, 64].map((dy) => ({ x: 120, y: own.y + dy }));
      expect(whole(stack)).toBeNull();
      // Without the top one, the line over the neighbour is free, 54 px up.
      expect(whole(stack.slice(1))!.y).toBe(470 - 14 - 20);
    });

    it("keeps a link's label off a marker too", () => {
      const ends = [pin('a', 200, 500, { name: null }), pin('b', 800, 500, { name: null })];
      const label = place({ pins: ends, links: [link('una promessa fatta molto tempo fa', 'a', 'b')] })['link:una promessa fatta molto tempo fa:label'];
      const line = wholeBox(label, 1, style, measure, 2000, 2000)!;
      // A place where the whole label would lie, beside the cut one.
      const beside = { x: line.x + 8, y: label.box.y + 10 };
      expect(covered(label.box, beside)).toBe(0);
      expect(covered(line, beside)).toBeGreaterThan(0);
      const moved = wholeBox(label, 1, style, measure, 2000, 2000, [beside])!;
      expect(moved).toEqual({ ...line, y: beside.y - 14 - 20 });
      expect(covered(moved, beside)).toBe(0);
    });

    it('measures the way to the markers in screen pixels at every zoom', () => {
      const label = place({ pins: [pin('p', 400, 1000, { name })] }, { plane: [800, 4000], s: 2 })['pin:p'];
      // Twice the plane units at half the zoom: the line over its marker lies on (240, 940), the one under is free.
      expect(wholeBox(label, 2, style, measure, 800, 4000, [{ x: 240, y: 940 }])!.y).toBe(1000 + 28);
    });
  });

  it('outlines the way from a cut name to its whole plate (ticket #549)', () => {
    const rest = { x: 215, y: 490, width: 172, height: 20 };
    // The plate over the name, wider on both sides.
    expect(bridgeOutline(rest, { x: 68, y: 466, width: 332, height: 20 })).toEqual([
      { x: 68, y: 466 },
      { x: 400, y: 466 },
      { x: 400, y: 486 },
      { x: 387, y: 510 },
      { x: 215, y: 510 },
      { x: 68, y: 486 },
    ]);
    // Under it.
    expect(bridgeOutline(rest, { x: 68, y: 514, width: 332, height: 20 })).toEqual([
      { x: 215, y: 490 },
      { x: 387, y: 490 },
      { x: 400, y: 514 },
      { x: 400, y: 534 },
      { x: 68, y: 534 },
      { x: 68, y: 514 },
    ]);
    // Flush with it on both sides: the four corners around the two.
    expect(bridgeOutline(rest, { ...rest, y: 440 })).toEqual([
      { x: 215, y: 440 },
      { x: 387, y: 440 },
      { x: 387, y: 510 },
      { x: 215, y: 510 },
    ]);
  });
});

describe('a name while the pointer or the keyboard is on its item (ticket #563)', () => {
  const name = "L'ultimo posto noto del Registro";
  // A phone: the plane is 400 px wide, the place in the middle, its name cut to 172 px beside it.
  const own = { x: 200, y: 500 };
  const cut = place({ pins: [pin('p', own.x, own.y, { name })] }, { plane: [400, 2000] })['pin:p'];
  const covered = (box: LabelBox, at: { x: number; y: number }) => overlap(box, { x: at.x - 11, y: at.y - 11, width: 22, height: 22 });

  it('is whole where the whole name has a spot, and as at rest where it has none or was whole already', () => {
    expect(cut.text).not.toBe(name);
    expect(activeBox(cut, 1, style, measure, 400, 2000, [own])).toEqual({ box: { x: 68, y: 500 - 14 - 20, width: 332, height: 20 }, whole: true });
    // Markers on every line near it: the cut name where it is.
    const stack = [-64, -30, 30, 64].map((dy) => ({ x: 120, y: own.y + dy }));
    expect(activeBox(cut, 1, style, measure, 400, 2000, [own, ...stack])).toEqual({ box: cut.box, whole: false });
    // A plane narrower than the whole name.
    const narrow = { ...cut, box: { x: 0, y: 490, width: 142, height: 20 }, marker: undefined };
    expect(activeBox(narrow, 1, style, measure, 150, 2000, [])).toEqual({ box: narrow.box, whole: false });
    // A name that is whole at rest stays on its plate.
    const short = place({ pins: [pin('p', 200, 500, { name: 'Ginza' })] })['pin:p'];
    expect(activeBox(short, 1, style, measure, 2000, 2000, [own])).toEqual({ box: short.box, whole: false });
  });

  it('brings back a name left out at rest: whole where it can, else cut, on no marker', () => {
    const hidden = { ...cut, hidden: true };
    expect(activeBox(hidden, 1, style, measure, 400, 2000, [own])).toEqual({ box: { x: 68, y: 466, width: 332, height: 20 }, whole: true });
    // The plane is narrower than the whole name (332 px): the cut name, where it was tried, when that is on no marker.
    const tight = { ...hidden, box: { x: 128, y: 490, width: 172, height: 20 }, marker: { x: 113, y: 500 } };
    expect(activeBox(tight, 1, style, measure, 300, 2000, [tight.marker])).toEqual({ box: tight.box, whole: false });
    // A neighbour's marker under the cut name: the nearest line off it, 14 px under its point.
    const neighbour = { x: 250, y: 495 };
    const moved = activeBox(tight, 1, style, measure, 300, 2000, [tight.marker, neighbour])!;
    expect(moved).toEqual({ box: { ...tight.box, y: 495 + 14 }, whole: false });
    expect(covered(moved.box, neighbour) + covered(moved.box, tight.marker)).toBe(0);
    // A marker that shares no more than the line's edge is not in the way.
    expect(activeBox(tight, 1, style, measure, 300, 2000, [tight.marker, { x: 250, y: 490 - 11 + 5e-7 }])).toEqual({ box: tight.box, whole: false });
    // Its own marker under it (the plate was pushed back inside the plane): off that too.
    const onOwn = { ...tight, marker: { x: 200, y: 500 } };
    expect(activeBox(onOwn, 1, style, measure, 300, 2000, [])!.box.y).toBe(500 - 14 - 20);
  });

  it('gives nothing when the cut name has no line off the markers, or the plane is smaller than its plate', () => {
    const hidden = { ...cut, hidden: true, box: { x: 128, y: 490, width: 172, height: 20 }, marker: { x: 113, y: 500 } };
    const stack = [-64, -30, 0, 30, 64].map((dy) => ({ x: 250, y: 500 + dy }));
    expect(activeBox(hidden, 1, style, measure, 300, 2000, [hidden.marker, ...stack])).toBeNull();
    expect(activeBox(hidden, 1, style, measure, 160, 2000, [])).toBeNull();
    expect(activeBox(hidden, 1, style, measure, 300, 15, [])).toBeNull();
    // Shown at rest, a plate larger than the plane is not drawn either.
    expect(activeBox({ ...hidden, hidden: false }, 1, style, measure, 160, 2000, [])).toBeNull();
  });

  it('looks for the line quickly among 300 markers, crowded or not (fix round, QA finding 1)', () => {
    const hidden = { ...cut, hidden: true, box: { x: 128, y: 490, width: 172, height: 20 }, marker: { x: 113, y: 500 } };
    // A map zoomed far out: every marker within reach of the name, 6 px apart, so no line is free and each is tried.
    const crowd = Array.from({ length: 300 }, (_, i) => ({ x: 130 + (i % 12) * 14, y: 410 + Math.floor(i / 12) * 6 + (i % 12) * 0.25 }));
    // The same number spread over a large plane: a few near the name, the rest far from it.
    const spread = Array.from({ length: 300 }, (_, i) => ({ x: 20 + (i % 20) * 150, y: 30 + Math.floor(i / 20) * 130 }));
    const started = performance.now();
    for (let i = 0; i < 20; i++) {
      expect(activeBox(hidden, 1, style, measure, 300, 2000, crowd)).toBeNull();
      expect(activeBox({ ...hidden, marker: undefined }, 1, style, measure, 3000, 2000, spread)).not.toBeNull();
    }
    // One hover is one or two of these: it has to stay far under a frame (40 took seconds before the fix).
    expect(performance.now() - started).toBeLessThan(400);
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

// Widths that follow the font's size, with fractions, as a real font's do.
const scaled: Measure = (text, font) => text.length * Number(/([\d.]+)px/.exec(font)![1]) * 0.463;

function placeScaled(board: Partial<GeoBoard>, size: LabelSize, s: number, plane: [number, number] = [1600, 1000]) {
  const whole: GeoBoard = { areas: [], pins: [], links: [], ...board };
  const labels = placeLabels({
    board: whole,
    named: new Set(whole.areas.map((item) => item.id)),
    planeWidth: plane[0],
    planeHeight: plane[1],
    s,
    style: LABEL_STYLES[size],
    measure: scaled,
  });
  return Object.fromEntries(labels.map((label) => [label.key, label])) as Record<string, PlacedLabel>;
}

/** The zooms the buttons step through, from far out to far in, as plane units per pixel. */
const ZOOMS = Array.from({ length: 24 }, (_, step) => 1 / (0.05 * 1.25 ** step));

describe('fix round of ticket #543', () => {
  it('shows a subtitle at every zoom where it has room (QA finding 1)', () => {
    // A roomy area, nothing near its name: the subtitle is wider than the name, so its plate has side strips.
    const areas = [area('Shibuya', rect(203.7, 151.3, 611.9, 437.1), { subtitle: 'Mille telefoni' })];
    for (const size of LABEL_SIZES) {
      const missing = ZOOMS.filter((s) => s < 2.5 && placeScaled({ areas }, size, s)['area:Shibuya'].subtitle === null);
      expect(missing, size).toEqual([]);
    }
  });
});

// The Demo's map in small: two areas, one too narrow for its long name, places, a Master-only one, links.
function sampleBoard(): GeoBoard {
  const pins = [
    pin('Il manga kissa', 420, 330),
    pin("L'ultimo posto noto del Registro", 760, 300),
    pin('Sala giochi', 520, 520),
    pin('Covo', 300, 620, { masterOnly: true }),
    pin('Molo 7', 1330, 700, { labelSide: 'left' }),
  ];
  return {
    areas: [
      area('Shibuya', rect(203.7, 151.3, 611.9, 437.1), { subtitle: 'Mille telefoni' }),
      area('Porto container di Odaiba', rect(1180.4, 520.6, 262.1, 330.3), { subtitle: 'Dove la città incontra la baia' }),
    ],
    pins,
    links: [
      link('consegna ogni notte', 'Il manga kissa', 'Molo 7', { color: 'brown' }),
      link('deve un favore', 'Sala giochi', 'Covo', { masterOnly: true, color: 'cobalt' }),
    ],
  };
}

/** How many characters of a name, and of its subtitle, are written; null for a name with no spot (or no subtitle). */
function written(labels: Record<string, PlacedLabel>): Record<string, [number | null, number | null]> {
  const count = (text: string) => text.replace('…', '').length;
  return Object.fromEntries(
    Object.values(labels).map((label) => [label.key, label.hidden ? [null, null] : [count(label.text), label.subtitle === null ? null : count(label.subtitle)]]),
  );
}

describe('fix round of ticket #543: a smaller size never shows less, and nothing leaves the plane', () => {
  it('cuts each kind of name at the same character at every size (QA finding 2)', () => {
    const board: GeoBoard = {
      areas: [area('Il grande porto dei container della baia di Odaiba', rect(100, 100, 1400, 800), { subtitle: 'Dove la città incontra la baia, tra le gru e i magazzini' })],
      pins: [pin("L'ultimo posto noto del Registro", 300, 200), pin('b', 1300, 200, { name: null })],
      links: [link('una promessa fatta molto tempo fa', "L'ultimo posto noto del Registro", 'b')],
    };
    const texts = LABEL_SIZES.map((size) => Object.values(placeScaled(board, size, 1)).map((label) => [label.key, label.text, label.subtitle]));
    expect(texts[0]).toEqual(texts[1]);
    expect(texts[2]).toEqual(texts[1]);
    // And they are cut: the test is not passing on whole names.
    expect(texts[1].every(([, text]) => String(text).endsWith('…'))).toBe(true);
  });

  it('writes an area name whole at the small size where the larger ones write it whole (QA finding 2)', () => {
    // On a phone: the area is 105 px wide at this zoom, the small plate a hair over one and a half times that.
    const areas = [area('Porto container di Odaiba', rect(1180.4, 520.6, 262.1, 330.3), { subtitle: 'Dove la città incontra la baia' })];
    const s = 262.1 / 105;
    const names = LABEL_SIZES.map((size) => placeScaled({ areas }, size, s)['area:Porto container di Odaiba']);
    expect(names.map((label) => label.text)).toEqual(Array(3).fill('Porto container di Odaiba'));
    expect(names.map((label) => label.subtitle)).toEqual(Array(3).fill('Dove la città incontra la baia'));
    expect(names.every((label) => !label.hidden)).toBe(true);
  });

  it('writes at each zoom at least as much of a name at a smaller size as at a larger one, wherever both have a spot', () => {
    // Which names find a spot on a crowded map is another matter (AC4): this is about how much of a name is written.
    const board = sampleBoard();
    let compared = 0;
    for (const s of [100, 40, 25, 16, 12.5, ...ZOOMS]) {
      const sizes = LABEL_SIZES.map((size) => written(placeScaled(board, size, s)));
      for (const key of Object.keys(sizes[0])) {
        for (const line of [0, 1]) {
          for (const [smaller, larger] of [[sizes[0], sizes[1]], [sizes[1], sizes[2]]]) {
            const [less, more] = [larger[key][line], smaller[key][line]];
            if (less === null || more === null) continue;
            compared += 1;
            expect(more, `${key} at ${s}`).toBeGreaterThanOrEqual(less);
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(200);
  });

  it('keeps every plate inside the plane and off the others at every zoom and size, far zoomed out too (AC2, AC3, QA finding 6)', () => {
    const board = sampleBoard();
    for (const size of LABEL_SIZES) {
      // From 1% (the plane is 16 px wide) to the closest zoom.
      for (const s of [100, 40, 25, 16, 12.5, ...ZOOMS]) {
        const labels = placeScaled(board, size, s);
        expectClear(labels, board.pins, s);
        for (const label of Object.values(labels)) {
          const { box } = label;
          // Hidden names keep a box for the hover: it is inside the plane too whenever the plane can hold it.
          if (label.hidden && (box.width > 1600 || box.height > 1000)) continue;
          expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1600 + 1e-9 && box.y + box.height <= 1000 + 1e-9, `${label.key} ${size} ${s}`).toBe(true);
        }
      }
    }
  });

  it('cuts a name to what a narrow plane holds, and leaves it out when not even that fits (QA finding 6)', () => {
    const pins = [pin('Il manga kissa', 50, 50)];
    // The plane is 100 px wide: 88 px for the text, seven characters and the ellipsis.
    const narrow = place({ pins }, { plane: [100, 100] })['pin:Il manga kissa'];
    expect(narrow).toMatchObject({ text: 'Il mang…', hidden: false });
    expect(narrow.box.x >= 0 && narrow.box.x + narrow.box.width <= 100).toBe(true);
    // 20 px wide: not one character and the ellipsis.
    expect(place({ pins }, { plane: [20, 100] })['pin:Il manga kissa'].hidden).toBe(true);
    // Lower than a plate.
    expect(place({ pins }, { plane: [400, 15] })['pin:Il manga kissa'].hidden).toBe(true);
    // An area's name and a link's label the same way.
    const areas = [area('Porto container di Odaiba', rect(10, 10, 80, 80))];
    expect(place({ areas }, { plane: [100, 100] })['area:Porto container di Odaiba']).toMatchObject({ text: 'Porto c…', hidden: false });
    expect(place({ areas }, { plane: [20, 100] })['area:Porto container di Odaiba'].hidden).toBe(true);
    const ends = [pin('a', 10, 50, { name: null }), pin('b', 90, 50, { name: null })];
    const label = place({ pins: ends, links: [link('consegna ogni notte', 'a', 'b')] }, { plane: [100, 100] })['link:consegna ogni notte:label'];
    expect(label.text).toBe('conseg…');
    expect(label.box.x >= 0 && label.box.x + label.box.width <= 100).toBe(true);
  });
});
