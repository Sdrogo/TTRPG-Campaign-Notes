import { useMediaQuery } from '@mantine/hooks';
import { useViewportStore } from '@xyflow/react';

/**
 * For what is on a map's board only to be pressed (a handle's area, a line's
 * click area): `onScreen` gives, in board units, the size that stays `mouse`
 * pixels on screen whatever the zoom, or `touch` pixels on a touch screen, so
 * 44 px to touch stay 44 px on a board zoomed out.
 */
export function useOnScreenSize(): { touch: boolean; onScreen: (mouse: number, touch?: number) => number } {
  const touch = useMediaQuery('(pointer: coarse)');
  const zoom = useViewportStore((state) => state.transform[2]);
  return { touch, onScreen: (mouse, onTouch = mouse) => (touch ? onTouch : mouse) / zoom };
}
