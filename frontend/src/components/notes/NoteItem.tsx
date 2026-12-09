import { useState } from 'react';
import { useMediaQuery } from '@mantine/hooks';
import { Badge, Button, Group, Modal, Stack, Text, Title } from '@mantine/core';
import { DotsThreeVerticalIcon, EyeIcon, GraphIcon, TrashIcon } from '@phosphor-icons/react';
import { VisibilityBadge } from '../VisibilityBadge';
import { RevealedBadge } from '../RevealedBadge';
import { MarkdownText } from '../mentions/MarkdownText';
import { ReadAloudControls } from '../speech/ReadAloudControls';
import { noteSpeech } from '../../lib/speech';
import { useDocumentMentions } from '../../hooks/useDocumentMentions';
import type { Note } from '../../types/note';
import { useTranslation } from 'react-i18next';
import { LabeledActionIcon } from '../LabeledActionIcon';

interface NoteItemProps {
  note: Note;
  onDelete: () => void;
  deleting: boolean;
  /** Whether this visit opened the Note as revealed to the viewer (spec 22). */
  revealed?: boolean;
  /** The Master's Reveal action (spec 22 Decision 1); absent for everyone else. */
  onReveal?: () => void;
  /** Only the first blocks of its text: the rest continues in the right
   * column of a Document read in two columns (ticket 86). */
  blocks?: [number, number?];
}

/**
 * One Note, as a paragraph under the Document description: a small heading and
 * its text with the same `#` mentions. Deleting is offered only when the
 * backend's `canDelete` allows it; editing and reordering happen in the
 * Document's edit form (ticket 87). The visibility badge is shown to those
 * who may edit it, since only they need it.
 * The Master can also reveal it, and a Note this visit opened as revealed to
 * the viewer is marked so (spec 22). Every reader can hear it read aloud
 * on its own (spec 30), and sees whether it is a Relational link, whose
 * mentions draw the mention map (spec 41).
 */
export function NoteItem({
  note,
  onDelete,
  deleting,
  revealed = false,
  onReveal,
  blocks,
}: NoteItemProps) {
  const { t } = useTranslation();
  const [confirmDeleteOpened, setConfirmDeleteOpened] = useState(false);
  const phone = useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false });
  const [actionsExpanded, setActionsExpanded] = useState(false);
  const mentions = useDocumentMentions();

  const readAloud = (
    <ReadAloudControls
      sourceId={`note:${note.id}`}
      name={note.title}
      getText={() => noteSpeech(note, mentions)}
      size="sm"
    />
  );
  const actions = (
    <>
      {onReveal && (
        <LabeledActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          onClick={onReveal}
          aria-label={t('reveal.actionLabel', { name: note.title })}
        >
          <EyeIcon size={16} />
        </LabeledActionIcon>
      )}
      {note.canDelete && (
        <LabeledActionIcon
          variant="subtle"
          color="danger"
          size="sm"
          onClick={() => setConfirmDeleteOpened(true)}
          aria-label={t('notes.delete', { title: note.title })}
        >
          <TrashIcon size={16} />
        </LabeledActionIcon>
      )}
    </>
  );
  const hasActions = Boolean(onReveal) || note.canDelete;

  return (
    <Stack
      gap={4}
      id={`note-${note.id}`}
      className="note-item"
      data-testid="note-item"
      data-tour={note.relationalLink ? 'link-note' : undefined}
      data-tour-fit={note.relationalLink ? 'content' : undefined}
    >
      <Group justify="space-between" align="flex-start" wrap="nowrap" preventGrowOverflow={false}>
        <Group gap="xs" wrap="wrap" style={{ minWidth: 0 }}>
          <Title
            order={2}
            fz="h4"
            style={{ fontFamily: 'var(--font-display)', overflowWrap: 'anywhere' }}
          >
            {note.title}
          </Title>
          {note.canEdit && (
            <VisibilityBadge visibility={note.visibility} size="xs" compact={phone} />
          )}
          {revealed && <RevealedBadge size="xs" />}
          {note.relationalLink && (
            <Badge
              size="xs"
              variant="light"
              color="gray"
              leftSection={<GraphIcon size={14} />}
              aria-label={phone ? t('notes.relationalLink') : undefined}
            >
              {phone ? null : t('notes.relationalLink')}
            </Badge>
          )}
        </Group>
        <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
          {readAloud}
          {!phone && actionsExpanded && actions}
          {hasActions && (
            <LabeledActionIcon
              variant="subtle"
              color="gray"
              size="sm"
              aria-label={t('notes.actions', { title: note.title })}
              aria-expanded={actionsExpanded}
              onClick={() => setActionsExpanded((current) => !current)}
            >
              <DotsThreeVerticalIcon size={16} />
            </LabeledActionIcon>
          )}
        </Group>
      </Group>
      {phone && actionsExpanded && (
        <Group gap={4} wrap="wrap" justify="flex-end">
          {actions}
        </Group>
      )}
      {note.description && (
        <MarkdownText text={note.description} blocks={blocks} style={{ overflowWrap: 'anywhere' }} />
      )}

      <Modal
        opened={confirmDeleteOpened}
        onClose={() => setConfirmDeleteOpened(false)}
        title={t('notes.deleteConfirmTitle')}
        centered
      >
        <Stack gap="md">
          <Text size="sm">{t('notes.deleteConfirmBody', { title: note.title })}</Text>
          <Group justify="flex-end">
            <Button variant="subtle" color="gray" onClick={() => setConfirmDeleteOpened(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              color="danger"
              loading={deleting}
              onClick={() => {
                setConfirmDeleteOpened(false);
                onDelete();
              }}
            >
              {t('common.delete')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
