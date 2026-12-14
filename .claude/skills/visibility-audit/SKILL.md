---
name: visibility-audit
description: Trace every read and write path a change touches to the visibility filter and the role/ownership checks, against Invariants 1-7 of context/architecture.md. Use when reviewing or finishing a PR that adds or changes a backend route, a query, a list, a count, a search, an export/PDF, a bot route or a realtime event over Room-scoped data.
---

# Visibility audit

A wrong answer here is a security bug, not a cosmetic one: a Player seeing
a `master` or `private` Document, or a Note of another Room. Work from the
diff (`gh pr diff <pr>` or `git diff origin/staging...`), one path at a time.

## Where things live

- Visibility rules: `backend/app/domain/visibility.py`
  (`is_document_visible`, `is_note_visible`, `is_comment_visible_in_thread`,
  `visible_document_images`) and per-feature filters in the domain modules
  (`clocks.py` `visible_clock`, `geographic_maps.py` `visible_geo_board`,
  `relationship_maps.py` `is_map_visible` / `visible_cards`, ...).
- Route-side helpers that apply them: `backend/app/api/access.py`
  (`require_membership`, `get_visible_document`, `visible_documents`,
  `get_owned_document`).
- Rules themselves: `context/requirements.md` section 8 (`VR-` IDs) and
  `context/architecture.md` -> Auth and Access Model, Invariants.

## For every read path in the diff

1. Find the route (`backend/app/api/`) and write down what it returns.
2. It starts with `require_membership` (or the bot equivalent in
   `app/api/bot.py`): roles are per Room (D-06). A user id from the token,
   never from the request body.
3. Every Document, Note, Comment, image, map card or clock in the response
   went through its visibility function **before** the response is built.
   Watch the indirect ones: counts, "has more", search snippets,
   backlinks and mentions, Tag counts, unread badges, version history,
   exports and PDFs, realtime messages, error messages.
4. Something the caller can't see answers **404, not 403** (VR-07): the
   error must not reveal that it exists.
5. Comments and replies use the **effective** visibility (their own
   intersected with every parent), Invariant 3.
6. "View as" (`domain/view_as.py`) narrows, never widens.

## For every write path

1. Role and Ownership checked **before** the change (Invariant 6); the
   Master counts as implicit Owner (Invariant 4, `domain/documents.py`
   `is_owner`).
2. No change can leave a Room without a Master or Administrator
   (Invariant 5).
3. Visibility changes, Reveals, role changes and Ownership transfers write
   the AuditLog in the **same transaction** (Invariant 7).
4. A reply never gets a wider visibility than its parent (Invariant 3).
5. A new table: RLS enabled plus the `backend_only_deny_clients` policy in
   its migration (`tests/test_database_security.py`).

## Prove it

Reading is not enough for a new path. Point to (or ask for) a test in
`backend/tests/` where a **Player** asks for a `master`, `private` and a
`selective` item not granted to them, and an item of **another Room**, and
gets nothing. No such test is a finding.

## Report

Per path: route, what it returns, the filter it goes through (file:line),
the test that proves it, verdict. List missing filters and missing tests
as findings with the fix.
