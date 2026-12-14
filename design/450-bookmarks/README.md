# #450 Bookmarks: design

Mockups v1, 2026-12-14 (UI/UX Designer). Open `index.html`, or the PNGs.
Tokens, fonts and radii from `context/ui-context.md`; Italian copy.

| File | Screen |
|---|---|
| `01-placement` | Where the list opens: A top-bar button (chosen), B right-edge tab (rejected) |
| `02-panel-desktop` | The Bookmarks panel, desktop, a Player's view |
| `03-actions` | Drag to reorder, a bookmark's ⋯ menu, new group, a group's menu |
| `04-spotlight-master` | The Master's "Metti in evidenza" dialog and the toast after it |
| `05-phone` | Phone: panel, "Riordina" mode, the move-to-group bottom sheet |
| `06-states` | Empty, loading, error; a Player before and after a Reveal |

## Decisions

- **Placement A, top-bar button** (product owner, 2026-12-14: "Pulsante in alto (A)").
  Rejected: **B, a tab on the right edge** mirroring the Room Index, because it
  would cover the geographic map's and the split view's controls on the right,
  and add a second edge tab on phones.
- Everything else in v1 was accepted as drawn.

`gen-mockups.js` regenerates the HTML (`node gen-mockups.js .`); the PNGs come
from headless Chrome at the sizes listed in the handoff comment on #450.
