import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { apiFetch } from '../../../lib/apiClient';
import { notifyError } from '../../../lib/notify';
import { rawCharacter, rawComment, rawDocument, rawDocumentRead, rawNote } from '../../fixtures';
import i18n from '../../../i18n';
import { renderWithProviders } from '../../utils';
import { CommentSection } from '../../../components/comments/CommentSection';
import type { Member } from '../../../types/member';

vi.mock('../../../lib/apiClient', () => ({ apiFetch: vi.fn() }));
vi.mock('../../../lib/notify', () => ({
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
}));

const fetchMock = vi.mocked(apiFetch);

function member(overrides: Partial<Member> = {}): Member {
  return {
    userId: 'user-1',
    role: 'player',
    isAdmin: false,
    email: 'giocatore@example.com',
    displayName: 'Giocatore',
    pronouns: null,
    bio: null,
    avatarUrl: null,
    ...overrides,
  };
}

// Where the page records the visit once the Thread loads (spec 19b).
const READ = '/rooms/room-1/documents/doc-1/read';

// Answers the Comment list route with `list`, the caller's Characters with
// `characters`, and anything else (a write, an image attach) with `onWrite`.
// A test that only reads can omit it.
function mockRoutes(
  list: unknown[],
  onWrite: (path: string) => Promise<unknown> = () => Promise.resolve(),
  characters: unknown[] = [],
  read: unknown = rawDocumentRead(),
) {
  fetchMock.mockImplementation((path: string, init?: { method?: string }) => {
    if (path === '/rooms/room-1/characters/mine') {
      return Promise.resolve(characters);
    }
    if (path === READ) {
      return Promise.resolve(read);
    }
    return path === '/rooms/room-1/documents/doc-1/comments' && !init?.method
      ? Promise.resolve(list)
      : onWrite(path);
  });
}

const members = [
  member(),
  member({
    userId: 'user-2',
    displayName: 'Master',
    email: 'master@example.com',
  }),
];

function render(route?: string) {
  renderWithProviders(
    <CommentSection roomId="room-1" documentId="doc-1" members={members} currentUserId="user-1" />,
    { route },
  );
  return { user: userEvent.setup() };
}

const composer = () => screen.getByRole('combobox', { name: 'Testo del commento' });

// Opens the "Azioni" menu of the Comment showing `body` (the first one when
// left out) and, with `name`, picks that action (spec 88_3).
async function openActions(user: ReturnType<typeof userEvent.setup>, body?: string) {
  const scope = body
    ? within(screen.getByText(body).closest<HTMLElement>('[data-testid="comment-item"]')!)
    : screen;
  const [button] = await scope.findAllByRole('button', {
    name: /^Azioni per il commento di/,
  });
  await user.click(button);
}

async function chooseAction(user: ReturnType<typeof userEvent.setup>, name: string, body?: string) {
  await openActions(user, body);
  await user.click(await screen.findByRole('menuitem', { name }));
}

// The state of one action, read with its menu open and then closed again.
async function actionItem(user: ReturnType<typeof userEvent.setup>, name: string, body?: string) {
  await openActions(user, body);
  const item = await screen.findByRole('menuitem', { name });
  const disabled = item.hasAttribute('disabled') || item.getAttribute('data-disabled') === 'true';
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  return { disabled };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.mocked(notifyError).mockClear();
  localStorage.clear();
});

describe('CommentSection', () => {
  it('invites the first Comment when there are none', async () => {
    mockRoutes([]);
    render();

    expect(await screen.findByText(/Nessun commento ancora/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Cerca nei commenti')).not.toBeInTheDocument();
  });

  it('lists the Comments with a count', async () => {
    mockRoutes([
      rawComment(),
      rawComment({ id: 'comment-2', body: 'Secondo', author_id: 'user-2' }),
    ]);
    render();

    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(2));
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('makes the Comments another member just changed glow (spec 52_3)', async () => {
    mockRoutes([
      rawComment(),
      rawComment({ id: 'comment-2', body: 'Secondo', author_id: 'user-2' }),
    ]);
    renderWithProviders(
      <CommentSection
        roomId="room-1"
        documentId="doc-1"
        members={members}
        currentUserId="user-1"
        glowing={new Set(['comment-2'])}
      />,
    );

    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(2));
    const bubbles = document.querySelectorAll('.comment-item');
    expect(bubbles[0]).not.toHaveAttribute('data-glow');
    expect(bubbles[1]).toHaveAttribute('data-glow', 'true');
  });

  // Not through `mockRoutes`: its list route always resolves, and this test
  // needs the load itself to fail.
  it('reports a failed load', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    render();

    expect(await screen.findByText('Impossibile caricare i commenti.')).toBeInTheDocument();
  });

  it('posts a new Comment', async () => {
    mockRoutes([]);
    const { user } = render();
    await screen.findByText(/Nessun commento ancora/);

    mockRoutes([rawComment()], () => Promise.resolve(rawComment()));
    await user.type(composer(), 'Ricordate il sigillo.');
    await user.click(screen.getByRole('button', { name: /Pubblica/ }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/documents/doc-1/comments', {
        method: 'POST',
        json: {
          body: 'Ricordate il sigillo.',
          visibility: 'room',
          selective_user_ids: [],
          as_document_id: null,
        },
      }),
    );
  });

  it('clears the composer once the Comment is saved', async () => {
    mockRoutes([]);

    const { user } = render();
    await screen.findByText(/Nessun commento ancora/);

    mockRoutes([rawComment()], () => Promise.resolve(rawComment()));
    await user.type(composer(), 'Ricordate il sigillo.');
    await user.click(screen.getByRole('button', { name: /Pubblica/ }));

    await waitFor(() => expect(composer()).toHaveValue(''));
  });

  it('marks the composer submitting while a new Comment saves', async () => {
    mockRoutes([]);
    const { user } = render();
    await screen.findByText(/Nessun commento ancora/);

    let resolvePost: (value: unknown) => void = () => {};
    mockRoutes([rawComment()], () => new Promise((resolve) => (resolvePost = resolve)));
    await user.type(composer(), 'Ricordate il sigillo.');
    await user.click(screen.getByRole('button', { name: /Pubblica/ }));

    expect(screen.getByRole('button', { name: /Pubblica/ })).toHaveAttribute(
      'data-loading',
      'true',
    );
    resolvePost(rawComment());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Pubblica/ })).not.toHaveAttribute(
        'data-loading',
        'true',
      ),
    );
  });

  // The composer's own "submitting" only ever means a *new* Comment is being
  // posted - an in-place edit uses the same mutation but must not light it up.
  it('does not mark the composer submitting while an in-place edit saves', async () => {
    let resolvePatch: (value: unknown) => void = () => {};
    mockRoutes([rawComment()], () => new Promise((resolve) => (resolvePatch = resolve)));
    const { user } = render();
    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(1));

    await chooseAction(user, 'Modifica');
    await user.click(screen.getByRole('button', { name: 'Salva' }));

    expect(screen.getByRole('button', { name: /Pubblica/ })).not.toHaveAttribute(
      'data-loading',
      'true',
    );
    resolvePatch(rawComment());
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Salva' })).not.toBeInTheDocument(),
    );
  });

  it('reports a failed post', async () => {
    mockRoutes([]);
    const { user } = render();
    await screen.findByText(/Nessun commento ancora/);

    fetchMock.mockRejectedValue(new Error('Body cannot be blank'));
    await user.type(composer(), 'x');
    await user.click(screen.getByRole('button', { name: /Pubblica/ }));

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
  });

  // The Comment itself saved; only some images didn't. Losing the text
  // would be worse than reporting the partial failure.
  it('warns when the Comment saved but an image did not', async () => {
    mockRoutes([]);
    const { user } = render();
    await screen.findByText(/Nessun commento ancora/);

    mockRoutes([rawComment()], (path) =>
      path.includes('/images')
        ? Promise.reject(new Error('Too many images'))
        : Promise.resolve(rawComment()),
    );
    await user.click(screen.getByRole('button', { name: 'Aggiungi immagine da URL' }));
    await user.type(screen.getByLabelText("URL dell'immagine"), 'https://example.com/map.png');
    await user.click(screen.getByRole('button', { name: 'Aggiungi' }));
    await user.type(composer(), 'Con immagine');
    await user.click(screen.getByRole('button', { name: /Pubblica/ }));

    await waitFor(() =>
      expect(notifyError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining('Commento salvato, ma non tutte le immagini'),
        }),
      ),
    );
  });
});

describe('filtering', () => {
  async function renderWithComments() {
    mockRoutes([
      rawComment({ id: 'comment-1', body: 'Il sigillo', author_id: 'user-1' }),
      rawComment({ id: 'comment-2', body: 'La porta', author_id: 'user-2' }),
    ]);

    const handle = render();
    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(2));
    return handle;
  }

  it('narrows the list by search and says how many are shown', async () => {
    const { user } = await renderWithComments();

    await user.type(screen.getByLabelText('Cerca nei commenti'), 'sigillo');

    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(1));
    expect(screen.getByText('1 di 2 commenti')).toBeInTheDocument();
  });

  it('offers a way out when nothing matches', async () => {
    const { user } = await renderWithComments();

    await user.type(screen.getByLabelText('Cerca nei commenti'), 'niente');

    expect(await screen.findByText('Nessun commento corrisponde ai filtri.')).toBeInTheDocument();
    // Both the toolbar and the empty state offer a reset; the empty state's
    // is the one rendered second.
    await user.click(screen.getAllByRole('button', { name: /Azzera filtri/ }).at(-1)!);

    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(2));
  });

  it('updates an unknown author label when the language changes', async () => {
    mockRoutes([rawComment({ author_id: 'former-member' })]);
    const { user } = render();
    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(1));

    await user.click(screen.getByRole('button', { name: /Filtri/ }));
    await user.click(screen.getByRole('combobox', { name: 'Filtra per autore' }));
    expect(screen.getByRole('option', { name: 'Utente sconosciuto' })).toBeInTheDocument();

    await i18n.changeLanguage('en');
    await user.click(await screen.findByRole('combobox', { name: 'Filter by author' }));
    expect(await screen.findByRole('option', { name: 'Unknown user' })).toBeInTheDocument();
  });

  it('filters by author', async () => {
    const { user } = await renderWithComments();

    await user.click(screen.getByRole('button', { name: /Filtri/ }));
    await user.click(screen.getByRole('combobox', { name: 'Filtra per autore' }));
    await user.click(screen.getByRole('option', { name: 'Master' }));

    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(1));
    expect(screen.getByText('La porta')).toBeInTheDocument();
  });
});

describe('editing from the list', () => {
  it('saves an edit made in place', async () => {
    const writes: string[] = [];
    mockRoutes([rawComment()], (path) => {
      writes.push(path);
      return Promise.resolve(rawComment({ body: 'Nuovo testo' }));
    });
    const { user } = render();
    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(1));

    await chooseAction(user, 'Modifica');
    const editor = screen.getAllByRole('combobox', {
      name: 'Testo del commento',
    })[0];
    await user.clear(editor);
    await user.type(editor, 'Nuovo testo');
    await user.click(screen.getByRole('button', { name: 'Salva' }));

    await waitFor(() =>
      expect(writes).toContain('/rooms/room-1/documents/doc-1/comments/comment-1'),
    );
  });

  // The edit form closes only once the save succeeds, so a failure leaves
  // the text on screen to retry.
  it('closes the editor after a successful save', async () => {
    mockRoutes([rawComment()], () => Promise.resolve(rawComment()));
    const { user } = render();
    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(1));
    await chooseAction(user, 'Modifica');

    await user.click(screen.getByRole('button', { name: 'Salva' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Salva' })).not.toBeInTheDocument(),
    );
  });

  it('reports a rejected edit', async () => {
    mockRoutes([rawComment()], () => Promise.reject(new Error('Only the author can edit')));
    const { user } = render();
    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(1));
    await chooseAction(user, 'Modifica');

    await user.click(screen.getByRole('button', { name: 'Salva' }));

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
  });
});

describe('deleting from the list', () => {
  it('deletes the Comment the action belongs to', async () => {
    mockRoutes([rawComment()], () => Promise.resolve(rawComment()));
    const { user } = render();
    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(1));

    await chooseAction(user, 'Elimina');
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Elimina',
      }),
    );

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/documents/doc-1/comments/comment-1', {
        method: 'DELETE',
      }),
    );
  });

  it('reports a failed delete', async () => {
    mockRoutes([rawComment()], () => Promise.resolve(rawComment()));
    const { user } = render();
    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(1));

    fetchMock.mockRejectedValue(new Error('Only the author or the Master'));
    await chooseAction(user, 'Elimina');
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Elimina',
      }),
    );

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
  });

  // While one Comment's deletion is in flight, every other Comment in the
  // list is re-rendered too - each must compute its own `deleting` as false.
  it('only marks the Comment actually being deleted, leaving the rest alone', async () => {
    let resolveDelete: (value: unknown) => void = () => {};
    mockRoutes(
      [rawComment(), rawComment({ id: 'comment-2', body: 'Secondo', author_id: 'user-2' })],
      () => new Promise((resolve) => (resolveDelete = resolve)),
    );
    const { user } = render();
    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(2));

    await chooseAction(user, 'Elimina', 'Ricordate il sigillo.');
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Elimina',
      }),
    );

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/documents/doc-1/comments/comment-1', {
        method: 'DELETE',
      }),
    );
    expect(screen.getByText('Secondo')).toBeInTheDocument();
    resolveDelete(undefined);
  });
});

describe('posting in character', () => {
  const postAs = () => screen.getByRole('button', { name: /^Scrivi come/ });

  it('offers no "Post as" to someone with no Character', async () => {
    mockRoutes([]);
    render();
    await screen.findByText(/Nessun commento ancora/);

    await waitFor(() => expect(composer()).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /^Scrivi come/ })).not.toBeInTheDocument();
  });

  it('writes as a Character and remembers the choice for the Room', async () => {
    const writes: unknown[] = [];
    fetchMock.mockImplementation((path: string, init?: { method?: string; json?: unknown }) => {
      if (path === '/rooms/room-1/characters/mine') {
        return Promise.resolve([rawCharacter()]);
      }
      if (path === READ) {
        return Promise.resolve(rawDocumentRead());
      }
      if (init?.method) {
        writes.push(init.json);
        return Promise.resolve(rawComment());
      }
      return Promise.resolve([]);
    });
    const { user } = render();
    await screen.findByText(/Nessun commento ancora/);

    expect(
      await screen.findByRole('button', { name: 'Scrivi come: Giocatore' }),
    ).toBeInTheDocument();
    await user.click(postAs());
    await user.click(screen.getByRole('option', { name: /Aria/ }));
    await user.type(composer(), 'Salve.');
    await user.click(screen.getByRole('button', { name: /Pubblica/ }));

    await waitFor(() => expect(localStorage.getItem('postAs:room-1')).toBe('doc-2'));
    expect(writes[0]).toEqual(expect.objectContaining({ as_document_id: 'doc-2' }));
    // Remembered among this device's recent speakers too (spec 88_1, D3).
    expect(JSON.parse(localStorage.getItem('postAsRecent:room-1')!)).toEqual(['doc-2']);
    // The composer clears but keeps writing as Aria.
    await waitFor(() => expect(composer()).toHaveValue(''));
    expect(postAs()).toHaveAccessibleName('Scrivi come: Aria');
  });

  it('starts on the Character last used in this Room', async () => {
    localStorage.setItem('postAs:room-1', 'doc-2');
    mockRoutes([], undefined, [rawCharacter()]);
    render();

    expect(await screen.findByRole('button', { name: 'Scrivi come: Aria' })).toBeInTheDocument();
  });

  it('forgets a remembered Character the author may no longer write as', async () => {
    localStorage.setItem('postAs:room-1', 'doc-9');
    mockRoutes([], undefined, [rawCharacter()]);
    render();

    expect(
      await screen.findByRole('button', { name: 'Scrivi come: Giocatore' }),
    ).toBeInTheDocument();
  });

  it('shows the Character a Comment was written as', async () => {
    mockRoutes([rawComment({ as_character: rawCharacter() })]);
    render();

    expect(await screen.findByRole('link', { name: 'Aria' })).toBeInTheDocument();
  });
});

describe('CommentSection replies (spec 19)', () => {
  const replyBox = () => screen.getByRole('combobox', { name: /^Risposta a / });
  // The composer's submit button, not the Reply action that opened it.
  const sendReply = () =>
    screen
      .getAllByRole('button', { name: /^Rispondi/ })
      .find((b) => b.getAttribute('type') === 'submit')!;

  it('nests replies under what they answer and counts top-level Comments', async () => {
    mockRoutes([
      rawComment({ id: 'top', body: 'Chi va là?' }),
      rawComment({
        id: 'answer',
        body: 'Un amico.',
        parent_id: 'top',
        author_id: 'user-2',
      }),
      rawComment({ id: 'other', body: 'Altro', author_id: 'user-2' }),
    ]);
    const { user } = render();
    await screen.findByText('Un amico.');

    const branches = screen.getAllByTestId('comment-branch');
    // The reply's branch sits inside its parent's.
    expect(branches[0]).toContainElement(screen.getByText('Un amico.'));
    await user.type(screen.getByLabelText('Cerca nei commenti'), 'Chi va');
    // One top-level Comment of two is shown, with its whole branch.
    expect(await screen.findByText('1 di 2 commenti')).toBeInTheDocument();
    expect(screen.getByText('Un amico.')).toBeInTheDocument();
  });

  // Decision 1: a fourth-level reply is drawn at the third, saying whom it answers.
  it('says whom a reply answers past the third level', async () => {
    mockRoutes([
      rawComment({ id: 'l1', body: 'Uno' }),
      rawComment({
        id: 'l2',
        body: 'Due',
        parent_id: 'l1',
        author_id: 'user-2',
      }),
      rawComment({ id: 'l3', body: 'Tre', parent_id: 'l2' }),
      rawComment({
        id: 'l4',
        body: 'Quattro',
        parent_id: 'l3',
        author_id: 'user-2',
      }),
    ]);
    render();

    expect(await screen.findByText('Quattro')).toBeInTheDocument();
    expect(screen.getByText('in risposta a Giocatore')).toBeInTheDocument();
    expect(screen.getAllByText(/^in risposta a/)).toHaveLength(1);
  });

  it('posts a reply that starts with the parent visibility', async () => {
    mockRoutes([rawComment({ id: 'top', author_id: 'user-2', body: 'Chi va là?' })]);
    const { user } = render();
    await user.click(await screen.findByText('Rispondi'));

    expect(replyBox()).toHaveAccessibleName('Risposta a Master');
    expect(screen.getAllByRole('combobox', { name: 'Visibilità del commento' })[0]).toHaveValue(
      'Stanza',
    );
    mockRoutes([rawComment({ id: 'top' })], () => Promise.resolve(rawComment({ id: 'r' })));
    await user.type(replyBox(), 'Un amico.');
    await user.click(sendReply());

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/documents/doc-1/comments', {
        method: 'POST',
        json: {
          body: 'Un amico.',
          visibility: 'room',
          selective_user_ids: [],
          as_document_id: null,
          parent_id: 'top',
        },
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('combobox', { name: /^Risposta a / })).toBeNull(),
    );
  });

  // VR-04: a reply to a narrower Comment is never offered Room, and starts
  // Selective to the people who read the parent.
  it('offers a reply to a narrower Comment only what fits inside it', async () => {
    mockRoutes([
      rawComment({
        id: 'top',
        author_id: 'user-2',
        visibility: 'selective',
        selective_user_ids: ['user-1'],
      }),
    ]);
    const { user } = render();
    await user.click(await screen.findByText('Rispondi'));

    const visibility = screen.getAllByRole('combobox', {
      name: 'Visibilità del commento',
    })[0];
    expect(visibility).toHaveValue('Selettivo');
    await user.click(visibility);
    expect(screen.queryByRole('option', { name: 'Stanza (tutti i membri)' })).toBeNull();
    expect(screen.getByRole('option', { name: 'Privato (tu + Master)' })).toBeInTheDocument();
  });

  it('closes the reply composer on cancel, and never offers Reply on a deleted Comment', async () => {
    mockRoutes([
      rawComment({ id: 'top' }),
      rawComment({
        id: 'gone',
        deleted: true,
        body: '',
        can_edit: false,
        can_delete: false,
      }),
    ]);
    const { user } = render();
    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(2));

    expect(screen.getAllByText('Rispondi')).toHaveLength(1);
    await user.click(screen.getByText('Rispondi'));
    await user.click(screen.getAllByRole('button', { name: 'Annulla' })[0]);
    expect(screen.queryByRole('combobox', { name: /^Risposta a / })).toBeNull();
  });

  it('reports a failed reply and keeps the composer open', async () => {
    mockRoutes([rawComment({ id: 'top' })], () => Promise.reject(new Error('wider')));
    const { user } = render();
    await user.click(await screen.findByText('Rispondi'));
    await user.type(replyBox(), 'Psst.');
    await user.click(sendReply());

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
    expect(replyBox()).toBeInTheDocument();
  });

  // Editing a reply keeps to its parent's audience too.
  it("limits a reply's edit to its parent's visibility", async () => {
    mockRoutes([
      rawComment({
        id: 'top',
        author_id: 'user-2',
        visibility: 'private',
        can_edit: false,
      }),
      rawComment({
        id: 'mine',
        parent_id: 'top',
        visibility: 'private',
        body: 'Segreto',
      }),
    ]);
    const { user } = render();
    await screen.findByText('Segreto');
    await chooseAction(user, 'Modifica', 'Segreto');

    await user.click(screen.getAllByRole('combobox', { name: 'Visibilità del commento' })[0]);
    expect(screen.queryByRole('option', { name: 'Stanza (tutti i membri)' })).toBeNull();
  });
});

// Spec 19b: the visit is recorded once the Thread loads, and what was posted
// since the previous one is marked.
describe('new since the last visit', () => {
  const before = '2026-09-21T12:00:00Z';
  const after = '2026-09-22T12:00:00Z';
  const lastVisit = rawDocumentRead({
    previous_read_at: '2026-09-22T00:00:00Z',
  });

  it('records the visit once and marks only what others posted since', async () => {
    mockRoutes(
      [
        rawComment({
          id: 'old',
          author_id: 'user-2',
          body: 'Vecchio',
          created_at: before,
        }),
        rawComment({
          id: 'fresh',
          author_id: 'user-2',
          body: 'Fresco',
          created_at: after,
        }),
        rawComment({ id: 'mine', body: 'Mio', created_at: after }),
      ],
      undefined,
      [],
      lastVisit,
    );
    render();

    const badge = await screen.findByText('Nuovo');
    expect(screen.getAllByText('Nuovo')).toHaveLength(1);
    expect(badge.closest('[data-testid="comment-item"]')).toHaveTextContent('Fresco');
    expect(fetchMock.mock.calls.filter(([path]) => path === READ)).toEqual([
      [READ, { method: 'POST' }],
    ]);
  });

  it('marks nothing on a first visit', async () => {
    mockRoutes([rawComment({ author_id: 'user-2', created_at: after })]);
    render();

    await screen.findByText('Ricordate il sigillo.');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(READ, { method: 'POST' }));
    expect(screen.queryByText('Nuovo')).not.toBeInTheDocument();
  });

  it('opens a long branch hiding a new reply, and counts it once closed', async () => {
    const reply = (id: string, created_at = before) =>
      rawComment({
        id,
        parent_id: 'top',
        author_id: 'user-2',
        body: `Risposta ${id}`,
        created_at,
      });
    mockRoutes(
      [
        rawComment({ id: 'top', body: 'Domanda', created_at: before }),
        reply('r1'),
        reply('r2'),
        reply('r3'),
        reply('r4', after),
      ],
      undefined,
      [],
      lastVisit,
    );
    const { user } = render();

    // Four replies would start collapsed to two, but the fourth is new.
    expect(await screen.findByText('Risposta r4')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nascondi risposte' }));

    expect(screen.queryByText('Risposta r4')).not.toBeInTheDocument();
    expect(screen.getByText('1 nuova')).toBeInTheDocument();
  });
});

describe('pinned and resolved (spec 19c)', () => {
  const COMMENTS = '/rooms/room-1/documents/doc-1/comments';

  // Decision 3: pinned Comments come first, oldest pin first, ahead of the
  // toolbar's newest-first sort.
  it('lists pinned Comments in their own section before the rest', async () => {
    mockRoutes([
      rawComment({
        id: 'c-old',
        body: 'Vecchio',
        created_at: '2026-09-20T10:00:00Z',
      }),
      rawComment({
        id: 'c-pin-late',
        body: 'Fissato dopo',
        created_at: '2026-09-21T10:00:00Z',
        pinned_at: '2026-09-25T10:00:00Z',
      }),
      rawComment({
        id: 'c-pin-early',
        body: 'Fissato prima',
        created_at: '2026-09-19T10:00:00Z',
        pinned_at: '2026-09-24T10:00:00Z',
      }),
    ]);
    render();

    const section = await screen.findByRole('region', {
      name: 'Commenti fissati',
    });
    const pinnedBodies = within(section)
      .getAllByTestId('comment-item')
      .map((item) => item.textContent);
    expect(pinnedBodies[0]).toContain('Fissato prima');
    expect(pinnedBodies[1]).toContain('Fissato dopo');
    expect(within(screen.getByTestId('comment-list')).getByText('Vecchio')).toBeInTheDocument();
    expect(within(section).getAllByText('Fissato')).toHaveLength(2);
  });

  it('shows no pinned section when nothing is pinned', async () => {
    mockRoutes([rawComment()]);
    render();

    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(1));
    expect(screen.queryByTestId('pinned-comments')).not.toBeInTheDocument();
  });

  it('pins through the Comment action and shows the answer', async () => {
    const writes: string[] = [];
    mockRoutes([rawComment({ can_pin: true })], (path) => {
      writes.push(path);
      return Promise.resolve(rawComment({ can_pin: true, pinned_at: '2026-10-02T12:00:00Z' }));
    });
    const { user } = render();

    await chooseAction(user, 'Fissa');

    expect(await screen.findByRole('region', { name: 'Commenti fissati' })).toBeInTheDocument();
    expect(writes).toEqual([`${COMMENTS}/comment-1/pin`]);
    expect(fetchMock).toHaveBeenCalledWith(`${COMMENTS}/comment-1/pin`, {
      method: 'POST',
    });
    await actionItem(user, 'Togli dai fissati');
  });

  it('disables only the actions of the Comment being pinned', async () => {
    mockRoutes(
      [
        rawComment({ id: 'c-1', body: 'Uno', can_pin: true }),
        rawComment({ id: 'c-2', body: 'Due', can_pin: true }),
      ],
      () => new Promise(() => {}),
    );
    const { user } = render();

    await screen.findByText('Due');
    await chooseAction(user, 'Fissa', 'Uno');

    expect(await actionItem(user, 'Fissa', 'Uno')).toEqual({ disabled: true });
    expect(await actionItem(user, 'Fissa', 'Due')).toEqual({ disabled: false });
  });

  // Two changes on different Comments overlap: the first one's outcome still
  // counts once the second has started.
  it('handles overlapping changes on two Comments each on its own', async () => {
    const parent = rawComment({ id: 'c-1', body: 'Uno', can_resolve: true });
    const reply = rawComment({ id: 'c-2', body: "L'oste.", parent_id: 'c-1' });
    const other = rawComment({ id: 'c-3', body: 'Tre', can_pin: true });
    let finishResolve: (value: unknown) => void = () => {};
    let failPin: (error: Error) => void = () => {};
    mockRoutes([parent, reply, other], (path) =>
      path.endsWith('/resolve')
        ? new Promise((resolve) => {
            finishResolve = resolve;
          })
        : new Promise((_, reject) => {
            failPin = reject;
          }),
    );
    const { user } = render();

    expect(await screen.findByText("L'oste.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nascondi risposte' }));
    await user.click(screen.getByRole('button', { name: 'Mostra 1 risposta' }));
    await chooseAction(user, 'Segna come risolto', 'Uno');
    await chooseAction(user, 'Fissa', 'Tre');
    expect(await actionItem(user, 'Segna come risolto', 'Uno')).toEqual({
      disabled: true,
    });
    expect(await actionItem(user, 'Fissa', 'Tre')).toEqual({ disabled: true });

    finishResolve({
      ...parent,
      resolved_at: '2026-10-02T12:00:00Z',
      resolved_by: 'user-1',
    });
    failPin(new Error('Un Documento può avere al massimo 3 Commenti fissati'));

    // The resolve still collapses its branch, the pin's failure is reported.
    await waitFor(() => expect(screen.queryByText("L'oste.")).not.toBeInTheDocument());
    await waitFor(() => expect(notifyError).toHaveBeenCalledTimes(1));
    expect(await actionItem(user, 'Fissa', 'Tre')).toEqual({ disabled: false });
  });

  it('reports a refused pin', async () => {
    mockRoutes([rawComment({ can_pin: true })], () =>
      Promise.reject(new Error('Un Documento può avere al massimo 3 Commenti fissati')),
    );
    const { user } = render();

    await chooseAction(user, 'Fissa');

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
  });

  // Decision 4: a resolved branch starts collapsed and says it's resolved.
  it('collapses a resolved branch, and resolving one by hand collapses it', async () => {
    const parent = rawComment({
      id: 'c-1',
      body: 'Chi ha la chiave?',
      can_resolve: true,
    });
    const reply = rawComment({ id: 'c-2', body: "L'oste.", parent_id: 'c-1' });
    mockRoutes([parent, reply], () =>
      Promise.resolve({
        ...parent,
        resolved_at: '2026-10-02T12:00:00Z',
        resolved_by: 'user-1',
      }),
    );
    const { user } = render();

    expect(await screen.findByText("L'oste.")).toBeInTheDocument();
    // Opened by hand first: resolving still collapses it.
    await user.click(screen.getByRole('button', { name: 'Nascondi risposte' }));
    await user.click(screen.getByRole('button', { name: 'Mostra 1 risposta' }));
    await chooseAction(user, 'Segna come risolto', 'Chi ha la chiave?');

    expect(await screen.findByText('Risolto')).toBeInTheDocument();
    expect(screen.queryByText("L'oste.")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(`${COMMENTS}/c-1/resolve`, {
      method: 'POST',
    });
    await actionItem(user, 'Riapri', 'Chi ha la chiave?');
    // Still reachable by hand.
    await user.click(screen.getByRole('button', { name: 'Mostra 1 risposta' }));
    expect(screen.getByText("L'oste.")).toBeInTheDocument();
  });

  it('reopens a resolved branch through the Comment action', async () => {
    const parent = rawComment({
      id: 'c-1',
      can_resolve: true,
      resolved_at: '2026-10-02T12:00:00Z',
      resolved_by: 'user-2',
    });
    const reply = rawComment({ id: 'c-2', body: "L'oste.", parent_id: 'c-1' });
    mockRoutes([parent, reply], () =>
      Promise.resolve({ ...parent, resolved_at: null, resolved_by: null }),
    );
    const { user } = render();

    expect(await screen.findByText('Risolto')).toBeInTheDocument();
    expect(screen.queryByText("L'oste.")).not.toBeInTheDocument();
    await chooseAction(user, 'Riapri');

    expect(await screen.findByText("L'oste.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(`${COMMENTS}/c-1/resolve`, {
      method: 'DELETE',
    });
  });
});

describe('promotion (spec 19c)', () => {
  it('hands the promoted Comment and its target to the page', async () => {
    mockRoutes([rawComment({ can_promote: true })]);
    const onPromote = vi.fn();
    renderWithProviders(
      <CommentSection
        roomId="room-1"
        documentId="doc-1"
        members={members}
        currentUserId="user-1"
        onPromote={onPromote}
      />,
    );
    const user = userEvent.setup();

    await chooseAction(user, 'Promuovi in un nuovo Documento');

    expect(onPromote).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'comment-1' }),
      'document',
    );
  });
});

// Spec 20: a "Mentioned in" entry leads to `#comment-<id>`.
describe('CommentSection anchors', () => {
  let scroll: MockInstance<Element['scrollIntoView']>;

  beforeEach(() => {
    scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
  });

  it('opens the branches above the anchored Comment and scrolls to it', async () => {
    const parent = rawComment({
      id: 'c-1',
      body: 'Chi ha la chiave?',
      resolved_at: '2026-10-02T12:00:00Z',
      resolved_by: 'user-1',
    });
    const reply = rawComment({ id: 'c-2', body: "L'oste.", parent_id: 'c-1' });
    const deeper = rawComment({
      id: 'c-3',
      body: 'Davvero?',
      parent_id: 'c-2',
    });
    mockRoutes([parent, reply, deeper]);

    render('/rooms/room-1/documents/doc-1#comment-c-3');

    expect(await screen.findByText('Davvero?')).toBeInTheDocument();
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    expect(scroll.mock.contexts[0]).toHaveAttribute('id', 'comment-c-3');
  });

  it('opens the branches once, so a branch closed by hand stays closed', async () => {
    const parent = rawComment({
      id: 'c-1',
      body: 'Chi ha la chiave?',
      resolved_at: '2026-10-02T12:00:00Z',
      resolved_by: 'user-1',
    });
    mockRoutes([parent, rawComment({ id: 'c-2', body: "L'oste.", parent_id: 'c-1' })]);

    const { user } = render('/rooms/room-1/documents/doc-1#comment-c-2');

    expect(await screen.findByText("L'oste.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Nascondi risposte' }));

    expect(screen.queryByText("L'oste.")).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mostra 1 risposta' })).toBeInTheDocument();
  });

  it('ignores an anchor to a Comment that is not in the Thread', async () => {
    mockRoutes([rawComment({ id: 'c-1' })]);

    render('/rooms/room-1/documents/doc-1#comment-c-9');

    await waitFor(() => expect(screen.getAllByTestId('comment-item')).toHaveLength(1));
    expect(scroll).not.toHaveBeenCalled();
  });
});

// Spec 22: the Master reveals a Comment; what the visit opened is marked.
describe('revealing in the Thread', () => {
  const master = member({
    userId: 'user-2',
    displayName: 'Master',
    role: 'master',
  });
  const reader = member({ userId: 'user-3', displayName: 'Lettore' });
  const roomDocument = {
    id: 'doc-1',
    roomId: 'room-1',
    name: 'Il Cancello',
    description: '',
    visibility: 'room' as const,
    images: [],
    tagIds: [],
    ownerIds: [],
    selectiveUserIds: [],
    playedBy: null,
    subtitle: null,
    notes: [],
    files: [],
  };

  function renderAsMaster() {
    renderWithProviders(
      <CommentSection
        roomId="room-1"
        documentId="doc-1"
        members={[members[0], master, reader]}
        currentUserId="user-2"
        defaultVisibility="private"
        revealFrom={roomDocument}
      />,
    );
    return userEvent.setup();
  }

  it('reveals a Comment to the whole Room', async () => {
    const reveal = vi.fn((_path: string) => Promise.resolve(rawComment()));
    mockRoutes([rawComment({ visibility: 'master' })], reveal);
    const user = renderAsMaster();

    await chooseAction(user, 'Rivela');
    const dialog = screen.getByRole('dialog', { name: 'Rivela "il commento"' });
    await user.click(within(dialog).getByRole('radio', { name: 'A tutta la Stanza' }));
    // The author already sees it.
    expect(within(dialog).getByText('Ottengono accesso: Lettore')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Rivela' }));

    await waitFor(() =>
      expect(reveal).toHaveBeenCalledWith(
        '/rooms/room-1/documents/doc-1/comments/comment-1/reveal',
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('reports a refused Reveal and closes on cancel', async () => {
    mockRoutes([rawComment({ visibility: 'master' })], () => Promise.reject(new Error('no')));
    const user = renderAsMaster();

    await chooseAction(user, 'Rivela');
    await user.click(screen.getByRole('radio', { name: 'A tutta la Stanza' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Rivela',
      }),
    );

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
    await user.click(screen.getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  // VR-05: a new top-level Comment starts at the Room's default visibility.
  it('starts a new Comment at the Room default', async () => {
    mockRoutes([]);
    renderAsMaster();

    const composerBox = await screen.findByTestId('new-comment');
    expect(
      await within(composerBox).findByRole('combobox', {
        name: 'Visibilità del commento',
      }),
    ).toHaveValue('Privato');
  });

  it('marks the Comments this visit opened as revealed', async () => {
    mockRoutes(
      [rawComment(), rawComment({ id: 'comment-2', body: 'Altro' })],
      undefined,
      [],
      rawDocumentRead({
        revealed: { document: false, note_ids: [], comment_ids: ['comment-2'] },
      }),
    );
    render();

    await waitFor(() => expect(screen.getAllByText('Rivelato')).toHaveLength(1));
    const items = screen.getAllByTestId('comment-item');
    expect(within(items[1]).getByText('Rivelato')).toBeInTheDocument();
  });
});

// Spec 88_1: with the whole Room to write as, the picker gets the Main Tags
// and what the open Document mentions.
describe('the large "Post as" picker', () => {
  const MENTIONED = '33333333-3333-4333-8333-333333333333';
  const NOTED = '44444444-4444-4444-8444-444444444444';

  it('offers the Main Tags in order and the Documents mentioned here', async () => {
    const characters = [
      rawCharacter({ document_id: MENTIONED, name: 'Kaito', tag_ids: ['npc'] }),
      rawCharacter({ document_id: NOTED, name: 'Bar', tag_ids: ['place'] }),
      ...['Uno', 'Due', 'Tre', 'Quattro', 'Cinque'].map((name, i) =>
        rawCharacter({ document_id: `d-${i}`, name }),
      ),
    ];
    fetchMock.mockImplementation((path: string) => {
      if (path === '/rooms/room-1/characters/mine') return Promise.resolve(characters);
      if (path === READ) return Promise.resolve(rawDocumentRead());
      if (path === '/rooms/room-1/tags') {
        return Promise.resolve([
          { id: 'place', name: 'Luogo', category: null, main_position: 2 },
          { id: 'free', name: 'Libero', category: null, main_position: null },
          { id: 'npc', name: 'NPC', category: null, main_position: 1 },
        ]);
      }
      if (path === '/rooms/room-1/documents/doc-1') {
        return Promise.resolve(
          rawDocument({
            description: `Vedi #[Kaito](doc:${MENTIONED})`,
            notes: [rawNote({ description: `Al #[Bar](doc:${NOTED})` })],
          }),
        );
      }
      return Promise.resolve([]);
    });
    const { user } = render();

    await user.click(await screen.findByRole('button', { name: /^Scrivi come/ }));

    const chips = await screen.findAllByRole('button', { pressed: false });
    expect(chips.map((chip) => chip.textContent)).toEqual(['NPC1', 'Luogo1']);
    const mentioned = await screen.findByRole('group', { name: 'Citati in questo Documento' });
    expect(
      within(mentioned)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([expect.stringContaining('Kaito'), expect.stringContaining('Bar')]);
  });
});
