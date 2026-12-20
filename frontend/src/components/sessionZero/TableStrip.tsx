import { useId, useState } from 'react';
import { Badge, Box, Button, Group, Progress, Stack, Text } from '@mantine/core';
import { ArrowClockwiseIcon, CaretDownIcon, CaretUpIcon, CheckIcon, MaskHappyIcon, UsersIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '../UserAvatar';
import { displayNameFor, findMember } from '../../lib/members';
import { useBoard } from './boardContext';

/** Where a member stands on the step: done, partly (Questions), to do again (DDI), not yet. */
export type StripState = 'done' | 'partial' | 'again' | 'pending';

/** One member of the strip, with the badge and the dimmed line of their detail row. */
export interface StripEntry {
  userId: string;
  state: StripState;
  /** The state in words, on the right of the detail row ("Fatto", "Da riaccettare"). */
  badge: string;
  /** What the state means for them ("2 di 4", "aveva accettato prima della modifica"). */
  detail?: string;
}

interface TableStripProps {
  /** The summary in words, "Hanno risposto a tutto: 1 su 2". */
  label: string;
  done: number;
  total: number;
  /**
   * The members, one avatar each, with their row in "Details"; null when the
   * viewer may not see who did it (a poll's names), and only the count shows.
   */
  entries: StripEntry[] | null;
  /** An anonymous poll: a mask and "Anonimo" in place of the avatars. */
  anonymous?: boolean;
}

const BADGE_COLOR: Record<StripState, { variant: string; color?: string }> = {
  done: { variant: 'light', color: 'green' },
  partial: { variant: 'outline', color: 'gray' },
  again: { variant: 'light', color: 'yellow' },
  pending: { variant: 'default' },
};

/**
 * The table strip (ticket #476, design 01): where the table is on a step at a
 * glance (each member's avatar ringed by their state, "N su M" and a meter),
 * and one row per member a click away under "Details". It draws only what the
 * API already sent: names only where `entries` has them (AC10).
 */
export function TableStrip({ label, done, total, entries, anonymous = false }: TableStripProps) {
  const { t } = useTranslation();
  const { members } = useBoard();
  const [open, setOpen] = useState(false);
  const listId = useId();
  // Nobody takes part (no Players yet): a line of text in place of the strip.
  if (total === 0) {
    return (
      <Group gap={6} wrap="nowrap" className="sz-strip sz-strip-empty">
        <UsersIcon size={16} aria-hidden="true" />
        <Text size="sm" c="dimmed">
          {t('sessionZero.step.noPlayers')}
        </Text>
      </Group>
    );
  }
  const named = !anonymous && entries !== null && entries.length > 0;
  return (
    <div className="sz-strip">
      <div className="sz-strip-row">
        {anonymous && (
          <Group gap={4} wrap="nowrap" c="dimmed">
            <MaskHappyIcon size={16} aria-hidden="true" />
            <Text size="sm" c="dimmed">
              {t('sessionZero.step.anonymous')}
            </Text>
          </Group>
        )}
        {named && (
          <Group gap={6} wrap="nowrap" className="sz-strip-avatars" aria-hidden="true">
            {entries.map((entry) => (
              <StripAvatar key={entry.userId} entry={entry} size={34} />
            ))}
          </Group>
        )}
        <Text size="sm" fw={500} className="sz-strip-label">
          {label}
        </Text>
        <Progress
          className="sz-strip-meter"
          size={6}
          radius="xl"
          color="var(--state-success)"
          value={Math.min(100, (done / total) * 100)}
          aria-hidden="true"
        />
        {named && (
          <Button
            size="compact-sm"
            variant="subtle"
            color="gray"
            className="sz-strip-toggle"
            rightSection={open ? <CaretUpIcon size={12} aria-hidden="true" /> : <CaretDownIcon size={12} aria-hidden="true" />}
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((current) => !current)}
          >
            {open ? t('sessionZero.step.hideDetails') : t('sessionZero.step.details')}
          </Button>
        )}
      </div>
      {named && open && (
        <Stack gap={0} id={listId} className="sz-strip-details">
          {entries.map((entry) => (
            <Group key={entry.userId} gap="sm" wrap="nowrap" className="sz-strip-detail">
              <StripAvatar entry={entry} size={28} />
              <Box style={{ flex: 1, minWidth: 0 }}>
                <Text component="span" size="sm" fw={600} mr={8}>
                  {displayNameFor(members, entry.userId)}
                </Text>
                {entry.detail && (
                  <Text component="span" size="xs" c="dimmed">
                    {entry.detail}
                  </Text>
                )}
              </Box>
              <Badge
                variant={BADGE_COLOR[entry.state].variant}
                color={BADGE_COLOR[entry.state].color}
                leftSection={entry.state === 'done' ? <CheckIcon size={12} aria-hidden="true" /> : undefined}
                style={{ flexShrink: 0 }}
              >
                {entry.badge}
              </Badge>
            </Group>
          ))}
        </Stack>
      )}
    </div>
  );
}

/** A member's avatar with the 2px ring and the corner mark of their state. */
function StripAvatar({ entry, size }: { entry: StripEntry; size: number }) {
  const { members } = useBoard();
  return (
    <span className="sz-strip-avatar" data-state={entry.state} aria-hidden="true">
      <UserAvatar user={findMember(members, entry.userId)} size={size} />
      {entry.state === 'done' && (
        <span className="sz-strip-mark">
          <CheckIcon size={9} weight="bold" aria-hidden="true" />
        </span>
      )}
      {entry.state === 'again' && (
        <span className="sz-strip-mark">
          <ArrowClockwiseIcon size={9} weight="bold" aria-hidden="true" />
        </span>
      )}
    </span>
  );
}

/** A row of small avatars with names (a poll result's voters): the first `max`, then "+N". */
export function VoterAvatars({ userIds, max = 5 }: { userIds: string[]; max?: number }) {
  const { t } = useTranslation();
  const { members } = useBoard();
  const shown = userIds.slice(0, max);
  const more = userIds.length - shown.length;
  return (
    <Group gap={4} wrap="wrap" className="sz-voters">
      {shown.map((userId) => (
        <span key={userId} aria-hidden="true" style={{ display: 'inline-flex' }}>
          <UserAvatar user={findMember(members, userId)} size={22} />
        </span>
      ))}
      <Text component="span" size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
        {shown.map((userId) => displayNameFor(members, userId)).join(', ')}
        {more > 0 && ` ${t('sessionZero.polls.moreVoters', { count: more })}`}
      </Text>
    </Group>
  );
}
