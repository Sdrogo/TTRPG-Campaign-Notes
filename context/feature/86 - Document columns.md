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
  (Decision 3, third version), Q1, Q2 and Q4 still open. Earlier, rejected
  mockups: `v1/` (right column) and `v2/` (media band on top).**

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
3. **The layout with the preference on** (product owner, 2026-12-08, with
   a screenshot of staging: "voglio che resti simile ad ora, ma incolonnato
   quando troppo lungo"): **the page stays as today** and only the part
   that runs past the images is set in columns.
   - The images, the mention map or linked map and the info panel stay
     floated on the right exactly as today, and the description and the
     first Notes still wrap beside them.
   - **From the first Note that starts below the float**, the rest of the
     Notes (and any description paragraphs past the float) flow in **two
     balanced columns across the full width** like the PDF (`base.css`:
     `columns`, `column-fill: balance`), each column at least 30em, with a
     thin rule between them. At most two columns, as in the product
     owner's screenshot, also on a 2560px screen.
   - A Note that starts beside the float and ends below it stays in one
     piece in the normal flow (its last lines widen under the float, as
     today); the columns start with the next Note.
   - "Aggiungi Nota" stays after the last Note, under the columns.
   - How: CSS cannot tell where the float ends, so `DocumentView` measures
     it (the aside's bottom against each Note's top, again on resize and
     when images load, with a `ResizeObserver`) and renders the Notes past
     that point inside a `.document-columns` box. If nothing starts below
     the float, nothing changes.
4. **Stacking rules, from the PDF**: a Note's title never ends a column
   (`break-after: avoid`), a paragraph or list item keeps at least 3 lines
   on each side of a break (`orphans`/`widows`), an image, a table or a code
   block inside a text never breaks. A long Note may continue in the next
   column, as in the PDF.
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
- Q3. ~~Column width~~: answered by the screenshot, at most two columns
  of at least 30em.
- Q4. **Short tails**: if only one short Note is past the float, two
  columns of three lines each read oddly. Proposed: the columns start only
  when what is below the float is taller than about half a screen;
  otherwise it stays in one column as today.

## Units

- 86_1 Backend: `users.document_layout` (migration), profile read and
  update, tests.
- 86_2 Frontend: the Account page section, the layout in `DocumentView`
  (measuring the float, the `.document-columns` box, CSS from Decisions
  3-4), never in the split pane, editing switches it off; tests at 100%.
- 86_3 Docs: `ui-context.md` (Document page), `architecture.md` if the
  profile model changes, progress tracker; all strings in 12 languages.

## Not in scope

- The PDF itself, the Documents list, Section blocks and the map pages.
- Per-Document or per-Room layouts.

## Tests

- Profile: the preference saves, reads back, and null is one column.
- Document page: with the preference on, a wide Document and Notes below
  the float, those Notes render in the columns box and the earlier ones do
  not; with nothing below the float, a short tail (Q4), a narrow Document,
  the split pane, editing, or the preference off, nothing changes.
- CSS (as `documentBodyLayout.test.ts` does): at most two columns of 30em,
  `column-fill: balance`, the break rules.
