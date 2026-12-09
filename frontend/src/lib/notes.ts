import type { DocumentVisibility } from '../types/document';
import type { Note, NoteFormValues } from '../types/note';

/** The longest Note title the backend accepts (`MAX_NOTE_TITLE_LENGTH`). */
export const MAX_NOTE_TITLE_LENGTH = 200;

/** A new Note's starting values; the Room's default visibility (VR-05) replaces `room`. */
export const EMPTY_NOTE_VALUES: NoteFormValues = {
  title: '',
  description: '',
  visibility: 'room',
  selectiveUserIds: [],
  relationalLink: false,
};

/** A Note as the backend sends it. */
export interface RawNote {
  id: string;
  document_id: string;
  title: string;
  description: string;
  visibility: DocumentVisibility;
  selective_user_ids: string[];
  position: number;
  created_at: string;
  updated_at: string;
  relational_link: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

/** Maps the wire shape to the app's `Note`. */
export function toNote(raw: RawNote): Note {
  return {
    id: raw.id,
    documentId: raw.document_id,
    title: raw.title,
    description: raw.description,
    visibility: raw.visibility,
    selectiveUserIds: raw.selective_user_ids,
    position: raw.position,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    relationalLink: raw.relational_link,
    canEdit: raw.can_edit,
    canDelete: raw.can_delete,
  };
}

/** The request body for creating or editing a Note. */
export function toNoteBody(values: NoteFormValues) {
  return {
    title: values.title,
    description: values.description,
    visibility: values.visibility,
    // Grants only mean something at the Selective level.
    selective_user_ids: values.visibility === 'selective' ? values.selectiveUserIds : [],
    relational_link: values.relationalLink,
  };
}

/** A Note can be saved once it has a title. */
export function canSubmitNote(values: NoteFormValues): boolean {
  return values.title.trim() !== '';
}
