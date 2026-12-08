import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../utils';
import { apiFetch } from '../../../lib/apiClient';
import { notifyError, notifySuccess } from '../../../lib/notify';
import { character, rawComment } from '../../fixtures';
import { CommentItem } from '../../../components/comments/CommentItem';
import { stopSpeech } from '../../../lib/speechPlayer';
import { installFakeSpeech } from '../../speech';
import type { Character } from '../../../types/character';
import type { Comment } from '../../../types/comment';
import type { Member } from '../../../types/member';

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

vi.mock('../../../lib/apiClient', () => ({ apiFetch: vi.fn() }));
vi.mock('../../../lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));

const members = [member(), member({ userId: 'user-2', displayName: 'Master' })];

function comment(overrides: Partial<Comment> = {}): Comment {
  return {
    id: 'comment-1',
    documentId: 'doc-1',
    authorId: 'user-1',
    body: 'Ricordate il sigillo.',
    visibility: 'room',
    selectiveUserIds: [],
    createdAt: '2026-09-21T12:00:00Z',
    updatedAt: '2026-09-21T12:00:00Z',
    deleted: false,
    images: [],
    canEdit: true,
    canDelete: true,
    asCharacter: null,
    parentId: null,
    parentHidden: false,
    reactions: [],
    pinnedAt: null,
    resolvedAt: null,
    resolvedBy: null,
    canPin: false,
    canResolve: false,
    promotedAt: null,
    promotedTo: null,
    promotedDocumentId: null,
    canPromote: false,
    ...overrides,
  };
}

const aria: Character = character({ documentId: 'doc-2', name: 'Aria', imageUrl: 'http://signed/aria.webp' });
const bram: Character = character({ documentId: 'doc-3', name: 'Bram' });

function render(
  overrides: Partial<Comment> = {},
  currentUserId = 'user-1',
  characters: Character[] = [],
) {
  const onUpdate = vi.fn();
  const onDelete = vi.fn();
  renderWithProviders(
    <CommentItem
      roomId="room-1"
      comment={comment(overrides)}
      members={members}
      characters={characters}
      currentUserId={currentUserId}
      onUpdate={onUpdate}
      updating={false}
      onDelete={onDelete}
      deleting={false}
    />,
  );
  return { onUpdate, onDelete, user: userEvent.setup() };
}

// Everything but Reply sits in the Comment's "Azioni" menu (spec 88_3).
async function openActions(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /^Azioni per il commento di/ }));
}

describe('CommentItem', () => {
  it('shows the author and the body', () => {
    render();

    expect(screen.getByText('Giocatore')).toBeInTheDocument();
    expect(screen.getByText('Ricordate il sigillo.')).toBeInTheDocument();
  });

  it('marks your own Comment', () => {
    render();

    expect(screen.getByText('(tu)')).toBeInTheDocument();
  });

  it("does not mark someone else's", () => {
    render({}, 'user-2');

    expect(screen.queryByText('(tu)')).not.toBeInTheDocument();
  });

  // Room is the default and the common case; badging every Comment with it
  // would be noise. Anything narrower is worth flagging.
  it('badges only a narrowed visibility', () => {
    render({ visibility: 'private' });

    expect(screen.getByText('Privato')).toBeInTheDocument();
  });

  it('shows no badge at Room visibility', () => {
    render();

    expect(screen.queryByText('Stanza')).not.toBeInTheDocument();
  });

  // FR-T5: a deleted Comment keeps its place in the conversation.
  it('leaves a placeholder for a deleted Comment', () => {
    render({ deleted: true, body: '' });

    expect(screen.getByText('Commento eliminato.')).toBeInTheDocument();
  });

  it('timestamps the Comment', () => {
    render();

    expect(screen.getByRole('time')).toHaveAttribute('datetime', '2026-09-21T12:00:00Z');
  });

  it('marks an edited Comment', () => {
    render({ updatedAt: '2026-09-21T13:00:00Z' });

    expect(screen.getByText('Modificato')).toBeInTheDocument();
  });

  it('does not mark an unedited one', () => {
    render();

    expect(screen.queryByText('Modificato')).not.toBeInTheDocument();
  });
});

describe('permissions', () => {
  // The backend decides these per viewer and the UI must not re-derive them.
  it('offers no actions when the viewer may do neither', async () => {
    const { user } = render({ canEdit: false, canDelete: false });
    await openActions(user);

    expect(screen.queryByRole('menuitem', { name: 'Modifica' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Elimina' })).not.toBeInTheDocument();
  });

  // The Master can delete for moderation but may not edit someone's words.
  it('can offer delete without edit', async () => {
    const { user } = render({ canEdit: false, canDelete: true });
    await openActions(user);

    expect(screen.queryByRole('menuitem', { name: 'Modifica' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Elimina' })).toBeInTheDocument();
  });
});

describe('editing', () => {
  it('opens the composer with the current text', async () => {
    const { user } = render();

    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Modifica' }));

    expect(screen.getByRole('combobox', { name: 'Testo del commento' })).toHaveValue(
      'Ricordate il sigillo.',
    );
  });

  it('hides the meta line while editing', async () => {
    const { user } = render();

    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Modifica' }));

    expect(screen.queryByRole('time')).not.toBeInTheDocument();
  });

  it('returns to the Comment on cancel', async () => {
    const { user } = render();
    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Modifica' }));

    await user.click(screen.getByRole('button', { name: 'Annulla' }));

    expect(screen.getByText('Ricordate il sigillo.')).toBeInTheDocument();
  });

  it('reports the edited values', async () => {
    const { onUpdate, user } = render();
    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Modifica' }));

    await user.clear(screen.getByRole('combobox', { name: 'Testo del commento' }));
    await user.type(screen.getByRole('combobox', { name: 'Testo del commento' }), 'Nuovo testo');
    await user.click(screen.getByRole('button', { name: 'Salva' }));

    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ body: 'Nuovo testo' }),
      expect.any(Function),
    );
  });
});

describe('deleting', () => {
  it('asks before deleting', async () => {
    const { onDelete, user } = render();

    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Elimina' }));

    expect(screen.getByText('Eliminare questo commento?')).toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();
  });

  // Deleting a Comment also removes its images from the Document's gallery,
  // which isn't obvious from "delete comment".
  it('warns that attached images go too', async () => {
    const { user } = render({
      images: [{ id: 'image-1', url: 'http://a/1.webp', isFavorite: false }],
    });

    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Elimina' }));

    expect(screen.getByText(/Anche le sue immagini verranno rimosse/)).toBeInTheDocument();
  });

  it('omits that warning when there are no images', async () => {
    const { user } = render();

    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Elimina' }));

    expect(screen.queryByText(/Anche le sue immagini verranno rimosse/)).not.toBeInTheDocument();
  });

  it('deletes once confirmed', async () => {
    const { onDelete, user } = render();
    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Elimina' }));

    await user.click(screen.getByRole('button', { name: 'Elimina' }));

    expect(onDelete).toHaveBeenCalled();
  });

  it('deletes nothing when dismissed', async () => {
    const { onDelete, user } = render();
    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Elimina' }));

    await user.click(screen.getByRole('button', { name: 'Annulla' }));

    expect(onDelete).not.toHaveBeenCalled();
  });
});

describe('attached images', () => {
  const images = [
    { id: 'image-1', url: 'http://a/1.webp', isFavorite: false },
    { id: 'image-2', url: 'http://a/2.webp', isFavorite: false },
  ];

  it('shows a thumbnail per image, labelled by author', () => {
    render({ images });

    expect(screen.getByAltText('Immagine 1 del commento di Giocatore')).toBeInTheDocument();
    expect(screen.getByAltText('Immagine 2 del commento di Giocatore')).toBeInTheDocument();
  });

  it('opens the viewer on the clicked thumbnail', async () => {
    const { user } = render({ images });

    await user.click(
      screen.getByRole('button', { name: 'Apri Immagine 2 del commento di Giocatore' }),
    );

    expect(screen.getByAltText('Commento di Giocatore')).toHaveAttribute('src', 'http://a/2.webp');
  });

  it('closes the viewer', async () => {
    const { user } = render({ images });
    await user.click(
      screen.getByRole('button', { name: 'Apri Immagine 2 del commento di Giocatore' }),
    );
    await screen.findByAltText('Commento di Giocatore');

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows no image area when there are none', () => {
    render();

    expect(screen.queryByTestId('image-thumbnails')).not.toBeInTheDocument();
  });
});

describe('in character', () => {
  // D-24/D-25: the Character leads, linked to its Document, and the real
  // author stays identifiable.
  it('shows the Character, linked to its Document, and who plays it', () => {
    render({ asCharacter: aria }, 'user-2');

    expect(screen.getByRole('link', { name: 'Aria' })).toHaveAttribute(
      'href',
      '/rooms/room-1/documents/doc-2',
    );
    expect(screen.getByText('interpretato da Giocatore')).toBeInTheDocument();
    expect(screen.queryByText('(tu)')).not.toBeInTheDocument();
  });

  it('marks your own in-character Comment', () => {
    render({ asCharacter: aria });

    expect(screen.getByText('(tu)')).toBeInTheDocument();
  });

  it("uses the Character's picture instead of the author's", () => {
    render({ asCharacter: aria });

    expect(screen.getByRole('img', { name: 'Aria' })).toHaveAttribute(
      'src',
      'http://signed/aria.webp',
    );
  });

  it("names the Character in its images' labels", async () => {
    const { user } = render({
      asCharacter: aria,
      images: [{ id: 'image-1', url: 'http://a/1.webp', isFavorite: false }],
    });

    expect(screen.getByRole('img', { name: 'Immagine 1 del commento di Aria' })).toBeInTheDocument();
    await user.click(screen.getByRole('img', { name: 'Immagine 1 del commento di Aria' }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('offers no "Post as" while editing when there is nothing to write as', async () => {
    const { user } = render();

    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Modifica' }));

    expect(screen.queryByRole('button', { name: /^Scrivi come/ })).not.toBeInTheDocument();
  });

  it("keeps the Comment's Character when the choice is left alone", async () => {
    // Bram isn't among the Characters the author may write as any more, but
    // stays pickable: an unchanged choice is omitted, so the backend keeps it.
    const { onUpdate, user } = render({ asCharacter: bram }, 'user-1', [aria]);
    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Modifica' }));

    expect(screen.getByRole('button', { name: 'Scrivi come: Bram' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Salva' }));

    expect(onUpdate.mock.calls[0][0].asDocumentId).toBeUndefined();
  });

  it('sends a changed Character', async () => {
    const { onUpdate, user } = render({}, 'user-1', [aria]);
    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Modifica' }));

    await user.click(screen.getByRole('button', { name: /^Scrivi come/ }));
    await user.click(screen.getByRole('option', { name: /Aria/ }));
    await user.click(screen.getByRole('button', { name: 'Salva' }));

    expect(onUpdate.mock.calls[0][0].asDocumentId).toBe('doc-2');
  });

  it('starts the edit on the current Character when the author still plays it', async () => {
    const { user } = render({ asCharacter: aria }, 'user-1', [aria]);
    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Modifica' }));

    expect(screen.getByRole('button', { name: 'Scrivi come: Aria' })).toBeInTheDocument();
  });

  it('turns an in-character Comment back into a plain one', async () => {
    const { onUpdate, user } = render({ asCharacter: aria }, 'user-1', [aria]);
    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Modifica' }));

    await user.click(screen.getByRole('button', { name: /^Scrivi come/ }));
    await user.click(screen.getByRole('option', { name: /Te stesso/ }));
    await user.click(screen.getByRole('button', { name: 'Salva' }));

    expect(onUpdate.mock.calls[0][0].asDocumentId).toBeNull();
  });
});

describe('CommentItem reactions (spec 19c)', () => {
  const thumbs = { emoji: '👍', count: 1, reactedByMe: false, userIds: ['user-2'] };

  it('joins a reaction through the backend', async () => {
    vi.mocked(apiFetch).mockResolvedValue(rawComment());
    const { user } = render({ reactions: [thumbs] });

    await user.click(screen.getByRole('button', { name: '👍, 1 reazione: Master' }));

    expect(apiFetch).toHaveBeenCalledWith(
      `/rooms/room-1/documents/doc-1/comments/comment-1/reactions/${encodeURIComponent('👍')}`,
      { method: 'PUT' },
    );
  });

  it('reports a refused reaction', async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error('409'));
    const { user } = render({ reactions: [thumbs] });

    await user.click(screen.getByRole('button', { name: '👍, 1 reazione: Master' }));

    await vi.waitFor(() => expect(notifyError).toHaveBeenCalled());
  });

  // Decision 1: never on a deleted placeholder.
  it('offers no reactions on a deleted Comment', () => {
    render({ deleted: true, body: '', reactions: [thumbs] });

    expect(screen.queryByRole('button', { name: /reazion/ })).not.toBeInTheDocument();
  });
});

describe('CommentItem pin and resolve (spec 19c)', () => {
  function renderWithFlag(overrides: Partial<Comment> = {}, settingFlag = false) {
    const onSetFlag = vi.fn();
    renderWithProviders(
      <CommentItem
        roomId="room-1"
        comment={comment(overrides)}
        members={members}
        characters={[]}
        currentUserId="user-1"
        onUpdate={vi.fn()}
        updating={false}
        onDelete={vi.fn()}
        deleting={false}
        onSetFlag={onSetFlag}
        settingFlag={settingFlag}
      />,
    );
    return { onSetFlag, user: userEvent.setup() };
  }

  // The backend's flags decide: nothing is offered without them.
  it('offers neither action without canPin and canResolve', async () => {
    const { user } = renderWithFlag();
    await openActions(user);

    expect(screen.queryByRole('menuitem', { name: 'Fissa' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Segna come risolto' })).not.toBeInTheDocument();
  });

  it('offers nothing without a handler, even when allowed', async () => {
    const { user } = render({ canPin: true, canResolve: true });
    await openActions(user);

    expect(screen.queryByRole('menuitem', { name: 'Fissa' })).not.toBeInTheDocument();
  });

  it('pins and resolves an open Comment', async () => {
    const { onSetFlag, user } = renderWithFlag({ canPin: true, canResolve: true });

    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Fissa' }));
    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Segna come risolto' }));

    expect(onSetFlag.mock.calls).toEqual([
      ['pin', true],
      ['resolve', true],
    ]);
  });

  it('unpins and reopens, and badges both states', async () => {
    const { onSetFlag, user } = renderWithFlag({
      canPin: true,
      canResolve: true,
      pinnedAt: '2026-10-02T12:00:00Z',
      resolvedAt: '2026-10-02T12:00:00Z',
      resolvedBy: 'user-2',
    });

    expect(screen.getByText('Fissato')).toBeInTheDocument();
    await user.hover(screen.getByText('Risolto'));
    expect(await screen.findByText(/Risolto da Master/)).toBeInTheDocument();
    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Togli dai fissati' }));
    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Riapri' }));

    expect(onSetFlag.mock.calls).toEqual([
      ['pin', false],
      ['resolve', false],
    ]);
  });

  it('names an unknown resolver like any departed member', async () => {
    const { user } = renderWithFlag({ resolvedAt: '2026-10-02T12:00:00Z', resolvedBy: null });

    await user.hover(screen.getByText('Risolto'));
    expect(await screen.findByText(/Risolto da Utente sconosciuto/)).toBeInTheDocument();
  });

  it('disables both actions while a change is on its way', async () => {
    const { user } = renderWithFlag({ canPin: true, canResolve: true }, true);
    await openActions(user);

    expect(screen.getByRole('menuitem', { name: 'Fissa' })).toBeDisabled();
    expect(screen.getByRole('menuitem', { name: 'Segna come risolto' })).toBeDisabled();
  });
});

describe('CommentItem promotion (spec 19c)', () => {
  function renderWithPromote(overrides: Partial<Comment> = {}) {
    const onPromote = vi.fn();
    renderWithProviders(
      <CommentItem
        roomId="room-1"
        comment={comment(overrides)}
        members={members}
        characters={[]}
        currentUserId="user-1"
        onUpdate={vi.fn()}
        updating={false}
        onDelete={vi.fn()}
        deleting={false}
        onPromote={onPromote}
      />,
    );
    return { onPromote, user: userEvent.setup() };
  }

  it('offers promotion only where the backend allows it and a handler exists', async () => {
    const { user } = renderWithPromote();
    await openActions(user);
    expect(screen.queryByRole('menuitem', { name: /^Promuovi/ })).not.toBeInTheDocument();
  });

  it('offers nothing without a handler, even when allowed', async () => {
    const { user } = render({ canPromote: true });
    await openActions(user);
    expect(screen.queryByRole('menuitem', { name: /^Promuovi/ })).not.toBeInTheDocument();
  });

  it('promotes into the description or a new Document', async () => {
    const { onPromote, user } = renderWithPromote({ canPromote: true });

    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Promuovi nella descrizione' }));
    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Promuovi in un nuovo Documento' }));

    expect(onPromote.mock.calls).toEqual([['description'], ['document']]);
  });

  it('badges a Comment promoted into the description, without a link', async () => {
    const { user } = renderWithPromote({
      promotedAt: '2026-10-02T12:00:00Z',
      promotedTo: 'description',
    });

    await user.hover(screen.getByText('Promosso'));
    expect(await screen.findByText(/Promosso nella descrizione il/)).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Apri il Documento in cui è stato promosso' }),
    ).not.toBeInTheDocument();
  });

  it('links the badge to the new Document the viewer can see', async () => {
    const { user } = renderWithPromote({
      promotedAt: '2026-10-02T12:00:00Z',
      promotedTo: 'document',
      promotedDocumentId: 'doc-9',
    });

    const link = screen.getByRole('link', { name: 'Apri il Documento in cui è stato promosso' });
    expect(link).toHaveAttribute('href', '/rooms/room-1/documents/doc-9');
    await user.hover(screen.getByText('Promosso'));
    expect(await screen.findByText(/Promosso in un nuovo Documento il/)).toBeInTheDocument();
  });

  it('badges a promotion into a Document the viewer cannot see, without a link', () => {
    renderWithPromote({ promotedAt: '2026-10-02T12:00:00Z', promotedTo: 'document' });

    expect(screen.getByText('Promosso')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Apri il Documento/ })).not.toBeInTheDocument();
  });
});

// Spec 22: the Master reveals a Comment; one revealed to the viewer is marked.
describe('revealing a Comment', () => {
  function renderWithReveal(overrides: Partial<Comment>, isRevealed = false) {
    const onReveal = vi.fn();
    renderWithProviders(
      <CommentItem
        roomId="room-1"
        comment={comment(overrides)}
        members={members}
        characters={[]}
        currentUserId="user-2"
        onUpdate={vi.fn()}
        updating={false}
        onDelete={vi.fn()}
        deleting={false}
        isRevealed={isRevealed}
        onReveal={onReveal}
      />,
    );
    return { onReveal, user: userEvent.setup() };
  }

  it('offers the Reveal action on a Comment the Room does not see', async () => {
    const { onReveal, user } = renderWithReveal({ visibility: 'master' });

    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Rivela' }));

    expect(onReveal).toHaveBeenCalled();
  });

  it('offers nothing to reveal on a Room Comment', async () => {
    const { user } = renderWithReveal({ visibility: 'room' });
    await openActions(user);

    expect(screen.queryByRole('menuitem', { name: 'Rivela' })).not.toBeInTheDocument();
  });

  it('offers nothing to reveal on a deleted Comment', async () => {
    const { user } = renderWithReveal({ visibility: 'master', deleted: true });
    await openActions(user);

    expect(screen.queryByRole('menuitem', { name: 'Rivela' })).not.toBeInTheDocument();
  });

  it('marks a Comment this visit opened as revealed', () => {
    renderWithReveal({}, true);

    expect(screen.getByText('Rivelato')).toBeInTheDocument();
  });
});

describe('hearing a Comment (spec 30)', () => {
  let uninstall: (() => void) | undefined;

  afterEach(() => {
    stopSpeech();
    uninstall?.();
    uninstall = undefined;
  });

  it('offers "Ascolta" only where the browser can speak', async () => {
    const { user } = render();
    await openActions(user);

    expect(screen.queryByRole('menuitem', { name: 'Ascolta' })).not.toBeInTheDocument();
  });

  it('reads who wrote it, then the text, and stops on "Interrompi"', async () => {
    const fake = installFakeSpeech();
    uninstall = fake.uninstall;
    const { user } = render();

    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Ascolta' }));

    expect(fake.speech.spoken.map((u) => u.text)).toEqual(['Giocatore ha scritto.']);
    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Interrompi' }));
    expect(fake.speech.cancel).toHaveBeenCalled();
    await openActions(user);
    expect(screen.getByRole('menuitem', { name: 'Ascolta' })).toBeInTheDocument();
  });

  it('reads a Comment posted as a Character under the Character', async () => {
    const fake = installFakeSpeech();
    uninstall = fake.uninstall;
    const { user } = render({ asCharacter: aria }, 'user-1', [aria]);

    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Ascolta' }));

    expect(fake.speech.spoken[0].text).toBe('Aria ha scritto.');
  });

  it('has nothing to read on a deleted Comment', () => {
    const fake = installFakeSpeech();
    uninstall = fake.uninstall;
    render({ deleted: true, body: '' });

    expect(screen.queryByRole('menuitem', { name: 'Ascolta' })).not.toBeInTheDocument();
  });
});

// Spec 88_3: the link search and "Mentioned in" already lead to.
describe('copying a link to the Comment', () => {
  it('copies the address of the Comment and says so', async () => {
    const { user } = render();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await openActions(user);

    await user.click(screen.getByRole('menuitem', { name: 'Copia link al commento' }));

    expect(write).toHaveBeenCalledWith(`${window.location.origin}${window.location.pathname}#comment-comment-1`);
    await vi.waitFor(() => expect(notifySuccess).toHaveBeenCalledWith('Link al commento copiato'));
  });

  it('reports a clipboard that refuses', async () => {
    const { user } = render();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    await openActions(user);

    await user.click(screen.getByRole('menuitem', { name: 'Copia link al commento' }));

    await vi.waitFor(() => expect(notifyError).toHaveBeenCalled());
  });

  it('offers no link on a deleted Comment', async () => {
    const { user } = render({ deleted: true, body: '' });
    await openActions(user);

    expect(screen.queryByRole('menuitem', { name: 'Copia link al commento' })).not.toBeInTheDocument();
  });
});

describe('the delete confirmation', () => {
  it('closes without deleting on Escape', async () => {
    const { onDelete, user } = render();
    await openActions(user);
    await user.click(screen.getByRole('menuitem', { name: 'Elimina' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    await user.keyboard('{Escape}');

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onDelete).not.toHaveBeenCalled();
  });
});
