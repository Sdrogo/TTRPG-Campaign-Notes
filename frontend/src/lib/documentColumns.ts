/**
 * Ticket 86: a Document read in two balanced columns. The text (description,
 * then the Notes) starts in the left column; the images and info panel head
 * the right one, and the rest of the text continues under them. The split
 * falls at the paragraph that evens the two columns best, also inside a
 * Note, never right after a heading.
 */

/** Where the right column's text starts: Note `index`, from its block `block`
 * (0: the whole Note moves; more: it continues there, "(continua)"). */
export interface NoteSplit {
  index: number;
  block: number;
}

/** A place the text could break, `top` px below the text's top. */
export interface SplitCandidate extends NoteSplit {
  top: number;
}

/** The smallest Document width, in px, that gets two columns: two lines of
 * about 30em plus the gap. Narrower, the page stays as before. */
export const COLUMNS_MIN_WIDTH = 1000;

/**
 * The split that makes the columns closest in height, or null to leave the
 * whole text on the left (it is not taller than the images, or no break
 * helps). `gap` is the space between the images and the text under them.
 */
export function chooseSplit(
  candidates: SplitCandidate[],
  textHeight: number,
  asideHeight: number,
  gap: number,
): NoteSplit | null {
  let best: NoteSplit | null = null;
  let bestDifference = Math.abs(textHeight - asideHeight);
  for (const { index, block, top } of candidates) {
    const difference = Math.abs(top - (asideHeight + gap + textHeight - top));
    if (difference < bestDifference) {
      best = { index, block };
      bestDifference = difference;
    }
  }
  return best;
}

/**
 * Every place the text in `text` could break: before each Note and before
 * each of a Note's paragraphs after the first, except after a heading.
 */
export function splitCandidates(text: HTMLElement): SplitCandidate[] {
  const origin = text.getBoundingClientRect().top;
  const candidates: SplitCandidate[] = [];
  text.querySelectorAll<HTMLElement>('.note-item').forEach((note, index) => {
    candidates.push({ index, block: 0, top: note.getBoundingClientRect().top - origin });
    const blocks = Array.from(note.querySelectorAll<HTMLElement>(':scope > .markdown-text > *'));
    blocks.forEach((block, position) => {
      if (position === 0 || blocks[position - 1].classList.contains('markdown-heading')) return;
      candidates.push({ index, block: position, top: block.getBoundingClientRect().top - origin });
    });
  });
  return candidates;
}
