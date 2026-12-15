import type { DocumentMentionsValue } from '../../hooks/useDocumentMentions';
import type { Document } from '../../types/document';
import type { Tag } from '../../types/tag';
import en from '../../i18n/locales/en.json';
import it from '../../i18n/locales/it.json';
import { DEMO_ROOM_ID } from './demoMode';
import { LANDING_PREVIEW_DOCUMENT_ID, type DemoData, type DemoDocument, type DemoNote } from './demoData';

// The landing page's live preview (ticket #459): one Document of the Demo's
// sample Room, read straight from `demoData`. Nothing here sends a request or
// turns the Demo on: the preview only shows the data.

/** A member of the sample Room, as the preview's "View as" switch names them. */
export interface PreviewMember {
  id: string;
  name: string;
}

/** What the live preview shows. */
export interface LandingPreviewData {
  roomName: string;
  document: DemoDocument;
  /** The Document's Tag names, in the Document's order. */
  tagNames: string[];
  /** The Notes every member sees, in order. */
  sharedNotes: DemoNote[];
  /** The Note only the Master sees until it is revealed. */
  secretNote: DemoNote;
  master: PreviewMember;
  /** The two Players, in the Room's order. */
  players: PreviewMember[];
  /**
   * The mention context the description and the Notes are read with: the
   * Room's Documents everyone sees and its Tags, so `#` mentions show their
   * names. Read-only: the preview never offers to create anything.
   */
  mentions: DocumentMentionsValue;
}

function asDocument(document: DemoDocument): Document {
  return {
    id: document.id,
    roomId: DEMO_ROOM_ID,
    name: document.name,
    subtitle: document.subtitle,
    description: document.description,
    visibility: document.visibility,
    images: [],
    tagIds: document.tag_ids,
    ownerIds: document.owner_ids,
    selectiveUserIds: document.selective_user_ids,
    playedBy: document.played_by,
    notes: [],
    files: [],
  };
}

// The Demo's Master-only Notes open with their badge's words ("Master only.",
// "Solo Master."), in the two languages `demoData` builds. Shown after a
// Reveal under the Rivelato badge they would contradict it, so the preview's
// copy leaves that opening out; the Demo keeps it.
const MASTER_ONLY_OPENING = new RegExp(
  `^(?:${[en.visibility.level.master, it.visibility.level.master].join('|')})\\.\\s+`,
);

function withoutMasterOnlyOpening(note: DemoNote): DemoNote {
  return { ...note, description: note.description.replace(MASTER_ONLY_OPENING, '') };
}

/** Refuses: the preview creates nothing (the popup that would ask is never shown). */
export function refuseCreate(): Promise<never> {
  return Promise.reject(new Error('The landing preview is read-only.'));
}

/** The preview's Document, Notes and members, from the sample Room in one language. */
export function landingPreview(data: DemoData): LandingPreviewData {
  const document = data.documents.find((d) => d.id === LANDING_PREVIEW_DOCUMENT_ID)!;
  const notes = data.notes.filter((note) => note.document_id === document.id);
  const tags: Tag[] = data.tags.map((tag) => ({
    id: tag.id,
    name: tag.name,
    category: tag.category,
    mainPosition: tag.main_position,
  }));
  const member = ({ user_id, display_name }: DemoData['members'][number]): PreviewMember => ({
    id: user_id,
    name: display_name,
  });
  return {
    roomName: data.room.name,
    document,
    tagNames: document.tag_ids.map((id) => tags.find((tag) => tag.id === id)!.name),
    sharedNotes: notes.filter((note) => note.visibility === 'room'),
    secretNote: withoutMasterOnlyOpening(notes.find((note) => note.visibility === 'master')!),
    master: member(data.members.find((m) => m.role === 'master')!),
    players: data.members.filter((m) => m.role === 'player').map(member),
    mentions: {
      roomId: DEMO_ROOM_ID,
      documents: data.documents.filter((d) => d.visibility === 'room').map(asDocument),
      tags,
      canCreateDocument: false,
      canCreateTag: false,
      create: refuseCreate,
    },
  };
}
