import { describe, expect, it } from 'vitest';
import { chooseSplit, splitCandidates } from '../../lib/documentColumns';

describe('chooseSplit (ticket 86)', () => {
  it('picks the break that evens the columns best', () => {
    // Text 1000 tall, images 300 + gap 20: the right column gets 320 + the rest.
    const candidates = [
      { index: 0, block: 0, top: 200 },
      { index: 0, block: 2, top: 640 },
      { index: 1, block: 0, top: 800 },
    ];
    expect(chooseSplit(candidates, 1000, 300, 20)).toEqual({ index: 0, block: 2 });
  });

  it('keeps the whole text on the left when no break helps', () => {
    expect(chooseSplit([{ index: 0, block: 0, top: 50 }], 400, 500, 20)).toBeNull();
    expect(chooseSplit([], 2000, 300, 20)).toBeNull();
  });
});

function box(top: number, height = 10) {
  return () => ({ top, height }) as DOMRect;
}

describe('splitCandidates (ticket 86)', () => {
  it('offers each Note and each paragraph after the first, not after a heading', () => {
    const text = document.createElement('div');
    text.innerHTML = `
      <div class="note-item"><h2>A</h2><div class="markdown-text">
        <div class="markdown-p">1</div><h4 class="markdown-heading">H</h4><div class="markdown-p">2</div><div class="markdown-p">3</div>
      </div></div>
      <div class="note-item"><h2>B</h2></div>`;
    text.getBoundingClientRect = box(100);
    const [first, second] = Array.from(text.querySelectorAll<HTMLElement>('.note-item'));
    first.getBoundingClientRect = box(150);
    second.getBoundingClientRect = box(600);
    Array.from(first.querySelectorAll<HTMLElement>('.markdown-text > *')).forEach((block, position) => {
      block.getBoundingClientRect = box(200 + position * 100);
    });

    expect(splitCandidates(text)).toEqual([
      { index: 0, block: 0, top: 50 },
      { index: 0, block: 1, top: 200 },
      { index: 0, block: 3, top: 400 },
      { index: 1, block: 0, top: 500 },
    ]);
  });
});
