# 89 - Room key for Elder Bot (Documents on stream)

Status: **proposed** (2026-12-09), awaiting the product owner's confirmation
of Q1-Q5 below. No code yet.

## Goals

- Product owner's request (2026-12-09): "Ho questo progetto Elder Bot che
  uso per una mia partita di Vampiri la Masquerade. Permette di definire le
  schede, le collega ad un bot e mi restituisce un layout da mostrare a
  schermo, con webcam e risultati dei tiri. Sarebbe bello avessi dei comandi
  per collegare una Room di Exlibris e poter stampare immagini ed info di
  Documenti all'interno della Room a schermo (come faccio ora per i tiri dei
  dadi)."
- A Master links one Ex Libris Room to an Elder Bot Chronicle once, then
  during play puts a Document (picture, name, subtitle, a few lines of text)
  on the OBS scene with a Discord command, the way a roll lands in the roll
  box today, and takes it off again.
- Nothing the Players have not been shown can reach the stream by mistake.
- The key a bot holds can only read, only one Room, and can be revoked.

## Today

Ex Libris:

- Every API route takes the caller from a 15-minute HS256 access token
  (`app/auth/tokens.py`, `CurrentUserDep`), renewed with a refresh token in
  the browser. There is no long-lived token, API key or service account, so
  a bot has no way to sign in.
- Reads a bot would need already exist for a signed-in user:
  `GET /rooms/{room_id}/documents` (list with Tags and signed image URLs),
  `GET /rooms/{room_id}/documents/{id}` (detail with Notes and files),
  `GET /rooms/{room_id}/search`. They return everything the caller may see:
  for a Master that is every Document, hidden ones included.
- Images live in the private Garage bucket and are served through signed
  links on `files.exlibris.world`, stable per UTC day.

Elder Bot (separate repository, `Sdrogo/elder-bot`, Node 22 + discord.js +
SQLite, panel and OBS pages served by the bot behind a Cloudflare tunnel):

- `/elder roll` and the other tests call `showRoll()`, which stores the roll
  for the Chronicle (`chronicle_rolls`, `roll_history`); `GET /api/overlay`
  returns it as `roll`, and `overlay/static/frame.js` draws it in the roll
  box of `/scena` (or alone at `/frame?pg=tiro`), polled about every second.
- Scene components (players, Storyteller, roll box) have positions in the
  saved layouts editor (`LayoutItems`, 32x18 grid).
- OBS pages send `img-src 'self'`: every picture (clan symbols, portraits,
  background) is served by the bot itself.

## Proposal

### 89_1 - Ex Libris: Room bot keys (needs a migration)

1. **Room key**: the Master creates a read-only key for one Room from the
   Room **Tools** page, card "Bot e integrazioni": a name ("Elder Bot"),
   then the key is shown **once** (`exl_` + 32 random bytes, base64url) with
   a copy button. The list shows name, first characters, created, last used,
   and "Revoca". At most 5 keys per Room. Only the Master sees the card.
2. Table `room_bot_keys` (id, room_id FK cascade, created_by, name,
   prefix, sha256 hash, created_at, last_used_at, revoked_at). The key itself
   is never stored. Deleting the Room deletes its keys; a Master who stops
   being Master (Room handed over) leaves the keys working until the new
   Master revokes them (shown in the list with who created them).
3. **Own narrow API**, not the existing routes: the key is accepted only on
   `GET /bot/v1/...`, and the existing routes keep refusing it (they only
   accept access tokens). So a leaked key cannot write, cannot reach another
   Room, the account, exports or comments.
   - `GET /bot/v1/room`: Room name and image URL (to confirm the link).
   - `GET /bot/v1/documents?q=&limit=25`: id, name, subtitle, Main Tag,
     favourite image URL; `q` matches name and subtitle, accents ignored,
     names starting with `q` first (for Discord autocomplete).
   - `GET /bot/v1/documents/{id}`: name, subtitle, description (Markdown
     with mentions turned into plain names), Tags' names, images (signed
     URL, favourite first).
   - `Authorization: Bearer exl_...`; 401 for an unknown or revoked key,
     404 for a Document the key may not read. Own rate limit per key
     (120 reads a minute, the limiter of ticket 72/83). `last_used_at`
     written at most once a minute.
4. **What a key can read** (see Q2): by default only what **every Player**
   of the Room sees, that is Documents with visibility `ROOM` (revealed ones
   included once revealed), their images visible to all, no Notes, no
   Comments, no Master-only or Private or Selective Documents.
5. Logged like every other request, without the key (the auth header is
   already never logged). CORS is not opened: the bot calls server to server.
6. i18n: the Tools card in the 12 UI languages.

### 89_2 - Elder Bot: link a Chronicle to a Room

1. **Panel**, Chronicle settings, new box "Ex Libris" (Storyteller only):
   Room link (`https://exlibris.world/rooms/<uuid>...`, any page of the
   Room) and key; "Collega" calls `GET /bot/v1/room` and shows the Room's
   name and image; "Scollega" forgets both. The API address comes from
   `EXLIBRIS_API_URL` in `.env` (default `https://api.exlibris.world`), so
   staging can be used for tests.
2. Table `chronicle_exlibris` (chronicle_id, room_id, key, room_name). The
   key is stored as-is in the bot's SQLite (it has to be sent), like the
   other secrets the bot keeps; the panel never shows it again.
3. The key goes in the panel, not in a slash command, so it never sits in
   Discord's history.

### 89_3 - Elder Bot: show a Document on stream

1. Commands under `/elder doc` (one more group under the single `/elder`):
   - `/elder doc show document:<autocomplete> [image:<n>] [text:<on|off>]
     [public:<bool>]`: puts the Document on the scene of the Chronicle (same
     rule as rolls: channel's Chronicle, else the Storyteller's on air).
     Autocomplete lists the linked Room's Documents (name, subtitle) as you
     type. `image` picks the n-th picture (default the favourite); `text`
     off shows only picture and name. With `public:true` the bot also posts
     an embed in the channel with the picture attached (downloaded, since the
     signed link expires); otherwise the confirmation is ephemeral.
   - `/elder doc hide`: takes it off.
   - Only the Storyteller (and server admins, as today) may use them; see Q4.
2. **What is drawn**: a "Documento" box: picture on top (contain, not
   cropped), name, subtitle, then the description as plain text cut at about
   350 characters with "…" (Markdown stripped, mentions as names). Same
   passe-partout style as the frames; it slides in when it changes, like a
   new roll.
3. **Where**: a new scene component `document` in `LayoutItems` (saved
   layouts editor, can be hidden), default on the left third of the scene
   for the automatic layouts; `/frame?pg=documento` draws it alone for its
   own Browser Source.
4. **Pictures** keep `img-src 'self'`: when a Document is shown, the bot
   downloads the chosen image once (only from the Ex Libris files host,
   image types only, at most 8 MB, 10 s timeout), keeps it with the shown
   Document in SQLite (one per Chronicle, replaced each time) and serves it
   at `/overlay/document-image?...` with the view key, like the portraits.
   The signed link never reaches OBS.
5. **Stream Deck**: `POST /api/overlay/document/hide` with `X-Elder-Token`.
6. If Ex Libris does not answer, the command says so (ephemeral) and the
   scene keeps what it shows.
7. Texts in the bot's 5 languages (en, it, es, fr, de); README and
   `docs/GUIDE.md` updated.

## Questions for the product owner (defaults in bold)

- **Q1 Key per Room or per account?** **Per Room, created by the Master**
  (read-only, revocable, one Room). Alternative: a personal key on the
  Account page that reads every Room the user is in.
- **Q2 What may the bot read?** **Only what every Player sees** (Documents
  visible to the whole Room). Alternative: everything the Master sees, with
  the risk of putting a hidden NPC on stream.
- **Q3 Notes too?** **No**, only Document name, subtitle, description and
  pictures. Alternative: an option to show one Note visible to everyone.
- **Q4 Who can run `/elder doc`?** **Only the Storyteller**. Alternative:
  Players too (still limited to what everyone sees).
- **Q5 Does the box stay?** **Until `/elder doc hide`** or another Document.
  Alternative: it hides by itself after N seconds (set in Scene).

## Tests

- Ex Libris backend: create/list/revoke keys (Master only, 403 for
  Players), key shown once, hash stored; `/bot/v1` with no key, a revoked
  key, another Room's key (401/404); a `MASTER`/`PRIVATE`/`SELECTIVE`
  Document is 404 and absent from the list; images filtered the same way;
  any existing route with a bot key is 401; rate limit 429.
- Ex Libris frontend: Tools card visible only to the Master, key dialog
  shows the key once, revoke.
- Elder Bot: link parsing (any Room URL), link/unlink in the panel
  (Storyteller only, CSRF), autocomplete, `show`/`hide` update
  `/api/overlay`, image download refused from another host or a non-image,
  frame.js renders the box and the standalone frame, Stream Deck hide.

## Effort (Claude's build time)

About 2 hours for 89_1 (migration, routes, tests, Tools card) and about
2-3 hours for 89_2 + 89_3 in Elder Bot.
