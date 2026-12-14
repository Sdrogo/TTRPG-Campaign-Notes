# #452 Clocks: design

Mockups v1, 2026-12-14 (UI/UX Designer). Open `index.html`, or the PNGs.
Tokens, fonts and radii from `context/ui-context.md`; Italian copy; Demo data
("La notte del Registro").

| File | Screen |
|---|---|
| `01-page-desktop` | The Clocks page, Master, desktop: Da approvare, Gruppi, Fuori dai gruppi, Conclusi |
| `02-details` | Clock details: A side Drawer (recommended), B expand in the grid; Master and Player |
| `03-card-states` | The new card in every state, the live step update, the card in a Section block |
| `04-clock-dialog` | New clock and Edit: essentials first, four folding sections with summaries |
| `05-rules-dialog` | Rules in three tabs, one sentence per preset and per choice |
| `06-phone` | 375 px: page, details as a bottom sheet, full-screen dialogs |
| `07-states` | Empty, loading, error, View as Player, a clock with nothing written, Archived open |

## Decisions

- **Details in a side panel, A** (product owner, 2026-12-14: "A"). Rejected:
  **B, a row that opens inside the grid** (still drawn in `02-details`, right),
  because it pushes the following cards down while marking, turns into a very
  long card on a phone, and its two columns don't fit inside a narrow group.
- Everything else in v1 was accepted as drawn.

`gen-mockups.js` regenerates the HTML (`node gen-mockups.js .`); the PNGs come
from headless Edge (`--screenshot`, window sizes as in each file's frame).
