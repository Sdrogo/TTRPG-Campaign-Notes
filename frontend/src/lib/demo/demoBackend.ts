import i18n, { currentLanguage } from '../../i18n';
import { DEMO_ROOM_ID } from './demoMode';
import { DEMO_NAMES } from './demoNames';
import { nameCulture } from '../nameCultures';
import { termKey } from '../glossary';
import { compareNames } from '../sorting';
import { MASTER_ID, demoData, type DemoBookmark, type DemoComment, type DemoData, type DemoDocument, type DemoGlossaryEntry, type Visibility } from './demoData';

// The Demo's backend (spec 45_2): answers `apiClient`'s requests in the
// browser from the sample Room, in the API's wire shape, as the viewer may
// see it. The Demo is read-only (Decision 10): every write is refused with
// the localized "read-only" notice and nothing changes, except recording a
// Document visit, which the pages send on their own and which only answers.

/** When the sample Room was "last read": nothing in it shows as new. */
const READ_AT = '2026-10-25T00:00:00Z';
const UPDATED_AT = '2026-10-22T10:00:00Z';

const DOC_TOKEN = /(?:[#@])\[((?:\\.|[^\]\\])*)\]\((?:doc|tag|user):[0-9a-fA-F-]{36}\)/g;

/** Stored text as a reader sees it: mention tokens become their names. */
function plain(text: string): string {
  return text.replace(DOC_TOKEN, (_, name: string) => name.replace(/\\(.)/g, '$1'));
}

/**
 * Who a request answers to: the visitor (the sample Room's Master) or the
 * Player they preview, with the visibility rules that decide what they see.
 */
class Viewer {
  readonly id: string;
  readonly data: DemoData;

  constructor(id: string, data: DemoData) {
    this.id = id;
    this.data = data;
  }

  /** The Master sees everything (VR-01). */
  get isMaster(): boolean {
    return this.id === MASTER_ID;
  }

  /** The visibility rules of section 8 / VR-01..VR-07 for the sample data. */
  sees(visibility: Visibility, ownerIds: string[], selective: string[]): boolean {
    if (this.isMaster || visibility === 'room') return true;
    if (visibility === 'master') return false;
    if (ownerIds.includes(this.id)) return true;
    return visibility === 'selective' && selective.includes(this.id);
  }

  /** Whether the Document exists and its visibility lets the viewer see it. */
  seesDocument(doc: DemoDocument | undefined): doc is DemoDocument {
    return Boolean(doc && this.sees(doc.visibility, doc.owner_ids, doc.selective_user_ids));
  }

  /** The Document, or undefined when it is hidden from the viewer, as the API's 404. */
  document(id: string): DemoDocument | undefined {
    const doc = this.data.documents.find((d) => d.id === id);
    return this.seesDocument(doc) ? doc : undefined;
  }

  /** The map (ticket #467), or undefined when it is hidden from the viewer, as the API's 404. */
  map(id: string): Record<string, unknown> | undefined {
    const map = this.data.maps.find((candidate) => candidate.id === id);
    return map && this.seesMap(map) ? map : undefined;
  }

  /** Whether the map's visibility lets the viewer see it; its creator counts as its owner. */
  seesMap(map: Record<string, unknown>): boolean {
    return this.sees(map.visibility as Visibility, [map.created_by as string], map.selective_user_ids as string[]);
  }

  /** The Room's Documents the viewer sees. */
  documents(): DemoDocument[] {
    return this.data.documents.filter((doc) => this.seesDocument(doc));
  }

  /** The Document's Notes the viewer sees; a Note's author counts as its owner. */
  notes(documentId: string) {
    return this.data.notes.filter(
      (note) =>
        note.document_id === documentId &&
        this.sees(note.visibility, [note.author_id], note.selective_user_ids),
    );
  }

  /**
   * The Glossary's entries the viewer sees, by term (spec 79, ticket #555): an
   * entry's author counts as its owner, as `is_glossary_entry_visible` has it.
   */
  glossary(): DemoGlossaryEntry[] {
    return this.data.glossary
      .filter((entry) => this.sees(entry.visibility, [entry.created_by], entry.selective_user_ids))
      .sort((a, b) => compareNames(termKey(a.term), termKey(b.term)));
  }

  /** Whether the viewer sees the Comment; its author counts as its owner. */
  seesComment(comment: DemoComment): boolean {
    return this.sees(comment.visibility, [comment.author_id], comment.selective_user_ids);
  }
}

/** The Document's one image in the API's wire shape (`RawImage`), the favorite. */
function docImage(doc: DemoDocument) {
  return { id: `${doc.id.slice(0, -4)}7${doc.id.slice(-3)}`, url: doc.image!, is_favorite: true };
}

/**
 * A Document in the API's wire shape (`RawDocument`): with `unread_count`
 * for the list (`GET .../documents`), with its Notes and Files for
 * `GET .../documents/{id}`. Nothing in the sample Room is unread.
 */
function rawDocument(viewer: Viewer, doc: DemoDocument, detail: boolean) {
  const raw: Record<string, unknown> = {
    id: doc.id,
    room_id: DEMO_ROOM_ID,
    name: doc.name,
    subtitle: doc.subtitle,
    description: doc.description,
    visibility: doc.visibility,
    images: doc.image ? [docImage(doc)] : [],
    tag_ids: doc.tag_ids,
    owner_ids: doc.owner_ids,
    selective_user_ids: doc.selective_user_ids,
    played_by: doc.played_by,
  };
  if (!detail) return { ...raw, unread_count: 0 };
  const canManage = viewer.isMaster || doc.owner_ids.includes(viewer.id);
  return {
    ...raw,
    notes: viewer.notes(doc.id).map((note, position) => ({
      id: note.id,
      document_id: note.document_id,
      title: note.title,
      description: note.description,
      visibility: note.visibility,
      selective_user_ids: note.selective_user_ids,
      position,
      created_at: UPDATED_AT,
      updated_at: UPDATED_AT,
      relational_link: note.relational_link,
      can_edit: canManage || note.author_id === viewer.id,
      can_delete: canManage || note.author_id === viewer.id,
    })),
    files: [],
    // Opens the edit form (ticket 87); the Demo refuses the save itself.
    edit_token: canManage ? 'demo' : null,
  };
}

/**
 * A Document's Thread as `GET .../documents/{id}/comments` returns it
 * (`RawComment[]`): the Comments the viewer sees, with their reactions and
 * what the viewer may do with each.
 */
function rawComments(viewer: Viewer, documentId: string) {
  const doc = viewer.data.documents.find((d) => d.id === documentId)!;
  const canModerate = viewer.isMaster || doc.owner_ids.includes(viewer.id);
  const visible = viewer.data.comments.filter((c) => c.document_id === documentId && viewer.seesComment(c));
  const visibleIds = new Set(visible.map((c) => c.id));
  return visible.map((c) => ({
    id: c.id,
    document_id: c.document_id,
    author_id: c.author_id,
    body: c.body,
    visibility: c.visibility,
    selective_user_ids: c.selective_user_ids,
    created_at: c.created_at,
    updated_at: c.created_at,
    deleted: false,
    images: [],
    can_edit: c.author_id === viewer.id,
    can_delete: c.author_id === viewer.id || viewer.isMaster,
    as_character: null,
    parent_id: c.parent_id,
    parent_hidden: Boolean(c.parent_id && !visibleIds.has(c.parent_id)),
    reactions: c.reactions.map((r) => ({
      emoji: r.emoji,
      count: r.user_ids.length,
      reacted_by_me: r.user_ids.includes(viewer.id),
      user_ids: r.user_ids,
    })),
    pinned_at: null,
    resolved_at: null,
    resolved_by: null,
    can_pin: canModerate,
    can_resolve: canModerate,
    promoted_at: null,
    promoted_to: null,
    promoted_document_id: null,
    can_promote: canModerate,
  }));
}

/**
 * `GET .../glossary` (spec 79, ticket #555; `RawGlossaryEntry[]`): the entries
 * the viewer sees, each without the linked Documents hidden from them (VR-10).
 * The Master manages the Glossary and is the only one sent who an entry is
 * shared with; the Demo refuses the save itself.
 */
function rawGlossary(viewer: Viewer) {
  return viewer.glossary().map((entry) => ({
    id: entry.id,
    term: entry.term,
    aliases: entry.aliases,
    definition: entry.definition,
    visibility: entry.visibility,
    selective_user_ids: viewer.isMaster ? entry.selective_user_ids : [],
    highlight: true,
    tag_ids: entry.tag_ids,
    documents: entry.document_ids
      .map((id) => viewer.document(id))
      .filter((doc): doc is DemoDocument => Boolean(doc))
      .map((doc) => ({ id: doc.id, name: doc.name })),
    created_at: UPDATED_AT,
    updated_at: UPDATED_AT,
    can_edit: viewer.isMaster,
    can_delete: viewer.isMaster,
  }));
}

/** Text around the first match of `needle` in `text`, at most about 160 characters. */
function excerptAround(text: string, index: number): string {
  const start = Math.max(0, index - 60);
  const end = Math.min(text.length, index + 100);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

/** Where a Document is mentioned, grouped by the Document that mentions it (spec 20). */
function backlinks(viewer: Viewer, targetId: string) {
  const token = `(doc:${targetId})`;
  const name = viewer.document(targetId)!.name;
  const groups = new Map<string, { document_id: string; document_name: string; mentions: unknown[] }>();
  const add = (doc: DemoDocument, mention: Record<string, unknown>, text: string) => {
    const shown = plain(text);
    const group = groups.get(doc.id) ?? { document_id: doc.id, document_name: doc.name, mentions: [] };
    group.mentions.push({
      note_id: null,
      note_title: null,
      comment_id: null,
      comment_author_id: null,
      ...mention,
      excerpt: excerptAround(shown, Math.max(0, shown.indexOf(name))),
    });
    groups.set(doc.id, group);
  };
  for (const doc of viewer.documents()) {
    if (doc.id === targetId) continue;
    if (doc.description.includes(token)) add(doc, { kind: 'description' }, doc.description);
    for (const note of viewer.notes(doc.id)) {
      if (note.description.includes(token)) {
        add(doc, { kind: 'note', note_id: note.id, note_title: note.title }, note.description);
      }
    }
    for (const c of viewer.data.comments) {
      if (c.document_id === doc.id && viewer.seesComment(c) && c.body.includes(token)) {
        add(doc, { kind: 'comment', comment_id: c.id, comment_author_id: c.author_id }, c.body);
      }
    }
  }
  return [...groups.values()];
}

/** The text with the first match of `query` (lower case) marked, or null without one. */
function highlight(text: string, query: string) {
  const at = text.toLowerCase().indexOf(query);
  return at < 0 ? null : { text, highlights: [[at, at + query.length]] };
}

/** A plain substring search over what the viewer sees (spec 21's shape, not its ranking). */
function search(viewer: Viewer, params: URLSearchParams) {
  const query = (params.get('q') ?? '').trim().toLowerCase();
  const limit = Number(params.get('limit')) || 5;
  const kind = params.get('kind');
  const tagIds = params.getAll('tag');
  const docs = viewer
    .documents()
    .filter((doc) => tagIds.every((tagId) => doc.tag_ids.includes(tagId)));
  const hits = { documents: [] as unknown[], notes: [] as unknown[], comments: [] as unknown[], tags: [] as unknown[], glossary: [] as unknown[] };
  if (query) {
    for (const doc of docs) {
      const description = plain(doc.description);
      const title = highlight(doc.name, query);
      const excerpt = highlight(description, query);
      if (title || excerpt) {
        hits.documents.push({ kind: 'document', id: doc.id, document_id: doc.id, document_name: doc.name, title: title ?? { text: doc.name, highlights: [] }, excerpt });
      }
      for (const note of viewer.notes(doc.id)) {
        const noteTitle = highlight(note.title, query);
        const noteText = highlight(plain(note.description), query);
        if (noteTitle || noteText) {
          hits.notes.push({ kind: 'note', id: note.id, document_id: doc.id, document_name: doc.name, title: noteTitle ?? { text: note.title, highlights: [] }, excerpt: noteText });
        }
      }
      for (const c of viewer.data.comments) {
        const body = c.document_id === doc.id && viewer.seesComment(c) ? highlight(plain(c.body), query) : null;
        if (body) hits.comments.push({ kind: 'comment', id: c.id, document_id: doc.id, document_name: doc.name, title: null, excerpt: body });
      }
    }
    for (const tag of viewer.data.tags) {
      const title = highlight(tag.name, query);
      if (title) hits.tags.push({ kind: 'tag', id: tag.id, document_id: null, document_name: null, title, excerpt: null });
    }
    // Spec 79: a term found by its name, an alias or its definition, among the entries carrying the picked Tags.
    for (const entry of viewer.glossary()) {
      if (!tagIds.every((tagId) => entry.tag_ids.includes(tagId))) continue;
      const title = highlight(entry.term, query);
      const excerpt = highlight(plain(entry.definition), query);
      if (title || excerpt || entry.aliases.some((alias) => alias.toLowerCase().includes(query))) {
        hits.glossary.push({ kind: 'glossary', id: entry.id, document_id: null, document_name: null, title: title ?? { text: entry.term, highlights: [] }, excerpt });
      }
    }
  }
  const KINDS = { documents: 'document', notes: 'note', comments: 'comment', tags: 'tag', glossary: 'glossary' } as const;
  const group = (name: keyof typeof hits) => {
    const items = kind && kind !== KINDS[name] ? [] : hits[name];
    return { items: items.slice(0, limit), has_more: items.length > limit };
  };
  return { documents: group('documents'), notes: group('notes'), comments: group('comments'), tags: group('tags'), glossary: group('glossary') };
}

/** The Document as a map card or place carries it (`RawMapDocument`). */
function placeDocument(doc: DemoDocument) {
  return { id: doc.id, name: doc.name, subtitle: doc.subtitle, image: doc.image ? docImage(doc) : null, tag_ids: doc.tag_ids };
}

/**
 * A map as the maps list returns it: no content, the number of Documents
 * on it the viewer sees, and edit rights for the Master only.
 */
function mapSummary(map: Record<string, unknown>, viewer: Viewer) {
  const { groups: _groups, cards, arrows: _arrows, areas, pins, links: _links, background_url: _bg, ...summary } = map;
  type Placed = { document_id: string | null }[] | undefined;
  // Distinct Documents: one with several areas counts once (spec 77 Decision 8).
  const ids = [...((cards as Placed) ?? []), ...((areas as Placed) ?? []), ...((pins as Placed) ?? [])]
    .map((item) => item.document_id)
    .filter((id): id is string => Boolean(id && viewer.document(id)));
  return { ...summary, document_count: new Set(ids).size, can_edit: viewer.isMaster, can_manage: viewer.isMaster };
}

/** A free map's board as the viewer may see it: hidden cards and their arrows left out. */
function freeMapDetail(map: Record<string, unknown>, viewer: Viewer) {
  const cards = (map.cards as Record<string, unknown>[])
    .filter((card) => (viewer.isMaster || !card.master_only) && (!card.document_id || viewer.document(card.document_id as string)))
    .map((card): Record<string, unknown> => ({ ...card, document: card.document_id ? placeDocument(viewer.document(card.document_id as string)!) : null }));
  const cardIds = new Set(cards.map((card) => card.id as string));
  const arrows = (map.arrows as Record<string, unknown>[]).filter((arrow) => {
    const from = (arrow.from_end as { card_id: string }).card_id;
    const to = (arrow.to_end as { card_id: string }).card_id;
    return (viewer.isMaster || !arrow.master_only) && cardIds.has(from) && cardIds.has(to);
  });
  return { ...mapSummary(map, viewer), groups: map.groups, cards, arrows };
}

/** A geographic map's content (`.../geo`): hidden places and the links to them left out. */
function geoMapDetail(map: Record<string, unknown>, viewer: Viewer) {
  const keep = (item: Record<string, unknown>) =>
    (viewer.isMaster || !item.master_only) && (!item.document_id || Boolean(viewer.document(item.document_id as string)));
  const withDocument = (item: Record<string, unknown>): Record<string, unknown> => ({
    ...item,
    document: item.document_id ? placeDocument(viewer.document(item.document_id as string)!) : null,
  });
  const areas = (map.areas as Record<string, unknown>[]).filter(keep).map(withDocument);
  const pins = (map.pins as Record<string, unknown>[]).filter(keep).map(withDocument);
  const ids = new Set([...areas, ...pins].map((item) => item.id as string));
  const links = (map.links as Record<string, unknown>[]).filter((link) => {
    const ends = [link.from_end, link.to_end] as { area_id: string | null; pin_id: string | null }[];
    return (viewer.isMaster || !link.master_only) && ends.every((end) => ids.has((end.area_id ?? end.pin_id) as string));
  });
  // Spec 77b Decision 3: no meaning for a color only hidden areas use.
  const colorOf = (item: Record<string, unknown>) => item.color as string;
  const shownColors = new Set(areas.map(colorOf));
  const hidden = new Set((map.areas as Record<string, unknown>[]).map(colorOf).filter((color) => !shownColors.has(color)));
  const legend = Object.fromEntries(
    Object.entries(map.color_legend as Record<string, string>).filter(([color]) => !hidden.has(color)),
  );
  return {
    ...mapSummary(map, viewer),
    background_url: map.background_url,
    areas,
    pins,
    links,
    color_legend: legend,
    legend_preset: map.legend_preset ?? null,
  };
}

const MENTION = /#\[(?:\\.|[^\]\\])*\]\(doc:([0-9a-fA-F-]{36})\)/g;

/** The Documents a Document mentions, as the viewer sees them: its description and its Relational links (spec 41). */
function mentionedIds(viewer: Viewer, doc: DemoDocument): Set<string> {
  const texts = [doc.description, ...viewer.notes(doc.id).filter((note) => note.relational_link).map((note) => note.description)];
  const ids = texts.flatMap((text) => [...text.matchAll(MENTION)].map((match) => match[1]));
  return new Set(ids.filter((id) => id !== doc.id && viewer.document(id)));
}

/**
 * A Document's live mention map at depth 1 (spec 36): the Document in the
 * middle, the ones it mentions or that mention it around it. None when it is
 * tied to nothing the viewer sees.
 */
function mentionMap(viewer: Viewer, doc: DemoDocument) {
  const around = viewer.documents().filter((other) => other.id !== doc.id && (mentionedIds(viewer, doc).has(other.id) || mentionedIds(viewer, other).has(doc.id)));
  if (around.length === 0) return null;
  const all = [doc, ...around];
  const cardId = (index: number) => `${doc.id.slice(0, -4)}${String(9000 + index).slice(-4)}`;
  const cards = all.map((other, index) => {
    const angle = (2 * Math.PI * (index - 1)) / around.length;
    return {
      id: cardId(index),
      document_id: other.id,
      document: placeDocument(other),
      text: null,
      group_id: null,
      caption: null,
      image_id: null,
      size: index === 0 ? 'large' : 'normal',
      master_only: false,
      color: index === 0 ? 'gold' : 'default',
      struck: false,
      x: index === 0 ? 0 : Math.round(Math.cos(angle) * 420),
      y: index === 0 ? 0 : Math.round(Math.sin(angle) * 300),
    };
  });
  const arrows = all.flatMap((from, i) =>
    all
      .map((to, j) => ({ to, j }))
      .filter(({ to, j }) => (i === 0 || j === 0) && i !== j && mentionedIds(viewer, from).has(to.id))
      .map(({ j }) => ({
        id: `${cardId(i)}-${j}`,
        from_end: { card_id: cardId(i), group_id: null },
        to_end: { card_id: cardId(j), group_id: null },
        direction: 'forward',
        label: null,
        reverse_label: null,
        label_position: null,
        reverse_label_position: null,
        label_offset: null,
        reverse_label_offset: null,
        bend: null,
        color: 'default',
        master_only: false,
      })),
  );
  return {
    id: cardId(99),
    document_id: doc.id,
    depth: 1,
    created_by: MASTER_ID,
    updated_at: UPDATED_AT,
    can_manage: viewer.isMaster,
    cards,
    arrows,
    documents_left_out: 0,
  };
}


/** A page card of the Room's landing (spec 55): the Master has not named it, it has no blocks. */
function pageCard(kind: 'page_documents' | 'page_maps' | 'page_session_zero' | 'page_clocks', position: number) {
  return { id: `demo-${kind}`, kind, position, title: null, description: '', image_url: null, blocks: [], can_edit: false };
}

/** The sample poll as the viewer sees it: their own choices marked (spec 53). */
function viewerPoll(viewer: Viewer, poll: Record<string, unknown>, options: DemoData['sessionZero']['poll']['options']) {
  return { ...poll, my_option_ids: options.filter((option) => option.voters.includes(viewer.id)).map((option) => option.id) };
}

/** A Player's own rows of a list the Master reads whole, marked as theirs. */
function ownRows<T extends { user_id: string }>(viewer: Viewer, rows: T[]): (T & { mine: boolean })[] {
  return rows.filter((row) => row.user_id === viewer.id).map((row) => ({ ...row, mine: true }));
}

/**
 * The sample Questions step as the viewer reads it (ticket #476): the Master
 * every answer; a Player only their own, since the answers aren't revealed
 * (spec 47 Decision 10), and "Create my Document" until they have one.
 */
function viewerQuestions(viewer: Viewer, questions: DemoData['sessionZero']['questions']) {
  if (viewer.isMaster) return questions;
  const answers = ownRows(viewer, questions.answers);
  const documents = ownRows(viewer, questions.documents);
  return { ...questions, answers, documents, can_create: answers.length > 0 && documents.length === 0, creatable: 0 };
}

/** The sample DDI step as the viewer reads it: a Player gets only their own acceptance (spec 47 Decision 8). */
function viewerDdi(viewer: Viewer, ddi: DemoData['sessionZero']['ddi']) {
  if (viewer.isMaster) return ddi;
  const acceptances = ownRows(viewer, ddi.acceptances);
  return { ...ddi, acceptances, can_accept: acceptances.length === 0 };
}

/** `GET .../session-zero`: the sample Session 0, already played; every write is refused. */
function sessionZero(viewer: Viewer) {
  const sample = viewer.data.sessionZero;
  const modules = sample.modules.map((module) => {
    if (module.polls) {
      return { ...module, polls: (module.polls as Record<string, unknown>[]).map((poll) => viewerPoll(viewer, poll, sample.poll.options)) };
    }
    if (module.questions) return { ...module, questions: viewerQuestions(viewer, sample.questions) };
    if (module.ddi) return { ...module, ddi: viewerDdi(viewer, sample.ddi) };
    return module;
  });
  return {
    started: true,
    revision: 1,
    can_manage: viewer.isMaster,
    rounds: sample.rounds,
    round_id: sample.roundId,
    modules,
    current_module_id: sample.currentModuleId,
    hidden_modules: 0,
    lines_veils: sample.linesVeils,
    timer: null,
  };
}

/** `GET .../session-zero/overview`: the landing's Session 0 blocks. */
function sessionZeroOverview(viewer: Viewer) {
  const sample = viewer.data.sessionZero;
  const page = sessionZero(viewer);
  return {
    started: true,
    rounds: sample.rounds.map((round) => ({
      ...round,
      steps: page.modules.map((module) => ({
        id: module.id,
        kind: module.kind,
        position: module.position,
        cards: (module.columns as { cards: unknown[] }[]).reduce((total, col) => total + col.cards.length, 0),
        ...(module.polls ? { polls: module.polls } : {}),
      })),
    })),
    lines_veils: sample.overviewLinesVeils,
  };
}

/**
 * `GET .../bookmarks` (ticket #450): the viewer's own groups and the
 * bookmarks whose Document or map (#467) they see, in display order (spotlight group,
 * groups, no group); the hidden ones are left out and never counted (AC12).
 * The visitor is the Master, so a Player viewer is a preview as that Player:
 * empty, as the API answers under `X-View-As` (bookmarks are private).
 */
function bookmarkList(viewer: Viewer) {
  if (!viewer.isMaster) return { groups: [], bookmarks: [] };
  const groups = viewer.data.bookmarkGroups.filter((group) => group.user_id === viewer.id);
  const sees = (bookmark: DemoBookmark) =>
    bookmark.document_id ? Boolean(viewer.document(bookmark.document_id)) : Boolean(viewer.map(bookmark.map_id!));
  const mine = viewer.data.bookmarks.filter((bookmark) => bookmark.user_id === viewer.id && sees(bookmark));
  const ordered = [
    ...mine.filter((bookmark) => bookmark.spotlight),
    ...groups.flatMap((group) => mine.filter((bookmark) => bookmark.group_id === group.id)),
    ...mine.filter((bookmark) => !bookmark.spotlight && bookmark.group_id === null),
  ];
  return {
    groups: groups.map((group) => ({ id: group.id, name: group.name })),
    bookmarks: ordered.map((bookmark) => {
      const place = { id: bookmark.id, group_id: bookmark.group_id, in_spotlight: bookmark.spotlight };
      if (!bookmark.document_id) {
        const map = viewer.map(bookmark.map_id!)!;
        return { ...place, document_id: null, map_id: map.id, map_kind: map.kind, is_new: false, name: map.name, subtitle: null, tag_ids: [], image_url: null };
      }
      const doc = viewer.document(bookmark.document_id)!;
      return {
        id: bookmark.id,
        document_id: doc.id,
        group_id: bookmark.group_id,
        in_spotlight: bookmark.spotlight,
        is_new: bookmark.is_new,
        name: doc.name,
        subtitle: doc.subtitle,
        tag_ids: doc.tag_ids,
        image_url: doc.image,
      };
    }),
  };
}

/**
 * `GET .../documents/{id}/spotlight` and `.../maps/{id}/spotlight` (#467):
 * the Players and whether each sees the Document or map now (AC15).
 */
function spotlightPlayers(data: DemoData, sees: (player: Viewer) => boolean) {
  return {
    players: data.members
      .filter((member) => member.role === 'player')
      .map((member) => ({ user_id: member.user_id, sees_document: sees(new Viewer(member.user_id, data)) })),
  };
}

type Answer = { status: number; body: unknown };

/**
 * `GET .../name-generator` (ticket #494, AC10): six names from the fixed sample, picked
 * at random so "More names" gives a new batch; an unknown culture or gender is the
 * API's 422. Nothing reaches the backend.
 */
function generatedNames(params: URLSearchParams): Answer {
  const culture = nameCulture(params.get('culture') ?? '');
  const gender = params.get('gender') ?? 'any';
  if (!culture || !['any', 'female', 'male'].includes(gender)) return { status: 422, body: { detail: 'Unprocessable' } };
  const entry = DEMO_NAMES[culture.id];
  const sample = params.get('latin') === 'false' && entry.original ? entry.original : entry.names;
  const full = params.get('full') !== 'false';
  const female = full ? sample.fullFemale : sample.female;
  const male = full ? sample.fullMale : sample.male;
  const pool = [...new Set(gender === 'female' ? female : gender === 'male' ? male : [...female, ...male])];
  const names = pool
    .map((name) => ({ name, order: Math.random() }))
    .sort((a, b) => a.order - b.order)
    .slice(0, 6)
    .map(({ name }) => name);
  return { status: 200, body: { names } };
}

const NOT_FOUND: Answer = { status: 404, body: { detail: 'Not found' } };

/** Only the Master spotlights (AC6): a Player's preview gets the API's 403. */
const FORBIDDEN: Answer = { status: 403, body: { detail: 'Forbidden' } };

/** Routes a GET to the sample Room's answer; an unknown route is 404, as on the API. */
function answer(path: string, viewer: Viewer): Answer {
  const url = new URL(path, 'http://demo');
  const parts = url.pathname.split('/').filter(Boolean);
  const data = viewer.data;
  const ok = (body: unknown): Answer => ({ status: 200, body });
  const me = data.members.find((member) => member.user_id === MASTER_ID)!;

  switch (url.pathname) {
    case '/rooms':
      return ok([{ room: data.room, role: 'master', is_admin: true }]);
    case '/account':
      return ok({ user_id: me.user_id, email: me.email, display_name: me.display_name, pronouns: null, bio: null, avatar_url: null });
    case '/account/friend-code':
      return ok({ code: 'DEMO', created_at: READ_AT });
    case '/friends':
      return ok({ friends: [], incoming: [], outgoing: [] });
    case '/invitations/mine':
    case '/reveals/mine':
      return ok([]);
  }
  if (parts[0] !== 'rooms' || parts[1] !== DEMO_ROOM_ID) return NOT_FOUND;
  const rest = parts.slice(2);
  const [section, id, sub, subId] = rest;

  if (rest.length === 0) return ok(data.room);
  switch (section) {
    case 'members':
      return rest.length === 1 ? ok(data.members) : NOT_FOUND;
    case 'bookmarks':
      return rest.length === 1 ? ok(bookmarkList(viewer)) : NOT_FOUND;
    case 'tags':
      if (rest.length === 1) return ok(data.tags);
      if (id === 'main' && rest.length === 2) {
        return ok(
          data.tags
            .filter((tag) => tag.main_position !== null)
            .sort((a, b) => a.main_position! - b.main_position!)
            .map((tag) => ({ tag_ids: [tag.id] })),
        );
      }
      if (sub === 'backlinks') return ok([]);
      return NOT_FOUND;
    case 'characters':
      return ok(
        viewer
          .documents()
          // The Master may write as any Document (D-24), a Player as theirs.
          .filter((doc) => viewer.isMaster || doc.played_by === viewer.id)
          .map((doc) => ({
            document_id: doc.id,
            name: doc.name,
            image_url: doc.image,
            subtitle: doc.subtitle,
            tag_ids: doc.tag_ids,
            played_by: doc.played_by,
            visibility: doc.visibility,
          })),
      );
    case 'search':
      return ok(search(viewer, url.searchParams));
    case 'audit-log':
      return ok({ entries: [], next_before: null });
    case 'exports':
    case 'mention-suggestions':
      return ok(section === 'exports' ? [] : { sources: [] });
    case 'sections':
      // The sample Room's landing (specs 55, 60, 61, 64): the three page cards every
      // Room starts with, the custom Sections, the Clocks Section and the Clocks card.
      return rest.length === 1
        ? ok([
            ...(['page_documents', 'page_maps', 'page_session_zero'] as const).map((kind, position) => pageCard(kind, position)),
            ...[...data.sections, data.clockSection].map((section) => ({ ...section, can_edit: false })),
            pageCard('page_clocks', 7),
          ])
        : NOT_FOUND;
    case 'clocks': {
      // Every sample clock is seen by the whole Room; under "Solo il Master" only the Master marks them.
      const rights = { can_manage: viewer.isMaster, can_mark: viewer.isMaster, can_unmark: viewer.isMaster };
      const shown = data.clocks.map((clock) => ({
        ...clock,
        consequence: viewer.isMaster ? clock.consequence : null,
        ...rights,
      }));
      if (rest.length === 1) return ok(shown);
      const one = shown.find((clock) => clock.id === id);
      if (!one) return NOT_FOUND;
      if (rest.length === 2) return ok(one);
      return sub === 'history' && rest.length === 3 ? ok({ entries: [], next_before: null }) : NOT_FOUND;
    }
    case 'clock-rules':
      return rest.length === 1 ? ok(data.clockRules) : NOT_FOUND;
    case 'clock-groups':
      return rest.length === 1 ? ok(data.clockGroups) : NOT_FOUND;
    case 'glossary':
      // Only the list is read (spec 79); creating, editing and deleting are refused like every write.
      return rest.length === 1 ? ok(rawGlossary(viewer)) : NOT_FOUND;
    case 'name-generator':
      return rest.length === 1 ? generatedNames(url.searchParams) : NOT_FOUND;
    case 'map-legend-presets':
      // The sample Room has no presets (spec 68).
      return rest.length === 1 ? ok([]) : NOT_FOUND;
    case 'session-zero':
      if (id === 'overview' && rest.length === 2) return ok(sessionZeroOverview(viewer));
      return rest.length === 1 ? ok(sessionZero(viewer)) : NOT_FOUND;
    case 'maps': {
      if (rest.length === 1) return ok(data.maps.map((map) => mapSummary(map, viewer)));
      const map = data.maps.find((candidate) => candidate.id === id);
      if (!map) return NOT_FOUND;
      if (rest.length === 2) {
        // A geographic map's content is read from `.../geo` (spec 38).
        return ok(map.kind === 'free' ? freeMapDetail(map, viewer) : { ...mapSummary(map, viewer), groups: [], cards: [], arrows: [] });
      }
      if (sub === 'geo' && rest.length === 3 && map.kind === 'geographic') return ok(geoMapDetail(map, viewer));
      if (sub === 'spotlight' && rest.length === 3) {
        return viewer.isMaster ? ok(spotlightPlayers(data, (player) => player.seesMap(map))) : FORBIDDEN;
      }
      return NOT_FOUND;
    }
    case 'documents': {
      if (rest.length === 1) return ok(viewer.documents().map((doc) => rawDocument(viewer, doc, false)));
      const doc = viewer.document(id);
      if (!doc) return NOT_FOUND;
      if (rest.length === 2) return ok(rawDocument(viewer, doc, true));
      switch (sub) {
        case 'comments':
          return rest.length === 3 ? ok(rawComments(viewer, doc.id)) : NOT_FOUND;
        case 'backlinks':
          return ok(backlinks(viewer, doc.id));
        case 'versions': {
          const versions = viewer.isMaster ? (data.versions[doc.id] ?? []) : [];
          if (!subId) return ok(versions.map(({ subtitle: _s, description: _d, notes: _n, ...summary }) => summary));
          const one = versions.find((version) => version.id === subId);
          return one ? ok(one) : NOT_FOUND;
        }
        case 'mention-suggestions':
          return ok({ sources: [] });
        case 'mention-map':
          // `null` for a Document without one, as the API answers.
          return rest.length === 3 ? ok(mentionMap(viewer, doc)) : NOT_FOUND;
        case 'spotlight':
          if (rest.length !== 3) return NOT_FOUND;
          return viewer.isMaster ? ok(spotlightPlayers(data, (player) => player.seesDocument(doc))) : FORBIDDEN;
        case 'linked-map':
          // No linked map is part of the sample Room.
          return rest.length === 3 ? ok(null) : NOT_FOUND;
        default:
          // No file is part of the sample Room.
          return NOT_FOUND;
      }
    }
  }
  return NOT_FOUND;
}

/**
 * Answers one request of `apiClient` while the Demo is on. `viewAs` is the
 * member the visitor previews (spec 22b), else the visitor, the Master.
 */
export function demoFetch(path: string, method: string, viewAs: string | null): Response {
  const viewer = new Viewer(viewAs ?? MASTER_ID, demoData(currentLanguage()));
  let result: Answer;
  if (method === 'GET') {
    result = answer(path, viewer);
  } else if (method === 'POST' && /^\/rooms\/[^/]+\/documents\/[^/]+\/read$/.test(path)) {
    // Opening a Document records the visit (spec 19b): answered, nothing stored.
    result = {
      status: 200,
      body: { last_read_at: READ_AT, previous_read_at: READ_AT, revealed: { document: false, note_ids: [], comment_ids: [] } },
    };
  } else {
    result = { status: 403, body: { detail: i18n.t('demo.readOnly') } };
  }
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json' },
  });
}
