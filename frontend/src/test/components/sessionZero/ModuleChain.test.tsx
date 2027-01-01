import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModuleStepper, StartSessionZero } from '../../../components/sessionZero/ModuleChain';
import { boardWrites } from '../../../lib/sessionZero';
import { rawPostIt, rawPostItColumn } from '../../fixtures';
import { mockPhone, renderBoard } from './harness';

/** A chain of three steps, the table on the first: Retro, Stars and Wishes, Lines & Veils. */
const chain = [
  { id: 'm-retro', kind: 'retro', position: 0, columns: [rawPostItColumn({ cards: [rawPostIt()] })] },
  {
    id: 'm-sw',
    kind: 'stars_wishes',
    position: 1,
    columns: [
      rawPostItColumn({ id: 'sw-stars', kind: 'stars', title: '', color: 'gold' }),
      rawPostItColumn({ id: 'sw-wishes', kind: 'wishes', title: '', color: 'blue', position: 1 }),
    ],
  },
  { id: 'm-lv', kind: 'lines_veils', position: 2, columns: [] },
];
const master = { can_manage: true, modules: chain, current_module_id: 'm-retro' };

describe('ModuleStepper', () => {
  // Spec 47 Decision 4: the chain, the current step marked; a click opens a step here only.
  it('shows the chain and opens a step on this screen', async () => {
    const onView = vi.fn();
    const { act, user } = renderBoard(<ModuleStepper onView={onView} />, { board: master });
    const nav = screen.getByRole('navigation', { name: 'Tappe' });
    const steps = within(nav).getAllByRole('button', { pressed: undefined }).slice(0, 3);
    expect(steps.map((step) => step.textContent)).toEqual(['1. Retro', '2. Stelle e Desideri', '3. Linee e Veli']);
    expect(steps[0]).toHaveAttribute('aria-current', 'step');
    expect(steps[0]).toHaveAttribute('aria-pressed', 'true');
    await user.click(steps[1]);
    expect(onView).toHaveBeenLastCalledWith('m-sw');
    await user.click(steps[0]);
    expect(onView).toHaveBeenLastCalledWith(null);
    expect(act).not.toHaveBeenCalled();
  });

  it('lets the Master move the table on with "Next"', async () => {
    const { act, user } = renderBoard(<ModuleStepper onView={vi.fn()} />, { board: master });
    await user.click(screen.getByRole('button', { name: 'Avanti' }));
    expect(act).toHaveBeenCalledWith(boardWrites.setCurrentModule('m-sw'));
  });

  it('offers no "Next" on the last step', () => {
    renderBoard(<ModuleStepper onView={vi.fn()} />, { board: { ...master, current_module_id: 'm-lv' } });
    expect(screen.queryByRole('button', { name: 'Avanti' })).not.toBeInTheDocument();
  });

  it('brings the table to the step the Master has open', async () => {
    const { act, user } = renderBoard(<ModuleStepper onView={vi.fn()} />, { board: master, shownId: 'm-lv' });
    expect(screen.queryByRole('button', { name: 'Avanti' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Porta qui il tavolo' }));
    expect(act).toHaveBeenCalledWith(boardWrites.setCurrentModule('m-lv'));
  });

  // Decision 5: a Player sees the steps reached and how many are still hidden.
  it('shows a Player the steps reached and a locked count, with no controls', () => {
    renderBoard(<ModuleStepper onView={vi.fn()} />, {
      board: { modules: chain.slice(0, 1), current_module_id: 'm-retro', hidden_modules: 2 },
    });
    expect(screen.getByText('+2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Avanti' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifica tappe' })).not.toBeInTheDocument();
  });

  it('gives no controls in a closed session or while previewing', () => {
    const closed = [{ id: 'round-1', number: 1, title: null, started_at: '2026-10-01T09:00:00Z', closed_at: '2026-10-20T09:00:00Z' }];
    renderBoard(<ModuleStepper onView={vi.fn()} />, { board: { ...master, rounds: closed } });
    expect(screen.queryByRole('button', { name: 'Modifica tappe' })).not.toBeInTheDocument();
  });

  it('shows no "Next" when no step is current', () => {
    renderBoard(<ModuleStepper onView={vi.fn()} />, { board: { ...master, current_module_id: null } });
    expect(screen.queryByRole('button', { name: 'Avanti' })).not.toBeInTheDocument();
  });
});

// #552 AC9: on a phone the steps are one row that scrolls sideways, the
// Master's "Next" or "Bring the table here" outside it at the right end.
describe('ModuleStepper on a phone', () => {
  let restore: () => void;
  beforeEach(() => {
    restore = mockPhone();
  });
  afterEach(() => restore());

  it('keeps the steps in a scroller and "Next" outside it, with no "Edit steps"', async () => {
    const { act, user } = renderBoard(<ModuleStepper onView={vi.fn()} />, { board: master });
    const nav = screen.getByRole('navigation', { name: 'Tappe' });
    const scroller = nav.querySelector('.sz-steps-scroll') as HTMLElement;
    expect(within(scroller).getAllByRole('button').map((step) => step.textContent)).toEqual([
      '1. Retro',
      '2. Stelle e Desideri',
      '3. Linee e Veli',
    ]);
    const next = within(nav).getByRole('button', { name: 'Avanti' });
    expect(scroller).not.toContainElement(next);
    // "Edit steps" is in the heading's menu on a phone (AC8).
    expect(screen.queryByRole('button', { name: 'Modifica tappe' })).not.toBeInTheDocument();
    await user.click(next);
    expect(act).toHaveBeenCalledWith(boardWrites.setCurrentModule('m-sw'));
  });

  it('offers "Bring the table here" as a warning outline while another step is on screen', async () => {
    const { act, user } = renderBoard(<ModuleStepper onView={vi.fn()} />, { board: master, shownId: 'm-lv' });
    const bring = screen.getByRole('button', { name: 'Porta qui il tavolo' });
    expect(bring).toHaveAttribute('data-variant', 'outline');
    expect(bring.closest('.sz-steps-scroll')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Avanti' })).not.toBeInTheDocument();
    await user.click(bring);
    expect(act).toHaveBeenCalledWith(boardWrites.setCurrentModule('m-lv'));
  });

  it('shows a Player the steps and the locked count in the scroller, nothing beside it', () => {
    renderBoard(<ModuleStepper onView={vi.fn()} />, {
      board: { modules: chain.slice(0, 1), current_module_id: 'm-retro', hidden_modules: 2 },
    });
    const nav = screen.getByRole('navigation', { name: 'Tappe' });
    const scroller = nav.querySelector('.sz-steps-scroll') as HTMLElement;
    expect(within(scroller).getByText('+2')).toBeInTheDocument();
    expect(nav.children).toHaveLength(1);
  });

  it('scrolls the step on screen into view', () => {
    // jsdom lays nothing out: a 200px scroller, 120px steps one after the other.
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(120);
    const client = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200);
    const left = vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      return Array.from(this.parentElement!.children).indexOf(this) * 126;
    });
    renderBoard(<ModuleStepper onView={vi.fn()} />, { board: master, shownId: 'm-lv' });
    // The third step starts at 252 and is centred: 252 - (200 - 120) / 2.
    expect((document.querySelector('.sz-steps-scroll') as HTMLElement).scrollLeft).toBe(212);
    for (const spy of [width, client, left]) spy.mockRestore();
  });
});

describe('StartSessionZero', () => {
  it('starts at once for a Player, and the Master can close the dialog', async () => {
    const onStart = vi.fn();
    const { user } = renderBoard(<StartSessionZero canManage={false} busy={false} onStart={onStart} />);
    await user.click(screen.getByRole('button', { name: 'Avvia la Sessione 0' }));
    expect(onStart).toHaveBeenCalledWith();
    document.body.innerHTML = '';

    const master = renderBoard(<StartSessionZero canManage busy={false} onStart={onStart} />);
    await master.user.click(screen.getByRole('button', { name: 'Avvia la Sessione 0' }));
    await screen.findByRole('dialog');
    await master.user.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('Edit steps', () => {
  async function openEditor(board: Record<string, unknown> = master) {
    const rendered = renderBoard(<ModuleStepper onView={vi.fn()} />, { board });
    await rendered.user.click(screen.getByRole('button', { name: 'Modifica tappe' }));
    return { ...rendered, dialog: await screen.findByRole('dialog', { name: 'Modifica tappe' }) };
  }

  // Decision 3: each change goes at once.
  it('reorders, adds and removes an empty step at once', async () => {
    const { act, user, dialog } = await openEditor();
    const ups = within(dialog).getAllByRole('button', { name: 'Sposta su' });
    const downs = within(dialog).getAllByRole('button', { name: 'Sposta giù' });
    expect(ups[0]).toBeDisabled();
    expect(downs[2]).toBeDisabled();
    await user.click(ups[1]);
    expect(act).toHaveBeenLastCalledWith(boardWrites.reorderModules(['m-sw', 'm-retro', 'm-lv']));
    await user.click(downs[0]);
    expect(act).toHaveBeenLastCalledWith(boardWrites.reorderModules(['m-sw', 'm-retro', 'm-lv']));

    await user.click(within(dialog).getAllByRole('button', { name: 'Rimuovi' })[2]);
    expect(act).toHaveBeenLastCalledWith(boardWrites.removeModule('m-lv'), expect.any(Function));

    await user.click(within(dialog).getByRole('combobox', { name: 'Tappa' }));
    await user.click(await screen.findByRole('option', { name: 'Stelle e Desideri' }));
    await user.click(within(dialog).getByRole('button', { name: 'Aggiungi tappa' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.addModule('stars_wishes'));
    // With no earlier session there is nothing to carry over (spec 47b).
    expect(within(dialog).queryByRole('checkbox', { name: 'Porta dalla sessione precedente' })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Chiudi' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  // Spec 82: a Retro step is linked to Lines & Veils or a plain brainstorming board, switched at once.
  it('links and unlinks a Retro step from Lines & Veils', async () => {
    const { act, user, dialog } = await openEditor();
    const linked = within(dialog).getAllByRole('checkbox', { name: 'Collegata a Linee e Veli' });
    // Only the Retro step has it.
    expect(linked).toHaveLength(1);
    expect(linked[0]).toBeChecked();
    await user.click(linked[0]);
    expect(act).toHaveBeenLastCalledWith(boardWrites.setLinesVeilsLinked('m-retro', false));
  });

  it('shows an unlinked Retro step unticked', async () => {
    const unlinked = [{ ...chain[0], lines_veils_linked: false }, ...chain.slice(1)];
    const { act, user, dialog } = await openEditor({ ...master, modules: unlinked });
    const box = within(dialog).getByRole('checkbox', { name: 'Collegata a Linee e Veli' });
    expect(box).not.toBeChecked();
    await user.click(box);
    expect(act).toHaveBeenLastCalledWith(boardWrites.setLinesVeilsLinked('m-retro', true));
  });

  // Spec 47b Decision 2: a step added can carry an earlier session's content over.
  it('adds a step carrying an earlier session\'s content over when ticked', async () => {
    const rounds = [
      { id: 'round-1', number: 1, title: null, started_at: '2026-10-01T09:00:00Z', closed_at: '2026-10-20T09:00:00Z' },
      { id: 'round-2', number: 2, title: null, started_at: '2026-10-20T09:00:00Z', closed_at: null },
    ];
    const { act, user, dialog } = await openEditor({ ...master, rounds, round_id: 'round-2' });
    await user.click(within(dialog).getByRole('checkbox', { name: 'Porta dalla sessione precedente' }));
    await user.click(within(dialog).getByRole('button', { name: 'Aggiungi tappa' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.addModule('retro', true));
    await user.click(within(dialog).getByRole('combobox', { name: 'Tappa' }));
    await user.click(await screen.findByRole('option', { name: 'Stelle e Desideri' }));
    expect(within(dialog).queryByRole('checkbox', { name: 'Porta dalla sessione precedente' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Aggiungi tappa' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.addModule('stars_wishes', false));
  });

  it('asks before removing a step that holds post-its', async () => {
    const { act, user, dialog } = await openEditor();
    await user.click(within(dialog).getAllByRole('button', { name: 'Rimuovi' })[0]);
    expect(act).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent('I post-it di «Retro» vengono eliminati con lei.');
    await user.click(within(dialog).getByRole('button', { name: 'Annulla' }));
    expect(within(dialog).getAllByRole('button', { name: 'Rimuovi' })).toHaveLength(3);

    await user.click(within(dialog).getAllByRole('button', { name: 'Rimuovi' })[0]);
    await user.click(within(dialog).getByRole('button', { name: 'Rimuovi' }));
    expect(act).toHaveBeenCalledWith(boardWrites.removeModule('m-retro'), expect.any(Function));
    expect(within(dialog).getAllByRole('button', { name: 'Rimuovi' })).toHaveLength(3);
  });

  // Spec 47_2: a Questions step's questions and answers go with it.
  it('asks before removing a Questions step with questions, not an empty one', async () => {
    const step = (id: string, count: number) => ({
      id,
      kind: 'questions',
      position: 0,
      columns: [],
      questions: {
        tag_id: null,
        answers_revealed: false,
        players_bypass_creation_rule: true,
        questions: Array.from({ length: count }, (_, i) => ({
          id: `${id}-${i}`,
          position: i,
          body: 'Nome?',
          hint: null,
          target: 'name',
          tag_id: null,
        })),
        answers: [],
        documents: [],
        can_create: false,
        creatable: 0,
      },
    });
    const { act, user, dialog } = await openEditor({ ...master, modules: [step('m-q', 1), step('m-empty', 0)], current_module_id: 'm-q' });
    await user.click(within(dialog).getAllByRole('button', { name: 'Rimuovi' })[1]);
    expect(act).toHaveBeenLastCalledWith(boardWrites.removeModule('m-empty'), expect.any(Function));
    await user.click(within(dialog).getAllByRole('button', { name: 'Rimuovi' })[0]);
    expect(dialog).toHaveTextContent('Le domande e le risposte di «Domande» vengono eliminate con lei.');
  });

  // Spec 53: a Poll step's polls and votes go with it.
  it('asks before removing a Poll step with polls, not an empty one', async () => {
    const step = (id: string, polls: unknown[]) => ({ id, kind: 'poll', position: 0, columns: [], polls });
    const poll = {
      id: 'p-1',
      position: 0,
      body: 'Quale sistema?',
      hint: null,
      max_choices: 1,
      master_votes: false,
      voters_visible: 'master',
      results: 'live',
      revealed: false,
      closed: false,
      has_votes: false,
      options: [],
      my_option_ids: [],
      voter_count: 0,
      electorate: 1,
      not_voted: null,
      tally_visible: true,
      can_vote: false,
    };
    const { act, user, dialog } = await openEditor({
      ...master,
      modules: [step('m-poll', [poll]), step('m-empty', [])],
      current_module_id: 'm-poll',
    });
    await user.click(within(dialog).getAllByRole('button', { name: 'Rimuovi' })[1]);
    expect(act).toHaveBeenLastCalledWith(boardWrites.removeModule('m-empty'), expect.any(Function));
    await user.click(within(dialog).getAllByRole('button', { name: 'Rimuovi' })[0]);
    expect(dialog).toHaveTextContent('I sondaggi e i voti di «Sondaggio» vengono eliminati con lei.');
  });

  it('keeps the last step and stops at ten', async () => {
    const one = await openEditor({ ...master, modules: chain.slice(2), current_module_id: 'm-lv' });
    expect(within(one.dialog).getByRole('button', { name: 'Rimuovi' })).toBeDisabled();
    one.dialog.ownerDocument.body.innerHTML = '';

    const ten = Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, kind: 'lines_veils', position: i, columns: [] }));
    const { dialog } = await openEditor({ ...master, modules: ten, current_module_id: 'm0' });
    expect(within(dialog).getByRole('button', { name: 'Aggiungi tappa' })).toBeDisabled();
    expect(dialog).toHaveTextContent('Al massimo 10 tappe.');
  });
});
