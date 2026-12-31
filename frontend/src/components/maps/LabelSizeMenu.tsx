import { useState } from 'react';
import { ActionIcon, Button, Popover, SegmentedControl, Stack, Text, Tooltip } from '@mantine/core';
import { TextAaIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { LABEL_SIZES } from '../../lib/geoLabels';
import type { LabelSize } from '../../types/geoMap';

export interface LabelSizeMenuProps {
  /** The size of the map's names for everyone, set by its managers. */
  mapSize: LabelSize;
  /** The viewer's own size in this browser, null while they follow the map's. */
  own: LabelSize | null;
  /** Picks the viewer's own size, or drops it with null. */
  onOwn: (size: LabelSize | null) => void;
  /** Given only to who manages the map (its creator and the Master): saves a size as the map's. */
  onForAll?: (size: LabelSize) => void;
  /** While the map's size is being saved. */
  saving?: boolean;
  /** The button's side: a touch target in the phone's strip (ticket #544). */
  size?: number | 'md';
}

/**
 * "Dimensione dei nomi" in a geographic map's strip (ticket #543): three
 * sizes for every name of the map together. The choice is the viewer's own,
 * kept in their browser; "Torna alla misura della mappa" drops it. Only a
 * manager of the map also gets "Usa … per tutti", which makes their choice
 * the map's size: for a Player the action isn't there, and the backend
 * refuses it anyway.
 */
export function LabelSizeMenu({ mapSize, own, onOwn, onForAll, saving = false, size = 'md' }: LabelSizeMenuProps) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const title = t('maps.geo.labelSize.title');
  // Each size by its own key, so a new size can't be left without a name.
  const names: Record<LabelSize, string> = {
    small: t('maps.geo.labelSize.sizes.small'),
    medium: t('maps.geo.labelSize.sizes.medium'),
    large: t('maps.geo.labelSize.sizes.large'),
  };
  const name = (size: LabelSize) => names[size];
  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-end" shadow="md" width={270} withinPortal trapFocus>
      <Popover.Target>
        {/* Hidden while the menu is open, or it covers the menu's title. */}
        <Tooltip label={title} withArrow disabled={opened}>
          <ActionIcon
            size={size}
            variant={opened ? 'light' : 'default'}
            aria-label={title}
            aria-expanded={opened}
            onClick={() => setOpened((open) => !open)}
          >
            <TextAaIcon size={16} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown p="sm" aria-label={title}>
        <Stack gap={8}>
          <Text fw={600} size="sm">
            {title}
          </Text>
          <SegmentedControl
            fullWidth
            size="xs"
            aria-label={title}
            value={own ?? mapSize}
            onChange={(value) => onOwn(value as LabelSize)}
            data={LABEL_SIZES.map((size) => ({ value: size, label: name(size) }))}
          />
          <Text size="xs" c="dimmed">
            {t('maps.geo.labelSize.onlyYou', { size: name(mapSize) })}
          </Text>
          {onForAll && own && own !== mapSize && (
            <Button size="xs" variant="default" fullWidth loading={saving} onClick={() => onForAll(own)}>
              {t('maps.geo.labelSize.forAll', { size: name(own) })}
            </Button>
          )}
          {own && (
            <Button size="xs" variant="default" fullWidth onClick={() => onOwn(null)}>
              {t('maps.geo.labelSize.reset')}
            </Button>
          )}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
