import { useRef } from 'react';
import { ViewportPortal, useReactFlow } from '@xyflow/react';
import { UnstyledButton } from '@mantine/core';
import { usePressableSoon } from '../../hooks/usePressableSoon';
import { ARROW_SIDES, sideMiddle, type Point, type Rect } from '../../lib/maps';
import type { ArrowSide } from '../../types/map';

/** How far the pointer moves before a press on an end handle is a drag, in screen pixels. */
const DRAG_START = 4;

export interface EndHandleProps {
  /** Where the handle sits, on the relation's curve, in board coordinates. */
  at: Point;
  /** Whether the end is fixed to a side: the handle is then filled, hollow while the board picks the point. */
  fixed: boolean;
  /** The relation's color. */
  color: string;
  /** The handle's accessible name. */
  name: string;
  /** The pressable area, in board units (constant on screen), and whether the screen is a touch one. */
  area: number;
  touch: boolean;
  /** The z-index of the relation's labels' layer (see `raised` in `MapArrow`). */
  zIndex: number;
  /** The handle is dragged: the pointer is at this point of the board. */
  onDrag: (at: Point) => void;
  /** The drag ended, dropped (`true`) or cancelled. */
  onDragEnd: (dropped: boolean) => void;
  /** A double click on a fixed end: back to the automatic point. */
  onReset: () => void;
}

/**
 * The handle of one end of the selected relation (ticket #500): a square on
 * the line, a little way from the card, dragged onto a side of that card or
 * group to fix the end to the middle of it. Hollow while the board picks the
 * point, filled once the end is fixed; a double click on a filled one gives
 * the end back to the board. It only reports the drag: `MapArrow` decides
 * which side the pointer means and draws the relation there meanwhile.
 * Shown under the pointer by the click that selected the relation, it lets
 * the presses through for the time of a double click (`usePressableSoon`).
 */
export function EndHandle({ at, fixed, color, name, area, touch, zIndex, onDrag, onDragEnd, onReset }: EndHandleProps) {
  const flow = useReactFlow();
  // The press that may become a drag; a press that never moves is a click.
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const size = touch ? 16 : 12;
  const button = useRef<HTMLButtonElement>(null);
  const pressable = usePressableSoon(button, true);
  return (
    <UnstyledButton
      ref={button}
      className="nodrag nopan"
      aria-label={name}
      data-fixed={fixed}
      onPointerDown={(event: React.PointerEvent<HTMLButtonElement>) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        press.current = { x: event.clientX, y: event.clientY, moved: false };
      }}
      onPointerMove={(event: React.PointerEvent) => {
        const start = press.current;
        if (!start) return;
        if (!start.moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_START) return;
        start.moved = true;
        onDrag(flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }));
      }}
      onPointerUp={() => {
        const start = press.current;
        press.current = null;
        if (start?.moved) onDragEnd(true);
      }}
      onPointerCancel={() => {
        press.current = null;
        onDragEnd(false);
      }}
      // Like the bend handle: a click here is not a click on the relation or the board.
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={() => {
        if (fixed) onReset();
      }}
      style={{
        position: 'absolute',
        transform: `translate(-50%, -50%) translate(${at.x}px, ${at.y}px)`,
        pointerEvents: pressable ? 'all' : 'none',
        zIndex,
        width: area,
        height: area,
        background: 'transparent',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'grab',
        touchAction: 'none',
      }}
    >
      <span
        style={{
          width: size,
          height: size,
          boxSizing: 'border-box',
          borderRadius: 2,
          background: fixed ? color : 'var(--bg-base)',
          border: `2px solid ${color}`,
          boxShadow: '0 0 0 1px color-mix(in srgb, var(--text-primary) 50%, transparent)',
        }}
      />
    </UnstyledButton>
  );
}

export interface SideTargetsProps {
  /** The card or group whose end is being dragged, in board coordinates. */
  box: Rect;
  /** The side the pointer means now, if it is near enough. */
  lit: ArrowSide | null;
}

/**
 * The four places an end can be dropped on, shown on its card or group
 * while its handle is dragged (ticket #500): a small hollow square at the
 * middle of each side; the side the pointer means has a line along it and
 * its square filled. Only a picture: it takes no press, so it is drawn
 * above the cards (React Flow's `ViewportPortal`) without taking anything
 * from them.
 */
export function SideTargets({ box, lit }: SideTargetsProps) {
  const litVertical = lit === 'left' || lit === 'right';
  const litAt = lit && sideMiddle(box, lit);
  return (
    <ViewportPortal>
      <div aria-hidden style={{ pointerEvents: 'none' }}>
        {litAt && (
          <div
            data-testid="side-lit"
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${litAt.x}px, ${litAt.y}px)`,
              width: litVertical ? 3 : box.width,
              height: litVertical ? box.height : 3,
              borderRadius: 2,
              background: 'var(--text-primary)',
            }}
          />
        )}
        {ARROW_SIDES.map((side) => {
          const at = sideMiddle(box, side);
          const size = side === lit ? 14 : 10;
          return (
            <div
              key={side}
              data-testid={`side-target-${side}`}
              data-lit={side === lit}
              style={{
                position: 'absolute',
                transform: `translate(-50%, -50%) translate(${at.x}px, ${at.y}px)`,
                width: size,
                height: size,
                boxSizing: 'border-box',
                borderRadius: 2,
                background: side === lit ? 'var(--text-primary)' : 'var(--bg-base)',
                border: '1.5px solid var(--text-primary)',
              }}
            />
          );
        })}
      </div>
    </ViewportPortal>
  );
}
