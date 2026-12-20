import { Select } from '@mantine/core';
import { afterEach, describe, expect, it } from 'vitest';
import { useTouchClearable } from '../../../components/sessionZero/touchClearable';
import { matchMediaQueries } from '../../media';
import { renderWithProviders } from '../../utils';
import { CLEAR_44 } from './harness';

// Ticket #476 AC9 (QA on PR #482): a stylesheet can't size a clearable
// Select's "x", since Mantine writes `--cb-size` on the button itself, so the
// size has to reach the markup. jsdom does no layout: these read the inline
// styles that set the 44px button and the room beside the chevron.

function Picker({ value }: { value: string | null }) {
  const touchClear = useTouchClearable();
  return <Select label="Tag" clearable {...touchClear(value)} data={[{ value: 'npc', label: 'NPC' }]} value={value} onChange={() => {}} />;
}

/** The clear button, the right section and the input of the rendered Select. */
function parts(container: HTMLElement) {
  const button = container.querySelector<HTMLElement>('.mantine-InputClearButton-root');
  const section = container.querySelector<HTMLElement>(".mantine-Input-section[data-position='right']");
  const input = container.querySelector<HTMLInputElement>('input.mantine-Select-input');
  return { button, section, input };
}

let restore: (() => void) | undefined;
afterEach(() => {
  restore?.();
  restore = undefined;
});

describe('useTouchClearable', () => {
  it('makes the "x" 44px on a touch screen and widens the right section and the text padding for it', () => {
    restore = matchMediaQueries(['(pointer: coarse)']);
    const { button, section, input } = parts(renderWithProviders(<Picker value="npc" />).container);
    expect(button?.style.getPropertyValue('--cb-size')).toBe(CLEAR_44);
    expect(section?.style.width).toBe('72px');
    expect(input?.style.paddingInlineEnd).toBe('76px');
  });

  it('leaves the section alone on a touch screen while nothing is picked (no "x" to make room for)', () => {
    restore = matchMediaQueries(['(pointer: coarse)']);
    const { button, section, input } = parts(renderWithProviders(<Picker value={null} />).container);
    expect(button).toBeNull();
    expect(section?.style.width).toBe('');
    expect(input?.style.paddingInlineEnd).toBe('');
  });

  it("keeps Mantine's own small \"x\" with a mouse", () => {
    restore = matchMediaQueries([]);
    const { button, section, input } = parts(renderWithProviders(<Picker value="npc" />).container);
    expect(button?.style.getPropertyValue('--cb-size')).toBe('var(--cb-size-sm)');
    expect(section?.style.width).toBe('');
    expect(input?.style.paddingInlineEnd).toBe('');
  });
});
