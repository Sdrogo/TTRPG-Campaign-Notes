import type { SelectProps } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';

/**
 * The right section of a clearable Select on a touch screen: the 44px "x",
 * Mantine's 2px gap, the 18px chevron and its 8px end padding (ticket #476 AC9).
 * The text stops 4px short of it.
 */
export const TOUCH_CLEAR_SECTION = 72;

/**
 * Props for a clearable Select in a Session 0 step or editor: on a touch
 * screen its "x" is 44px and, while it shows (a value is picked), the right
 * section and the text's end padding make room for it beside the chevron.
 * Set on the elements themselves, since Mantine writes the button's size
 * inline and the section width with a selector a stylesheet can't beat.
 */
export function useTouchClearable(): (value: string | null) => Partial<SelectProps> {
  const touch = useMediaQuery('(pointer: coarse)', false, { getInitialValueInEffect: false });
  return (value) => {
    if (!touch) return {};
    const props: Partial<SelectProps> = { clearButtonProps: { size: '44px' } };
    if (value) props.styles = { section: { width: TOUCH_CLEAR_SECTION }, input: { paddingInlineEnd: TOUCH_CLEAR_SECTION + 4 } };
    return props;
  };
}
