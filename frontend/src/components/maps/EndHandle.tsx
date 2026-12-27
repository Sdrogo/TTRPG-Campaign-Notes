import { useEffect, useRef, useState } from 'react';
import { ViewportPortal, useReactFlow } from '@xyflow/react';
import { UnstyledButton } from '@mantine/core';
import { usePressableSoon } from '../../hooks/usePressableSoon';
import { ARROW_SIDES, sideMiddle, type Point, type Rect } from '../../lib/maps';
import type { ArrowSide } from '../../types/map';

/** How far the pointer moves before a press on an end handle is a drag, in screen pixels. */
const DRAG_START = 4;

/** The side each arrow key fixes the end to. */
const KEY_SIDES: Partial<Record<string, ArrowSide>> = {
  ArrowUp: 'top',
  ArrowRight: 'right',
  ArrowDown: 'bottom',
  ArrowLeft: 'left',
};

export interface EndHandleProps {
  /** Where the handle sits, on the relation's curve, in board coordinates. */
  at: Point;
  /** The card or group the end belongs to, in board coordinates. */
  box: Rect;
  /** The side the end is fixed to: the handle is then filled, hollow (null) while the board picks the point. */
  side: ArrowSide | null;
  /** The relation's color. */
  color: string;
  /** The handle's accessible name. */
  name: string;
  /** The pressable area, in board units (constant on screen unless the line has no room for it). */
  width: number;
  height: number;
  /** In board units, a size that is constant on screen (`useOnScreenSize`). */
  onScreen: (mouse: number, touch?: number) => number;
  /** The z-index of the relation's labels' layer (see `raised` in `MapArrow`). */
  zIndex: number;
  /** The handle is dragged: the pointer is at this point of the board. */
  onDrag: (at: Point) => void;
  /** The drag ended, dropped (`true`) or cancelled. */
  onDragEnd: (dropped: boolean) => void;
  /** A side picked with an arrow key, or null for the automatic point (a double click, or Delete). */
  onSide: (side: ArrowSide | null) => void;
  /** A double click beside the square: opens the label under that point of the board, if there is one. */
  onOpenLabel: (at: Point) => boolean;
  /** Whether the handle has the keyboard focus, so the board shows its keys. */
  onKeys: (shown: boolean) => void;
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
 *
 * Ticket #506: the square keeps its size on screen, as its area does. With
 * the keyboard focus it has the accent ring and shows the four sides of its
 * card; an arrow key fixes the end to that side, Delete (or Backspace) gives
 * it back to the board. On a short relation its area covers the label: a
 * double click there, not on the square, still opens the label.
 */
export function EndHandle({
  at,
  box,
  side,
  color,
  name,
  width,
  height,
  onScreen,
  zIndex,
  onDrag,
  onDragEnd,
  onSide,
  onOpenLabel,
  onKeys,
}: EndHandleProps) {
  const flow = useReactFlow();
  // The press that may become a drag; a press that never moves is a click.
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const size = onScreen(12, 16);
  const px = onScreen(1);
  const fixed = side !== null;
  // Focused by the keyboard: the ring and the sides show, and the board shows the keys.
  const [keys, setKeys] = useState(false);
  useEffect(() => {
    if (!keys) return;
    onKeys(true);
    return () => onKeys(false);
  }, [keys, onKeys]);
  const button = useRef<HTMLButtonElement>(null);
  const pressable = usePressableSoon(button, true);
  const handle = (
    <UnstyledButton
      ref={button}
      // `nokey`: Delete here is not for React Flow, which would delete what is selected.
      className="nodrag nopan nokey"
      aria-label={name}
      aria-keyshortcuts="ArrowUp ArrowRight ArrowDown ArrowLeft Delete"
      data-fixed={fixed}
      onFocus={(event) => setKeys(event.currentTarget.matches(':focus-visible'))}
      onBlur={() => setKeys(false)}
      onKeyDown={(event) => {
        // Alt with an arrow is the browser's own.
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const picked = KEY_SIDES[event.key] ?? null;
        if (!picked && event.key !== 'Delete' && event.key !== 'Backspace') return;
        // The arrows would scroll the page.
        event.preventDefault();
        setKeys(true);
        if (picked !== side) onSide(picked);
      }}
      onPointerDown={(event: React.PointerEvent<HTMLButtonElement>) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        setKeys(false);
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
      onDoubleClick={(event) => {
        const clicked = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
        const onSquare = Math.max(Math.abs(clicked.x - at.x), Math.abs(clicked.y - at.y)) <= size / 2;
        if (!(fixed && onSquare) && onOpenLabel(clicked)) return;
        if (fixed) onSide(null);
      }}
      style={{
        position: 'absolute',
        transform: `translate(-50%, -50%) translate(${at.x}px, ${at.y}px)`,
        pointerEvents: pressable ? 'all' : 'none',
        zIndex,
        width,
        height,
        background: 'transparent',
        // The ring is round the square, not round the area.
        outline: keys ? 'none' : undefined,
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
          flex: 'none',
          // Wider than an area cut on a very short line: only the area is pressed.
          pointerEvents: 'none',
          borderRadius: 2 * px,
          background: fixed ? color : 'var(--bg-base)',
          border: `${2 * px}px solid ${color}`,
          boxShadow: keys
            ? `0 0 0 ${2 * px}px var(--bg-base), 0 0 0 ${4 * px}px var(--accent-primary)`
            : `0 0 0 ${px}px color-mix(in srgb, var(--text-primary) 50%, transparent)`,
        }}
      />
    </UnstyledButton>
  );
  return (
    <>
      {handle}
      {keys && <SideTargets box={box} lit={side} />}
    </>
  );
}

export interface SideTargetsProps {
  /** The card or group whose end is being moved, in board coordinates. */
  box: Rect;
  /** The side the pointer means now, if it is near enough; with the keyboard, the one the end is fixed to. */
  lit: ArrowSide | null;
}

/**
 * The four places an end can be dropped on, shown on its card or group
 * while its handle is dragged (ticket #500) or has the keyboard focus (ticket #506): a small hollow square at the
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
