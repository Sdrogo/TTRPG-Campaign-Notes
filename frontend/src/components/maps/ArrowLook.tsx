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
