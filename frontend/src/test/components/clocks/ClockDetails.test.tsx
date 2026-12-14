import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { toClock, toGroup, toRules } from '../../../lib/clocks';
import { rawClock, rawGroup, rawRules } from '../../clockFixtures';
import { renderWithProviders } from '../../utils';
import { matchMediaQueries } from '../../media';
import { ClockDetails } from '../../../components/clocks/ClockDetails';
import type { ClockCardActions } from '../../../components/clocks/ClockCard';
import type { Clock, ClockGroup } from '../../../types/clock';

const rules = toRules(rawRules());
const clock = (overrides: Parameters<typeof rawClock>[0] = {}) => toClock(rawClock(overrides));

const written = {
  description: 'La Collezionista vuole il **Registro**.',
  segments: 4,
  filled: 2,
  segment_kinds: [null, null],
  stage_labels: ['Un favore', '', 'La Corte tace', 'Ogni debito scade'],
  consequence: 'Tutta la città le deve qualcosa',
  closing_condition: 'Il sole sorge',
  decisive_label: 'Ogni debito',
  document: { id: 'doc-1', name: 'Villa' },
  label_ids: ['label-1'],
};

function render({
  shown = clock(written),
  group = null,
  isMaster = true,
  actions = {},
  waitingFor = null,
}: {
  shown?: Clock | null;
  group?: ClockGroup | null;
  isMaster?: boolean;
  actions?: Partial<ClockCardActions>;
  waitingFor?: Clock | null;
} = {}) {
  const all: ClockCardActions = {
    onMark: vi.fn(),
    onMarkMany: vi.fn(),
    onHistory: vi.fn(),
    onEdit: vi.fn(),
    onArchive: vi.fn(),
    onDelete: vi.fn(),
    ...actions,
  };
  const onClose = vi.fn();
  const user = userEvent.setup();
  const result = renderWithProviders(
    <ClockDetails
      roomId="room-1"
      clock={shown}
      group={group}
      kinds={rules.markKinds}
      labels={rules.labels}
      isMaster={isMaster}
      roomMarkPolicy="master"
      waitingFor={waitingFor}
      actions={all}
      onClose={onClose}
    />,
  );
  return { ...result, user, actions: all, onClose };
}

describe('ClockDetails (#452)', () => {
  it('shows nothing while no clock is chosen', () => {
    render({ shown: null });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the description as Markdown, the steps with the reached ones, and the information (AC1, AC2)', async () => {
    render({ group: toGroup(rawGroup({ name: 'La notte', mode: 'turn' })) });
    const panel = await screen.findByRole('dialog', { name: 'Allarme' });
    expect(within(panel).getAllByText('La notte')).toHaveLength(2);
    expect(within(panel).getByText('Registro').tagName).toBe('STRONG');
    expect(within(panel).getByText('2 di 4')).toBeInTheDocument();
    const steps = within(panel).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual([
      'Un favore (raggiunta)',
      'Tappa 2 (raggiunta)A che punto è',
      '3La Corte tace',
      '4Ogni debito scade',
    ]);
    expect(steps[1]).toHaveAttribute('aria-current', 'step');
    expect(within(panel).getByText('2 su 4')).toBeInTheDocument();
    expect(within(panel).getAllByText('Decisivo: Ogni debito')).toHaveLength(1);
    expect(within(panel).getByText('Il sole sorge')).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: 'Villa' })).toHaveAttribute('href', '/rooms/room-1/documents/doc-1');
    expect(within(panel).getByText('Regola della Stanza (Solo il Master)')).toBeInTheDocument();
    expect(within(panel).getByText('Stanza')).toBeInTheDocument();
    expect(within(panel).getByText('Svolta')).toBeInTheDocument();
    expect(within(panel).getByText('Jazz')).toBeInTheDocument();
  });

  it("shows the Master the consequence, marked as hidden from Players (AC4)", async () => {
    render();
    const box = await screen.findByRole('region', { name: 'Cosa succede quando si chiude' });
    expect(box).toHaveTextContent('Solo Master · i Giocatori non la vedono');
    expect(box).toHaveTextContent('Tutta la città le deve qualcosa');
  });

  it('never shows a Player a consequence, even one the page were given (AC5, Decision 14)', async () => {
    render({ shown: clock({ ...written, can_manage: false }), isMaster: false });
    const panel = await screen.findByRole('dialog', { name: 'Allarme' });
    expect(within(panel).queryByText('Tutta la città le deve qualcosa')).not.toBeInTheDocument();
    expect(within(panel).queryByText('Cosa succede quando si chiude')).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Modifica' })).not.toBeInTheDocument();
  });

  it('shows no empty heading for what is not written (AC6), and tells the Master where to write it', async () => {
    render({ shown: clock() });
    const panel = await screen.findByRole('dialog', { name: 'Allarme' });
    expect(within(panel).getByText('Fuori dai gruppi')).toBeInTheDocument();
    expect(within(panel).queryByText('Descrizione')).not.toBeInTheDocument();
    expect(within(panel).queryByText('Tappe')).not.toBeInTheDocument();
    expect(within(panel).queryByRole('region', { name: 'Cosa succede quando si chiude' })).not.toBeInTheDocument();
    expect(within(panel).queryByText('Si chiude quando')).not.toBeInTheDocument();
    expect(within(panel).getByText(/Niente da leggere/)).toBeInTheDocument();
  });

  it('does not tell a Player where to write', async () => {
    render({ shown: clock({ can_manage: false }), isMaster: false });
    const panel = await screen.findByRole('dialog', { name: 'Allarme' });
    expect(within(panel).queryByText(/Niente da leggere/)).not.toBeInTheDocument();
  });

  it('marks from the panel with −, + and "Segna con", and opens history, edit and the actions', async () => {
    const shown = clock({ ...written, mark_policy: 'everyone' });
    const { user, actions } = render({ shown });
    const panel = await screen.findByRole('dialog', { name: 'Allarme' });
    expect(within(panel).getByText('Tutti quelli che lo vedono')).toBeInTheDocument();
    expect(within(panel).getByText('Clic su uno spicchio: segna fino a lì.')).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Svuota un segmento di «Allarme»' }));
    await user.click(within(panel).getByRole('button', { name: 'Segna un segmento di «Allarme»' }));
    await user.click(within(panel).getByRole('button', { name: 'Segna fino a 2 · Ogni debito scade' }));
    await user.click(within(panel).getByRole('button', { name: 'Segna «Allarme» con un tipo di segno' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Shock' }));
    expect(actions.onMark).toHaveBeenNthCalledWith(1, shown, -1);
    expect(actions.onMark).toHaveBeenNthCalledWith(2, shown, 1);
    expect(actions.onMark).toHaveBeenNthCalledWith(3, shown, 2);
    expect(actions.onMark).toHaveBeenNthCalledWith(4, shown, 1, 'kind-2');

    await user.click(within(panel).getByRole('button', { name: 'Cronologia' }));
    await user.click(within(panel).getByRole('button', { name: 'Modifica' }));
    expect(actions.onHistory).toHaveBeenCalledWith(shown);
    expect(actions.onEdit).toHaveBeenCalledWith(shown);
    const menu = () => user.click(within(panel).getByRole('button', { name: 'Azioni per il clock «Allarme»' }));
    for (const name of ['Segna…', 'Archivia', 'Elimina']) {
      await menu();
      await user.click(await screen.findByRole('menuitem', { name }));
    }
    expect(actions.onMarkMany).toHaveBeenCalledWith(shown);
    expect(actions.onArchive).toHaveBeenCalledWith(shown, true);
    expect(actions.onDelete).toHaveBeenCalledWith(shown);
  });

  it('restores an archived clock, with no marks', async () => {
    const shown = clock({ archived: true });
    const { user, actions } = render({ shown });
    const panel = await screen.findByRole('dialog', { name: 'Allarme' });
    expect(within(panel).getByText('Archiviato')).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: /Segna un segmento/ })).not.toBeInTheDocument();
    expect(within(panel).queryByText('Clic su uno spicchio: segna fino a lì.')).not.toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Azioni per il clock «Allarme»' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Ripristina' }));
    expect(actions.onArchive).toHaveBeenCalledWith(shown, false);
  });

  it('greens a closed clock, says what a locked one waits for, and offers no archive for a proposal', async () => {
    const { rerender } = render({ shown: clock({ state: 'closed', filled: 8 }) });
    expect(await screen.findByText('Chiuso')).toBeInTheDocument();
    rerender(
      <ClockDetails
        roomId="room-1"
        clock={clock({ locked: true })}
        group={null}
        kinds={[]}
        labels={[]}
        isMaster
        roomMarkPolicy="master"
        waitingFor={clock({ id: 'clock-0', name: 'Primo' })}
        actions={{ onMark: vi.fn(), onArchive: vi.fn() }}
        onClose={vi.fn()}
      />,
    );
    expect(await screen.findByText('Si sblocca quando si chiude «Primo»')).toBeInTheDocument();
    rerender(
      <ClockDetails
        roomId="room-1"
        clock={clock({ state: 'proposed' })}
        group={null}
        kinds={[]}
        labels={[]}
        isMaster
        roomMarkPolicy="master"
        actions={{ onMark: vi.fn(), onArchive: vi.fn() }}
        onClose={vi.fn()}
      />,
    );
    expect(await screen.findByText('Proposto')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Azioni per il clock/ })).not.toBeInTheDocument();
  });

  it('opens from the bottom on a phone (AC11)', async () => {
    const restore = matchMediaQueries(['(max-width: 48em)']);
    try {
      render();
      const panel = await screen.findByRole('dialog', { name: 'Allarme' });
      const root = panel.closest('.mantine-Drawer-root')!.getAttribute('style');
      expect(root).toContain('--drawer-size: 92dvh');
      expect(root).toContain('--drawer-align: flex-end');
      // QA #455: a smaller face, so it sits beside its controls on a phone.
      expect(panel.querySelector('.clock-face')).toHaveAttribute('data-size', 'md');
    } finally {
      restore();
    }
  });

  it('opens on the right, 440px wide, on a larger screen', async () => {
    render();
    const panel = await screen.findByRole('dialog', { name: 'Allarme' });
    expect(panel.closest('.mantine-Drawer-root')!.getAttribute('style')).not.toContain('92dvh');
    expect(panel.querySelector('.clock-face')).toHaveAttribute('data-size', 'lg');
  });

  it('closes from its close button', async () => {
    const { user, onClose } = render();
    await user.click(await screen.findByRole('button', { name: 'Chiudi' }));
    expect(onClose).toHaveBeenCalled();
  });
});
