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
- **Status: proposal, awaiting the product owner's answers to Q1-Q6.**
  The Decisions below are the defaults that get built if confirmed.

## Decisions (proposed)

1. **Personal, per Room.** Every member (Master, Players, Administrator)
   keeps their own bookmarks in each Room; nobody else sees them, the
   Master included. They follow the user to every device (stored in the
   database, not in `localStorage`). (Q1)
2. **Only what the user sees.** A bookmark lists a Document only while the
   user may see it (VR-01…VR-11, checked on every read). A Document that
   becomes hidden from them disappears from the list **without** the
   bookmark being deleted, and comes back if it is shown again, so the list
   never reveals that a hidden Document exists (no placeholder, no count).
   A deleted Document deletes its bookmarks. Leaving or being removed from
   a Room deletes one's bookmarks and groups in it. (Q2)
3. **Where the list lives: a "Segnalibri" button in the Room top bar**, on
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
   user's palette (spec 78) as a dot beside the name (Q4). A bookmark sits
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
     card's corner when it is bookmarked (Q5).
   - **The panel** itself: "+ Aggiungi questo Documento" and the ⋮
     "Rimuovi segnalibro".
8. **Limits**: 200 bookmarks and 30 groups per user per Room (409 beyond,
   "Hai raggiunto il limite di 200 segnalibri in questa Stanza"). (Q6)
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
12. **Demo** (spec 45): works in the browser over the sample Room, nothing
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
- 90_2 Frontend: top bar button and Drawer, toggle on the Document page and
  split pane, card ⋮ and corner mark, groups, drag and drop with the
  phone fallback, View as read-only, Demo data and tour step; tests.
- 90_3 Docs: `ui-context.md` (top bar, Document heading, the panel),
  `architecture.md` (tables, routes), progress tracker; a proposed
  `requirements.md` change (below) only if the product owner asks.

Estimated build time (Claude): one session, about 3-4 hours for all three
units, plus the product owner's review on staging.

## Not in scope

- Bookmarking anything other than a Document (maps, Sections, Notes,
  Glossary terms, Clocks). The tables are per Document; a later ticket can
  add a `target_kind` if wanted.
- Bookmarks shared with the table or set by the Master for everyone (Q1
  option B).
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

## Open questions (for the product owner)

- **Q1 Personal or shared?** Proposed: personal only (A). Alternatives: (B)
  personal plus "Segnalibri della Stanza" set by the Master and seen by
  every member who sees the Document; (C) personal, with a group the
  Master can share with the Players.
- **Q2 A Document that becomes hidden**: proposed, it disappears silently
  and comes back if shown again. Alternative: the bookmark is deleted.
- **Q3 Where the list lives**: proposed, a "Segnalibri" button in the top
  bar opening a right-hand Drawer (mockup A). Alternatives: (B) a tab on
  the right edge mirroring the Room Index tab on the left; (C) a
  "Segnalibri" block at the top of the Room Index card (one panel, but
  the Index must then appear on every Room page, Document and maps
  included).
- **Q4 Group color**: a colored dot per group, yes or no (proposed: yes,
  optional).
- **Q5 Bookmark mark on Document cards**: proposed yes (small, in the
  corner). Alternative: only in the ⋮.
- **Q6 Limits**: 200 bookmarks and 30 groups per user per Room, fine?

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
- Frontend: toggle on the Document page and in the split pane; the
  popover files a new bookmark in a group; the Drawer from every Room page
  and `Alt+B`; drag and drop and the "Sposta in…" fallback save the
  layout and revert on error; View as is read only; empty state; Demo.
