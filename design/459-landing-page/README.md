# #459 Landing page: design

**v2**, 2026-12-14 (UI/UX Designer): a throwaway prototype on the real
frontend, saved as `prototype.diff` and **not** applied to `frontend/`. It uses
the app's own components and styles: `PublicTopBar`, Mantine's theme, the
`SegmentedControl` of the Demo banner ("Vedi come"), `VisibilityBadge`,
`RevealedBadge`, the Note header of `NoteItem`, the orange Reveal button of
`RevealModal`, `#mention` links, the landing's existing `.landing-*` classes.
v1 (static HTML drawn from the tokens only) is in `v1/`, with why it was rejected.

| File | Screen |
|---|---|
| `today-landing.png`, `today-doc-master.png`, `today-doc-marco.png` | The app today: the landing, and the Demo's "Hoshino Mirai" as the Master and as Marco |
| `A-desktop.png`, `A-phone.png` | **A, Archivio**: hero on two columns, message left, live preview right; Per chi gioca, Invece di… (table), Cosa puoi fare, one sign-in call |
| `B-desktop.png`, `B-phone.png` | **B, Il segreto al centro**: centred hero, the live preview as the page's centrepiece; comparison in three sentences; features as one line of links |
| `C-desktop.png`, `C-phone.png` | **C, Due sguardi**: the Master's and a Player's view of the same Document side by side; Reveal on the left shows the Note on the right |
| `state-marco.png` | B, the preview as Marco: "Cosa nasconde" is gone, nothing hints at it |
| `state-revealed-marco.png` | B, after Rivela, as Marco: the Note with the Rivelato badge and a red rule on its left |

## Try it

```bash
git apply design/459-landing-page/prototype.diff
cd frontend && npx vite --port 5173 --strictPort
```

Open `http://localhost:5173/?v=a`, `?v=b` or `?v=c` signed out (no backend
needed). Undo with `git apply -R design/459-landing-page/prototype.diff`.
Texts are hard-coded Italian in the prototype; the Developer moves them to the
locale files.

## The live preview (all directions)

- The real Document layout of "Hoshino Mirai" from the Demo Room ("Tokyo by
  Night"): kicker, name, subtitle, visibility badge, `#Tag` links, description
  with `#mentions`, Notes with their header badges, portrait on the right
  (hidden on a phone).
- **Vedi come** Master / Marco / Giulia, the Demo banner's switch. The Master
  sees "Legami" (Stanza, Link relazionale) and "Cosa nasconde" (Solo Master)
  with **Rivela**; a Player sees only "Legami", without the visibility badge,
  as in the app (badges show only to who can edit).
- After **Rivela** a Player sees "Cosa nasconde" with `RevealedBadge`; the
  Master sees it as Stanza. **Ricomincia** and a reload go back to the start.
- A caption under the preview (`aria-live="polite"`) says what changed.
- Static sample data, no request, Demo mode untouched (AC4).

## Decisions

- **Direction A, Archivio** (product owner, 2026-12-14: "Scelgo A Archivio"):
  hero on two columns (message and "Prova la demo" left, live preview right),
  then Per chi gioca, Invece di… (table on desktop, one card per tool on a
  phone), Cosa puoi fare (the 9 features, each opening its tour step), one
  "Accedi e crea una Stanza" strip, footer.
- Not chosen: **B** (centred hero, preview as the centrepiece, comparison in
  three sentences, features as a line of links) and **C** (Master and Player
  views side by side). Their screenshots stay here for reference.
- v1 rejected: it did not look like the real app (see `v1/README.md`).
