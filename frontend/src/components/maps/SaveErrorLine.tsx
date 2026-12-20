import { Button, Group, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';

/**
 * A map's failed save, on a line of its own under the title row (ticket
 * #486): the message can be a whole sentence (the Demo's read-only notice),
 * so it wraps across the map column instead of squeezing the title or running
 * under the split pane. The short states stay in the title row.
 */
export function SaveErrorLine({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <Group gap="xs" wrap="wrap" align="center">
      <Text size="sm" c="red" role="status" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        {message}
      </Text>
      <Button size="xs" variant="light" onClick={onRetry}>
        {t('maps.retry')}
      </Button>
    </Group>
  );
}
