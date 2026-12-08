import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../../lib/apiClient';
import { notifyError, notifySuccess } from '../../../lib/notify';
import { rawNote } from '../../fixtures';
import { createTestQueryClient, openNoteActions, renderWithProviders } from '../../utils';
import { NoteList } from '../../../components/notes/NoteList';
import { toNote, type RawNote } from '../../../lib/notes';
import type { Document } from '../../../types/document';
import type { Member } from '../../../types/member';
import type { Note } from '../../../types/note';
import type { RevealedInDocument } from '../../../types/reveal';

vi.mock('../../../lib/apiClient', () => ({ apiFetch: vi.fn() }));
vi.mock('../../../lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));

const fetchMock = vi.mocked(apiFetch);
const BASE = '/rooms/room-1/documents/doc-1/notes';

const members: Member[] = [
  {
    userId: 'user-1',
    role: 'player',
    isAdmin: false,
    email: 'giocatore@example.com',
    displayName: 'Giocatore',
    pronouns: null,
    bio: null,
    avatarUrl: null,
  },
];

function note(overrides: Record<string, unknown> = {}): Note {
  return toNote(rawNote(overrides) as RawNote);
}

const first = () => note();
const second = () =>
  note({ id: 'note-2', title: 'Trappola', description: 'Un dardo.', position: 1 });

function render(notes: Note[], canAdd = true, route = '/') {
  const view = renderWithProviders(
    <div data-testid="host">
      <NoteList
        roomId="room-1"
        documentId="doc-1"
        notes={notes}
        members={members}
        canAdd={canAdd}
      />
    </div>,
    { route },
  );
  openNoteActions();
  return { host: screen.getByTestId('host'), user: userEvent.setup(), view };
}

const titles = () => screen.queryAllByRole('heading', { level: 2 }).map((h) => h.textContent);

beforeEach(() => {
  fetchMock.mockReset();
  vi.mocked(notifyError).mockClear();
  fetchMock.mockResolvedValue(rawNote());
});

describe('what is shown', () => {
  // The page must look as it did before Notes existed.
  it('renders nothing with no Notes and no right to add one', () => {
    const { host } = render([], false);

    expect(host).toBeEmptyDOMElement();
  });

  it('offers only the add action to an Owner of a Document without Notes', () => {
    render([], true);

    expect(screen.getByRole('button', { name: 'Aggiungi Nota' })).toBeInTheDocument();
    expect(titles()).toEqual([]);
  });

  it('lists the Notes exactly as given, in order', () => {
    render([first(), second()]);

    expect(titles()).toEqual(['Porta segreta', 'Trappola']);
    expect(screen.getByText('Un dardo.')).toBeInTheDocument();
  });

  // The backend leaves hidden Notes out. Nothing here may hint that some were.
  it('shows no trace of Notes it was not given', () => {
    const { host } = render([first()], false);

    expect(titles()).toEqual(['Porta segreta']);
    expect(host).not.toHaveTextContent(/nascost|hidden|\d+ Not/i);
  });

  it('gives a plain reader the text and no controls', () => {
    render([note({ can_edit: false, can_delete: false })], false);

    expect(screen.getByText('Dietro la libreria.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('adding a Note', () => {
  it('opens a form, saves it, and closes it', async () => {
    const { user } = render([first()]);

    await user.click(screen.getByRole('button', { name: 'Aggiungi Nota' }));
    await user.type(screen.getByRole('textbox', { name: /Titolo/ }), 'Trappola');
    await user.type(screen.getByRole('textbox', { name: 'Descrizione' }), 'Un dardo.');
    await user.click(screen.getAllByRole('button', { name: 'Aggiungi Nota' })[0]);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(BASE, {
        method: 'POST',
        json: {
          title: 'Trappola',
          description: 'Un dardo.',
          visibility: 'room',
          selective_user_ids: [],
          relational_link: false,
        },
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: /Titolo/ })).not.toBeInTheDocument(),
    );
  });

  it('cancels without saving', async () => {
    const { user } = render([]);

    await user.click(screen.getByRole('button', { name: 'Aggiungi Nota' }));
    await user.click(screen.getByRole('button', { name: 'Annulla' }));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Aggiungi Nota' })).toBeInTheDocument();
  });

  it('reports a failure and keeps what was typed', async () => {
    fetchMock.mockRejectedValue(new Error('Troppe Note'));
    const { user } = render([]);

    await user.click(screen.getByRole('button', { name: 'Aggiungi Nota' }));
    await user.type(screen.getByRole('textbox', { name: /Titolo/ }), 'Trappola');
    await user.click(screen.getAllByRole('button', { name: 'Aggiungi Nota' })[0]);

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
    expect(screen.getByRole('textbox', { name: /Titolo/ })).toHaveValue('Trappola');
  });
});

describe('editing a Note', () => {
  it('saves the change', async () => {
    const { user } = render([first(), second()]);

    await user.click(screen.getByRole('button', { name: 'Modifica Nota: Trappola' }));
    const title = screen.getByRole('textbox', { name: /Titolo/ });
    await user.clear(title);
    await user.type(title, 'Dardo');
    await user.click(screen.getByRole('button', { name: 'Salva' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(`${BASE}/note-2`, {
        method: 'PATCH',
        json: expect.objectContaining({ title: 'Dardo' }),
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: /Titolo/ })).not.toBeInTheDocument(),
    );
  });

  it('reports a failure and stays open', async () => {
    fetchMock.mockRejectedValue(new Error('Non trovata'));
    const { user } = render([first()]);

    await user.click(screen.getByRole('button', { name: 'Modifica Nota: Porta segreta' }));
    await user.click(screen.getByRole('button', { name: 'Salva' }));

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
    expect(screen.getByRole('textbox', { name: /Titolo/ })).toBeInTheDocument();
  });

  // Only the Note being saved shows progress, not its neighbours.
  it('shows progress on the Note being saved only', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    const { user } = render([first(), second()]);

    await user.click(screen.getByRole('button', { name: 'Modifica Nota: Porta segreta' }));
    await user.click(screen.getByRole('button', { name: 'Salva' }));
    await user.click(screen.getByRole('button', { name: 'Modifica Nota: Trappola' }));

    const [saving, idle] = screen.getAllByRole('button', { name: 'Salva' });
    expect(saving).toHaveAttribute('data-loading', 'true');
    expect(idle).not.toHaveAttribute('data-loading');
  });
});

describe('deleting a Note', () => {
  it('deletes it after the confirmation', async () => {
    const { user } = render([first(), second()]);

    await user.click(screen.getByRole('button', { name: 'Elimina Nota: Trappola' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Elimina' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(`${BASE}/note-2`, { method: 'DELETE' }),
    );
  });

  it('reports a failure', async () => {
    fetchMock.mockRejectedValue(new Error('Non trovata'));
    const { user } = render([first()]);

    await user.click(screen.getByRole('button', { name: 'Elimina Nota: Porta segreta' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Elimina' }));

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
  });

  // Only the Note being deleted is marked busy, not its neighbours.
  it('marks only the deleted Note as busy', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    const { user } = render([first(), second()]);

    await user.click(screen.getByRole('button', { name: 'Elimina Nota: Porta segreta' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Elimina' }));
    await user.click(screen.getByRole('button', { name: 'Elimina Nota: Trappola' }));

    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Elimina' }),
    ).not.toHaveAttribute('data-loading');
  });
});

describe('reordering', () => {
  it('sends the new order of the Notes it shows', async () => {
    const { user } = render([first(), second()]);

    await user.click(screen.getByRole('button', { name: 'Sposta giù la Nota: Porta segreta' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(`${BASE}/order`, {
        method: 'PUT',
        json: { note_ids: ['note-2', 'note-1'] },
      }),
    );
  });

  it('moves a Note up', async () => {
    const { user } = render([first(), second()]);

    await user.click(screen.getByRole('button', { name: 'Sposta su la Nota: Trappola' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(`${BASE}/order`, {
        method: 'PUT',
        json: { note_ids: ['note-2', 'note-1'] },
      }),
    );
  });

  it('cannot move the ends outward, so a lone Note has no move to make', () => {
    render([first(), second()]);

    expect(screen.getByRole('button', { name: 'Sposta su la Nota: Porta segreta' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sposta giù la Nota: Trappola' })).toBeDisabled();
  });

  it('reports a failure', async () => {
    fetchMock.mockRejectedValue(new Error('Ordine non valido'));
    const { user } = render([first(), second()]);

    await user.click(screen.getByRole('button', { name: 'Sposta giù la Nota: Porta segreta' }));

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
  });

  it('blocks a second move while one is being saved', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    const { user } = render([first(), second()]);

    await user.click(screen.getByRole('button', { name: 'Sposta giù la Nota: Porta segreta' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Sposta su la Nota: Trappola' })).toBeDisabled(),
    );
  });
});

// Spec 22: the Master reveals one Note; a Note revealed to the viewer is marked.
describe('revealing a Note', () => {
  const master: Member = { ...members[0], userId: 'master', role: 'master', displayName: 'Master' };
  const alice: Member = { ...members[0], userId: 'alice', displayName: 'Alice' };
  const roomDocument = (notes: Note[]): Document => ({
    id: 'doc-1',
    roomId: 'room-1',
    name: 'Il Cancello',
    description: '',
    visibility: 'room',
    images: [],
    tagIds: [],
    ownerIds: [],
    selectiveUserIds: [],
    playedBy: null,
    subtitle: null,
    notes,
    files: [],
  });

  function renderAsMaster(notes: Note[]) {
    renderWithProviders(
      <NoteList
        roomId="room-1"
        documentId="doc-1"
        notes={notes}
        members={[master, alice]}
        canAdd
        defaultVisibility="master"
        revealFrom={roomDocument(notes)}
      />,
    );
    openNoteActions();
    return userEvent.setup();
  }

  it('reveals a hidden Note to the whole Room', async () => {
    vi.mocked(notifySuccess).mockClear();
    const secret = note({ visibility: 'master' });
    const user = renderAsMaster([secret, second()]);

    // A Note the whole Room already sees has nothing to reveal.
    expect(screen.queryByRole('button', { name: 'Rivela: Trappola' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rivela: Porta segreta' }));
    const dialog = screen.getByRole('dialog', { name: 'Rivela "Porta segreta"' });
    await user.click(within(dialog).getByRole('radio', { name: 'A tutta la Stanza' }));
    expect(within(dialog).getByText('Ottengono accesso: Alice')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Rivela' }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(`${BASE}/note-1/reveal`, {
        method: 'POST',
        json: { to_room: true, user_ids: [] },
      }),
    );
    await waitFor(() => expect(notifySuccess).toHaveBeenCalledWith('Rivelato.'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('reports a refused Reveal and stays open', async () => {
    fetchMock.mockRejectedValue(new Error('no'));
    const user = renderAsMaster([note({ visibility: 'master' })]);

    await user.click(screen.getByRole('button', { name: 'Rivela: Porta segreta' }));
    await user.click(screen.getByRole('radio', { name: 'A tutta la Stanza' }));
    await user.click(screen.getByRole('button', { name: 'Rivela' }));

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  // VR-05: a new Note starts at the Room's default visibility.
  it('starts a new Note at the Room default', async () => {
    const user = renderAsMaster([]);

    await user.click(screen.getByRole('button', { name: 'Aggiungi Nota' }));

    expect(screen.getByRole('combobox', { name: 'Visibilità' })).toHaveValue('Solo Master');
  });

  it('marks the Notes this visit opened as revealed', () => {
    const queryClient = createTestQueryClient();
    const revealed: RevealedInDocument = { document: false, noteIds: ['note-2'], commentIds: [] };
    queryClient.setQueryData(['reveal-visit', 'room-1', 'doc-1'], revealed);
    renderWithProviders(
      <NoteList
        roomId="room-1"
        documentId="doc-1"
        notes={[first(), second()]}
        members={members}
        canAdd={false}
      />,
      { queryClient },
    );

    const items = screen.getAllByTestId('note-item');
    expect(within(items[0]).queryByText('Rivelato')).not.toBeInTheDocument();
    expect(within(items[1]).getByText('Rivelato')).toBeInTheDocument();
  });
});

// Spec 21: a search result leads to `#note-<id>`.
describe('Note anchors', () => {
  it('scrolls to the anchored Note and lights it up, once', () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    const { view } = render([first(), second()], true, '/rooms/room-1/documents/doc-1#note-note-2');

    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toHaveAttribute('id', 'note-note-2');
    expect(document.getElementById('note-note-2')).toHaveClass('anchor-flash');

    // A later change to the Notes doesn't scroll back to it.
    view.rerender(
      <div data-testid="host">
        <NoteList roomId="room-1" documentId="doc-1" notes={[second()]} members={members} canAdd />
      </div>,
    );
    expect(scroll).toHaveBeenCalledTimes(1);
    scroll.mockRestore();
  });

  it('ignores an anchor to a Note it was not given', () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    render([first()], true, '/rooms/room-1/documents/doc-1#note-hidden');

    expect(scroll).not.toHaveBeenCalled();
    scroll.mockRestore();
  });
});

// Spec 24b Decision 3: a Note has no history of its own, it is in the Document's.
describe('history', () => {
  it('offers no history on a Note', () => {
    render([first(), second()]);

    expect(screen.queryByRole('button', { name: /^Storico/ })).not.toBeInTheDocument();
  });
});

describe('two columns (ticket 86)', () => {
  function renderColumns(split: { index: number; block: number } | null, rest: HTMLElement | null) {
    const notes = [
      note({ description: 'Uno.\n\nDue.\n\nTre.' }),
      second(),
      note({ id: 'note-3', title: 'Rifugio', description: 'Una villa.', position: 2 }),
    ];
    renderWithProviders(
      <div data-testid="left">
        <NoteList
          roomId="room-1"
          documentId="doc-1"
          notes={notes}
          members={members}
          canAdd
          columns={{ split, rest }}
        />
      </div>,
    );
    return screen.getByTestId('left');
  }

  it('continues a split Note on the right under its muted title, then the other Notes', () => {
    const rest = document.body.appendChild(document.createElement('div'));
    const left = renderColumns({ index: 0, block: 2 }, rest);

    expect(within(left).getAllByRole('heading', { level: 2 })).toHaveLength(1);
    const kept = left.querySelector('.note-item .markdown-text');
    expect(kept).toHaveTextContent(/^Uno\.Due\.$/);
    expect(within(rest).getByText(`${first().title} (continua)`)).toBeInTheDocument();
    expect(rest.querySelector('.note-continued .markdown-text')).toHaveTextContent(/^Tre\.$/);
    expect(within(rest).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Trappola',
      'Rifugio',
    ]);
    expect(within(rest).getByRole('button', { name: 'Aggiungi Nota' })).toBeInTheDocument();
    rest.remove();
  });

  it('moves a whole Note when the split falls before it', () => {
    const rest = document.body.appendChild(document.createElement('div'));
    const left = renderColumns({ index: 1, block: 0 }, rest);

    expect(within(left).getAllByRole('heading', { level: 2 })).toHaveLength(1);
    expect(rest.querySelector('.note-continued')).toBeNull();
    expect(within(rest).getAllByRole('heading', { level: 2 })).toHaveLength(2);
    rest.remove();
  });

  it('keeps every Note on the left until the right column exists, or for a stale split', () => {
    expect(within(renderColumns({ index: 1, block: 0 }, null)).getAllByRole('heading', { level: 2 })).toHaveLength(3);
  });

  it('ignores a split measured on a Note since removed', () => {
    const rest = document.body.appendChild(document.createElement('div'));
    const left = renderColumns({ index: 5, block: 1 }, rest);

    expect(within(left).getAllByRole('heading', { level: 2 })).toHaveLength(3);
    expect(rest).toBeEmptyDOMElement();
    rest.remove();
  });
});
