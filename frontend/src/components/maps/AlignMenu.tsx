import { Button, Menu } from '@mantine/core';
import {
  AlignBottomIcon,
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignLeftIcon,
  AlignRightIcon,
  AlignTopIcon,
  CaretDownIcon,
  ColumnsIcon,
  RowsIcon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import type { AlignEdge } from '../../lib/alignment';

const EDGES = [
  ['left', AlignLeftIcon],
  ['center', AlignCenterHorizontalIcon],
  ['right', AlignRightIcon],
  ['top', AlignTopIcon],
  ['middle', AlignCenterVerticalIcon],
  ['bottom', AlignBottomIcon],
] as const;
const DIRECTIONS = [
  ['horizontal', ColumnsIcon],
  ['vertical', RowsIcon],
] as const;

/**
 * The "Align" button of a free map's toolbar (ticket #501): six ways to line
 * up the selected cards, off with fewer than two, and two to space them
 * evenly, off with fewer than three.
 */
export function AlignMenu({
  count,
  onAlign,
  onDistribute,
}: {
  /** How many cards are selected. */
  count: number;
  onAlign: (edge: AlignEdge) => void;
  onDistribute: (direction: 'horizontal' | 'vertical') => void;
}) {
  const { t } = useTranslation();
  return (
    <Menu position="bottom-start" withinPortal>
      <Menu.Target>
        <Button
          size="xs"
          variant="default"
          leftSection={<AlignLeftIcon size={16} />}
          rightSection={<CaretDownIcon size={12} aria-hidden />}
          disabled={count < 2}
        >
          {t('maps.align.title')}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        {EDGES.map(([edge, Icon]) => (
          <Menu.Item key={edge} leftSection={<Icon size={16} />} onClick={() => onAlign(edge)}>
            {t(`maps.align.${edge}`)}
          </Menu.Item>
        ))}
        <Menu.Divider />
        {DIRECTIONS.map(([direction, Icon]) => (
          <Menu.Item
            key={direction}
            leftSection={<Icon size={16} />}
            disabled={count < 3}
            onClick={() => onDistribute(direction)}
          >
            {t(`maps.align.${direction}`)}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
