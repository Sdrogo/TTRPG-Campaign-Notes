import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { toClock, toRules } from '../../../lib/clocks';
import { rawClock, rawRules } from '../../clockFixtures';
import { renderWithProviders } from '../../utils';
import { ClockCard, ClockMiniCard, MarkKindLegend, type ClockCardActions } from '../../../components/clocks/ClockCard';

const rules = toRules(rawRules());
const clock = (overrides: Parameters<typeof rawClock>[0] = {}) => toClock(rawClock(overrides));

function render(
  overrides: Parameters<typeof rawClock>[0] = {},
  actions: Partial<ClockCardActions> = {},
  isMaster = true,
  waitingFor: ReturnType<typeof clock> | null = null,
) {
  const all: ClockCardActions = {
    onMark: vi.fn(),
    onMarkMany: vi.fn(),
    onHistory: vi.fn(),
    onEdit: vi.fn(),
    onArchive: vi.fn(),
    onDelete: vi.fn(),
    onDetails: vi.fn(),
    ...actions,
  };
  const user = userEvent.setup();
  const result = renderWithProviders(
    <ClockCard
      clock={clock(overrides)}
      kinds={rules.markKinds}
      labels={rules.labels}
      isMaster={isMaster}
      waitingFor={waitingFor}
      actions={all}
    />,
  );
  return { ...result, user, actions: all };
}

describe('ClockCard', () => {
  it('shows the name, the progress, its labels and the decisive outcome, not the condition nor the Document (#452)', () => {
    render({
      label_ids: ['label-1', 'gone'],
      closing_condition: 'Arrivano le guardie',
      decisive_label: 'Bomba',
      document: { id: 'doc-1', name: 'Villa' },
    });
    expect(screen.getByText('Allarme')).toBeInTheDocument();
    expect(screen.getByText('4/8')).toBeInTheDocument();
    expect(screen.getByText('Jazz')).toBeInTheDocument();
    expect(screen.getByText('Decisivo: Bomba')).toBeInTheDocument();
    expect(screen.queryByText('Arrivano le guardie')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Villa/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Aperto')).not.toBeInTheDocument();
  });

  it('shows the step reached, the next step, or the start of the description (AC1, AC2)', () => {
    const stages = ['Cielo grigio', 'Treni', 'Strade', 'Alba', '', '', '', ''];
    render({ stage_labels: stages, filled: 2 });
    expect(screen.getByText('Tappa 2:').parentElement).toHaveTextContent('Tappa 2: Treni');
    cleanup();
    render({ stage_labels: stages, filled: 0, segment_kinds: [] });
    expect(screen.getByText('Prossima tappa:').parentElement).toHaveTextContent('Prossima tappa: Cielo grigio');
    cleanup();
    render({ description: 'Il **Registro** brucia' });
    expect(screen.getByText('Il Registro brucia')).toBeInTheDocument();
  });

  it('shows no content line for a clock with nothing written (AC6)', () => {
    const { container } = render();
    expect(container.querySelector('.clock-card-stage')).toBeNull();
    expect(screen.queryByText(/Tappa/)).not.toBeInTheDocument();
  });

  it('opens the details from "Dettagli" and from the name', async () => {
    const { user, actions } = render();
    await user.click(screen.getByRole('button', { name: 'Dettagli di «Allarme»' }));
    await user.click(screen.getByRole('button', { name: 'Allarme' }));
    expect(actions.onDetails).toHaveBeenCalledTimes(2);
    expect(actions.onDetails).toHaveBeenCalledWith(clock());
  });

  it('says what a locked sequence clock waits for, in place of the marks', () => {
    render({ locked: true }, {}, true, clock({ id: 'clock-0', name: 'Primo' }));
    expect(screen.getByText('Si sblocca quando si chiude «Primo»')).toBeInTheDocument();
    expect(screen.getByText('Bloccato')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Segna un segmento/ })).not.toBeInTheDocument();
  });

  it('says nothing more of a locked clock whose previous one is hidden', () => {
    render({ locked: true });
    expect(screen.getByText('Bloccato')).toBeInTheDocument();
    expect(screen.queryByText(/Si sblocca/)).not.toBeInTheDocument();
  });

  it('shows no controls row without marks or details', () => {
    const { container } = render({ can_mark: false, can_unmark: false }, { onDetails: undefined });
    expect(container.querySelector('.clock-card-controls')).toBeNull();
    expect(screen.getByText('Allarme').closest('button')).toBeNull();
  });

  it('marks with −, + and a kind from ▾', async () => {
    const { user, actions } = render();
    const card = clock();
    await user.click(screen.getByRole('button', { name: 'Svuota un segmento di «Allarme»' }));
    await user.click(screen.getByRole('button', { name: 'Segna un segmento di «Allarme»' }));
    await user.click(screen.getByRole('button', { name: 'Segna «Allarme» con un tipo di segno' }));
    await user.click(screen.getByRole('menuitem', { name: 'Shock' }));
    await user.click(screen.getByRole('button', { name: 'Segna fino a 2' }));
    expect(actions.onMark).toHaveBeenNthCalledWith(1, card, -1);
    expect(actions.onMark).toHaveBeenNthCalledWith(2, card, 1);
    expect(actions.onMark).toHaveBeenNthCalledWith(3, card, 1, 'kind-2');
    expect(actions.onMark).toHaveBeenNthCalledWith(4, card, 2);
  });

  it('runs each menu item', async () => {
    const { user, actions } = render();
    const menu = () => user.click(screen.getByRole('button', { name: 'Azioni di «Allarme»' }));
    for (const name of ['Segna…', 'Cronologia', 'Modifica', 'Archivia', 'Elimina']) {
      await menu();
      await user.click(await screen.findByRole('menuitem', { name }));
    }
    expect(actions.onMarkMany).toHaveBeenCalled();
    expect(actions.onHistory).toHaveBeenCalled();
    expect(actions.onEdit).toHaveBeenCalled();
    expect(actions.onArchive).toHaveBeenCalledWith(clock(), true);
    expect(actions.onDelete).toHaveBeenCalled();
  });

  it('restores an archived clock and shows its state, without marks', async () => {
    const { user, actions } = render({ archived: true });
    expect(screen.getByText('Archiviato')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Segna un segmento/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Azioni di «Allarme»' }));
    expect(screen.queryByRole('menuitem', { name: 'Segna…' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Ripristina' }));
    expect(actions.onArchive).toHaveBeenCalledWith(clock({ archived: true }), false);
  });

  it('greens a closed clock, which can still be emptied', () => {
    render({ state: 'closed', filled: 8 });
    expect(screen.getByText('Chiuso')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Svuota un segmento di «Allarme»' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /con un tipo di segno/ })).not.toBeInTheDocument();
  });

  it("hides a member's missing rights and actions", async () => {
    const { user } = render(
      { can_manage: false, can_unmark: false, state: 'proposed' },
      { onMarkMany: undefined, onHistory: undefined },
      false,
    );
    expect(screen.queryByRole('button', { name: /Svuota/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Azioni di «Allarme»' }));
    expect(screen.queryAllByRole('menuitem')).toHaveLength(0);
  });

  it('offers no ▾ when no kind is usable, and no archive for a proposal', async () => {
    const { user } = render({ state: 'proposed', can_mark: false }, {}, false);
    expect(screen.queryByRole('button', { name: /con un tipo di segno/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Azioni di «Allarme»' }));
    expect(screen.queryByRole('menuitem', { name: 'Archivia' })).not.toBeInTheDocument();
  });

  it('shows the small size of a Section block', () => {
    const { container } = renderWithProviders(
      <ClockCard clock={clock()} kinds={[]} labels={[]} isMaster size="sm" actions={{ onMark: vi.fn() }} />,
    );
    expect(container.querySelector('.clock-card')).toHaveAttribute('data-size', 'sm');
    expect(container.querySelector('.clock-face')).toHaveAttribute('data-size', 'sm');
  });
});

describe('ClockMiniCard', () => {
  it("opens an archived clock's details", async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<ClockMiniCard clock={clock({ archived: true })} kinds={[]} onOpen={onOpen} />);
    await user.click(screen.getByRole('button', { name: /Allarme/ }));
    expect(onOpen).toHaveBeenCalledWith(clock({ archived: true }));
  });
});

describe('MarkKindLegend', () => {
  it('lists each kind and who may use it, or nothing', () => {
    const { rerender } = renderWithProviders(<MarkKindLegend kinds={rules.markKinds} />);
    expect(screen.getByRole('list', { name: 'Tipi di segno' })).toHaveTextContent('Successo (Giocatori)Shock (Master)');
    rerender(<MarkKindLegend kinds={[]} />);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
