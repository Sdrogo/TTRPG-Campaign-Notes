import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Alert,
  Button,
  Group,
  SegmentedControl,
  Skeleton,
  Stack,
  Switch,
  Text,
  UnstyledButton,
  VisuallyHidden,
} from '@mantine/core';
import { CheckIcon, CopyIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { CulturePicker } from './CulturePicker';
import { useGeneratedNames } from '../../hooks/useGeneratedNames';
import { ApiError } from '../../lib/apiClient';
import { useNameChoices } from '../../lib/nameGeneratorChoices';
import { nameCulture } from '../../lib/nameCultures';
import { NAMES_PER_BATCH } from './nameGeneratorMode';
import type { NameGeneratorMode } from './nameGeneratorMode';

interface NameGeneratorPanelProps {
  roomId: string;
  mode: NameGeneratorMode;
  phone: boolean;
  onPick: (name: string) => void;
}

/** How long a copied name keeps its check mark (design: 1.5 s). */
const COPIED_MS = 1500;

/**
 * What the name generator shows (ticket #494, design v1): nationality, gender, "With
 * surname", the script switch where a culture has both, the six names and "More names".
 * Clicking a name hands it to `onPick`; its copy button copies it instead. The choices
 * are remembered on the browser (AC7). Arrow keys move through the names.
 */
export function NameGeneratorPanel({ roomId, mode, phone, onPick }: NameGeneratorPanelProps) {
  const { t } = useTranslation();
  const [choices, update] = useNameChoices();
  const names = useGeneratedNames(roomId, choices, true);
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const script = nameCulture(choices.culture)!.script;
  const loading = names.isFetching;

  const copy = (name: string) => {
    void navigator.clipboard.writeText(name).then(() => {
      setCopied(name);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(null), COPIED_MS);
    });
  };

  // Up and down move between the names, wrapping round; the copy buttons stay on Tab.
  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-name-option]')];
    // A key reaches the list only from one of its buttons, so there is a name to go to.
    const index = rows.indexOf(document.activeElement as HTMLButtonElement);
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    rows[(index + step + rows.length) % rows.length].focus();
  };

  const error = names.error;
  const failure =
    error instanceof ApiError && error.status === 429 ? t('nameGenerator.throttled') : t('nameGenerator.failed');
  const hint =
    mode === 'field'
      ? t(phone ? 'nameGenerator.hintFieldTouch' : 'nameGenerator.hintField')
      : t(phone ? 'nameGenerator.hintTextTouch' : 'nameGenerator.hintText');

  return (
    <Stack gap="sm" className="name-generator" data-phone={phone || undefined}>
      <CulturePicker value={choices.culture} onChange={(culture) => update({ culture })} phone={phone} />
      <SegmentedControl
        fullWidth
        size={phone ? 'md' : 'sm'}
        aria-label={t('nameGenerator.gender')}
        value={choices.gender}
        onChange={(gender) => update({ gender: gender as typeof choices.gender })}
        data={[
          { value: 'any', label: t('nameGenerator.genderAny') },
          { value: 'female', label: t('nameGenerator.genderFemale') },
          { value: 'male', label: t('nameGenerator.genderMale') },
        ]}
      />
      <Group justify="space-between" gap="xs" wrap="nowrap">
        <Switch
          label={t('nameGenerator.withSurname')}
          checked={choices.full}
          onChange={(event) => update({ full: event.currentTarget.checked })}
          size={phone ? 'md' : 'sm'}
        />
        {script === 'both' && (
          <SegmentedControl
            size="xs"
            aria-label={t('nameGenerator.script')}
            value={choices.latin ? 'latin' : 'original'}
            onChange={(value) => update({ latin: value === 'latin' })}
            data={[
              { value: 'latin', label: t(phone ? 'nameGenerator.latinShort' : 'nameGenerator.latin') },
              { value: 'original', label: t(phone ? 'nameGenerator.originalShort' : 'nameGenerator.original') },
            ]}
          />
        )}
        {script === 'hangul' && (
          <Text size="xs" c="dimmed">
            {t('nameGenerator.onlyHangul')}
          </Text>
        )}
        {script === 'arabic' && (
          <Text size="xs" c="dimmed">
            {t('nameGenerator.onlyArabic')}
          </Text>
        )}
      </Group>
      {names.isError && !loading ? (
        <Alert color="danger" variant="light" className="name-generator-error">
          <Stack gap="xs" align="flex-start">
            <Text size="sm">{failure}</Text>
            <Button variant="default" size="compact-sm" onClick={() => void names.refetch()}>
              {t('nameGenerator.retry')}
            </Button>
          </Stack>
        </Alert>
      ) : (
        <div
          className="name-generator-list"
          role="group"
          aria-label={t('nameGenerator.names')}
          aria-busy={loading || undefined}
          onKeyDown={moveFocus}
        >
          {loading || !names.data
            ? Array.from({ length: NAMES_PER_BATCH }, (_, index) => (
                <Skeleton key={index} className="name-generator-row" data-skeleton />
              ))
            : names.data.map((name) => (
                <div key={name} className="name-generator-row">
                  <UnstyledButton
                    data-name-option
                    className="name-generator-name"
                    dir="auto"
                    onClick={() => onPick(name)}
                  >
                    {name}
                  </UnstyledButton>
                  <LabeledActionIcon
                    variant="subtle"
                    color="gray"
                    size="sm"
                    className="name-generator-copy"
                    aria-label={t('nameGenerator.copy', { name })}
                    onClick={() => copy(name)}
                  >
                    {copied === name ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                  </LabeledActionIcon>
                </div>
              ))}
        </div>
      )}
      <VisuallyHidden role="status" aria-live="polite">
        {copied ? t('nameGenerator.copied') : ''}
      </VisuallyHidden>
      <Group justify="space-between" gap="xs" wrap="nowrap">
        <Text size="xs" c="dimmed">
          {hint}
        </Text>
        <Button variant="default" size={phone ? 'sm' : 'compact-sm'} disabled={loading} onClick={() => void names.refetch()}>
          {t('nameGenerator.more')}
        </Button>
      </Group>
    </Stack>
  );
}
