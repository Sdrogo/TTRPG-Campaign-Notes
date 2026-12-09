import type { Document, DocumentFormValues } from '../types/document';
import type { Note, NoteFormValues } from '../types/note';
import { canSubmitNote, toNoteBody } from './notes';

/**
 * Ticket 87: the whole Document in one edit form, its Notes included. The
 * form's state, what it sends, what changed, and how a stale save's edits
 * are put back on top of what someone else saved meanwhile.
 */

/** One Note card of the form: an existing Note (`id`) or a new one (`id` null). */
export interface EditNote {
  /** Stable while the form is open: the Note's id, or `new-<n>` for a new one. */
  key: string;
  id: string | null;
  values: NoteFormValues;
  /** Marked for deletion: struck through, deleted only on save. */
  deleted: boolean;
}

/** Everything the form edits. */
export interface DocumentEditState {
  fields: DocumentFormValues;
  notes: EditNote[];
}

/** A Note's editable values. */
export function noteValuesOf(note: Note): NoteFormValues {
  return {
    title: note.title,
    description: note.description,
    visibility: note.visibility,
    selectiveUserIds: note.selectiveUserIds,
    relationalLink: note.relationalLink,
  };
}

/** The form as it opens on `document`. */
export function editStateOf(document: Document): DocumentEditState {
  return {
    fields: {
      name: document.name,
      subtitle: document.subtitle ?? '',
      description: document.description,
      visibility: document.visibility,
      tagIds: document.tagIds,
    },
    notes: document.notes.map((note) => ({
      key: note.id,
      id: note.id,
      values: noteValuesOf(note),
      deleted: false,
    })),
  };
}

/** Whether the form may be saved: a name, and a title on every Note kept. */
export function canSaveEdit(state: DocumentEditState): boolean {
  return (
    state.fields.name.trim() !== '' &&
    state.notes.every((note) => note.deleted || canSubmitNote(note.values))
  );
}

/** The body of `PUT .../full`: the Notes kept, in the form's order. */
export function toFullDocumentBody(
  state: DocumentEditState,
  editToken: string,
  selectiveUserIds: string[],
) {
  return {
    edit_token: editToken,
    name: state.fields.name,
    subtitle: state.fields.subtitle,
    description: state.fields.description,
    visibility: state.fields.visibility,
    tag_ids: state.fields.tagIds,
    // The form doesn't edit who a Selective Document is shared with: sent as it was.
    selective_user_ids: selectiveUserIds,
    notes: state.notes
      .filter((note) => !note.deleted)
      .map((note) => ({ ...(note.id ? { id: note.id } : {}), ...toNoteBody(note.values) })),
  };
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function sameNote(a: NoteFormValues, b: NoteFormValues): boolean {
  return (
    a.title === b.title &&
    a.description === b.description &&
    a.visibility === b.visibility &&
    a.relationalLink === b.relationalLink &&
    same([...a.selectiveUserIds].sort(), [...b.selectiveUserIds].sort())
  );
}

const FIELDS = ['name', 'subtitle', 'description', 'visibility', 'tagIds'] as const;
export type EditField = (typeof FIELDS)[number];

/** What one side changed since the form opened, to name it in words. */
export interface EditChanges {
  fields: EditField[];
  /** Titles of the existing Notes edited, as `to` has them. */
  editedNotes: string[];
  added: number;
  deleted: number;
  reordered: boolean;
}

function keptIds(state: DocumentEditState): string[] {
  return state.notes.filter((note) => note.id && !note.deleted).map((note) => note.id!);
}

/** What changed from `from` to `to`. */
export function describeChanges(from: DocumentEditState, to: DocumentEditState): EditChanges {
  const before = new Map(from.notes.map((note) => [note.id, note]));
  const kept = keptIds(to);
  const stillThere = keptIds(from).filter((id) => kept.includes(id));
  return {
    fields: FIELDS.filter((field) => !same(from.fields[field], to.fields[field])),
    editedNotes: to.notes
      .filter((note) => {
        const old = note.id ? before.get(note.id) : undefined;
        return old && !note.deleted && !sameNote(old.values, note.values);
      })
      .map((note) => note.values.title),
    added: to.notes.filter((note) => !note.deleted && (!note.id || !before.has(note.id))).length,
    deleted: from.notes.filter((note) => note.id && !kept.includes(note.id)).length,
    reordered: !same(
      stillThere,
      kept.filter((id) => stillThere.includes(id)),
    ),
  };
}

/** Whether anything changed at all. */
export function hasChanges(changes: EditChanges): boolean {
  return (
    changes.fields.length > 0 ||
    changes.editedNotes.length > 0 ||
    changes.added > 0 ||
    changes.deleted > 0 ||
    changes.reordered
  );
}

/** A field both sides changed: the other save's value stays, `mine` is shown to copy. */
export type EditConflict =
  | { kind: 'field'; field: EditField }
  | { kind: 'note'; title: string };

/**
 * "Ricarica e riapplica" (Decision 6, Q6): `server` (the Document as saved
 * meanwhile) with the user's edits since `origin` put back on top, field by
 * field. Where only the user changed a field, theirs wins; where both
 * changed it, the other save's value stays and the field is a conflict.
 * The user's new Notes go last; their order wins if the other save kept it.
 */
export function reapplyEdits(
  origin: DocumentEditState,
  mine: DocumentEditState,
  server: DocumentEditState,
): { state: DocumentEditState; conflicts: EditConflict[] } {
  const conflicts: EditConflict[] = [];
  const fields = { ...server.fields };
  for (const field of FIELDS) {
    const minesChanged = !same(mine.fields[field], origin.fields[field]);
    if (!minesChanged || same(mine.fields[field], server.fields[field])) continue;
    if (same(server.fields[field], origin.fields[field])) {
      (fields as Record<EditField, unknown>)[field] = mine.fields[field];
    } else {
      conflicts.push({ kind: 'field', field });
    }
  }

  const originById = new Map(origin.notes.map((note) => [note.id, note]));
  const mineById = new Map(mine.notes.filter((note) => note.id).map((note) => [note.id, note]));
  const notes: EditNote[] = server.notes.map((serverNote) => {
    const old = originById.get(serverNote.id);
    const own = mineById.get(serverNote.id);
    if (!old || !own) return serverNote;
    const theirsChanged = !sameNote(old.values, serverNote.values);
    if (own.deleted) {
      if (!theirsChanged) return { ...serverNote, deleted: true };
      conflicts.push({ kind: 'note', title: serverNote.values.title });
      return serverNote;
    }
    const values = { ...serverNote.values };
    let clashed = false;
    for (const key of Object.keys(values) as (keyof NoteFormValues)[]) {
      const minesChanged = !same(own.values[key], old.values[key]);
      if (!minesChanged || same(own.values[key], serverNote.values[key])) continue;
      if (same(serverNote.values[key], old.values[key])) {
        (values as Record<string, unknown>)[key] = own.values[key];
      } else {
        clashed = true;
      }
    }
    if (clashed) conflicts.push({ kind: 'note', title: serverNote.values.title });
    return { ...serverNote, values };
  });
  // A Note the other save deleted that the user had edited: their text is lost here.
  for (const own of mine.notes) {
    const old = own.id ? originById.get(own.id) : undefined;
    if (old && !own.deleted && !server.notes.some((note) => note.id === own.id)) {
      if (!sameNote(old.values, own.values)) conflicts.push({ kind: 'note', title: own.values.title });
    }
  }

  // The user's order, when they changed it and the other save didn't: the
  // Notes they had go in their order, any the other save added after them.
  const originOrder = keptIds(origin);
  const serverOrder = server.notes.map((note) => note.id!);
  const mineOrder = keptIds(mine);
  let ordered = notes;
  if (
    !same(mineOrder, originOrder.filter((id) => mineOrder.includes(id))) &&
    same(
      serverOrder.filter((id) => originOrder.includes(id)),
      originOrder.filter((id) => serverOrder.includes(id)),
    )
  ) {
    const rank = new Map(mine.notes.map((note, index) => [note.id, index]));
    const known = notes.filter((note) => rank.has(note.id));
    ordered = [
      ...known.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!),
      ...notes.filter((note) => !rank.has(note.id)),
    ];
  }
  return {
    state: { fields, notes: [...ordered, ...mine.notes.filter((note) => !note.id)] },
    conflicts,
  };
}

/**
 * Whether `saved` already holds everything `state` would save: the fields
 * and the Notes kept, in order, whatever their ids. A retried save whose
 * first attempt went through but lost its answer comes back 409 (its token
 * is now stale); this tells it apart from someone else's save.
 */
export function holdsEdit(saved: DocumentEditState, state: DocumentEditState): boolean {
  const kept = (edit: DocumentEditState) =>
    edit.notes.filter((note) => !note.deleted).map((note) => note.values);
  const a = kept(saved);
  const b = kept(state);
  return (
    FIELDS.every((field) => same(saved.fields[field], state.fields[field])) &&
    a.length === b.length &&
    a.every((values, index) => sameNote(values, b[index]))
  );
}

/** The form's text as Markdown, for "Copia il mio testo". */
export function editStateMarkdown(state: DocumentEditState): string {
  const parts = [`# ${state.fields.name}`];
  if (state.fields.subtitle.trim()) parts.push(`*${state.fields.subtitle.trim()}*`);
  if (state.fields.description) parts.push(state.fields.description);
  for (const note of state.notes) {
    if (note.deleted) continue;
    parts.push(`## ${note.values.title}`);
    if (note.values.description) parts.push(note.values.description);
  }
  return `${parts.join('\n\n')}\n`;
}
