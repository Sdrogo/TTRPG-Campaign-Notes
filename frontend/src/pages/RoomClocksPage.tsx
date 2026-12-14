import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Collapse,
  Group,
  Modal,
  Stack,
  Text,
  Title,
  UnstyledButton,
} from '@mantine/core';
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  CaretRightIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  SquaresFourIcon,
  TimerIcon,
  WarningIcon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../hooks/useSession';
import { useRoom } from '../hooks/useRooms';
import { useMembers } from '../hooks/useMembers';
import { useDocuments } from '../hooks/useDocuments';
import { useReadOnly } from '../hooks/useViewAs';
import {
  useArchiveClock,
  useArchiveGroup,
  useClockGroups,
  useClockRules,
  useClocks,
  useCreateClock,
  useDeleteClock,
  useDeleteGroup,
  useEndGroup,
  useOpenClock,
  useRevealClock,
  useSaveGroup,
  useUpdateClock,
} from '../hooks/useClocks';
import { useClockEvents } from '../hooks/useClockEvents';
import { useClockMarker } from '../hooks/useClockMarker';
import { canCreateClocks, clockGroup, emptySettings, groupClocks, groupPrompt, splitClocks, waitingFor } from '../lib/clocks';
import { notifyError } from '../lib/notify';
import { userDisplayName } from '../lib/members';
import { FullPageLoader, SectionLoader, SignInRequired } from '../components/PageState';
import { PageLayout } from '../components/PageLayout';
import { PageHeading } from '../components/PageHeading';
import { ActionsMenu } from '../components/ActionsMenu';
import { useBackState } from '../lib/backNav';
import { EmptyState } from '../components/EmptyState';
import { ClockCard, ClockMiniCard, MarkKindLegend, type ClockCardActions } from '../components/clocks/ClockCard';
import { ClockDetails } from '../components/clocks/ClockDetails';
import { ClockFace } from '../components/clocks/ClockFace';
import { ClockDialog } from '../components/clocks/ClockDialog';
import { ClockRulesDialog } from '../components/clocks/ClockRulesDialog';
import { ClockHistoryModal } from '../components/clocks/ClockHistoryModal';
import { MarkDialog } from '../components/clocks/MarkDialog';
import { ClockGroupBand, type GroupBandActions } from '../components/clocks/ClockGroupBand';
import { ClockGroupDialog, type GroupDraft } from '../components/clocks/ClockGroupDialog';
import type { Clock, ClockFormValues, ClockGroup, MarkKind } from '../types/clock';

/**
 * `/rooms/:roomId/clocks` (spec 61 Decision 17, laid out by #452): the Room's
 * clocks the viewer sees, in distinct areas, each absent when empty: "Da
 * approvare" (a Player reads their proposals), "Gruppi" (a band each, with
 * what its mode does), "Fuori dai gruppi", then "Conclusi" with the folded
 * "Chiusi e non avvenuti" and "Archiviati". A clock's details open in a side
 * panel. "Nuovo clock" (or "Proponi un clock") and, for the Master, "Nuovo
 * gruppo" and "Regole". Marks are live (Decision 22).
 */
export function RoomClocksPage() {
  const { t } = useTranslation();
  const { roomId } = useParams<{ roomId: string }>();
  const { session, loading } = useSession();

  if (!roomId) return null;
  if (loading) return <FullPageLoader />;
  if (!session) return <SignInRequired>{t('clocks.signInRequired')}</SignInRequired>;
  return <RoomClocksContent roomId={roomId} currentUserId={session.user.id} />;
}

/** Which dialog is open over the page. */
type Dialog =
  | { kind: 'create' }
  | { kind: 'edit'; clock: Clock }
  | { kind: 'rules' }
  | { kind: 'mark'; clock: Clock }
  | { kind: 'history'; clock: Clock }
  | { kind: 'delete'; clock: Clock }
  | { kind: 'group'; draft: GroupDraft }
  | { kind: 'deleteGroup'; group: ClockGroup }
  | null;

function RoomClocksContent({ roomId, currentUserId }: { roomId: string; currentUserId: string }) {
  const { t } = useTranslation();
  const room = useRoom(roomId, true);
  const backState = useBackState();
  const members = useMembers(roomId, true);
  const clocks = useClocks(roomId);
  const rules = useClockRules(roomId);
  const groups = useClockGroups(roomId);
  const documents = useDocuments(roomId, true);
  const readOnly = useReadOnly();
  const glowing = useClockEvents(roomId, clocks.data, currentUserId);
  const marker = useClockMarker(roomId);
  const createClock = useCreateClock(roomId);
  const updateClock = useUpdateClock(roomId);
  const archiveClock = useArchiveClock(roomId);
  const deleteClock = useDeleteClock(roomId);
  const openClock = useOpenClock(roomId);
  const saveGroup = useSaveGroup(roomId);
  const archiveGroup = useArchiveGroup(roomId);
  const deleteGroup = useDeleteGroup(roomId);
  const endGroup = useEndGroup(roomId);
  const revealClock = useRevealClock(roomId);
  const [dialog, setDialog] = useState<Dialog>(null);
  // The clock whose details are open (#452); read from the live list, so marks show at once (AC3).
  const [detailsId, setDetailsId] = useState<string | null>(null);
  // Prompts the Master put off ("Non ancora"), until the group's state changes.
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());

  const me = members.data?.find((member) => member.userId === currentUserId);
  const isMaster = me?.role === 'master' && !readOnly;
  const kinds = rules.data?.markKinds ?? [];
  const labels = rules.data?.labels ?? [];
  const canCreate =
    !readOnly &&
    me !== undefined &&
    rules.data !== undefined &&
    canCreateClocks(rules.data, me.role === 'master', room.data?.playersCanCreateDocuments === true);
  const proposing = !isMaster && rules.data?.openPolicy === 'propose';
  const close = () => setDialog(null);
  // A dialog opened from the details panel takes its place.
  const open = (next: Dialog) => {
    setDetailsId(null);
    setDialog(next);
  };
  const openDetails = (clock: Clock) => setDetailsId(clock.id);

  const actions: ClockCardActions = readOnly
    ? { onMark: () => undefined, onDetails: openDetails }
    : {
        onMark: (clock, delta, kindId) => marker.mark(clock, { delta, kindId }),
        onMarkMany: (clock) => open({ kind: 'mark', clock }),
        onHistory: (clock) => open({ kind: 'history', clock }),
        onEdit: (clock) => open({ kind: 'edit', clock }),
        onArchive: (clock, archived) =>
          archiveClock.mutate({ clockId: clock.id, archived }, { onError: notifyError }),
        onDelete: (clock) => open({ kind: 'delete', clock }),
        onDetails: openDetails,
      };

  const all = clocks.data ?? [];
  const groupList = groups.data ?? [];
  const lists = splitClocks(all);
  const grouped = new Set(groupList.flatMap((group) => group.clockIds));
  const loose = lists.open.filter((clock) => !grouped.has(clock.id));
  // A group shows its clocks in play; one whose clocks are all archived goes
  // under "Archiviati", whole; an empty one only to the Master, to fill it.
  const bands = groupList.map((group) => {
    const members = group.clockIds.flatMap((id) => all.filter((clock) => clock.id === id));
    const live = groupClocks(group, all);
    return { group, live, members, archived: live.length === 0 && members.length > 0 };
  });
  const liveBands = bands.filter(({ live, members }) => live.length > 0 || (members.length === 0 && isMaster));
  const archivedGroups = bands.filter((band) => band.archived);
  const inArchivedGroup = new Set(archivedGroups.flatMap((band) => band.members.map((clock) => clock.id)));
  const archivedLoose = lists.archived.filter((clock) => !inArchivedGroup.has(clock.id));
  const details = all.find((clock) => clock.id === detailsId) ?? null;
  const promptKey = (group: ClockGroup) => `${group.id}:${group.pendingIds.join(',')}:${group.revision}`;
  const groupActions: GroupBandActions | undefined = isMaster
    ? {
        onEdit: (group) =>
          setDialog({
            kind: 'group',
            draft: {
              groupId: group.id,
              name: group.name,
              mode: group.mode,
              items: groupClocks(group, all).map((clock) => ({
                clockId: clock.id,
                decisiveLabel: clock.decisiveLabel,
              })),
            },
          }),
        onNewTurn: (group) =>
          setDialog({ kind: 'group', draft: { groupId: null, name: group.name, mode: 'turn', items: [] } }),
        onArchive: (group, archived) =>
          archiveGroup.mutate({ groupId: group.id, archived }, { onError: notifyError }),
        onDelete: (group) => setDialog({ kind: 'deleteGroup', group }),
        onEnd: (group) => endGroup.mutate(group.id, { onError: notifyError }),
        onReveal: (clock) =>
          revealClock.mutate({ clockId: clock.id, visibility: 'room' }, { onError: notifyError }),
        onDismiss: (group) => setDismissed((keys) => new Set(keys).add(promptKey(group))),
        pending: endGroup.isPending || revealClock.isPending,
      }
    : undefined;
  const card = (clock: Clock) => (
    <ClockCard
      key={clock.id}
      clock={clock}
      kinds={kinds}
      labels={labels}
      isMaster={isMaster}
      glowing={glowing.has(clock.id)}
      waitingFor={waitingFor(clock, groupList, all)}
      actions={actions}
    />
  );
  const mini = (clock: Clock) => <ClockMiniCard key={clock.id} clock={clock} kinds={kinds} onOpen={openDetails} />;
  const band = ({ group, live, members, archived }: (typeof bands)[number]) => (
    <ClockGroupBand
      key={group.id}
      group={group}
      clocks={all}
      archived={archived}
      prompt={dismissed.has(promptKey(group)) ? null : groupPrompt(group, all)}
      actions={groupActions}
    >
      {archived ? (
        <Group gap="xs">{members.map(mini)}</Group>
      ) : live.length > 0 ? (
        <Box className="clock-grid">{live.map(card)}</Box>
      ) : (
        <Text size="sm" c="dimmed">
          {t('clocks.groups.empty')}
        </Text>
      )}
    </ClockGroupBand>
  );
  const proposalsTitle = isMaster
    ? t('clocks.areas.toApprove')
    : lists.proposed.every((clock) => clock.createdBy === currentUserId)
      ? t('clocks.areas.yourProposals')
      : t('clocks.areas.proposals');
  const finishedCount = lists.finished.length + lists.archived.length;

  return (
    <PageLayout
      backTo={`/rooms/${roomId}`}
      backLabel={t('roomLanding.home')}
      roomId={roomId}
      showIndex
      index={{ current: 'page_clocks' }}
    >
      <PageHeading
        data-tour="clocks"
        crumbs={room.data && [{ label: room.data.name, to: `/rooms/${roomId}` }]}
        title={t('clocks.title')}
        description={t('clocks.description')}
        actions={
          <>
            {canCreate && (
              <Button leftSection={<PlusIcon size={18} />} onClick={() => setDialog({ kind: 'create' })}>
                {proposing ? t('clocks.propose') : t('clocks.create')}
              </Button>
            )}
            {isMaster && (
              <Button
                variant="default"
                leftSection={<SquaresFourIcon size={18} />}
                onClick={() => setDialog({ kind: 'group', draft: { groupId: null, name: '', mode: 'free', items: [] } })}
              >
                {t('clocks.groups.create')}
              </Button>
            )}
            {isMaster && rules.data && (
              <Button
                variant="default"
                leftSection={<SlidersHorizontalIcon size={18} />}
                onClick={() => setDialog({ kind: 'rules' })}
              >
                {t('clocks.rules.button')}
              </Button>
            )}
            <ActionsMenu
              groups={[]}
              footer={{ label: t('common.allTools'), to: `/rooms/${roomId}/tools`, state: backState }}
            />
          </>
        }
      />
      <Stack gap="xl">
        <MarkKindLegend kinds={kinds} />
        {(clocks.isPending || rules.isPending) && <SectionLoader />}
        {clocks.isError && (
          <Alert color="danger" variant="light" icon={<WarningIcon size={18} />}>
            <Group justify="space-between" gap="sm">
              <Text size="sm">{t('clocks.loadError')}</Text>
              <Button
                variant="default"
                size="compact-sm"
                leftSection={<ArrowClockwiseIcon size={14} />}
                onClick={() => void clocks.refetch()}
              >
                {t('clocks.retry')}
              </Button>
            </Group>
          </Alert>
        )}
        {clocks.data?.length === 0 && (
          <EmptyState
            icon={<TimerIcon size={28} weight="duotone" />}
            action={
              canCreate && (
                <Button size="sm" leftSection={<PlusIcon size={16} />} onClick={() => setDialog({ kind: 'create' })}>
                  {proposing ? t('clocks.propose') : t('clocks.create')}
                </Button>
              )
            }
          >
            {t('clocks.empty')}
          </EmptyState>
        )}
        {lists.proposed.length > 0 && (
          <Area title={proposalsTitle} count={lists.proposed.length}>
            <Stack gap="xs">
              {lists.proposed.map((clock) => (
                <ProposalRow
                  key={clock.id}
                  clock={clock}
                  kinds={kinds}
                  proposer={userDisplayName(members.data?.find((m) => m.userId === clock.createdBy))}
                  isMaster={isMaster}
                  pending={openClock.isPending || deleteClock.isPending}
                  onOpen={() => openClock.mutate(clock.id, { onError: notifyError })}
                  onEdit={() => setDialog({ kind: 'edit', clock })}
                  onReject={() => deleteClock.mutate(clock.id, { onError: notifyError })}
                />
              ))}
            </Stack>
          </Area>
        )}
        {liveBands.length > 0 && (
          <Area title={t('clocks.areas.groups')} count={liveBands.length}>
            <Stack gap="md">{liveBands.map(band)}</Stack>
          </Area>
        )}
        {loose.length > 0 &&
          (liveBands.length > 0 ? (
            <Area title={t('clocks.outsideGroups')} count={loose.length}>
              <Box className="clock-grid">{loose.map(card)}</Box>
            </Area>
          ) : (
            <Box className="clock-grid">{loose.map(card)}</Box>
          ))}
        {finishedCount > 0 && (
          <Area title={t('clocks.areas.finished')}>
            <Card withBorder radius="md" p={0} className="clock-folds">
              {lists.finished.length > 0 && (
                <Folded title={t('clocks.lists.finished')} hint={t('clocks.lists.finishedHint')} count={lists.finished.length}>
                  <Box className="clock-grid">{lists.finished.map(card)}</Box>
                </Folded>
              )}
              {lists.archived.length > 0 && (
                <Folded title={t('clocks.lists.archived')} hint={t('clocks.lists.archivedHint')} count={lists.archived.length}>
                  <Stack gap="md">
                    {archivedGroups.map(band)}
                    {archivedLoose.length > 0 && <Group gap="xs">{archivedLoose.map(mini)}</Group>}
                  </Stack>
                </Folded>
              )}
            </Card>
          </Area>
        )}
      </Stack>

      {rules.data && (
        <ClockDetails
          roomId={roomId}
          clock={details}
          group={details && clockGroup(details.id, groupList)}
          kinds={kinds}
          labels={labels}
          isMaster={isMaster}
          roomMarkPolicy={rules.data.markPolicy}
          waitingFor={details && waitingFor(details, groupList, all)}
          glowing={details !== null && glowing.has(details.id)}
          actions={actions}
          onClose={() => setDetailsId(null)}
        />
      )}

      {rules.data && members.data && (dialog?.kind === 'create' || dialog?.kind === 'edit') && (
        <ClockDialog
          roomId={roomId}
          title={
            dialog.kind === 'edit'
              ? t('clocks.dialog.editTitle')
              : proposing
                ? t('clocks.propose')
                : t('clocks.create')
          }
          submitLabel={
            dialog.kind === 'edit'
              ? t('common.save')
              : proposing
                ? t('clocks.dialog.submitPropose')
                : t('clocks.dialog.submitCreate')
          }
          initialValues={dialog.kind === 'edit' ? formOf(dialog.clock) : newForm(room.data?.defaultVisibility)}
          rules={rules.data}
          isMaster={isMaster}
          isCreate={dialog.kind === 'create'}
          documents={documents.data ?? []}
          members={members.data}
          creatorId={dialog.kind === 'edit' ? dialog.clock.createdBy : currentUserId}
          submitting={createClock.isPending || updateClock.isPending}
          error={(dialog.kind === 'edit' ? updateClock.error : createClock.error)?.message ?? null}
          onClose={() => {
            createClock.reset();
            updateClock.reset();
            close();
          }}
          onSubmit={(values) =>
            dialog.kind === 'edit'
              ? updateClock.mutate({ clock: dialog.clock, values }, { onSuccess: close })
              : createClock.mutate(values, { onSuccess: close })
          }
        />
      )}
      {rules.data && dialog?.kind === 'rules' && (
        <ClockRulesDialog roomId={roomId} rules={rules.data} onClose={close} />
      )}
      {dialog?.kind === 'mark' && (
        <MarkDialog
          clock={dialog.clock}
          kinds={kinds}
          isMaster={isMaster}
          onClose={close}
          onSubmit={(input) => {
            marker.mark(dialog.clock, input);
            close();
          }}
        />
      )}
      {members.data && dialog?.kind === 'history' && (
        <ClockHistoryModal
          roomId={roomId}
          clock={dialog.clock}
          kinds={kinds}
          members={members.data}
          onClose={close}
        />
      )}
      {dialog?.kind === 'group' && (
        <ClockGroupDialog
          draft={dialog.draft}
          clocks={all.filter((clock) => clock.state !== 'proposed' && !clock.archived)}
          submitting={saveGroup.isPending}
          error={saveGroup.error?.message ?? null}
          onClose={() => {
            saveGroup.reset();
            close();
          }}
          onSubmit={(input) => saveGroup.mutate(input, { onSuccess: close })}
        />
      )}
      <Modal
        opened={dialog?.kind === 'deleteGroup'}
        onClose={close}
        title={t('clocks.groups.deleteTitle')}
        centered
      >
        {dialog?.kind === 'deleteGroup' && (
          <Stack gap="sm">
            <Text>{t('clocks.groups.deleteBody', { name: dialog.group.name })}</Text>
            <Group justify="flex-end">
              <Button variant="subtle" color="gray" onClick={close}>
                {t('common.cancel')}
              </Button>
              <Button
                color="danger"
                loading={deleteGroup.isPending}
                onClick={() =>
                  deleteGroup.mutate(dialog.group.id, { onError: notifyError, onSuccess: close })
                }
              >
                {t('common.delete')}
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
      <Modal
        opened={dialog?.kind === 'delete'}
        onClose={close}
        title={t('clocks.deleteTitle')}
        centered
      >
        {dialog?.kind === 'delete' && (
          <Stack gap="sm">
            <Text>{t('clocks.deleteBody', { name: dialog.clock.name })}</Text>
            <Group justify="flex-end">
              <Button variant="subtle" color="gray" onClick={close}>
                {t('common.cancel')}
              </Button>
              <Button
                color="danger"
                loading={deleteClock.isPending}
                onClick={() =>
                  deleteClock.mutate(dialog.clock.id, { onError: notifyError, onSuccess: close })
                }
              >
                {t('common.delete')}
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </PageLayout>
  );
}

/** A new clock's form: the "Vuoto" template, the Room's default visibility. */
function newForm(visibility: ClockFormValues['visibility'] | undefined): ClockFormValues {
  return {
    ...emptySettings(),
    name: '',
    documentId: null,
    visibility: visibility ?? 'room',
    selectiveUserIds: [],
  };
}

/** A clock's form, from the clock as loaded. */
function formOf(clock: Clock): ClockFormValues {
  return {
    description: clock.description,
    segments: clock.segments,
    color: clock.color,
    stageLabels: clock.stageLabels,
    closingCondition: clock.closingCondition,
    consequence: clock.consequence,
    forwardOnly: clock.forwardOnly,
    markPolicy: clock.markPolicy,
    labelIds: clock.labelIds,
    name: clock.name,
    documentId: clock.document?.id ?? null,
    visibility: clock.visibility,
    selectiveUserIds: clock.selectiveUserIds ?? [],
  };
}

/** One area of the page (#452 AC7): an `h2` with its count, then its clocks. */
function Area({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <Stack gap="sm" component="section" aria-label={title}>
      <Group gap="xs">
        <Title order={2} fz="h4" style={{ fontFamily: 'var(--font-display)' }}>
          {title}
        </Title>
        {count !== undefined && (
          <Badge size="sm" variant="light" color="gray">
            {count}
          </Badge>
        )}
      </Group>
      {children}
    </Stack>
  );
}

/** A folded row of "Conclusi" (Decision 17): its name, count and what it holds. */
function Folded({
  title,
  hint,
  count,
  children,
}: {
  title: string;
  hint: string;
  count: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Box className="clock-fold">
      <UnstyledButton onClick={() => setOpen((o) => !o)} aria-expanded={open} className="clock-fold-toggle">
        <Group gap={8} wrap="nowrap">
          {open ? <CaretDownIcon size={14} /> : <CaretRightIcon size={14} />}
          <Text size="sm" fw={600}>
            {title}
          </Text>
          <Badge size="sm" variant="light" color="gray">
            {count}
          </Badge>
          <Text size="xs" c="dimmed" ml="auto" visibleFrom="xs">
            {hint}
          </Text>
        </Group>
      </UnstyledButton>
      <Collapse expanded={open}>
        <Box p="md" pt={0}>
          {children}
        </Box>
      </Collapse>
    </Box>
  );
}

/**
 * A proposal (Decision 13): its empty face, who proposed it and its size;
 * the Master opens, edits or rejects it, a Player
 * reads that it waits for the Master.
 */
function ProposalRow({
  clock,
  kinds,
  proposer,
  isMaster,
  pending,
  onOpen,
  onEdit,
  onReject,
}: {
  clock: Clock;
  kinds: MarkKind[];
  proposer: string;
  isMaster: boolean;
  pending: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onReject: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Card withBorder radius="md" p="sm" className="clock-proposal">
      <Group justify="space-between" wrap="wrap" gap="sm">
        <Group gap="sm" wrap="nowrap" style={{ minWidth: 0, flex: '1 1 260px' }}>
          <ClockFace clock={clock} kinds={kinds} size="xs" />
          <Stack gap={0} style={{ minWidth: 0 }}>
            <Text fw={600} style={{ fontFamily: 'var(--font-display)' }}>
              {clock.name}
            </Text>
            <Text size="sm" c="dimmed" lineClamp={1}>
              {t('clocks.proposalDetail', { name: proposer, count: clock.segments })}
            </Text>
          </Stack>
        </Group>
        {isMaster ? (
          <Group gap="xs">
            <Button variant="subtle" color="gray" size="xs" disabled={pending} onClick={onReject}>
              {t('clocks.reject')}
            </Button>
            <Button variant="default" size="xs" disabled={pending} onClick={onEdit}>
              {t('clocks.editProposal')}
            </Button>
            <Button size="xs" loading={pending} onClick={onOpen}>
              {t('clocks.openProposal')}
            </Button>
          </Group>
        ) : (
          <Badge color="violet" variant="light" size="sm" tt="none">
            {t('clocks.waitingMaster')}
          </Badge>
        )}
      </Group>
    </Card>
  );
}
