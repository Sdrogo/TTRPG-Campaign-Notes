import { Group, Radio, SimpleGrid, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { AccountSection } from './AccountSection';
import { useUpdateDocumentLayout } from '../../hooks/useAccount';
import { notifyError } from '../../lib/notify';
import type { DocumentLayout } from '../../types/profile';

const LAYOUTS: DocumentLayout[] = ['columns', 'single'];

/**
 * "Layout dei Documenti" on the Account page (ticket 86): read a Document in
 * two balanced columns on wide screens (the default), or in one column as
 * before. Saved on the account, so it follows the user to every device.
 */
export function DocumentLayoutSection({ value }: { value: DocumentLayout }) {
  const { t } = useTranslation();
  const update = useUpdateDocumentLayout();
  // While saving, the card shows the pick.
  const selected = update.isPending ? update.variables : value;

  return (
    <AccountSection
      title={t('account.documentLayout.title')}
      description={t('account.documentLayout.description')}
    >
      <Radio.Group
        value={selected}
        onChange={(next) => update.mutate(next as DocumentLayout, { onError: notifyError })}
        aria-label={t('account.documentLayout.title')}
      >
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          {LAYOUTS.map((layout) => (
            <Radio.Card key={layout} value={layout} radius="md" p="sm" className="palette-card">
              <Group gap="xs" wrap="nowrap">
                <Radio.Indicator />
                <Stack gap={0}>
                  <Text size="sm" fw={600}>
                    {t(`account.documentLayout.names.${layout}`)}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {t(`account.documentLayout.hints.${layout}`)}
                  </Text>
                </Stack>
              </Group>
            </Radio.Card>
          ))}
        </SimpleGrid>
      </Radio.Group>
    </AccountSection>
  );
}
