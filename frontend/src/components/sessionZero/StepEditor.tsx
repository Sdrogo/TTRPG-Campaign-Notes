import type { ReactNode } from 'react';
import { Box, Button, Group, Paper, Text, UnstyledButton } from '@mantine/core';
import { ArrowDownIcon, ArrowUpIcon, CaretDownIcon, CaretUpIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { LabeledActionIcon } from '../LabeledActionIcon';

/** The Move up / Move down pair of an editor row. */
export function MoveButtons({ index, count, move }: { index: number; count: number; move: (index: number, to: number) => void }) {
  const { t } = useTranslation();
  return (
    <Group gap={2} wrap="nowrap">
      <LabeledActionIcon
        variant="subtle"
        color="gray"
        size="sm"
        aria-label={t('sessionZero.modules.moveUp')}
        disabled={index === 0}
        onClick={() => move(index, index - 1)}
      >
        <ArrowUpIcon size={16} />
      </LabeledActionIcon>
      <LabeledActionIcon
        variant="subtle"
        color="gray"
        size="sm"
        aria-label={t('sessionZero.modules.moveDown')}
        disabled={index === count - 1}
        onClick={() => move(index, index + 1)}
      >
        <ArrowDownIcon size={16} />
      </LabeledActionIcon>
    </Group>
  );
}

/**
 * An editor's folded row (ticket #476, design 05): the number, the text cut
 * to one line and a summary; a click opens it. The text keeps at least
 * half the row, the summary giving way first (QA #482). On a phone Move up /
 * Move down sit inside the open row, so the folded one stays readable.
 */
export function EditorRow({
  index,
  count,
  text,
  summary,
  open,
  phone,
  onToggle,
  move,
  children,
}: {
  index: number;
  count: number;
  text: string;
  summary: ReactNode;
  open: boolean;
  phone: boolean;
  onToggle: () => void;
  move: (index: number, to: number) => void;
  children: ReactNode;
}) {
  return (
    <Paper withBorder radius="md" className="sz-editor-row" data-open={open || undefined}>
      <Group gap="xs" wrap="nowrap" px="sm" py={6}>
        <UnstyledButton aria-expanded={open} onClick={onToggle} className="sz-editor-toggle">
          <Group gap="sm" wrap="nowrap">
            <Text size="xs" c="dimmed" ff="monospace">
              {index + 1}
            </Text>
            <Text size="sm" fw={600} truncate className="sz-editor-row-text">
              {text}
            </Text>
            <Box className="sz-editor-row-summary">{summary}</Box>
            {open ? <CaretUpIcon size={14} aria-hidden="true" /> : <CaretDownIcon size={14} aria-hidden="true" />}
          </Group>
        </UnstyledButton>
        {!phone && <MoveButtons index={index} count={count} move={move} />}
      </Group>
      {open && (
        <Box px="sm" pb="sm" className="sz-editor-body">
          {children}
        </Box>
      )}
    </Paper>
  );
}

/** An editor's Cancel / Save, or the unsaved-changes prompt in their place. */
export function EditorFooter({
  leaving,
  onKeep,
  onDiscard,
  onCancel,
  saveDisabled,
  onSave,
}: {
  leaving: boolean;
  onKeep: () => void;
  onDiscard: () => void;
  onCancel: () => void;
  saveDisabled: boolean;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  return leaving ? (
    <Group justify="flex-end" gap="sm">
      <Text size="sm" c="dimmed" mr="auto">
        {t('sessionZero.questions.unsaved')}
      </Text>
      <Button variant="subtle" color="gray" onClick={onKeep}>
        {t('sessionZero.questions.keepEditing')}
      </Button>
      <Button color="danger" variant="light" onClick={onDiscard}>
        {t('sessionZero.questions.discard')}
      </Button>
    </Group>
  ) : (
    <Group justify="flex-end">
      <Button variant="subtle" color="gray" onClick={onCancel}>
        {t('common.cancel')}
      </Button>
      <Button disabled={saveDisabled} onClick={onSave}>
        {t('common.save')}
      </Button>
    </Group>
  );
}
