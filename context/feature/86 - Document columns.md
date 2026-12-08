# 86 - Document columns

## Goals

- Product owner's request (2026-12-08): "vorrei che le pagine dei Documents
  Details possano essere settati, attraverso preferenze dell'utente dal
  proprio profilo, per dividersi in colonne. Attualmente rende difficile la
  lettura su schermi grandi. Dovremmo praticamente creare una sorta di logica
  analoga a quella dei pdf per impilare il testo e le note in modo
  equilibrato nella card."
- Today, from `lg` (75em), the images and the info panel float on the right
  at 45% of the width, and the text wraps around them. Once past the float,
  the description and the Notes take the whole width: on a 2560px screen a
  line runs past 300 characters, far over the 60-90 that read comfortably.
- Mockup: a throwaway prototype on the Demo (Hoshino Mirai with four long
  test Notes), before and after at 2560px and 1600px, in the project files
  `document-columns-86/` (`*-oggi.png` today, `*-colonne.png` with the
  columns; `prototype.diff` and `prototype-split.js`, not merged).
- **Status: built 2026-12-08 (see "As built"); layout set by the product
  owner on 2026-12-08 (Decision 3), Q1-Q4 answered. Earlier, rejected
  mockups: `v1/` (right column), `v2/` (media band on top), `v3/` (columns
  only past the float: "mezza nota è rimasta sotto il blocco immagine"); then split only between whole Notes, unbalanced.**

## Decisions (confirmed 2026-12-08)

1. **A per-account preference** "Layout dei Documenti" on the Account page,
   next to the color palette (spec 78): **Due colonne** (the default,
   product owner's answer to Q2) or **Una colonna** (the layout before this
   ticket). Stored on `users` like the palette (`users.document_layout`:
   `single` for one column, null for the default two columns), so it
   follows the user to every device: one small migration, no data change.
2. **Where it applies**: the Document page only, when the Document is wide
   enough for two columns of text (its own width, measured on the
   Document, at least 2 x 30em plus the gap, ~1000px). **The split pane
   always keeps one column** (product owner, 2026-12-08: "in modalità
   splitscreen resta ad una colonna sola"), and so do phones and tablets.
3. **The layout with the preference on** (product owner, 2026-12-08: "la
   divisione della colonna deve partire dall'inizio e comprendere anche
   l'immagine"; "non devono per forza essere al 100 percento
   simmetriche"): **two columns from the top**.
   - **Left column**: Tags, description, then the first Notes.
   - **Right column**: the images, the mention map or linked map and the
     info panel at the top (as today's float, but as wide as the column),
     then the remaining Notes.
   - A thin rule between the columns; "Aggiungi Nota" under both.
   - **The columns are balanced** (product owner, 2026-12-08: "il
     paragrafo La maledizione dovrebbe essere mostrato mezzo su una colonna
     e mezza sull'altra"): the split falls at the paragraph boundary that
     makes the two columns closest in height (the right column counts the
     images and the panel), also inside a Note. The rest of a split Note
     opens the right column, under the images, with its title repeated in
     muted italics, "La maledizione (continua)". The columns may still end
     at different heights, since a paragraph is never cut. The description
     always stays at the top left.
   - **Justified text** (product owner, 2026-12-08: "userei anche la
     disposizione giustificata del testo"): descriptions and Notes in the
     columns are `text-align: justify` with `hyphens: auto` (the browser
     hyphenates in the UI language, already set on `<html lang>`), so the
     narrower columns don't open gaps between words. Headings, lists'
     bullets and the info panel stay left-aligned.
   - **Reading only**: in edit mode (ticket 87's form) the page is one
     column, as today.
   - How: `DocumentView` measures the heights (description, each Note, the
     media block; again on resize and when images load, `ResizeObserver`)
     and renders the Notes in two lists. Reading order stays left then
     right, so read aloud and the PDF are unchanged.
4. **Stacking rules**: a break falls only between paragraphs, list items
   or blocks, never inside one; a Note's title never ends the left column
   (break before the Note instead).
5. **Unchanged**: the heading, Tags, "Mentioned in" and the Comments stay
   full width under the columns; editing a Document or a Note (forms)
   switches the columns off while the form is open; read aloud, mentions,
   the glossary highlights and anchors (`#note-…`) work as today.

## Answers (product owner, 2026-12-08)

- Q1: per account (decision card).
- Q2: **two columns on by default** ("Colonne attive di default"): the
  stored value is `single` for one column, null for the default.
- Q3: two columns, balanced by paragraph.
- Q4: as proposed: a text no taller than the images stays whole on the left.

## Units

- 86_1 Backend: `users.document_layout` (migration), profile read and
  update, tests.
- 86_2 Frontend: the Account page section, the layout in `DocumentView`
  (measuring heights, the two Note lists, CSS from Decisions
  3-4), never in the split pane, editing switches it off; tests at 100%.
- 86_3 Docs: `ui-context.md` (Document page), `architecture.md` if the
  profile model changes, progress tracker; all strings in 12 languages.

## Not in scope

- The PDF itself, the Documents list, Section blocks and the map pages.
- Per-Document or per-Room layouts.

## Tests

- Profile: the preference saves, reads back, and null is the default two columns.
- Document page: with the preference on and a wide Document, the media
  block heads the right column and the text splits at the most even
  paragraph boundary, a split Note continuing with "(continua)"; with a short text (Q4), a narrow Document, the split pane,
  editing, or the preference off, nothing changes.
- The split function, on its own: boundaries, ties, no Notes, one Note.

## As built (2026-12-08)

- Backend: `users.document_layout` (migration `a6d3f8c2e5b1`, after
  `b8e2d5f1a3c7`), `DOCUMENT_LAYOUTS = {"single"}`, 422 for anything else,
  in `GET`/`PATCH /account` and the GDPR export.
- Frontend: `DocumentLayoutSection` on the Account page;
  `useDocumentColumns` + `lib/documentColumns.ts` (measure, then split);
  `NoteList columns` portals the right column's Notes into
  `.document-columns-rest`; `MarkdownText blocks` slices a split Note
  (rehype `rehypeSliceBlocks`), so the same Markdown renders on both sides.
- The minimum width is the Document's own width, 1000px (not a container
  query): measured with the same `ResizeObserver` as the split.
- The columns are off while the Document is edited and whenever a pane is
  open (`?side=`), on the Document page too, not only inside the pane.
- Inline single-Note editing (until ticket 87 removes it) stays possible in
  either column. The split is measured again when the Document changes and
  when the text changes height by itself (a web font, an image in a Note, a
  Note edited in place): the hook observes the text too and ignores the
  heights its own split produces.
