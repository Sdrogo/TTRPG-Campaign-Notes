# 82 - Retro without Lines and Veils

## Goals

- Product owner's request (2026-12-03): "vorrei permettere di creare delle
  Retro che siano scollegate a Linee e veli (dove non viene visualizzata la
  UI delle linee e veli in pratica). Può essere utile per permettere
  brainstorming."
- Example: a vampire chronicle's Session 0 with one Retro whose columns are
  six questions for the coterie ("Perché state insieme, e chi vi ha messi
  insieme?", "Di che fazione siete?", "Cosa volete ottenere insieme a
  Tokyo?", "Dove vivete e dove cacciate?", "Ognuno, sul personaggio alla sua
  sinistra: cosa sai di lui che gli altri non sanno?", "Chi è il vostro
  nemico comune?").
- Goal: a Retro step that is a plain brainstorming board, full width, with
  nothing about Lines & Veils on it.

## Today

- On the Session 0 page a Retro step always comes with the Room's Lines &
  Veils board: side by side with a drag handle on a wide screen
  (`BoardsSplit`, spec 46c Decision 10), two tabs "Retro" / "Linee e veli"
  on a phone (`SessionZeroPage.tsx`).
- The Master can promote a published Retro post-it to Must, Veils or Lines
  from its menu or by dragging it onto a Lines & Veils row
  (`can_promote`, `Column.is_promotable` in `domain/session_zero.py`).
- A Stars and Wishes step already shows its board alone, and a Retro
  **tool block** in a Section (spec 60) already shows no Lines & Veils
  (`toolBoard` passes `lines_veils: []`). Neither is a Session 0 step a
  Retro can stand in for, so neither covers the request.
- A Retro column title is at most 60 characters (`MAX_COLUMN_TITLE_LENGTH`,
  `session_zero_columns.title` is `String(60)`). The fifth question of the
  example is 83 characters: it does not fit today.

## Options

### A. A switch on the Retro step (recommended)

Each Retro step gets "Collegata a Linee e veli", on by default.

- Where the Master sets it: beside each Retro step when composing a new
  session's chain and in "Modifica passi" (the same row as "Carry over from
  the previous session", spec 47b), and in the Session 0 header menu
  while that Retro step is on screen, so it can be flipped during play.
- Off: the Retro fills the page (no split, no tabs on a phone), its
  post-its have no Must / Veils / Lines menu entries and can't be dragged
  onto Lines & Veils; the API refuses a promote from it (409
  `errors.sessionZero.retroNotLinked`).
- Everything else about the Retro stays: columns titled by the Master,
  colours, drafts and publish, groups, reactions, timer, live updates.
- One kind of board, no new step to learn; the Master can change their mind
  at any time.

### B. A new step kind "Brainstorming"

A seventh entry in the step picker, the Retro board without Lines &
Veils, not switchable.

- More discoverable in "Aggiungi passo", but every place that knows the
  Retro (step picker, carry-over, Section tool blocks, step labels and
  icons, landing lines, admin stats, demo) needs a second kind, and a Retro
  can't later become a brainstorm or back.

## Decisions (proposed, on option A)

1. **Default on.** Every existing Retro and every new one starts linked, as
   today. Turning it off is the Master's choice per step.
2. **Turning it off deletes nothing.** Post-its already promoted stay on
   Lines & Veils (they are copies, spec 46 Decision 2); turning it back on
   shows the board and the promote actions again.
3. **The Lines & Veils step is untouched.** A session that also has a Lines
   & Veils step still shows that board on its own step.
4. **Carry-over** (spec 47b) copies the switch with the columns. A fresh
   Retro step without carry-over starts linked.
5. **Section tool blocks** keep showing no Lines & Veils; their Retro has no
   switch, and its post-its no longer offer an empty promote menu.
6. **Character limits raised so they don't get in the way** (product
   owner, 2026-12-03: "innalzare o rimuovere del tutto i numeri dei
   caratteri"): Retro column titles 60 → 500 and post-its 500 → 2000. Not
   removed entirely: a cap stays only as protection against oversized
   requests (spec 72), far above any real question or note. The column
   title is stored as `Text`; headers wrap over several lines, and the
   counter under an input shows only near the cap. Applies to every Retro
   and Stars and Wishes column and every post-it, linked or not.
7. **Live**: flipping the switch bumps the board revision, so every open
   page changes at once (SSE, spec 46_2).
8. **Not copied or exported**: Session 0 is not part of Room copy or
   import/export (unchanged); the account-data export already lists one's
   post-its and needs nothing new.
9. **Languages**: the switch label, its hint and the error in the 12 UI
   languages.

## Design

### Backend (one migration, revises the head at build time)

- `session_zero_modules.lines_veils_linked boolean NOT NULL DEFAULT true`.
- `session_zero_columns.title` `String(60)` → `Text`;
  `MAX_COLUMN_TITLE_LENGTH = 500`, `MAX_BODY_LENGTH = 2000` (post-it
  `body` is already `Text`).
- `Module.lines_veils_linked`; `Column.is_promotable` becomes false for a
  column whose Retro module is not linked (and for a tool round's).
- New `PUT .../modules/{id}/lines-veils` `{linked}` sets it, Master only,
  Retro steps of a session only (422 otherwise).
- `POST .../rounds` and `POST .../modules` steps take an optional
  `lines_veils_linked` beside `carry`.
- The board response carries `lines_veils_linked` on each Retro module.

### Frontend

- `SessionZeroPage`: a Retro step that is not linked renders `RetroBoard`
  alone, like Stars and Wishes.
- `ModuleChain` (compose and "Modifica passi"): the switch on Retro rows.
- `SessionZeroHeader` menu (Master, a Retro step on screen): the same switch.
- `PostItCard`: no promote entries and no drag to Lines & Veils when the
  column is not promotable (the API's `canPromote` is already false).
- Column title and post-it inputs take the new limits; headers wrap.
- 12 locale files.

## Units

- 82_1: backend + migration + tests (about 1 h).
- 82_2: frontend + i18n + tests (about 1.5 h).

Both on one PR into staging. The migration goes to the staging DB through
the `db-migration` label before merging, and to production with the next
release.

## Tests

- Domain: `is_promotable` false for an unlinked Retro column and a tool
  round's; promote from an unlinked Retro → 409.
- API: Master flips the switch (revision bumps), Player → 403, a non-Retro
  step → 422; compose with `lines_veils_linked: false`; carry-over copies
  it; a 500-character column title and a 2000-character post-it are
  accepted, one more refused.
- Frontend: unlinked Retro renders without the split and without tabs on a
  phone; no promote entries on its post-its; the switch in the chain editor
  and in the header menu; long titles wrap.

## Answers (product owner)

1. 2026-12-03: option A, a switch on each Retro step.
3. 2026-12-03: raise or remove the character limits (Decision 6: column
   titles 500, post-its 2000).

2. 2026-12-03 (👍 on the proposal): default on.

## As built (2026-12-03)

- Backend as designed: migration `b8e2d5f1a3c7` (revises `a1b4d7e2c9f6`),
  `PUT .../modules/{id}/lines-veils` `{linked}`; a non-Retro step is 422
  with its own message (`notRetroStep`), a refused promote is 422
  `retroNotLinked` (`WrongBoardError`, not 409 as first written). A
  Section tool's Retro never offers promotion (`_Board.linked`).
- The switch lives in "Modifica tappe" on each Retro row, sent at once.
  **Not built**: the switch while composing a new session's chain and in the
  header menu; a new Retro step starts linked and the Master unticks it in
  "Modifica tappe" (one click from the step bar).
- `POST .../rounds` / `POST .../modules` take no `lines_veils_linked`; carry
  over copies it (Decision 4).
- Post-it editor: the characters left show only in the last 200.
- The post-it menu and the drag also check the step on screen: an unlinked
  Retro never draws a promote entry, even before the API's answer
  (product owner, 2026-12-03).
- `requirements.md` FR-S2 updated (product owner's OK, 2026-12-03).
