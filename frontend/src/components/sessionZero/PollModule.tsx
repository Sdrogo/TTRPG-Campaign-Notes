import { useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Group,
  Modal,
  NumberInput,
  Paper,
  Radio,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  CaretDownIcon,
  CaretUpIcon,
  CheckCircleIcon,
  CheckSquareIcon,
  EyeIcon,
  EyeSlashIcon,
  LockSimpleIcon,
  MaskHappyIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  TrophyIcon,
  UsersIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { MarkdownText } from '../mentions/MarkdownText';
import { MentionTextarea } from '../mentions/MentionTextarea';
import { displayNameFor } from '../../lib/members';
import {
  MAX_HINT_LENGTH,
  MAX_POLL_LENGTH,
  MAX_POLL_DESCRIPTION_LENGTH,
  MAX_POLL_OPTION_LENGTH,
  MAX_POLL_OPTIONS,
  MAX_POLLS,
  MIN_POLL_OPTIONS,
  boardWrites,
  pollShares,
  pollShowsResults,
  pollsProblem,
  type PollDraft,
} from '../../lib/sessionZero';
import type { Poll, PollResults, PollVotersVisible, SessionZeroModule } from '../../types/sessionZero';
import { useBoard } from './boardContext';
import { EditorFooter, EditorRow, MoveButtons } from './StepEditor';
import { EmptyStep, StepFrame } from './StepFrame';
import { TableStrip, VoterAvatars, type StripEntry } from './TableStrip';

/**
 * A Poll step (spec 53, layout ticket #476): the Master's polls, one under
 * the other. Each shows how many have voted and, when the viewer may see it,
 * the tally and who voted what; a voter votes right here, saved on each change.
 */
export function PollBoard() {
  const { t } = useTranslation();
  const { board, module, writable } = useBoard();
  const polls = module?.polls;
  const [editing, setEditing] = useState(false);
  useEveryoneVotedToast(polls ?? [], board.canManage);
  if (!module || !polls) return null;
  const open = board.rounds.find((round) => round.id === board.roundId)?.closedAt === null;
  const editable = open && writable;
  return (
    <Box component="section" aria-label={t('sessionZero.modules.kinds.poll')} className="sz-polls" data-tour="poll">
      <StepFrame
        title={t('sessionZero.polls.title')}
        actions={
          board.canManage &&
          editable && (
            <Button
              size="compact-sm"
              variant="default"
              leftSection={<PencilSimpleIcon size={14} aria-hidden="true" />}
              onClick={() => setEditing(true)}
            >
              {t('sessionZero.polls.edit')}
            </Button>
          )
        }
      >
        {polls.length === 0 ? (
          board.canManage ? (
            <EmptyStep title={t('sessionZero.polls.noneMaster')} />
          ) : (
            <EmptyStep title={t('sessionZero.polls.nonePlayer')} body={t('sessionZero.polls.nonePlayerBody')} />
          )
        ) : (
          <div className="sz-polls-grid" data-count={polls.length}>
            {polls.map((poll) => (
              <PollCard key={poll.id} poll={poll} editable={editable} />
            ))}
          </div>
        )}
      </StepFrame>
      {editing && <PollsEditor module={module} polls={polls} onClose={() => setEditing(false)} />}
    </Box>
  );
}

/**
 * Decision 5: a toast for the Master when, live, the last voter of a poll
 * votes. Polls already complete when the page opens say nothing.
 */
function useEveryoneVotedToast(polls: Poll[], master: boolean) {
  const { t } = useTranslation();
  const complete = useRef<Map<string, boolean> | null>(null);
  useEffect(() => {
    const now = new Map(polls.map((poll) => [poll.id, isComplete(poll)]));
    const before = complete.current;
    complete.current = now;
    if (!before || !master) return;
    for (const poll of polls) {
      if (now.get(poll.id) && before.get(poll.id) === false) {
        notifications.show({
          color: 'var(--state-success)',
          message: t('sessionZero.polls.everyoneVotedToast', { poll: poll.body }),
        });
      }
    }
  }, [polls, master, t]);
}

function isComplete(poll: Poll): boolean {
  return poll.electorate > 0 && poll.voterCount >= poll.electorate;
}

/**
 * A poll's settings said once, in plain words with an icon each (ticket #476
 * AC4): votes per person, live or secret results, and who sees the names.
 * Every viewer reads them, as they read the badges they replace.
 */
function PollRules({ poll }: { poll: Poll }) {
  const { t } = useTranslation();
  const results =
    poll.results === 'live'
      ? { icon: <EyeIcon size={14} aria-hidden="true" />, text: t('sessionZero.polls.rules.live') }
      : poll.revealed
        ? { icon: <EyeIcon size={14} aria-hidden="true" />, text: t('sessionZero.polls.rules.revealed') }
        : { icon: <EyeSlashIcon size={14} aria-hidden="true" />, text: t('sessionZero.polls.rules.secret') };
  const names = {
    everyone: { icon: <UsersIcon size={14} aria-hidden="true" />, text: t('sessionZero.polls.rules.named') },
    master: { icon: <UsersIcon size={14} aria-hidden="true" />, text: t('sessionZero.polls.rules.masterNames') },
    nobody: { icon: <MaskHappyIcon size={14} aria-hidden="true" />, text: t('sessionZero.polls.rules.anonymous') },
  }[poll.votersVisible];
  const rules = [
    {
      icon: <CheckSquareIcon size={14} aria-hidden="true" />,
      text: poll.maxChoices === 1 ? t('sessionZero.polls.rules.one') : t('sessionZero.polls.rules.many', { count: poll.maxChoices }),
    },
    results,
    names,
  ];
  return (
    <Group component="ul" gap="sm" className="sz-poll-rules" aria-label={t('sessionZero.polls.rulesLabel')}>
      {rules.map((rule) => (
        <Group component="li" key={rule.text} gap={4} wrap="nowrap">
          {rule.icon}
          <Text component="span" size="xs" c="dimmed">
            {rule.text}
          </Text>
        </Group>
      ))}
    </Group>
  );
}

/**
 * One poll: at most two badges (open or closed, and the votes left), its
 * rules in one line, the choices as a column of cards (to vote, with the
 * tally on their left edge, spec 54), the actions and the table strip. Once
 * the poll shows its results the cards turn over to their share and voters;
 * "Show the options" turns them back for the viewer.
 */
function PollCard({ poll, editable }: { poll: Poll; editable: boolean }) {
  const { t } = useTranslation();
  const { board, act, busy, members } = useBoard();
  const voting = editable && poll.canVote;
  const left = poll.maxChoices - poll.myOptionIds.length;
  const vote = (optionIds: string[]) => act(boardWrites.vote(poll.id, optionIds));
  const toggle = (optionId: string, checked: boolean) =>
    vote(checked ? [...poll.myOptionIds, optionId] : poll.myOptionIds.filter((id) => id !== optionId));
  const results = pollShowsResults(poll) && poll.tallyVisible;
  // "Show the options" lasts until the poll's results state changes.
  const resultsKey = `${poll.closed}-${poll.revealed}`;
  const [peekedAt, setPeekedAt] = useState<string | null>(null);
  const peeking = results && peekedAt === resultsKey;
  const flipped = results && !peeking;
  const shares = pollShares(poll);
  const ready = useMounted();
  const single = poll.maxChoices === 1;
  const master = board.canManage && editable;

  // Who voted, from what the API sent: names only when `notVoted` comes (AC10).
  const anonymous = poll.votersVisible === 'nobody';
  const notVoted = poll.notVoted;
  const entries: StripEntry[] | null =
    anonymous || notVoted === null
      ? null
      : members
          .filter((member) => member.role === 'player' || (member.role === 'master' && poll.masterVotes))
          .map((member) =>
            notVoted.includes(member.userId)
              ? { userId: member.userId, state: 'pending', badge: t('sessionZero.polls.stateNotYet') }
              : { userId: member.userId, state: 'done', badge: t('sessionZero.polls.stateVoted') },
          );

  const cards = (
    <Stack gap="sm" className="sz-poll-cards" data-ready={ready || undefined}>
      {poll.options.map((option, index) => (
        <OptionCard
          key={option.id}
          poll={poll}
          option={option}
          index={index}
          share={shares.get(option.id) ?? null}
          flipped={flipped}
          voting={voting}
          single={single}
          disabled={busy || (!single && !poll.myOptionIds.includes(option.id) && left <= 0)}
          onToggle={(checked) => (single ? vote([option.id]) : toggle(option.id, checked))}
        />
      ))}
    </Stack>
  );
  const peek = results && (
    <Button size="compact-sm" variant="subtle" color="gray" onClick={() => setPeekedAt(peeking ? null : resultsKey)}>
      {peeking ? t('sessionZero.polls.showResults') : t('sessionZero.polls.showOptions')}
    </Button>
  );
  const withdraw = voting && !flipped && poll.myOptionIds.length > 0 && (
    <Button size="compact-sm" variant="subtle" color="gray" disabled={busy} onClick={() => vote([])}>
      {t('sessionZero.polls.withdraw')}
    </Button>
  );
  return (
    <Paper withBorder radius="md" p="md" className="sz-poll">
      <Stack gap="sm">
        <Group justify="space-between" align="flex-start" gap="xs" wrap="nowrap">
          <Box style={{ flex: 1, minWidth: 0 }}>
            <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
              {poll.body}
            </Text>
            {poll.hint && (
              <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                {poll.hint}
              </Text>
            )}
          </Box>
          <Group gap={6} wrap="nowrap" style={{ flexShrink: 0 }}>
            <Badge variant="light" color={poll.closed ? 'gray' : 'green'}>
              {poll.closed ? t('sessionZero.polls.closed') : t('sessionZero.polls.open')}
            </Badge>
            {voting && poll.maxChoices > 1 && (
              <Badge variant="filled" color={left > 0 ? 'blue' : 'gray'}>
                {t('sessionZero.polls.votesLeft', { count: left })}
              </Badge>
            )}
          </Group>
        </Group>
        <PollRules poll={poll} />

        {/* Not keyed on `flipped`: a different wrapper would remount the cards and skip the flip. */}
        {voting && single ? (
          <Radio.Group value={poll.myOptionIds[0] ?? null} onChange={(value) => vote([value])} aria-label={poll.body}>
            {cards}
          </Radio.Group>
        ) : (
          <Box role={voting ? 'group' : undefined} aria-label={voting ? poll.body : undefined}>
            {cards}
          </Box>
        )}

        {!poll.tallyVisible && (
          <Group gap={4} wrap="nowrap">
            <EyeSlashIcon size={14} aria-hidden="true" />
            <Text size="xs" c="dimmed">
              {t('sessionZero.polls.secretHint')}
            </Text>
          </Group>
        )}

        {(peek || withdraw || master) && (
          <Group justify="space-between" gap="xs" className="sz-poll-actions">
            <Group gap="xs">
              {peek}
              {withdraw}
            </Group>
            {master && (
              <Group gap="xs" ml="auto">
                <Button
                  size="compact-sm"
                  variant="default"
                  disabled={busy}
                  onClick={() => act(boardWrites.closePoll(poll.id, !poll.closed))}
                >
                  {poll.closed ? t('sessionZero.polls.reopen') : t('sessionZero.polls.close')}
                </Button>
                {poll.results === 'hidden' && (
                  <Button
                    size="compact-sm"
                    variant="default"
                    leftSection={poll.revealed ? <EyeSlashIcon size={14} aria-hidden="true" /> : <EyeIcon size={14} aria-hidden="true" />}
                    disabled={busy}
                    onClick={() => act(boardWrites.revealPoll(poll.id, !poll.revealed))}
                  >
                    {poll.revealed ? t('sessionZero.polls.hide') : t('sessionZero.polls.reveal')}
                  </Button>
                )}
              </Group>
            )}
          </Group>
        )}

        <TableStrip
          label={t('sessionZero.polls.progress', { count: poll.voterCount, total: poll.electorate })}
          done={poll.voterCount}
          total={poll.electorate}
          entries={entries}
          anonymous={anonymous}
        />
      </Stack>
    </Paper>
  );
}

/** Whether the component has mounted, so changes after that animate (spec 54 Decision 10). */
function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return mounted;
}

/**
 * A choice as a card (spec 54): the front holds the title, the description
 * and, for a voter, the radio or checkbox (a click anywhere on the card but a
 * link ticks it); the back keeps the title and the description and adds the
 * share, the count and, when the viewer may see them, who voted (ticket #476
 * v2). The left edge fills to the share whenever the viewer sees the tally.
 */
function OptionCard({
  poll,
  option,
  index,
  share,
  flipped,
  voting,
  single,
  disabled,
  onToggle,
}: {
  poll: Poll;
  option: Poll['options'][number];
  index: number;
  share: number | null;
  flipped: boolean;
  voting: boolean;
  single: boolean;
  disabled: boolean;
  onToggle: (checked: boolean) => void;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const mine = poll.myOptionIds.includes(option.id);
  const winner = flipped && option.winner;
  const style = { '--share': `${share ?? 0}%`, '--flip-delay': `${index * 80}ms` } as CSSProperties;
  const tick = (event: MouseEvent<HTMLDivElement>) => {
    // The front is hidden once flipped, so a click here is always on choices face up.
    if (!voting || disabled || (single && mine)) return;
    if ((event.target as HTMLElement).closest('a, input, label, button')) return;
    onToggle(!mine);
  };
  const control = voting ? (
    single ? (
      <Radio value={option.id} aria-labelledby={titleId} disabled={disabled} tabIndex={flipped ? -1 : undefined} />
    ) : (
      <Checkbox
        aria-labelledby={titleId}
        checked={mine}
        disabled={disabled}
        tabIndex={flipped ? -1 : undefined}
        onChange={(event) => onToggle(event.currentTarget.checked)}
      />
    )
  ) : mine && !flipped ? (
    <CheckCircleIcon size={18} weight="fill" aria-label={t('sessionZero.polls.yourVote')} />
  ) : null;
  const description = option.description && (
    <div className="sz-poll-description">
      <div>
        <MarkdownText text={option.description} mt={4} fz="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }} />
      </div>
    </div>
  );

  return (
    <Box
      className="sz-poll-card"
      style={style}
      data-tally={share !== null || undefined}
      data-flipped={flipped || undefined}
      data-winner={winner || undefined}
      data-mine={(voting && mine) || undefined}
    >
      <div className="sz-poll-card-inner">
        <Box
          className="sz-poll-face sz-poll-front"
          aria-hidden={flipped || undefined}
          data-voting={(voting && !flipped) || undefined}
          data-disabled={(voting && disabled && !mine) || undefined}
          onClick={tick}
        >
          <Group justify="space-between" wrap="nowrap" gap="xs" align="center">
            <Group gap="sm" wrap="nowrap" align="center" style={{ flex: 1, minWidth: 0 }}>
              {control && <Box style={{ display: 'flex' }}>{control}</Box>}
              <Box style={{ minWidth: 0 }}>
                <Text id={titleId} fw={600} style={{ overflowWrap: 'anywhere' }}>
                  {option.body}
                </Text>
                {description}
              </Box>
            </Group>
            {option.count !== null && !flipped && <VoteCount option={option} count={option.count} />}
          </Group>
        </Box>
        <Box className="sz-poll-face sz-poll-back" aria-hidden={!flipped || undefined}>
          <Group justify="space-between" wrap="nowrap" gap="sm" w="100%" align="flex-start">
            <Box style={{ flex: 1, minWidth: 0 }}>
              <Group gap={6} wrap="nowrap">
                {mine && flipped && <CheckCircleIcon size={18} weight="fill" aria-label={t('sessionZero.polls.yourVote')} />}
                {winner && <TrophyIcon size={18} aria-label={t('sessionZero.polls.winner')} />}
                <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
                  {option.body}
                </Text>
              </Group>
              {description}
              {option.count !== null && flipped && (
                <Group gap={6} mt={4} wrap="wrap" className="sz-poll-voters">
                  {option.count === 0 ? (
                    <Text size="xs" c="dimmed">
                      {t('sessionZero.polls.noVotes')}
                    </Text>
                  ) : (
                    <>
                      <Text size="xs" c="dimmed">
                        {t('sessionZero.polls.votes', { count: option.count })}
                      </Text>
                      {option.voters && option.voters.length > 0 && <VoterAvatars userIds={option.voters} />}
                    </>
                  )}
                </Group>
              )}
            </Box>
            <Text component="span" className="sz-poll-share" aria-label={t('sessionZero.polls.share', { share: share ?? 0 })}>
              {share ?? 0}%
            </Text>
          </Group>
        </Box>
      </div>
    </Box>
  );
}

/** A choice's vote count with, when the viewer may see them, who gave those votes on hover or tap. */
function VoteCount({ option, count }: { option: Poll['options'][number]; count: number }) {
  const { t } = useTranslation();
  const { members } = useBoard();
  return (
    <Tooltip
      label={
        option.voters && option.voters.length > 0
          ? option.voters.map((id) => displayNameFor(members, id)).join(', ')
          : t('sessionZero.polls.noVotes')
      }
      disabled={option.voters === null}
      withArrow
      events={{ hover: true, focus: true, touch: true }}
    >
      <Text size="sm" fw={600} c="dimmed" style={{ whiteSpace: 'nowrap' }} tabIndex={option.voters === null ? undefined : 0}>
        {t('sessionZero.polls.votes', { count })}
      </Text>
    </Tooltip>
  );
}

interface DraftRow extends PollDraft {
  key: number;
  locked: boolean;
}

function draftSignature(rows: DraftRow[]): string {
  return JSON.stringify(rows.map(({ key: _key, locked: _locked, ...row }) => row));
}

function blankPoll(key: number): DraftRow {
  return {
    key,
    locked: false,
    id: null,
    body: '',
    hint: '',
    maxChoices: 1,
    masterVotes: false,
    votersVisible: 'master',
    results: 'live',
    options: [
      { id: null, body: '', description: '' },
      { id: null, body: '', description: '' },
    ],
  };
}

/**
 * "Edit polls" (Decisions 2 and 3): every poll and its choices, saved
 * together; a poll or choice removed takes its votes with it, and a poll's
 * settings are locked once it has votes. One folded row per poll, one open
 * at a time, its voting rules in their own fold (ticket #476). A click
 * outside doesn't close it, and closing with unsaved changes asks first.
 */
function PollsEditor({ module, polls, onClose }: { module: SessionZeroModule; polls: Poll[]; onClose: () => void }) {
  const { t } = useTranslation();
  const { act, busy } = useBoard();
  const nextKey = useRef(polls.length);
  const [rows, setRows] = useState<DraftRow[]>(() =>
    polls.map((poll, key) => ({
      key,
      locked: poll.hasVotes,
      id: poll.id,
      body: poll.body,
      hint: poll.hint ?? '',
      maxChoices: poll.maxChoices,
      masterVotes: poll.masterVotes,
      votersVisible: poll.votersVisible,
      results: poll.results,
      options: poll.options.map((option) => ({
        id: option.id,
        body: option.body,
        description: option.description ?? '',
      })),
    })),
  );
  const [initial] = useState(() => draftSignature(rows));
  const [leaving, setLeaving] = useState(false);
  const [openKey, setOpenKey] = useState<number | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const phone = useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false });
  // AC9: a touch screen gets no steppers (too small to tap); the number keyboard does the job.
  const touch = useMediaQuery('(pointer: coarse)', false, { getInitialValueInEffect: false });
  const problem = pollsProblem(rows);
  const close = () => (draftSignature(rows) === initial ? onClose() : setLeaving(true));
  const update = (key: number, changes: Partial<PollDraft>) =>
    setRows((previous) => previous.map((row) => (row.key === key ? { ...row, ...changes } : row)));
  const move = (index: number, to: number) =>
    setRows((previous) => {
      const next = previous.filter((_, other) => other !== index);
      next.splice(to, 0, previous[index]);
      return next;
    });
  const toggle = (key: number) => {
    setOpenKey(openKey === key ? null : key);
    setRulesOpen(false);
  };
  const add = () => {
    const key = nextKey.current++;
    setRows([...rows, blankPoll(key)]);
    setOpenKey(key);
    setRulesOpen(false);
  };
  const visibility: { value: PollVotersVisible; label: string }[] = (['master', 'everyone', 'nobody'] as const).map(
    (value) => ({ value, label: t(`sessionZero.polls.visibility.${value}`) }),
  );
  const results: { value: PollResults; label: string }[] = (['live', 'hidden'] as const).map((value) => ({
    value,
    label: t(`sessionZero.polls.results.${value}`),
  }));
  const summary = (row: DraftRow) =>
    [
      row.maxChoices === 1 ? t('sessionZero.polls.rules.one') : t('sessionZero.polls.rules.many', { count: row.maxChoices }),
      row.results === 'live' ? t('sessionZero.polls.rules.live') : t('sessionZero.polls.rules.secret'),
      {
        everyone: t('sessionZero.polls.rules.named'),
        master: t('sessionZero.polls.rules.masterNames'),
        nobody: t('sessionZero.polls.rules.anonymous'),
      }[row.votersVisible],
    ].join(' · ');

  return (
    <Modal
      opened
      onClose={close}
      title={t('sessionZero.polls.edit')}
      size="xl"
      fullScreen={phone}
      closeOnClickOutside={false}
      centered
      classNames={{ content: 'sz-editor-modal' }}
    >
      <Stack gap="sm">
        <Text size="xs" c="dimmed">
          {t('sessionZero.polls.editHint')}
        </Text>
        {rows.map((row, index) => (
          <EditorRow
            key={row.key}
            index={index}
            count={rows.length}
            text={row.body || t('sessionZero.polls.number', { number: index + 1 })}
            summary={
              <Text size="xs" c="dimmed">
                {t('sessionZero.polls.choicesCount', { count: row.options.length })}
              </Text>
            }
            open={openKey === row.key}
            phone={phone}
            onToggle={() => toggle(row.key)}
            move={move}
          >
            <Stack gap="xs">
              <TextInput
                label={t('sessionZero.polls.question')}
                value={row.body}
                maxLength={MAX_POLL_LENGTH}
                onChange={(event) => update(row.key, { body: event.currentTarget.value })}
              />
              <TextInput
                label={t('sessionZero.polls.hint')}
                value={row.hint}
                maxLength={MAX_HINT_LENGTH}
                onChange={(event) => update(row.key, { hint: event.currentTarget.value })}
              />
              <Text size="sm" fw={500}>
                {t('sessionZero.polls.choices')}
              </Text>
              {row.options.map((option, optionIndex) => {
                const change = (changes: Partial<PollDraft['options'][number]>) =>
                  update(row.key, {
                    options: row.options.map((other, at) => (at === optionIndex ? { ...other, ...changes } : other)),
                  });
                return (
                  <Group key={optionIndex} gap={4} wrap="nowrap" align="flex-start">
                    <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
                      <TextInput
                        aria-label={t('sessionZero.polls.choice', { number: optionIndex + 1 })}
                        placeholder={t('sessionZero.polls.choice', { number: optionIndex + 1 })}
                        value={option.body}
                        maxLength={MAX_POLL_OPTION_LENGTH}
                        onChange={(event) => change({ body: event.currentTarget.value })}
                      />
                      <MentionTextarea
                        markdown
                        autosize
                        minRows={1}
                        maxRows={8}
                        aria-label={t('sessionZero.polls.choiceDescription', { number: optionIndex + 1 })}
                        placeholder={t('sessionZero.polls.choiceDescription', { number: optionIndex + 1 })}
                        value={option.description}
                        maxLength={MAX_POLL_DESCRIPTION_LENGTH}
                        onChange={(description) => change({ description })}
                      />
                    </Stack>
                    <LabeledActionIcon
                      variant="subtle"
                      color="danger"
                      size="md"
                      mt={4}
                      aria-label={t('sessionZero.polls.removeChoice', { number: optionIndex + 1 })}
                      disabled={row.options.length <= MIN_POLL_OPTIONS}
                      onClick={() => {
                        const options = row.options.filter((_, at) => at !== optionIndex);
                        update(row.key, { options, maxChoices: Math.min(row.maxChoices, options.length) });
                      }}
                    >
                      <XIcon size={16} />
                    </LabeledActionIcon>
                  </Group>
                );
              })}
              <Button
                size="compact-sm"
                variant="subtle"
                w="fit-content"
                leftSection={<PlusIcon size={14} />}
                disabled={row.options.length >= MAX_POLL_OPTIONS}
                onClick={() => update(row.key, { options: [...row.options, { id: null, body: '', description: '' }] })}
              >
                {t('sessionZero.polls.addChoice')}
              </Button>
              <Paper withBorder radius="md" className="sz-editor-rules">
                <UnstyledButton aria-expanded={rulesOpen} onClick={() => setRulesOpen(!rulesOpen)} className="sz-editor-toggle" px="sm" py={8}>
                  <Group gap="sm" wrap="nowrap" justify="space-between">
                    <Group gap={6} wrap="nowrap">
                      {rulesOpen ? <CaretUpIcon size={14} aria-hidden="true" /> : <CaretDownIcon size={14} aria-hidden="true" />}
                      <Text size="sm" fw={600}>
                        {t('sessionZero.polls.rulesFold')}
                      </Text>
                    </Group>
                    <Text size="xs" c="dimmed" truncate className="sz-hide-phone">
                      {summary(row)}
                    </Text>
                  </Group>
                </UnstyledButton>
                {rulesOpen && (
                  <Stack gap="xs" px="sm" pb="sm">
                    {row.locked && (
                      <Group gap={4} wrap="nowrap">
                        <LockSimpleIcon size={14} aria-hidden="true" />
                        <Text size="xs" c="dimmed">
                          {t('sessionZero.polls.locked')}
                        </Text>
                      </Group>
                    )}
                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs" verticalSpacing="xs" className="sz-editor-pair">
                      <NumberInput
                        label={t('sessionZero.polls.maxChoices')}
                        min={1}
                        max={row.options.length}
                        clampBehavior="strict"
                        allowDecimal={false}
                        inputMode="numeric"
                        hideControls={touch}
                        value={row.maxChoices}
                        disabled={row.locked}
                        onChange={(value) => update(row.key, { maxChoices: typeof value === 'number' ? value : 1 })}
                      />
                      <Select
                        label={t('sessionZero.polls.resultsLabel')}
                        allowDeselect={false}
                        data={results}
                        value={row.results}
                        disabled={row.locked}
                        onChange={(value) => update(row.key, { results: value as PollResults })}
                      />
                    </SimpleGrid>
                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs" verticalSpacing="xs" className="sz-editor-pair">
                      <Select
                        label={t('sessionZero.polls.votersVisible')}
                        allowDeselect={false}
                        data={visibility}
                        value={row.votersVisible}
                        disabled={row.locked}
                        onChange={(value) => update(row.key, { votersVisible: value as PollVotersVisible })}
                      />
                      <Switch
                        label={t('sessionZero.polls.masterVotes')}
                        checked={row.masterVotes}
                        disabled={row.locked}
                        onChange={(event) => update(row.key, { masterVotes: event.currentTarget.checked })}
                      />
                    </SimpleGrid>
                  </Stack>
                )}
              </Paper>
              <Group justify={phone ? 'space-between' : 'flex-end'} gap="xs">
                {phone && <MoveButtons index={index} count={rows.length} move={move} />}
                <Button
                  size="compact-sm"
                  variant="subtle"
                  color="danger"
                  leftSection={<TrashIcon size={14} aria-hidden="true" />}
                  onClick={() => setRows(rows.filter((other) => other.key !== row.key))}
                >
                  {t('sessionZero.polls.removePoll')}
                </Button>
              </Group>
            </Stack>
          </EditorRow>
        ))}
        <Group justify="space-between">
          <Button
            size="xs"
            variant="default"
            leftSection={<PlusIcon size={16} />}
            disabled={rows.length >= MAX_POLLS}
            onClick={add}
          >
            {t('sessionZero.polls.add')}
          </Button>
          {problem && (
            <Text size="xs" c="red">
              {t(problem, { min: MIN_POLL_OPTIONS, max: MAX_POLL_OPTIONS })}
            </Text>
          )}
        </Group>
        <EditorFooter
          leaving={leaving}
          onKeep={() => setLeaving(false)}
          onDiscard={onClose}
          onCancel={close}
          saveDisabled={busy || problem !== null}
          onSave={() => act(boardWrites.setPolls(module.id, rows), onClose)}
        />
      </Stack>
    </Modal>
  );
}
