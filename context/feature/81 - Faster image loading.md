# 81 - Faster image loading

## Goals

- Product owner's report (2026-12-01): images load slowly on Room pages,
  even though the browser cache works.
- Images that are on screen appear first and fast. Images further down the
  page, and the hidden slides of a card's carousel, load only when they are
  about to be seen.
- (Reversed by #534, 2026-12-30.) **No second stored copy of any image** (product owner, 2026-12-01: no
  thumbnails). Every image keeps exactly one file in the bucket, as today.
- No migration, no API change.

## Measured (2026-12-01, the product owner's signed-in browser, production)

Section page "La Città" (Room "Tokyo Tavolo 1"), 148 Document card images:

- 19.8 MB in total; fetching all of them took 45 s (about 3.7 Mbps). The
  product owner's line measures 36 Mbps (speed test).
- The files host (Caddy, then Garage) sends the first byte in about 70 ms, but
  a 351 KB image takes about 1.2 s **even when fetched alone**. So the slow
  part is how fast the bytes arrive, not how many requests are queued:
  the browser already sends them all over one HTTP/2 or HTTP/3 connection.
  Bundling images into one request would not help, and it would lose the
  browser cache for each image.
- Files the site serves itself (not through Garage) come 2-3x faster, but are
  still below the line speed. The server side is checked separately (see
  "Server check").
- Cards show images at about 248x301 px; the stored files are up to 1920 px
  (average 137 KB, largest 650 KB).
- Objects answer with `Cache-Control: max-age=3600`, while the code
  (`OBJECT_CACHE_CONTROL`) uploads new ones with `max-age=86400`.

## Today (what the code does)

- `DocumentCardImages` renders **every** image of a Document: one `<img>`, or a
  Mantine carousel (`loop: true`) with a slide, and so an `<img src>`, per
  image. All have `loading="lazy"`.
- The browser's own lazy loading starts fetching well before an image is on
  screen (Chrome: 1250-2500 px ahead), and on a card grid that covers many
  rows. A looping carousel also puts its hidden slides beside the visible
  one, so they count as close too.
- Nothing tells the browser which images matter first: all of them have the
  same priority.

## Proposal

A. **Carousel: only the visible slide has an image.** A slide gets its `src`
   when it becomes the current slide or the next/previous one (so the arrow
   shows it at once); the others render an empty box of the same size.
B. **Our own "is it near the screen" check** (an `IntersectionObserver`
   per card image box, margin one screen height) instead of the
   browser's default distance, for card images. A card's image gets its
   `src` only when the card comes near the screen.
C. **On-screen first**: the images of cards visible when the page opens get
   `fetchpriority="high"`; the others `low`.
D. **Same file, same link**: nothing changes in the bucket or in the signed
   links, so the browser cache keeps working as today (see the "Image
   cache (2026-11-23)" entry in `progress-tracker.md` and "bucket is
   private" in `architecture.md`: links stable per UTC day).
E. **Cache header for existing objects** (optional, needs the product
   owner's OK because it touches production data): rewrite the
   `Cache-Control` of the objects still at `max-age=3600` to `max-age=86400`
   with a one-off script. No new copies.

Expected effect on the measured page: at open, only the visible cards' first
images (about 15-20, 2-3 MB) instead of up to 148 (20 MB).

## Server check (not code; asked of the product owner)

Read-only commands on the production VPS, to see why Garage sends slowly
(CPU, disk, or network, such as Caddy's QUIC UDP buffer being too small):

```
docker stats --no-stream
docker compose -f /opt/exlibris/compose.yaml logs caddy 2>&1 | grep -i "buffer size" | tail -3
sysctl net.core.rmem_max net.core.wmem_max
```

Any server change found from them gets its own ticket.

## Out of scope

- Thumbnails or any other second copy of an image.
- Bundling images into one request.
- The image viewer and the Document page gallery (they show one image large).

## Tests

- Unit: a carousel with 5 images renders a `src` only on the current slide
  and its neighbours; moving to the next slide gives it a `src`.
- Unit: a card image outside the observed margin has no `src`; it gets one
  when it intersects.
- Manual, on staging: a Section page with many cards opens with only the
  visible images requested (browser Network tab).

## Built (2026-12-01)

- `hooks/useNearScreen.ts`: watches one element with `rootMargin`
  `100% 0px 100% 0px`; reports `near` (once, stays true) and `onScreen`
  (it was inside the viewport when first seen). Without
  IntersectionObserver everything counts as near and on screen.
- `DocumentCardImages` (Document cards, Room cards, landing cards): until
  near, every slide is an empty box (`card-image-pending`), no `<img>`. Then
  the single image, or the carousel's current slide and its two neighbours
  (the carousel loops), get their `<img>`; `onSlideChange` adds the new
  neighbours, and slides already loaded stay. `fetchPriority` is `high` for
  the first slide of cards on screen at first sight, `low` otherwise.
  `loading="lazy"` is gone: the gating replaces it, and it would hold back
  the neighbour slides that sit beside the card.
- Tests: the global IntersectionObserver stub in `test/setup.ts` reports
  every `useNearScreen` element as on screen at once, so existing tests see
  images as before; `DocumentCardImages.test.tsx` uses a manual observer for
  the new cases.
- Not done: E (Cache-Control rewrite of old objects) waits for the product
  owner's OK.

## Server finding (2026-12-01)

After the release the images were still slow. Tests by the product owner:
`curl.exe` (TCP, so not QUIC) from home fetched a 161 KB file in 1.4 s
(about 1 Mbps); the staging VPS fetched it from production in 0.17 s. So
the route from the production VPS to home connections is lossy and Linux's
default `cubic` collapses on it. Switching the production VPS to **BBR**
(`fq` qdisc) cut the browser times to about 100 ms (Caddy) and 120 ms
(Garage), 3-4x faster. Switched on by hand in production (not yet
persisted across reboots; staging still on `cubic`); see `architecture.md`
→ Environments. A CDN and OVH Object Storage were
considered; neither is needed for now (Object Storage would sit as far away).
