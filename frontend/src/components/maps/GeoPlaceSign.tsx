import { colorValue } from '../../lib/maps';
import type { MapColor } from '../../types/map';
import { GeoPinMarker } from './GeoPinMarker';
import { LegendSample } from './MapLegend';

/** The side of the sign's box, in pixels: the marker of ticket #543 with its outline. */
const SIGN_SIZE = 22;

/**
 * A place's sign beside its name, in the places list and in a plain place's
 * pane (ticket #544): the map's own marker for a pin (a diamond with a dot
 * for a Document's place, a circle for a plain one, `GeoPinMarker`) and the
 * legend's sample for an area, in the place's color. Decoration only: the
 * kind is always written next to it.
 */
export function GeoPlaceSign({ shape, color }: { shape: 'document' | 'place' | 'area'; color: MapColor }) {
  if (shape === 'area') {
    return (
      <span style={{ display: 'grid', placeItems: 'center', width: SIGN_SIZE, height: SIGN_SIZE, flex: 'none' }}>
        <LegendSample color={color} kind="areas" />
      </span>
    );
  }
  return (
    <svg
      width={SIGN_SIZE}
      height={SIGN_SIZE}
      viewBox={`0 0 ${SIGN_SIZE} ${SIGN_SIZE}`}
      aria-hidden
      data-sign={shape}
      style={{ flex: 'none', overflow: 'visible' }}
    >
      <GeoPinMarker
        x={SIGN_SIZE / 2}
        y={SIGN_SIZE / 2}
        s={1}
        color={colorValue(color)}
        isDocument={shape === 'document'}
        hovered={false}
        focused={false}
        selected={false}
      />
    </svg>
  );
}
