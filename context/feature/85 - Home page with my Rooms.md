# 85 - Home page with my Rooms

## Goals

- Product owner's request (2026-12-08): "Vorrei vedere la UI/UX della pagina
  principale. Non mi convince del tutto. Non mi piace il listone delle
  feature e non mi piace che non ci sia proprio nessun riferimento alle Room
  per chi ne ha già diverse. Potrebbe essere interessante introdurre una card
  dove puoi accedere alle tue Room, magari divise tra Quelle da Master e
  quelle da player."
- Then, on the mockups: "se in questo mockup clicco Accedi dalla top bar,
  voglio che vada direttamente alla pagina d'accesso", and "implementiamolo".
- Mockups: HTML prototype `home-redesign/index.html` in the project files
  (screens A, B, new user, visitor, sign-in page; desktop and phone), images
  `home-redesign/{desk,phone}-{a,b,c,d,e}.png`. Variant A was chosen.
- **Out of scope** (product owner): a "currently active" flag on a Room to
  put it first. The Rooms card is where it would show later.
- **Frontend only, no migration, no API change.**

## Today (before this ticket)

- `/` (spec 45_1) is the same landing for everyone: a tall hero with a large
  title and a big faded logo, a numbered list of nine features ("I"), three
  steps ("II"), and for a visitor the sign-in block ("III"). A signed-in user
  gets the app header and an "Open my Rooms" button, nothing about their
  Rooms.
- Signing in has no page of its own: "Accedi" in the top bar, the Demo
  banner, an invite link and every protected page scroll or link to the
  landing's `#sign-in` block at the bottom.
- After the sign-in round trip the user lands on `/rooms`.

## Decisions

### 85_1 - Home for a signed-in user (`/`)

1. **Heading**: `PageHeading` titled "Bentornato, {name}" (h1 at the usual
   size), description "The shared notebook of your campaigns"; actions
   "Prova la demo" (subtle, from `sm`) and **"Crea Stanza"** (filled, opens
   the same `CreateRoomModal` as My Rooms).
2. **"Le tue Stanze" card** (`HomeRoomsCard`): one bordered panel with a
   header ("Le tue Stanze", link "Tutte le Stanze (n)" to `/rooms`), two
   columns **"Da Master"** and **"Da Player"** with a count each, side by
   side when the card is at least 640 px wide (container query), one under
   the other otherwise. A column with no Room is left out; when the user
   plays only one role the card has a single column.
3. **Rows, not Room cards** (the Room card's design is unchanged): each row
   is one link to the Room's home (`/rooms/:id`), with a 44 px square
   thumbnail of the Room's image (or its initial on the raised surface), the
   name in the display font, the game system dimmed, an "Admin" badge for an
   Administrator, and a caret. The Room's actions (setup, invite, duplicate,
   leave) stay in the "⋮" menu of My Rooms.
4. **At most 5 rows per column (3 below `sm`)**, then "+ altre n" linking to
   `/rooms`.
5. **Order: last opened first**, remembered on this device: opening any page
   of a Room records it (`lib/recentRooms.ts`, `localStorage`
   `ttrpg.recentRooms`, at most 50 ids, newest first); Rooms never opened here
   follow by name. Nothing goes to the server.
6. **Archived Rooms** are not listed; the card's footer says "n Stanze
   archiviate" with a link to `/rooms`.
7. **A user with no Room** sees the same card with two choices: "Guidi una
   campagna?" (Crea Stanza) and "Giochi in una campagna?" (ask the Master for
   the invite link), and a footer "Prova la demo guidata".
8. Below the card, one slim line points to the Demo. The feature list, the
   steps and the hero are gone for a signed-in user.

### 85_2 - Landing for a visitor (`/`)

9. **Shorter hero**: no big logo, title at 2.125 rem (1.75 rem on a phone),
   the intro, "Prova la demo" (filled) and "Accedi".
10. **Features as a compact grid**: nine entries (icon, title, one line), three
    columns, two on a phone with the title only; each entry is a link to its
    Demo tour step (spec 45_3, same steps as before).
11. **Steps** in one row of three short items, then a slim "Ready to start
    your campaign?" line with "Accedi". The provider buttons leave the
    landing.

### 85_3 - Sign-in page (`/login`)

12. **New page `/login`** (`LoginPage`): the visitor top bar, then one centred
    panel with the logo, "Accedi a Ex Libris", "Scegli come entrare. Se è la
    prima volta, l'account si crea da solo.", the provider buttons
    (`SignInButtons`, Google filled first, D-07), "Torna alla home" and
    Privacy. A signed-in user opening `/login` goes to `next` or `/`.
13. **Every "Accedi" goes there**: the landing's top bar and hero, the Demo
    banner and tour end, the invite and friend pages, `SignInRequired`.
    `SignInRequired` passes the page it was shown on as `?next=`; `/#sign-in`
    links (old bookmarks) redirect to `/login`.
14. **After signing in**: the backend still returns to `/`. A failed or
    cancelled sign-in (`/?signInError=1`) goes on to `/login?signInError=1`,
    which shows the error. A successful one goes on to a pending invite or
    friend link first (as today), else to the saved `next` page (only a
    same-site path), else stays on the new home.

## Tests

- Home: heading and Crea Stanza; the card splits Rooms by role with counts;
  Admin badge; rows link to `/rooms/:id`; the last-opened order; at most 5 per
  column with "+ altre"; archived Rooms counted, not listed; a single column
  when the user has one role; the empty state with two choices.
- `recentRooms`: records, moves to front, caps, survives broken storage.
- Visitor landing: no provider buttons, nine feature links to the tour steps,
  "Accedi" links to `/login`.
- `/login`: providers, Google filled, error alert with `signInError`, a
  signed-in user is sent on, `next` is saved and used after sign-in, an
  outside `next` is ignored.
- `HomePage`: `signInError` goes to `/login`, `#sign-in` goes to `/login`,
  the pending invite still wins, then `next`, then the home.

## As built

Built 2026-12-08 as decided, with these details:

- **Greeting**: "Ciao, {name}" instead of the mockup's "Bentornato, Andrea",
  so it reads the same whoever signs in (Italian "Bentornato" is gendered);
  "La tua home" when the profile has no name.
- **Files**: `pages/SignedInHome.tsx`, `components/home/HomeRoomsCard.tsx`,
  `pages/LoginPage.tsx`, `components/PublicTopBar.tsx` (the visitor bar, out
  of `LandingPage`), `lib/recentRooms.ts` + `hooks/useRecordRoomVisit.ts`
  (called in `App`: any `/rooms/:roomId/...` path counts), `next` helpers in
  `lib/pendingInvite.ts` (`savePendingNext`, `readPendingNext`,
  `isSafeNextPath`, `loginPath`).
- **`next`** is saved when `/login` opens (cleared when it has none) and used
  only right after a sign-in started on this tab (a failed sign-in is sent to
  `/login` with it, so a retry still goes back); the pending invite and
  friend link still win. `next` must start with one `/`, not `//`, `/\` or
  `/login`; `/` is left out of the link.
- **Archived Rooms**: nothing in the app sets a Room archived today; the card
  handles it like the header burger does (counted, not listed).
- **Strings**: `home.*` and `login.*` in the 12 languages; `landing.features.*.text`
  became `.short` (one line), `landing.openMyRooms` and `landing.signInTitle`
  are gone. Spanish, French and Portuguese use neutral wording for "ready to
  start".
- **Tests**: `HomePage.test.tsx` rewritten, `LoginPage.test.tsx`,
  `recentRooms.test.ts`; the trail guard lists the new top-level openers.
- Screenshots of the built pages: `home-redesign/built/` in the project files.
