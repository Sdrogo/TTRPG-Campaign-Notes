# 88 - Document comments and "Post as" picker

Status: **built** (2026-12-08, PR #431; product owner answered Q1-Q4 the same day).

Mockups: `/mnt/project-files/document-comments-88/index.html` (project
files), screens 0-6 on desktop and phone, PNGs `desk-*.png` / `phone-*.png`,
today's look in `oggi-desk.png` / `oggi-phone.png`.

## Goals

- Product owner's request (2026-12-08): "nella sezione commenti vorrei
  ripensare come selezionare quale NPC usare, principalmente solo per il
  master che si trova liste lunghissime di Documenti tra cui scegliere.
  Molto spazio viene sprecata in modalità desktop per il messaggio in se,
  che spesso non è necessaria, mentre scegliamo chi manda il messaggio da
  una lista senza modo di cercare, non ordinata e senza anteprima
  dell'immagine. [...] Anche la sezione commenti di suo andrebbe un po'
  rivista in come viene presentata al momento."
- A Master with hundreds of Documents finds the NPC to speak as in a few
  keystrokes, and sees its picture before choosing (D-24).
- The composer takes one line until something is written.
- The Thread reads as a conversation, not as a list of buttons.

## Today

- `CommentComposer.tsx`: a two-row `MentionTextarea` across the whole card,
  then a row with "Post as" (a plain Mantine `Select`, 200px, names only),
  `VisibilitySelect` (240px), image buttons and "Pubblica": about 110px tall
  even when empty.
- "Post as" data: `GET /rooms/{id}/characters/mine` returns `document_id`,
  `name`, `image_url`; for the Master every Document of the Room they see,
  sorted by `casefold()` name. No search, no grouping, no picture in the list.
- `CommentItem.tsx`: each Comment in a bordered box, then up to nine text
  actions (Rispondi, Ascolta, Modifica, Fissa, Segna come risolto,
  Promuovi, Rivela, Elimina) that wrap onto three lines on a phone.
- `CommentToolbar.tsx`: search, sort, authors, visibility and "Nascondi
  eliminati" always shown once there is a Comment.

## Proposal

### 88_1 - "Post as" picker (`PostAsPicker`)

1. The composer's left end is a round chip with the speaker's picture and
   name (initials for yourself) and a caret. It opens:
   - desktop: a popover (about 720px) with a list on the left and a
     **preview pane** on the right (large image, name, subtitle, Tags);
   - phone: a bottom sheet (about 86% of the height), no preview pane,
     48px thumbnails.
2. Search field focused on open; matches name and subtitle, case and accents
   ignored; names that start with the text come first; the matched part is
   highlighted. `Enter` picks the highlighted row, arrows move, `Esc` closes.
3. Filter chips: "Tutti" plus the Room's **Main Tags** with their counts;
   one at a time.
4. Without a search the list has sections: **you**, **Recent** (last 5 used
   in this Room, on this device, next to the existing last "Post as"),
   **Mentioned in this Document** (the Document itself, if it can be a
   speaker, and the Documents its description and Notes mention), then
   **All, A-Z** (`localeCompare` with the UI language, accents ignored).
   With a search there is one flat list.
5. Each row: square 40px thumbnail (48px on a phone; first letter when there
   is no image), name, subtitle, first Main Tag as a square badge, "Solo
   Master" badge when the Document is Master only, "Giocato da <name>" for a
   Character with a player.
6. When the chosen Document is not visible to the Players, the preview pane
   warns that they will see the Comment as written by its real author
   (D-25 / VR-13, unchanged).
7. Under 8 entries (a Player with one or two Characters) the same component
   shows a small menu without search or chips. No entries: no chip, as today.
8. Thumbnails load lazily (`loading="lazy"`), only for rows on screen.

Backend: `CharacterResponse` gains `subtitle`, `tag_ids` (Main Tags only),
`played_by` and `visibility`, read from data `list_my_characters` already
loads. No migration.

### 88_2 - Compact composer

1. Empty: one line with the speaker chip, the text field (placeholder on one
   line, ellipsis on a phone), image buttons, a compact visibility button
   ("Stanza ▾", same levels and Selective member picker as today) and
   "Pubblica" (icon only on a phone).
2. On focus or text: the field grows up to 12 lines; the tools move to a
   bar under the text. On a phone the chip sits on its own row above the
   text. `Ctrl/Cmd+Enter` posts, as today.
3. Replies use the same composer under the Comment they answer, with
   "Risposta a <name>" and "Annulla".

### 88_3 - Thread layout

1. Heading: "Commenti", count, "N nuovi" badge; on the right search, sort
   and a "Filtri" button (authors, visibility, hide deleted) showing how many
   filters are on. On a phone: search and Filtri; sort moves into Filtri.
2. No box around each Comment: avatar, name line (name, "scritto da" for a
   Character, time, square badges), text capped at about 78 characters per
   line. A Character's picture is square, a person's avatar round.
3. Under the text: reactions, "Rispondi" and a labelled **"⋯ Azioni"** menu
   grouped like ticket 84's (Leggi: Ascolta, Copia link al commento ·
   Organizza: Fissa, Segna come risolto · Master: Promuovi..., Rivela ·
   Modifica, Elimina). Only what the viewer may do. A bottom sheet on a
   phone.
4. "Copia link al commento" is new: copies the `#comment-<id>` URL that
   search and "Mentioned in" already use.
5. Pinned Comments under "Fissati", the rest under "Tutti"; a resolved branch
   stays folded as one line (who resolved it, how many replies, "Apri").
6. New and glowing Comments keep the accent bar on the left.

## Decisions (product owner, 2026-12-08)

- D1 (was Q1): "Mentioned in this Document" stays as proposed: the Document
  itself and the Documents it mentions, no backlinks.
- D2 (was Q2): the composer stays at the bottom and grows as you write, so
  long Comments stay readable while being written.
- D3 (was Q3): recent speakers per device (localStorage), no migration.
- D4 (was Q4): the Master keeps every Document (D-24); the Main Tag chips
  narrow it.

## As built (2026-12-08, PR #431)

All three units built on PR #431, no migration.

- **88_1 backend**: `CharacterResponse` gained `subtitle`, `tag_ids` (one
  query for the whole list), `played_by` and `visibility`. Every tag id is
  sent; the frontend keeps only the Main Tags it knows. The Demo backend
  answers the same way (the Master gets every Document).
- **88_1 picker** (`components/comments/PostAsPicker.tsx`, `lib/postAs.ts`):
  under 8 entries (you included) a small listbox (arrows + Enter); from 8 a
  popover 720px wide with search (name ranks before subtitle, accents
  ignored, the match highlighted with `<mark>`), Main Tag chips with counts
  (a Main Tag nobody carries is hidden), groups you / Recenti / Citati in
  questo Documento / Tutti A-Z, a preview pane and the keyboard hint. On a
  phone a bottom `Drawer` (86% high for the large list) without preview.
  Recent speakers: `postAsRecent:<roomId>` in localStorage, at most 5.
  "Citati" = the Document plus the Documents its description and Notes
  mention (read with `useDocument`, only when the list is large).
- **88_2 composer**: one line (picker chip, text, image/link icons, compact
  visibility "Stanza/Privato/...", Pubblica); it expands as soon as there is
  text, an image, Selective visibility or it is a reply/edit, and the text
  grows up to 12 rows (D2). The old "Post as" `Select` and the composer's
  avatar column are gone. `VisibilitySelect` got a `compact` prop (short
  level in the field, long wording in the options).
- **88_3 thread**: no bubble (`.comment-item`, hover tint, text max 78ch);
  heading with count, "Nuovi: N" badge and the toolbar (search, sort,
  "Filtri" popover with a count of active filters; on a phone sort moves
  into Filtri). Reactions, "Rispondi" and a compact `ActionsMenu` ("Azioni",
  new `compact` prop; label hidden on a phone) grouped Leggi / Organizza /
  Master / change. Delete confirms in a centered modal. Pinned Comments keep
  their "Commenti fissati" section; the rest is headed "Tutti i commenti".

Deviations from the proposal:

- The Actions menu is a normal dropdown on a phone too, not a bottom sheet.
- A resolved branch keeps today's collapse (badge + "Mostra N risposte")
  instead of the one-line summary of point 5.
- New/glowing Comments keep the existing "Nuovo" badge and glow animation;
  no separate accent bar.

Screenshots after the build: `/mnt/project-files/document-comments-88/dopo/`.

## Tests

- Frontend: picker search/ranking/highlight, chips, sections, keyboard,
  small-menu threshold, warning for hidden Documents, compact composer
  states, Actions menu per role, copy link; 100% on new code.
- Backend: the new `CharacterResponse` fields for Master and Player, Main
  Tags only, nothing leaked for Documents the viewer can't see.

## Coordination

Ticket 86/87 (draft PR #430) change `DocumentView`; this ticket only touches
`components/comments/` and `/characters/mine`, so the two should not
conflict.
