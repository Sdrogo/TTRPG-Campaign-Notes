import type { CSSProperties } from 'react';
import { ArrowRightIcon } from '@phosphor-icons/react';
import { LABEL_SIGN_WIDTH } from '../../lib/maps';

/**
 * The sign of the card a label of a two-way relation is towards (ticket
 * #529): an arrow turned by `angle` (degrees, 0 pointing right) on a ground
 * of the relation's color. Part of the label on the map, and beside the
 * matching field of the relation card. Not for screen readers, which are
 * told the card's name.
 */
export function LabelSign({ angle, color, style }: { angle: number; color: string; style?: CSSProperties }) {
  return (
    <span
      aria-hidden
      data-label-sign
      style={{
        display: 'grid',
        placeItems: 'center',
        width: LABEL_SIGN_WIDTH,
        flex: 'none',
        background: color,
        color: 'var(--bg-base)',
        ...style,
      }}
    >
      <ArrowRightIcon size={13} weight="bold" style={{ transform: `rotate(${angle}deg)` }} />
    </span>
  );
}
