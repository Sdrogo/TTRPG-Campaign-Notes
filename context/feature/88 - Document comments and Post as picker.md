# 88 - Document comments and "Post as" picker

Status: **proposal, mockups in review** (2026-12-08). No code until the
product owner confirms the mockups and the open questions.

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

## Open questions

- Q1: should "Mentioned in this Document" also include the Documents that
  mention this one (backlinks), or only the ones it mentions?
- Q2: keep the composer at the bottom (today) or move it above the list?
  Proposal: bottom, as in a chat.
- Q3: recent speakers per device (localStorage, like today's last choice) or
  per account (needs a column)? Proposal: per device.
- Q4: should the Master's list hide Documents that are places/events?
  Proposal: no, keep all (D-24 says any Document), the Main Tag chips cover it.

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
