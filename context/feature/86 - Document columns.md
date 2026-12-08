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
- **Status: proposal; layout set by the product owner on 2026-12-08
  (Decision 3, fourth version), Q1, Q2 and Q4 still open. Earlier, rejected
  mockups: `v1/` (right column), `v2/` (media band on top), `v3/` (columns
  only past the float: "mezza nota è rimasta sotto il blocco immagine"); then split only between whole Notes, unbalanced.**

## Decisions (proposed)

1. **A per-account preference** "Layout dei Documenti" on the Account page,
   next to the color palette (spec 78): **Una colonna** (today's layout, the
   default) or **Colonne sugli schermi larghi**. Stored on `users` like the
   palette (`users.document_layout`, null = one column), so it follows the
   user to every device: one small migration, no data change.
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

## Open questions

- Q1. **Per account or per browser?** Proposed per account (Decision 1),
  like the palette: one migration. Per browser (localStorage) needs no
  migration but a laptop and a 4K monitor would share nothing.
- Q2. **Default**: one column for everyone (proposed, nothing changes until
  someone turns it on), or columns on by default on wide screens?
- Q3. ~~Column width~~: answered, two columns, balanced by paragraph.
- Q4. **Short Documents**: when the text is not longer than the images and
  the panel, two columns only leave a hole. Proposed: the columns start
  only when the text is taller than the media block; otherwise the page
  stays as today.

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

- Profile: the preference saves, reads back, and null is one column.
- Document page: with the preference on and a wide Document, the media
  block heads the right column and the text splits at the most even
  paragraph boundary, a split Note continuing with "(continua)"; with a short text (Q4), a narrow Document, the split pane,
  editing, or the preference off, nothing changes.
- The split function, on its own: boundaries, ties, no Notes, one Note.
