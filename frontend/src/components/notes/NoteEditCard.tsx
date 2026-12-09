import { useId } from 'react';
import { Badge, Box, Button, Group, Paper, Stack, Switch, Text, TextInput } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { ArrowCounterClockwiseIcon, TrashIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { DragHandle } from '../landing/Sortable';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { MemberMultiSelect } from '../MemberMultiSelect';
import { VisibilitySelect } from '../VisibilitySelect';
import { MarkdownEditor } from '../mentions/MarkdownEditor';
import { MAX_NOTE_TITLE_LENGTH } from '../../lib/notes';
import type { EditNote } from '../../lib/documentEdit';
import type { Member } from '../../types/member';
import type { NoteFormValues } from '../../types/note';

interface NoteEditCardProps {
  note: EditNote;
  members: Member[];
  onChange: (patch: Partial<NoteFormValues>) => void;
  /** Marks it for deletion (an existing Note) or drops it (a new one). */
  onRemove: () => void;
  onRestore: () => void;
}

/**
 * One Note in the Document's edit form (ticket 87): a grip to drag it, its
 * title, its text with the same Markdown editor as the description, its
 * visibility (and who, at the Selective level) and the Relational link
 * switch. A Note marked for deletion folds to one struck-through line with
 * "Ripristina": nothing is deleted before the form is saved.
 */
export function NoteEditCard({ note, members, onChange, onRemove, onRestore }: NoteEditCardProps) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false });
  const hintId = useId();
  const { values } = note;
  const name = values.title.trim() || t('documentEdit.untitled');

  if (note.deleted) {
    return (
      <Paper withBorder p="xs" className="note-edit-card" data-deleted="true">
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
            <DragHandle label={t('documentEdit.drag', { title: name })} />
            <Text size="sm" c="danger" td="line-through" style={{ overflowWrap: 'anywhere' }}>
              {t('documentEdit.removed', { title: name })}
            </Text>
          </Group>
          <Button
            variant="subtle"
            color="gray"
            size="xs"
            leftSection={<ArrowCounterClockwiseIcon size={16} aria-hidden="true" />}
            onClick={onRestore}
            aria-label={t('documentEdit.restoreLabel', { title: name })}
          >
            {t('documentEdit.restore')}
          </Button>
        </Group>
      </Paper>
    );
  }

  return (
    <Paper withBorder p={phone ? 'xs' : 'sm'} className="note-edit-card">
      <Group align="flex-start" wrap="nowrap" gap="xs">
        <Box pt={6}>
          <DragHandle label={t('documentEdit.drag', { title: name })} />
        </Box>
        <Stack gap="xs" style={{ flex: 1, minWidth: 0 }}>
          <Group align="center" wrap="nowrap" gap="xs">
            <TextInput
              spellCheck
              aria-label={t('notes.form.title')}
              placeholder={t('notes.form.title')}
              value={values.title}
              onChange={(event) => onChange({ title: event.currentTarget.value })}
              maxLength={MAX_NOTE_TITLE_LENGTH}
              required
              autoFocus={note.id === null}
              className="note-edit-title"
              style={{ flex: 1, minWidth: 0 }}
            />
            {note.id === null && (
              <Badge size="xs" variant="light" color="gray">
                {t('documentEdit.new')}
              </Badge>
            )}
            <LabeledActionIcon
              variant="subtle"
              color="danger"
              size="sm"
              onClick={onRemove}
              aria-label={t('notes.delete', { title: name })}
            >
              <TrashIcon size={16} />
            </LabeledActionIcon>
          </Group>
          <MarkdownEditor
            label={t('common.description')}
            value={values.description}
            onChange={(description) => onChange({ description })}
            minRows={3}
            autosize
          />
          <Box>
            {/* On a phone the select takes the card's width and the switch goes under it. */}
            <Group align="flex-start" wrap={phone ? 'wrap' : 'nowrap'} gap={phone ? 'xs' : 'lg'}>
              <VisibilitySelect
                label={t('visibility.label')}
                subject="document"
                value={values.visibility}
                onChange={(visibility) => onChange({ visibility })}
                style={phone ? { flex: '1 1 100%' } : { flex: 1, minWidth: 0, maxWidth: '20rem' }}
              />
              <Switch
                mt={phone ? 0 : 'calc(var(--mantine-font-size-sm) * var(--mantine-line-height) + 0.5rem)'}
                label={t('notes.form.relationalLink')}
                description={phone ? undefined : t('notes.form.relationalLinkHint')}
                aria-describedby={phone ? hintId : undefined}
                checked={values.relationalLink}
                onChange={(event) => onChange({ relationalLink: event.currentTarget.checked })}
                style={{ flex: phone ? '0 0 auto' : 1 }}
              />
            </Group>
            {phone && (
              <Text id={hintId} size="xs" c="dimmed" mt={4}>
                {t('notes.form.relationalLinkHint')}
              </Text>
            )}
          </Box>
          {values.visibility === 'selective' && (
            <MemberMultiSelect
              label={t('notes.form.selectiveLabel')}
              placeholder={t('notes.form.selectivePlaceholder')}
              members={members}
              value={values.selectiveUserIds}
              onChange={(selectiveUserIds) => onChange({ selectiveUserIds })}
            />
          )}
        </Stack>
      </Group>
    </Paper>
  );
}
