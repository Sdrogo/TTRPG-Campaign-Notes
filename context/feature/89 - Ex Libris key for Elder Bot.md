# 89 - Ex Libris key for Elder Bot (Document cards on stream)

Status: **89_1 built** (2026-12-09, migration `c4f8a1d6e2b9`); the product
owner answered Q1-Q5 the same day (see Decisions) and confirmed Elder Bot's
plan (no OBS dock: the panel is used from a normal browser). 89_2 and 89_3
are built in the Elder Bot repository.

## Goals

- Product owner's request (2026-12-09): "Ho questo progetto Elder Bot che
  uso per una mia partita di Vampiri la Masquerade. Permette di definire le
  schede, le collega ad un bot e mi restituisce un layout da mostrare a
  schermo, con webcam e risultati dei tiri. Sarebbe bello avessi dei comandi
  per collegare una Room di Exlibris e poter stampare immagini ed info di
  Documenti all'interno della Room a schermo (come faccio ora per i tiri dei
  dadi)."
- A Master links their Ex Libris account to Elder Bot once, then during play
  picks a Document from a panel and puts its card (picture, name, subtitle,
  Tags, a few lines of text) on the OBS scene, where the roll summary goes
  today, and takes it off again.
- A Document the Players cannot see is clearly marked before it goes on
  stream.
- The key a bot holds can only read, and can be revoked.

## Today

Ex Libris:

- Every API route takes the caller from a 15-minute HS256 access token
  (`app/auth/tokens.py`, `CurrentUserDep`), renewed with a refresh token in
  the browser. There is no long-lived token, API key or service account, so
  a bot has no way to sign in.
- Reads a bot would need already exist for a signed-in user:
  `GET /rooms/{room_id}/documents` (cards with Tags and signed image URLs),
  `GET /rooms/{room_id}/documents/{id}`. They return everything the caller
  may see: for a Master that is every Document, hidden ones included.
- The Room's Documents page shows each Document as a `DocumentCard`:
  images, name, visibility badge, subtitle, Tags, description as plain text
  (clamped), "Played by".
- Images live in the private Garage bucket and are served through signed
  links on `files.exlibris.world`, stable per UTC day.

Elder Bot (separate repository, `Sdrogo/elder-bot`, built by its own Claude
session with the product owner relaying; Node 22 + discord.js + SQLite;
panel and OBS pages served by the bot behind a Cloudflare tunnel):

- `/elder roll` and the other tests call `showRoll()`, which stores the roll
  for the Chronicle (`chronicle_rolls`, `roll_history`); `GET /api/overlay`
  returns it as `roll` (and `rolls` for a tall box), and
  `overlay/static/frame.js` draws it in the roll box of `/scena` (or alone at
  `/frame?pg=tiro`).
- OBS pages send `img-src 'self'`: every picture (clan symbols, portraits,
  background) is served by the bot itself.

## Decisions (product owner, 2026-12-09)

1. **One key per account**, not per Room: no switching keys between Rooms.
2. **The key reads as its owner**: in each Room it sees what that user sees
   with their role there (the Master sees everything). In practice the
   Master uses it, from a dedicated panel on the Elder Bot website.
3. **No Notes**: what is shown is the Document **card** of the Room's
   Documents page.
4. **No new Discord command**: a panel page on the Elder Bot website, for
   the Storyteller.
5. **Same space as the roll summary**: the card replaces the last roll in
   the roll box; it goes away when a new roll comes in, or when the
   Storyteller removes it from the panel.

## Proposal

### 89_1 - Ex Libris: personal bot keys (needs a migration)

1. **Account page**, new card "Chiavi per app e bot": a name ("Elder Bot"),
   then the key is shown **once** (`exl_` + 32 random bytes, base64url) with
   a copy button. The list shows name, first characters, created, last used
   and "Revoca". At most 5 keys per account.
2. Table `api_keys` (id, user_id FK cascade, name, prefix, sha256 hash,
   created_at, last_used_at, revoked_at). The key itself is never stored.
   Deleting the account deletes its keys.
3. **Own narrow, read-only API**: the key is accepted only on
   `GET /bot/v1/...`; every existing route keeps refusing it (they accept
   only access tokens). A leaked key cannot write and cannot reach the
   account, exports, Comments or Notes.
   - `GET /bot/v1/me`: id and display name (to confirm the link in Elder Bot).
   - `GET /bot/v1/rooms`: the Rooms the user is a member of: id, name, image
     URL, the user's role (master/player).
   - `GET /bot/v1/rooms/{room_id}/documents?q=&tag=&limit=50&offset=0`: the
     Documents the user sees in that Room (`is_document_visible`, the same
     rule as `GET /rooms/{id}/documents`), as **cards**: id, name, subtitle,
     visibility, Tags (name, category, main), description as plain text
     (Markdown stripped, mentions as names), played-by member name, images
     visible to the user (signed URL, favourite first). `q` matches name and
     subtitle, accents ignored, names starting with `q` first; sorted by name
     otherwise. Response `{ items, total }`.
   - `GET /bot/v1/rooms/{room_id}/documents/{id}`: the same card for one
     Document.
   - `GET /bot/v1/rooms/{room_id}/tags`: the Room's Tags (id, name,
     category, main), for the Tag filter.
   - The description in a card is plain text cut at 1000 characters, with
     `description_truncated`. Errors are FastAPI's `{ "detail": ... }`.
     Signed image links are on the `S3_PUBLIC_URL` host, no redirects; every
     stored image is WebP.
   - `Authorization: Bearer exl_...`; 401 for an unknown or revoked key, 404
     for a Room the user is not in or a Document they cannot see. Own rate
     limit per key (120 reads a minute, the existing limiter).
     `last_used_at` written at most once a minute.
4. `visibility` is in every card so Elder Bot can mark Documents the Players
   cannot see (`master`, `private`, `selective`) before they go on stream.
5. Logged like every other request, never with the key. CORS stays closed:
   Elder Bot calls server to server.
6. i18n: the Account card in the 12 UI languages.
7. As built: the API keys are in the personal data export (`api_keys`, never
   the key) and deleted with the account; the privacy notice lists them.

### 89_2 - Elder Bot: link an Ex Libris account

1. **Panel**, new page "Ex Libris" (Storytellers only): paste the key,
   "Collega" calls `GET /bot/v1/me` and shows the name; "Scollega" forgets
   it. One key per Storyteller (Discord user). The API address comes from
   `EXLIBRIS_API_URL` in `.env` (default `https://api.exlibris.world`), so
   staging can be used for tests.
2. Table `exlibris_links` (Discord user id, key, display name) plus the last
   Room chosen per Chronicle. The key is stored as-is in the bot's SQLite (it
   has to be sent), like the other secrets the bot keeps; the panel never
   shows it again. It is pasted in the panel, never in Discord.

### 89_3 - Elder Bot: show a Document card on stream

1. **Panel page "Ex Libris"** (a normal browser page, no OBS dock: product
   owner, 2026-12-09): a Room picker (from `/bot/v1/rooms`, the last
   one remembered per Chronicle), a search field and a Tag filter, the
   Documents as cards like Ex Libris'. Documents the Players cannot see carry
   a "Solo Master" / "Privato" / "Selettivo" badge. Each card has **"Mostra
   in onda"**; at the top, what is on air and **"Togli"**. Works in the OBS
   dock too (same panel).
2. **Where**: the **roll box**. The shown card replaces the last roll
   (`/scena`, `/frame?pg=tiro`, saved layouts); a new roll replaces the card;
   "Togli" brings the last roll back. In a tall box with the roll history,
   the card takes the top and the history goes on below it, and the next
   roll removes the card.
3. **What is drawn**: the Ex Libris card: favourite picture (contain, not
   cropped), name, subtitle, Tags as chips, description cut to fit
   with "…", "Giocato da ..." when set. Elder Bot's passe-partout style; it
   slides in like a new roll.
4. **Pictures** keep `img-src 'self'` on the OBS pages: on "Mostra in onda"
   the bot downloads the favourite image once (only from the Ex Libris files
   host, image types only, at most 8 MB, 10 s timeout), keeps it with the
   shown card in SQLite (one per Chronicle, replaced each time) and serves
   it at `/overlay/document-image?...` with the view key, like the
   portraits. The signed link never reaches OBS. Thumbnails in the panel
   load straight from the signed URLs (the panel's CSP gains the files
   host).
5. **Stream Deck**: `POST /api/overlay/document/hide` with `X-Elder-Token`.
6. If Ex Libris does not answer, the panel says so and the scene keeps what
   it shows.
7. Texts in the bot's 5 languages (en, it, es, fr, de); README and
   `docs/GUIDE.md` updated.

## Tests

- Ex Libris backend: create/list/revoke own keys, key shown once, hash
  stored, someone else's key not listed nor revocable; `/bot/v1` with no key
  or a revoked key (401); a Room the user is not in (404); a Player's key
  does not see `master`/`private`/`selective` Documents nor their images, a
  Master's does, with `visibility` set; search and Tag filter; any existing
  route with a bot key is 401; rate limit 429.
- Ex Libris frontend: Account card, key dialog shows the key once, revoke.
- Elder Bot: link/unlink in the panel (Storyteller only, CSRF), Rooms and
  cards, "Mostra in onda" / "Togli" update `/api/overlay`, a new roll
  replaces the card, image download refused from another host or a
  non-image, frame.js renders the card in the roll box, Stream Deck hide.

## Effort (Claude's build time)

About 2 hours for 89_1 (migration, routes, tests, Account card) and about
2-3 hours for 89_2 + 89_3 in Elder Bot.
