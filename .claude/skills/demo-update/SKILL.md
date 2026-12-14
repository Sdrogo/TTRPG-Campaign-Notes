---
name: demo-update
description: Decide whether a user-visible change needs the Demo (spec 64) updated - sample Room data, a guided-tour step, a landing-page feature card - and make that update. Use when writing a ticket's Demo section, before opening the PR of any user-visible feature, and when QA checks a ticket that says the Demo changes.
---

# Demo update

The Demo is the real app over a sample Room kept in the browser, with a
guided tour and the landing page's feature cards pointing into it. Spec 64
(`context/feature/64 - Demo refresh.md`) found it far behind the app after
18 specs nobody had added to it; the rule since then
(`context/ai-workflow-rules.md` -> Keeping Docs in Sync) is that **every
user-visible feature says what it does to the Demo**, and the tracker
entry carries a "Demo" tick.

## Where things live

| Piece | File |
|---|---|
| On/off flag, sample Room id, start path | `frontend/src/lib/demo/demoMode.ts` |
| Sample data (Documents, Notes, Comments, versions, Session 0, ...) | `frontend/src/lib/demo/demoData.ts` (`demoData(language)`) |
| In-browser backend answering the API | `frontend/src/lib/demo/demoBackend.ts` (`demoFetch`) |
| Tour steps | `frontend/src/lib/demo/tour.ts` (`TourStepId`), texts `tour.steps.<id>.title/body` in `frontend/src/i18n/locales/` |
| Landing feature cards | `frontend/src/pages/LandingPage.tsx` (each card has a `tour` step) |
| Sample images | `frontend/public/demo/*.webp` |
| Tests | `frontend/src/test/lib/demoBackend.test.ts`, `tour.test.tsx`, `components/demo/` |

## Decide (Product Owner, in the ticket's Demo section)

Answer three questions, each "yes, what" or "no, because":

1. **Sample data**: would a visitor see the feature in the sample Room
   today? If the page would be empty, or `demoFetch` has no answer for the
   new route (it would fail in read-only mode), it needs data.
2. **Tour step**: is it one of the things a new visitor should be shown?
   Big, visible features yes; refinements of an existing step no.
3. **Landing card**: is it big enough to sell the product (a new area,
   not a tweak)? Usually no.

"No" for all three is fine for a backend-only change, a bug fix, a
setting or a refinement: say so with the reason.

## Build (Developer)

- New route the feature calls: answer it in `demoFetch`, with writes
  refused the way the others are (the Demo is read-only).
- Sample data in **every language** `demoData` builds, consistent with the
  existing cast (the Master and the two Players); visibility examples should
  show something a Player can't see.
- A tour step: add its id to `TourStepId` in the right order, its texts in
  every locale, and a target the step can point at.
- Tests next to the existing ones; the coverage gate stays at 100%.
- Tracker entry: `Demo: done (<what>)` or `Demo: not needed (<why>)`.

## Check (Tester)

Open the Demo with no backend (see `run-dev-stack`), find the feature in
the sample Room, run the tour to the new step, switch to a Player's view
when visibility is involved, and try it in a second language.
