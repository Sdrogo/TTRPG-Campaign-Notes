import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch } from '../../../lib/apiClient';
import { notifyError, notifySuccess } from '../../../lib/notify';
import { DocumentEditForm } from '../../../components/documents/DocumentEditForm';
import { matchMediaQueries } from '../../media';
import { rawDocument, rawNote, rawVersion } from '../../fixtures';
import { renderWithProviders } from '../../utils';
import type { Document } from '../../../types/document';
import type { Member } from '../../../types/member';
import type { Note } from '../../../types/note';

vi.mock('../../../lib/apiClient', async (original) => ({
  ...(await original<typeof import('../../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));
vi.mock('../../../lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));
vi.mock('../../../components/landing/Sortable', () => import('../landing/sortableMock'));
const navigate = vi.fn();
vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof import('react-router-dom')>()),
  useNavigate: () => navigate,
}));

const fetchMock = vi.mocked(apiFetch);
const DOC = '/rooms/room-1/documents/doc-1';

const members: Member[] = [
  {
    userId: 'user-2',
    role: 'player',
    isAdmin: false,
    email: null,
    displayName: 'Giulia',
    pronouns: null,
    bio: null,
    avatarUrl: null,
  },
];

function note(id: string, title: string, overrides: Partial<Note> = {}): Note {
  return {
    id,
    documentId: 'doc-1',
    title,
    description: `${title}: testo`,
    visibility: 'room',
    selectiveUserIds: [],
    position: 0,
    createdAt: '',
    updatedAt: '',
    relationalLink: false,
    canEdit: true,
    canDelete: true,
    ...overrides,
  };
}

function document(overrides: Partial<Document> = {}): Document {
  return {
    id: 'doc-1',
    roomId: 'room-1',
    name: 'Il Cancello',
    subtitle: null,
    description: 'Una porta.',
    visibility: 'room',
    images: [],
    tagIds: [],
    ownerIds: ['user-1'],
    selectiveUserIds: [],
    playedBy: null,
    notes: [note('a', 'Aspetto'), note('b', 'Storia', { visibility: 'master' })],
    files: [],
    editToken: 'tok-1',
    ...overrides,
  };
}

interface Server {
  /** What `PUT .../full` answers. */
  save: () => Promise<unknown>;
  /** The Document as saved meanwhile, read after a 409. */
  fresh: () => Promise<unknown>;
  versions: unknown[];
}

let server: Server;

beforeEach(() => {
  fetchMock.mockReset();
  navigate.mockReset();
  vi.mocked(notifyError).mockClear();
  vi.mocked(notifySuccess).mockClear();
  server = {
    save: () => Promise.resolve(rawDocument()),
    fresh: () => Promise.resolve(rawDocument()),
    versions: [rawVersion({ edited_by: 'user-2', updated_at: '2026-12-08T17:42:00Z' })],
  };
  fetchMock.mockImplementation((path: string, init?: { method?: string }) => {
    if (path === `${DOC}/full`) return server.save();
    if (path === DOC && init?.method === 'DELETE') return Promise.resolve(undefined);
    if (path === DOC) return server.fresh();
    if (path === `${DOC}/versions`) return Promise.resolve(server.versions);
    return Promise.resolve([]);
  });
});

function render(doc: Document = document(), canManageTags = false) {
  const onDone = vi.fn();
  const user = userEvent.setup();
  renderWithProviders(
    <DocumentEditForm
      roomId="room-1"
      document={doc}
      tags={[]}
      members={members}
      canManageTags={canManageTags}
      defaultVisibility="private"
      promotion={null}
      onDone={onDone}
    />,
  );
  return { onDone, user };
}

const titles = () =>
  screen.getAllByRole('textbox', { name: 'Titolo' }).map((input) => (input as HTMLInputElement).value);
const card = (title: string) =>
  screen.getByDisplayValue(title).closest<HTMLElement>('.note-edit-card')!;
const saveButton = () => screen.getByRole('button', { name: 'Salva modifiche' });
const sentBody = () => {
  const call = fetchMock.mock.calls.find(([path]) => path === `${DOC}/full`);
  return (call![1] as { json: Record<string, unknown> }).json;
};
const reorder = () => screen.getByRole('button', { name: /^Riordina/ });

describe('the Notes in the form', () => {
  it('lists every Note as an editable card, with the Markdown bar', () => {
    render();

    expect(titles()).toEqual(['Aspetto', 'Storia']);
    expect(within(card('Storia')).getByRole('textbox', { name: /Descrizione/ })).toHaveValue(
      'Storia: testo',
    );
    expect(within(card('Aspetto')).getByRole('button', { name: 'Grassetto' })).toBeInTheDocument();
    expect(screen.getByText(/Trascina ⠿ per cambiare l'ordine/)).toBeInTheDocument();
    expect(screen.getByText('Nessuna modifica')).toBeInTheDocument();
  });

  it('gives no drag hint with a single Note', () => {
    render(document({ notes: [note('a', 'Aspetto')] }));

    expect(screen.queryByText(/Trascina ⠿/)).not.toBeInTheDocument();
  });

  it('marks a Note for deletion and restores it', async () => {
    const { user } = render();

    await user.click(within(card('Storia')).getByRole('button', { name: 'Elimina Nota: Storia' }));
    expect(screen.getByText('Storia: sarà eliminata al salvataggio')).toBeInTheDocument();
    expect(titles()).toEqual(['Aspetto']);
    expect(screen.getByText('da eliminare: 1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ripristina la Nota: Storia' }));
    expect(titles()).toEqual(['Aspetto', 'Storia']);
  });

  it('names an untitled Note when it is marked', async () => {
    const { user } = render(document({ notes: [note('a', '')] }));

    await user.click(screen.getByRole('button', { name: 'Elimina Nota: Nota senza titolo' }));

    expect(screen.getByText('Nota senza titolo: sarà eliminata al salvataggio')).toBeInTheDocument();
  });

  it('adds a new Note at the Room default, which needs a title, and drops it again', async () => {
    const { user } = render();

    await user.click(screen.getByRole('button', { name: 'Aggiungi Nota' }));
    const added = screen.getAllByRole('textbox', { name: 'Titolo' })[2];
    expect(added).toHaveFocus();
    expect(screen.getByText('Nuova')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    const newCard = added.closest<HTMLElement>('.note-edit-card')!;
    expect(within(newCard).getByRole('combobox', { name: 'Visibilità' })).toHaveValue(
      'Privato (Owner + Master)',
    );

    await user.click(within(newCard).getByRole('button', { name: 'Elimina Nota: Nota senza titolo' }));
    expect(titles()).toEqual(['Aspetto', 'Storia']);
    expect(screen.queryByText(/sarà eliminata/)).not.toBeInTheDocument();
    expect(saveButton()).toBeEnabled();
  });

  it('reorders by drag', async () => {
    const { user } = render();

    await user.click(reorder());

    expect(titles()).toEqual(['Storia', 'Aspetto']);
    expect(screen.getByText('ordine cambiato')).toBeInTheDocument();
  });

  it('edits the visibility, the grants and the Relational link of a Note', async () => {
    const { user } = render();
    const aspect = card('Aspetto');

    await user.click(within(aspect).getByRole('switch', { name: /Link relazionale/ }));
    await user.click(within(aspect).getByRole('combobox', { name: 'Visibilità' }));
    await user.click(
      await screen.findByRole('option', {
        name: 'Selettivo (solo Owner + Master finché non scegli altri)',
      }),
    );
    await user.click(within(aspect).getByRole('combobox', { name: 'Membri che possono vedere la Nota' }));
    await user.click(await screen.findByRole('option', { name: 'Giulia' }));

    expect(screen.getByText('Note modificate: 1')).toBeInTheDocument();
    await user.click(saveButton());
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([path]) => path === `${DOC}/full`)).toBe(true),
    );
    expect((sentBody().notes as unknown[])[0]).toEqual({
      id: 'a',
      title: 'Aspetto',
      description: 'Aspetto: testo',
      visibility: 'selective',
      selective_user_ids: ['user-2'],
      relational_link: true,
    });
  });

  it('keeps the hint of the Relational link on its own line on a phone', () => {
    const restore = matchMediaQueries(['(max-width: 48em)']);
    try {
      render(document({ notes: [note('a', 'Aspetto')] }));
      expect(
        screen.getByText('Le menzioni scritte in questa Nota disegnano frecce nella mappa delle menzioni'),
      ).toBeInTheDocument();
    } finally {
      restore();
    }
  });
});

describe('saving', () => {
  it('sends everything in one request and closes the form', async () => {
    const { user, onDone } = render();

    await user.clear(screen.getByRole('textbox', { name: /^Nome/ }));
    await user.type(screen.getByRole('textbox', { name: /^Nome/ }), 'Nuovo nome');
    await user.type(within(card('Aspetto')).getByRole('textbox', { name: 'Titolo' }), '!');
    await user.click(within(card('Storia')).getByRole('button', { name: 'Elimina Nota: Storia' }));
    await user.click(screen.getByRole('button', { name: 'Aggiungi Nota' }));
    await user.type(screen.getAllByRole('textbox', { name: 'Titolo' })[1], 'Rifugio');
    expect(
      screen.getByText('Documento modificato · Note modificate: 1 · nuove: 1 · da eliminare: 1'),
    ).toBeInTheDocument();

    await user.click(saveButton());

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(fetchMock.mock.calls.filter(([path]) => path === `${DOC}/full`)).toHaveLength(1);
    expect(sentBody()).toMatchObject({
      edit_token: 'tok-1',
      name: 'Nuovo nome',
      notes: [
        { id: 'a', title: 'Aspetto!' },
        { title: 'Rifugio', visibility: 'private' },
      ],
    });
  });

  it('adds a Tag created in the form to what is being saved', async () => {
    const { user } = render(document(), true);
    fetchMock.mockImplementation((path: string) =>
      Promise.resolve(
        path === '/rooms/room-1/tags' ? { id: 'tag-9', name: 'Fazione', category: null } : rawDocument(),
      ),
    );

    await user.type(screen.getByRole('textbox', { name: 'Nuovo tag' }), 'Fazione');
    await user.click(screen.getByRole('button', { name: /^Aggiungi$/ }));
    await waitFor(() => expect(screen.getByText('Documento modificato')).toBeInTheDocument());
    await user.click(saveButton());

    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([path]) => path === `${DOC}/full`)).toBe(true),
    );
    expect(sentBody()).toMatchObject({ tag_ids: ['tag-9'] });
  });

  it('reports a refused save and stays open', async () => {
    server.save = () => Promise.reject(new ApiError(422, 'Titolo mancante'));
    const { user, onDone } = render();

    await user.click(saveButton());

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
    expect(onDone).not.toHaveBeenCalled();
    expect(titles()).toEqual(['Aspetto', 'Storia']);
  });

  it('says it is trying again while the network is down', async () => {
    let calls = 0;
    server.save = () => {
      calls += 1;
      return calls === 1 ? Promise.reject(new TypeError('Failed to fetch')) : new Promise(() => {});
    };
    const { user } = render();

    await user.click(saveButton());

    expect(
      await screen.findByText('Connessione persa, nuovo tentativo…', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    // Wait for the retry itself: a mutation's retry outlives the unmount, and
    // fired later it would land in another test's `fetchMock` (CI flake).
    // The second attempt never answers, so nothing follows it.
    await waitFor(() => expect(calls).toBe(2), { timeout: 3000 });
  });

  it('cancels without saving', async () => {
    const { user, onDone } = render();

    await user.click(screen.getByRole('button', { name: 'Annulla' }));

    expect(onDone).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does nothing while the name is empty', async () => {
    const { user } = render();
    await user.clear(screen.getByRole('textbox', { name: /^Nome/ }));

    await user.type(screen.getAllByRole('textbox', { name: 'Titolo' })[0], '{Enter}');

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('someone saved meanwhile (409)', () => {
  beforeEach(() => {
    server.save = () => Promise.reject(new ApiError(409, 'Stale'));
    server.fresh = () =>
      Promise.resolve(
        rawDocument({
          description: 'La loro descrizione.',
          tag_ids: [],
          owner_ids: ['user-1'],
          edit_token: 'tok-2',
          notes: [
            rawNote({ id: 'a', title: 'Aspetto', description: 'Aspetto: testo' }),
            rawNote({ id: 'b', title: 'Storia', description: 'Riscritta', visibility: 'master' }),
          ],
        }),
      );
  });

  async function conflict() {
    const view = render();
    await view.user.type(within(card('Storia')).getByRole('textbox', { name: /Descrizione/ }), ' mia');
    await view.user.type(screen.getByRole('textbox', { name: /^Nome/ }), ' bis');
    await view.user.click(saveButton());
    const dialog = await screen.findByRole('dialog', { name: 'Qualcuno ha salvato nel frattempo' });
    return { ...view, dialog };
  }

  it('says who saved, when, and what each side changed', async () => {
    const { dialog } = await conflict();

    expect(await within(dialog).findByText(/Giulia ha salvato questo Documento alle/)).toBeInTheDocument();
    expect(
      within(dialog).getByText('Giulia ha cambiato: Descrizione, Nota "Storia"'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Tu hai cambiato: Nome, Nota "Storia"')).toBeInTheDocument();
  });

  it('names new, deleted and moved Notes, and "no changes" on a side with none', async () => {
    server.fresh = () =>
      Promise.resolve(
        rawDocument({
          tag_ids: [],
          notes: [
            rawNote({ id: 'a', title: 'Aspetto', description: 'Aspetto: testo' }),
            rawNote({ id: 'b', title: 'Storia', description: 'Storia: testo', visibility: 'master' }),
          ],
        }),
      );
    const { user } = render(
      document({ notes: [note('a', 'Aspetto'), note('b', 'Storia', { visibility: 'master' }), note('c', 'Rifugio')] }),
    );
    await user.click(reorder());
    await user.click(within(card('Rifugio')).getByRole('button', { name: 'Elimina Nota: Rifugio' }));
    await user.click(screen.getByRole('button', { name: 'Aggiungi Nota' }));
    await user.type(screen.getAllByRole('textbox', { name: 'Titolo' })[2], 'Nuova');
    await user.click(saveButton());
    const dialog = await screen.findByRole('dialog', { name: 'Qualcuno ha salvato nel frattempo' });

    expect(
      await within(dialog).findByText('Giulia ha cambiato: Descrizione, da eliminare: 1'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('Tu hai cambiato: nuove: 1, da eliminare: 1, ordine cambiato'),
    ).toBeInTheDocument();
  });

  it('says "no changes" for a side that changed nothing', async () => {
    server.fresh = () => Promise.resolve(rawDocument({ tag_ids: [], notes: [] }));
    const { user } = render(document({ notes: [] }));
    await user.click(saveButton());
    const dialog = await screen.findByRole('dialog', { name: 'Qualcuno ha salvato nel frattempo' });

    expect(await within(dialog).findByText('Tu hai cambiato: Nessuna modifica')).toBeInTheDocument();
  });

  it('still explains when the history says nothing', async () => {
    server.versions = [];
    const { dialog } = await conflict();

    expect(
      await within(dialog).findByText(/^Qualcuno ha salvato questo Documento mentre/),
    ).toBeInTheDocument();
  });

  it('goes back to the form with the text untouched', async () => {
    const { user, dialog, onDone } = await conflict();

    await user.click(within(dialog).getByRole('button', { name: 'Torna al modulo' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Nome/ })).toHaveValue('Il Cancello bis');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('copies the form as Markdown', async () => {
    const { user, dialog } = await conflict();
    const write = vi.spyOn(navigator.clipboard, 'writeText');

    await user.click(within(dialog).getByRole('button', { name: 'Copia il mio testo' }));

    await waitFor(() => expect(notifySuccess).toHaveBeenCalledWith('Testo copiato negli appunti'));
    expect(write.mock.calls[0][0]).toContain('# Il Cancello bis');
    expect(write.mock.calls[0][0]).toContain('## Storia\n\nStoria: testo mia');
  });

  it('reports a copy that failed', async () => {
    const { user, dialog } = await conflict();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));

    await user.click(within(dialog).getByRole('button', { name: 'Copia il mio testo' }));

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
  });

  it('reloads and puts the edits back on top, flagging what both changed', async () => {
    const { user, dialog } = await conflict();

    await user.click(within(dialog).getByRole('button', { name: 'Ricarica e riapplica' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Nome/ })).toHaveValue('Il Cancello bis');
    expect(within(card('Storia')).getByRole('textbox', { name: /Descrizione/ })).toHaveValue(
      'Riscritta',
    );
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText(/Nota "Storia"/)).toBeInTheDocument();

    const write = vi.spyOn(navigator.clipboard, 'writeText');
    await user.click(within(alert).getByRole('button', { name: 'Copia il mio testo' }));
    await waitFor(() => expect(write.mock.calls[0][0]).toContain('Storia: testo mia'));

    await user.click(within(alert).getByRole('button', { name: 'Chiudi' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    server.save = () => Promise.resolve(rawDocument());
    fetchMock.mockClear();
    await user.click(saveButton());
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([path]) => path === `${DOC}/full`)).toBe(true),
    );
    expect(sentBody()).toMatchObject({ edit_token: 'tok-2' });
  });

  it('flags a field both sides changed', async () => {
    server.fresh = () =>
      Promise.resolve(rawDocument({ name: 'Il Portone', tag_ids: [], notes: [] }));
    const { user, dialog } = await conflict();

    await user.click(within(dialog).getByRole('button', { name: 'Ricarica e riapplica' }));

    expect(screen.getByRole('textbox', { name: /^Nome/ })).toHaveValue('Il Portone');
    expect(within(screen.getByRole('alert')).getByText(/salvataggio: Nome, Nota "Storia"\./)).toBeInTheDocument();
  });

  it('reapplies without an alert when nothing clashes', async () => {
    server.fresh = () =>
      Promise.resolve(
        rawDocument({
          description: 'La loro descrizione.',
          tag_ids: [],
          notes: [
            rawNote({ id: 'a', title: 'Aspetto', description: 'Aspetto: testo' }),
            rawNote({ id: 'b', title: 'Storia', description: 'Storia: testo', visibility: 'master' }),
          ],
        }),
      );
    const { user, dialog } = await conflict();

    await user.click(within(dialog).getByRole('button', { name: 'Ricarica e riapplica' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(notifySuccess).toHaveBeenCalledWith(
      'Ricaricato: le tue modifiche sono di nuovo nel modulo. Controlla e salva.',
    );
  });

  it('closes as saved when a retried save turns out to have gone through', async () => {
    let calls = 0;
    server.save = () => {
      calls += 1;
      return Promise.reject(
        calls === 1 ? new TypeError('Failed to fetch') : new ApiError(409, 'Stale'),
      );
    };
    // The first attempt was saved: the Document now holds exactly the form.
    server.fresh = () =>
      Promise.resolve(
        rawDocument({
          description: 'Una porta.',
          tag_ids: [],
          name: 'Il Cancello',
          notes: [
            rawNote({ id: 'a', title: 'Aspetto', description: 'Aspetto: testo' }),
            rawNote({ id: 'b', title: 'Storia', description: 'Storia: testo', visibility: 'master' }),
          ],
        }),
      );
    const { user, onDone } = render();

    await user.click(saveButton());

    await waitFor(() => expect(onDone).toHaveBeenCalled(), { timeout: 4000 });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('reports a reload that failed and stays in the form', async () => {
    server.fresh = () => Promise.reject(new ApiError(500, 'Boom'));
    const { user } = render();

    await user.click(saveButton());

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('deleting the Document', () => {
  it('asks first, then deletes and leaves for the list', async () => {
    const { user } = render();

    await user.click(screen.getByRole('button', { name: 'Elimina Documento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Eliminare questo Documento?' });
    await user.click(within(dialog).getByRole('button', { name: 'Annulla' }));
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Elimina Documento' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Eliminare questo Documento?' })).getByRole(
        'button',
        { name: 'Elimina' },
      ),
    );

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/rooms/room-1/documents'));
  });

  it('reports a refused deletion', async () => {
    fetchMock.mockImplementation((_path: string, init?: { method?: string }) =>
      init?.method === 'DELETE' ? Promise.reject(new ApiError(403, 'No')) : Promise.resolve([]),
    );
    const { user } = render();

    await user.click(screen.getByRole('button', { name: 'Elimina Documento' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Eliminare questo Documento?' })).getByRole(
        'button',
        { name: 'Elimina' },
      ),
    );

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
  });
});
