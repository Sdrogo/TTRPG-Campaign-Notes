import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Box, Stack, Tabs, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useTranslation } from 'react-i18next';
import { useSession } from '../hooks/useSession';
import { useMembers } from '../hooks/useMembers';
import { useTags } from '../hooks/useTags';
import { useSessionZero, useSessionZeroWrite } from '../hooks/useSessionZero';
import { useSessionZeroEvents } from '../hooks/useSessionZeroEvents';
import { useReadOnly } from '../hooks/useViewAs';
import { FullPageLoader, SignInRequired, SectionLoader } from '../components/PageState';
import { PageLayout } from '../components/PageLayout';
import { LinesVeilsColumn, RetroBoard } from '../components/sessionZero/BoardColumns';
import { BoardContext, useBoard, type BoardContextValue } from '../components/sessionZero/boardContext';
import { BoardDnd } from '../components/sessionZero/BoardDnd';
import { BoardsSplit } from '../components/sessionZero/BoardsSplit';
import { ModuleStepper, StartSessionZero } from '../components/sessionZero/ModuleChain';
import { DdiBoard } from '../components/sessionZero/DdiModule';
import { PollBoard } from '../components/sessionZero/PollModule';
import { QuestionsBoard } from '../components/sessionZero/QuestionsModule';
import { SessionZeroHeader } from '../components/sessionZero/SessionZeroHeader';
import { boardWrites, shownModule, viewOf, withView } from '../lib/sessionZero';
import { notifyError } from '../lib/notify';
import { PageHeading } from '../components/PageHeading';
import { useRoom } from '../hooks/useRooms';

/** Wide enough for the Retro board beside Lines & Veils; narrower, two tabs (Decision 13). */
const BOARDS_SIDE_BY_SIDE_QUERY = '(min-width: 62em)';

/**
 * `/rooms/:roomId/session-zero`: the Room's Session 0 (spec 46), each
 * session a chain of steps (spec 47): a Retro board with Lines & Veils
 * beside it, Lines & Veils alone, Stars and Wishes, Questions, or a DDI; the shared timer on
 * the title line (spec 46c Decision 2).
 */
export function SessionZeroPage() {
  const { t } = useTranslation();
  const { roomId } = useParams<{ roomId: string }>();
  const { session, loading } = useSession();

  if (!roomId) return null;
  if (loading) return <FullPageLoader />;
  if (!session) return <SignInRequired>{t('sessionZero.signInRequired')}</SignInRequired>;
  return <SessionZeroContent roomId={roomId} />;
}

function SessionZeroContent({ roomId }: { roomId: string }) {
  const { t } = useTranslation();
  // A landing card's link (spec 55 Decision 9): `?session=` opens that
  // session, `?step=` that step of it. Read once, on open.
  const [searchParams] = useSearchParams();
  const linkedStep = useRef(searchParams.get('step'));
  // The round on the Retro board: null is the open one.
  const [roundId, setRoundId] = useState<string | null>(() => searchParams.get('session'));
  // A step this viewer opened (spec 47 Decision 5), while the table stays
  // where it was: once the Master moves it, every page follows.
  const [viewed, setViewed] = useState<{ id: string; current: string | null } | null>(null);
  const board = useSessionZero(roomId, roundId);
  const room = useRoom(roomId, true);
  const members = useMembers(roomId, true);
  const tags = useTags(roomId, true);
  const write = useSessionZeroWrite(roomId);
  const writable = !useReadOnly();
  const wide = useMediaQuery(BOARDS_SIDE_BY_SIDE_QUERY, true);
  // A deleted Session 0 (spec 46c Decision 3) has no closed round left to show.
  const glowing = useSessionZeroEvents(roomId, () => setRoundId(null));

  // The linked step, once its session is on screen, as if the viewer had opened it.
  useEffect(() => {
    const step = linkedStep.current;
    if (!step || !board.data) return;
    linkedStep.current = null;
    if (board.data.modules.some((module) => module.id === step)) {
      setViewed({ id: step, current: board.data.currentModuleId });
    }
  }, [board.data]);

  const pickRound = (id: string | null) => {
    setViewed(null);
    setRoundId(id);
  };
  const shown =
    board.data && shownModule(board.data, viewed?.current === board.data.currentModuleId ? viewed.id : null);

  const crumbs = room.data && [{ label: room.data.name, to: `/rooms/${roomId}` }];
  const context: BoardContextValue | null = board.data
    ? {
        board: viewOf(board.data, shown),
        module: shown,
        members: members.data ?? [],
        act: (request, onDone, preview) =>
          write.mutate(
            { write: request, preview: withView(preview, shown?.id) },
            {
              onError: notifyError,
              onSuccess: (next) => {
                // A deleted Session 0 (spec 46c Decision 3) has no rounds left to show.
                if (!next.started) setRoundId(null);
                onDone?.(next);
              },
            },
          ),
        busy: write.isPending,
        writable,
        glowing,
      }
    : null;

  return (
    <PageLayout
      backTo={`/rooms/${roomId}`}
      backLabel={t('roomLanding.home')}
      roomId={roomId}
      showIndex
      index={{ current: 'page_session_zero' }}
    >
      {/* Ticket 84 Decision 6: the same heading as every Room page; once started it holds the controls (ticket 490). */}
      {!context?.board.started && <PageHeading crumbs={crumbs} title={t('sessionZero.title')} />}
      {board.isPending && <SectionLoader />}
      {board.isError && <Text c="red">{t('sessionZero.loadError')}</Text>}
      {context && !context.board.started && (
        <Stack gap="sm" align="flex-start">
          <Text c="dimmed">{t('sessionZero.notStarted')}</Text>
          {writable && (
            <StartSessionZero
              canManage={context.board.canManage}
              busy={write.isPending}
              onStart={(modules) => context.act(boardWrites.start(modules))}
            />
          )}
        </Stack>
      )}
      {context?.board.started && (
        <BoardContext.Provider value={context}>
          <SessionZeroHeader
            crumbs={crumbs}
            readAtMs={board.dataUpdatedAt}
            onPick={pickRound}
            steps={
              <ModuleStepper
                onView={(id) => setViewed(id === null ? null : { id, current: context.board.currentModuleId })}
              />
            }
          />
          <BoardDnd>
            {shown?.kind === 'ddi' ? (
              <DdiBoard roomId={roomId} />
            ) : shown?.kind === 'poll' ? (
              <PollBoard />
            ) : shown?.kind === 'questions' ? (
              <QuestionsBoard roomId={roomId} tags={tags.data ?? []} />
            ) : shown?.kind === 'lines_veils' ? (
              <LinesVeilsBoard />
            ) : shown?.kind === 'stars_wishes' || shown?.linesVeilsLinked === false ? (
              // Stars and Wishes, or a Retro unlinked from Lines & Veils (spec 82): the board alone.
              <RetroBoard />
            ) : wide ? (
              <BoardsSplit left={<RetroBoard />} right={<LinesVeilsBoard />} />
            ) : (
              <Tabs defaultValue="retro" keepMounted={false}>
                <Tabs.List mb="sm" grow>
                  <Tabs.Tab value="retro">{t('sessionZero.retro.title')}</Tabs.Tab>
                  <Tabs.Tab value="linesVeils">{t('sessionZero.linesVeils.title')}</Tabs.Tab>
                </Tabs.List>
                <Tabs.Panel value="retro">
                  <RetroBoard />
                </Tabs.Panel>
                <Tabs.Panel value="linesVeils">
                  <LinesVeilsBoard />
                </Tabs.Panel>
              </Tabs>
            )}
          </BoardDnd>
        </BoardContext.Provider>
      )}
    </PageLayout>
  );
}

/**
 * The Room's one Lines & Veils board: Must, Veils and Lines, whatever the
 * round, as rows one under the other, against the Retro board's columns
 * (spec 46c Decision 11, `.sz-lines-veils`).
 */
function LinesVeilsBoard() {
  const { t } = useTranslation();
  const { board } = useBoard();
  return (
    <Box component="section" aria-label={t('sessionZero.linesVeils.title')} className="sz-lines-veils">
      {board.linesVeils.map((column) => (
        <LinesVeilsColumn key={column.id} column={column} />
      ))}
    </Box>
  );
}
