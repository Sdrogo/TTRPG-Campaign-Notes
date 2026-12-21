import { act as reactAct, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionZeroHeader } from '../../../components/sessionZero/SessionZeroHeader';
import { boardWrites } from '../../../lib/sessionZero';
import { rawPostIt, rawPostItColumn } from '../../fixtures';
import { renderBoard } from './harness';

const NOW = Date.parse('2026-10-27T10:00:00Z');
const at = (ms: number) => new Date(ms).toISOString();

function running(secondsToGo: number) {
  return { state: 'running', duration_s: 600, ends_at: at(NOW + secondsToGo * 1000), remaining_s: null, now: at(NOW) };
}

const paused = { state: 'paused', duration_s: 600, ends_at: null, remaining_s: 125, now: at(NOW) };

afterEach(() => {
  vi.useRealTimers();
});

describe('SessionZeroHeader', () => {
  // Ticket 490: the controls live in the page's one heading, the steps as its second row.
  it('is the page heading, with the picker beside the title and the steps under it', () => {
    renderBoard(
      <SessionZeroHeader
        readAtMs={NOW}
        onPick={vi.fn()}
        crumbs={[{ label: 'La Cripta', to: '/rooms/room-1' }]}
        steps={<nav aria-label="Tappe" />}
      />,
    );
    const title = screen.getByRole('heading', { level: 1, name: 'Sessione 0' });
    const heading = title.closest('.page-heading') as HTMLElement;
    expect(heading).toHaveAttribute('data-tour', 'session-zero');
    expect(within(heading).getByRole('link', { name: 'La Cripta' })).toHaveAttribute('href', '/rooms/room-1');
    expect(title.parentElement).toContainElement(screen.getByRole('combobox', { name: 'Sessione da mostrare' }));
    expect(screen.getByRole('navigation', { name: 'Tappe' }).closest('.page-heading-below')).not.toBeNull();
  });

  it('shows a Player no timer while there is none, and no actions', () => {
    renderBoard(<SessionZeroHeader readAtMs={NOW} onPick={vi.fn()} />);
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(document.querySelector('.page-heading-actions')).toBeNull();
  });

  // Decision 4: the time left counts down here, from the server's end time.
  it('counts down a running timer for everyone', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(NOW);
    renderBoard(<SessionZeroHeader readAtMs={NOW} onPick={vi.fn()} />, { board: { timer: running(600) } });
    expect(screen.getByRole('timer', { name: 'Timer' })).toHaveTextContent('10:00');
    reactAct(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole('timer')).toHaveTextContent('9:58');
    expect(screen.queryByRole('button', { name: 'Gestisci il timer' })).not.toBeInTheDocument();
  });

  it('counts a timer started after a long pause from the moment it was read', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(NOW);
    const later = NOW + 600_000;
    renderBoard(<SessionZeroHeader readAtMs={later} onPick={vi.fn()} />, {
      board: { timer: { ...running(0), ends_at: at(later + 300_000), now: at(later) } },
    });
    expect(screen.getByRole('timer')).toHaveTextContent('5:00');
  });

  it("says time's up at zero, and lets the Master stop it but not pause it", async () => {
    const { act, user } = renderBoard(<SessionZeroHeader readAtMs={Date.now()} onPick={vi.fn()} />, {
      board: { can_manage: true, timer: { ...running(0), ends_at: at(NOW - 5000) } },
    });
    expect(screen.getByRole('timer')).toHaveTextContent('Tempo scaduto');
    await user.click(screen.getByRole('button', { name: 'Gestisci il timer' }));
    expect(screen.queryByRole('menuitem', { name: 'Metti in pausa' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('menuitem', { name: 'Ferma e azzera' }));
    expect(act).toHaveBeenCalledWith(boardWrites.timer('stop'));
  });

  it('lets the Master pause a running timer', async () => {
    const { act, user } = renderBoard(<SessionZeroHeader readAtMs={Date.now()} onPick={vi.fn()} />, {
      board: { can_manage: true, timer: { ...running(0), ends_at: at(Date.now() + 300_000), now: at(Date.now()) } },
    });
    await user.click(screen.getByRole('button', { name: 'Gestisci il timer' }));
    expect(screen.queryByRole('menuitem', { name: 'Riprendi' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('menuitem', { name: 'Metti in pausa' }));
    expect(act).toHaveBeenCalledWith(boardWrites.timer('pause'));
  });

  it('shows a paused timer frozen, which the Master resumes', async () => {
    const { act, user } = renderBoard(<SessionZeroHeader readAtMs={NOW} onPick={vi.fn()} />, { board: { can_manage: true, timer: paused } });
    expect(screen.getByRole('timer')).toHaveTextContent('2:05');
    expect(screen.getByRole('timer')).toHaveTextContent('In pausa');
    await user.click(screen.getByRole('button', { name: 'Gestisci il timer' }));
    expect(screen.queryByRole('menuitem', { name: 'Metti in pausa' })).not.toBeInTheDocument();
    expect(await screen.findByRole('menuitem', { name: 'Ferma e azzera' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Riprendi' }));
    expect(act).toHaveBeenCalledWith(boardWrites.timer('resume'));
  });

  it('lets the Master start a timer of a preset length', async () => {
    const { act, user } = renderBoard(<SessionZeroHeader readAtMs={NOW} onPick={vi.fn()} />, {
      board: { can_manage: true, timer: { ...paused, state: 'stopped', remaining_s: null } },
    });
    // With no timer the Master's chip is the clock alone.
    expect(screen.getByRole('timer')).toHaveTextContent(/^$/);
    await user.click(screen.getByRole('button', { name: 'Gestisci il timer' }));
    expect(screen.queryByRole('menuitem', { name: 'Ferma e azzera' })).not.toBeInTheDocument();
    expect(await screen.findByRole('menuitem', { name: '5 minuti' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: '15 minuti' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: '10 minuti' }));
    expect(act).toHaveBeenCalledWith(boardWrites.timer('start', 10));
  });

  it('lets the Master start a timer of their own length, 1 to 60 minutes', async () => {
    const { act, user } = renderBoard(<SessionZeroHeader readAtMs={NOW} onPick={vi.fn()} />, { board: { can_manage: true } });
    const open = async () => {
      await user.click(screen.getByRole('button', { name: 'Gestisci il timer' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Durata personalizzata' }));
      return screen.findByRole('textbox', { name: 'Minuti' });
    };

    await open();
    await user.click(screen.getByRole('button', { name: 'Annulla' }));
    expect(act).not.toHaveBeenCalled();

    const minutes = await open();
    await user.clear(minutes);
    expect(screen.getByRole('button', { name: 'Avvia' })).toBeDisabled();
    await user.type(minutes, '25');
    // The dialog stays open until the timer has started.
    act.mockImplementationOnce(() => undefined);
    await user.click(screen.getByRole('button', { name: 'Avvia' }));
    expect(act).toHaveBeenCalledWith(boardWrites.timer('start', 25), expect.any(Function));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Avvia' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('offers the Master no timer menu while previewing the Room', () => {
    renderBoard(<SessionZeroHeader readAtMs={NOW} onPick={vi.fn()} />, { board: { can_manage: true, timer: paused }, writable: false });
    expect(screen.getByRole('timer')).toHaveTextContent('2:05');
    expect(screen.queryByRole('button', { name: 'Gestisci il timer' })).not.toBeInTheDocument();
  });

  // Spec 46c Decision 3: the Master deletes the Session 0, after asking.
  it('lets the Master delete the Session 0 after confirming', async () => {
    const { act, user } = renderBoard(<SessionZeroHeader readAtMs={NOW} onPick={vi.fn()} />, { board: { can_manage: true } });
    const ask = async () => {
      await user.click(screen.getByRole('button', { name: 'Azioni della Sessione 0' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Elimina Sessione 0' }));
      return screen.findByRole('dialog', { name: 'Eliminare questa Sessione 0?' });
    };

    expect(await ask()).toHaveTextContent('bozze comprese');
    await user.click(screen.getByRole('button', { name: 'Annulla' }));
    await ask();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(act).not.toHaveBeenCalled();

    act.mockImplementationOnce(() => undefined);
    await user.click(within(await ask()).getByRole('button', { name: 'Elimina' }));
    expect(act).toHaveBeenCalledWith(boardWrites.deleteSessionZero(), expect.any(Function));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Elimina' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  // Spec 46d Decision 4, ticket 490: the session and timer by the title, the drafts and the Master's actions on the right.
  it('puts the session and the timer by the title, the drafts and the Master\'s actions among the heading\'s actions', () => {
    renderBoard(<SessionZeroHeader readAtMs={NOW} onPick={vi.fn()} />, {
      board: {
        can_manage: true,
        timer: paused,
        retro: [rawPostItColumn({ cards: [rawPostIt({ draft: true, published_at: null, can_publish: true })] })],
      },
    });
    const titleRow = screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement;
    expect(within(titleRow).getByRole('combobox', { name: 'Sessione da mostrare' })).toHaveValue('Sessione 0');
    expect(within(titleRow).getByRole('timer')).toBeInTheDocument();
    const actions = document.querySelector('.page-heading-actions') as HTMLElement;
    expect(within(actions).getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? button.textContent)).toEqual([
      'Pubblica bozze (1)',
      'Nuova sessione',
      'Azioni della Sessione 0',
    ]);
  });

  it('shows a Player their drafts to publish among the heading\'s actions', async () => {
    const { act, user } = renderBoard(<SessionZeroHeader readAtMs={NOW} onPick={vi.fn()} />, {
      board: { retro: [rawPostItColumn({ cards: [rawPostIt({ draft: true, published_at: null, can_publish: true })] })] },
    });
    const actions = document.querySelector('.page-heading-actions') as HTMLElement;
    expect(within(actions).getAllByRole('button').map((button) => button.textContent)).toEqual(['Pubblica bozze (1)']);
    await user.click(within(actions).getByRole('button', { name: 'Pubblica bozze (1)' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(act).not.toHaveBeenCalled();
  });

  it('offers no new session nor drafts to publish on a closed session', () => {
    const rounds = [
      { id: 'round-1', number: 1, title: null, started_at: '2026-10-01T09:00:00Z', closed_at: '2026-10-20T09:00:00Z' },
      { id: 'round-2', number: 2, title: null, started_at: '2026-10-20T09:00:00Z', closed_at: null },
    ];
    renderBoard(<SessionZeroHeader readAtMs={NOW} onPick={vi.fn()} />, {
      board: {
        can_manage: true,
        rounds,
        round_id: 'round-1',
        retro: [rawPostItColumn({ cards: [rawPostIt({ draft: true, published_at: null, can_publish: true })] })],
      },
    });
    expect(screen.queryByRole('button', { name: 'Nuova sessione' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pubblica bozze/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Azioni della Sessione 0' })).toBeInTheDocument();
  });

  it('offers no deletion to a Player or while previewing the Room', () => {
    renderBoard(<SessionZeroHeader readAtMs={NOW} onPick={vi.fn()} />, { board: { can_manage: true }, writable: false });
    expect(screen.queryByRole('button', { name: 'Azioni della Sessione 0' })).not.toBeInTheDocument();
  });
});
