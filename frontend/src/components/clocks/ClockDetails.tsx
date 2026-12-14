import type { ReactNode } from 'react';
import { Anchor, Badge, Box, Button, Drawer, Group, Stack, Text, Title } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  ClockCounterClockwiseIcon,
  EyeSlashIcon,
  PencilSimpleIcon,
  StackPlusIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { clockSteps, isMarkable, isUnmarkable, stateLabel } from '../../lib/clocks';
import { useBackState } from '../../lib/backNav';
import type { Clock, ClockGroup, ClockLabel, MarkKind, MarkPolicy } from '../../types/clock';
import { ActionsMenu } from '../ActionsMenu';
import { MarkdownText } from '../mentions/MarkdownText';
import { ClockFace } from './ClockFace';
import { ClockLabelBadges, MarkButtons, type ClockCardActions } from './ClockCard';
import { ClockStepList } from './ClockStepList';

/**
 * A clock's details (#452, design option A): a right-side panel, a bottom
 * sheet on a phone, with everything written on the clock. Its face with − /
 * + / "Segna con"; the description as Markdown (D-50); the steps with the
 * reached ones marked (AC2); for the Master only, the consequence, marked as
 * hidden from Players (AC4, Decision 14: the API leaves it out for them and
 * under View as, and the panel shows it only to a Master too, AC5); then the
 * group, outcome, closing condition, Document, who marks and who sees it.
 * A section with nothing in it is left out (AC6). The page passes the clock
 * from its live list, so a mark from anyone updates the panel too (AC3).
 */
export function ClockDetails({
  roomId,
  clock,
  group,
  kinds,
  labels,
  isMaster,
  roomMarkPolicy,
  waitingFor = null,
  glowing = false,
  actions,
  onClose,
}: {
  roomId: string;
  /** The clock shown; null closes the panel. */
  clock: Clock | null;
  /** The group holding it, if any. */
  group: ClockGroup | null;
  kinds: MarkKind[];
  labels: ClockLabel[];
  isMaster: boolean;
  /** The Room's rule, for "Regola della Stanza (…)". */
  roomMarkPolicy: MarkPolicy;
  waitingFor?: Clock | null;
  glowing?: boolean;
  actions: ClockCardActions;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false });
  return (
    <Drawer.Root
      opened={clock !== null}
      onClose={onClose}
      position={phone ? 'bottom' : 'right'}
      size={phone ? '92dvh' : 440}
    >
      <Drawer.Overlay />
      <Drawer.Content>
        {clock && (
          <>
            <Drawer.Header className="clock-details-header">
              <DetailsTitle clock={clock} group={group} />
              <Drawer.CloseButton aria-label={t('common.close')} />
            </Drawer.Header>
            <Drawer.Body>
              <DetailsBody
                roomId={roomId}
                clock={clock}
                group={group}
                kinds={kinds}
                labels={labels}
                isMaster={isMaster}
                roomMarkPolicy={roomMarkPolicy}
                waitingFor={waitingFor}
                glowing={glowing}
                phone={phone}
                actions={actions}
              />
            </Drawer.Body>
          </>
        )}
      </Drawer.Content>
    </Drawer.Root>
  );
}

/** The panel's title: the group (or "Fuori dai gruppi") as a kicker, the name, the state and decisive badges. */
function DetailsTitle({ clock, group }: { clock: Clock; group: ClockGroup | null }) {
  const { t } = useTranslation();
  return (
    <Stack gap={4} style={{ minWidth: 0 }}>
      <Text size="xs" c="dimmed">
        {group ? group.name : t('clocks.outsideGroups')}
      </Text>
      <Drawer.Title fz="h3" fw={600} style={{ fontFamily: 'var(--font-display)' }}>
        {clock.name}
      </Drawer.Title>
      <Group gap={6}>
        <Badge size="sm" variant="light" color={clock.state === 'closed' ? 'green' : 'gray'} tt="none">
          {stateLabel(clock)}
        </Badge>
        {clock.decisiveLabel && (
          <Badge size="sm" variant="outline" color="gray" tt="none">
            {t('clocks.card.decisive', { label: clock.decisiveLabel })}
          </Badge>
        )}
      </Group>
    </Stack>
  );
}

function DetailsBody({
  roomId,
  clock,
  group,
  kinds,
  labels,
  isMaster,
  roomMarkPolicy,
  waitingFor,
  glowing,
  phone,
  actions,
}: {
  roomId: string;
  clock: Clock;
  group: ClockGroup | null;
  kinds: MarkKind[];
  labels: ClockLabel[];
  isMaster: boolean;
  roomMarkPolicy: MarkPolicy;
  waitingFor: Clock | null;
  glowing: boolean;
  /** A smaller face on a phone, so it fits beside its controls (QA #455). */
  phone: boolean;
  actions: ClockCardActions;
}) {
  const { t } = useTranslation();
  const backState = useBackState();
  const steps = clockSteps(clock);
  const markable = isMarkable(clock);
  const unmarkable = isUnmarkable(clock);
  const description = clock.description.trim();
  // AC5: the API already leaves the consequence out for a Player and under View as.
  const consequence = isMaster ? clock.consequence?.trim() : undefined;
  const manage = clock.canManage;
  const reached = steps.filter((step) => step.reached).length;

  return (
    <Stack gap="lg">
      {/* QA #455: the face beside its controls, on a phone too (a smaller face). */}
      <Group gap="md" wrap="nowrap" align="center">
        <ClockFace
          clock={clock}
          kinds={kinds}
          size={phone ? 'md' : 'lg'}
          glowing={glowing}
          onMark={markable || unmarkable ? (delta) => actions.onMark(clock, delta) : undefined}
        />
        <Stack gap="xs" style={{ flex: 1, minWidth: 0 }}>
          <Text fz="xl" ff="monospace">
            {t('clocks.details.progress', { filled: clock.filled, segments: clock.segments })}
          </Text>
          <MarkButtons clock={clock} kinds={kinds} isMaster={isMaster} onMark={actions.onMark} labelled />
          {markable && (
            <Text size="xs" c="dimmed">
              {t('clocks.details.wedgeHint')}
            </Text>
          )}
          {clock.locked && waitingFor && (
            <Text size="xs" c="dimmed">
              {t('clocks.card.unlocksWhen', { name: waitingFor.name })}
            </Text>
          )}
          {clock.labelIds.length > 0 && (
            <Group gap={4}>
              <ClockLabelBadges clock={clock} labels={labels} />
            </Group>
          )}
        </Stack>
      </Group>

      {isMaster && !description && steps.length === 0 && !consequence && (
        <Text size="sm" c="dimmed">
          {t('clocks.details.nothingWritten')}
        </Text>
      )}

      {description && (
        <DetailsSection title={t('common.description')}>
          <MarkdownText text={clock.description} />
        </DetailsSection>
      )}

      {steps.length > 0 && (
        <DetailsSection
          title={t('clocks.details.steps')}
          badge={t('clocks.details.stepsCount', { filled: reached, total: steps.length })}
        >
          <ClockStepList steps={steps} color={clock.color} />
        </DetailsSection>
      )}

      {consequence && (
        <Box className="clock-details-consequence" component="section" aria-label={t('clocks.dialog.consequence')}>
          <Group gap={6} wrap="nowrap" mb={2}>
            <EyeSlashIcon size={16} aria-hidden="true" />
            <Text size="sm" fw={600}>
              {t('clocks.dialog.consequence')}
            </Text>
          </Group>
          <Text size="xs" c="dimmed" mb="xs">
            {t('clocks.details.masterOnly')}
          </Text>
          <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
            {consequence}
          </Text>
        </Box>
      )}

      <DetailsSection title={t('clocks.details.info')}>
        <Box component="dl" className="clock-details-info">
          {group && (
            <InfoRow term={t('clocks.details.group')}>
              <Group gap={6} component="span">
                {group.name}
                <Badge size="xs" variant="outline" color="gray" tt="none">
                  {t(`clocks.groupMode.${group.mode}`)}
                </Badge>
              </Group>
            </InfoRow>
          )}
          {clock.decisiveLabel && <InfoRow term={t('clocks.details.outcome')}>{clock.decisiveLabel}</InfoRow>}
          {clock.closingCondition && (
            <InfoRow term={t('clocks.details.closesWhen')}>{clock.closingCondition}</InfoRow>
          )}
          {clock.document && (
            <InfoRow term={t('clocks.details.document')}>
              <Anchor component={Link} to={`/rooms/${roomId}/documents/${clock.document.id}`} state={backState} size="sm">
                {clock.document.name}
              </Anchor>
            </InfoRow>
          )}
          <InfoRow term={t('clocks.dialog.markPolicy')}>
            {clock.markPolicy
              ? t(`clocks.markPolicy.${clock.markPolicy}`)
              : t('clocks.dialog.markPolicyRoom', { rule: t(`clocks.markPolicy.${roomMarkPolicy}`) })}
          </InfoRow>
          <InfoRow term={t('clocks.details.whoSees')}>{t(`visibility.level.${clock.visibility}`)}</InfoRow>
        </Box>
      </DetailsSection>

      <Group gap="xs" className="clock-details-footer">
        {actions.onHistory && (
          <Button
            variant="default"
            size="compact-sm"
            leftSection={<ClockCounterClockwiseIcon size={16} aria-hidden="true" />}
            onClick={() => actions.onHistory?.(clock)}
          >
            {t('clocks.card.history')}
          </Button>
        )}
        {manage && actions.onEdit && (
          <Button
            variant="default"
            size="compact-sm"
            leftSection={<PencilSimpleIcon size={16} aria-hidden="true" />}
            onClick={() => actions.onEdit?.(clock)}
          >
            {t('common.edit')}
          </Button>
        )}
        <Box ml="auto">
          <ActionsMenu
            aria-label={t('clocks.details.actions', { name: clock.name })}
            groups={[
              {
                key: 'marks',
                items: [
                  {
                    key: 'markMany',
                    label: t('clocks.card.markMany'),
                    icon: <StackPlusIcon size={16} />,
                    onClick: () => actions.onMarkMany?.(clock),
                    hidden: !markable || !actions.onMarkMany,
                  },
                ],
              },
              {
                key: 'manage',
                items: [
                  {
                    key: 'archive',
                    label: clock.archived ? t('clocks.card.restore') : t('clocks.card.archive'),
                    icon: clock.archived ? <ArrowCounterClockwiseIcon size={16} /> : <ArchiveIcon size={16} />,
                    onClick: () => actions.onArchive?.(clock, !clock.archived),
                    hidden: !manage || !actions.onArchive || clock.state === 'proposed',
                  },
                  {
                    key: 'delete',
                    label: t('common.delete'),
                    icon: <TrashIcon size={16} />,
                    onClick: () => actions.onDelete?.(clock),
                    danger: true,
                    hidden: !manage || !actions.onDelete,
                  },
                ],
              },
            ]}
          />
        </Box>
      </Group>
    </Stack>
  );
}

/** A titled part of the panel, with an optional count badge. */
function DetailsSection({ title, badge, children }: { title: string; badge?: string; children: ReactNode }) {
  return (
    <Stack gap="xs" component="section">
      <Group gap="xs">
        <Title order={3} fz="h5" style={{ fontFamily: 'var(--font-display)' }}>
          {title}
        </Title>
        {badge && (
          <Badge size="sm" variant="light" color="gray" tt="none">
            {badge}
          </Badge>
        )}
      </Group>
      {children}
    </Stack>
  );
}

/** One line of "Informazioni": a dimmed term and its value. */
function InfoRow({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <Text component="dt" size="sm" c="dimmed">
        {term}
      </Text>
      <Text component="dd" size="sm" m={0}>
        {children}
      </Text>
    </>
  );
}
