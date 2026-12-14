# 90 - Document bookmarks

## Goals

- Product owner's request (2026-12-14): "voglio la possibilità di segnare un
  segnalibro su un documento. Il segnalibro aggiunge il documento in una
  lista di accesso rapido, che può essere facilmente accessibile da tutte le
  parti della room, facilmente riordinata, permettendo di creare gruppi che
  raggruppano più segnalibri."
- Today a Document is reached through the Documents page, a Section block,
  the search (`Ctrl K`), a mention or the back arrow. During a session the
  Master keeps going back to the same handful of Documents (the NPCs in the
  scene, the place, the rules Note): there is no short list of "my
  Documents for now".
- A bookmark is a **personal shortcut**: it changes nothing in the
  Document, is not content of the Room and is never seen by anyone else.
- Mockup: `/mnt/project-files/bookmarks-90/` (`index.html`, desktop and
  phone screenshots: the panel, adding a bookmark, groups, reordering).
- Placement variants for the list (Q3): `/mnt/project-files/bookmarks-90/posizione/`
  (A-F, desktop and phone each, `index.html` shows them side by side).
- **Status: all questions answered by the product owner on 2026-12-14
  (see Answers; Q1 added "In evidenza dal Master", Decision 12; Q3:
  variant A, top bar button + right panel). BUILT 2026-12-14 on PR #445,
  migration `b6e3d9f2a7c4` (see "As built").**

## Decisions

1. **Personal, per Room.** Every member (Master, Players, Administrator)
   keeps their own bookmarks in each Room; nobody else sees them, the
   Master included. They follow the user to every device (stored in the
   database, not in `localStorage`). On top of that, the Master can put a
   Document **in evidence** for Players (Decision 12). (Q1, answered)
2. **Only what the user sees.** A bookmark lists a Document only while the
   user may see it (VR-01…VR-11, checked on every read). A Document that
   becomes hidden from them disappears from the list **without** the
   bookmark being deleted, and comes back if it is shown again, so the list
   never reveals that a hidden Document exists (no placeholder, no count).
   A deleted Document deletes its bookmarks. Leaving or being removed from
   a Room deletes one's bookmarks and groups in it. (Q2, answered: hide,
   never delete)
3. **Where the list lives (Q3, answered 2026-12-14: variant A)**: a
   "Segnalibri" button in the Room top bar, on
   every Room page (landing, Sections, Documents, a Document, maps,
   Session 0, Clocks, Glossary, Tools), right beside "Cerca": from `md` a
   `default` Button with a bookmark icon and the count, below `md` a
   `BookmarkSimpleIcon` `ActionIcon`. It opens a **right-anchored Drawer**
   (360px from `sm`, full screen on a phone), so it never covers the Room
   Index tab on the left. Shortcut `Alt+B` from anywhere in the Room (not
   `Ctrl+B`, which is bold in the Markdown editor). (Q3)
4. **The panel**:
   - Heading "Segnalibri", a "+ Nuovo gruppo" button and, when a Document
     is on screen and not yet bookmarked, "+ Aggiungi questo Documento".
   - First the bookmarks without a group (no heading), then each group in
     its order: a heading row with the name, the count, a caret that folds
     it (remembered per group, on the server) and a ⋮ (Rinomina, Elimina
     gruppo).
   - Each bookmark: the Document's first visible image as a 32px thumbnail
     (or its Main Tag's icon), the name, the subtitle or Main Tag in muted
     `xs`, a ⠿ grip, and on hover (always on a phone) a ⋮: "Apri accanto"
     (the split pane, where the page has one), "Sposta in…" (a group or
     "Nessun gruppo"), "Rimuovi segnalibro".
   - A click opens the Document page with the back-arrow trail (spec 66)
     and closes the Drawer; `Ctrl`/middle click opens it in a new tab.
   - The Document on screen is marked (`aria-current`, accent bar).
   - Empty state: one line with the bookmark icon, "Segna un Documento con
     il segnalibro per ritrovarlo qui da ogni pagina della Stanza."
5. **Reordering**: drag and drop with `@dnd-kit` (already used by ticket
   87): bookmarks inside a group, between groups and out of them, and
   groups among themselves (by the heading's grip). Keyboard drag works
   (dnd-kit's keyboard sensor). On a phone the grip drags after a short
   press, and "Sposta in…" plus "Sposta su / giù" in the ⋮ stay as the
   fallback. Every change is saved at once (optimistic, reverted with a
   toast on error); no Save button.
6. **Groups**: one level (no groups inside groups), a name ≤60 characters,
   unique per user and Room (case-insensitive), an optional color from the
   user's palette (spec 78) as a dot beside the name (Q4, answered: yes). A bookmark sits
   in at most one group. Deleting a group asks "Elimina gruppo" with a
   choice: **move its bookmarks to "Nessun gruppo"** (default) or remove
   them too.
7. **Adding and removing a bookmark**:
   - **Document page**: a bookmark toggle in the heading, beside the
     Actions menu (`BookmarkSimpleIcon`, filled in `--accent` when
     bookmarked; label "Aggiungi ai segnalibri" / "Rimuovi dai
     segnalibri"). Adding shows a small popover under it for 4 seconds:
     "Aggiunto ai segnalibri · Gruppo: [Nessun gruppo ▾]" to file it at
     once; ignoring it leaves it ungrouped, at the end.
   - **Split pane** heading: the same toggle.
   - **Document cards** (Documents page, Section blocks): "Aggiungi ai
     segnalibri" in the card's ⋮, and a small filled bookmark in the
     card's corner when it is bookmarked (Q5, answered: yes).
   - **The panel** itself: "+ Aggiungi questo Documento" and the ⋮
     "Rimuovi segnalibro".
8. **Limits**: 200 bookmarks and 30 groups per user per Room (409 beyond,
   "Hai raggiunto il limite di 200 segnalibri in questa Stanza"). The group
   "In evidenza dal Master" does not count towards the 30 groups. (Q6,
   answered: fine)
9. **View as** (spec 22): the panel shows the Master's own bookmarks,
   filtered by what the viewed Player sees, read only (no add, move or
   remove while viewing as someone else).
10. **Not Room content**: bookmarks are not in the Room's JSON/Markdown/PDF
    export, not copied by Duplicate Room, not imported, not in the history
    and not AuditLogged (no visibility, role or Ownership change). They
    **are** in the user's personal data export (GDPR, spec 31, visible Documents only) and deleted
    with the account.
11. **Live updates**: no push (they are personal). The list is read again
    when the panel opens and when the window regains focus, so a bookmark
    added on the phone shows on the laptop. A Document that becomes hidden
    or is deleted drops out at the next read; the push events that already
    reload Documents also invalidate the bookmarks query.
12. **"In evidenza dal Master"** (product owner, 2026-12-14: "Il master
    potrebbe avere un ulteriore opzione di mettere in evidenza un Npc a uno
    o tutti i suoi giocatori. Questo finisce in un gruppo particolare dei
    segnalibri, l'utente poi può riorganizzarlo come vuole e smettere di
    seguirlo se vuole, indipendentemente dal master.")
    - **Who and what**: the Master (not an Administrator who is not the
      Master) can put **any Document** they see in evidence, usually an
      NPC, from the Document's Actions menu, "Metti in evidenza…", and
      from the card's ⋮.
    - **To whom**: a dialog with "Tutti i giocatori" (default) or a choice
      of Players (checkboxes, the same member list as Selective
      visibility). A Player who cannot see the Document is shown greyed
      out with "Non vede questo Documento" and cannot be picked; "Tutti i
      giocatori" means the Players who see it now.
    - **What a Player gets**: a bookmark in a special group **"In evidenza
      dal Master"** (★ instead of the color dot, at the top of the list),
      created the first time something is put in evidence for them. The
      bookmark is then **theirs**: they can move it into any group, reorder
      it, and remove it ("Smetti di seguire"); the group itself can be
      folded and moved, not renamed or deleted, and hides itself when
      empty. Nothing the Player does is reported back to the Master.
    - **New**: a bookmark the Master put in evidence and the Player has not
      opened yet carries a small "Nuovo" badge, and the top bar button
      shows a dot, until the Player opens the panel.
    - **Already bookmarked**: if the Player already has that Document
      bookmarked, nothing moves; it only gets the "Nuovo" badge.
    - **Again after "Smetti di seguire"**: a new "Metti in evidenza" by the
      Master adds it again (it is a new, deliberate action); there is no
      automatic re-adding otherwise.
    - **Visibility**: the bookmark follows Decision 2 like any other: if
      the Document is later hidden from the Player it disappears and comes
      back when shown again. A Player who did not see the Document at the
      time gets nothing, even if they see it later.
    - **The Master's view**: the dialog lists for whom the Document is
      currently in evidence ("In evidenza per: Marco, Giulia"), from the
      Master's own record, and a "Togli evidenza" per Player or for all.
      "Togli evidenza" removes the bookmark only where it is still in the
      "In evidenza dal Master" group (the Player has not filed it
      elsewhere); a bookmark the Player moved stays, since it is now their
      choice.
    - **Not a notification** outside the app (no email, no push), and not
      in the Room's export.
    - **View as** a Player shows that Player's "In evidenza" group as they
      would see it, read only, so the Master can check it (the rest of the
      Player's personal bookmarks stay private: shown are only the
      Master's own bookmarks filtered, per Decision 9, plus this group).
13. **Demo** (spec 45): works in the browser over the sample Room, nothing
    saved, with two sample groups ("Sessione 12", "PNG ricorrenti") so the
    tour can point at it (one new tour step after the search).

## Design

### Data (one migration, no data change)

- `bookmark_groups`: `id`, `room_id` (FK rooms, cascade), `user_id` (FK
  users, cascade), `name` (≤60), `color` (nullable, a palette key),
  `position` (int), `collapsed` (bool, default false), `created_at`.
  Unique `(room_id, user_id, lower(name))`.
- `document_bookmarks`: `id`, `room_id`, `user_id`, `document_id` (FK
  documents, cascade), `group_id` (nullable FK bookmark_groups, `ON DELETE
  SET NULL`), `position` (int, order inside its group or among the
  ungrouped), `created_at`. Unique `(user_id, document_id)`.
- Both backend-only (RLS + deny policy, like every table); index on
  `(room_id, user_id)`. Removing a member deletes their rows in that Room
  (in the same transaction as the membership).

- `document_highlights`: `id`, `room_id`, `document_id` (cascade),
  `user_id` (the Player), `created_by` (the Master), `created_at`. Unique
  `(document_id, user_id)`. The Master's record of "in evidence for whom".
- `bookmark_groups.kind`: `custom` (default) or `master` (one per user and
  Room at most: the "In evidenza dal Master" group); `document_bookmarks`
  gains `from_master` (bool) and `seen_at` (nullable, for "Nuovo").

### API (`app/api/bookmarks.py`, rules in `app/domain/bookmarks.py`)

Every route is for the caller's own bookmarks in a Room they belong to.

- `GET /rooms/{id}/bookmarks` → `{groups: [{id, name, color, collapsed}],
  bookmarks: [{id, group_id, document: {id, name, subtitle, tag_ids,
  image_url}}]}`, both in order. Documents filtered by the visibility rules
  in a fixed number of queries (reuse `get_visible_images_for_documents`
  for the thumbnail). Hidden ones are left out.
- `POST /rooms/{id}/bookmarks` `{document_id, group_id?}` → 201; 404 for a
  Document the caller can't see (same as one that doesn't exist); 409 if
  already bookmarked or past the cap.
- `DELETE /rooms/{id}/bookmarks/{bookmark_id}` and, for the toggle,
  `DELETE /rooms/{id}/documents/{doc}/bookmark`.
- `POST/PATCH/DELETE /rooms/{id}/bookmark-groups[/{group_id}]` (name,
  color, collapsed; DELETE takes `?remove_bookmarks=true|false`).
- `PUT /rooms/{id}/bookmarks/layout` `{groups: [{id, bookmark_ids}],
  ungrouped: [bookmark_ids]}`: replaces order and membership in one go.
  It lists exactly the groups and the **visible** bookmarks; a hidden
  bookmark keeps its group and its slot (the same rule as
  `plan_note_order`), so the call neither needs nor reveals it. 422 for a
  missing, foreign or repeated id.
- `GET/PUT /rooms/{id}/documents/{doc}/highlight` (Master only, 403
  otherwise; 404 for a hidden Document): read and set the Players it is in
  evidence for (`{user_ids}` or `{all_players: true}`); 422 for a user who
  is not a Player of the Room or does not see the Document. Adding writes
  the Player's bookmark in their `master` group (created if missing);
  removing deletes it only if it is still in that group.
- `POST /rooms/{id}/bookmarks/seen`: marks the caller's "Nuovo" bookmarks
  as seen when the panel opens.
- `DocumentResponse` / `DocumentDetailResponse` gain `bookmarked: bool`
  for the caller (one extra query on the list, for the card's corner).
- GDPR export: a `bookmarks` section per Room (group names, and the
  names of the bookmarked Documents the user **currently sees**, with the
  same visibility filter as `GET`; a bookmark on a hidden Document is left
  out, so the export never names it).

### Frontend

- `useBookmarks(roomId)` (react-query, refetch on focus), mutations with
  optimistic updates; `BookmarksButton` in `AppHeader` for Room pages,
  `BookmarksDrawer`, `BookmarkToggle` (Document heading, split pane),
  card ⋮ item and corner mark; `Alt+B` in the same keyboard hook as
  `Ctrl K`.
- All strings in the 12 languages.

## Units

- 90_1 Backend: migration, domain rules (cap, layout plan, hidden
  bookmarks keep their slot), routes, `bookmarked` on Documents, member
  removal and account deletion, GDPR export; tests.
- 90_2 Frontend: the list where Q3 puts it, toggle on the Document page and
  split pane, card ⋮ and corner mark, groups, drag and drop with the
  phone fallback, View as read-only, Demo data and tour step; tests.
- 90_3 "In evidenza dal Master": `document_highlights`, the highlight
  routes, the Master dialog, the special group, "Nuovo" badge and dot,
  View as; tests. Built in the same session as 90_1/90_2.
- 90_4 Docs: `ui-context.md` (top bar, Document heading, the panel),
  `architecture.md` (tables, routes), progress tracker; a proposed
  `requirements.md` change (below) only if the product owner asks.

Estimated build time (Claude): one session, about 4-5 hours for all
units (the highlight adds about an hour), plus the product owner's review on staging.

## Not in scope

- Bookmarking anything other than a Document (maps, Sections, Notes,
  Glossary terms, Clocks). The tables are per Document; a later ticket can
  add a `target_kind` if wanted.
- Bookmarks the Master sets and the Players cannot remove (product owner
  chose "In evidenza", which the Player owns once received).
- Bookmarks across Rooms (a list on the home page).
- Notes on a bookmark, or a bookmark that points at a Note inside a
  Document (`#note-…`).

## Proposed `requirements.md` change (only on request)

- New Decision D-54: "Each member can **bookmark** Documents in a Room:
  a personal, ordered list with named groups, reachable from every Room
  page, showing only Documents the member currently sees; not Room
  content." New FR-D17 "Bookmark a Document and reach one's bookmarks from
  any Room page, reorder them and gather them in groups (D-54)." New UC
  for the Master preparing a session's bookmarks.

## Answers (product owner, 2026-12-14)

- Q1: personal, plus the Master's "In evidenza" for one or all Players
  (Decision 12).
- Q2: hide automatically by the visibility rules, never delete; show again
  as soon as the visibility lets them see it.
- Q4: yes, an optional group color.
- Q5: yes, the small mark on bookmarked cards.
- Q6: 200 bookmarks and 30 groups per user per Room are fine.
- Q3: after the placement mockups, variant A (top bar button + right
  panel).

## Placement variants (Q3, A chosen)

Mockups in `/mnt/project-files/bookmarks-90/posizione/` (`A-desktop.png`,
`A-phone.png`, ... `F-phone.png`).

- **A. Top bar button + right panel** (described in Decision 3): button
  "Segnalibri" beside "Cerca", a panel over the page on the right, full
  screen on a phone. Always in the same place; covers the page while open.
- **B. Right-edge tab**: a twin of the Room Index tab, on the right
  edge (Index = where to go in the Room, Bookmarks = my Documents). No new
  top bar item; on a phone two icon tabs on the edges, and on map pages it
  meets the split pane.
- **C. Inside the Room Index**: one left panel with two tabs, "Indice" and
  "Segnalibri", remembering the last one; the Index tab then shows on every
  Room page (Document and maps included, which today have none). One place
  for navigation; narrow (260-300px) and one more click.
- **D. Docked column on desktop + bottom sheet on a phone**: from 1200px
  the list stays open beside the page as a 280px column (toggled by the top
  bar button, remembered per account); below 1200px it is A's panel, on a
  phone a sheet from the bottom. Best during play; takes width from the
  Document columns (ticket 86) and the maps.
- **E. Shortcut bar**: a row of chips under the top bar, like a browser's
  bookmarks bar, groups as drop-downs, "+N" for the overflow, a ▾ for the
  full list. Zero clicks to jump; 46px on every page.
- **F. Floating button**: a round button bottom right opening a floating
  panel (a sheet on a phone). Near the thumb on a phone; covers content
  ("Aggiungi Nota", map controls) and is new to the app's style.

## Tests

- Domain: cap at 200 and 30; layout plan with hidden bookmarks keeping
  their slot; repeated, foreign or missing ids refused; group names
  unique case-insensitively.
- API: a Player never gets a hidden Document back from `GET` and gets 404
  bookmarking one; a Document hidden after being bookmarked drops out and
  returns when shown; another member's bookmarks are never listed or
  editable (404); deleting a group moves or removes its bookmarks; leaving
  the Room and deleting the account remove the rows; the GDPR export
  carries them and leaves out a bookmark whose Document is now hidden; `bookmarked` on the Documents list.
- Highlight: only the Master; "Tutti i giocatori" skips Players who
  can't see the Document; a Player's bookmark lands in "In evidenza dal
  Master" with "Nuovo"; already bookmarked does not move; the Player can
  move and remove it; "Togli evidenza" removes it only while still in the
  group; a Player's moved bookmark survives; another Player never sees
  whom else it went to.
- Frontend: toggle on the Document page and in the split pane; the
  popover files a new bookmark in a group; the Drawer from every Room page
  and `Alt+B`; drag and drop and the "Sposta in…" fallback save the
  layout and revert on error; View as is read only; empty state; Demo.

## As built (2026-12-14, PR #445)

- Backend: `app/domain/bookmarks.py` (rules, 100% covered), `app/db/bookmarks_repo.py`,
  `app/api/bookmarks.py`; migration `b6e3d9f2a7c4` (three tables, RLS + deny policy).
  A member's bookmarks, groups and highlights go with their Membership
  (`rooms_repo.delete_membership`) and with their account (`erase_personal_rows`).
- Frontend: `components/bookmarks/` (`BookmarksButton`, `BookmarksDrawer`,
  `BookmarkToggle`, `BookmarkGroupModals`, `HighlightModal`, `CardBookmarkMenu`),
  `hooks/useBookmarks.ts`, `lib/bookmarks.ts`; Demo serves sample bookmarks (read only)
  and a tour step after the search.
- Differences from the Design above:
  - Highlight routes: `POST .../documents/{doc}/highlight` (`{user_ids}` or
    `{all_players: true}`) adds, re-adding for a Player who unfollowed it; `DELETE
    .../highlight` with repeated `?user_id=` removes for those Players, with none for
    everyone. A single `PUT` with the full list would have re-added bookmarks Players had
    unfollowed whenever the Master changed someone else.
  - `DocumentResponse` has **no `bookmarked` field**: the card mark and the toggle read
    the bookmarks list the button already loads (its query key sits under the Documents
    key, so every Documents reload refreshes it). One query instead of one per list.
  - While the Master views the Room as a Player, `GET /bookmarks` answers with the
    Player's visible bookmarks plus that Player's "In evidenza" group, `read_only: true`;
    every write is refused (403) as for any preview.
  - The privacy notice lists bookmarks (12 languages).
