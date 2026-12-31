import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { Box, Portal, UnstyledButton } from '@mantine/core';
import { useTranslation } from 'react-i18next';

/** Above a map's full screen (140), below dialogs and menus (200 and up). */
export const SHEET_Z_INDEX = 150;
/** How far, in pixels, the handle moves before a press is a drag and not a tap. */
const DRAG_THRESHOLD = 4;
/** The shortest a dragged sheet gets, in pixels: its handle and a line stay in reach. */
const MIN_HEIGHT = 120;

/** The panes inside paint their sticky header in the sheet's color. */
const PANE_COLOR = { '--pane-bg': 'var(--bg-surface)' } as CSSProperties;

/** How tall a sheet opens: as its content (half the screen at most), half the screen, or three quarters. */
export type SheetSize = 'content' | 'half' | 'tall';

export interface BottomSheetProps {
  size: SheetSize;
  /**
   * Its handle makes it taller: dragged, or pressed (Enter and Space too), up
   * to the whole screen under the app's header, and back to its size.
   */
  expandable?: boolean;
  /** Given for a sheet that is a dialog of its own (the places list): its accessible name. */
  dialogLabel?: string;
  /** Told the sheet's height in pixels whenever it changes, and 0 when it goes: what it covers of the page. */
  onHeight?: (height: number) => void;
  zIndex?: number;
  /** No padding around the content: what is inside has its own (the places list). */
  flush?: boolean;
  children: ReactNode;
}

/** Where the app's header ends on screen, 0 with none (a map's full screen): an expanded sheet stops there. */
function headerBottom(): number {
  return Math.max(0, document.querySelector('header')?.getBoundingClientRect().bottom ?? 0);
}

/**
 * A sheet rising from the bottom of a phone's screen (ticket #544): a
 * geographic map's open place, or its places list, over the map instead of
 * the lower half of the page, so the map keeps its height. Rounded top
 * corners, a grab handle, and its content scrolling inside.
 *
 * It is not modal: the map above it still pans and zooms. The page reads
 * `onHeight` to keep what matters clear of it.
 */
export function BottomSheet({
  size,
  expandable = false,
  dialogLabel,
  onHeight,
  zIndex = SHEET_Z_INDEX,
  flush = false,
  children,
}: BottomSheetProps) {
  const { t } = useTranslation();
  // The sheet's element, once the portal has put it on the page.
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  // Expanded up to `top` pixels from the top of the screen; null at its own size.
  const [top, setTop] = useState<number | null>(null);
  // The height under the finger while the handle is dragged.
  const [dragged, setDragged] = useState<number | null>(null);
  const drag = useRef<{ y: number; height: number; moved: boolean } | null>(null);
  // A drag by mouse ends with a click on the handle too: that one is not a
  // tap. A drag by touch ends with none, so the mark never outlives the
  // release: the next press, or the next turn of the event loop (for Enter
  // and Space, which click with no press), clears it.
  const skipClick = useRef(false);

  useLayoutEffect(() => {
    if (!onHeight || !root) return;
    const measure = () => onHeight(root.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => {
      observer.disconnect();
      onHeight(0);
    };
  }, [onHeight, root]);

  const pressHandle = (event: PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    skipClick.current = false;
    drag.current = { y: event.clientY, height: root!.getBoundingClientRect().height, moved: false };
  };
  const moveHandle = (event: PointerEvent) => {
    const current = drag.current;
    if (!current) return;
    const by = current.y - event.clientY;
    if (!current.moved && Math.abs(by) < DRAG_THRESHOLD) return;
    current.moved = true;
    setDragged(Math.min(window.innerHeight - headerBottom(), Math.max(MIN_HEIGHT, current.height + by)));
  };
  const releaseHandle = () => {
    const current = drag.current;
    drag.current = null;
    if (!current?.moved) return;
    skipClick.current = true;
    window.setTimeout(() => {
      skipClick.current = false;
    });
    // Left nearer the top than the middle of the screen, it stays expanded.
    const full = window.innerHeight - headerBottom();
    setTop(dragged! > (window.innerHeight / 2 + full) / 2 ? headerBottom() : null);
    setDragged(null);
  };
  const cancelHandle = () => {
    drag.current = null;
    setDragged(null);
  };
  const tapHandle = () => {
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    setTop((current) => (current === null ? headerBottom() : null));
  };

  const height =
    dragged !== null
      ? { height: dragged }
      : top !== null
        ? { height: `calc(100dvh - ${top}px)` }
        : size === 'content'
          ? { maxHeight: '50dvh' }
          : { height: size === 'half' ? '50dvh' : '75dvh' };
  const bar = <Box w={40} h={4} mx="auto" style={{ borderRadius: 2, background: 'var(--mantine-color-dark-4)' }} />;

  return (
    <Portal>
      <Box
        ref={setRoot}
        data-bottom-sheet
        role={dialogLabel ? 'dialog' : undefined}
        aria-label={dialogLabel}
        pos="fixed"
        left={0}
        right={0}
        bottom={0}
        style={{
          ...height,
          zIndex,
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-surface)',
          ...PANE_COLOR,
          borderTop: '1px solid var(--border-default)',
          borderRadius: '14px 14px 0 0',
          boxShadow: '0 -10px 30px rgba(0, 0, 0, 0.55)',
        }}
      >
        {expandable ? (
          <UnstyledButton
            aria-label={top === null ? t('maps.geo.sheet.expand') : t('maps.geo.sheet.collapse')}
            aria-expanded={top !== null}
            w="100%"
            // A touch target 40 px tall around the 4 px bar.
            py={18}
            style={{ flex: 'none', touchAction: 'none', cursor: 'grab' }}
            onPointerDown={pressHandle}
            onPointerMove={moveHandle}
            onPointerUp={releaseHandle}
            onPointerCancel={cancelHandle}
            onClick={tapHandle}
          >
            {bar}
          </UnstyledButton>
        ) : (
          <Box aria-hidden pt={8} pb={6} style={{ flex: 'none' }}>
            {bar}
          </Box>
        )}
        <Box
          px={flush ? 0 : 16}
          pb={flush ? 0 : 16}
          style={{
            flex: '1 1 auto',
            minHeight: 0,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            // What is inside fills the sheet: a pane that scrolls on its own
            // does so here, under its header, and anything else scrolls with it.
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {children}
        </Box>
      </Box>
    </Portal>
  );
}
