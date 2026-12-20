import { act as act_, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ANSWER_SAVE_DELAY_MS, QuestionsBoard } from '../../../components/sessionZero/QuestionsModule';
import { BoardContext } from '../../../components/sessionZero/boardContext';
import { boardWrites, shownModule, toSessionZero, viewOf, type RawSessionZero } from '../../../lib/sessionZero';
import { rawSessionZero } from '../../fixtures';
import { renderWithProviders } from '../../utils';
import type { Tag } from '../../../types/tag';
import { matchMediaQueries } from '../../media';
import { CLEAR_44, clearButtonSize, members, mockPhone, renderBoard } from './harness';

const tags: Tag[] = [
  { id: 'tag-pc', name: 'PC', category: null, mainPosition: null },
  { id: 'tag-npc', name: 'NPC', category: null, mainPosition: null },
];

const questions = [
  { id: 'q-name', position: 0, body: 'Come ti chiami?', hint: 'Il nome del tuo PG', target: 'name', tag_id: null },
  { id: 'q-sub', position: 1, body: 'In due parole?', hint: null, target: 'subtitle', tag_id: null },
  { id: 'q-desc', position: 2, body: 'Da dove vieni?', hint: null, target: 'description', tag_id: null },
  { id: 'q-note', position: 3, body: 'Un segreto?', hint: null, target: 'note', tag_id: null },
  { id: 'q-npc', position: 4, body: 'Un PNG legato a te?', hint: null, target: 'document', tag_id: 'tag-npc' },
];

function answer(questionId: string, body: string, overrides: Record<string, unknown> = {}) {
  return {
    question_id: questionId,
    user_id: 'user-2',
    body,
    note_private: false,
    updated_at: '2026-10-28T09:00:00Z',
    mine: false,
    ...overrides,
  };
}

/** A session whose current step is a Questions one, with `overrides` on its content. */
function questionsBoard(overrides: Record<string, unknown> = {}, board: Record<string, unknown> = {}) {
  return {
    modules: [
      {
        id: 'm-q',
        kind: 'questions',
        position: 0,
        columns: [],
        questions: {
          tag_id: 'tag-pc',
          answers_revealed: false,
          players_bypass_creation_rule: true,
          questions,
          answers: [],
          documents: [],
          can_create: false,
          creatable: 0,
          ...overrides,
        },
      },
    ],
    current_module_id: 'm-q',
    ...board,
  };
}

const closed = [{ id: 'round-1', number: 1, title: null, started_at: '2026-10-01T09:00:00Z', closed_at: '2026-10-20T09:00:00Z' }];

function renderQuestions(options: Parameters<typeof renderBoard>[1] = {}) {
  return renderBoard(
    <Routes>
      <Route path="/" element={<QuestionsBoard roomId="room-1" tags={tags} />} />
      <Route path="/rooms/room-1/documents/:documentId" element={<p>Pagina del Documento</p>} />
    </Routes>,
    options,
  );
}

describe('QuestionsBoard', () => {
  it('shows nothing on a step that is not a Questions one', () => {
    renderBoard(<QuestionsBoard roomId="room-1" tags={tags} />);
    expect(screen.queryByRole('region', { name: 'Domande' })).not.toBeInTheDocument();
  });
});

describe('QuestionsBoard for the Master', () => {
  const master = (overrides: Record<string, unknown> = {}, board: Record<string, unknown> = {}) =>
    questionsBoard(overrides, { can_manage: true, ...board });

  // Spec 47 Decision 9: the questions and where each answer goes, folded into one row (ticket #476).
  it('folds the questions into one row, with where each answer goes', async () => {
    const { user } = renderQuestions({ board: master() });
    const section = screen.getByRole('region', { name: 'Domande' });
    expect(within(section).getByRole('heading', { level: 2, name: 'Domande' })).toBeInTheDocument();
    const fold = screen.getByRole('button', { name: /Le domande/ });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    expect(fold).toHaveTextContent('5');
    expect(fold).toHaveTextContent('Nome, Sottotitolo, Descrizione, Nota, Nuovo Documento');
    await user.click(fold);
    expect(section).toHaveTextContent('Come ti chiami?');
    expect(section).toHaveTextContent('Il nome del tuo PG');
    expect(section).toHaveTextContent('Nuovo Documento · NPC');
  });

  // Ticket #476 AC2: the Tag and the creation switch live in the settings, closed when the step opens.
  it('changes the settings at once from the settings panel, closed at first', async () => {
    const { act, user } = renderQuestions({ board: master() });
    expect(screen.queryByRole('combobox', { name: 'Tag dei Documenti dei Player' })).not.toBeInTheDocument();
    const settings = screen.getByRole('button', { name: 'Impostazioni' });
    expect(settings).toHaveAttribute('aria-expanded', 'false');
    await user.click(settings);
    expect(settings).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Lo ricevono i Documenti creati dalle risposte, per ritrovarli insieme.')).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Tag dei Documenti dei Player' }));
    await user.click(await screen.findByRole('option', { name: 'NPC' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.setQuestionsTag('m-q', 'tag-npc'));

    await user.click(screen.getByRole('switch', { name: 'I Player creano i propri Documenti' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.setCreationBypass('m-q', false));
    await user.click(settings);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  // AC9 (QA #482): on a touch screen the Tag's "x" is 44px, written on the button itself.
  it('gives the Tag a 44px "x" on a touch screen', async () => {
    const restore = matchMediaQueries(['(pointer: coarse)']);
    try {
      const { user } = renderQuestions({ board: master() });
      await user.click(screen.getByRole('button', { name: 'Impostazioni' }));
      expect(clearButtonSize(screen.getByRole('combobox', { name: 'Tag dei Documenti dei Player' }))).toBe(CLEAR_44);
    } finally {
      restore();
    }
  });

  // AC3: how many answered everything, at a glance; each Player's state one click away.
  it('sums up the answers in the table strip, the detail one click away', async () => {
    const roomMembers = [
      ...members,
      { ...members[0], userId: 'user-3', displayName: 'Carlo' },
      { ...members[0], userId: 'user-4', displayName: 'Dora' },
    ];
    const all = questions.map((question) => answer(question.id, 'Sì', { user_id: 'user-3' }));
    const { user } = renderQuestions({
      board: master({ answers: [answer('q-name', 'Ireena'), answer('q-desc', 'Barovia'), ...all] }),
      roomMembers,
    });
    expect(screen.getByText('Hanno risposto a tutto: 1 su 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dettagli' }));
    const row = (name: string) => document.querySelector(`.sz-strip-details`)!.querySelectorAll('.sz-strip-detail')[
      ['Bianca', 'Carlo', 'Dora'].indexOf(name)
    ] as HTMLElement;
    expect(row('Bianca')).toHaveTextContent('Bianca2 di 5In corso');
    expect(row('Carlo')).toHaveTextContent('Carlotutte le risposteFatto');
    expect(row('Dora')).toHaveTextContent('Doranessuna rispostaNon ancora');
    expect(row('Carlo').querySelector('.sz-strip-avatar')).toHaveAttribute('data-state', 'done');
    expect(row('Bianca').querySelector('.sz-strip-avatar')).toHaveAttribute('data-state', 'partial');
    expect(row('Dora').querySelector('.sz-strip-avatar')).toHaveAttribute('data-state', 'pending');
  });

  // Decisions 10 and 11: every Player's answers, reveal, and "everyone's Documents".
  it('follows the answers, reveals them and creates everyone\'s Documents', async () => {
    const board = master({
      answers: [answer('q-name', 'Ireena'), answer('q-note', 'Sono una sposa di vampiro', { note_private: true })],
      documents: [{ user_id: 'user-2', question_id: null, document_id: 'doc-9', mine: false }],
      creatable: 2,
    });
    const { act, user } = renderQuestions({ board });
    expect(screen.getByText('Ogni Player vede solo le proprie risposte.')).toBeInTheDocument();

    // The avatar's initials stay out of the row's name.
    const player = screen.getByRole('button', { name: 'Bianca 2/5 risposte' });
    expect(player).toHaveAttribute('aria-expanded', 'false');
    expect(player).toHaveTextContent('2/5 risposte');
    await user.click(player);
    // Spec 70: the Master's view of the answers is editable in place.
    expect(await screen.findByRole('textbox', { name: 'Come ti chiami?' })).toHaveValue('Ireena');
    expect(screen.getByRole('button', { name: 'Privata: la leggete solo tu e il Master' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Apri il Documento').closest('a')).toHaveAttribute('href', '/rooms/room-1/documents/doc-9');

    await user.click(screen.getByRole('button', { name: 'Rivela le risposte' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.revealAnswers('m-q', true));
    await user.click(screen.getByRole('button', { name: 'Crea i Documenti di tutti (2)' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.createEveryoneDocuments('m-q'));
  });

  it('hides revealed answers again, and has nobody to create for', async () => {
    const { act, user } = renderQuestions({ board: master({ answers_revealed: true }) });
    expect(screen.getByText('Tutti i membri vedono le risposte di tutti.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crea i Documenti di tutti (0)' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Nascondi le risposte' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.revealAnswers('m-q', false));
  });

  // Design 08: no strip and no settings until there is something to follow.
  it('says when there are no questions yet, or no Players', async () => {
    const { user } = renderQuestions({ board: master({ questions: [] }) });
    expect(screen.getByText('Ancora nessuna domanda.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Impostazioni' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Hanno risposto/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Scrivi le domande' }));
    expect(await screen.findByRole('dialog', { name: 'Modifica domande' })).toBeInTheDocument();
    cleanup();

    renderQuestions({ board: master({ questions: [] }, { rounds: closed }) });
    expect(screen.getByText('Ancora nessuna domanda.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Scrivi le domande' })).not.toBeInTheDocument();
    cleanup();

    renderQuestions({ board: master(), roomMembers: [] });
    expect(screen.getByText('Nessun Player nella Stanza. Invita qualcuno dalla pagina della Stanza.')).toBeInTheDocument();
  });

  it('only shows a closed session\'s questions, but still edits its answers', async () => {
    const { act, user } = renderQuestions({ board: master({ answers: [answer('q-name', 'Ireena')] }, { rounds: closed }) });
    expect(screen.queryByRole('button', { name: 'Modifica domande' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Impostazioni' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rivela le risposte' })).not.toBeInTheDocument();
    // Spec 70 Decision 8: the Master fixes a past session's answers too.
    await user.click(screen.getByRole('button', { name: /Bianca/ }));
    await user.type(await screen.findByRole('textbox', { name: 'Da dove vieni?' }), 'Barovia');
    await user.tab();
    expect(act).toHaveBeenLastCalledWith(
      boardWrites.saveAnswersFor('m-q', 'user-2', [{ questionId: 'q-desc', body: 'Barovia' }]),
      expect.any(Function),
    );
  });

  // Spec 70: the Master writes, changes and clears a Player's answers; the Private tick stays theirs.
  it('edits a Player\'s answers in place, saved as they type, with the save state', async () => {
    const board = master({ answers: [answer('q-name', 'Ireena'), answer('q-note', 'Un segreto', { note_private: true })] });
    const { act, user } = renderQuestions({ board });
    await user.click(screen.getByRole('button', { name: /Bianca/ }));
    expect(screen.getByText('Le modifiche si salvano mentre scrivi. Il Player le vede subito.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Privata: la leggete solo tu e il Master' })).toBeDisabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    const name = screen.getByRole('textbox', { name: 'Come ti chiami?' });
    await user.clear(name);
    await user.type(name, 'Ireena Kolyana');
    expect(act).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Salvataggio…');
    await vi.waitFor(
      () =>
        expect(act).toHaveBeenLastCalledWith(
          boardWrites.saveAnswersFor('m-q', 'user-2', [{ questionId: 'q-name', body: 'Ireena Kolyana' }]),
          expect.any(Function),
        ),
      { timeout: ANSWER_SAVE_DELAY_MS * 3 },
    );
    // The timer's save re-renders after the write is called: wait for it rather than race it.
    await vi.waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Salvato. Bianca vede subito le tue modifiche.'),
    );
    await user.clear(screen.getByRole('textbox', { name: 'Un segreto?' }));
    await user.tab();
    expect(act).toHaveBeenLastCalledWith(
      boardWrites.saveAnswersFor('m-q', 'user-2', [{ questionId: 'q-note', body: '' }]),
      expect.any(Function),
    );
  });

  it('only reads the answers while previewing the Room as a member', async () => {
    const board = master({ answers: [answer('q-name', 'Ireena'), answer('q-note', 'Un segreto', { note_private: true })] });
    const { user } = renderQuestions({ board, writable: false });
    await user.click(screen.getByRole('button', { name: /Bianca/ }));
    expect(screen.queryByRole('textbox', { name: 'Come ti chiami?' })).not.toBeInTheDocument();
    expect(screen.getByText('Ireena')).toBeInTheDocument();
    expect(screen.getByText('Un segreto? · Privata')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(3);
  });
});

describe('Edit questions', () => {
  async function openEditor(overrides: Record<string, unknown> = {}) {
    const rendered = renderQuestions({ board: questionsBoard(overrides, { can_manage: true }) });
    await rendered.user.click(screen.getByRole('button', { name: 'Modifica domande' }));
    return { ...rendered, dialog: await screen.findByRole('dialog', { name: 'Modifica domande' }) };
  }
  /** The folded row of question `number`, named by its text. */
  const rowToggle = (dialog: HTMLElement, number: number, text: string) =>
    within(dialog).getByRole('button', { name: new RegExp(`^${number} ${text}`) });

  it('edits, reorders, removes and adds questions, then saves them together', async () => {
    const { act, user, dialog } = await openEditor({ questions: questions.slice(0, 2) });
    // One folded row per question, with where its answer goes.
    expect(rowToggle(dialog, 1, 'Come ti chiami\\?')).toHaveTextContent('Nome');
    expect(within(dialog).queryByRole('textbox', { name: 'Domanda' })).not.toBeInTheDocument();
    const ups = within(dialog).getAllByRole('button', { name: 'Sposta su' });
    expect(ups[0]).toBeDisabled();
    expect(within(dialog).getAllByRole('button', { name: 'Sposta giù' })[1]).toBeDisabled();
    await user.click(ups[1]);
    expect(rowToggle(dialog, 1, 'In due parole\\?')).toBeInTheDocument();
    await user.click(within(dialog).getAllByRole('button', { name: 'Sposta giù' })[0]);
    expect(rowToggle(dialog, 1, 'Come ti chiami\\?')).toBeInTheDocument();

    // A new question asks for the description once there is a Name one, and opens; with no text it can't be saved.
    await user.click(within(dialog).getByRole('button', { name: 'Aggiungi domanda' }));
    expect(within(dialog).getByText('Ogni domanda ha bisogno di un testo.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Salva' })).toBeDisabled();
    expect(rowToggle(dialog, 3, 'Domanda 3')).toHaveAttribute('aria-expanded', 'true');
    await user.type(within(dialog).getByRole('textbox', { name: 'Domanda' }), 'Chi ti cerca?');
    await user.type(within(dialog).getByRole('textbox', { name: 'Suggerimento (facoltativo)' }), 'Un nemico');
    expect(within(dialog).getByRole('combobox', { name: 'Dove va la risposta' })).toHaveValue('Descrizione');

    // "New Document" asks for its Tag.
    await user.click(within(dialog).getByRole('combobox', { name: 'Dove va la risposta' }));
    await user.click(await screen.findByRole('option', { name: 'Nuovo Documento' }));
    await user.click(within(dialog).getByRole('combobox', { name: 'Tag del nuovo Documento' }));
    await user.click(await screen.findByRole('option', { name: 'NPC' }));
    expect(rowToggle(dialog, 3, 'Chi ti cerca\\?')).toHaveTextContent('Nuovo Documento · NPC');
    // QA #482: the text and the badge sit in the boxes that let the badge give way first on a phone.
    expect(within(rowToggle(dialog, 3, 'Chi ti cerca\\?')).getByText('Chi ti cerca?')).toHaveClass('sz-editor-row-text');
    expect(within(rowToggle(dialog, 3, 'Chi ti cerca\\?')).getByText(/Nuovo Documento/).closest('.sz-editor-row-summary')).not.toBeNull();

    // Opening another row closes this one; its Remove takes it away.
    await user.click(rowToggle(dialog, 2, 'In due parole\\?'));
    expect(rowToggle(dialog, 3, 'Chi ti cerca\\?')).toHaveAttribute('aria-expanded', 'false');
    await user.click(within(dialog).getByRole('button', { name: 'Rimuovi la domanda' }));
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }));
    expect(act).toHaveBeenLastCalledWith(
      boardWrites.setQuestions('m-q', [
        { id: 'q-name', body: 'Come ti chiami?', hint: 'Il nome del tuo PG', target: 'name', tagId: null },
        { id: null, body: 'Chi ti cerca?', hint: 'Un nemico', target: 'document', tagId: 'tag-npc' },
      ]),
      expect.any(Function),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  // AC9 (QA #482): on a touch screen the new Document's Tag has a 44px "x".
  it('gives the new Document\'s Tag a 44px "x" on a touch screen', async () => {
    const restore = matchMediaQueries(['(pointer: coarse)']);
    try {
      const { user, dialog } = await openEditor({ questions: questions.slice(4) });
      await user.click(rowToggle(dialog, 1, 'Un PNG legato a te\\?'));
      expect(clearButtonSize(within(dialog).getByRole('combobox', { name: 'Tag del nuovo Documento' }))).toBe(CLEAR_44);
    } finally {
      restore();
    }
  });

  // Design 06: on a phone Move up / Move down live inside the open row.
  it('moves a question from inside its open row on a phone', async () => {
    const restore = mockPhone();
    try {
      const { user, dialog } = await openEditor({ questions: questions.slice(0, 2) });
      expect(within(dialog).queryByRole('button', { name: 'Sposta giù' })).not.toBeInTheDocument();
      await user.click(rowToggle(dialog, 1, 'Come ti chiami\\?'));
      await user.click(within(dialog).getByRole('button', { name: 'Sposta giù' }));
      expect(rowToggle(dialog, 2, 'Come ti chiami\\?')).toHaveAttribute('aria-expanded', 'true');
    } finally {
      restore();
    }
  });

  it('closes an open row again from its header', async () => {
    const { user, dialog } = await openEditor({ questions: questions.slice(0, 1) });
    await user.click(rowToggle(dialog, 1, 'Come ti chiami\\?'));
    expect(within(dialog).getByRole('textbox', { name: 'Domanda' })).toHaveValue('Come ti chiami?');
    await user.click(rowToggle(dialog, 1, 'Come ti chiami\\?'));
    expect(within(dialog).queryByRole('textbox', { name: 'Domanda' })).not.toBeInTheDocument();
  });

  it('starts an empty list with the Name question, and asks before dropping it', async () => {
    const { act, user, dialog } = await openEditor({ questions: [] });
    await user.click(within(dialog).getByRole('button', { name: 'Aggiungi domanda' }));
    expect(within(dialog).getByRole('combobox', { name: 'Dove va la risposta' })).toHaveValue('Nome');
    await user.click(within(dialog).getByRole('button', { name: 'Annulla' }));
    expect(within(dialog).getByText('Hai modifiche non salvate.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Continua a modificare' }));
    expect(within(dialog).getByRole('combobox', { name: 'Dove va la risposta' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Annulla' }));
    await user.click(within(dialog).getByRole('button', { name: 'Scarta' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(act).not.toHaveBeenCalled();
  });

  it('closes at once when nothing changed', async () => {
    const { user, dialog } = await openEditor({ questions: questions.slice(0, 1) });
    await user.click(within(dialog).getByRole('button', { name: 'Annulla' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('stops at the most questions a step holds', async () => {
    const many = Array.from({ length: 30 }, (_, index) => ({
      ...questions[2],
      id: `q-${index}`,
      position: index,
      target: index === 0 ? 'name' : 'none',
    }));
    const { dialog } = await openEditor({ questions: many });
    expect(within(dialog).getByRole('button', { name: 'Aggiungi domanda' })).toBeDisabled();
  });
});

describe('QuestionsBoard for a Player', () => {
  const mine = (questionId: string, body: string, overrides: Record<string, unknown> = {}) =>
    answer(questionId, body, { user_id: 'user-1', mine: true, ...overrides });

  it('waits for the Master\'s questions', () => {
    renderQuestions({ board: questionsBoard({ questions: [] }) });
    expect(screen.getByText('Il Master non ha ancora scritto le domande.')).toBeInTheDocument();
  });

  // Decision 10: one card per question, saved as they type; ticket #476: the save state shows.
  it('saves the answers when a field is left, when typing pauses and at once for "Private"', async () => {
    const { act, user } = renderQuestions({ board: questionsBoard({ answers: [mine('q-name', 'Ireena')] }) });
    expect(screen.getByText(/Rispondi mentre ne parlate al tavolo/)).toBeInTheDocument();
    const name = screen.getByRole('textbox', { name: 'Come ti chiami?' });
    expect(name).toHaveValue('Ireena');
    expect(screen.getByText('Diventa il nome del tuo Documento.')).toBeInTheDocument();
    expect(screen.getByText('1 di 5')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await user.type(name, ' Kolyana');
    expect(act).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Salvataggio…');
    await user.tab();
    expect(act).toHaveBeenLastCalledWith(
      boardWrites.saveAnswers('m-q', [{ questionId: 'q-name', body: 'Ireena Kolyana', notePrivate: false }]),
      expect.any(Function),
    );
    expect(screen.getByRole('status')).toHaveTextContent('Salvato');
    await user.tab();
    expect(act).toHaveBeenCalledTimes(1);

    await user.type(screen.getByRole('textbox', { name: 'Da dove vieni?' }), 'Barovia');
    await vi.waitFor(
      () =>
        expect(act).toHaveBeenLastCalledWith(
          boardWrites.saveAnswers('m-q', [{ questionId: 'q-desc', body: 'Barovia', notePrivate: false }]),
          expect.any(Function),
        ),
      { timeout: ANSWER_SAVE_DELAY_MS * 3 },
    );

    const tick = screen.getByRole('button', { name: 'Visibile al tavolo quando il Master rivela' });
    expect(tick).toHaveAttribute('aria-pressed', 'false');
    await user.click(tick);
    expect(act).toHaveBeenLastCalledWith(
      boardWrites.saveAnswers('m-q', [{ questionId: 'q-note', body: '', notePrivate: true }]),
      expect.any(Function),
    );
    expect(screen.getByRole('button', { name: 'Privata: la leggete solo tu e il Master' })).toHaveAttribute('aria-pressed', 'true');
  });

  // "Salvato" waits for every save on its way, and for nothing left to send.
  it('says "Salvato" only once every save is stored', async () => {
    const act = vi.fn();
    const raw = toSessionZero(rawSessionZero(questionsBoard()) as RawSessionZero);
    const module = shownModule(raw, null);
    renderWithProviders(
      <BoardContext.Provider
        value={{ board: viewOf(raw, module), module, members, act: act as never, busy: false, writable: true, glowing: new Set<string>() }}
      >
        <QuestionsBoard roomId="room-1" tags={tags} />
      </BoardContext.Provider>,
    );
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox', { name: 'Come ti chiami?' }), 'Ireena');
    await user.tab();
    await user.type(screen.getByRole('textbox', { name: 'In due parole?' }), 'Sposa');
    await user.tab();
    expect(act).toHaveBeenCalledTimes(2);
    await user.type(screen.getByRole('textbox', { name: 'Da dove vieni?' }), 'B');
    const stored = (call: number) => (act.mock.calls[call][1] as () => void)();
    act_(() => stored(0));
    expect(screen.getByRole('status')).toHaveTextContent('Salvataggio…');
    act_(() => stored(1));
    // "Da dove vieni?" is still to send.
    expect(screen.getByRole('status')).toHaveTextContent('Salvataggio…');
    await user.tab();
    act_(() => stored(2));
    expect(screen.getByRole('status')).toHaveTextContent('Salvato');
  });

  it('sends what is still unsent when the form goes away', async () => {
    const { act, user } = renderQuestions({ board: questionsBoard() });
    await user.type(screen.getByRole('textbox', { name: 'In due parole?' }), 'Sposa');
    // The form goes away when another step is opened.
    cleanup();
    expect(act).toHaveBeenLastCalledWith(
      boardWrites.saveAnswers('m-q', [{ questionId: 'q-sub', body: 'Sposa', notePrivate: false }]),
      expect.any(Function),
    );
  });

  // Decision 11: "Create my Document" opens the new Document.
  it('creates their Document and opens it', async () => {
    const created = questionsBoard({
      documents: [{ user_id: 'user-1', question_id: null, document_id: 'doc-new', mine: true }],
    });
    const { act, user } = renderQuestions({
      board: questionsBoard({ answers: [mine('q-name', 'Ireena')], can_create: true }),
      next: created,
    });
    expect(screen.getByText('Hai risposto alla domanda sul nome: puoi già creare il tuo Documento.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Crea il mio Documento' }));
    expect(act).toHaveBeenCalledWith(boardWrites.createMyDocument('m-q'), expect.any(Function));
    expect(await screen.findByText('Pagina del Documento')).toBeInTheDocument();
  });

  it('stays on the step when the answer has no Document of theirs', async () => {
    const { user } = renderQuestions({
      board: questionsBoard({ answers: [mine('q-name', 'Ireena')], can_create: true }),
      next: { modules: [] },
    });
    await user.click(screen.getByRole('button', { name: 'Crea il mio Documento' }));
    expect(screen.getByRole('button', { name: 'Crea il mio Documento' })).toBeInTheDocument();
  });

  it('opens the Document they already made', () => {
    renderQuestions({
      board: questionsBoard({ documents: [{ user_id: 'user-1', question_id: null, document_id: 'doc-1', mine: true }] }),
    });
    expect(screen.getByText('Il tuo Documento è pronto.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Apri il tuo Documento' })).toHaveAttribute('href', '/rooms/room-1/documents/doc-1');
  });

  it('says what creating the Document waits for', () => {
    renderQuestions({ board: questionsBoard() });
    expect(screen.getByText('Rispondi alla domanda sul nome per creare il tuo Documento.')).toBeInTheDocument();
    document.body.innerHTML = '';
    renderQuestions({ board: questionsBoard({ answers: [mine('q-name', 'Ireena')] }) });
    expect(screen.getByText('Il Master creerà il tuo Documento.')).toBeInTheDocument();
  });

  it('only shows a closed session\'s answers', () => {
    renderQuestions({ board: questionsBoard({ answers: [mine('q-note', 'Segreto', { note_private: true })] }, { rounds: closed }) });
    expect(screen.getByRole('textbox', { name: 'Un segreto?' })).toHaveAttribute('readonly');
    const tick = screen.getByRole('button', { name: 'Privata: la leggete solo tu e il Master' });
    expect(tick).toBeDisabled();
    expect(tick).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(/si salvano/)).not.toBeInTheDocument();
    expect(screen.queryByText(/per creare il tuo Documento/)).not.toBeInTheDocument();
  });

  // Decision 10, Q2: once revealed, everyone's answers, read-only.
  it('shows the other Players\' answers once the Master reveals them', async () => {
    const roomMembers = [...members, { ...members[0], userId: 'user-3', displayName: 'Carlo' }];
    const { user } = renderQuestions({
      board: questionsBoard({ answers_revealed: true, answers: [mine('q-name', 'Ireena'), answer('q-name', 'Ismark')] }),
      roomMembers,
    });
    expect(screen.getByText('Le risposte di tutti')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Carlo/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Bianca/ }));
    expect(screen.getByText('Ismark')).toBeInTheDocument();
  });
});

// Spec 70 Decision 6: the Master's edits reach the Player's open form, but
// never a field the Player is typing in.
describe('The Player\'s form and the Master\'s edits', () => {
  const mine = (questionId: string, body: string) => answer(questionId, body, { user_id: 'user-1', mine: true });

  type Stored = ReturnType<typeof mine>[];

  /** The Player's form; each click on "Arriva un aggiornamento" stores the next answers in `updates`. */
  function Live({ act, updates }: { act: ReturnType<typeof vi.fn>; updates: Stored[] }) {
    const [step, setStep] = useState(0);
    const answers = step === 0 ? [mine('q-name', 'Ireena'), mine('q-desc', 'Barovia')] : updates[step - 1];
    const raw = toSessionZero(rawSessionZero(questionsBoard({ answers })) as RawSessionZero);
    const module = shownModule(raw, null);
    const value = { board: viewOf(raw, module), module, members, act: act as never, busy: false, writable: true, glowing: new Set<string>() };
    return (
      <BoardContext.Provider value={value}>
        <QuestionsBoard roomId="room-1" tags={tags} />
        <button type="button" onClick={() => setStep(step + 1)}>
          Arriva un aggiornamento
        </button>
      </BoardContext.Provider>
    );
  }
  const update = () => screen.getByRole('button', { name: 'Arriva un aggiornamento' }).click();

  it('shows the new text in fields the Player is not typing in', async () => {
    const act = vi.fn();
    renderWithProviders(<Live act={act} updates={[[mine('q-name', 'Ireena Kolyana'), mine('q-desc', 'Vallaki')]]} />);
    const user = userEvent.setup();
    // The Player changed their name and left the field (sent)...
    await user.type(screen.getByRole('textbox', { name: 'Come ti chiami?' }), '!');
    await user.tab();
    expect(act).toHaveBeenCalledTimes(1);
    // ...and is typing in "Da dove vieni?" when the Master's edit of both arrives.
    const description = screen.getByRole('textbox', { name: 'Da dove vieni?' });
    await user.type(description, ' e oltre');
    update();
    expect(await screen.findByDisplayValue('Ireena Kolyana')).toBeInTheDocument();
    expect(description).toHaveValue('Barovia e oltre');
  });

  it('keeps what the Player sent until their save is stored, then follows the stored answer again', async () => {
    const act = vi.fn();
    const updates = [
      // Another field changes while the Player's save is on its way...
      [mine('q-name', 'Ireena'), mine('q-desc', 'Vallaki')],
      // ...then it is stored (cleaned by the server)...
      [mine('q-name', 'Ireena!'), mine('q-desc', 'Vallaki')],
      // ...and a later edit of that field shows.
      [mine('q-name', 'Ireena Kolyana'), mine('q-desc', 'Vallaki')],
    ];
    renderWithProviders(<Live act={act} updates={updates} />);
    const user = userEvent.setup();
    const name = screen.getByRole('textbox', { name: 'Come ti chiami?' });
    await user.type(name, '!  ');
    await user.tab();
    expect(act).toHaveBeenCalledTimes(1);
    update();
    expect(await screen.findByDisplayValue('Vallaki')).toBeInTheDocument();
    expect(name).toHaveValue('Ireena!  ');
    update();
    await vi.waitFor(() => expect(name).toHaveValue('Ireena!'));
    update();
    await vi.waitFor(() => expect(name).toHaveValue('Ireena Kolyana'));
  });
});

// Spec 70 Decisions 10-14: a step without a Name question.
describe('A step without a Name question', () => {
  const noName = [
    { id: 'q-snack', position: 0, body: 'Snack preferito?', hint: null, target: 'none', tag_id: null },
    { id: 'q-npc', position: 1, body: 'Un PNG legato a te?', hint: null, target: 'document', tag_id: 'tag-npc' },
  ];

  it('makes only the Player\'s "New Document" ones', async () => {
    const board = questionsBoard({
      questions: noName,
      answers: [answer('q-npc', 'Arik', { user_id: 'user-1', mine: true })],
      can_create: true,
    });
    const { act, user } = renderQuestions({ board });
    expect(screen.queryByRole('button', { name: 'Crea il mio Documento' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Crea i miei Documenti' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.createMyDocument('m-q'));
  });

  it('tells the Player when the Master makes them, and says nothing when there is nothing to make', () => {
    renderQuestions({
      board: questionsBoard({
        questions: noName,
        answers: [answer('q-npc', 'Arik', { user_id: 'user-1', mine: true })],
      }),
    });
    expect(screen.getByText('Il Master creerà i tuoi Documenti.')).toBeInTheDocument();
    cleanup();
    // Already made: nothing left to say.
    renderQuestions({
      board: questionsBoard({
        questions: noName,
        answers: [answer('q-npc', 'Arik', { user_id: 'user-1', mine: true })],
        documents: [{ user_id: 'user-1', question_id: 'q-npc', document_id: 'doc-3', mine: true }],
      }),
    });
    expect(screen.queryByText(/creerà/)).not.toBeInTheDocument();
    cleanup();
    renderQuestions({ board: questionsBoard({ questions: noName.slice(0, 1) }) });
    expect(screen.queryByText(/creerà/)).not.toBeInTheDocument();
    expect(screen.queryByText(/nome/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Crea/ })).not.toBeInTheDocument();
    cleanup();
    // A closed session has no last action to offer.
    renderQuestions({ board: questionsBoard({ questions: noName.slice(0, 1) }, { rounds: closed }) });
    expect(document.querySelector('.sz-step-finish')).toBeNull();
  });

  it('hides the Tag of the Players\' Documents, and "everyone\'s Documents" when nothing is made', () => {
    renderQuestions({ board: questionsBoard({ questions: noName }, { can_manage: true }) });
    expect(screen.queryByRole('combobox', { name: 'Tag dei Documenti dei Player' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crea i Documenti di tutti (0)' })).toBeInTheDocument();
    cleanup();
    renderQuestions({ board: questionsBoard({ questions: noName.slice(0, 1) }, { can_manage: true }) });
    expect(screen.queryByRole('button', { name: /Crea i Documenti di tutti/ })).not.toBeInTheDocument();
  });

  it('lets the Master drop the Name question and offers no target that needs it', async () => {
    const { act, user } = renderQuestions({ board: questionsBoard({ questions: questions.slice(0, 1) }, { can_manage: true }) });
    await user.click(screen.getByRole('button', { name: 'Modifica domande' }));
    const dialog = await screen.findByRole('dialog', { name: 'Modifica domande' });
    await user.click(within(dialog).getByRole('button', { name: 'Aggiungi domanda' }));
    await user.click(within(dialog).getByRole('button', { name: /^1 Come ti chiami/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Rimuovi la domanda' }));
    await user.click(within(dialog).getByRole('button', { name: /^1 Domanda 1/ }));
    // The new question doesn't fill a Document now that there is no Name question.
    await user.type(within(dialog).getByRole('textbox', { name: 'Domanda' }), 'Chi ti cerca?');
    const target = within(dialog).getByRole('combobox', { name: 'Dove va la risposta' });
    expect(target).toHaveValue('Descrizione');
    expect(within(dialog).getByText('Sottotitolo, Descrizione e Nota richiedono una domanda per il Nome.')).toBeInTheDocument();
    await user.click(target);
    expect(await screen.findByRole('option', { name: 'Nota' })).toHaveAttribute('data-combobox-disabled', 'true');
    await user.click(screen.getByRole('option', { name: 'Non nel Documento' }));
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }));
    expect(act).toHaveBeenLastCalledWith(
      boardWrites.setQuestions('m-q', [{ id: null, body: 'Chi ti cerca?', hint: '', target: 'none', tagId: null }]),
      expect.any(Function),
    );
  });

  it('adds a question that fills no Document to a list without a Name question', async () => {
    const { user } = renderQuestions({ board: questionsBoard({ questions: noName }, { can_manage: true }) });
    await user.click(screen.getByRole('button', { name: 'Modifica domande' }));
    const dialog = await screen.findByRole('dialog', { name: 'Modifica domande' });
    await user.click(within(dialog).getByRole('button', { name: 'Aggiungi domanda' }));
    expect(within(dialog).getByRole('combobox', { name: 'Dove va la risposta' })).toHaveValue('Non nel Documento');
  });
});
