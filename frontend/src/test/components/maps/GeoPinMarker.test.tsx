import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { GeoPinMarker, type GeoPinMarkerProps } from '../../../components/maps/GeoPinMarker';

function marker(props: Partial<GeoPinMarkerProps> = {}) {
  const { container } = render(
    <svg>
      <GeoPinMarker x={100} y={50} s={2} color="gold" isDocument={false} hovered={false} focused={false} selected={false} {...props} />
    </svg>,
  );
  return container.querySelector('svg')!;
}

describe('GeoPinMarker (ticket #543)', () => {
  it("draws a Document's place as a square turned 45° with a dot, a plain one as a circle (AC6)", () => {
    const document = marker({ isDocument: true });
    const square = document.querySelector('rect')!;
    // 15 px a side at any zoom: 30 plane units when one pixel is two of them.
    expect(square).toHaveAttribute('width', '30');
    expect(square).toHaveAttribute('transform', 'rotate(45 100 50)');
    expect(square).toHaveAttribute('fill', 'gold');
    // The shadow and the dot in the centre.
    const [shadow, dot] = document.querySelectorAll('circle');
    expect(shadow).toHaveAttribute('fill', 'rgba(0, 0, 0, 0.45)');
    expect(dot).toHaveAttribute('r', '4.8');
    expect(dot).toHaveAttribute('fill', 'var(--bg-base)');

    const plain = marker();
    expect(plain.querySelector('rect')).toBeNull();
    const [, circle] = plain.querySelectorAll('circle');
    expect(circle).toHaveAttribute('r', '16');
    expect(circle).toHaveAttribute('fill', 'gold');
    expect(plain.querySelector('[data-ring]')).toBeNull();
  });

  it('rings the marker for its state: hover first, then keyboard focus, then selected', () => {
    const ring = (props: Partial<GeoPinMarkerProps>) => marker(props).querySelector('[data-ring]')!;
    const hover = ring({ hovered: true, focused: true, selected: true });
    expect(hover).toHaveAttribute('data-ring', 'hover');
    // 30 px across, a light fill.
    expect(hover).toHaveAttribute('r', '30');
    expect(hover).toHaveAttribute('fill-opacity', '0.18');
    const focus = ring({ focused: true, selected: true });
    expect(focus).toHaveAttribute('data-ring', 'focus');
    expect(focus).toHaveAttribute('stroke', 'var(--accent-primary)');
    const selected = ring({ selected: true });
    expect(selected).toHaveAttribute('data-ring', 'selected');
    expect(selected).toHaveAttribute('stroke', 'var(--text-primary)');
    expect(selected).toHaveAttribute('fill', 'none');
  });
});
