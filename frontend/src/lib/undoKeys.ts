/** The parts of a key press that say whether it is undo or redo. */
type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

/**
 * Ctrl+Z is undo, Ctrl+Shift+Z and Ctrl+Y redo, Cmd in place of Ctrl on a Mac
 * (ticket #501); null for any other key. On a keyboard without Latin letters
 * the key's place counts.
 */
export function undoKey(event: KeyPress): 'undo' | 'redo' | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = /^[a-z]$/i.test(event.key) ? event.key.toLowerCase() : event.code.replace('Key', '').toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  return key === 'y' && !event.shiftKey ? 'redo' : null;
}

/** An `input` with no text to undo in: a switch, a choice, a button. */
const NOT_TEXT = ['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image'];

/**
 * Whether a key pressed on `target` is not the board's: it is typed in a text
 * field, which has an undo of its own, or in a dialog open over the board.
 */
export function keepsUndoKeys(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLInputElement) {
    if (!NOT_TEXT.includes(target.type)) return true;
  } else if (target.closest('textarea, select, [contenteditable]:not([contenteditable="false"])')) return true;
  return target.closest('[aria-modal="true"]') !== null;
}
