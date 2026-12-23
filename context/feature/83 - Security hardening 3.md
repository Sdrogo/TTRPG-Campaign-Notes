# 83 - Security hardening 3

Status: **ticket, to confirm** (2026-12-05). Nothing built yet.

## Goals

- Product owner's request (2026-12-05), after the review of what protects
  the API and its headers: "ok, implementiamo i punti 1, 2 e 3", meaning the
  three weak spots that review listed:
  1. **Rate limits**: the counters live in the backend process, so they reset
     on every deploy and would break with a second worker; reads (`GET`) have
     no limit at all.
  2. **Frontend CSP**: `style-src 'unsafe-inline'` and `img-src https:` are
     wider than the app needs.
  3. **HSTS**: one year, without `includeSubDomains` or `preload`.
- Nothing the user sees changes. The bulk uploads (vault import, multi-image
  upload) must keep working, as for ticket 72.

## What there is today

- `app/domain/throttle.py::Throttle`, an in-process sliding window, used by
  `WRITE_THROTTLE` (600 writes a minute per user, in
  `app/auth/dependencies.py::get_current_user`), the six groups of
  `app/api/rate_limits.py`, `SIGN_IN_THROTTLE` and `REFRESH_THROTTLE` (per
  client address, `app/api/auth.py`) and the image search throttle (30 a
  minute, `app/api/image_search.py`).
- `deploy/Caddyfile`, frontend site:
  `style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:`.
  Spec 72 gave the reasons: Mantine writes `<style>` elements (its CSS
  variables, responsive props), emoji-mart injects its styles, and images
  came from Supabase, Openverse and the sign-in providers.
- Every site sends `Strict-Transport-Security "max-age=31536000"`.

## Decisions (proposed defaults, to confirm)

### Rate limits in Postgres (G1)

1. **One table, `rate_limit_hits`**, `UNLOGGED` (no write-ahead log: fast,
   and losing the counts in a database crash is harmless): `scope` (text: the
   limit's name, such as `write`, `read`, `upload`, `sign_in`), `key` (text),
   `window_start` (timestamptz), `hits` (integer); primary key
   `(scope, key, window_start)`. Backend-only, like every table. One
   migration.
2. **Same limits, same answers**: every `Throttle` keeps its limit and
   window, and a refusal is still 429 with `Retry-After` and the same
   message. `Throttle` becomes an interface with two implementations: the
   Postgres one in the app, the in-memory one kept for unit tests of pure
   rules.
3. **Algorithm: sliding window by two fixed windows** (the usual
   approximation): one `INSERT ... ON CONFLICT DO UPDATE SET hits = hits + 1
   RETURNING` on the current window, plus the previous window's count, in one
   statement. Estimate = previous × (share of the window not yet elapsed) +
   current. Over the limit → 429; `Retry-After` is the seconds until the
   estimate falls under the limit (at most one window). Unlike today, a
   refused call is counted too, so a client that keeps hammering stays
   refused until it stops.
4. **Keys**: the user id for signed-in limits. For the per-address limits
   (sign-in, refresh) the key is an HMAC of the address with
   `AUTH_TOKEN_SECRET`, never the address itself, so the table holds no IP.
5. **Its own short transaction on the request's own connection**: the
   check runs in the request's database session, before the route has done
   anything, and is committed at once. So a request that later fails or
   rolls back is still counted, and no second connection is taken from the
   pool (still 5 + 2): the extra cost is one statement, not one checkout.
6. **If the database doesn't answer**:
   - **Signed-in limits fail open** (the call goes through, a warning is
     logged): the request needs the database anyway, and a counter must not
     be one more way for the app to fail.
   - **Sign-in and refresh fail closed** (503): they are the limits that
     slow guessing by an anonymous client, so a slow or saturated database
     must not turn them off. A real outage breaks sign-in anyway.
7. **Clean-up**: rows older than twice the longest window (2 hours) are
   deleted every 10 minutes by the existing background sweep
   (`run_flusher`, ticket 75). The daily backup skips the table's data
   (`pg_dump --no-unlogged-table-data` would do it; `UNLOGGED` data is
   meaningless after a restore anyway).
8. **A read limit**: every `GET`/`HEAD` of a signed-in user counts against
   `read`, **1,200 a minute per user** (20 a second on average). The
   heaviest page today (a Room page with its Sections, maps and live
   updates) makes a few dozen requests at load, so a normal user stays far
   below it; a script scraping the API doesn't. Counted in
   `get_current_user` like the write limit, "View as" included (it is
   reads only). The live streams count once, when they open.
9. Routes without sign-in keep what they have: `/health*` nothing (Caddy
   and the monitors), sign-in and refresh their per-address limits.
10. Docs: `architecture.md` (the Throttle notes under Image search and spec
    72), the privacy notice only if it names in-memory counters (it says
    "rate limits", which stays true).

### Frontend CSP (G2)

11. **`img-src` closed to the hosts we use**:
    `img-src 'self' data: blob: {$FILES_HOSTS} https://api.openverse.org`.
    Every stored image (Document, Comment, Room, avatar, map) is a signed
    link on the files host; the sign-in providers' pictures are copied into
    our storage at first sign-in, never linked; Openverse thumbnails come
    from `api.openverse.org/v1/images/{id}/thumb/`; Markdown images are
    links, not `<img>` (spec 48). Old Supabase links in old exports are
    rewritten by the import, not shown.
12. **`<style>` elements only with a per-request nonce**:
    - Caddy makes a nonce per request (`{http.request.uuid}`) and puts it in
      the CSP header and, through the `templates` directive on `index.html`
      only, into a `<meta name="csp-nonce">` tag.
    - The nonce is `{http.request.uuid}`, a random (v4) UUID Caddy makes
      for each request; that randomness is what the design relies on.
    - The templated response is every one that ends in `index.html`, the
      SPA fallback included (`try_files {path} /index.html` rewrites
      `/rooms/...` there), so `templates` runs after the rewrite, not only
      for a request for `/index.html`.
    - It must never be reused: `Cache-Control: no-store` (not `no-cache`)
      and no `ETag` or `Last-Modified`, so no `304` or stored copy is ever
      paired with a fresh header nonce. `/assets/*` keep their year-long
      cache (no nonce in them).
    - The app reads it at start and gives it to Mantine
      (`MantineProvider getStyleNonce`), so Mantine's `<style>` elements
      carry it.
    - The policy:
      `style-src 'self' 'nonce-…'; style-src-elem 'self' 'nonce-…';
      style-src-attr 'unsafe-inline'`.
      `style` **attributes** stay allowed: React sets them through the DOM,
      many libraries (React Flow, dnd-kit, Mantine) rely on them, and an
      attribute can't load anything or select other elements. What closes
      is injected `<style>` blocks, the part a CSS-injection attack needs.
    - In `npm run dev` (Vite, no Caddy) the tag holds the template text,
      which the app ignores: no nonce, no CSP, as today.
13. **emoji-mart**: its picker injects styles in its own shadow DOM. If the
    walk-through shows it blocked, the fallback is to pass it the nonce
    too if it supports one, or else keep `'unsafe-inline'` in
    `style-src-elem` only for that and say so here. Decided in 83_2 from
    what the browser reports, not guessed now.
14. **Report-only first, as in ticket 72**: 83_2 keeps the enforced policy
    as it is and adds the stricter one as
    `Content-Security-Policy-Report-Only`. Before the PR, Claude runs the
    built app with that policy under Playwright on the main pages and fixes
    what it reports. The product owner then does the usual walk-through on
    staging with the console open (sign-in, a Room, a Document with images,
    the emoji picker, an Openverse search, a map, Session 0, PDF preview).
    83_3 makes it the enforced policy, still on staging, before the release.

### HSTS (G3)

15. **`Strict-Transport-Security "max-age=63072000; includeSubDomains;
    preload"`** (two years) on every site: frontend, `www` redirect, API and
    files. Caddy already answers every name only over HTTPS and redirects
    port 80.
16. `includeSubDomains` makes browsers refuse plain HTTP on **every**
    subdomain of `exlibris.world`, present and future. Before the release
    the product owner checks the DNS records at Hostinger: every name must
    be served by one of our Caddy servers (or not answer HTTP at all, such
    as mail records). Anything else on a subdomain would have to use HTTPS
    from then on.
17. **Preload list submission is a separate, manual step** for the product
    owner at hstspreload.org, after the header has been live for a few
    days. It is hard to undo: leaving the list takes months to reach
    browsers. The `preload` word in the header does nothing on its own.
18. `caddyFrontendHeaders.test.ts` and a new check for the API and files
    sites pin the new value.

## Units

- **83_1** Rate limits in Postgres + read limit (G1, Decisions 1-10). One
  migration, `db-migration` label.
- **83_2** HSTS (G3) + stricter CSP as report-only, the nonce in Caddy and
  Mantine (G2, Decisions 11-14). No migration.
- **83_3** Stricter CSP enforced, after the product owner's walk-through.

83_1 and 83_2 can be one PR or two; 83_3 is its own small PR.

## Tests

- `Throttle` (Postgres): limit reached → 429 with `Retry-After`; previous
  window weighted; separate keys and scopes; refused calls counted; a
  database error lets the call through; clean-up deletes only old rows.
- `get_current_user`: `GET` counts against `read`, writes against `write`,
  "View as" reads count; the existing rate-limit tests pass unchanged
  (`conftest._fresh_rate_limits` empties the table).
- Sign-in and refresh: the stored key is not the address.
- Caddyfile tests: `img-src`, `style-src*`, the report-only header, HSTS on
  the four sites; `caddy validate` in CI as today.
- Against a local Caddy (manual, result in the PR): the nonce in the header
  equals the one in the page on `/` and on a deep route such as
  `/rooms/x`, changes on every request, and the page comes with
  `no-store` and without `ETag` or `Last-Modified`.
- Frontend: the nonce is read from the meta tag, ignored when it is the raw
  template; Mantine gets it.
- Playwright run of the built app under the report-only policy (manual,
  before the PR; result in the PR).

## Risks

- A forgotten image source or style injection breaks a screen: covered by
  report-only first and two walk-throughs.
- One more database round trip per request (well under a millisecond on
  the same server; the table is small and unlogged).
- `includeSubDomains` and the preload list bind every future subdomain to
  HTTPS (Decisions 16-17).

## Questions for the product owner

1. Read limit: 1,200 a minute per user (Decision 8)?
2. Is every subdomain at Hostinger served by our servers (Decision 16)?
3. Submit to the HSTS preload list later (Decision 17), or keep the header
   only?

## Out of scope

- Limits for anonymous traffic by address beyond sign-in and refresh (it
  gets 401 before any database work).
- CSP reporting endpoint (the console is enough for one tester).
- The API's own CSP and headers (already `default-src 'none'`).
