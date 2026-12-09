import { describe, expect, it } from 'vitest';
import {
  canSaveEdit,
  describeChanges,
  editStateMarkdown,
  editStateOf,
  hasChanges,
  holdsEdit,
  noteValuesOf,
  reapplyEdits,
  toFullDocumentBody,
  type DocumentEditState,
  type EditNote,
} from '../../lib/documentEdit';
import type { Document } from '../../types/document';
import type { Note } from '../../types/note';

function note(id: string, title: string, overrides: Partial<Note> = {}): Note {
  return {
    id,
    documentId: 'doc-1',
    title,
    description: `${title} text`,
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

function document(notes: Note[], overrides: Partial<Document> = {}): Document {
  return {
    id: 'doc-1',
    roomId: 'room-1',
    name: 'Castello',
    subtitle: null,
    description: 'Pietra.',
    visibility: 'room',
    images: [],
    tagIds: ['t1'],
    ownerIds: [],
    selectiveUserIds: ['u9'],
    playedBy: null,
    notes,
    files: [],
    editToken: 'tok',
    ...overrides,
  };
}

const base = () => editStateOf(document([note('a', 'A'), note('b', 'B'), note('c', 'C')]));

function edit(state: DocumentEditState, id: string, patch: Partial<EditNote['values']>) {
  return {
    ...state,
    notes: state.notes.map((n) => (n.id === id ? { ...n, values: { ...n.values, ...patch } } : n)),
  };
}

function order(state: DocumentEditState, ids: string[]): DocumentEditState {
  return { ...state, notes: ids.map((id) => state.notes.find((n) => n.id === id)!) };
}

function remove(state: DocumentEditState, id: string): DocumentEditState {
  return { ...state, notes: state.notes.map((n) => (n.id === id ? { ...n, deleted: true } : n)) };
}

const fresh: EditNote = {
  key: 'new-1',
  id: null,
  values: { title: 'Nuova', description: '', visibility: 'room', selectiveUserIds: [], relationalLink: false },
  deleted: false,
};

describe('editStateOf', () => {
  it('opens on the Document and its Notes, a blank subtitle for none', () => {
    const state = editStateOf(document([note('a', 'A', { selectiveUserIds: ['u1'] })]));

    expect(state.fields).toEqual({
      name: 'Castello',
      subtitle: '',
      description: 'Pietra.',
      visibility: 'room',
      tagIds: ['t1'],
    });
    expect(state.notes).toEqual([
      { key: 'a', id: 'a', values: noteValuesOf(note('a', 'A', { selectiveUserIds: ['u1'] })), deleted: false },
    ]);
    expect(editStateOf(document([], { subtitle: 'Sub' })).fields.subtitle).toBe('Sub');
  });
});

describe('canSaveEdit', () => {
  it('needs a name and a title on every Note kept', () => {
    const state = base();
    expect(canSaveEdit(state)).toBe(true);
    expect(canSaveEdit({ ...state, fields: { ...state.fields, name: '  ' } })).toBe(false);
    const untitled = edit(state, 'b', { title: ' ' });
    expect(canSaveEdit(untitled)).toBe(false);
    expect(canSaveEdit(remove(untitled, 'b'))).toBe(true);
  });
});

describe('toFullDocumentBody', () => {
  it('sends the Notes kept in order, new ones without an id', () => {
    const state = { ...remove(order(base(), ['c', 'a', 'b']), 'a'), notes: [] as EditNote[] };
    state.notes = [...remove(order(base(), ['c', 'a', 'b']), 'a').notes, fresh];

    const body = toFullDocumentBody(state, 'tok', ['u9']);

    expect(body).toMatchObject({
      edit_token: 'tok',
      name: 'Castello',
      subtitle: '',
      description: 'Pietra.',
      visibility: 'room',
      tag_ids: ['t1'],
      selective_user_ids: ['u9'],
    });
    expect(body.notes.map((n) => ('id' in n ? n.id : 'new'))).toEqual(['c', 'b', 'new']);
    expect(body.notes[2]).toEqual({
      title: 'Nuova',
      description: '',
      visibility: 'room',
      selective_user_ids: [],
      relational_link: false,
    });
  });
});

describe('describeChanges', () => {
  it('finds nothing in an untouched form', () => {
    const changes = describeChanges(base(), base());
    expect(changes).toEqual({ fields: [], editedNotes: [], added: 0, deleted: 0, reordered: false });
    expect(hasChanges(changes)).toBe(false);
  });

  it('names fields, edited Notes, new and deleted ones and a new order', () => {
    let state = base();
    state = { ...state, fields: { ...state.fields, description: 'Altro' } };
    state = edit(state, 'b', { selectiveUserIds: ['u2'] });
    state = remove(order(state, ['c', 'b', 'a']), 'a');
    state = { ...state, notes: [...state.notes, fresh] };

    expect(describeChanges(base(), state)).toEqual({
      fields: ['description'],
      editedNotes: ['B'],
      added: 1,
      deleted: 1,
      reordered: true,
    });
  });

  it('counts each kind of change on its own', () => {
    for (const changed of [
      { ...base(), fields: { ...base().fields, tagIds: [] } },
      edit(base(), 'a', { title: 'A2' }),
      { ...base(), notes: [...base().notes, fresh] },
      remove(base(), 'a'),
      order(base(), ['b', 'a', 'c']),
    ]) {
      expect(hasChanges(describeChanges(base(), changed))).toBe(true);
    }
  });

  it('counts a Note gone from the server as deleted and a server-only one as new', () => {
    const server = { ...base(), notes: [...base().notes.slice(1), { ...fresh, id: 'z', key: 'z' }] };
    expect(describeChanges(base(), server)).toMatchObject({ added: 1, deleted: 1, reordered: false });
  });

  it('ignores the order of grants', () => {
    const one = edit(base(), 'a', { selectiveUserIds: ['u1', 'u2'] });
    const other = edit(base(), 'a', { selectiveUserIds: ['u2', 'u1'] });
    expect(describeChanges(one, other).editedNotes).toEqual([]);
  });
});

describe('reapplyEdits', () => {
  it('keeps my change where they changed nothing, theirs where I changed nothing', () => {
    const origin = base();
    const mine = { ...origin, fields: { ...origin.fields, name: 'Mio' } };
    const server = { ...origin, fields: { ...origin.fields, description: 'Loro' } };

    const { state, conflicts } = reapplyEdits(origin, mine, server);

    expect(state.fields).toMatchObject({ name: 'Mio', description: 'Loro' });
    expect(conflicts).toEqual([]);
  });

  it('keeps theirs and reports a field both changed differently', () => {
    const origin = base();
    const mine = { ...origin, fields: { ...origin.fields, description: 'Mia' } };
    const same = { ...origin, fields: { ...origin.fields, description: 'Mia' } };
    const theirs = { ...origin, fields: { ...origin.fields, description: 'Loro' } };

    expect(reapplyEdits(origin, mine, same).conflicts).toEqual([]);
    const { state, conflicts } = reapplyEdits(origin, mine, theirs);
    expect(state.fields.description).toBe('Loro');
    expect(conflicts).toEqual([{ kind: 'field', field: 'description' }]);
  });

  it('merges Notes field by field and reports a Note both changed', () => {
    const origin = base();
    let mine = edit(origin, 'a', { title: 'A mia' });
    mine = edit(mine, 'b', { description: 'B mia' });
    let server = edit(origin, 'a', { description: 'A loro' });
    server = edit(server, 'b', { description: 'B loro' });

    const { state, conflicts } = reapplyEdits(origin, mine, server);

    expect(state.notes[0].values).toMatchObject({ title: 'A mia', description: 'A loro' });
    expect(state.notes[1].values.description).toBe('B loro');
    expect(conflicts).toEqual([{ kind: 'note', title: 'B' }]);
  });

  it('keeps an identical change on both sides without a conflict', () => {
    const origin = base();
    const both = edit(origin, 'a', { title: 'Uguale' });
    expect(reapplyEdits(origin, both, both).conflicts).toEqual([]);
  });

  it('deletes what I deleted, unless they changed it meanwhile', () => {
    const origin = base();
    const mine = remove(remove(origin, 'a'), 'b');
    const server = edit(origin, 'b', { title: 'B loro' });

    const { state, conflicts } = reapplyEdits(origin, mine, server);

    expect(state.notes.map((n) => [n.id, n.deleted])).toEqual([
      ['a', true],
      ['b', false],
      ['c', false],
    ]);
    expect(conflicts).toEqual([{ kind: 'note', title: 'B loro' }]);
  });

  it('reports a Note I edited that they deleted, and keeps their new Notes and mine', () => {
    const origin = base();
    const mine = { ...edit(origin, 'b', { title: 'B mia' }), notes: [] as EditNote[] };
    mine.notes = [...edit(origin, 'b', { title: 'B mia' }).notes, fresh];
    const theirNew: EditNote = { ...fresh, key: 'z', id: 'z', values: { ...fresh.values, title: 'Z' } };
    const server = { ...origin, notes: [origin.notes[0], origin.notes[2], theirNew] };

    const { state, conflicts } = reapplyEdits(origin, mine, server);

    expect(state.notes.map((n) => n.id)).toEqual(['a', 'c', 'z', null]);
    expect(conflicts).toEqual([{ kind: 'note', title: 'B mia' }]);
  });

  it('drops quietly a Note they deleted that I left alone', () => {
    const origin = base();
    const server = { ...origin, notes: origin.notes.slice(1) };
    expect(reapplyEdits(origin, origin, server)).toEqual({ state: server, conflicts: [] });
  });

  it('takes my order when they kept theirs, theirs when they changed it', () => {
    const origin = base();
    const mine = order(origin, ['c', 'a', 'b']);

    expect(reapplyEdits(origin, mine, origin).state.notes.map((n) => n.id)).toEqual(['c', 'a', 'b']);
    const reordered = order(origin, ['b', 'a', 'c']);
    expect(reapplyEdits(origin, mine, reordered).state.notes.map((n) => n.id)).toEqual(['b', 'a', 'c']);
  });

  it('places their new Note after mine when I reordered', () => {
    const origin = base();
    const mine = order(origin, ['c', 'b', 'a']);
    const theirNew: EditNote = { ...fresh, key: 'z', id: 'z' };
    const server = { ...origin, notes: [...origin.notes, theirNew] };
    // Their order of the Notes we share is unchanged, so mine wins; their new one goes last.
    expect(reapplyEdits(origin, mine, server).state.notes.map((n) => n.id)).toEqual(['c', 'b', 'a', 'z']);
  });
});

describe('editStateMarkdown', () => {
  it('writes the name, subtitle, description and the Notes kept', () => {
    let state = remove(base(), 'b');
    state = { ...state, fields: { ...state.fields, subtitle: ' Sub ' } };
    state = edit(state, 'c', { description: '' });

    expect(editStateMarkdown(state)).toBe(
      '# Castello\n\n*Sub*\n\nPietra.\n\n## A\n\nA text\n\n## C\n',
    );
    const bare = { fields: { ...state.fields, subtitle: '', description: '' }, notes: [] };
    expect(editStateMarkdown(bare)).toBe('# Castello\n');
  });
});

describe('holdsEdit', () => {
  it('matches a saved Document that holds the edit, whatever the new ids', () => {
    const mine = { ...remove(edit(base(), 'a', { title: 'A2' }), 'c'), notes: [] as EditNote[] };
    mine.notes = [...remove(edit(base(), 'a', { title: 'A2' }), 'c').notes, fresh];
    const saved = {
      fields: mine.fields,
      notes: [...mine.notes.filter((n) => !n.deleted && n.id), { ...fresh, key: 'z', id: 'z' }],
    };

    expect(holdsEdit(saved, mine)).toBe(true);
    expect(holdsEdit(base(), mine)).toBe(false);
    expect(holdsEdit({ ...saved, fields: { ...saved.fields, name: 'X' } }, mine)).toBe(false);
    expect(holdsEdit({ ...saved, notes: saved.notes.slice(1) }, mine)).toBe(false);
  });
});
