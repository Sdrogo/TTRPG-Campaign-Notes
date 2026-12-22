import { describe, expect, it } from 'vitest';
import { keepsUndoKeys, undoKey } from '../../lib/undoKeys';

const press = (key: string, init: KeyboardEventInit = {}) =>
  undoKey(new KeyboardEvent('keydown', { key, code: `Key${key.toUpperCase()}`, ctrlKey: true, ...init }));

describe('undoKey (ticket #501)', () => {
  it('reads undo and redo, with Ctrl or Cmd', () => {
    expect(press('z')).toBe('undo');
    expect(press('z', { ctrlKey: false, metaKey: true })).toBe('undo');
    expect(press('Z', { shiftKey: true })).toBe('redo');
    expect(press('y')).toBe('redo');
  });

  it('leaves every other key', () => {
    expect(press('z', { ctrlKey: false })).toBeNull();
    expect(press('z', { altKey: true })).toBeNull();
    expect(press('Y', { shiftKey: true })).toBeNull();
    expect(press('a')).toBeNull();
  });

  it("goes by the letter, and by the key's place on a keyboard without Latin letters", () => {
    expect(press('w', { code: 'KeyZ' })).toBeNull();
    expect(press('я', { code: 'KeyZ' })).toBe('undo');
  });
});

describe('keepsUndoKeys (ticket #501, AC8)', () => {
  const inside = (html: string) => {
    document.body.innerHTML = html;
    return keepsUndoKeys(document.querySelector('[data-at]'));
  };

  it('is true in a text field and in an open dialog', () => {
    expect(inside('<input data-at>')).toBe(true);
    expect(inside('<textarea data-at></textarea>')).toBe(true);
    expect(inside('<div contenteditable="true"><b data-at></b></div>')).toBe(true);
    expect(inside('<div aria-modal="true"><button data-at></button></div>')).toBe(true);
    expect(inside('<div aria-modal="true"><input type="checkbox" data-at></div>')).toBe(true);
  });

  it('is false anywhere else, a switch included', () => {
    expect(inside('<input type="checkbox" data-at>')).toBe(false);
    expect(inside('<button data-at></button>')).toBe(false);
    expect(keepsUndoKeys(window)).toBe(false);
  });
});
