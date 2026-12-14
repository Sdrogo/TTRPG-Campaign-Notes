import { Badge, Box, Button, Card, Group, Menu, Stack, Text, UnstyledButton } from '@mantine/core';
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  CaretDownIcon,
  ClockCounterClockwiseIcon,
  DotsThreeVerticalIcon,
  MinusIcon,
  PencilSimpleIcon,
  PlusIcon,
  SidebarSimpleIcon,
  StackPlusIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { colorValue } from '../../lib/maps';
import { cardLine, isMarkable, isUnmarkable, stateLabel, usableKinds } from '../../lib/clocks';
import type { Clock, ClockLabel, MarkKind } from '../../types/clock';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { MentionText } from '../mentions/MentionText';
import { ClockFace } from './ClockFace';

/** What a card's controls can ask its page to do; a missing one hides its control. */
export interface ClockCardActions {
  onMark: (clock: Clock, delta: number, kindId?: string | null) => void;
  onMarkMany?: (clock: Clock) => void;
  onHistory?: (clock: Clock) => void;
  onEdit?: (clock: Clock) => void;
  onArchive?: (clock: Clock, archived: boolean) => void;
  onDelete?: (clock: Clock) => void;
  /** Opens the clock's details panel (#452): from "Dettagli" and from its name. */
  onDetails?: (clock: Clock) => void;
}

/**
 * One clock (spec 61 Decision 24, redrawn by #452): its face on the left;
 * its name (two lines at most), "4/8", state, label and decisive badges, and
 * one line of content (the step reached, the next step, or the start of the
 * description); under a rule, − / + / the kind picker for who may mark it
 * (Decision 7, 8), or why a sequence clock waits, and "Dettagli". The ⋮
 * menu holds mark several, history, edit, archive and delete as rights allow.
 */
export function ClockCard({
  clock,
  kinds,
  labels,
  isMaster,
  glowing = false,
  size = 'md',
  waitingFor = null,
  actions,
}: {
  clock: Clock;
  kinds: MarkKind[];
  labels: ClockLabel[];
  isMaster: boolean;
  glowing?: boolean;
  /** `sm` in a Section's Clocks block, `md` on the Clocks page. */
  size?: 'sm' | 'md';
  /** The clock a locked sequence clock waits for (`waitingFor` in `lib/clocks`). */
  waitingFor?: Clock | null;
  actions: ClockCardActions;
}) {
  const { t } = useTranslation();
  const markable = isMarkable(clock);
  const unmarkable = isUnmarkable(clock);
  const showState = clock.state !== 'open' || clock.archived || clock.locked;
  const line = cardLine(clock);
  const waiting = clock.locked && clock.state === 'open' && !clock.archived ? (waitingFor?.name ?? null) : null;
  const onDetails = actions.onDetails;

  return (
    <Card withBorder radius="md" p="sm" className="clock-card" data-size={size}>
      <Group gap="sm" wrap="nowrap" align="flex-start">
        <ClockFace
          clock={clock}
          kinds={kinds}
          size={size}
          glowing={glowing}
          onMark={markable || unmarkable ? (delta) => actions.onMark(clock, delta) : undefined}
        />
        <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
          <Group gap={4} wrap="nowrap" align="flex-start" justify="space-between">
            {onDetails ? (
              <UnstyledButton onClick={() => onDetails(clock)} className="clock-card-name" style={{ minWidth: 0 }}>
                <ClockName clock={clock} size={size} />
              </UnstyledButton>
            ) : (
              <ClockName clock={clock} size={size} />
            )}
            <ClockCardMenu clock={clock} actions={actions} />
          </Group>
          <Group gap={6} wrap="wrap">
            <Text size="xs" c="dimmed" ff="monospace">
              {t('clocks.card.progress', { filled: clock.filled, segments: clock.segments })}
            </Text>
            {showState && (
              <Badge size="sm" variant="light" color={clock.state === 'closed' ? 'green' : 'gray'}>
                {stateLabel(clock)}
              </Badge>
            )}
            <ClockLabelBadges clock={clock} labels={labels} />
            {clock.decisiveLabel && (
              <Badge size="sm" variant="outline" color="gray" tt="none">
                {t('clocks.card.decisive', { label: clock.decisiveLabel })}
              </Badge>
            )}
          </Group>
          {line && (line.kind === 'excerpt' ? (
            <MentionText text={line.text} linked={false} size="sm" c="dimmed" lineClamp={2} />
          ) : (
            <Text
              size="sm"
              lineClamp={2}
              className="clock-card-stage"
              data-next={line.kind === 'next' || undefined}
              data-glowing={glowing || undefined}
              style={{ borderLeftColor: colorValue(clock.color) }}
            >
              <Text span size="sm" c="dimmed">
                {line.kind === 'stage' ? t('clocks.card.stage', { number: line.number }) : t('clocks.card.next')}
              </Text>{' '}
              {line.label}
            </Text>
          ))}
        </Stack>
      </Group>
      {(markable || unmarkable || waiting !== null || onDetails) && (
        <Group gap={6} wrap="nowrap" justify="space-between" className="clock-card-controls">
          {waiting !== null ? (
            <Text size="xs" c="dimmed">
              {t('clocks.card.unlocksWhen', { name: waiting })}
            </Text>
          ) : (
            <MarkButtons clock={clock} kinds={kinds} isMaster={isMaster} onMark={actions.onMark} />
          )}
          {onDetails && (
            <Button
              variant="subtle"
              color="gray"
              size="compact-sm"
              leftSection={<SidebarSimpleIcon size={16} aria-hidden="true" />}
              aria-label={t('clocks.card.detailsOf', { name: clock.name })}
              onClick={() => onDetails(clock)}
              ml="auto"
            >
              {t('clocks.card.details')}
            </Button>
          )}
        </Group>
      )}
    </Card>
  );
}

/** A clock's name in the display font, two lines at most. */
function ClockName({ clock, size }: { clock: Clock; size: 'sm' | 'md' }) {
  return (
    <Text fw={600} lineClamp={2} style={{ fontFamily: 'var(--font-display)' }} fz={size === 'sm' ? 'sm' : 'md'}>
      {clock.name}
    </Text>
  );
}

/** A clock's Room labels as badges in their colours (Decision 1). */
export function ClockLabelBadges({ clock, labels }: { clock: Clock; labels: ClockLabel[] }) {
  return clock.labelIds
    .flatMap((id) => labels.filter((label) => label.id === id))
    .map((label) => (
      <Badge
        key={label.id}
        size="sm"
        variant="light"
        tt="none"
        style={{ color: colorValue(label.color), background: 'var(--bg-raised)' }}
      >
        {label.name}
      </Badge>
    ));
}

/**
 * "−", "+" and the kind picker (Decision 7, 8) for who may mark the clock now;
 * nothing for the others. `labelled` draws the picker as a "Segna con"
 * button (the details panel) instead of a bare chevron.
 */
export function MarkButtons({
  clock,
  kinds,
  isMaster,
  onMark,
  labelled = false,
}: {
  clock: Clock;
  kinds: MarkKind[];
  isMaster: boolean;
  onMark: ClockCardActions['onMark'];
  labelled?: boolean;
}) {
  const { t } = useTranslation();
  const markable = isMarkable(clock);
  const unmarkable = isUnmarkable(clock);
  const kindChoices = markable ? usableKinds(kinds, isMaster) : [];
  if (!markable && !unmarkable) return null;
  return (
    <Group gap={6} wrap={labelled ? 'wrap' : 'nowrap'}>
      {unmarkable && (
        <LabeledActionIcon
          variant="default"
          size="md"
          aria-label={t('clocks.card.minus', { name: clock.name })}
          onClick={() => onMark(clock, -1)}
        >
          <MinusIcon size={16} />
        </LabeledActionIcon>
      )}
      {markable && (
        <LabeledActionIcon
          variant="default"
          size="md"
          aria-label={t('clocks.card.plus', { name: clock.name })}
          onClick={() => onMark(clock, 1)}
        >
          <PlusIcon size={16} />
        </LabeledActionIcon>
      )}
      {kindChoices.length > 0 && (
        <Menu position="bottom" withinPortal>
          <Menu.Target>
            {labelled ? (
              <Button
                variant="default"
                size="compact-sm"
                rightSection={<CaretDownIcon size={14} aria-hidden="true" />}
                aria-label={t('clocks.card.pickKind', { name: clock.name })}
              >
                {t('clocks.card.markWith')}
              </Button>
            ) : (
              <LabeledActionIcon
                variant="subtle"
                color="gray"
                size="sm"
                aria-label={t('clocks.card.pickKind', { name: clock.name })}
              >
                <CaretDownIcon size={14} />
              </LabeledActionIcon>
            )}
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>{t('clocks.card.markWith')}</Menu.Label>
            {kindChoices.map((kind) => (
              <Menu.Item key={kind.id} leftSection={<KindSwatch kind={kind} />} onClick={() => onMark(clock, 1, kind.id)}>
                {kind.name}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
      )}
    </Group>
  );
}

/** The card's ⋮ menu: mark several, history, edit, archive or restore, delete, as rights allow. */
function ClockCardMenu({ clock, actions }: { clock: Clock; actions: ClockCardActions }) {
  const { t } = useTranslation();
  const manage = clock.canManage;
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <LabeledActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          aria-label={t('clocks.card.menu', { name: clock.name })}
          className="clock-card-menu"
        >
          <DotsThreeVerticalIcon size={18} />
        </LabeledActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        {isMarkable(clock) && actions.onMarkMany && (
          <Menu.Item leftSection={<StackPlusIcon size={16} />} onClick={() => actions.onMarkMany?.(clock)}>
            {t('clocks.card.markMany')}
          </Menu.Item>
        )}
        {actions.onHistory && (
          <Menu.Item leftSection={<ClockCounterClockwiseIcon size={16} />} onClick={() => actions.onHistory?.(clock)}>
            {t('clocks.card.history')}
          </Menu.Item>
        )}
        {manage && actions.onEdit && (
          <Menu.Item leftSection={<PencilSimpleIcon size={16} />} onClick={() => actions.onEdit?.(clock)}>
            {t('common.edit')}
          </Menu.Item>
        )}
        {manage && actions.onArchive && clock.state !== 'proposed' && (
          <Menu.Item
            leftSection={clock.archived ? <ArrowCounterClockwiseIcon size={16} /> : <ArchiveIcon size={16} />}
            onClick={() => actions.onArchive?.(clock, !clock.archived)}
          >
            {clock.archived ? t('clocks.card.restore') : t('clocks.card.archive')}
          </Menu.Item>
        )}
        {manage && actions.onDelete && (
          <Menu.Item color="danger" leftSection={<TrashIcon size={16} />} onClick={() => actions.onDelete?.(clock)}>
            {t('common.delete')}
          </Menu.Item>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}

/**
 * An archived clock in the "Archiviati" strip (#452): a 28px face and its
 * name, opening its details, where the Master restores or deletes it.
 */
export function ClockMiniCard({ clock, kinds, onOpen }: { clock: Clock; kinds: MarkKind[]; onOpen: (clock: Clock) => void }) {
  return (
    <UnstyledButton className="clock-mini-card" onClick={() => onOpen(clock)}>
      <Group gap={8} wrap="nowrap">
        <ClockFace clock={clock} kinds={kinds} size="xs" />
        <Text size="sm" lineClamp={1}>
          {clock.name}
        </Text>
      </Group>
    </UnstyledButton>
  );
}

/** A mark kind's colour square, as in the legend. */
export function KindSwatch({ kind }: { kind: Pick<MarkKind, 'color'> }) {
  return (
    <Box
      component="span"
      aria-hidden="true"
      display="inline-block"
      w={12}
      h={12}
      style={{ background: colorValue(kind.color), borderRadius: 2 }}
    />
  );
}

/** The mark kinds' legend (Decision 8): "Tipi di segno: ■ Successo (Giocatori)". */
export function MarkKindLegend({ kinds }: { kinds: MarkKind[] }) {
  const { t } = useTranslation();
  if (kinds.length === 0) return null;
  return (
    <Group gap="md" wrap="wrap">
      <Text size="xs" c="dimmed" aria-hidden="true">
        {t('clocks.legendTitle')}
      </Text>
      <Group gap="md" aria-label={t('clocks.legend')} role="list">
        {kinds.map((kind) => (
          <Group key={kind.id} gap={6} role="listitem" wrap="nowrap">
            <KindSwatch kind={kind} />
            <Text size="xs" c="dimmed">
              {t('clocks.legendItem', { name: kind.name, who: t(`clocks.who.${kind.who}`) })}
            </Text>
          </Group>
        ))}
      </Group>
    </Group>
  );
}
