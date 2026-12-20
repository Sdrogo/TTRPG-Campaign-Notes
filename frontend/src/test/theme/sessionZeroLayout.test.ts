/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// jsdom does no layout and the test config turns CSS off, so the Session 0
// step rules are asserted on the stylesheet itself (ticket #476, QA on PR #482).
const css = readFileSync(resolve(__dirname, '../../index.css'), 'utf8');

/** The declarations of every `selector { ... }` block in `source`, joined. */
function declarations(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [...source.matchAll(new RegExp(`(?:^|[\\s}])${escaped}\\s*\\{([^}]*)\\}`, 'g'))]
    .map((match) => match[1])
    .join(';');
}

/** The body of the `@media (pointer: coarse)` block that follows `marker`. */
function touchBlock(marker: string): string {
  const start = css.indexOf(marker);
  expect(start).toBeGreaterThan(-1);
  const media = css.indexOf('@media (pointer: coarse)', start);
  const end = css.indexOf('\n}\n', media);
  return css.slice(media, end);
}

describe('Session 0 steps on a touch screen (AC9)', () => {
  const touch = touchBlock('AC9: on a touch screen every control of a step');
  const scope = ':is(.sz-step, .sz-editor-modal)';

  it('makes text inputs and selects 44px tall', () => {
    const wrapper = declarations(touch, `${scope} .mantine-Input-wrapper`);
    expect(wrapper).toMatch(/--input-height-sm:\s*44px/);
    expect(wrapper).toMatch(/--input-height-xs:\s*44px/);
  });

  it('gives a clearable select a 44px "x" and room for it beside the chevron', () => {
    expect(declarations(touch, `${scope} .mantine-InputClearButton-root`)).toMatch(/--cb-size:\s*44px/);
    expect(
      declarations(touch, `${scope} .mantine-Input-section[data-position='right']:has([data-combined-clear-section])`),
    ).toMatch(/--section-size:\s*64px/);
    expect(declarations(touch, `${scope} .mantine-Input-wrapper:has([data-combined-clear-section])`)).toMatch(
      /--input-padding-inline-end:\s*64px/,
    );
  });

  it('lets a switch take the tap on a 44px row', () => {
    const body = declarations(touch, `${scope} .mantine-Switch-body`);
    expect(body).toMatch(/min-height:\s*44px/);
    expect(body).toMatch(/min-width:\s*44px/);
  });

  it('makes the icon buttons (Move up/down, Remove the choice) and the editor close 44px', () => {
    const icons = declarations(
      touch,
      `${scope} .mantine-ActionIcon-root:not(.mantine-Input-section *):not(.compact-touch-target)`,
    );
    expect(icons).toMatch(/--ai-size-sm:\s*44px/);
    expect(icons).toMatch(/--ai-size-xs:\s*44px/);
    expect(declarations(touch, '.sz-editor-modal .mantine-Modal-close')).toMatch(/--cb-size:\s*44px/);
  });

  it('keeps the buttons at 44px', () => {
    expect(touch).toMatch(/\.sz-step \.mantine-Button-root,\s*\.sz-editor-modal \.mantine-Button-root,\s*\.sz-editor-toggle\s*\{\s*min-height:\s*44px/);
  });
});

describe('Session 0 editor row', () => {
  it('keeps half the row for the text and cuts the summary first', () => {
    expect(declarations(css, '.sz-editor-row-text')).toMatch(/min-width:\s*50%/);
    const summary = declarations(css, '.sz-editor-row-summary');
    expect(summary).toMatch(/flex:\s*0 1 auto/);
    expect(summary).toMatch(/min-width:\s*0/);
    expect(declarations(css, '.sz-editor-row-summary .mantine-Badge-root')).toMatch(/max-width:\s*100%/);
  });
});
