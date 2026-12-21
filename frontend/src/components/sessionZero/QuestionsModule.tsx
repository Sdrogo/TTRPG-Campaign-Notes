import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TrailLink } from '../TrailLink';
import { Link, useNavigate } from 'react-router-dom';
import {
  Accordion,
  Badge,
  Box,
  Button,
  Group,
  Modal,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import {
  EyeIcon,
  EyeSlashIcon,
  FileTextIcon,
  LockSimpleIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '../UserAvatar';
import { displayNameFor, findMember } from '../../lib/members';
import { useBackState } from '../../lib/backNav';
import {
  MAX_ANSWER_LENGTH,
  MAX_DOCUMENT_QUESTIONS,
  MAX_HINT_LENGTH,
  MAX_NAME_ANSWER_LENGTH,
  MAX_QUESTIONS,
  MAX_QUESTION_LENGTH,
  MAX_SUBTITLE_ANSWER_LENGTH,
  MAIN_DOCUMENT_TARGETS,
  QUESTION_TARGETS,
  boardWrites,
  questionsProblem,
  type QuestionDraft,
} from '../../lib/sessionZero';
import type { Tag } from '../../types/tag';
import type { Answer, Question, QuestionsStep, SessionZero, SessionZeroModule } from '../../types/sessionZero';
import { useBoard } from './boardContext';
import { EditorFooter, EditorRow, MoveButtons } from './StepEditor';
import { EmptyStep, SaveState, SettingRow, StepFinish, StepFrame, type SaveStatus } from './StepFrame';
import { TableStrip, type StripEntry } from './TableStrip';
import { useTouchClearable } from './touchClearable';

/** How long typing pauses before the answers are saved (Decision 10). */
export const ANSWER_SAVE_DELAY_MS = 800;

interface QuestionsBoardProps {
  roomId: string;
  /** The Room's Tags, for the Documents the answers make. */
  tags: Tag[];
}

/**
 * A Questions step (spec 47 Decisions 9-11, layout ticket #476): the Master
 * writes the questions and follows the answers, one row per Player; a Player
 * answers in a form saved as they type and makes their Document from it.
 */
export function QuestionsBoard({ roomId, tags }: QuestionsBoardProps) {
  const { t } = useTranslation();
  const { board, module, writable } = useBoard();
  const step = module?.questions;
  if (!module || !step) return null;
  const open = board.rounds.find((round) => round.id === board.roundId)?.closedAt === null;
  const editable = open && writable;
  return (
    <Box component="section" aria-label={t('sessionZero.modules.kinds.questions')} className="sz-questions">
      {board.canManage ? (
        <MasterQuestions roomId={roomId} tags={tags} module={module} step={step} editable={editable} />
      ) : (
        <PlayerQuestions roomId={roomId} module={module} step={step} editable={editable} />
      )}
    </Box>
  );
}

interface StepProps {
  roomId: string;
  module: SessionZeroModule;
  step: QuestionsStep;
  editable: boolean;
}

/** The Players' answer counts for the strip: done once every question has an answer, partly once one has. */
function answerEntries(step: QuestionsStep, userIds: string[], t: TFunction): StripEntry[] {
  const total = step.questions.length;
  return userIds.map((userId) => {
    const count = new Set(step.answers.filter((answer) => answer.userId === userId).map((answer) => answer.questionId)).size;
    if (count >= total) {
      return { userId, state: 'done', badge: t('sessionZero.questions.stateDone'), detail: t('sessionZero.questions.detailAll') };
    }
    if (count > 0) {
      return {
        userId,
        state: 'partial',
        badge: t('sessionZero.questions.statePartial'),
        detail: t('sessionZero.questions.detailSome', { count, total }),
      };
    }
    return { userId, state: 'pending', badge: t('sessionZero.questions.stateNone'), detail: t('sessionZero.questions.detailNone') };
  });
}

/** The Master's side: settings, the strip, the questions folded away, and every Player's answers. */
function MasterQuestions({ roomId, tags, module, step, editable }: StepProps & { tags: Tag[] }) {
  const { t } = useTranslation();
  const { act, busy, members, writable } = useBoard();
  const [editing, setEditing] = useState(false);
  const touchClear = useTouchClearable();
  const players = members.filter((member) => member.role === 'player');
  // Spec 70 Decisions 11-13: the Players' own Documents need a Name question; "New Document" ones don't.
  const hasName = step.questions.some((question) => question.target === 'name');
  const makesDocuments = hasName || step.questions.some((question) => question.target === 'document');
  const tagOptions = tags.map((tag) => ({ value: tag.id, label: tag.name }));
  const edit = editable && (
    <Button size="compact-sm" variant="default" leftSection={<PencilSimpleIcon size={14} aria-hidden="true" />} onClick={() => setEditing(true)}>
      {t('sessionZero.questions.edit')}
    </Button>
  );
  const editor = editing && <QuestionsEditor module={module} step={step} tags={tags} onClose={() => setEditing(false)} />;

  if (step.questions.length === 0) {
    return (
      <StepFrame title={t('sessionZero.questions.title')} actions={edit}>
        <EmptyStep title={t('sessionZero.questions.emptyTitle')} body={editable ? t('sessionZero.questions.emptyBody') : undefined}>
          {editable && (
            <Button size="compact-sm" leftSection={<PencilSimpleIcon size={14} aria-hidden="true" />} onClick={() => setEditing(true)}>
              {t('sessionZero.questions.write')}
            </Button>
          )}
        </EmptyStep>
        {editor}
      </StepFrame>
    );
  }

  const entries = answerEntries(
    step,
    players.map((player) => player.userId),
    t,
  );
  const settings = editable && (
    <Stack gap={0}>
      {hasName && (
        <SettingRow
          label={t('sessionZero.questions.tag')}
          description={t('sessionZero.questions.tagHint')}
          control={({ labelId, descriptionId }) => (
            <Select
              aria-labelledby={labelId}
              aria-describedby={descriptionId}
              w={200}
              placeholder={t('sessionZero.questions.noTag')}
              clearable
              {...touchClear(step.tagId)}
              data={tagOptions}
              value={step.tagId}
              disabled={busy}
              onChange={(value) => act(boardWrites.setQuestionsTag(module.id, value))}
            />
          )}
        />
      )}
      <SettingRow
        label={t('sessionZero.questions.bypass')}
        description={t('sessionZero.questions.bypassHint')}
        control={({ labelId, descriptionId }) => (
          <Switch
            aria-labelledby={labelId}
            aria-describedby={descriptionId}
            checked={step.playersBypassCreationRule}
            disabled={busy}
            onChange={(event) => act(boardWrites.setCreationBypass(module.id, event.currentTarget.checked))}
          />
        )}
      />
    </Stack>
  );
  return (
    <StepFrame
      title={t('sessionZero.questions.title')}
      actions={edit}
      settings={settings || undefined}
      strip={
        <TableStrip
          label={t('sessionZero.questions.progress', {
            count: entries.filter((entry) => entry.state === 'done').length,
            total: entries.length,
          })}
          done={entries.filter((entry) => entry.state === 'done').length}
          total={entries.length}
          entries={entries}
        />
      }
    >
      <Group justify="space-between" gap="xs" className="sz-questions-bar">
        <Group gap={6} wrap="nowrap" className="sz-readers">
          {step.answersRevealed ? <EyeIcon size={14} aria-hidden="true" /> : <EyeSlashIcon size={14} aria-hidden="true" />}
          <Text size="xs">{step.answersRevealed ? t('sessionZero.questions.revealedHint') : t('sessionZero.questions.privateHint')}</Text>
        </Group>
        {editable && (
          <Group gap="xs">
            <Button
              size="compact-sm"
              variant="default"
              leftSection={step.answersRevealed ? <EyeSlashIcon size={14} aria-hidden="true" /> : <EyeIcon size={14} aria-hidden="true" />}
              disabled={busy}
              onClick={() => act(boardWrites.revealAnswers(module.id, !step.answersRevealed))}
            >
              {step.answersRevealed ? t('sessionZero.questions.hide') : t('sessionZero.questions.reveal')}
            </Button>
            {makesDocuments && (
              <Button
                size="compact-sm"
                disabled={busy || step.creatable === 0}
                onClick={() => act(boardWrites.createEveryoneDocuments(module.id))}
              >
                {t('sessionZero.questions.createAll', { count: step.creatable })}
              </Button>
            )}
          </Group>
        )}
      </Group>
      <QuestionList step={step} tags={tags} />
      <AnswersByPlayer
        roomId={roomId}
        module={module}
        step={step}
        userIds={players.map((player) => player.userId)}
        canEdit={writable}
      />
      {editor}
    </StepFrame>
  );
}

/** "Le domande (N)": the questions folded into one row, with where each answer goes once opened. */
function QuestionList({ step, tags }: { step: QuestionsStep; tags: Tag[] }) {
  const { t } = useTranslation();
  const targets = [...new Set(step.questions.map((question) => t(`sessionZero.questions.targets.${question.target}`)))];
  return (
    <Accordion variant="separated" chevronPosition="left" className="sz-question-list">
      <Accordion.Item value="questions">
        <Accordion.Control>
          <Group justify="space-between" wrap="nowrap" gap="sm">
            <Group gap={6} wrap="nowrap">
              <Text size="sm" fw={600}>
                {t('sessionZero.questions.list')}
              </Text>
              <Text size="sm" c="dimmed">
                {step.questions.length}
              </Text>
            </Group>
            <Text size="xs" c="dimmed" className="sz-hide-phone" lineClamp={1}>
              {targets.join(', ')}
            </Text>
          </Group>
        </Accordion.Control>
        <Accordion.Panel>
          <Stack gap={0}>
            {step.questions.map((question, index) => {
              const tag = tags.find((candidate) => candidate.id === question.tagId);
              return (
                <Group key={question.id} gap="sm" wrap="nowrap" align="flex-start" className="sz-question-line">
                  <Text size="xs" c="dimmed" ff="monospace" pt={2}>
                    {index + 1}
                  </Text>
                  <Box style={{ minWidth: 0 }}>
                    <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                      {question.body}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {t(`sessionZero.questions.targets.${question.target}`)}
                      {tag && ` · ${tag.name}`}
                    </Text>
                    {question.hint && (
                      <Text size="xs" c="dimmed" fs="italic">
                        {question.hint}
                      </Text>
                    )}
                  </Box>
                </Group>
              );
            })}
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}

/** One closed row per Player: how many questions they answered, their answers and their Document. */
function AnswersByPlayer({
  roomId,
  module,
  step,
  userIds,
  canEdit = false,
}: {
  roomId: string;
  module: SessionZeroModule;
  step: QuestionsStep;
  userIds: string[];
  /** The Master edits the answers in place (spec 70), in an open or closed session. */
  canEdit?: boolean;
}) {
  const { t } = useTranslation();
  const { members } = useBoard();
  if (userIds.length === 0) return null;
  return (
    <Accordion variant="separated" multiple chevronPosition="left" className="sz-answers">
      {userIds.map((userId) => {
        const answers = new Map(
          step.answers.filter((answer) => answer.userId === userId).map((answer) => [answer.questionId, answer]),
        );
        const document = step.documents.find((link) => link.userId === userId && link.questionId === null);
        const name = displayNameFor(members, userId);
        return (
          <Accordion.Item key={userId} value={userId}>
            <Accordion.Control>
              <Group gap="sm" wrap="nowrap">
                <span aria-hidden="true" style={{ display: 'inline-flex' }}>
                  <UserAvatar user={findMember(members, userId)} size={28} />
                </span>
                <Text size="sm" fw={600}>
                  {name}
                </Text>
                <Text size="xs" c="dimmed">
                  {t('sessionZero.questions.answered', { count: answers.size, total: step.questions.length })}
                </Text>
              </Group>
            </Accordion.Control>
            <Accordion.Panel>
              <Stack gap="sm">
                {document && (
                  <Button
                    component={TrailLink}
                    to={`/rooms/${roomId}/documents/${document.documentId}`}
                    size="compact-sm"
                    variant="light"
                    leftSection={<FileTextIcon size={14} aria-hidden="true" />}
                    style={{ alignSelf: 'flex-end' }}
                  >
                    {t('sessionZero.questions.openDocument')}
                  </Button>
                )}
                {canEdit ? (
                  <MasterAnswerFields module={module} step={step} userId={userId} name={name} saved={answers} />
                ) : (
                  step.questions.map((question) => (
                    <ReadAnswer key={question.id} question={question} answer={answers.get(question.id)} />
                  ))
                )}
              </Stack>
            </Accordion.Panel>
          </Accordion.Item>
        );
      })}
    </Accordion>
  );
}

/** A Player's answers as the Master edits them (spec 70), with the save state under them. */
function MasterAnswerFields({
  module,
  step,
  userId,
  name,
  saved,
}: {
  module: SessionZeroModule;
  step: QuestionsStep;
  userId: string;
  name: string;
  saved: Map<string, Answer>;
}) {
  const { t } = useTranslation();
  const { act } = useBoard();
  const [status, setStatus] = useState<SaveStatus>('idle');
  return (
    <>
      <Text size="xs" c="dimmed">
        {t('sessionZero.questions.masterEdits')}
      </Text>
      <AnswerFields
        questions={step.questions}
        saved={saved}
        editable
        privacyEditable={false}
        onStatus={setStatus}
        save={(changed, done) =>
          act(
            boardWrites.saveAnswersFor(
              module.id,
              userId,
              changed.map(({ questionId, body }) => ({ questionId, body })),
            ),
            done,
          )
        }
      />
      <SaveState status={status} savedText={t('sessionZero.questions.savedFor', { name })} />
    </>
  );
}

function ReadAnswer({ question, answer }: { question: Question; answer: Answer | undefined }) {
  const { t } = useTranslation();
  return (
    <Box>
      <Text size="xs" c="dimmed">
        {question.body}
        {answer?.notePrivate && question.target === 'note' && ` · ${t('sessionZero.questions.private')}`}
      </Text>
      <Text size="sm" style={{ whiteSpace: 'pre-wrap' }} c={answer ? undefined : 'dimmed'}>
        {answer?.body ?? '—'}
      </Text>
    </Box>
  );
}

interface LocalAnswer {
  body: string;
  notePrivate: boolean;
}

/**
 * A Player's side: a lead line, one card per question saved as they type
 * (Decision 10), then the box with "Create my Document" once the Name
 * question is answered (Decision 11) and the save state (a fixed bar on a
 * phone, ticket #476 variant A), and everyone's answers once revealed.
 */
function PlayerQuestions({ roomId, module, step, editable }: StepProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const backState = useBackState();
  const { act, busy, members } = useBoard();
  const [status, setStatus] = useState<SaveStatus>('idle');
  const mine = step.documents.find((link) => link.mine && link.questionId === null);
  const nameQuestion = step.questions.find((question) => question.target === 'name');
  const named = step.answers.some((answer) => answer.mine && answer.questionId === nameQuestion?.id);
  // Spec 70 Decision 12: with no Name question, only standalone "New Document" ones are made.
  const unmadeExtra = step.questions.some(
    (question) =>
      question.target === 'document' &&
      step.answers.some((answer) => answer.mine && answer.questionId === question.id) &&
      !step.documents.some((link) => link.mine && link.questionId === question.id),
  );
  const others = members
    .filter((member) => member.role === 'player')
    .map((member) => member.userId)
    .filter((userId) => step.answers.some((answer) => answer.userId === userId && !answer.mine));
  const saved = new Map(step.answers.filter((answer) => answer.mine).map((answer) => [answer.questionId, answer]));

  const create = () =>
    act(boardWrites.createMyDocument(module.id), (next: SessionZero) => {
      const made = next.modules
        .find((candidate) => candidate.id === module.id)
        ?.questions?.documents.find((link) => link.mine && link.questionId === null);
      if (made)
        navigate(`/rooms/${roomId}/documents/${made.documentId}`, {
          state: backState,
        });
    });

  if (step.questions.length === 0) {
    return (
      <StepFrame title={t('sessionZero.questions.title')}>
        <EmptyStep title={t('sessionZero.questions.nonePlayer')} />
      </StepFrame>
    );
  }

  const progress = editable && (
    <>
      <SaveState status={status} />
      <Text size="xs" c="dimmed">
        {t('sessionZero.questions.answeredMine', { count: saved.size, total: step.questions.length })}
      </Text>
    </>
  );
  let finish: ReactNode = null;
  if (nameQuestion) {
    if (mine) {
      finish = (
        <StepFinish
          done
          title={t('sessionZero.questions.finishDone')}
          status={progress}
          action={
            <Button component={Link} to={`/rooms/${roomId}/documents/${mine.documentId}`} state={backState} variant="light">
              {t('sessionZero.questions.openMine')}
            </Button>
          }
        />
      );
    } else if (step.canCreate && editable) {
      finish = (
        <StepFinish
          title={t('sessionZero.questions.finishName')}
          hint={t('sessionZero.questions.finishLater')}
          status={progress}
          action={
            <Button disabled={busy} onClick={create}>
              {t('sessionZero.questions.createMine')}
            </Button>
          }
        />
      );
    } else if (editable) {
      finish = (
        <StepFinish title={named ? t('sessionZero.questions.masterCreates') : t('sessionZero.questions.nameFirst')} status={progress} />
      );
    }
  } else if (step.canCreate && editable) {
    finish = (
      <StepFinish
        status={progress}
        action={
          <Button disabled={busy} onClick={() => act(boardWrites.createMyDocument(module.id))}>
            {t('sessionZero.questions.createMineExtras')}
          </Button>
        }
      />
    );
  } else if (editable) {
    finish = <StepFinish title={unmadeExtra ? t('sessionZero.questions.masterCreatesExtras') : undefined} status={progress} />;
  }

  return (
    <StepFrame title={t('sessionZero.questions.title')}>
      {editable && (
        <Text size="sm" c="dimmed" maw="40rem">
          {t('sessionZero.questions.lead')}
        </Text>
      )}
      <AnswerFields
        questions={step.questions}
        saved={saved}
        editable={editable}
        privacyEditable
        numbered
        onStatus={setStatus}
        save={(answers, done) => act(boardWrites.saveAnswers(module.id, answers), done)}
      />
      {finish}
      {step.answersRevealed && others.length > 0 && (
        <Stack gap="xs">
          <Title order={3} fz="h5">
            {t('sessionZero.questions.everyone')}
          </Title>
          <AnswersByPlayer roomId={roomId} module={module} step={step} userIds={others} />
        </Stack>
      )}
    </StepFrame>
  );
}

/** An answer as the server compares it: spaces collapsed, ends trimmed, and the Private tick. */
function comparable(answer: { body: string; notePrivate: boolean }): string {
  return `${answer.body.split(/\s+/).join(' ').trim()}|${answer.notePrivate}`;
}

function storedText(answer: Answer | undefined): string {
  return answer ? comparable(answer) : comparable({ body: '', notePrivate: false });
}

interface AnswerFieldsProps {
  questions: Question[];
  /** The stored answers, by question id. */
  saved: Map<string, Answer>;
  editable: boolean;
  /** Whether the Private tick of a Note answer can change (the Player's choice only, spec 70 Decision 3). */
  privacyEditable: boolean;
  /** The Player's own form numbers its cards (design 02). */
  numbered?: boolean;
  /** Sends the answers; `done` runs once they are stored. */
  save: (answers: (LocalAnswer & { questionId: string })[], done: () => void) => void;
  /** Where the answers stand, for the save state ("Salvataggio…", "Salvato"). */
  onStatus?: (status: SaveStatus) => void;
}

/**
 * One card per question; changes are sent once typing pauses, when a field
 * is left, and when the fields go away. What was typed stays on screen
 * while it is being typed or sent; a field nobody is typing in follows the
 * stored answer, so the Master's edits reach the Player's open form (spec 70
 * Decision 6).
 */
function AnswerFields({ questions, saved, editable, privacyEditable, numbered = false, save, onStatus }: AnswerFieldsProps) {
  const { t } = useTranslation();
  const [local, setLocal] = useState<Record<string, LocalAnswer>>({});
  const pending = useRef<Record<string, LocalAnswer>>({});
  const focused = useRef<string | null>(null);
  // Fields whose text was sent: what was stored when it was, and what was sent.
  const sent = useRef<Record<string, { before: string; text: string }>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Saves sent and not answered yet: "Salvato" waits for all of them.
  const inFlight = useRef(0);
  const status = useRef(onStatus);
  useEffect(() => {
    status.current = onStatus;
  });

  const flush = () => {
    clearTimeout(timer.current);
    const answers = Object.entries(pending.current).map(([questionId, answer]) => ({ questionId, ...answer }));
    pending.current = {};
    if (answers.length === 0) return;
    for (const answer of answers) {
      sent.current[answer.questionId] = { before: storedText(saved.get(answer.questionId)), text: comparable(answer) };
    }
    inFlight.current += 1;
    save(answers, () => {
      inFlight.current -= 1;
      if (inFlight.current === 0 && Object.keys(pending.current).length === 0) status.current?.('saved');
    });
  };
  // What is still unsent goes when the fields do (another step, another page).
  const latestFlush = useRef(flush);
  useEffect(() => {
    latestFlush.current = flush;
  });
  useEffect(() => () => latestFlush.current(), []);

  // When the stored answers change, fields nobody is typing in and with
  // nothing left to send show them again. A sent field waits until its own
  // stored answer changes (our save stored, or someone else's edit since):
  // no callback is needed, so a failed or overlapping save never pins it.
  useEffect(() => {
    setLocal((previous) => {
      const kept = Object.fromEntries(
        Object.entries(previous).filter(([questionId]) => {
          if (questionId === focused.current || questionId in pending.current) return true;
          const mark = sent.current[questionId];
          if (mark && storedText(saved.get(questionId)) === mark.before && mark.before !== mark.text) return true;
          delete sent.current[questionId];
          return false;
        }),
      );
      return Object.keys(kept).length === Object.keys(previous).length ? previous : kept;
    });
  }, [saved]);

  const valueOf = (question: Question): LocalAnswer => {
    const stored = saved.get(question.id);
    return (
      local[question.id] ?? {
        body: stored?.body ?? '',
        notePrivate: stored?.notePrivate ?? false,
      }
    );
  };
  const change = (question: Question, value: LocalAnswer, now = false) => {
    setLocal((previous) => ({ ...previous, [question.id]: value }));
    pending.current[question.id] = value;
    status.current?.('saving');
    clearTimeout(timer.current);
    if (now) flush();
    else timer.current = setTimeout(() => latestFlush.current(), ANSWER_SAVE_DELAY_MS);
  };

  return (
    <Stack gap="sm">
      {questions.map((question, index) => {
        const value = valueOf(question);
        const field = {
          label: (
            <>
              {numbered && (
                <span className="sz-q-number" aria-hidden="true">
                  {index + 1}
                </span>
              )}
              {question.body}
            </>
          ),
          description: (
            <>
              <span className="sz-q-where">{t(`sessionZero.questions.goesTo.${question.target}`)}</span>
              {question.hint && <span className="sz-q-hint">{question.hint}</span>}
            </>
          ),
          placeholder: editable ? t('sessionZero.questions.placeholder') : undefined,
          value: value.body,
          readOnly: !editable,
          onFocus: () => {
            focused.current = question.id;
          },
          onBlur: () => {
            focused.current = null;
            flush();
          },
        };
        const isPrivate = value.notePrivate;
        return (
          <Paper key={question.id} withBorder radius="md" p="sm" className="sz-answer-card">
            <Stack gap={6}>
              {question.target === 'name' || question.target === 'subtitle' ? (
                <TextInput
                  {...field}
                  maxLength={question.target === 'name' ? MAX_NAME_ANSWER_LENGTH : MAX_SUBTITLE_ANSWER_LENGTH}
                  onChange={(event) => change(question, { ...value, body: event.currentTarget.value })}
                />
              ) : (
                <Textarea
                  {...field}
                  autosize
                  minRows={2}
                  maxLength={MAX_ANSWER_LENGTH}
                  onChange={(event) => change(question, { ...value, body: event.currentTarget.value })}
                />
              )}
              {question.target === 'note' && (
                <Button
                  size="compact-sm"
                  variant={isPrivate ? 'light' : 'default'}
                  color={isPrivate ? 'grape' : undefined}
                  className="sz-private-toggle"
                  leftSection={isPrivate ? <LockSimpleIcon size={14} aria-hidden="true" /> : <EyeIcon size={14} aria-hidden="true" />}
                  aria-pressed={isPrivate}
                  disabled={!editable || !privacyEditable}
                  onClick={() => change(question, { ...value, notePrivate: !isPrivate }, true)}
                >
                  {isPrivate ? t('sessionZero.questions.privateOn') : t('sessionZero.questions.privateOff')}
                </Button>
              )}
            </Stack>
          </Paper>
        );
      })}
    </Stack>
  );
}

interface DraftRow extends QuestionDraft {
  key: number;
}

/** What the editor would save, to tell whether anything changed. */
function draftSignature(rows: DraftRow[]): string {
  return JSON.stringify(rows.map(({ key: _key, ...row }) => row));
}

/**
 * "Edit questions" (Decision 9): the whole list, saved together; a question
 * removed takes its answers with it. The first question added asks for the
 * Name, the next ones for the description. One folded row per question, one
 * open at a time (ticket #476). A click outside doesn't close it, and
 * closing with unsaved changes asks first.
 */
function QuestionsEditor({
  module,
  step,
  tags,
  onClose,
}: {
  module: SessionZeroModule;
  step: QuestionsStep;
  tags: Tag[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { act, busy } = useBoard();
  const nextKey = useRef(step.questions.length);
  const [rows, setRows] = useState<DraftRow[]>(() =>
    step.questions.map((question, key) => ({
      key,
      id: question.id,
      body: question.body,
      hint: question.hint ?? '',
      target: question.target,
      tagId: question.tagId,
    })),
  );
  const [initial] = useState(() => draftSignature(rows));
  const [leaving, setLeaving] = useState(false);
  const [openKey, setOpenKey] = useState<number | null>(null);
  const phone = useMediaQuery('(max-width: 48em)', false, {
    getInitialValueInEffect: false,
  });
  const touchClear = useTouchClearable();
  const problem = questionsProblem(rows);
  // Unsaved questions are only dropped once the Master says so.
  const close = () => (draftSignature(rows) === initial ? onClose() : setLeaving(true));
  const update = (key: number, changes: Partial<QuestionDraft>) =>
    setRows((previous) => previous.map((row) => (row.key === key ? { ...row, ...changes } : row)));
  const move = (index: number, to: number) =>
    setRows((previous) => {
      const next = previous.filter((_, other) => other !== index);
      next.splice(to, 0, previous[index]);
      return next;
    });
  const add = () => {
    // An empty list starts with the Name question; without one, a new
    // question can't fill a Document (spec 70 Decisions 11 and 14).
    const target = rows.length === 0 ? 'name' : rows.some((row) => row.target === 'name') ? 'description' : 'none';
    const key = nextKey.current++;
    setRows([...rows, { key, id: null, body: '', hint: '', target, tagId: null }]);
    setOpenKey(key);
  };
  const named = rows.some((row) => row.target === 'name');
  // Without a Name question, Subtitle, Description and Note have no Document to fill (spec 70 Decision 11).
  const targetsFor = (current: QuestionDraft['target']) =>
    QUESTION_TARGETS.map((value) => ({
      value,
      label: t(`sessionZero.questions.targets.${value}`),
      disabled: !named && value !== current && MAIN_DOCUMENT_TARGETS.includes(value),
    }));
  const tagOptions = tags.map((tag) => ({ value: tag.id, label: tag.name }));

  return (
    <Modal
      opened
      onClose={close}
      title={t('sessionZero.questions.edit')}
      size="xl"
      fullScreen={phone}
      closeOnClickOutside={false}
      centered
      classNames={{ content: 'sz-editor-modal' }}
    >
      <Stack gap="sm">
        <Text size="xs" c="dimmed">
          {t('sessionZero.questions.editHint')}
        </Text>
        {rows.map((row, index) => {
          const tag = tags.find((candidate) => candidate.id === row.tagId);
          return (
            <EditorRow
              key={row.key}
              index={index}
              count={rows.length}
              text={row.body || t('sessionZero.questions.number', { number: index + 1 })}
              summary={
                <Badge variant="light" color="gray">
                  {t(`sessionZero.questions.targets.${row.target}`)}
                  {row.target === 'document' && tag && ` · ${tag.name}`}
                </Badge>
              }
              open={openKey === row.key}
              phone={phone}
              onToggle={() => setOpenKey(openKey === row.key ? null : row.key)}
              move={move}
            >
              <Stack gap="xs">
                <TextInput
                  label={t('sessionZero.questions.question')}
                  value={row.body}
                  maxLength={MAX_QUESTION_LENGTH}
                  onChange={(event) => update(row.key, { body: event.currentTarget.value })}
                />
                <TextInput
                  label={t('sessionZero.questions.hint')}
                  value={row.hint}
                  maxLength={MAX_HINT_LENGTH}
                  onChange={(event) => update(row.key, { hint: event.currentTarget.value })}
                />
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs" verticalSpacing="xs" className="sz-editor-pair">
                  <Select
                    label={t('sessionZero.questions.target')}
                    allowDeselect={false}
                    data={targetsFor(row.target)}
                    value={row.target}
                    onChange={(value) => update(row.key, { target: value as QuestionDraft['target'] })}
                  />
                  {row.target === 'document' && (
                    <Select
                      label={t('sessionZero.questions.documentTag')}
                      placeholder={t('sessionZero.questions.noTag')}
                      clearable
                      {...touchClear(row.tagId)}
                      data={tagOptions}
                      value={row.tagId}
                      onChange={(value) => update(row.key, { tagId: value })}
                    />
                  )}
                </SimpleGrid>
                <Group justify={phone ? 'space-between' : 'flex-end'} gap="xs">
                  {phone && <MoveButtons index={index} count={rows.length} move={move} />}
                  <Button
                    size="compact-sm"
                    variant="subtle"
                    color="danger"
                    leftSection={<TrashIcon size={14} aria-hidden="true" />}
                    onClick={() => setRows(rows.filter((other) => other.key !== row.key))}
                  >
                    {t('sessionZero.questions.remove')}
                  </Button>
                </Group>
              </Stack>
            </EditorRow>
          );
        })}
        <Group justify="space-between">
          <Button
            size="xs"
            variant="default"
            leftSection={<PlusIcon size={16} />}
            disabled={rows.length >= MAX_QUESTIONS}
            onClick={add}
          >
            {t('sessionZero.questions.add')}
          </Button>
          {problem && (
            <Text size="xs" c="red">
              {t(problem, { max: MAX_DOCUMENT_QUESTIONS })}
            </Text>
          )}
        </Group>
        <EditorFooter
          leaving={leaving}
          onKeep={() => setLeaving(false)}
          onDiscard={onClose}
          onCancel={close}
          saveDisabled={busy || problem !== null}
          onSave={() => act(boardWrites.setQuestions(module.id, rows), onClose)}
        />
      </Stack>
    </Modal>
  );
}

