# #476 Session 0 steps (Questions, DDI, Polls): design

Mockups v2, 2026-12-20 (UI/UX Designer). Open `index.html`, or the PNGs.
Tokens, fonts and radii from `context/ui-context.md`; Italian copy; Demo data
("La notte del Registro": Morgan Master, Marco and Giulia Players). The
header and the step bar are drawn dimmed: they don't change.

| File | Screen |
|---|---|
| `01-step-frame` | The shared frame: title and Master actions, Settings closed, the table strip |
| `02-questions` | Questions: Master (everything open), Player answering, Player done |
| `03-ddi` | DDI: Master, Settings, Player to accept / changed / accepted |
| `04-polls` | Polls: Player voting (live; secret and anonymous), Master (closed; secret open) |
| `05-editors` | Edit questions, Edit polls: folded rows, rules locked once voted |
| `06-phone` | 375 px: Questions A (column) and B (one at a time), DDI, Polls, full-screen editors |
| `07-tool-blocks` | The tools in a Section, desktop and phone |
| `08-states` | Empty, no Players, loading, error, long text, View as Player |

## Decisions

- **Questions on a phone: A, all questions in a column with a fixed bottom bar**
  (product owner, 2026-12-20: "A, in colonna"). Rejected: **B, one question at
  a time** (still drawn in `06-phone`, middle), because at the table Players
  jump between questions while they talk and B hides the whole picture.
- **Poll results keep each choice's details** (product owner, 2026-12-20:
  "vorrei che nel sondaggio, nella schermata in cui vengono mostrati i
  risultati, i dettagli delle risposte diverse sia visibile"): the turned card
  shows title, description, share, vote count and, when the viewer may see
  names, who voted. v1 (description folded away, names only in a tooltip) is in
  `v1/`.
- Everything else in v1 was accepted as drawn.

`gen-mockups.js` regenerates the HTML (`node gen-mockups.js .`); the PNGs come
from headless Edge (`--screenshot`, window sizes as in each sheet).
