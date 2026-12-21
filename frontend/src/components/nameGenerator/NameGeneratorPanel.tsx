import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Alert,
  Button,
  Group,
  Input,
  SegmentedControl,
  Skeleton,
  Stack,
  Switch,
  Text,
  UnstyledButton,
  VisuallyHidden,
} from '@mantine/core';
import { ArrowsClockwiseIcon, CheckIcon, CopyIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { CulturePicker } from './CulturePicker';
import { useGeneratedNames } from '../../hooks/useGeneratedNames';
import { ApiError } from '../../lib/apiClient';
import { useNameChoices } from '../../lib/nameGeneratorChoices';
import { nameCulture, type NameOnlyWriting } from '../../lib/nameCultures';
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
  const [copyFailed, setCopyFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const { script, writing, latinUngendered } = nameCulture(choices.culture)!;
  // Thai in Latin letters has no female/male lists: the remembered gender stays for the
  // Thai script and every other culture.
  const genderless = latinUngendered && choices.latin;
  const loading = names.isFetching;

  // The browser may refuse the clipboard (no permission, an insecure page without
  // `navigator.clipboard`): the member is told, on screen and to a screen reader.
  const copy = (name: string) => {
    clearTimeout(timer.current);
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(name))
      .then(
        () => {
          setCopyFailed(false);
          setCopied(name);
          timer.current = setTimeout(() => setCopied(null), COPIED_MS);
        },
        () => {
          setCopied(null);
          setCopyFailed(true);
        },
      );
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
      <CulturePicker
        value={choices.culture}
        onChange={(culture) => update({ culture })}
        recent={choices.recent}
        phone={phone}
      />
      {genderless ? (
        <Text size="xs" c="dimmed">
          {t('nameGenerator.genderNotSplit')}
        </Text>
      ) : (
        // The caption is for the eye; the control keeps its own name for screen readers.
        <Input.Wrapper label={t('nameGenerator.gender')} labelElement="div" labelProps={{ 'aria-hidden': true }}>
          <SegmentedControl
            fullWidth
            size={phone ? 'md' : 'sm'}
            classNames={{ label: 'name-generator-gender' }}
            aria-label={t('nameGenerator.gender')}
            value={choices.gender}
            onChange={(gender) => update({ gender: gender as typeof choices.gender })}
            data={[
              { value: 'any', label: t('nameGenerator.genderAny') },
              { value: 'female', label: t('nameGenerator.genderFemale') },
              { value: 'male', label: t('nameGenerator.genderMale') },
            ]}
          />
        </Input.Wrapper>
      )}
      {/* The script switch goes to its own line when it doesn't fit beside the surname's
          (long labels, some languages): every label stays whole. */}
      <Group justify="space-between" gap="xs" wrap="wrap" className="name-generator-options">
        <Switch
          classNames={{ label: 'name-generator-surname' }}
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
        {script === 'only' && (
          <Text size="xs" c="dimmed">
            {t(`nameGenerator.only.${writing as NameOnlyWriting}`)}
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
      {copyFailed && (
        <Text size="xs" c="danger" role="alert">
          {t('nameGenerator.copyFailed')}
        </Text>
      )}
      <Group justify="space-between" gap="xs" wrap="nowrap">
        <Text size="xs" c="dimmed" className="name-generator-hint">
          {hint}
        </Text>
        {/* Never shrinks: the hint wraps instead, so the label stays whole. */}
        <Button
          variant="default"
          size={phone ? 'sm' : 'compact-sm'}
          className="name-generator-more"
          leftSection={<ArrowsClockwiseIcon size={14} aria-hidden="true" />}
          disabled={loading}
          onClick={() => void names.refetch()}
        >
          {t('nameGenerator.more')}
        </Button>
      </Group>
    </Stack>
  );
}
