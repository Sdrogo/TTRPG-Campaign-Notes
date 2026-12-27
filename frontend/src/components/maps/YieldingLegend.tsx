import { useLayoutEffect, useRef, useState } from 'react';
import { useViewportStore } from '@xyflow/react';
import type { Rect } from '../../lib/maps';
import { MapLegend, type MapLegendProps } from './MapLegend';

export interface YieldingLegendProps extends MapLegendProps {
  /** The selected relation, if any. */
  relationId: string | null;
  /** Whether a box, in screen pixels, lies on one of the selected relation's controls. */
  covers: (box: Rect) => boolean;
}

/**
 * The Legend of a free map's board, which gives way to the selected relation
 * (ticket #506): when it lies on one of the relation's handles or labels,
 * also after the board is moved, it folds to its chip, and is whole again
 * once the relation is closed. This is not the member's own fold, so nothing
 * is remembered for the map; the member may still open it from the chip, and
 * it then stays open until the relation is closed.
 */
export function YieldingLegend({ relationId, covers, ...legend }: YieldingLegendProps) {
  const frame = useRef<HTMLDivElement>(null);
  // Drawn again, so measured again, when the board is panned or zoomed.
  useViewportStore((state) => state.transform);
  const [given, setGiven] = useState<{ relationId: string; opened: boolean } | null>(null);
  if (given && given.relationId !== relationId) setGiven(null);
  // Both boxes are read on screen, so after every render, until it has folded.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (!relationId || given || legend.compact) return;
    const { left: x, top: y, width, height } = frame.current!.getBoundingClientRect();
    // oxlint-disable-next-line react/set-state-in-effect
    if (covers({ x, y, width, height })) setGiven({ relationId, opened: false });
  });
  return (
    <div ref={frame}>
      <MapLegend
        {...legend}
        yielding={given !== null && !given.opened}
        onUnfold={() => setGiven((current) => current && { ...current, opened: true })}
      />
    </div>
  );
}
