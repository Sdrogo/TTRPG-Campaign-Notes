# #459 Landing page: design v1 (rejected)

Mockups v1, 2026-12-14 (UI/UX Designer). Open `index.html`, or the PNGs.
Tokens, fonts and radii from `context/ui-context.md` (dark only); Italian copy;
sample data from the Demo Room ("La notte del Registro", `demoData`).

| File | Screen |
|---|---|
| `A-archivio` | **A, Archivio**: two-column hero, message left, live preview right as an app window; ruled sections Per chi gioca, Invece di… (table), Cosa puoi fare (9 features), one sign-in call |
| `B-segreto` | **B, Il segreto al centro**: short centred hero, the live preview as the page's centrepiece; comparison in three sentences, features as one line of links |
| `C-due-sguardi` | **C, Due sguardi**: the Master's and a Player's view of the same Document side by side (drawn static here); stacked on a phone |
| `D-stati-anteprima` | The live preview's states: Master, Marco, Giulia, after Reveal, keyboard and screen reader, phone |

Each sheet shows desktop (1280 px) and phone (375 px). The previews in A, B and
D work: click or use the arrow keys to change who is looking, Rivela, Ricomincia.

## The live preview

- **Sample**: Document "Hoshino Mirai" with a Room Note ("Legami") and a
  Master-only Note ("Cosa nasconde"), and a list of five Documents: three for the
  Room, "La Collezionista" (Master only) and "Il manga kissa" (private to Marco).
- **Who is looking**: Morgan (Master) sees 5 Documents and 2 Notes; Marco sees 4
  and 1; Giulia sees 3 and 1. Nothing hints at what a Player can't see, as in
  the app; the caption under the preview says it instead.
- **Rivela** (Master only, `--state-warning`, as in the app): the Note becomes
  visible to the Room; a Player then sees it with the "Rivelato" badge and border.
- **Ricomincia** and a reload go back to the Master, nothing revealed.
- Selector: a radio group (Tab in, arrows to move); the caption is an
  `aria-live="polite"` region; no animation under reduced motion.

## Why rejected

Product owner, 2026-12-14: "mi sembra che la UI di questi mockup non rispecchi la UI reale dell'app". The HTML was drawn from the tokens in `ui-context.md` only, without looking at the running app: Notes as boxed cards, tags as chips, a made-up logo, a small portrait. v2 is a prototype on the real frontend instead.

## Decisions (v1)

Waiting for the product owner's choice.

`gen-mockups.js` regenerates the HTML (`node gen-mockups.js .`, run inside the
repository: it inlines EB Garamond from `frontend/node_modules` and the sample
images from `frontend/public/demo`). PNGs: Playwright Chromium, full page,
scaled to 1400 px wide and quantised.
