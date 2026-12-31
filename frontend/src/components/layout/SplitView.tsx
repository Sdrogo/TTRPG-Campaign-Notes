import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Box } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { clampRatio, KEY_STEP, storedRatio, storeRatio } from '../../lib/splitView';

const DIVIDER_WIDTH = 8;
/** Where a covering split sits: above the page, below the phone's lower pane, dialogs and menus. */
const COVER_Z_INDEX = 140;

/**
 * Two panes side by side with a divider between them (spec 37 Decision 3):
 * dragged with the pointer, or moved with the arrow keys once focused. The
 * left pane's share of the width is remembered in the browser.
 *
 * With no `right`, the left pane takes the whole width alone. It stays the
 * same element either way, so opening or closing the right pane never
 * remounts what the left one shows (a map keeps its zoom, spec 58).
 * With `fitRight`, the right pane takes the left one's height and no more
 * (`--split-pane-max-height`, read by the panes).
 *
 * Without it, an open split fills the screen below its top edge and each half
 * scrolls on its own, with its own scrollbar on its own right edge, the
 * window no longer scrolling (ticket 84 Decision 4); the page's scroll
 * position carries over to the left half on opening and back on closing.
 *
 * With `cover` the two panes lie over the whole window, a fixed layer above
 * the rest of the page (a map's full screen, ticket #542); the panes stay
 * the same elements, so what they show is not remounted. The page under
 * them does not scroll meanwhile.
 */
export function SplitView({
  left,
  right = null,
  fitRight = false,
  cover = false,
}: {
  left: ReactNode;
  right?: ReactNode;
  /**
   * The right pane is never taller than the left one and scrolls inside it:
   * on a page that fits the screen (a map page) opening the pane must not
   * make the whole page scroll.
   */
  fitRight?: boolean;
  /** The split covers the window, over the page's header and margins (ticket #542). */
  cover?: boolean;
}) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  // What the viewer chose, kept as is; what is shown is fitted to the current
  // width, so a window that narrows and widens again gets the choice back.
  const [ratio, setRatio] = useState(storedRatio);
  const [width, setWidth] = useState(0);
  const shown = clampRatio(ratio, width);
  const open = right !== null;
  const independent = open && !fitRight;
  // How far the split starts below the top of the screen while it scrolls on its own.
  const [top, setTop] = useState(0);
  const leftPane = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!independent) return;
    const element = container.current!;
    const carried = window.scrollY;
    window.scrollTo(0, 0);
    const measure = () => setTop(element.getBoundingClientRect().top);
    measure();
    leftPane.current!.scrollTop = carried;
    window.addEventListener('resize', measure);
    const left = leftPane.current!;
    return () => {
      window.removeEventListener('resize', measure);
      const back = left.scrollTop;
      // After the halves are back in the page's flow.
      requestAnimationFrame(() => window.scrollTo(0, back));
    };
  }, [independent]);

  // A covering split has the whole window: the page under it stops scrolling
  // and gives up its scrollbar gutter, which a fixed layer cannot reach
  // (`html.window-covered`), and gets its position back after.
  //
  // The position is followed while the split is in the page, not read on
  // covering: by then the split is already out of the page's flow, the page
  // is shorter, and the browser has moved it up to fit (to the top, on a map
  // page), so `window.scrollY` would say where the page ended up.
  const pageScroll = useRef(0);
  useLayoutEffect(() => {
    if (!cover) {
      const follow = () => {
        pageScroll.current = window.scrollY;
      };
      follow();
      window.addEventListener('scroll', follow, { passive: true });
      return () => window.removeEventListener('scroll', follow);
    }
    const element = container.current!;
    const root = document.documentElement;
    const carried = pageScroll.current;
    root.classList.add('window-covered');
    return () => {
      root.classList.remove('window-covered');
      // After the page is back to its full height; not on another page, when this one is left.
      requestAnimationFrame(() => {
        if (element.isConnected) window.scrollTo(0, carried);
      });
    };
  }, [cover]);

  useLayoutEffect(() => {
    const element = container.current!;
    const measure = () => setWidth(element.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const update = (next: number) => {
    const clamped = clampRatio(next, container.current!.getBoundingClientRect().width);
    setRatio(clamped);
    storeRatio(clamped);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      return;
    }
    const rect = container.current!.getBoundingClientRect();
    update((event.clientX - rect.left) / rect.width);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') {
      update(shown - KEY_STEP);
    } else if (event.key === 'ArrowRight') {
      update(shown + KEY_STEP);
    }
  };

  return (
    <Box
      ref={container}
      className={independent ? 'split-view split-view-independent' : 'split-view'}
      style={{
        display: 'flex',
        alignItems: 'stretch',
        width: '100%',
        // Down to the page's bottom padding, so the window has nothing left to scroll.
        height: independent ? `calc(100dvh - ${top}px - var(--mantine-spacing-md))` : undefined,
        ...(cover && {
          position: 'fixed',
          inset: 0,
          // Under the lower half a phone shows the pane in (150), and under dialogs and menus.
          zIndex: COVER_Z_INDEX,
          overflow: 'hidden',
          background: 'var(--bg-base)',
        }),
      }}
    >
      <Box
        ref={leftPane}
        pr={open ? 8 : 0}
        className={independent ? 'split-pane-scroll' : undefined}
        style={{
          width: open ? `calc(${shown * 100}% - ${DIVIDER_WIDTH / 2}px)` : '100%',
          minWidth: 0,
        }}
      >
        {left}
      </Box>
      {open && (
        <>
          <Box
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label={t('documents.open.resize')}
            aria-valuenow={Math.round(shown * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onKeyDown={handleKeyDown}
            className="split-divider"
            style={{
              width: DIVIDER_WIDTH,
              flexShrink: 0,
              cursor: 'col-resize',
              touchAction: 'none',
              alignSelf: 'stretch',
              display: 'flex',
              justifyContent: 'center',
            }}
          >
            <Box
              style={{
                width: 2,
                background: 'var(--border-default)',
                borderRadius: 1,
              }}
            />
          </Box>
          {fitRight ? (
            <Box style={{ flex: 1, minWidth: 0, position: 'relative' }}>
              <Box
                pl={8}
                // Over the window the pane keeps clear of its edges.
                pt={cover ? 'md' : undefined}
                pr={cover ? 'md' : undefined}
                pb={cover ? 'md' : undefined}
                style={{
                  position: 'absolute',
                  inset: 0,
                  ['--split-pane-max-height' as string]: '100%',
                }}
              >
                {right}
              </Box>
            </Box>
          ) : (
            // The pane's own box scrolls (`DocumentSidePane`), at the half's full height.
            <Box pl={8} style={{ flex: 1, minWidth: 0, ['--split-pane-max-height' as string]: '100%' }}>
              {right}
            </Box>
          )}
        </>
      )}
    </Box>
  );
}
