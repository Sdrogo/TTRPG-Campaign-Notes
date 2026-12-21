import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Group, List, Modal, Stack, Text, Title } from '@mantine/core';
import { PlusIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  documentQuery,
  isStaleAfterRetry,
  useDeleteDocument,
  useSaveFullDocument,
} from '../../hooks/useDocuments';
import { usePromoteComment } from '../../hooks/useComments';
import { useVersions } from '../../hooks/useVersions';
import { ApiError } from '../../lib/apiClient';
import {
  canSaveEdit,
  describeChanges,
  editStateMarkdown,
  editStateOf,
  hasChanges,
  holdsEdit,
  reapplyEdits,
  toFullDocumentBody,
  type DocumentEditState,
  type EditChanges,
  type EditConflict,
  type EditNote,
} from '../../lib/documentEdit';
import { displayNameFor } from '../../lib/members';
import { EMPTY_NOTE_VALUES } from '../../lib/notes';
import { notifyError, notifySuccess } from '../../lib/notify';
import { appendPromotedText } from '../../lib/promotion';
import { formatAbsoluteTime } from '../../lib/time';
import type { Document, DocumentVisibility } from '../../types/document';
import type { Member } from '../../types/member';
import type { NoteFormValues } from '../../types/note';
import type { Tag } from '../../types/tag';
import type { DescriptionPromotion } from './DocumentView';
import { DocumentFields } from '../DocumentFields';
import { WideningConfirmModal } from '../comments/CommentPromotion';
import { SortableItem, SortableList } from '../landing/Sortable';
import { NoteEditCard } from '../notes/NoteEditCard';

/** The Document as saved meanwhile by someone else, when a save came back 409. */
interface Conflict {
  server: Document;
}

/**
 * The whole Document in one form (ticket 87): its fields, then every Note
 * the editor sees as a card they can edit, drag to reorder, mark for
 * deletion or add, all saved together by one all-or-nothing request (one
 * revision), retried by itself if the network drops. A save from an older
 * state comes back 409: a dialog says who saved meanwhile and offers to
 * copy the text or reapply the edits on top. Mounted fresh each time
 * editing starts, so "Annulla" is just unmounting it.
 */
export function DocumentEditForm({
  roomId,
  document,
  tags,
  members,
  canManageTags,
  defaultVisibility,
  promotion,
  onDone,
}: {
  roomId: string;
  document: Document;
  tags: Tag[];
  members: Member[];
  canManageTags: boolean;
  defaultVisibility: DocumentVisibility;
  promotion: DescriptionPromotion | null;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const saveFull = useSaveFullDocument(roomId, document.id);
  const deleteDocument = useDeleteDocument(roomId, document.id);
  const promote = usePromoteComment(roomId, document.id);
  // What the form started from: the base of "what changed" and of a reapply.
  const [origin, setOrigin] = useState(() => ({
    state: editStateOf(document),
    token: document.editToken ?? '',
  }));
  const [state, setState] = useState<DocumentEditState>(() => {
    const start = editStateOf(document);
    if (!promotion) return start;
    const description = appendPromotedText(start.fields.description, promotion.comment);
    return { ...start, fields: { ...start.fields, description } };
  });
  const newKeys = useRef(0);
  const [tagCreatePending, setTagCreatePending] = useState(false);
  const [confirmDeleteOpened, setConfirmDeleteOpened] = useState(false);
  const [confirmWideningOpened, setConfirmWideningOpened] = useState(false);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [reapplied, setReapplied] = useState<{
    conflicts: EditConflict[];
    mine: DocumentEditState;
  } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // A promotion started while the form is already open adds its text to what
  // is being typed, keeping the unsaved edits.
  const promotedId = promotion?.comment.id ?? null;
  const [appendedFor, setAppendedFor] = useState(promotedId);
  if (promotion && promotedId !== appendedFor) {
    setAppendedFor(promotedId);
    setState((current) => ({
      ...current,
      fields: {
        ...current.fields,
        description: appendPromotedText(current.fields.description, promotion.comment),
      },
    }));
  }

  // A promotion starts from a Comment further down the page: bring the
  // editor into view.
  useEffect(() => {
    if (promotedId) formRef.current!.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [promotedId]);

  // Who the promoted text would newly reach with the visibility being saved.
  const reached = promotion
    ? promotion.reachedBy({
        visibility: state.fields.visibility,
        ownerIds: document.ownerIds,
        selectiveUserIds: document.selectiveUserIds,
      })
    : [];

  const changes = describeChanges(origin.state, state);

  const setNote = (key: string, update: (note: EditNote) => EditNote | null) =>
    setState((current) => ({
      ...current,
      notes: current.notes.flatMap((note) => {
        if (note.key !== key) return [note];
        const next = update(note);
        return next ? [next] : [];
      }),
    }));

  const addNote = () => {
    newKeys.current += 1;
    const key = `new-${newKeys.current}`;
    setState((current) => ({
      ...current,
      notes: [
        ...current.notes,
        {
          key,
          id: null,
          values: { ...EMPTY_NOTE_VALUES, visibility: defaultVisibility },
          deleted: false,
        },
      ],
    }));
  };

  // `retried`: the save was sent again after a network error, so the 409
  // may be our own first attempt, saved but unanswered.
  const openConflict = async (retried: boolean, onSaved: () => void) => {
    try {
      const server = await queryClient.fetchQuery({
        ...documentQuery(roomId, document.id),
        staleTime: 0,
      });
      if (retried && holdsEdit(editStateOf(server), state)) {
        onSaved();
        return;
      }
      setConflict({ server });
    } catch (error) {
      notifyError(error as Error);
    }
  };

  // Saves everything, then records the promotion (spec 19c Decision 5).
  const save = () => {
    setConfirmWideningOpened(false);
    const saved = () => {
      if (!promotion) {
        onDone();
        return;
      }
      // The form stays until the promotion settles: closing it unmounts
      // this component, and `mutate`'s callbacks would then never run.
      promote.mutate(
        {
          commentId: promotion.comment.id,
          target: 'description',
          confirmWidening: reached.length > 0,
        },
        {
          onSuccess: () => notifySuccess(t('comments.promotion.done')),
          onError: notifyError,
          onSettled: onDone,
        },
      );
    };
    saveFull.mutate(toFullDocumentBody(state, origin.token, document.selectiveUserIds), {
      onSuccess: saved,
      onError: (error) => {
        if (error instanceof ApiError && error.status === 409) {
          void openConflict(isStaleAfterRetry(error), saved);
        } else {
          notifyError(error);
        }
      },
    });
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (tagCreatePending || !canSaveEdit(state)) return;
    if (reached.length > 0) {
      setConfirmWideningOpened(true);
    } else {
      save();
    }
  };

  const copyMine = (text: DocumentEditState) => {
    navigator.clipboard.writeText(editStateMarkdown(text)).then(
      () => notifySuccess(t('documentEdit.copied')),
      () => notifyError(new Error(t('documentEdit.copyFailed'))),
    );
  };

  const reapply = (server: Document) => {
    const fresh = editStateOf(server);
    const { state: merged, conflicts } = reapplyEdits(origin.state, state, fresh);
    setReapplied(conflicts.length > 0 ? { conflicts, mine: state } : null);
    setOrigin({ state: fresh, token: server.editToken ?? '' });
    setState(merged);
    setConflict(null);
    notifySuccess(t('documentEdit.reapplied'));
  };

  const handleDelete = () => {
    deleteDocument.mutate(undefined, {
      onSuccess: () => navigate(`/rooms/${roomId}/documents`),
      onError: notifyError,
    });
  };

  const keys = state.notes.map((note) => note.key);
  const retrying = saveFull.isPending && saveFull.failureCount > 0;

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="document-edit-form">
      <Stack gap="sm">
        {promotion && (
          <Alert color="accent" variant="light">
            {t('comments.promotion.editorNotice')}
          </Alert>
        )}
        {reapplied && (
          <Alert
            color="yellow"
            variant="light"
            title={t('documentEdit.conflictsTitle')}
            withCloseButton
            closeButtonLabel={t('common.close')}
            onClose={() => setReapplied(null)}
          >
            <Stack gap="xs">
              <Text size="sm">
                {t('documentEdit.conflictsBody', {
                  list: conflictNames(reapplied.conflicts, t).join(', '),
                })}
              </Text>
              <Group>
                <Button size="xs" variant="default" onClick={() => copyMine(reapplied.mine)}>
                  {t('documentEdit.copyMine')}
                </Button>
              </Group>
            </Stack>
          </Alert>
        )}
        <DocumentFields
          values={state.fields}
          onChange={(next) =>
            setState((current) => ({
              ...current,
              fields: typeof next === 'function' ? next(current.fields) : next,
            }))
          }
          tags={tags}
          roomId={roomId}
          canCreateTag={canManageTags}
          onTagCreatePendingChange={setTagCreatePending}
          inlineMeta
          withNameGenerator
        />

        <Stack gap="xs" mt="sm" className="document-edit-notes">
          <Title order={2} fz="h4" style={{ fontFamily: 'var(--font-display)' }}>
            {t('documentEdit.notesHeading')}
          </Title>
          {state.notes.length > 1 && (
            <Text size="sm" c="dimmed">
              {t('documentEdit.notesHint')}
            </Text>
          )}
          <SortableList
            ids={keys}
            onMove={(order) =>
              setState((current) => ({
                ...current,
                notes: order.map((key) => current.notes.find((note) => note.key === key)!),
              }))
            }
          >
            <Stack gap="sm">
              {state.notes.map((note) => (
                <SortableItem key={note.key} id={note.key}>
                  {({ ref, style, dragging }) => (
                    <Box ref={ref} style={style} data-dragging={dragging || undefined}>
                      <NoteEditCard
                        note={note}
                        members={members}
                        onChange={(patch: Partial<NoteFormValues>) =>
                          setNote(note.key, (current) => ({
                            ...current,
                            values: { ...current.values, ...patch },
                          }))
                        }
                        onRemove={() =>
                          setNote(note.key, (current) =>
                            current.id === null ? null : { ...current, deleted: true },
                          )
                        }
                        onRestore={() =>
                          setNote(note.key, (current) => ({ ...current, deleted: false }))
                        }
                      />
                    </Box>
                  )}
                </SortableItem>
              ))}
            </Stack>
          </SortableList>
          <Group justify="space-between">
            <Button
              variant="subtle"
              color="gray"
              size="xs"
              leftSection={<PlusIcon size={16} />}
              onClick={addNote}
            >
              {t('notes.add')}
            </Button>
            <Button
              variant="outline"
              color="danger"
              size="xs"
              onClick={() => setConfirmDeleteOpened(true)}
            >
              {t('documents.detail.deleteDocument')}
            </Button>
          </Group>
        </Stack>

        <Group justify="space-between" wrap="wrap" gap="xs" className="document-edit-bar">
          <Text size="sm" c="dimmed" aria-live="polite">
            {retrying ? t('documentEdit.retrying') : changesSummary(changes, t)}
          </Text>
          <Group gap="xs">
            <Button variant="default" onClick={onDone}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              loading={saveFull.isPending || promote.isPending}
              disabled={!canSaveEdit(state) || tagCreatePending}
            >
              {t('documents.detail.saveChanges')}
            </Button>
          </Group>
        </Group>
      </Stack>

      <WideningConfirmModal
        opened={confirmWideningOpened}
        reached={reached}
        onConfirm={save}
        onCancel={() => setConfirmWideningOpened(false)}
      />

      {conflict && (
        <ConflictModal
          roomId={roomId}
          documentId={document.id}
          members={members}
          others={describeChanges(origin.state, editStateOf(conflict.server))}
          mine={changes}
          onCopy={() => copyMine(state)}
          onReapply={() => reapply(conflict.server)}
          onClose={() => setConflict(null)}
        />
      )}

      <Modal
        opened={confirmDeleteOpened}
        onClose={() => setConfirmDeleteOpened(false)}
        title={t('documents.detail.deleteConfirmTitle')}
        centered
      >
        <Stack gap="md">
          <Text size="sm">{t('documents.detail.deleteConfirmBody')}</Text>
          <Group justify="flex-end">
            <Button variant="subtle" color="gray" onClick={() => setConfirmDeleteOpened(false)}>
              {t('common.cancel')}
            </Button>
            <Button color="danger" loading={deleteDocument.isPending} onClick={handleDelete}>
              {t('common.delete')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </form>
  );
}

type Translate = TFunction;

/** "Note modificate: 2 · nuove: 1 · …", or "Nessuna modifica". */
function changesSummary(changes: EditChanges, t: Translate): string {
  if (!hasChanges(changes)) return t('documentEdit.summary.none');
  const parts: string[] = [];
  if (changes.fields.length > 0) parts.push(t('documentEdit.summary.document'));
  if (changes.editedNotes.length > 0)
    parts.push(t('documentEdit.summary.edited', { count: changes.editedNotes.length }));
  if (changes.added > 0) parts.push(t('documentEdit.summary.added', { count: changes.added }));
  if (changes.deleted > 0)
    parts.push(t('documentEdit.summary.deleted', { count: changes.deleted }));
  if (changes.reordered) parts.push(t('documentEdit.summary.reordered'));
  return parts.join(' · ');
}

/** What one side changed, named: "Descrizione, Nota "Storia", ordine". */
function changeNames(changes: EditChanges, t: Translate): string {
  const names = [
    ...changes.fields.map((field) => t(`documentEdit.fields.${field}`)),
    ...changes.editedNotes.map((title) => t('documentEdit.noteNamed', { title })),
  ];
  if (changes.added > 0) names.push(t('documentEdit.summary.added', { count: changes.added }));
  if (changes.deleted > 0)
    names.push(t('documentEdit.summary.deleted', { count: changes.deleted }));
  if (changes.reordered) names.push(t('documentEdit.summary.reordered'));
  return names.length > 0 ? names.join(', ') : t('documentEdit.summary.none');
}

function conflictNames(conflicts: EditConflict[], t: Translate): string[] {
  return conflicts.map((conflict) =>
    conflict.kind === 'field'
      ? t(`documentEdit.fields.${conflict.field}`)
      : t('documentEdit.noteNamed', { title: conflict.title }),
  );
}

/**
 * Q6: someone saved the Document while the form was open. Says who and
 * when (the latest revision), what each side changed, and offers to copy
 * the form's text, to reapply the edits on top, or to go back to the form.
 */
function ConflictModal({
  roomId,
  documentId,
  members,
  others,
  mine,
  onCopy,
  onReapply,
  onClose,
}: {
  roomId: string;
  documentId: string;
  members: Member[];
  others: EditChanges;
  mine: EditChanges;
  onCopy: () => void;
  onReapply: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const versions = useVersions(roomId, documentId, true);
  const latest = versions.data?.[0];
  const who = latest ? displayNameFor(members, latest.editedBy) : t('documentEdit.someone');
  return (
    <Modal opened onClose={onClose} title={t('documentEdit.conflictTitle')} centered size="lg">
      <Stack gap="sm">
        <Text size="sm">
          {latest
            ? t('documentEdit.conflictBody', { name: who, time: formatAbsoluteTime(latest.updatedAt) })
            : t('documentEdit.conflictBodyUnknown')}
        </Text>
        <List size="sm" spacing={4}>
          <List.Item>{t('documentEdit.theyChanged', { name: who, list: changeNames(others, t) })}</List.Item>
          <List.Item>{t('documentEdit.youChanged', { list: changeNames(mine, t) })}</List.Item>
        </List>
        <Text size="xs" c="dimmed">
          {t('documentEdit.reapplyHint', { name: who })}
        </Text>
        <Group justify="flex-end" gap="xs">
          <Button variant="subtle" color="gray" onClick={onClose}>
            {t('documentEdit.backToForm')}
          </Button>
          <Button variant="default" onClick={onCopy}>
            {t('documentEdit.copyMine')}
          </Button>
          <Button onClick={onReapply}>{t('documentEdit.reapply')}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
