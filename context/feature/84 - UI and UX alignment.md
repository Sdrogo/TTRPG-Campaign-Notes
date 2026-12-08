# 84 - UI and UX alignment

## Goals

- Product owner's request (2026-12-08): "Vorrei fare un check completo di UI
  e UX per migliorare l'attuale e cercare di rifinire ed uniformare tutta la
  UI UX dell'applicazione. Prima di procedere all'implementazione forniscimi
  dei mockup". Then, the same day: the back button "ha qualche strano
  comportamento"; the feature buttons (import, export, …) "non vengono
  mostrate in una sezione custom"; in the split view "gli scroll non sono del
  tutto indipendenti [...] vorrei che ogni scroll sia alla destra del blocco
  della propria porzione di schermo"; the cards in the left half of the split
  are too tall and "dovrebbero ridisporsi in automatico".
- Mockups: HTML prototype `ui-review-2026-12/index.html` in the project files
  (11 screens, desktop and phone), images in `ui-review-2026-12/mockup/`, the
  app as it was in `ui-review-2026-12/oggi/`. The product owner approved them
  on 2026-12-08 ("il resto mi sembra buono", then "ok, passiamo
  all'implementazione") after two fixes (Clock segments, the Maps actions).
- **Frontend only, no migration, no API change.**

## Today (before this ticket)

- **Rows of unlabelled icons.** The Room home's "⋮" unfolds ten icon buttons
  (view as, setup, invite, maps, Session 0, export, import, generate
  mentions, leave); the Document heading unfolds six (reveal, export, mention
  map, generate mentions, history, edit). A map page has an unlabelled "⋮"
  mixing export, the map image, settings and delete; the mention map an
  unlabelled gear.
- **No single place for the Room's tools.** Import of Documents and export
  sit in the Room home's icon row, export again in the setup heading,
  "Importa mappa" on the Maps page, the glossary import on the Glossary page,
  Duplicate only in the Room card's menu on My Rooms.
- **Page headings**: the Session 0 page and the map pages (free, geographic,
  mention map) don't use `PageHeading`; the kicker is a fixed uppercase Room
  name, not a way back up. "Create Document" floats at the bottom right on
  every screen while every other page has its "New …" in the heading (57
  Decision 4). The Documents page's filters hide behind a chevron beside the
  title, and the groups summary is a red badge that reads like a button. The
  Clocks page has three heading buttons (two rows on a phone), the Maps page
  two (two rows on a phone).
- **Back arrow** (spec 66): 13 links open a page without the trail, so back
  goes to the page's fixed parent instead of where the reader came from: Tag
  links (`TagList`), the glossary hover card and the Glossary page's Document
  links, a comment's character and promoted Document (`CommentItem`), the
  Session 0 Questions and DDI links, the visibility history in the setup,
  Account → Revealed, the import results (`ImportJobPanel`), a Backlink's
  Note anchor; clicking a search result (only Enter carried it) and a Tag
  mention in a text.
- **Split view** (spec 37): the left pane scrolls with the whole page, so its
  scrollbar is the window's, at the screen's right edge; the right pane is a
  sticky box with its own scroll that hands the wheel over to the page at its
  end. Card grids (`.documents-grid`) pick their columns from the *screen's*
  width, so the left half of a 1440 px screen still gets three columns of
  tall, narrow cards.
- **Demo banner** takes four lines on a phone. Some badges are rounded pills
  (Clock group kinds, `RoleTag`'s ADMIN), the others square.

## Decisions

Proposed by Claude in the mockups (2026-12-08) and approved by the product
owner; Decision 9 is the product owner's choice on the decision card.

### 84_1 - Back arrow

1. **The back arrow stays hierarchical** (product owner, 2026-12-08: option
   "Gerarchica, ma riparata"): it still replaces the history entry and keeps
   the generic "Indietro" label once a trail exists (spec 66 Q3).
2. **Every in-Room link carries the trail**: the 13 links above pass
   `useBackState()`. A test lists every `component={Link}` / `<Link` opener
   in a Room and fails on one without it, so a new link cannot forget it.
   Links that start a fresh trail on purpose stay as they are (QuickNav
   menu, brand, Rooms list, Room Index, sign-in and error screens).
3. ~~With a pane open, back closes it first.~~ Dropped by the product owner
   on 2026-12-08 ("il punto 2 non mi convince"): back leaves the page with
   the pane, as before; the pane closes with its own close button.

### 84_2 - Split view

4. **Two independent scrolls**: while a Document is open beside a page (not
   on map pages, which already fit the screen, spec 58 and 2026-11-13), the
   split fills the screen below the header and the window no longer scrolls;
   each half scrolls on its own, with its scrollbar on its own right edge (the
   left one beside the divider), and `overscroll-behavior: contain` so the
   wheel never moves the other half or the page. Opening the pane carries the
   page's scroll position over to the left half.
5. **Grids fit their own half**: `.documents-grid` (Documents, Room home,
   Sections, Maps) chooses its columns from the width of the space it sits in
   (CSS container queries on the page body and on each half of the split), not
   from the screen's: two columns in a 700 px half, then one.

### 84_3 - Page headings

6. **Breadcrumb kicker**: `PageHeading`'s kicker becomes a path of links up
   the hierarchy, separated by "›", in the same small uppercase dimmed type:
   a Room page shows the Room's name (to its home); the Room home "My Rooms";
   a Document "Room › Documents"; a map "Room › Maps"; a mention map
   "Room › Document". The hierarchy is fixed (the pages' parents), not the
   back trail.
7. **Every Room page uses `PageHeading`**: Session 0 (title "Sessione 0", the
   session picker, timer and "Nuova sessione"/"Modifica tappe" keep working,
   now in the heading's actions and its Actions menu), the free and
   geographic map pages and the mention map. The Document page drops its card
   frame: kicker, name, subtitle and actions read like every other page's
   heading; the body and the Comments card are unchanged.

### 84_4 - Actions menu

8. **One labelled, grouped "Azioni" menu per page** (`ActionsMenu`): a
   `default` button with an icon, the text "Azioni" and a chevron (icon only
   with the label as tooltip below `sm`), opening a menu whose items are
   grouped under `Menu.Label`s, each with an icon, its name and, where the
   name is not enough, one dimmed line saying what it does; destructive items
   last, in `danger`. A heading shows at most one filled button (the page's
   main action) and one or two labelled buttons beside it.
   - **Room home**: "Vedi come" (Master) and "Invita" (Administrator) as
     labelled buttons from `sm`; Actions: *Import and export* (Import
     Documents, Export the Room), *Contents* (Generate mentions), *Room*
     (Settings, Duplicate (Master), Leave), then "All tools →". Maps and
     Session 0 leave the row (cards on the home and Index entries). Below
     `sm` the two labelled buttons move to the top of the menu (*Share*).
   - **Documents page**: Actions has the same Room items; "Create Document"
     (Decision 10).
   - **Document**: "Ascolta" (read aloud, as today) and "Modifica" (filled,
     Owners and Master; "Annulla" while editing) beside Actions: *View*
     (Mention map, History), *Export* (Export the Document), *Contents*
     (Generate mentions, Reveal to…). Below `sm` "Modifica" stays, the read
     aloud control too.
   - **Maps page**: "Nuova mappa" filled, Actions: *Import* (Import a
     geographic map) and "All tools →".
   - **Map page**: "Anteprima" (labelled, from `sm`) and Actions: *Export*
     (Export the map, geographic maps), *Map* (Settings, the map image for
     geographic maps), Delete. The drawing tools stay on the board.
   - **Mention map**: Actions replaces the gear (Settings, Copy as free map).
   - **Clocks**: "Nuovo clock" filled, "Regole" labelled from `sm`, Actions:
     New group.
   - **Glossary**: "Nuovo termine" filled, Actions: Import.
   - **Session 0**: the timer as a labelled button, Actions: the sessions,
     New session, Edit steps.
   - Room card on My Rooms keeps its "⋮" menu (a card, not a page) but gains
     the same group labels.

### 84_5 - Tools page

9. **New page `/rooms/:roomId/tools` "Strumenti"** (Index entry under the
   Room's pages, and "All tools →" at the bottom of the Room's Actions menu):
   four cards, *Import* (Documents: JSON/Markdown/Obsidian vault; Geographic
   map; Glossary), *Export* (the Room: JSON, Markdown or PDF), *Contents*
   (Generate mentions; Tags and grouping → setup), *Room* (Invite, Duplicate,
   Leave). Each row: icon, name, one line on what it does, a button opening
   the same dialog the other entry points open. Rows follow the same
   permissions as the buttons they mirror (absent when the viewer may not use
   them). The other entry points stay where they are.

### 84_6 - Documents page

10. **"Create Document" in the heading from `sm`** (filled, like New map / New
    clock / New term); the floating button stays **only on a phone**, where
    the heading scrolls away. Changes 57 Decision 4.
11. **Filters always visible** as a row of compact controls under the
    heading (Tag filter, grouping, sorting, and for the Master "Players can
    create Documents"); the chevron toggle goes. The groups summary becomes a
    plain `default` button.

### 84_7 - Small things

12. **Demo banner on one line on a phone**: "Demo", the "Vedi come"
    segmented control and a "⋮" with Restart tour / Exit demo / Sign in.
    Unchanged from `sm`.
13. **Square badges everywhere**: Clock group kinds and `RoleTag` use the
    app's 4px radius like the other badges.

## As built (2026-12-08)

All seven units are built on the same PR, frontend only, no migration.
Where the build differs from the Decisions above:

- Decision 3 (back closes the split pane first) was dropped on the product
  owner's word ("il punto 2 non mi convince"): the back arrow stays as before.
- `ActionsMenu` keeps its "Azioni" label on a phone too (Decision 8 said icon
  only below `sm`): the labelled button fits beside the filled one.
- Document: on a phone the badges, read aloud, "Modifica" and Actions sit on
  a row under the name (as in the mockup), not on the breadcrumb's line.
- Map page: Actions holds Export (geographic), the map plane, Settings, then
  Delete. Mention map: Actions holds Settings (depth, copy, delete stay in
  that dialog); its breadcrumb is "Room › Documents", since its title is the
  Document's name.
- Clocks: "Nuovo clock" filled; Rules and New group both in Actions.
- Glossary and the Tools page have no Glossary import: it does not exist yet
  (ticket 79 left it out). The Glossary's Actions holds "All tools" only.
- Session 0: `PageHeading` with the breadcrumb and a visible "Sessione 0"
  above the session row (picker, timer, publish, "Nuova sessione"); Delete
  moved from the "⋮" to Actions; the step row keeps "Modifica tappe".
- Tools page: "Tags and grouping" links to the setup (Administrator or
  Master); a member previewed through "View as" sees the export only.
- Room card: its "⋮" gains the "Stanza" group label.

## Not in scope

- The back arrow following browser history (proposed, declined on
  2026-12-08).
- The landing page, the Account and Admin pages' layout, map toolbars and
  boards, the Session 0 boards.
- The Document view's inner layout when it sits in the narrow pane (it keeps
  its media queries).

## Tests

- 84_1: `TrailLink` carries `from`; the static check of all Room openers.
- 84_2: `SplitView` open sets the fitted height and both halves scroll on
  their own (style and overscroll), closed leaves the page as before; the
  scroll carries over on open.
- 84_3: `PageHeading` renders the crumbs as links in order; each page passes
  its crumbs (Room, Document, map, mention map, Session 0).
- 84_4: `ActionsMenu` renders groups, descriptions, danger last, and an
  icon-only target with a label below `sm`; per page the items follow the
  permissions they had (an item that was hidden for a Player stays hidden).
- 84_5: the Tools page lists the rows a Master, an Administrator and a Player
  may use, and each button opens its dialog; the Index links it.
- 84_6/84_7: "Create Document" in the heading on a wide screen, floating on a
  phone; filters visible without a toggle; the demo banner's menu on a phone.
- Every new string in all 12 languages (`locales.test.ts`).
