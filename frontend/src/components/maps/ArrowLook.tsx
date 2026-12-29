import { ARROW_STROKE, HEAD_DOT_RADIUS, HEAD_LENGTH, headCover, lineDash, type Point } from '../../lib/maps';
import type { ArrowHead, LineStyle } from '../../types/map';

/**
 * One arrowhead (ticket #499), drawn in SVG with its tip at `at` and pointing
 * the way `angle` (degrees): a filled arrow, an open one (1.7 px stroke, round
 * joins) or a dot that touches `at`. `end` says which end of the relation it
 * is, for whoever reads the drawing.
 */
export function ArrowHeadShape({
  shape,
  at,
  angle,
  color,
  end,
}: {
  shape: ArrowHead;
  at: Point;
  angle: number;
  color: string;
  end: 'from' | 'to';
}) {
  const common = {
    'data-head': shape,
    'data-end': end,
    transform: `translate(${at.x} ${at.y}) rotate(${angle})`,
    style: { pointerEvents: 'all' as const },
  };
  if (shape === 'dot') return <circle {...common} cx={-HEAD_DOT_RADIUS} cy={0} r={HEAD_DOT_RADIUS} fill={color} />;
  if (shape === 'open') {
    return (
      <path
        {...common}
        d="M -12 -6 L 0 0 L -12 6"
        fill="none"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }
  return <path {...common} d={`M -${HEAD_LENGTH} -6.6 L 0 0 L -${HEAD_LENGTH} 6.6 Z`} fill={color} />;
}

/** A short line in a line style and a color: what a "Tratto" choice of the relation card shows. */
export function LineStyleSample({ style, color }: { style: LineStyle; color: string }) {
  return (
    <svg width={44} height={14} viewBox="0 0 44 14" aria-hidden>
      <path
        d="M 2 7 H 42"
        stroke={color}
        strokeWidth={ARROW_STROKE}
        strokeLinecap="round"
        strokeDasharray={lineDash(style)}
      />
    </svg>
  );
}

/** A short line ending in an arrowhead shape, in a color: what a "Punta" choice of the relation card shows. */
export function ArrowHeadSample({ shape, color }: { shape: ArrowHead; color: string }) {
  const tip = { x: 31, y: 7 };
  return (
    <svg width={34} height={14} viewBox="0 0 34 14" aria-hidden>
      <path d={`M 2 7 H ${tip.x - headCover(shape)}`} stroke={color} strokeWidth={ARROW_STROKE} strokeLinecap="round" />
      <ArrowHeadShape shape={shape} at={tip} angle={0} color={color} end="to" />
    </svg>
  );
}

/**
 * A relation with its label, horizontal or turned along it: what the two
 * choices of the relation card's label orientation show (ticket #500). The
 * relation is a slanted line, the label a bar on its middle.
 */
export function LabelOrientationSample({ along }: { along: boolean }) {
  return (
    <svg width={22} height={18} viewBox="0 0 22 18" aria-hidden>
      <path d="M 2.5 15 L 19.5 3" stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.5} strokeLinecap="round" />
      <rect
        x={5}
        y={6.25}
        width={12}
        height={5.5}
        rx={1.5}
        fill="currentColor"
        stroke="var(--bg-base)"
        strokeWidth={1}
        transform={along ? 'rotate(-35.2 11 9)' : undefined}
      />
    </svg>
  );
}
