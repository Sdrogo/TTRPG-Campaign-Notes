import { memo } from 'react';
import { useGeoActive, type GeoActiveStore } from '../../lib/geoActive';
import { EyeSlashIcon } from '@phosphor-icons/react';
import { ICON_GAP, activeBox, bridgeOutline, labelFont, labelItemKey, leadWidth, type LabelStyle, type Measure, type PlacedLabel } from '../../lib/geoLabels';
import { colorValue, type Point } from '../../lib/maps';

export interface GeoLabelLayerProps {
  /** Every name of the map as `placeLabels` placed it, lowest priority first. */
  labels: PlacedLabel[];
  /** How many plane units one screen pixel is, at the zoom the names were placed for. */
  s: number;
  style: LabelStyle;
  measure: Measure;
  planeWidth: number;
  planeHeight: number;
  /** Every place's point, named or not: a name shown under the pointer or on focus keeps off their markers (tickets #549 and #563). */
  markers: readonly Point[];
  /** The item (`labelItemKey`) under the pointer, reached with the keyboard, and selected; null for none. */
  hovered: string | null;
  focused: string | null;
  selected: string | null;
  /** The items the Tag filter or a legend row leaves out: their names are drawn at 20%. */
  faded: ReadonlySet<string>;
  /** While a drag shows a change: how far each name (by its key) follows its item. */
  shifts: ReadonlyMap<string, Point> | null;
  /** Whether a click on a link's label opens the link (the map is being edited). */
  linksOpen: boolean;
  /** Whether places and areas are dragged rather than opened (the select tool while editing). */
  shaping: boolean;
  /** A press on a name: it stands for its item. */
  onPress: (event: React.PointerEvent, label: PlacedLabel) => void;
  onOpenLink: (linkId: string) => void;
}

/**
 * The names of a geographic map (ticket #543), each on its plate
 * (`--bg-base` at 90%) so it reads on any background image: places in the
 * text font, areas in the display font with their subtitle on the same
 * plate, link labels in italics after a dot in the link's color (the text
 * itself is `--text-primary`: several link colors are too faint to read on
 * the plate). A name with no room at this zoom is not drawn until its item
 * is hovered, focused or selected. Under the pointer or on keyboard focus a
 * name is shown whole, raised over the others, on no place's marker
 * (`activeBox`, tickets #549 and #563); with no spot for the whole name it
 * stays cut, and one that was left out is drawn cut on the nearest line off
 * the markers, or not at all when there is none (the board then puts the
 * name in a tooltip on the item). A cut name carries its full text as its
 * title; while the pointer or the keyboard is on its place or area that
 * title is for the pointer only, hidden from assistive technology, which has
 * the name on the item. A Master-only name is muted, after a crossed eye.
 * No plate is drawn wider or taller than the plane. The raised or focused name is a
 * second copy drawn after the others (`data-label`), over its own name left
 * in place unseen (`data-label-under`, hidden from assistive technology and
 * without its title): no name's element ever moves in the document, or the
 * browser would not say that the pointer left it (ticket #550). Each copy
 * names its item in `data-hover`: the board reads what is under the pointer
 * from there (ticket #563), so the layer has no hover handlers of its own.
 * Memoized: panning the map redraws none of it.
 */
export const GeoLabelLayer = memo(function GeoLabelLayer({
  labels,
  s,
  style,
  measure,
  planeWidth,
  planeHeight,
  markers,
  hovered,
  focused,
  selected,
  faded,
  shifts,
  linksOpen,
  shaping,
  onPress,
  onOpenLink,
}: GeoLabelLayerProps) {
  const drawn = labels.flatMap((label) => {
    const item = labelItemKey(label);
    const [isHovered, isFocused] = [hovered === item, focused === item];
    const [active, isSelected] = [isHovered || isFocused, selected === item];
    if (label.hidden && !active && !isSelected) return [];
    // Zoomed so far out that the plane is smaller than the plate: nothing to draw inside it.
    if (label.box.width > planeWidth || label.box.height > planeHeight) return [];
    const cut = label.text !== label.full;
    // While the pointer or the keyboard is on it: the whole name where it has a spot off every marker, else the cut one.
    const shown = active ? activeBox(label, s, style, measure, planeWidth, planeHeight, markers) : null;
    const whole = shown?.whole ? shown.box : null;
    // A name left out at rest has no plate of its own: cut, it goes on a line off the markers, and with none it is
    // not drawn. The selected one is drawn where it was, and stays there.
    if (label.hidden && !shown && !isSelected) return [];
    const moved = shown && label.hidden && !isSelected ? shown.box : null;
    // A place's plate rises under the pointer; any other only to show a name that was cut or left out.
    const raised = isHovered && (label.kind === 'pin' || cut || label.hidden);
    return [{ label, item, isFocused, cut, whole, moved, raised, top: raised || isFocused }];
  });
  // Every name keeps its place in the document, whatever is hovered or focused (ticket #550): the browser sends no
  // `pointerout` for an element that was taken out and put back under the pointer, so a name moved to the end to be
  // drawn last was never told that the pointer had left. What is raised or focused is drawn a second time, after
  // all the others, and the name it comes from stays where it was, unseen, still taking the pointer.
  const names = [
    ...drawn.flatMap((entry) =>
      entry.label.hidden && selected !== entry.item
        ? []
        : [entry.top ? { ...entry, isFocused: false, whole: null, moved: null, raised: false, under: true } : { ...entry, under: false }],
    ),
    ...drawn.filter((entry) => entry.top).map((entry) => ({ ...entry, under: false })),
  ];

  return (
    <g style={{ userSelect: 'none' }}>
      {names.map(({ label, item, isFocused, cut, whole, moved, raised, top, under }) => {
        const kind = label.kind === 'pin' ? 'place' : label.kind;
        const line = style[kind];
        const shift = shifts?.get(label.key);
        const placed = whole ?? moved ?? label.box;
        const box = shift ? { ...placed, x: placed.x + shift.x, y: placed.y + shift.y } : placed;
        const text = whole ? label.full : label.text;
        const icon = label.masterOnly ? style.icon * s : 0;
        const dot = label.kind === 'link' ? style.dot * s : 0;
        const lead = leadWidth(label.kind, label.masterOnly, style) * s;
        // The dot, the eye and the name together are centred on the plate.
        const content = measure(text, labelFont(kind, style)) * s + lead;
        const left = box.x + (box.width - content) / 2;
        const middle = box.y + (line.padTop + line.line / 2) * s;
        // After the dot, when there is one.
        const eyeLeft = left + (dot ? dot + ICON_GAP * s : 0);
        const color = label.masterOnly && !raised ? 'var(--text-muted)' : 'var(--text-primary)';
        // A cut name carries its full text as its title. On the copy shown while the pointer or the keyboard is on a
        // place or an area, that title is a tooltip for the pointer only: the item tells the name itself.
        const titled = cut && !whole && !under;
        const unspoken = under || (titled && top && label.kind !== 'link');
        return (
          <g
            key={top && !under ? `top:${label.key}` : label.key}
            {...(under ? { 'data-label-under': label.key } : { 'data-label': label.key })}
            // No name is told twice to assistive technology: not the one unseen under its copy, nor a cut copy's title.
            aria-hidden={unspoken || undefined}
            data-hover={item}
            opacity={under ? 0 : faded.has(item) ? 0.2 : 1}
            style={{ cursor: label.kind === 'link' ? (linksOpen ? 'pointer' : 'default') : shaping ? 'move' : 'pointer' }}
            onPointerDown={(event) => onPress(event, label)}
            onClick={label.kind === 'link' ? () => onOpenLink(label.itemId) : undefined}
          >
            {titled && <title>{label.full}</title>}
            <rect
              x={box.x}
              y={box.y}
              width={box.width}
              height={box.height}
              rx={3 * s}
              fill={raised ? 'var(--bg-raised)' : 'var(--bg-base)'}
              fillOpacity={raised ? 1 : 0.9}
              stroke={isFocused ? 'var(--accent-primary)' : raised ? 'var(--text-primary)' : undefined}
              strokeWidth={isFocused ? 2 * s : raised ? s : undefined}
            />
            {label.kind === 'link' && <circle data-link-dot cx={left + dot / 2} cy={middle} r={dot / 2} fill={colorValue(label.color!)} />}
            {label.masterOnly && <EyeSlashIcon aria-hidden x={eyeLeft} y={middle - icon / 2} size={icon} color={color} />}
            <text
              aria-hidden
              x={left + lead}
              y={middle}
              fontSize={line.font * s}
              fontWeight={label.kind === 'pin' ? 500 : label.kind === 'area' ? 600 : 400}
              fontStyle={label.kind === 'link' ? 'italic' : undefined}
              dominantBaseline="central"
              fill={color}
              style={label.kind === 'area' ? { fontFamily: 'var(--font-display)' } : undefined}
            >
              {text}
            </text>
            {/* The whole name moved off a marker: where the cut name was, and the way from there to the plate, still take the pointer, so it does not flicker. */}
            {!label.hidden && placed.y !== label.box.y && (
              <polygon
                data-label-rest
                points={bridgeOutline(label.box, placed)
                  .map((point) => `${point.x + box.x - placed.x},${point.y + box.y - placed.y}`)
                  .join(' ')}
                fill="transparent"
              />
            )}
            {label.subtitle && (
              <text
                aria-hidden
                x={box.x + box.width / 2}
                y={box.y + (line.padTop + line.line + style.subtitle.line / 2) * s}
                fontSize={style.subtitle.font * s}
                textAnchor="middle"
                dominantBaseline="central"
                fill="var(--text-muted)"
              >
                {label.subtitle}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
});

/** What `GeoActiveLabelLayer` takes: the layer's own, with the map's store in place of what is hovered and focused. */
export interface GeoActiveLabelLayerProps extends Omit<GeoLabelLayerProps, 'hovered' | 'focused'> {
  active: GeoActiveStore;
}

/**
 * The names' layer, following what the pointer and the keyboard are on from
 * the map's store (ticket #569): a hover or focus change draws the names
 * again without the board around them being drawn again.
 */
export const GeoActiveLabelLayer = memo(function GeoActiveLabelLayer({ active, ...layer }: GeoActiveLabelLayerProps) {
  const hovered = useGeoActive(active, (now) => now.hovered);
  const focused = useGeoActive(active, (now) => now.focused);
  return <GeoLabelLayer {...layer} hovered={hovered} focused={focused} />;
});
