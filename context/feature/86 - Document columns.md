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
- Mockup: a throwaway prototype of the CSS below on the Demo, before and
  after at 2560px and 1600px, in the project files `document-columns-86/`
  (`*-oggi.png` today, `*-colonne.png` with the preference on; the
  prototype's diff is `prototype.diff`, not merged).
- **Status: proposal; layout corrected by the product owner on 2026-12-08 (Decision 3), Q1-Q4 still open; mockup redone with the new layout (the first one is in `document-columns-86/v1/`).**

## Decisions (proposed)

1. **A per-account preference** "Layout dei Documenti" on the Account page,
   next to the color palette (spec 78): **Una colonna** (today's layout, the
   default) or **Colonne sugli schermi larghi**. Stored on `users` like the
   palette (`users.document_layout`, null = one column), so it follows the
   user to every device: one small migration, no data change.
2. **Where it applies**: the Document page and the Document in the split
   pane, only when the Document has room: its own width (a CSS container
   query on the Document, not the screen) at least 80em (~1280px). Below
   that, and on every phone or tablet, the page stays as today, so the
   narrow split pane keeps one column by itself.
3. **The layout with the preference on** (product owner, 2026-12-08: "No,
   l'incolonnamento deve andare sotto il blocco di immagini, mappe
   relazionali e il blocco dell'owner, interpretato, immagini e file (che
   potremmo anche reinterpretare)"): two bands, top to bottom.
   - **Top band, full width**: the images, the mention map or linked map and
     the info panel (Played by, Owners, images, PDFs) side by side in one
     row instead of today's float, each at its natural share of the width.
     The info panel is redrawn to fit a row: a compact vertical card next to
     the image and the map rather than a wide strip.
   - **Bottom band, full width**: the description and the Notes **flow in
     columns** like the PDF (`base.css`: `columns`, `column-fill:
     balance`): each column at least 30em wide (~480px, about 75
     characters), so 2 columns from about 1000px and 4 on a 2560px screen;
     a thin rule between them, as in the PDF. The columns are balanced: a
     short Document ends with columns of about the same height, a long one
     fills them in turn.
   - A Document with no images, no map and no player keeps a thin top band
     with just the info panel's actions.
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
- Q3. **Column width**: 30em (~75 characters, 4 columns at 2560px,
  proposed) or wider, 36em (~90 characters, 3 columns at 2560px)? A third
  choice "Numero di colonne: 2 / 3 / automatico" is possible but adds a
  setting.
- Q4. **Short Documents**: a description of three lines split over three
  columns reads oddly (see `2560-201-colonne.png`). Proposed: the columns
  start only when the text is long enough to fill them (more than one
  screen); otherwise the text stays in one column beside the info column.
  The alternative is to always balance, as in the mockup.

## Units

- 86_1 Backend: `users.document_layout` (migration), profile read and
  update, tests.
- 86_2 Frontend: the Account page section, the layout in `DocumentView`
  (`data-layout` on `.document-body`, container query, CSS from Decisions
  3-4), the split pane, editing switches it off; tests at 100%.
- 86_3 Docs: `ui-context.md` (Document page), `architecture.md` if the
  profile model changes, progress tracker; all strings in 12 languages.

## Not in scope

- The PDF itself, the Documents list, Section blocks and the map pages.
- Per-Document or per-Room layouts.

## Tests

- Profile: the preference saves, reads back, and null is one column.
- Document page: with the preference on and a wide container the body gets
  the columns layout; on a narrow container, while editing, or with the
  preference off it does not; the split pane follows its own width.
- CSS (as `documentBodyLayout.test.ts` does): the container query, the
  column width, `column-fill: balance`, the break rules.
