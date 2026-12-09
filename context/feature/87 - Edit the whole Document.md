# 87 - Edit the whole Document

## Goals

- Product owner's request (2026-12-08): "Vorrei anche cambiare il modo in cui
  si modifica il Documento. al momento la modalità edit cambia solo alcuni
  elementi e tiene fuori le note. l'ordinamento delle note è manuale con dei
  pulsantini e ogni nota si può editare solo individualmente. Vorrei che ogni
  nota possa essere modificata in modalità edit del Document, e che la
  disposizione possa essere cambiata tramite drag and drop".
- Today: "Modifica" turns the name, subtitle, description, visibility and
  Tags into a form; the Notes stay as they are below it. Each Note has its
  own "⋮" with Edit (a form in place of that Note), Move up / Move down
  (one step per click, one request each) and Delete.
- Who: the Document's Owners and the Master, who already edit, reorder and
  delete every Note they see (`_ensure_manager` in `api/notes.py`). A Player
  who is not an Owner sees no edit mode, as today.
- Mockup (2026-12-08): project files `document-edit-87/` (`index.html`,
  `desk-modifica.png`, `phone-modifica.png`, `desk-conflitto.png`,
  `phone-conflitto.png`).
- Companion of ticket 86 (Document columns): in edit mode the columns are
  off, so the form reads top to bottom.
- **Status: BUILT 2026-12-09** (mockup approved with "Sì, parti" on
  2026-12-09; no migration). Differences from the proposal in "As built".

## Decisions

1. **One edit mode for the whole Document.** "Modifica" opens a single form:
   name, subtitle, description, visibility, Tags (as today), then **every
   Note as an editable card** (title, text, visibility, Relational link),
   then "+ Aggiungi Nota". Each Note's text uses the same `MarkdownEditor`
   as the description: the same quick Markdown buttons, the help, Scrivi /
   Anteprima and mentions (product owner, 2026-12-08: the first mockup left
   the buttons out of the Notes). One
   "Salva modifiche" and one "Annulla" for everything, kept in view at the
   bottom of the screen (sticky bar) since the form gets long.
2. **Drag and drop to reorder**: each Note card has a grip on its left
   (`@dnd-kit/sortable`, already used by the Room home's Sections); the
   keyboard works too (focus the grip, Space, arrows, Space). The order is
   saved with the rest. The "Sposta su/giù" items leave the Note menu.
3. **Delete inside the form**: a trash icon on each Note card marks it as
   removed (struck through, "Annulla" to keep it); it is deleted only on
   save. A new Note added in the form is created on save too.
4. **One save, all or nothing**: a new endpoint
   `PUT /rooms/{room}/documents/{id}/full` takes the Document's fields and
   the Notes (changed, new with a temporary id, deleted, and the final
   order) and applies them in one transaction with one history revision; if
   anything fails nothing changes and the form stays open with the error.
   Mentions, the glossary, realtime events and Reveal bookkeeping run as
   they do for each single change today.
5. **Concurrent edits**: today the last save wins, for the Document and for
   each Note. With one big form open longer, proposed: the form sends the
   history revision it started from, and if someone else saved meanwhile the
   save is refused (409) and the form says so, keeping the text typed, like
   a stale map save (Q6).
6. **Outside edit mode** the Notes read as today; their "⋮" keeps Reveal,
   read aloud and the copy link. Quick edit of a single Note from its "⋮"
   goes away (Q2).
7. **Hidden Notes**: a Note this Owner cannot see (another Player's
   Player-only Note seen only by the Master) keeps its slot, as the order
   endpoint does today (`plan_note_order`).

## Answers (product owner, 2026-12-08)

- Q1. "possiamo salvare tutto in queue con retry per evitare di perdere una
  parte. il motivo che me lo fa dire è per la history del document".
  Finding: the history already merges saves by the same person within 10
  minutes into one revision (`MERGE_WINDOW` in `domain/versions.py`), so a
  queue of today's requests would also leave one revision. What a queue
  cannot avoid is a partial save when a request is refused (a Note deleted
  meanwhile, a lost permission) or the tab closes half-way. Proposed again:
  one all-or-nothing request (Decision 4), which the form **retries by
  itself** on a network error, keeping the form open. **Chosen by the
  product owner (decision card, 2026-12-08): "Un salvataggio unico con
  retry".**
- Q2. Single-Note edit leaves the "⋮": yes.
- Q3. Drag and drop only in edit mode: yes.
- Q4. Phone: the same form with the grip: yes.
- Q5. Mockup first: yes.
- Q6. Refuse a stale save: yes, "ma rendiamolo chiaro nella UI, con un popup
  o qualcosa di simile". So a **dialog**, not an inline message: "Nel
  frattempo qualcuno ha salvato questo Documento", what changed (who and
  when), and three choices: "Copia il mio testo" (puts the form's text on
  the clipboard as Markdown), "Ricarica e riapplica" (reloads the Document
  and puts the user's edits back on top, field by field, where the other
  save did not touch the same field), "Annulla". The form stays open
  behind it.

## As built (2026-12-09)

- **Stale check by fingerprint, not by revision** (Decision 5): the
  history merges saves by the same editor within 10 minutes, so a revision
  id doesn't move on every save. The Document response carries
  `edit_token` (Owners and the Master only), a sha256 of what the editor
  sees: fields, Tags, grants, and the visible Notes in order with their
  grants and Relational link flag. A change to a Note hidden from the
  editor is not a conflict (they can neither see nor touch it) and the
  token reveals nothing about it.
- **Endpoint** `PUT /rooms/{room}/documents/{id}/full` (Decision 4): new
  Notes have no id rather than a temporary one; a visible Note missing from
  the list is deleted. Deletions run before creations, so the 50-Note cap
  counts after them. Each existing Note is only written in the fields that
  changed (an untouched one is not rewritten or audited). One revision, one
  realtime push. 422 `errors.note.invalidList` for a Note named twice or one
  the editor doesn't see.
- **Retry**: the form's save retries by itself 3 times (1, 2, 4 s) on a
  network error only, never on a refusal; the bar says "Connessione persa,
  nuovo tentativo…" meanwhile. After the last failure the error shows and
  the form stays open. A 409 that comes on a retry may be the first
  attempt's own save whose answer was lost: the form reloads the Document
  and, if it already holds exactly what the form would save, closes as
  saved instead of showing the dialog (review on PR #436).
- **Conflict dialog** (Q6): "Qualcuno ha salvato nel frattempo", with who
  and when from the latest history entry, what each side changed, and
  "Torna al modulo", "Copia il mio testo" (Markdown: `# name`, subtitle,
  description, `## Note` sections) and "Ricarica e riapplica". Reapply is
  field by field against the state the form opened on: a field only you
  changed keeps yours, one both changed keeps the other save's value and is
  listed in a yellow alert with "Copia il mio testo" for your version; Notes
  match by id, yours marked deleted are deleted unless the other save
  changed them, your new Notes go last, your order wins when the other save
  kept its order. The token is refreshed, so the next save goes through.
- **Outside edit mode** "Aggiungi Nota" stays under the Notes and the "⋮"
  keeps Delete (with its confirmation) and Reveal; only Edit and Move
  up/down left it. The frontend no longer calls the single Note PATCH and
  order routes; they stay for other clients.
- **Demo**: the sample Documents carry an edit token, so the form opens;
  saving is refused like every write in the Demo.

## Units

- 87_1 Backend: the `full` endpoint, its schema, one transaction and one
  revision, 409 on a stale revision; tests (permissions, partial failure
  rolls back, hidden Notes keep their slot, mentions and events).
- 87_2 Frontend: `DocumentEditForm` with the Note cards, `Sortable` list,
  marked deletions, sticky save bar, conflict message; the Note "⋮" without
  Move/Edit; tests at 100%.
- 87_3 Docs: `architecture.md` (API), `ui-context.md` (Document page),
  progress tracker; new strings in 12 languages.

## Not in scope

- Comments, attachments (PDFs) and images: they keep their own controls.
- Creating a Document (the create dialog stays as it is).

## Tests

- Backend: an Owner saves fields + an edited, a new and a deleted Note and
  a new order in one call, one revision; a Player who is not an Owner gets
  403; a stale revision gets 409 and changes nothing; an invalid Note in the
  batch rolls everything back.
- Frontend: edit mode lists every Note as a card; dragging (and the
  keyboard) reorders; delete marks and can be undone; save sends one
  request and closes the form; a 409 keeps the form open with the message;
  Annulla discards everything.
