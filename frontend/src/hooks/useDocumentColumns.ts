import { useLayoutEffect, useState, type RefObject } from 'react';
import { chooseSplit, COLUMNS_MIN_WIDTH, splitCandidates, type NoteSplit } from '../lib/documentColumns';

// The space between the images and the text under them, as in index.css
// (`.document-columns-rest > .note-list-rest`): `--mantine-spacing-lg`.
const REST_GAP = 20;

interface Measured {
  /** What the split was measured for: the layout's round and the content. */
  round: number;
  content: unknown;
  split: NoteSplit | null;
}

/**
 * Ticket 86: whether the Document is laid out in two columns, and where its
 * text splits. `enabled` is the reader's preference, off while editing and in
 * the pane; the Document must also be at least `COLUMNS_MIN_WIDTH` wide. The
 * split is measured with the whole text on the left, and measured again when
 * the width, the images' height or `content` (the Document) change.
 */
export function useDocumentColumns(
  enabled: boolean,
  body: RefObject<HTMLElement | null>,
  text: RefObject<HTMLElement | null>,
  aside: RefObject<HTMLElement | null>,
  content: unknown,
): { columns: boolean; split: NoteSplit | null } {
  // The Document's width class and a counter bumped on every size change.
  const [layout, setLayout] = useState({ wide: false, round: 0 });
  const [measured, setMeasured] = useState<Measured | null>(null);
  const columns = enabled && layout.wide;
  // Until measured for this layout and content, the whole text is on the left.
  const fresh = measured?.round === layout.round && measured.content === content;

  useLayoutEffect(() => {
    const bodyElement = body.current;
    const asideElement = aside.current;
    if (!enabled || !bodyElement || !asideElement) return;
    let width = -1;
    let asideHeight = -1;
    const observer = new ResizeObserver(() => {
      const nextWidth = bodyElement.getBoundingClientRect().width;
      const nextAsideHeight = asideElement.getBoundingClientRect().height;
      if (nextWidth === width && nextAsideHeight === asideHeight) return;
      width = nextWidth;
      asideHeight = nextAsideHeight;
      setLayout((current) => ({ wide: nextWidth >= COLUMNS_MIN_WIDTH, round: current.round + 1 }));
    });
    observer.observe(bodyElement);
    observer.observe(asideElement);
    return () => observer.disconnect();
  }, [enabled, body, aside]);

  // Measures the page as rendered with the whole text on the left.
  useLayoutEffect(() => {
    if (!columns || fresh) return;
    const textElement = text.current!;
    const split = chooseSplit(
      splitCandidates(textElement),
      textElement.getBoundingClientRect().height,
      aside.current!.getBoundingClientRect().height,
      REST_GAP,
    );
    // Measuring the rendered page is what this effect is for; it runs
    // once per layout and content (`fresh` stops it after).
    // oxlint-disable-next-line react/set-state-in-effect
    setMeasured({ round: layout.round, content, split });
  }, [columns, fresh, layout.round, content, text, aside]);

  return { columns, split: columns && fresh ? measured.split : null };
}
