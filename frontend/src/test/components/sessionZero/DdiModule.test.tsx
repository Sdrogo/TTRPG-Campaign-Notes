import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DdiBoard } from '../../../components/sessionZero/DdiModule';
import { ApiError, apiFetch } from '../../../lib/apiClient';
import { boardWrites } from '../../../lib/sessionZero';
import { rawDocument, rawNote } from '../../fixtures';
import { matchMediaQueries } from '../../media';
import { CLEAR_44, clearButtonSize, members, renderBoard } from './harness';

vi.mock('../../../lib/apiClient', async (original) => ({
  ...(await original<typeof import('../../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));

const fetchMock = vi.mocked(apiFetch);

function acceptance(overrides: Record<string, unknown> = {}) {
  return { user_id: 'user-2', accepted_at: '2026-10-28T09:00:00Z', outdated: false, mine: false, ...overrides };
}

/** A session whose current step is a DDI, with `overrides` on its content. */
function ddiBoard(overrides: Record<string, unknown> = {}, board: Record<string, unknown> = {}) {
  return {
    modules: [
      {
        id: 'm-ddi',
        kind: 'ddi',
        position: 0,
        columns: [],
        ddi: {
          document_id: 'doc-ddi',
          document_hidden: false,
          changed_at: '2026-10-28T08:00:00Z',
          acceptances: [],
          can_accept: false,
          ...overrides,
        },
      },
    ],
    current_module_id: 'm-ddi',
    ...board,
  };
}

const closed = [{ id: 'round-1', number: 1, title: null, started_at: '2026-10-01T09:00:00Z', closed_at: '2026-10-20T09:00:00Z' }];

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation((path: string) => {
    if (path === '/rooms/room-1/documents/doc-ddi') {
      return Promise.resolve(
        rawDocument({
          id: 'doc-ddi',
          name: "Dichiarazione d'Intenti",
          description: '## Dietro il Tavolo',
          notes: [rawNote({ title: 'Orari', description: 'Il venerdì.' })],
        }),
      );
    }
    if (path === '/rooms/room-1/documents') {
      return Promise.resolve([rawDocument({ id: 'doc-ddi', name: 'DDI' }), rawDocument({ id: 'doc-2', name: 'Altra' })]);
    }
    return Promise.reject(new ApiError(404, 'Not found'));
  });
});

describe('DdiBoard', () => {
  it('shows nothing on a step that is not a DDI', () => {
    renderBoard(<DdiBoard roomId="room-1" />);
    expect(screen.queryByRole('region', { name: 'DDI' })).not.toBeInTheDocument();
  });
});

describe('DdiBoard for the Master', () => {
  const master = (overrides: Record<string, unknown> = {}, board: Record<string, unknown> = {}) =>
    ddiBoard(overrides, { can_manage: true, ...board });

  // Spec 47 Decision 8; ticket #476 design 08: with no Document the two actions sit in the empty box.
  it('picks the Document or makes it from the template while there is none', async () => {
    const { act, user } = renderBoard(<DdiBoard roomId="room-1" />, { board: master({ document_id: null }) });
    expect(screen.getByText('Scegli la DDI del tavolo.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Impostazioni' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Documento della DDI' }));
    await user.click(await screen.findByRole('option', { name: 'Altra' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.setDdiDocument('m-ddi', 'doc-2'));
    await user.click(screen.getByRole('button', { name: 'Crea dal modello' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.createDdiFromTemplate('m-ddi'), expect.any(Function));
  });

  // Ticket #476 AC2: the Document and the template move into the settings, closed when the step opens.
  it('changes the Document from the settings, closed at first', async () => {
    const { act, user } = renderBoard(<DdiBoard roomId="room-1" />, { board: master() });
    const settings = screen.getByRole('button', { name: 'Impostazioni' });
    expect(settings).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: 'Documento della DDI' })).not.toBeInTheDocument();
    await user.click(settings);
    expect(screen.getByText('Il Documento che il tavolo legge e accetta.')).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Documento della DDI' }));
    await user.click(await screen.findByRole('option', { name: 'Altra' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.setDdiDocument('m-ddi', 'doc-2'));
    await user.click(screen.getByRole('button', { name: 'Crea dal modello' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.createDdiFromTemplate('m-ddi'), expect.any(Function));
  });

  // AC9 (QA #482): on a touch screen the Document's "x" is 44px, written on the button itself.
  it('gives the Document a 44px "x" on a touch screen', async () => {
    const restore = matchMediaQueries(['(pointer: coarse)']);
    try {
      const { user } = renderBoard(<DdiBoard roomId="room-1" />, { board: master() });
      await user.click(screen.getByRole('button', { name: 'Impostazioni' }));
      expect(clearButtonSize(screen.getByRole('combobox', { name: 'Documento della DDI' }))).toBe(CLEAR_44);
    } finally {
      restore();
    }
  });

  // AC3: how many accepted, without opening anything; each Player's state one click away.
  it('shows the Document and who accepted it in the table strip', async () => {
    const roomMembers = [
      ...members,
      { ...members[0], userId: 'user-3', displayName: 'Carlo' },
      { ...members[0], userId: 'user-4', displayName: 'Dora' },
    ];
    const { user } = renderBoard(<DdiBoard roomId="room-1" />, {
      board: master({ acceptances: [acceptance(), acceptance({ user_id: 'user-3', outdated: true })] }),
      roomMembers,
    });
    expect(screen.getByRole('heading', { level: 2, name: "Dichiarazione d'Intenti" })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Apri il Documento' })).toBeInTheDocument();
    // QA #482: the step heading is the only title; the card doesn't repeat a name equal to it.
    expect(screen.getAllByText("Dichiarazione d'Intenti")).toHaveLength(1);
    // Spec 48: the template's Markdown headings read as headings.
    expect(screen.getByRole('heading', { name: 'Dietro il Tavolo' })).toBeInTheDocument();
    expect(screen.getByText('Orari')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Apri il Documento' })).toHaveAttribute('href', '/rooms/room-1/documents/doc-ddi');
    expect(screen.getByText('Hanno accettato: 1 su 3')).toBeInTheDocument();
    expect(screen.queryByText('Carlo')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Dettagli' }));
    const row = (name: string) => screen.getByText(name).closest('.sz-strip-detail') as HTMLElement;
    expect(within(row('Bianca')).getByText('Ha accettato')).toBeInTheDocument();
    expect(within(row('Carlo')).getByText('Da riaccettare')).toBeInTheDocument();
    expect(within(row('Carlo')).getByText(/aveva accettato prima della modifica del 28 ottobre/)).toBeInTheDocument();
    expect(within(row('Dora')).getByText('Non ancora')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nascondi i dettagli' }));
    expect(screen.queryByText('Carlo')).not.toBeInTheDocument();
  });

  it('names the Document in small print when its name isn\'t the step\'s', async () => {
    fetchMock.mockImplementation((path: string) =>
      path === '/rooms/room-1/documents/doc-ddi'
        ? Promise.resolve(rawDocument({ id: 'doc-ddi', name: 'Patto del tavolo', description: 'Testo.' }))
        : Promise.reject(new ApiError(404, 'Not found')),
    );
    renderBoard(<DdiBoard roomId="room-1" />, { board: master() });
    const name = await screen.findByText('Patto del tavolo');
    expect(name).toHaveClass('sz-ddi-name');
    expect(screen.queryByRole('heading', { name: 'Patto del tavolo' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: "Dichiarazione d'Intenti" })).toBeInTheDocument();
  });

  it('says only "to accept again" when the DDI has no change date', async () => {
    const { user } = renderBoard(<DdiBoard roomId="room-1" />, {
      board: master({ changed_at: null, acceptances: [acceptance({ outdated: true })] }),
    });
    await user.click(screen.getByRole('button', { name: 'Dettagli' }));
    expect(screen.getByText('Da riaccettare')).toBeInTheDocument();
    expect(screen.queryByText(/aveva accettato/)).not.toBeInTheDocument();
  });

  it('says when there are no Players, and only shows a closed session\'s DDI', async () => {
    renderBoard(<DdiBoard roomId="room-1" />, { board: master({}, { rounds: closed }), roomMembers: [] });
    expect(screen.getByText('Nessun Player nella Stanza. Invita qualcuno dalla pagina della Stanza.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Impostazioni' })).not.toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Apri il Documento' })).toBeInTheDocument();
    document.body.innerHTML = '';
    renderBoard(<DdiBoard roomId="room-1" />, { board: master({ document_id: null }, { rounds: closed }) });
    expect(screen.getByText('Scegli la DDI del tavolo.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Crea dal modello' })).not.toBeInTheDocument();
  });

  it('says when the Document can\'t be read, and tries again', async () => {
    const { user } = renderBoard(<DdiBoard roomId="room-1" />, { board: master({ document_id: 'gone' }) });
    expect(await screen.findByText('Non riesco a leggere la DDI.')).toBeInTheDocument();
    const calls = fetchMock.mock.calls.filter(([path]) => path === '/rooms/room-1/documents/gone').length;
    await user.click(screen.getByRole('button', { name: 'Riprova' }));
    await vi.waitFor(() =>
      expect(fetchMock.mock.calls.filter(([path]) => path === '/rooms/room-1/documents/gone').length).toBeGreaterThan(calls),
    );
  });
});

describe('DdiBoard for a Player', () => {
  it('says when there is no DDI yet, or one they don\'t see', () => {
    renderBoard(<DdiBoard roomId="room-1" />, { board: ddiBoard({ document_id: null }) });
    expect(screen.getByText('Il Master non ha ancora scelto la DDI.')).toBeInTheDocument();
    document.body.innerHTML = '';
    renderBoard(<DdiBoard roomId="room-1" />, { board: ddiBoard({ document_id: null, document_hidden: true }) });
    expect(screen.getByText('Il Master non ti ha ancora reso visibile la DDI.')).toBeInTheDocument();
  });

  // Decision 8: "I have read and accept" at the end, taken back, or given again after a change.
  it('accepts the DDI from the box at its end', async () => {
    const { act, user } = renderBoard(<DdiBoard roomId="room-1" />, { board: ddiBoard({ can_accept: true }) });
    expect(await screen.findByRole('link', { name: 'Apri il Documento' })).toBeInTheDocument();
    expect(screen.getByText('Hai letto tutto?')).toBeInTheDocument();
    // The strip is the Master's: a Player isn't told who else accepted.
    expect(screen.queryByText(/Hanno accettato/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ho letto e accetto' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.acceptDdi('m-ddi', true));
  });

  // AC7: the Player can tell they accepted the current version.
  it('shows the acceptance on top and at the end, and withdraws it', async () => {
    const { act, user } = renderBoard(<DdiBoard roomId="room-1" />, {
      board: ddiBoard({ acceptances: [acceptance({ user_id: 'user-1', mine: true })] }),
    });
    expect(screen.getByText('Accettata')).toBeInTheDocument();
    expect(screen.getByText('Hai accettato questa versione.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ritira' }));
    expect(act).toHaveBeenLastCalledWith(boardWrites.acceptDdi('m-ddi', false));
  });

  it('asks again once the DDI changed', () => {
    renderBoard(<DdiBoard roomId="room-1" />, {
      board: ddiBoard({ can_accept: true, acceptances: [acceptance({ user_id: 'user-1', mine: true, outdated: true })] }),
    });
    expect(screen.getByText("La DDI è cambiata dopo che l'hai accettata.")).toBeInTheDocument();
    expect(screen.queryByText('Accettata')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ho letto e accetto' })).toBeEnabled();
  });

  it('only reads a closed session\'s DDI, and has nothing to do without an acceptance', () => {
    renderBoard(<DdiBoard roomId="room-1" />, { board: ddiBoard({ can_accept: true }, { rounds: closed }) });
    expect(screen.queryByRole('button', { name: 'Ho letto e accetto' })).not.toBeInTheDocument();
    document.body.innerHTML = '';
    renderBoard(<DdiBoard roomId="room-1" />, { board: ddiBoard() });
    expect(screen.queryByRole('button', { name: 'Ritira' })).not.toBeInTheDocument();
    expect(screen.queryByText('Hai letto tutto?')).not.toBeInTheDocument();
  });

  // Design 08: "View as Player" shows the button as the Player sees it, without acting.
  it('shows the accept button disabled while the Master previews the Room as the Player', () => {
    renderBoard(<DdiBoard roomId="room-1" />, { board: ddiBoard({ can_accept: true }), writable: false });
    expect(screen.getByRole('button', { name: 'Ho letto e accetto' })).toBeDisabled();
    document.body.innerHTML = '';
    renderBoard(<DdiBoard roomId="room-1" />, {
      board: ddiBoard({ acceptances: [acceptance({ user_id: 'user-1', mine: true })] }),
      writable: false,
    });
    expect(screen.getByText('Hai accettato questa versione.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ritira' })).not.toBeInTheDocument();
  });
});
