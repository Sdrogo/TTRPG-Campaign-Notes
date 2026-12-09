import { useState, type FormEvent } from 'react';
import {
  ActionIcon,
  Alert,
  Button,
  CopyButton,
  Group,
  Popover,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { CheckIcon, CopyIcon, KeyIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useApiKeys, useCreateApiKey, useRevokeApiKey } from '../../hooks/useApiKeys';
import { notifyError } from '../../lib/notify';
import { formatAbsoluteTime, formatRelativeTime } from '../../lib/time';
import type { ApiKey, CreatedApiKey } from '../../types/apiKey';
import { AccountSection } from './AccountSection';
import { SectionLoader } from '../PageState';

/** The key just created, with a copy button: the only time it is shown. */
function NewKey({ created, onDone }: { created: CreatedApiKey; onDone: () => void }) {
  const { t } = useTranslation();
  return (
    <Alert
      color="accent"
      icon={<KeyIcon size={20} aria-hidden="true" />}
      title={t('account.apiKeys.createdTitle', { name: created.name })}
    >
      <Stack gap="xs">
        <Text size="sm">{t('account.apiKeys.createdHint')}</Text>
        <Group gap="xs" wrap="nowrap">
          <TextInput
            value={created.key}
            readOnly
            aria-label={t('account.apiKeys.keyLabel')}
            style={{ flex: 1 }}
            ff="monospace"
          />
          <CopyButton value={created.key}>
            {({ copied, copy }) => (
              <Tooltip label={copied ? t('common.copied') : t('common.copy')}>
                <ActionIcon
                  variant="light"
                  size="lg"
                  onClick={copy}
                  aria-label={copied ? t('common.copied') : t('common.copy')}
                >
                  {copied ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
                </ActionIcon>
              </Tooltip>
            )}
          </CopyButton>
        </Group>
        <Group justify="flex-end">
          <Button size="xs" variant="light" onClick={onDone}>
            {t('account.apiKeys.done')}
          </Button>
        </Group>
      </Stack>
    </Alert>
  );
}

/** One key in the list, with "Revoca" confirmed in a small popover. */
function KeyRow({
  apiKey,
  revoking,
  onRevoke,
}: {
  apiKey: ApiKey;
  revoking: boolean;
  onRevoke: () => void;
}) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  return (
    <Group justify="space-between" wrap="nowrap" gap="sm">
      <Stack gap={0} style={{ minWidth: 0 }}>
        <Text size="sm" fw={600} truncate>
          {apiKey.name}
        </Text>
        <Text size="xs" c="dimmed">
          <Text span ff="monospace" inherit>
            {apiKey.prefix}…
          </Text>
          {' · '}
          <span title={formatAbsoluteTime(apiKey.createdAt)}>
            {t('account.apiKeys.created', {
              when: formatRelativeTime(apiKey.createdAt),
            })}
          </span>
          {' · '}
          {apiKey.lastUsedAt ? (
            <span title={formatAbsoluteTime(apiKey.lastUsedAt)}>
              {t('account.apiKeys.lastUsed', {
                when: formatRelativeTime(apiKey.lastUsedAt),
              })}
            </span>
          ) : (
            t('account.apiKeys.neverUsed')
          )}
        </Text>
      </Stack>
      <Popover opened={opened} onChange={setOpened} position="bottom-end" withArrow shadow="md">
        <Popover.Target>
          <Button
            size="xs"
            variant="subtle"
            color="danger"
            loading={revoking}
            onClick={() => setOpened((current) => !current)}
          >
            {t('account.apiKeys.revoke')}
          </Button>
        </Popover.Target>
        <Popover.Dropdown>
          <Stack gap="xs">
            <Text size="sm" maw={260}>
              {t('account.apiKeys.revokeConfirm', { name: apiKey.name })}
            </Text>
            <Group gap="xs" justify="flex-end">
              <Button size="xs" variant="subtle" color="gray" onClick={() => setOpened(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                size="xs"
                color="danger"
                onClick={() => {
                  setOpened(false);
                  onRevoke();
                }}
              >
                {t('account.apiKeys.revoke')}
              </Button>
            </Group>
          </Stack>
        </Popover.Dropdown>
      </Popover>
    </Group>
  );
}

/**
 * "Chiavi per app e bot" on the Account page (ticket 89): read-only keys an
 * app such as Elder Bot uses to read the user's Rooms as they see them. A
 * new key is shown once; the list shows only its first characters.
 */
export function ApiKeysSection() {
  const { t } = useTranslation();
  const keys = useApiKeys();
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const [name, setName] = useState('');
  const [created, setCreated] = useState<CreatedApiKey | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate(name, {
      onSuccess: (key) => {
        setCreated(key);
        setName('');
      },
      onError: notifyError,
    });
  };

  return (
    <AccountSection
      title={t('account.apiKeys.title')}
      description={t('account.apiKeys.description')}
    >
      {created && <NewKey created={created} onDone={() => setCreated(null)} />}

      <form onSubmit={submit}>
        <Group gap="xs" align="flex-end" wrap="nowrap">
          <TextInput
            label={t('account.apiKeys.name')}
            placeholder={t('account.apiKeys.namePlaceholder')}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            maxLength={60}
            style={{ flex: 1 }}
          />
          <Button type="submit" loading={create.isPending} disabled={!name.trim()}>
            {t('account.apiKeys.create')}
          </Button>
        </Group>
      </form>

      {keys.isLoading && <SectionLoader />}
      {keys.isError && <Text c="red">{t('account.apiKeys.loadError')}</Text>}
      {keys.data && keys.data.length === 0 && (
        <Text size="sm" c="dimmed">
          {t('account.apiKeys.empty')}
        </Text>
      )}
      {keys.data && keys.data.length > 0 && (
        <Stack gap="sm">
          {keys.data.map((apiKey) => (
            <KeyRow
              key={apiKey.id}
              apiKey={apiKey}
              revoking={revoke.isPending && revoke.variables === apiKey.id}
              onRevoke={() => revoke.mutate(apiKey.id, { onError: notifyError })}
            />
          ))}
        </Stack>
      )}
    </AccountSection>
  );
}
