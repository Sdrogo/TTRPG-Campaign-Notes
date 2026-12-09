/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// jsdom does no layout, so the stacking that keeps the Document page's aside
// clickable is asserted on the stylesheet itself, read from disk (a `?raw`
// import comes back empty, since the test config turns CSS off).
const css = readFileSync(resolve(__dirname, '../../index.css'), 'utf8');

/** The declarations of every `selector { ... }` block in `source`, joined. */
function declarations(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [...source.matchAll(new RegExp(`(?:^|[\\s}])${escaped}\\s*\\{([^}]*)\\}`, 'g'))]
    .map((match) => match[1])
    .join(';');
}

describe('Document page aside', () => {
  it('stays above the floated-around Notes, so the mention map buttons get the clicks', () => {
    // Regression: `.note-item` is positioned, so its full-width box painted
    // over the floated aside and swallowed the mention map's zoom buttons.
    const desktop = css.slice(css.indexOf('@media (min-width: 75em)'));
    const aside = declarations(desktop, '.document-body-aside');
    expect(aside).toMatch(/float:\s*right/);
    expect(aside).toMatch(/position:\s*relative/);
    expect(aside).toMatch(/z-index:\s*1/);
  });
});

describe('Document page heading', () => {
  it('wraps the actions under the name whenever the name would get less than 22rem (a split-view pane)', () => {
    // Regression (2026-12-08): a media query on the screen width left the
    // buttons beside the name in a split-view pane, squeezing it to syllables.
    expect(declarations(css, '.document-detail-titles')).toMatch(/flex:\s*1 1 22rem/);
  });

  it('puts the actions on a row of their own under the name on a phone (ticket 84)', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 48em) {\n  .document-detail-titles'));
    expect(declarations(phone, '.document-detail-titles')).toMatch(/flex-basis:\s*100%/);
    expect(declarations(phone, '.document-detail-heading .document-detail-meta')).toMatch(/justify-content:\s*flex-start/);
  });
});

describe('Compact touch targets', () => {
  it('keep their desktop size on a touch screen and a 40px ring to tap', () => {
    const touch = css.slice(css.indexOf('@media (pointer: coarse)'));
    expect(declarations(touch, '.mantine-ActionIcon-root.compact-touch-target')).toMatch(/--ai-size-xs:\s*24px/);
    expect(declarations(touch, '.compact-touch-target::before')).toMatch(/inset:\s*-8px/);
    // A person chip (a Badge) clips its content, which would cut the "x" ring.
    expect(declarations(touch, '.mantine-Badge-root:has(.compact-touch-target)')).toMatch(/overflow:\s*visible/);
  });
});

describe('Document in two columns (ticket 86)', () => {
  it('puts the text on the left, the images and the rest on the right, justified', () => {
    expect(declarations(css, '.document-body[data-columns]')).toMatch(
      /grid-template-columns:\s*minmax\(0, 1fr\) minmax\(0, 1fr\)/,
    );
    expect(declarations(css, '.document-body[data-columns] > .document-body-text')).toMatch(/grid-row:\s*1 \/ span 2/);
    const aside = declarations(css, '.document-body[data-columns] > .document-body-aside');
    expect(aside).toMatch(/grid-column:\s*2/);
    expect(aside).toMatch(/float:\s*none/);
    expect(declarations(css, '.document-body[data-columns] > .document-columns-rest')).toMatch(/grid-row:\s*2/);
    const text = declarations(css, '.document-body[data-columns] .markdown-text');
    expect(text).toMatch(/text-align:\s*justify/);
    expect(text).toMatch(/hyphens:\s*auto/);
  });
});
