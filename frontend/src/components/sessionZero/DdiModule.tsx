import { TrailLink } from '../TrailLink';
import { Alert, Badge, Box, Button, Group, Paper, Select, Skeleton, Stack, Text } from '@mantine/core';
import { CheckIcon, FileTextIcon, WarningIcon } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { MarkdownText } from '../mentions/MarkdownText';
import { documentsQueryKey, useDocument, useDocuments } from '../../hooks/useDocuments';
import { currentLanguage } from '../../i18n';
import { boardWrites } from '../../lib/sessionZero';
import type { DdiStep, SessionZeroModule } from '../../types/sessionZero';
import { useBoard } from './boardContext';
import { EmptyStep, SettingRow, StepFinish, StepFrame } from './StepFrame';
import { TableStrip, type StripEntry } from './TableStrip';
import { useTouchClearable } from './touchClearable';

/**
 * A DDI step (spec 47 Decisions 8 and 8a, layout ticket #476): one Document
 * of the Room, read here by every member who sees it. The Master picks it or
 * makes it from the template in the settings and follows who accepted it in
 * the table strip; each Player accepts it at the end, again once it changed.
 */
export function DdiBoard({ roomId }: { roomId: string }) {
  const { t } = useTranslation();
  const { board, module, writable } = useBoard();
  const step = module?.ddi;
  if (!module || !step) return null;
  const open = board.rounds.find((round) => round.id === board.roundId)?.closedAt === null;
  const editable = open && writable;
  return (
    <Box component="section" aria-label={t('sessionZero.modules.kinds.ddi')} className="sz-ddi">
      {board.canManage ? (
        <MasterDdi roomId={roomId} module={module} step={step} editable={editable} />
      ) : (
        <PlayerDdi roomId={roomId} module={module} step={step} editable={editable} writable={writable} />
      )}
    </Box>
  );
}

interface StepProps {
  roomId: string;
  module: SessionZeroModule;
  step: DdiStep;
  editable: boolean;
}

/** The Document select and "From the template": in the settings, or in the empty box while there is no DDI (design 08). */
function DdiControls({ roomId, module, step, editable }: StepProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { act, busy } = useBoard();
  const documents = useDocuments(roomId, editable);
  const options = (documents.data ?? []).map((document) => ({ value: document.id, label: document.name }));
  const touchClear = useTouchClearable();
  const select = (labelProps: Record<string, string>) => (
    <Select
      {...labelProps}
      {...touchClear(step.documentId)}
      w={240}
      maw="100%"
      placeholder={t('sessionZero.ddi.pick')}
      searchable
      clearable
      data={options}
      value={step.documentId}
      disabled={busy}
      onChange={(value) => act(boardWrites.setDdiDocument(module.id, value))}
    />
  );
  const template = (
    <Button
      size="compact-sm"
      variant="default"
      disabled={busy}
      onClick={() =>
        act(boardWrites.createDdiFromTemplate(module.id), () =>
          queryClient.invalidateQueries({ queryKey: documentsQueryKey(roomId) }),
        )
      }
    >
      {t('sessionZero.ddi.fromTemplate')}
    </Button>
  );
  if (!step.documentId) {
    return (
      <Group gap="xs" align="center">
        {select({ 'aria-label': t('sessionZero.ddi.document') })}
        {template}
      </Group>
    );
  }
  return (
    <Stack gap={0}>
      <SettingRow
        label={t('sessionZero.ddi.document')}
        description={t('sessionZero.ddi.documentHint')}
        control={({ labelId, descriptionId }) => select({ 'aria-labelledby': labelId, 'aria-describedby': descriptionId })}
      />
      <SettingRow label={t('sessionZero.ddi.templateLabel')} description={t('sessionZero.ddi.templateHint')} control={() => template} />
    </Stack>
  );
}

/** When the DDI last changed, as "18 dicembre" in the viewer's language. */
function changedOn(changedAt: string): string {
  return new Intl.DateTimeFormat(currentLanguage(), { day: 'numeric', month: 'long' }).format(new Date(changedAt));
}

/** The Master's side: the settings, the acceptances as the table strip, the Document. */
function MasterDdi({ roomId, module, step, editable }: StepProps) {
  const { t } = useTranslation();
  const { members } = useBoard();
  const title = t('sessionZero.ddi.title');
  if (!step.documentId) {
    return (
      <StepFrame title={title}>
        <EmptyStep title={t('sessionZero.ddi.emptyTitle')} body={t('sessionZero.ddi.emptyBody')}>
          {editable && <DdiControls roomId={roomId} module={module} step={step} editable={editable} />}
        </EmptyStep>
      </StepFrame>
    );
  }
  const entries: StripEntry[] = members
    .filter((member) => member.role === 'player')
    .map((player) => {
      const acceptance = step.acceptances.find((candidate) => candidate.userId === player.userId);
      if (!acceptance) return { userId: player.userId, state: 'pending', badge: t('sessionZero.ddi.notYet') };
      return acceptance.outdated
        ? {
            userId: player.userId,
            state: 'again',
            badge: t('sessionZero.ddi.outdated'),
            detail: step.changedAt ? t('sessionZero.ddi.outdatedDetail', { date: changedOn(step.changedAt) }) : undefined,
          }
        : { userId: player.userId, state: 'done', badge: t('sessionZero.ddi.accepted') };
    });
  const done = entries.filter((entry) => entry.state === 'done').length;
  return (
    <StepFrame
      title={title}
      settings={editable ? <DdiControls roomId={roomId} module={module} step={step} editable={editable} /> : undefined}
      strip={
        <TableStrip
          label={t('sessionZero.ddi.progress', { count: done, total: entries.length })}
          done={done}
          total={entries.length}
          entries={entries}
        />
      }
    >
      <DdiDocument roomId={roomId} documentId={step.documentId} />
    </StepFrame>
  );
}

/**
 * A Player's side: the DDI when they see it, a yellow alert when it changed
 * after they accepted, a green "Accettata" on top once they did, and at the
 * end "I have read and accept" (a fixed bar on a phone).
 */
function PlayerDdi({ roomId, module, step, editable, writable }: StepProps & { writable: boolean }) {
  const { t } = useTranslation();
  const { act, busy } = useBoard();
  const title = t('sessionZero.ddi.title');
  if (step.documentHidden || !step.documentId) {
    return (
      <StepFrame title={title}>
        <EmptyStep title={step.documentHidden ? t('sessionZero.ddi.hidden') : t('sessionZero.ddi.nonePlayer')} />
      </StepFrame>
    );
  }
  const mine = step.acceptances.find((acceptance) => acceptance.mine);
  const accepted = Boolean(mine && !mine.outdated);
  // A "View as" preview shows the button as the Player would, without acting (ticket #476, design 08).
  const showAccept = step.canAccept && (editable || !writable);
  return (
    <StepFrame
      title={title}
      actions={
        accepted && (
          <Badge variant="light" color="green" leftSection={<CheckIcon size={12} aria-hidden="true" />}>
            {t('sessionZero.ddi.acceptedBadge')}
          </Badge>
        )
      }
    >
      {mine?.outdated && (
        <Alert color="yellow" variant="light">
          {t('sessionZero.ddi.changed')}
        </Alert>
      )}
      <DdiDocument roomId={roomId} documentId={step.documentId} />
      {showAccept ? (
        <StepFinish
          title={t('sessionZero.ddi.readAll')}
          hint={t('sessionZero.ddi.readAllHint')}
          action={
            <Button size="lg" disabled={busy || !editable} onClick={() => act(boardWrites.acceptDdi(module.id, true))}>
              {t('sessionZero.ddi.accept')}
            </Button>
          }
        />
      ) : (
        accepted && (
          <StepFinish
            done
            title={t('sessionZero.ddi.youAcceptedVersion')}
            action={
              editable && (
                <Button
                  size="compact-sm"
                  variant="subtle"
                  color="gray"
                  disabled={busy}
                  onClick={() => act(boardWrites.acceptDdi(module.id, false))}
                >
                  {t('sessionZero.ddi.withdraw')}
                </Button>
              )
            }
          />
        )
      )}
    </StepFrame>
  );
}

/** The DDI's Document, read-only: its description and the Notes the viewer sees, its name when it isn't the step's. */
function DdiDocument({ roomId, documentId }: { roomId: string; documentId: string }) {
  const { t } = useTranslation();
  const document = useDocument(roomId, documentId, true);
  if (document.isPending) {
    return (
      <Stack gap="sm" aria-busy="true">
        <Skeleton height={28} width="50%" />
        <Skeleton height={120} />
      </Stack>
    );
  }
  if (document.isError) {
    return (
      <Alert color="danger" variant="light" icon={<WarningIcon size={16} aria-hidden="true" />}>
        <Group gap="xs">
          <Text size="sm">{t('sessionZero.ddi.loadError')}</Text>
          <Button size="compact-sm" variant="subtle" color="danger" onClick={() => document.refetch()}>
            {t('sessionZero.ddi.retry')}
          </Button>
        </Group>
      </Alert>
    );
  }
  const { name, description, notes } = document.data;
  // The step heading is the title (QA #482): the card names the Document only when it is called otherwise.
  const otherName = name.trim().toLocaleLowerCase() !== t('sessionZero.ddi.title').trim().toLocaleLowerCase();
  return (
    <Paper withBorder radius="md" p="md" className="sz-ddi-document">
      <Stack gap="sm">
        <Group justify={otherName ? 'space-between' : 'flex-end'} wrap="nowrap" align="center">
          {otherName && (
            <Text size="xs" c="dimmed" truncate className="sz-ddi-name">
              {name}
            </Text>
          )}
          <Button
            component={TrailLink}
            to={`/rooms/${roomId}/documents/${documentId}`}
            size="compact-sm"
            variant="light"
            leftSection={<FileTextIcon size={14} aria-hidden="true" />}
            style={{ flexShrink: 0 }}
          >
            {t('sessionZero.ddi.open')}
          </Button>
        </Group>
        {description && <MarkdownText text={description} style={{ overflowWrap: 'anywhere' }} />}
        {notes.map((note) => (
          <Box key={note.id}>
            <Text fw={600}>{note.title}</Text>
            <MarkdownText text={note.description} style={{ overflowWrap: 'anywhere' }} />
          </Box>
        ))}
      </Stack>
    </Paper>
  );
}
