import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { matchMediaQueries } from '../../media';
import { DocumentMentionsContext } from '../../../hooks/useDocumentMentions';
import { openNoteActions, renderWithProviders } from '../../utils';
import { NoteItem } from '../../../components/notes/NoteItem';
import { stopSpeech } from '../../../lib/speechPlayer';
import { installFakeSpeech } from '../../speech';
import type { DocumentMentionsValue } from '../../../hooks/useDocumentMentions';
import type { Document } from '../../../types/document';
import type { Note } from '../../../types/note';

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-1',
    documentId: 'doc-1',
    title: 'Porta segreta',
    description: 'Dietro la libreria.',
    visibility: 'room',
    selectiveUserIds: [],
    position: 0,
    createdAt: '2026-10-01T12:00:00Z',
    updatedAt: '2026-10-01T12:00:00Z',
    relationalLink: false,
    canEdit: true,
    canDelete: true,
    ...overrides,
  };
}

function document(id: string, name: string): Document {
  return {
    id,
    roomId: 'room-1',
    name,
    description: '',
    visibility: 'room',
    images: [],
    tagIds: [],
    ownerIds: [],
    selectiveUserIds: [],
    notes: [],
    files: [],
    playedBy: null,
    subtitle: null,
  };
}

interface Options {
  note?: Partial<Note>;
  deleting?: boolean;
  documents?: Document[];
  revealed?: boolean;
  onReveal?: () => void;
}

function render(options: Options = {}) {
  const onDelete = vi.fn();
  const mentions: DocumentMentionsValue = {
    roomId: 'room-1',
    documents: options.documents ?? [document('doc-2', 'Il Cancello')],
    tags: [],
    canCreateDocument: false,
    canCreateTag: false,
    create: async () => {
      throw new Error('not used');
    },
  };
  renderWithProviders(
    <DocumentMentionsContext value={mentions}>
      <NoteItem
        note={note(options.note)}
        onDelete={onDelete}
        deleting={options.deleting ?? false}
        revealed={options.revealed}
        onReveal={options.onReveal}
      />
    </DocumentMentionsContext>,
  );
  openNoteActions();
  return { onDelete, user: userEvent.setup() };
}

const editButton = () => screen.queryByRole('button', { name: 'Modifica Nota: Porta segreta' });
const deleteButton = () => screen.queryByRole('button', { name: 'Elimina Nota: Porta segreta' });
const upButton = () => screen.queryByRole('button', { name: 'Sposta su la Nota: Porta segreta' });
const downButton = () =>
  screen.queryByRole('button', { name: 'Sposta giù la Nota: Porta segreta' });

describe('reading a Note', () => {
  it('shows the title as a heading and the description below it', () => {
    render();

    expect(screen.getByRole('heading', { name: 'Porta segreta', level: 2 })).toBeInTheDocument();
    expect(screen.getByText('Dietro la libreria.')).toBeInTheDocument();
  });

  it('shows no description paragraph for a Note without one', () => {
    render({ note: { description: '' } });

    expect(screen.getByTestId('note-item')).toHaveTextContent(/^Porta segreta/);
    expect(screen.getByTestId('note-item').querySelector('p')).toBeNull();
  });

  // Same `#` logic as a Document description (spec 12).
  it('links a mention of a Document the viewer can see', () => {
    render({ note: { description: 'Vedi #Il Cancello per il resto.' } });

    expect(screen.getByTestId('document-mention').closest('a')).toHaveAttribute(
      'href',
      '/rooms/room-1/documents/doc-2',
    );
  });

  // VR-07: a Document missing from the viewer's list is a Document they can't
  // see, and its mention must not reveal that it exists.
  it('leaves a mention of a Document the viewer cannot see as plain text', () => {
    render({ note: { description: 'Vedi #Il Cancello per il resto.' }, documents: [] });

    expect(screen.queryByTestId('document-mention')).not.toBeInTheDocument();
    expect(screen.getByText('Vedi #Il Cancello per il resto.')).toBeInTheDocument();
  });
});

describe('what the viewer may do', () => {
  // Ticket 87: editing and reordering moved to the Document's edit form.
  it('offers deletion but neither editing nor moving', () => {
    render();

    expect(deleteButton()).toBeInTheDocument();
    expect(editButton()).not.toBeInTheDocument();
    expect(upButton()).not.toBeInTheDocument();
    expect(downButton()).not.toBeInTheDocument();
    expect(screen.getByText('Stanza')).toBeInTheDocument();
  });

  // A plain reader gets no controls and no visibility badge.
  it('offers nothing to a reader', () => {
    render({ note: { canEdit: false, canDelete: false } });

    expect(deleteButton()).not.toBeInTheDocument();
    expect(screen.queryByText('Stanza')).not.toBeInTheDocument();
  });

  it('offers no deletion when the backend does not allow it', () => {
    render({ note: { canEdit: true, canDelete: false } });

    expect(deleteButton()).not.toBeInTheDocument();
  });

  it('shows who can read a restricted Note to those who manage it', () => {
    render({ note: { visibility: 'master' } });

    expect(screen.getByText('Solo Master')).toBeInTheDocument();
  });
});

describe('Relational link (spec 41)', () => {
  it('marks a flagged Note for every reader', () => {
    render({ note: { relationalLink: true, canEdit: false, canDelete: false } });
    expect(screen.getByText('Link relazionale')).toBeInTheDocument();
  });

  it('keeps only the icon on a phone, with the name for screen readers', () => {
    const restore = matchMediaQueries(['(max-width: 48em)']);
    try {
      render({ note: { relationalLink: true } });
      expect(screen.queryByText('Link relazionale')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Link relazionale')).toBeInTheDocument();
    } finally {
      restore();
    }
  });

  it('shows nothing on an unflagged Note', () => {
    render();
    expect(screen.queryByText('Link relazionale')).not.toBeInTheDocument();
  });
});

describe('deleting', () => {
  it('asks first, then deletes', async () => {
    const { onDelete, user } = render();

    await user.click(deleteButton()!);
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText('Eliminare questa Nota?')).toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();
    await user.click(dialog.getByRole('button', { name: 'Elimina' }));

    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the confirmation is cancelled', async () => {
    const { onDelete, user } = render();

    await user.click(deleteButton()!);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Annulla' }));

    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.queryByText('Eliminare questa Nota?')).not.toBeInTheDocument();
  });

  it('dismisses the confirmation on Escape too, not just Cancel', async () => {
    const { onDelete, user } = render();

    await user.click(deleteButton()!);
    expect(screen.getByText('Eliminare questa Nota?')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    await waitFor(() =>
      expect(screen.queryByText('Eliminare questa Nota?')).not.toBeInTheDocument(),
    );
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('shows the deletion in progress', async () => {
    const { user } = render({ deleting: true });
    await user.click(deleteButton()!);

    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Elimina' }),
    ).toHaveAttribute('data-loading', 'true');
  });
});

// Spec 22: the Master reveals a Note; a Note revealed to the viewer is marked.
describe('revealing a Note', () => {
  it('offers the Master the Reveal action, even without edit rights', async () => {
    const onReveal = vi.fn();
    const { user } = render({ note: { canEdit: false, canDelete: false }, onReveal });

    await user.click(screen.getByRole('button', { name: 'Rivela: Porta segreta' }));

    expect(onReveal).toHaveBeenCalled();
    expect(editButton()).not.toBeInTheDocument();
  });

  it('marks a Note this visit opened as revealed', () => {
    render({ revealed: true });

    expect(screen.getByText('Rivelato')).toBeInTheDocument();
  });
});

let uninstallSpeech: (() => void) | undefined;

describe('hearing a Note (spec 30)', () => {
  afterEach(() => {
    stopSpeech();
    uninstallSpeech?.();
    uninstallSpeech = undefined;
  });

  it('offers no speaker where the browser cannot speak', () => {
    render({ note: { canEdit: false, canDelete: false } });

    expect(
      screen.queryByRole('button', { name: 'Ascolta «Porta segreta»' }),
    ).not.toBeInTheDocument();
  });

  it('lets every reader hear it, not only who can edit it', async () => {
    const { speech, uninstall } = installFakeSpeech();
    uninstallSpeech = uninstall;
    const { user } = render({ note: { canEdit: false, canDelete: false } });

    await user.click(screen.getByRole('button', { name: 'Ascolta «Porta segreta»' }));

    expect(speech.spoken.map((u) => u.text)).toEqual(['Porta segreta.']);
    act(() => speech.finishCurrent());
    expect(speech.spoken.map((u) => u.text)).toEqual(['Porta segreta.', 'Dietro la libreria.']);
    await user.click(screen.getByRole('button', { name: 'Interrompi la lettura' }));
    expect(screen.getByRole('button', { name: 'Ascolta «Porta segreta»' })).toBeInTheDocument();
  });
});

describe('the "⋮" menu', () => {
  const menu = () => screen.getByRole('button', { name: 'Azioni per la Nota: Porta segreta' });

  it('folds the actions and unfolds them in place', async () => {
    const { user } = render();
    expect(menu()).toHaveAttribute('aria-expanded', 'true');
    expect(deleteButton()).toBeInTheDocument();

    await user.click(menu());
    expect(menu()).toHaveAttribute('aria-expanded', 'false');
    expect(deleteButton()).not.toBeInTheDocument();
  });

  it('is absent when the member has no action on the Note', () => {
    render({ note: { canEdit: false, canDelete: false } });

    expect(screen.queryByRole('button', { name: /^Azioni per la Nota/ })).not.toBeInTheDocument();
  });

  it('unfolds on a row of its own on a phone, with an icon-only visibility badge', async () => {
    const restore = matchMediaQueries(['(max-width: 48em)']);
    try {
      const { user } = render();
      await user.click(menu());
      await user.click(menu());
      expect(deleteButton()).toBeInTheDocument();
      expect(screen.getByRole('img', { name: 'Stanza' })).toBeInTheDocument();
    } finally {
      restore();
    }
  });
});
