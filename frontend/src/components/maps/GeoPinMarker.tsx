/** Screen sizes of a place's marker (design handoff of ticket #543); they stay the same at every zoom and label size. */
const DIAMOND_SIDE = 15;
const DOT_RADIUS = 2.4;
const CIRCLE_RADIUS = 8;
const RING_RADIUS = 15;
const SHADOW_RADIUS = 11;

export interface GeoPinMarkerProps {
  /** The place's point, in plane units. */
  x: number;
  y: number;
  /** How many plane units one screen pixel is at this zoom. */
  s: number;
  /** The marker's fill, a palette color (`colorValue`). */
  color: string;
  /** A Document's place: a diamond with a dot. A plain one is a circle. */
  isDocument: boolean;
  hovered: boolean;
  /** Reached with the keyboard. */
  focused: boolean;
  selected: boolean;
}

/**
 * A place's marker on a geographic map (ticket #543): a square turned 45°
 * with a dot in its centre for a Document's place, a circle for a plain one,
 * so the two differ in shape and not only in color; a soft shadow under it;
 * and one ring around it for its state: light and filled under the pointer,
 * in the accent color for keyboard focus, light for the selected place.
 */
export function GeoPinMarker({ x, y, s, color, isDocument, hovered, focused, selected }: GeoPinMarkerProps) {
  const ring = hovered
    ? { fill: 'var(--text-primary)', fillOpacity: 0.18, stroke: 'var(--text-primary)', strokeWidth: 1.5 * s }
    : focused
      ? { fill: 'none', stroke: 'var(--accent-primary)', strokeWidth: 2 * s }
      : selected
        ? { fill: 'none', stroke: 'var(--text-primary)', strokeWidth: 2 * s }
        : null;
  const half = (DIAMOND_SIDE / 2) * s;
  return (
    <>
      {ring && <circle data-ring={hovered ? 'hover' : focused ? 'focus' : 'selected'} cx={x} cy={y} r={RING_RADIUS * s} {...ring} />}
      <circle cx={x} cy={y + 1.5 * s} r={SHADOW_RADIUS * s} fill="rgba(0, 0, 0, 0.45)" />
      {isDocument ? (
        <>
          <rect
            x={x - half}
            y={y - half}
            width={2 * half}
            height={2 * half}
            rx={1.5 * s}
            transform={`rotate(45 ${x} ${y})`}
            fill={color}
            stroke="var(--bg-base)"
            strokeWidth={2 * s}
          />
          <circle cx={x} cy={y} r={DOT_RADIUS * s} fill="var(--bg-base)" />
        </>
      ) : (
        <circle cx={x} cy={y} r={CIRCLE_RADIUS * s} fill={color} stroke="var(--bg-base)" strokeWidth={2 * s} />
      )}
    </>
  );
}
