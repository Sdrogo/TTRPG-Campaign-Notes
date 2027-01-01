import { useEffect, useState, type ReactNode } from 'react';
import {
  Button,
  Group,
  Menu,
  Modal,
  NumberInput,
  Stack,
  Text,
  UnstyledButton,
  VisuallyHidden,
} from '@mantine/core';
import {
  DotsThreeVerticalIcon,
  ListNumbersIcon,
  PaperPlaneTiltIcon,
  PauseIcon,
  PlusIcon,
  TimerIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { ActionsMenu, type ActionGroup } from '../ActionsMenu';
import { PageHeading, type Crumb } from '../PageHeading';
import type { SessionZero } from '../../types/sessionZero';
import {
  MAX_CARDS_PER_BOARD,
  TIMER_MAX_MIN,
  TIMER_MIN_MIN,
  TIMER_PRESETS_MIN,
  boardWrites,
  formatClock,
  secondsLeft,
} from '../../lib/sessionZero';
import { useBoard } from './boardContext';
import { EditStepsModal } from './ModuleChain';
import { useSessionZeroPhone } from './phone';
import { PublishModal } from './PostItCard';
import { NewSession, NewSessionDialog, SessionPicker } from './SessionPicker';

interface TimerChipProps {
  /** When the board was read (`Date.now()`), to correct for the server's clock. */
  readAtMs: number;
}

interface SessionZeroHeaderProps extends TimerChipProps {
  /** Shows another session on the Retro board; null is the open one. */
  onPick: (roundId: string | null) => void;
  /** The way up to the Room, as on every Room page. */
  crumbs?: Crumb[];
  /** The steps row (`ModuleStepper`), the heading's second row. */
  steps?: ReactNode;
}

/**
 * The started Session 0's page heading (ticket 490), the one heading of the
 * page (ticket 84 Decision 6): the title with the session selector and the
 * timer chip beside it (spec 46d Decision 4); as its actions "Publish drafts
 * (N)" while the viewer has some and, for the Master, "New session" and the
 * Actions menu to delete the Session 0 (ticket 84 Decision 8); the steps as
 * its second row, above the rule.
 *
 * Below 48em (#552, option H1) it is two rows under the breadcrumb. The first:
 * the session selector as the visible title (the `h1` "Session 0" stays for
 * screen readers), the timer chip, "Publish drafts" as an icon with the
 * count, and for the Master one "⋮" menu with "New session", "Edit steps"
 * (which leaves the steps row there) and, under a rule, "Delete Session 0".
 * The second: the steps.
 */
export function SessionZeroHeader({ readAtMs, onPick, crumbs, steps }: SessionZeroHeaderProps) {
  const { t } = useTranslation();
  const { board, act, busy, writable } = useBoard();
  const [dialog, setDialog] = useState<'new' | 'steps' | 'delete' | null>(null);
  const phone = useSessionZeroPhone();
  const manage = writable && board.canManage;
  const open = board.rounds.find((round) => round.id === board.roundId)?.closedAt === null;
  const drafts = countDrafts(board);
  const publish = writable && open && drafts.drafts > 0;
  const close = () => setDialog(null);
  const danger: ActionGroup = {
    key: 'danger',
    items: [
      {
        key: 'delete',
        label: t('sessionZero.delete.action'),
        icon: <TrashIcon size={18} />,
        onClick: () => setDialog('delete'),
        danger: true,
      },
    ],
  };
  // On a phone the open session's two actions join the deletion in one menu (AC8).
  const session: ActionGroup = {
    key: 'session',
    items: [
      {
        key: 'new',
        label: t('sessionZero.rounds.start'),
        icon: <PlusIcon size={18} />,
        onClick: () => setDialog('new'),
        hidden: !open,
      },
      {
        key: 'steps',
        label: t('sessionZero.modules.edit'),
        icon: <ListNumbersIcon size={18} />,
        onClick: () => setDialog('steps'),
        hidden: !open,
      },
    ],
  };
  return (
    <>
      <PageHeading
        className="sz-heading"
        crumbs={crumbs}
        // Short: kept on one line, the picker beside it; on a phone the picker alone is on screen.
        title={<span style={{ whiteSpace: 'nowrap' }}>{t('sessionZero.title')}</span>}
        titleHidden={phone}
        data-tour="session-zero"
        titleAfter={
          <Group gap={phone ? 6 : 'xs'} className="sz-header" wrap={phone ? 'nowrap' : 'wrap'}>
            <SessionPicker onPick={onPick} />
            <TimerChip readAtMs={readAtMs} />
            {phone && publish && <PublishAll {...drafts} compact />}
            {phone && manage && (
              <ActionsMenu
                iconOnly
                icon={<DotsThreeVerticalIcon size={20} weight="bold" aria-hidden="true" />}
                aria-label={t('sessionZero.actions')}
                groups={[session, danger]}
              />
            )}
          </Group>
        }
        actions={
          !phone &&
          (publish || manage) && (
            <>
              {publish && <PublishAll {...drafts} />}
              {manage && open && <NewSession />}
              {/* Ticket 84 Decision 8: the grouped Actions menu of every page. */}
              {manage && <ActionsMenu aria-label={t('sessionZero.actions')} groups={[danger]} />}
            </>
          )
        }
        below={steps}
      />
      {dialog === 'new' && <NewSessionDialog onClose={close} />}
      {dialog === 'steps' && <EditStepsModal onClose={close} />}
      {dialog === 'delete' && (
        <Modal opened onClose={close} title={t('sessionZero.delete.title')} centered>
          <Stack>
            <Text size="sm">{t('sessionZero.delete.body')}</Text>
            <Group justify="flex-end">
              <Button variant="subtle" color="gray" onClick={close}>
                {t('common.cancel')}
              </Button>
              <Button
                color="danger"
                disabled={busy}
                onClick={() => act(boardWrites.deleteSessionZero(), close)}
              >
                {t('common.delete')}
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </>
  );
}

interface PublishAllProps extends DraftCount {
  /** On a phone: the icon and the count alone, 40 px high, the full name kept for screen readers (#552 AC10). */
  compact?: boolean;
}

interface DraftCount {
  /** The viewer's drafts in the shown session, in every step. */
  drafts: number;
  /** Those past their board's limit, which stay drafts. */
  staying: number;
}

function countDrafts(board: SessionZero): DraftCount {
  let drafts = 0;
  let staying = 0;
  for (const module of board.modules) {
    const cards = module.columns.flatMap((column) => column.cards);
    const mine = cards.filter((card) => card.canPublish).length;
    const room = MAX_CARDS_PER_BOARD - cards.filter((card) => !card.draft).length;
    drafts += mine;
    staying += Math.max(0, mine - Math.max(0, room));
  }
  return { drafts, staying };
}

/**
 * "Publish drafts (N)" while the viewer has drafts in the open session (spec
 * 46c Decision 8), in any of its steps (spec 47), in the header so nothing
 * below moves when it comes and goes (spec 46d Decision 4): one dialog, one
 * signed or anonymous choice for all of them. Drafts past a board's limit
 * stay drafts, and the dialog says how many.
 */
function PublishAll({ drafts, staying, compact = false }: PublishAllProps) {
  const { t } = useTranslation();
  const { act, busy } = useBoard();
  const [asking, setAsking] = useState(false);
  return (
    <>
      {compact ? (
        <Button
          className="sz-publish-compact"
          h={40}
          px="xs"
          leftSection={<PaperPlaneTiltIcon size={18} aria-hidden="true" />}
          aria-label={t('sessionZero.publishAll.button', { count: drafts })}
          onClick={() => setAsking(true)}
        >
          {drafts}
        </Button>
      ) : (
        <Button size="compact-sm" leftSection={<PaperPlaneTiltIcon size={16} />} onClick={() => setAsking(true)}>
          {t('sessionZero.publishAll.button', { count: drafts })}
        </Button>
      )}
      {asking && (
        <PublishModal
          title={t('sessionZero.publishAll.title')}
          body={
            <>
              {t('sessionZero.publishAll.body', { count: drafts })}
              {staying > 0 && ` ${t('sessionZero.publishAll.overLimit', { count: staying })}`}
            </>
          }
          busy={busy}
          onClose={() => setAsking(false)}
          onPublish={(anonymous) => act(boardWrites.publishAll(anonymous), () => setAsking(false))}
        />
      )}
    </>
  );
}

/**
 * The shared timer (spec 46 Decision 4) as a chip on the title line (spec
 * 46c Decision 2): the time left, counted down here from the server's end
 * time; "Time's up" at zero until the Master stops it. It blocks nothing.
 * For the Master the chip opens the timer menu (5, 10, 15 minutes or a
 * chosen length, pause, resume, stop), and without a timer it is the clock
 * icon alone; a Player sees nothing without a timer.
 *
 * On a phone the chip shares one row with the session selector, the drafts
 * and the menu (#552), so it keeps to the clock: a paused timer shows a
 * pause icon and an expired one "0:00" in the warning colour, the words
 * "Paused" and "Time's up" still there for screen readers.
 */
function TimerChip({ readAtMs }: TimerChipProps) {
  const { t } = useTranslation();
  const { board, act, busy, writable } = useBoard();
  const [now, setNow] = useState(() => Date.now());
  const [custom, setCustom] = useState(false);
  const timer = board.timer;
  const running = timer?.state === 'running';
  const paused = timer?.state === 'paused';
  // `now` stands still while the timer does: a board read since then (a
  // start or resume) is the later clock reading until the next tick.
  const left = timer ? secondsLeft(timer, Math.max(now, readAtMs), readAtMs) : null;
  const manage = writable && board.canManage;
  const phone = useSessionZeroPhone();

  useEffect(() => {
    if (!running) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [running]);

  if (left === null && !manage) return null;

  const shown =
    left === null ? null : left === 0 ? (
      phone ? (
        <Text span size="sm" fw={700} ff="monospace" c="var(--state-warning)">
          <span aria-hidden="true">{formatClock(0)}</span>
          <VisuallyHidden>{t('sessionZero.timer.expired')}</VisuallyHidden>
        </Text>
      ) : (
        <Text span size="sm" fw={700} c="var(--state-warning)">
          {t('sessionZero.timer.expired')}
        </Text>
      )
    ) : (
      <Text span size="sm" fw={700} ff="monospace">
        {formatClock(left)}
        {paused &&
          (phone ? (
            <>
              <PauseIcon size={14} weight="fill" aria-hidden="true" className="sz-timer-paused" />
              <VisuallyHidden> {t('sessionZero.timer.paused')}</VisuallyHidden>
            </>
          ) : (
            <Text span size="xs" fw={400} c="dimmed" ff="var(--font-body)" ml={6}>
              {t('sessionZero.timer.paused')}
            </Text>
          ))}
      </Text>
    );
  const chip = (
    <Group gap={6} wrap="nowrap">
      <TimerIcon size={18} aria-hidden />
      {shown}
    </Group>
  );

  if (!manage) {
    return (
      <div role="timer" aria-label={t('sessionZero.timer.label')} className="sz-timer-chip">
        {chip}
      </div>
    );
  }
  return (
    <>
      <Menu position="bottom-start" shadow="md">
        <Menu.Target>
          <UnstyledButton
            aria-label={t('sessionZero.timer.actions')}
            className="sz-timer-chip"
          >
            <span role="timer" aria-label={t('sessionZero.timer.label')}>
              {chip}
            </span>
          </UnstyledButton>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>{t('sessionZero.timer.start')}</Menu.Label>
          {TIMER_PRESETS_MIN.map((minutes) => (
            <Menu.Item key={minutes} disabled={busy} onClick={() => act(boardWrites.timer('start', minutes))}>
              {t('sessionZero.timer.minutes', { count: minutes })}
            </Menu.Item>
          ))}
          <Menu.Item onClick={() => setCustom(true)}>{t('sessionZero.timer.custom')}</Menu.Item>
          {(running || paused) && <Menu.Divider />}
          {running && left !== 0 && (
            <Menu.Item disabled={busy} onClick={() => act(boardWrites.timer('pause'))}>
              {t('sessionZero.timer.pause')}
            </Menu.Item>
          )}
          {paused && (
            <Menu.Item disabled={busy} onClick={() => act(boardWrites.timer('resume'))}>
              {t('sessionZero.timer.resume')}
            </Menu.Item>
          )}
          {(running || paused) && (
            <Menu.Item disabled={busy} onClick={() => act(boardWrites.timer('stop'))}>
              {t('sessionZero.timer.stop')}
            </Menu.Item>
          )}
        </Menu.Dropdown>
      </Menu>
      {custom && (
        <CustomTimerModal
          busy={busy}
          onClose={() => setCustom(false)}
          // The dialog stays open until the timer has started (review of PR #251).
          onStart={(minutes) => act(boardWrites.timer('start', minutes), () => setCustom(false))}
        />
      )}
    </>
  );
}

interface CustomTimerModalProps {
  busy: boolean;
  onClose: () => void;
  onStart: (minutes: number) => void;
}

/** A timer of the Master's chosen length, 1 to 60 minutes. */
function CustomTimerModal({ busy, onClose, onStart }: CustomTimerModalProps) {
  const { t } = useTranslation();
  const [minutes, setMinutes] = useState<number | string>(20);
  const valid = typeof minutes === 'number' && minutes >= TIMER_MIN_MIN && minutes <= TIMER_MAX_MIN;
  return (
    <Modal opened onClose={onClose} title={t('sessionZero.timer.custom')} centered>
      <Stack>
        <NumberInput
          label={t('sessionZero.timer.length')}
          description={t('sessionZero.timer.lengthHint', { min: TIMER_MIN_MIN, max: TIMER_MAX_MIN })}
          value={minutes}
          onChange={setMinutes}
          min={TIMER_MIN_MIN}
          max={TIMER_MAX_MIN}
          allowDecimal={false}
          allowNegative={false}
          data-autofocus
        />
        <Group justify="flex-end">
          <Button variant="subtle" color="gray" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={!valid || busy} onClick={() => onStart(minutes as number)}>
            {t('sessionZero.timer.startButton')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
