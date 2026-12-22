import { ViewportPortal } from '@xyflow/react';
import { useOnScreenSize } from '../../hooks/useOnScreenSize';
import type { Guide } from '../../lib/alignment';
import { CONTROLS_Z_INDEX } from '../../lib/maps';

/** How far a guide runs past the cards on its line, in pixels on screen: over their edges alone it is hardly seen. */
const OVERHANG = 12;

/**
 * The lines a dragged card or group is lined up with (ticket #501): one pixel
 * thick on screen at any zoom, above the cards, taking no press.
 */
export function AlignmentGuides({ guides }: { guides: Guide[] }) {
  const { onScreen } = useOnScreenSize();
  const thickness = onScreen(1);
  const overhang = onScreen(OVERHANG);
  return (
    <ViewportPortal>
      {guides.map(({ axis, at, from, to }) => (
        <div
          key={axis}
          data-guide={axis}
          aria-hidden
          style={{
            position: 'absolute',
            left: axis === 'x' ? at - thickness / 2 : from - overhang,
            top: axis === 'x' ? from - overhang : at - thickness / 2,
            width: axis === 'x' ? thickness : to - from + 2 * overhang,
            height: axis === 'x' ? to - from + 2 * overhang : thickness,
            background: 'var(--text-primary)',
            pointerEvents: 'none',
            zIndex: CONTROLS_Z_INDEX,
          }}
        />
      ))}
    </ViewportPortal>
  );
}
