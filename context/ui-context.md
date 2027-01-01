# UI Context

## Theme

Dark only, no light mode. Gothic/vampiric technical workspace: a
near-black backdrop with a cold purple undertone, layered surfaces
that read like parchment under candlelight gone digital, and a
single vivid red accent for anything interactive. The mood is
closer to a grimoire or a vampire's study than a generic dark IDE
theme — restrained ornamentation (thin borders, subtle glow on
accent elements), never gaudy or neon.

The public landing page and primary collection pages express that direction
through an editorial "campaign archive" composition: EB Garamond headings at
the usual Mantine heading sizes (the larger display sizes of the first Figma
pass were dropped as too big, Andrea 2026-10-27), ruled sections, small monospaced folio numbers, asymmetric whitespace and
quiet solid surfaces. Avoid generic equal-card marketing grids, decorative
gradients, excessive pills and stock fantasy imagery; hierarchy should come
from typography, spacing and fine borders. Cards may lift subtly on hover, but
the red accent remains a narrow interactive signal rather than decoration.

## Colors

Tokens are defined as CSS custom properties and also registered as
Mantine theme colors (Mantine expects a 10-shade array per color
name; the table below gives the single value each token resolves
to for this app — see the Component Library section for how the
Mantine theme is built from these).

| Role              | CSS Variable        | Value     |
| ------------------ | -------------------- | --------- |
| Page background     | `--bg-base`          | `#0d0a0f` |
| Surface (panels/cards) | `--bg-surface`     | `#17121c` |
| Raised surface (modals/popovers) | `--bg-raised` | `#1f1826` |
| Primary text        | `--text-primary`     | `#e8e3ea` |
| Muted text           | `--text-muted`       | `#9b8ba3` |
| Primary accent       | `--accent-primary`   | `#ea3333` |
| Accent hover/active  | `--accent-strong`    | `#f75555` |
| Border               | `--border-default`   | `#2a2230` |
| Error                | `--state-error`      | `#dc2626` |
| Success              | `--state-success`    | `#4f9c6c` |
| Warning (Reveal / destructive‑adjacent actions) | `--state-warning` | `#c2820a` |
| Master's spotlight (ticket #450) | `--accent-spotlight` | `#e0b25a` |

Notes:
- `--accent-primary` is reserved for interactive elements (links,
  primary buttons, active tab, focus ring) — never used decoratively
  on large surfaces.
- `--state-error` is reserved for errors and destructive actions
  (delete Document, remove member), separate from the red accent.
  In Mantine it is the `danger` colour (spec 57b, 2026-11-02): every
  destructive button, action icon, menu item or badge uses
  `color="danger"`, never Mantine's `red` (#fa5252), which read as the
  accent.
- **Mantine's `dark` scale is built from these tokens** (spec 57b,
  `theme.ts`): 0 `--text-primary`, 2 `--text-muted` (dimmed), 4 #3a3042
  (component borders, input edges), 5 #2c2433 (hover), 6 `--bg-raised`
  (inputs, default buttons), 7 `--bg-surface` (Papers), 9 `--bg-base`; and
  every `Card` sits on `--bg-surface` (`index.css`). No component paints
  Mantine's neutral greys any more.
- All components use these tokens — no hardcoded hex values in
  component code. **One exception: country flags** (the language
  selector, spec 09) keep their official colors. They're content, not
  theme, so they are SVG files in `src/assets/flags/`, not components.
  **Second exception: the map palette colors** (spec 28, 2026-10-13),
  whose standard hexes the product owner chose; since spec 78 (2026-11-27)
  they live in one table with the three color-blind palettes, `PALETTES` in
  `src/lib/palette.ts`, and components only ever use `colorValue(name)`
  (`var(--palette-<name>)`, filled in for the viewer's palette). Standard
  midnight is #5566c8 (3.9:1 on the board) since spec 78.

## Typography

| Role              | Font              | Variable       |
| ------------------ | ----------------- | -------------- |
| Headings / display  | EB Garamond       | `--font-display` |
| UI text / body      | Inter             | `--font-sans`  |
| Code / IDs / mono   | JetBrains Mono    | `--font-mono`  |

EB Garamond is used for Room names, Document titles and page
headings only, to carry the gothic tone without hurting readability
of dense content (Thread posts, Glossary entries, forms all use
Inter). `--font-mono` shows up rarely in this app — mainly for
technical identifiers if ever surfaced to an Administrator.

**Text scale** (spec 49, 2026-10-28, `theme.ts` `fontSizes`): two pixels
larger per step than Mantine's default, because the product owner found the
app's text too small: `xs` 14px (small text), `sm` 16px (body text in
lists, Comments, Notes, forms), `md` 18px, `lg` 20px, `xl` 22px. Headings
h1-h3 keep Mantine's 34 / 26 / 22px (larger display sizes were rejected in
PR #252); h4 20px, h5 18px, h6 16px, so a small heading is never smaller
than the text under it. Badges are 11 / 12 / 13 / 15px (`xs`-`lg`) on
20-30px heights (`index.css`), and square at the 4px `sm` radius everywhere
(ticket 84 Decision 13, `--badge-radius` on `.mantine-Badge-root`).

**Heading levels follow the page outline, not the look** (2026-10-03,
Andrea's accessibility audit: "heading levels should only increase by
one"). Every page has one `h1` (the Room's Documents, the Document's name,
My Rooms, the setup, the invite and friend-link results), sections are
`h2` and what sits in them `h3`; `Title`'s `fz` keeps the size each one
had before (e.g. the Room title is `order={1} fz="h2"`, a group heading
`order={2} fz="h5"`). `DocumentCard` takes `headingOrder` (2 by default,
3 inside a group); Note titles are `h2`. The app name in the top bar stays
an `h3`, which axe allows (only skipping *down* a level is an error).

## Accessibility landmarks and targets

- **One `main` per page** (2026-10-03, same audit): `PageLayout`'s body
  `Container`, the Rooms list (`RoomsPage`), the sign-in screen, the
  invite and friend-link pages and `PageState`'s full-screen messages
  render as `main`; the top bar is the `header` (banner).
- **A page that is only a message has its `h1`** (#551): `FullPageMessage`
  takes a `title`, drawn as the `h1` above the message. The page for an
  unknown address (`NotFoundPage`, the catch-all route in `App.tsx`) uses
  it; the older full-page messages have no heading yet.
- **Icon buttons at least 24px, 40px on touch screens** (spec 49):
  `index.css` redefines Mantine's `--ai-size-*` on `.mantine-ActionIcon-root`
  (`xs` 24, `sm` 28, `md` 32, `lg` 38px) and, under `@media (pointer:
  coarse)`, raises `xs`-`md` to 40px and `lg` to 44px, plus a dialog's
  close button to 40px; buttons inside an input section keep the input's
  height. Give an icon button a size token, not a number, so it follows.
- **Tap targets at least 24px** (WCAG 2.5.8): the Tag links in `TagList`
  get 4px of vertical padding taken back by an equal negative margin, so
  the line looks the same while the link is 24px tall, and wrapped rows are
  8px apart so two rows' hit areas don't overlap.

## Border Radius

| Context           | Class / token       |
| ----------------- | --------------------|
| Inline / small UI  | `rounded-sm` (4px)  |
| Cards / panels     | `rounded-md` (6px)  |
| Modals / overlays  | `rounded-lg` (8px)  |

The theme favors slightly sharper corners than a typical SaaS
dark-mode default — it reads more "ledger/grimoire" than "app."
Nothing above 8px radius; no pill-shaped buttons.

**One exception: user avatars are always circles** (`radius="50%"`,
built into `UserAvatar`, spec `05 - Account Page`). A circle reads as
"a person" at a glance, which is the convention users expect.

## Component Library

**Mantine** (v7+) is the component library, used directly rather
than restyled from scratch — it ships its own theming system, so
the tokens above are wired into a single `theme` object (colors,
fonts, radius, `primaryColor: 'accent'` mapped to the accent shades)
passed to `MantineProvider`, instead of hand-written CSS custom
properties everywhere. Components live under `components/` in the
frontend, built as thin wrappers around Mantine primitives where the
app needs app-specific behavior (e.g. a `VisibilityBadge`, a
`RoleTag`, a `DocumentCard`) — do not fork or reimplement a Mantine
component that already does the job.

Icons: **Phosphor Icons** (`@phosphor-icons/react`), `duotone` or
`regular` weight for standalone/emphasis icons (Room icon, empty
states), `regular` for inline UI icons. Do not mix Phosphor with any
other icon set.

**Every icon-only button is a `LabeledActionIcon`** (2026-10-15): its `aria-label` is also shown as a tooltip on hover or long-press. A bare `ActionIcon` is only used when already wrapped in its own `Tooltip`.

## Layout Patterns

- **Page building blocks** (spec 57c, 2026-11-02): every page starts with
  `PageHeading` (optional uppercase kicker, the `h1` at the h2 size, an
  optional dimmed description, the page's actions on the right that wrap
  under the title on a phone, an optional full-width second row `below`
  used only by Session 0's steps (#490), a fine rule underneath; `titleHidden`
  keeps the `h1` for screen readers only and `className` adds a page's own
  class, both used only by Session 0 on a phone, #552). On a Room's pages the
  kicker is the Room's name and the title the page (Documents, Maps, setup,
  a Section); the Room's home is titled with the Room's name over a "Home"
  kicker. Data loading inside a drawn page shows `SectionLoader` (centered,
  48px above and below), never a bare `Loader` in the flow; an empty list
  shows `EmptyState` (dashed transparent card, icon, dimmed text). The page's
  main action sits in the heading; "Create Document" too from `sm`, and it
  floats at the bottom right only on a phone (ticket 84 Decision 10, which
  replaces the 2026-11-02 "floats on every screen"). A page with the Room Index tab keeps a 40px (48px from
  `sm`) left padding so the tab never covers it.
- **Breadcrumb and Actions menu** (ticket 84, 2026-12-08): the kicker is a
  breadcrumb (`PageHeading`'s `crumbs`, or `Crumbs` on its own on the
  Document and map pages): the pages above, outermost first, as dimmed
  links separated by "›", in a `nav` labelled "Percorso". Room pages show
  the Room; the Document and the mention map "Room › Documents"; a map
  "Room › Maps"; the Room home "My Rooms". A heading has at most one filled
  button (New map, New clock, New term, Modifica, Create Document) and at
  most two labelled default buttons ("Vedi come", "Invita", "Anteprima"),
  then one `ActionsMenu` (as a 40 px icon button with no word, `iconOnly`,
  and an optional dimmed first line, `note`, on a geographic map's phone
  heading, ticket #544): a default "Azioni" button (toolbox icon, caret)
  opening a 300px menu of labelled groups (`Menu.Label`), items with an
  icon, a name and, where useful, one dimmed line on what they do, the
  destructive ones last in `danger`, and on Room pages a last link "Tutti gli
  strumenti" to the Room's Tools page (`/rooms/:roomId/tools`: four cards,
  Import, Export, Contents, Room, each row with its own button, shown only
  to who may use it). Icon rows and "⋮" menus in page headings are gone; a
  card keeps its "⋮". Links that open a Room page from inside a page use
  `TrailLink`, so the back arrow returns there.

- **App shell**: persistent top navbar (Room name + role badge for
  the current user + account menu) over a two/three-column body,
  using Mantine's `AppShell`. **Built so far** (2026-09-22): the
  `AppHeader` component — app name ("Ex Libris" since 2026-10-22, from
  `app.name`; `index.html` is the one exception to i18n and theme tokens:
  its English meta description and parchment `theme-color` `#efe0bc`, from
  the logo, load before the app; links to the Rooms list) **always at
  the exact center** (2026-10-03, Andrea: it shifted between pages): the
  header is a 3-column grid (`1fr minmax(0, auto) 1fr` in `.app-header`), so
  whatever sits on either side never moves it. **On the left, the quick
  navigation burger** (spec 45, 2026-10-25), then the back arrow: the burger
  (`QuickNavMenu`, Mantine `Burger` + `Menu`, `bottom-start`, 260px) lists
  Home (`/`: the landing, or the home with the user's Rooms, ticket 85), My Rooms (`/rooms`) and "Rooms", the user's
  active Rooms alphabetically with a 22px `Avatar` (Room image or initials),
  the current Room checked, inline under a `Menu.Label` on every screen
  (product owner, 2026-10-25: no side sub-menu on desktop), scrolling past
  50dvh; fetched on first open. **The back arrow** (same
  date; the Glossary burger that followed it moved to the Room Index tab,
  spec 44, 2026-10-25): the back button is an icon-only
  `ActionIcon` (`ArrowLeftIcon`), its destination's name kept as
  `aria-label`/`title`. **Back is hierarchical** (2026-10-15, Andrea: browser
  history made it unreliable around maps and the split view): it goes to
  the page's fixed parent (Document -> Room -> Rooms list, Room setup ->
  Room, map -> maps list), never `navigate(-1)`, replacing the current
  history entry; a link that opens a page on purpose from elsewhere (a map
  from a Document, a maps block, the Maps page card or the Room Index; a
  Document from a map card or the open menu; the setup from a Room card; a
  copied map) puts `{ from, backStack }` (`lib/backNav.ts`, a trail of at
  most 20 places, cut when a page already on it comes back) in the
  navigation state and back walks that trail, labelled with the generic
  `common.back`. Before going to a Document, map or Section on the trail it reads it
  afresh and skips it on a 404 or when the Section is gone from the list,
  falling back to the
  page's parent (Andrea, 2026-10-25, spec 66). Every link that opens a
  Document, map or Session 0 from another page carries the trail, search
  results and the split pane's "open as page" included; the Room Index is a
  sideways jump and carries none. A page reached by the arrow scrolls back
  to where it was left (`usePageScroll`); the current user's circular avatar on the right
  (`AccountButton`, 36px, thin `--border-default` ring that turns
  `--accent-primary` on hover/focus and while on `/account`). It is
  rendered by `HomePage` and by `PageLayout`, so every signed-in page
  has it. **It stays pinned to the top while the page scrolls**
  (2026-10-03, Andrea: in a long Room it scrolled out of view):
  `.app-header` in `index.css` makes it `position: sticky` with the page
  background and `z-index: 100` (above cards, below Mantine overlays), and
  `html { scroll-padding-top: 72px }` keeps scrolled-to targets out from
  under it. **It slides away while scrolling down and comes back as soon
  as the scroll turns up** (2026-10-03, Andrea: more room on a phone):
  Mantine's `useHeadroom` (`fixedAt` 80px, so it never moves near the top
  of the page) sets `data-hidden` on the header, and `.app-header[data-hidden]`
  translates it up by its own height over 200ms (no transition with
  `prefers-reduced-motion`); `:focus-within` brings it back while keyboard
  focus is inside it. **The page's scrollbar never shifts the centered
  title** (2026-10-03, Andrea: pages that scroll were narrower):
  `scrollbar-gutter: stable` on `html` always keeps its gutter, the bar is
  thin and transparent, and `useScrollbarReveal` (called once by `App`, so
  on every page) sets `data-scrolling` on `html` to show it,
  semi-transparent, while the page scrolls or the pointer is at the right
  edge. An open modal's scroll
  lock drops its compensating body padding, since the gutter already
  stays. The account avatar is the only way to the Account page and
  to sign out. **Just before the avatar** (spec 09) is the
  `LanguageSelector`: the current language's flag (24×16, `sm` radius,
  thin `--border-default` edge) inside a 4px padded button whose
  transparent ring turns `--accent-primary` on hover/focus and while its
  menu is open. It opens a Mantine `Menu` (`bottom-end`): one item per
  language with a 20px flag and the language's **own** name ("Italiano",
  "English", "Deutsch", "Русский"…), so it can be found whatever language the UI is in, a
  check mark on the current one and a small gray "beta" badge (in the UI
  language) on the languages nobody has proofread yet (spec 34_2). Its tooltip ("Change language") is hidden while the menu is open, so it doesn't cover the
  first item. **Pending count** (spec 18_2): the avatar sits in a Mantine
  `Indicator` (accent, 18px) counting friend requests received plus Room
  invitations from Friends, hidden at zero; the link's label becomes
  "Il tuo account: N da vedere".
- **Sign-in screen** (`HomePage`, signed out; spec 08): centered book
  icon, title, "Sign in to continue.", then one full-width button per
  provider in `AUTH_PROVIDERS` order, in a column capped at 320px. Google
  is the only `filled` (accent) button, since it's the preferred login
  (D-07); the others are `default`. Each has the provider's Phosphor
  logo.
- **Page cards** (`PageCard`): the main card(s) of a page — Document,
  Comments, Account sections — are full width inside `PageLayout`'s
  symmetric, screen-growing margins, so they're centered horizontally
  and stretch with the screen (spec `02 - redifine Document UI`), with
  padding growing `md` → `lg` → `xl`. Use `PageCard` rather than
  repeating the `Card` props.
- **Account page** (`/account`, `pages/AccountPage.tsx`): page title +
  one-line subtitle, then titled `PageCard`s (`AccountSection`),
  centered and full width like the Document page (changed 2026-09-22;
  it was a 720px left-aligned column). "Profilo": `AvatarEditor` (200px
  avatar centered, with "Carica foto", "Da URL" popover, "Rimuovi" in a
  centered row under it and the format hint below — each applies
  immediately; changed 2026-10-07) and `ProfileForm` (Nome visualizzato, Pronomi,
  Descrizione with a character counter; "Annulla modifiche" / "Salva
  profilo" enabled only when the form is dirty, success toast on
  save). From `md` up the avatar is a left column (4/12)
  beside the form, so fields don't stretch across the whole card; below
  `md` they stack with a divider. "Accesso": the account email,
  read-only, with a generic envelope and provider-neutral description
  (and a placeholder when the account shared no email), with the sign-out row ("Esci", outline, not red — signing
  out isn't destructive) beside it from `md` up, below it on phones.
  "Lettura ad alta voce" (spec 30), between "Amici" and "Accesso": a
  searchable voice `Select` ("Automatica (best voice's name)", then the
  app language's voices best first, spec 30b, then the others) with a
  dimmed hint on where better voices come from and a speed `SegmentedControl` (0,75× to
  1,5×) with "Prova" (outline, gray) beside it; a dimmed line instead
  when the browser can't speak.
- **Read aloud** (spec 30, `components/speech/ReadAloudControls.tsx`): a
  gray subtle speaker `ActionIcon` ("Ascolta «Name»") in the Document
  header (before Export, 18px) and in each Note's row of actions (`sm`,
  14px, for every reader). While that source plays it becomes a light
  accent Pause/Resume icon plus a gray Stop icon. A Comment has a text
  action "Ascolta" / "Interrompi" next to "Rispondi". Hidden entirely
  when the browser has no speech synthesis.
- **Showing a user**: always `UserAvatar user={…}` (photo, or initials
  of their display name/email) plus `userDisplayName` — never an email
  directly. The members table adds pronouns and a 2-line-clamped
  description under the name; Owner badges carry a 16px avatar.
- **Showing a Character** (spec 17_2): `CharacterAvatar` (the Document's
  leading image or its initials) is a **rounded square** (`md` radius),
  never a circle, so it can't be mistaken for a person. A Comment written
  in character leads with it and the Character's name (accent link to the
  Document), then "interpretato da {author}" in small dimmed text with a
  16px `UserAvatar`. "Interpretato da" on the detail page is the first row
  of the info panel, above the Owners (see Document detail); the Document card adds a "Played by" line
  with a 20px avatar above the Owners line.
- **Room view**: the Documents page shows the Documents grouped by Main
  Tag, each group drawn as a Section block (spec 60; the maps row it had
  since PR #236 is gone, maps are reached from the landing); navigation is the Room Index tab on the left edge
  (spec 44) and the header burger (spec 45). A Document opens on its own
  page, with its Comments under it; a second Document or a map can open
  beside it in the split view (spec 37). *(The original plan of a left
  sidebar plus a right Thread panel was never built.)*
  The page uses the same campaign-archive hierarchy as the public surface:
  the Room name is the heading (h2 size) under a small "Documents" folio label,
  filters open into a quiet bordered work panel, maps read as a distinct
  archive section, and each collapsible Main Tag heading shows its item count.
  Document cards keep their complete information and image behavior but gain
  a restrained top-edge accent and lift on hover. Cards with images keep the
  earlier layout: text on the left half, images filling the right half and
  fading into the card (a wide cover-above-text variant was tried and dropped,
  Andrea 2026-10-27). Room cards on My Rooms are unchanged by the editorial
  pass. The sticky create action has a visible text label
  rather than relying on an unexplained plus icon.
- **Maps index** (`/rooms/:roomId/maps`): reads as a cartographic archive,
  not a generic card grid. The Room name is a small folio label above the
  page title (h2 size); create/import actions wrap safely on narrow screens.
  Each map is one horizontal index card with a numbered icon plate that
  distinguishes a free relationship board from a geographic map, followed by
  its visibility, description and activity metadata. Hover exposes a restrained
  accent edge and directional cue; the empty state is a quiet dashed archive
  frame. Map creation, import, ordering and permissions are unchanged.
- **Document edit mode** (ticket 87, 2026-12-09): "Modifica" turns the
  whole Document into one form (`DocumentEditForm`): the fields as before,
  then a "Note" section where every Note the editor sees is a bordered card
  (`NoteEditCard`): a ⠿ grip on the left (drag with mouse, long press on a
  phone, or keyboard: Space, arrows, Space, via `components/landing/Sortable`),
  the title, the same `MarkdownEditor` as the description, visibility and
  the Relational link switch on one row, the member picker at Selective. The
  trash marks a Note for deletion (a dashed, struck-through line with
  "Ripristina"); a new Note carries a "Nuova" badge. "+ Aggiungi Nota" and
  "Elimina Documento" close the section. A **sticky bar** at the bottom
  (`.document-edit-bar`) says what changed ("Note modificate: 2 · nuove: 1 ·
  ordine cambiato") or that it is retrying, with Annulla / Salva modifiche.
  A stale save opens the dialog "Qualcuno ha salvato nel frattempo" (who and
  when from the history, what each side changed; Torna al modulo, Copia il
  mio testo, Ricarica e riapplica); after a reapply a yellow alert names the
  fields both changed. Outside edit mode a Note's "⋮" has only Reveal and
  Delete (Edit and Move up/down are gone); "Aggiungi Nota" stays under the
  Notes.
- **Document detail**: description at the top, Tags and Owner(s)
  directly under the title, Notes (the spec's Details) rendered as a
  distinct, visually lighter list of titled entries above the Comment
  thread, so they read like structured facts, not chat (Notes are not
  Posts since spec 12; `requirements.md` D-18).
  **Images sit beside the text on big screens** (2026-09-25, spec 10,
  mirroring `DocumentCard`'s side-by-side layout): `DocumentImageGallery`
  sits on the right at 45% width from `lg`; below `lg` it stacks, image
  block (and the info panel under it) last. **From `lg` the image floats and the text wraps around it**
  (2026-10-03, Andrea: the space under the image was too empty): once the
  description and Notes are past the image they take the full width. The
  `.document-body*` classes in `index.css` do it; since a flex box beside a
  float shrinks as a whole instead of wrapping, the description, Note list
  and Note blocks become `display: block` from `lg`, their gaps turned into
  margins. The
  gallery gained the same orientation-aware framing as `DocumentCardImages`
  (spec 07.1, shared via `lib/images.ts::imageFrameSize`), so a portrait
  image isn't stretched into the fixed-height box's full width. Its
  delete/favorite controls and the fullscreen viewer are unchanged.
  **Two columns on a wide page** (ticket 86, 2026-12-08, the reader's
  default, "Una colonna" on the Account page turns it off): on the
  Document's own page at least 1000px wide, not while editing and not with
  a Document open beside it, `.document-body[data-columns]` is a two-column
  grid with a 1px rule in the gap: the text (description, then Notes) on
  the left, the aside (images, maps, info panel) at the top of the right
  column, and under it `.document-columns-rest`, where `NoteList` portals
  the Notes past the split. `useDocumentColumns` measures with the whole
  text on the left and splits at the paragraph that evens the columns best
  (`lib/documentColumns.ts`), also inside a Note, never right after a
  heading; a split Note continues under its title in muted italics
  ("La maledizione (continua)", `.note-continued-title`), its text sliced by
  `MarkdownText blocks`. Text in the columns is justified and hyphenated.
  It measures again on resize, when the images change height and when the
  Document changes. A text no taller than the aside stays whole on the left.
  The detail surface follows the archive hierarchy introduced on the lists:
  a small "Documents" folio label leads into the title and subtitle (h1/h2
  from sm, h2/h3 on a phone, as before),
  separated from the body by a fine rule. Description text has a calmer reading
  rhythm; the image/map/info aside stays secondary on a raised surface. Notes
  remain visually quiet in the content flow without individual highlighted
  surfaces, while Comments sit in a clearly separate Thread card below
  backlinks. All editing, visibility and action controls retain their existing
  placement and behavior.
  **Info panel** (2026-10-03, Andrea chose option A of a mockup: the
  Played by, Owner and PDF sections were heavy, always-open forms at the
  bottom of the page): a bordered `Paper` under the gallery, in the same
  `.document-body-aside` box, holds one `InfoRow` per item
  (`DocumentInfoRow.tsx`: a 104px dimmed label, then its value). Played by
  and the Owners are `PersonChip`s (outline pill, 16px avatar, an ✕ to
  remove for whoever may), and adding opens a small `AddPopover` from a
  dashed "+" instead of a form always on screen (its `Select` keeps the
  combobox out of a portal, or picking an option would close the popover).
  Under a `Divider` the PDFs follow as compact rows (accent PDF icon, name,
  size with the date as tooltip, open/download/delete icons) with a subtle
  "Carica PDF" button; with no PDFs the row is hidden for a reader and
  shows only the button to an Owner. Right above it, for whoever may add images
  (Owners and the Master, with or without edit mode, 2026-10-08), an
  "Immagini" row in the same style offers "Carica immagini" (formats in its
  tooltip), "Da URL" (a popover with the field and "Aggiungi da URL") and
  "Cerca" (spec 29): a `size="xl"` centered `Modal` with a search field
  submitted on Enter or the button (never per keystroke), a source hint, and
  a 2/3/4-column grid of 120px thumbnails. Hovering a thumbnail shows its
  credit (title · creator · license), the line under it links to the source
  page, clicking adds it at once (a loader while it imports, then a dimmed
  "Aggiunta" mark), and "Altri risultati" appends the next page. The modal
  stays open so several can be added. **Without images** the panel takes the
  image's place on the right, narrower (`data-narrow`: 340px from `lg`), so
  the information is always in the same spot and the text wraps beside it.
  **Deleting the Document** (2026-09-25, spec 10) is an Owner-only action
  offered in edit mode: an outlined red "Elimina Documento" button next to
  Save/Cancel opens a centered `Modal` (unlike a gallery image's small
  Popover — deleting the whole Document is heavier: its Comments and images
  go with it) naming what's lost, with `Annulla` / a red `Elimina` to
  confirm. On success the page navigates back to the Documents list, since
  the Document it was showing no longer exists.
- **Thread / Posts**: nested replies indent up to the FR-T2 depth
  limit, then flatten with a "continue thread" link; each post shows
  a compact visibility indicator (see `VisibilityBadge` above).
- **Comments** (built 2026-09-21, `components/comments/`): a separate
  card *below* the Document card on the detail page (the right-panel
  layout above is not built yet). Social-media style: `UserAvatar`
  (initials, accent light) + a **full-width** bubble (it stretches to
  the row even for a one-word Comment) on `--bg-raised` with
  `--border-default` and `md` radius holding the author's name, a
  `VisibilityBadge` (size `xs`, omitted for "Room") and the text (spec
  52_3: a bubble another member just added or edited arrives live and
  glows once for 1.5 s, a 3px accent ring fading out, none with reduced
  motion; class `comment-bubble`, `data-glow`); under
  it a muted meta line (relative time, "Edited", text actions
  "Edit"/"Delete" that turn `--accent-strong` on hover). Reactions (spec
  19c) sit between the bubble and the meta line as round `compact-xs`
  chips, "emoji count", `light` when the viewer reacted and `default`
  otherwise; their tooltip (hover, focus or long press) lists who
  reacted. A subtle 16px `Smiley` icon button in the meta line opens
  emoji-mart's picker (dark theme, search with skin tones, no preview)
  in a popover with no padding; it's gone once a Comment has 20
  different emoji, and a deleted placeholder shows neither. Pin and
  resolve (spec 19c) are more text actions in the meta line ("Fissa"/"Togli
  dai fissati", "Segna come risolto"/"Riapri"), shown only when the
  backend's `canPin`/`canResolve` allow them. Pinned Comments sit first in
  a section of their own, headed by a small filled accent `PushPin` and an
  uppercase dimmed "Commenti fissati" label, with a `Divider` before the
  rest; each carries a `light` accent `xs` "Fissato" badge with a pin icon.
  A resolved branch shows its top-level Comment with a `light` gray `xs`
  "Risolto" badge (a `CheckCircle` in `--state-success`, tooltip naming who
  resolved it and when) and starts with its replies collapsed. Promotion
  (spec 19c) is a "Promuovi" text action opening a `Menu` ("Nella
  descrizione", "In un nuovo Documento"), shown when `canPromote` allows
  it; a promoted Comment carries a `light` accent `xs` "Promosso" badge
  (`ArrowFatLineUp`, tooltip saying where and when), a link to the new
  Document when the viewer sees it. Promoting into the description opens
  the Document's editor, scrolled into view, with an accent `light` `Alert`
  explaining the appended text; into a new Document opens a centered modal
  with the creation form and the Comment's images as checkboxes with 40px
  thumbnails. A promotion that would show the text to more people asks
  first in a centered modal naming them, its confirm button orange
  ("Promuovi comunque"). Attached
  images show inside the bubble as 120px square thumbnails
  (`ImageThumbnailGrid`, `sm` radius) that open the shared fullscreen
  `ImageViewerModal`. Sort/filter controls (`CommentToolbar`) sit above
  the list; the **composer is at the bottom**, below the list (changed
  2026-09-21, spec `04 - Refactor of Comments`). The composer attaches
  images through two subtle icon buttons (`ImageAttachButtons`: file
  picker, URL popover) and previews them as removable 72px thumbnails
  before posting. Deletion confirms in a small popover, like image
  deletion, and warns when the Comment's images will go too.
- **Comments after ticket 88** (2026-12-08; supersedes the bubble, meta-line
  text actions, "Promuovi" menu and delete popover described above): no
  bubble, each Comment is a `.comment-item` row (avatar, name line, text
  capped at 78ch, hover tint). Under the text: reactions, a `compact-sm`
  "Rispondi" button and a compact `ActionsMenu` labelled "Azioni" (groups
  Leggi, Organizza, Master, then Modifica/Elimina; label hidden on a phone).
  Delete confirms in a centered modal. The Thread heading holds the count,
  a "Nuovi: N" badge and the toolbar (search, sort, "Filtri" popover with a
  count badge). The composer is one line (`PostAsPicker` chip, text, icon
  buttons, compact `VisibilitySelect`, Pubblica) that expands while
  writing. Up to 576 px (#553) the empty composer is two rows: the text
  takes a whole row, below the chip and Pubblica (above Pubblica when there
  is no chip), and its placeholder wraps: the field's height follows the
  wrapped placeholder, so never force it onto one line there. From 577 to
  768 px nothing changed: the text is still a strip beside the chip and the
  controls, with a one-line placeholder cut by an ellipsis. `PostAsPicker`: square 40px thumbnails (lazy), Main Tag chips
  (`.post-as-chip`, square), group titles uppercase dimmed `xs`, preview
  pane 260px on desktop, bottom `Drawer` on a phone.
- **Mentions** (built 2026-09-22, `components/mentions/`, specs
  `06 - Quick navigation` and `06_1 - Quick navigation refnment`):
  wherever a user writes free text (Document description, Comment body)
  use `MentionTextarea` instead of Mantine's `Textarea`. Typing `#` at
  the start of a word opens a list below the field (flips above when
  there's no room), as wide as the field, on the Popover surface: up to 8
  of the Room's Documents **and Tags**, filtered as you type (case- and
  accent-insensitive). A Document row has a 16px `FileText` icon, its
  name and its Tags (`#Tag`, muted); a Tag row has a `Tag` icon, its name
  and "Tag · N Documenti". Arrows move the highlight
  (`--mantine-color-accent-light` background, wraps around), Enter/Tab or
  a click inserts `#Name `, Esc closes; Ctrl/Cmd+Enter still submits a
  Comment. No open/close animation, like Mantine's Combobox.
  **When nothing matches** and the viewer may create something, the list
  is replaced by a create row: "No results for “name”. Create
  it as:", a two-button switch (Document / Tag — `light` = chosen,
  `default` = other; only shown when both are allowed) and a "Create …"
  button (`light`, `filled` when the row is highlighted). A plain Enter
  never creates: the row is reached with ↓, then ←/→ switch the kind and
  Enter creates (a hint line says so). The switch is plain buttons, not a
  `SegmentedControl`, whose radio inputs would take the focus and close
  the popup.
  Wherever that text is shown, use `MentionText`: mentions become links
  in `--accent-primary` (the whole `#Name`, underline on hover) — a
  Document mention opens the Document, a Tag mention opens the Documents
  list filtered by that Tag. Inside something that is already a link
  (`DocumentCard`) pass `linked={false}`: same color, no link. Both need
  a `DocumentMentionsProvider roomId={…} currentUserId={…}` above them
  (the Document page and the Documents list have one); without it they
  behave as a plain textarea / plain text.
  **`@` members** (2026-10-02, spec 19c, Comments only): pass `members`
  to `MentionTextarea` and `MentionText`. Typing `@` at the start of a
  word opens the same list with the Room's members ("Membri da
  menzionare"): an 18px avatar and the shown name, no detail line, never
  a create row. Picking one shows `@Name ` in the field and stores
  `@[Name](user:<uuid>)`; the field never shows the token syntax, and
  editing inside a mentioned name turns it back into plain text. In the
  rendered body a member's mention is `@` + their current name in
  `--accent-primary`, weight 600, not a link; a mention of someone who has
  left the Room is plain text with the name as written.
  **Tokens and "Mentioned in"** (2026-10-03, spec 20): a picked or
  created Document or Tag still shows as `#Name ` in the field but is
  stored with its id, so `MentionText` shows the target's current name;
  a hidden or deleted target is plain text with the name as written.
  `Backlinks` ("Menzionato in") is a `PageCard` with a caret toggle, the
  title (`h3` size, display font) and a gray `light` count badge, starting
  expanded and absent while empty. Per source Document: its name as an
  `--accent-primary` link, weight 600; under it, one entry per place with
  a 2px `--border-default` left rule: an `xs` dimmed link saying where
  ("Nella descrizione", "Nella nota «…»", "In un commento di …", the last
  one jumping to the Comment) and the `sm` excerpt. On the Document page it
  sits between the Document card and the Comments; on the Documents list,
  when exactly one Tag is filtered, below the Documents. Closed by default, with `md` vertical padding open and `xs` closed.
- **Document card** (`DocumentCard`, restructured 2026-09-23, spec
  `07 - Document visualizazion refactor_beckend`; image panel restyled
  2026-10-03): three stacked blocks. The *Title block* is the Document name
  (display font) with its `VisibilityBadge` on the same row (spec 19b's
  unread count, a red pill, just before it; the "not yet read" dot sits
  *inside* the badge, before its label, via `VisibilityBadge`'s
  `leftSection`, Andrea's mockup of 2026-10-03), and the Tags on a line of
  their own below (`TagList`). Under it the
  description, then the Played by and Owner lines, each on a line of its
  own; a Document without a description says "No description.", clamped to
  2 lines without images.
  **With images** the card changes shape (prototype from Andrea,
  2026-10-03): the images fill the card's **right half edge to edge and full
  height** (absolutely positioned, `objectFit: cover` anchored at the top so
  a portrait's face survives the crop), and their left edge fades into the
  card's background (a `linear-gradient` from the card's colour,
  `--card-image-fade` or else `--bg-surface`, half transparent at 20% and
  clear at 50%; spec 51). The badges move out of
  the title row and sit over the image at the top right; the text column
  takes the left half, the description grows (5 clamped lines) so the
  Played by and Owner lines close the card at the bottom, and the card is at
  least 220px tall (260px from `sm`). **The image panel is never wider than
  it is tall** (2026-10-03, Andrea's feedback on wide screens): with images
  the card is a flex row and an empty, `aria-hidden` square sits under the
  panel (`aspectRatio: 1`), so a wide card grows taller instead of cropping
  its image to a strip. This replaces spec 07.1's uncropped,
  orientation-framed images on the card; the detail page gallery still
  frames by orientation (`imageFrameSize`).
  The images are `DocumentCardImages`: one image alone, several in the same
  carousel as the detail page, read-only, favorite first. Dragging is off
  and the arrows stay visible rather than appearing on hover, since a touch
  screen has no hover.
  **The card's link covers the card instead of wrapping it** — an absolutely
  positioned `Link` as the last child, at `zIndex: 1`. An `<a>` may not
  contain the carousel's buttons, so those come back on top at `zIndex: 2`
  (`controls`/`indicators` in the Carousel's `styles`). Clicking anywhere
  else, images included, opens the Document.
  **Every Tag in the Title block's `TagList` is itself a link** (2026-09-25,
  spec 10), to the Documents list filtered by it (`documentsWithTagsHref`,
  the same target a `#Tag` mention leads to) — `TagList` takes an optional
  `roomId`, passed by `DocumentCard` and, since 2026-10-03 (Andrea's
  request), by the Document detail page too. Needs the same
  `zIndex: 2` treatment as the carousel controls above, since it sits above
  the card's overlay link too.
- **Room card image** (`RoomCard`, 2026-10-07, spec 26): a Room with an
  image shows it on the card's right half through `DocumentCardImages`,
  cropped and fading into the card like a Document card's, with the card at
  least 160px (180px from `sm`) tall. The setup, invite and menu buttons sit
  on a `--bg-base` backing so they stay readable on a light image.
  The card sets `--card-image-fade` to its own grey
  (`--mantine-color-dark-6`) so the image melts into it (spec 51).
- **My Rooms grid** (`RoomsPage`, spec 51, 2026-10-29): the page spans the
  full window width (`w="100%"` on the Container, which otherwise shrinks
  inside `MyRoomsPage`'s column Stack) and the Room cards sit in a container
  `SimpleGrid`: 1 column, 2 from 640px of grid width, 3 from 1040px, 4 from
  1440px, 5 from 1840px, 6 from 2240px. No maximum page width.
- **Documents list Tag filter** (`TagFilter`, 2026-09-22): a searchable,
  clearable `MultiSelect` with a `Funnel` icon above the grid (max 480px
  from `sm` up), options shown as `#Tag`. It is bound to the URL
  (`?tag=…`, repeatable, Tags combine with AND), which is where a Tag
  mention leads. No match: "No Documents with this Tag." plus a
  "Show all" button. **Always one line** (2026-09-30, spec
  `11_1 - UI UX Refinment`): the first two selected Tags show as pills
  (`MAX_DISPLAYED_TAGS`) and the rest collapse into a "+N" pill; the pill row
  is `nowrap` with hidden overflow, so the control keeps its height. Mantine
  9's `MultiSelect` has no `maxDisplayedValues` (only `TreeSelect` does), so
  it's done with `renderPill`; the filter still holds every selected Tag.
- **Grouping and sorting** (2026-09-25, spec `10 - UX Refinment`): next to
  `TagFilter`, two more `Select`s — "Group by" (Main Tag /
  none) and "Sort by" (Name A-Z / Z-A) — also URL-bound (`?groupBy=`,
  `?sort=`, both hidden with the filter when the Room has no Documents).
  Grouped by Main item (the Tags and Tag combinations an Administrator chose
  on the Room setup page, in the order they gave them — specs 11, 11_2) is
  the default: each group gets its own
  `Title` (`#TagName`, `#A + #B` for a combination, or "No Main Tag" for Documents carrying
  none) above its own grid of cards; a Document with several Main Tags
  appears under each one. "No grouping" collapses back to the
  single flat grid spec 07 already had.
  **Page title and controls** (2026-10-03, Andrea): the `h1` is just the
  Room's name (no "Documents —"); the row of filters and settings under it
  is **always in view** (ticket 84 Decision 11; it started collapsed behind a
  caret until then), with "N gruppi" as a default button at its end for the
  Administrator. **Creating a Document** is a filled button in the heading
  from `sm`, and a floating button at the bottom right on a phone (`Affix`),
  with a 64px spacer under the list so it never covers the last cards.
  **The Room's actions sit at the end of the title row** (same day, Andrea):
  `RoomTitleActions` shows the Room card's actions — setup and invite for
  an Administrator, leave for everyone — folded into a "⋮" (`aria-expanded`)
  that unfolds them inline to its left when clicked, and folds them back on a
  second click. Leaving from there takes the user back to their Rooms
  (`LeaveRoomModal`'s `onLeft`).
  **The card grid** is `.documents-grid` in `index.css` (2026-10-03): 1, 2
  and 3 columns from `base`, `sm` and `lg` like the Rooms list, then 4 from
  1920px, 5 from 2560px and 6 from 3200px, so a card stays a sensible size
  on a very wide monitor.
  **Each group collapses independently** (2026-09-26): its `Title` wraps a
  clickable row (a `CaretDownIcon`/`CaretRightIcon` at 16px, then the
  label) that toggles a Mantine `Collapse` around that group's grid —
  `aria-expanded` on the button reflects the state. Every group starts
  expanded; collapsing one doesn't affect the others, and the state isn't
  persisted (a reload starts fresh).
- **Room Index** (`RoomIndex`, spec 44, 2026-10-25; before it the
  Glossary Index drawer behind a header burger, spec 10, Main items from
  spec 11_3): a tab fixed on the screen's left edge of the Room's
  Documents page (`PageLayout`'s `showIndex` prop; every other Room
  page lost it with spec 46c Decision 1, until spec 55 brought it back on
  the landing, the Sections and the Maps page), at 40% of the screen's height so it
  stays above a phone map page's lower half (spec 37). The tab
  (`.room-index-tab` in `index.css`) is a narrow pill on `--bg-raised`,
  rounded on the right only, with a horizontal arrow (`CaretRightIcon`,
  turned to point left while open; product owner, 2026-10-25) and, from `sm`, the
  word "Index" written vertically; icon only on a phone. It opens a card
  narrow in width (`min(260px, 85vw)`) and as tall as the screen, a
  left-anchored Mantine `Drawer` titled "Room Index"; while open the tab
  rides on the card's right edge (z-index above the drawer's overlay), so a
  second click closes it, as do the ×, a click outside, Escape and picking
  an entry. **Since spec 55 (2026-10-31)** the card lists "Home della
  Stanza" (the landing), then "Sezioni": every Section of the landing in
  its order, the one on screen marked (`aria-current`, bold), and, on a
  custom Section, a divider and that Section's blocks with their groups or
  features, each a button that scrolls to the block (`block-<id>`). The
  Tag, Main item and map lists are gone. It shows on the landing, the
  Sections, the Documents page and the Maps page (`PageLayout`'s `index`
  prop passes `{current, detail}`); not on Session 0, a map or a
  Document. The Sections are fetched only once the card first opens. Not
  the Glossary entity from `requirements.md` (FR-N3/FR-N4) — that remains
  unbuilt; this is a navigational index.
- **Room search** (`components/search/`, 2026-10-05, spec 21): on every
  Room page the top bar's right side starts with the search: from `md` a
  `default` Button "Cerca" with a `Kbd` showing `Ctrl K` (`⌘ K` on Apple
  devices), below `md` a magnifier `ActionIcon`. It opens a `Modal` ("Cerca
  nella Stanza", full screen below `sm`) with the query field, a row of
  `Chip`s for the kind (Tutto, Documenti, Note, Commenti, Tag) and a Tag
  `MultiSelect`. Results are grouped under small uppercase dimmed labels,
  each with its kind's Phosphor icon, the title in `sm` semibold, where it
  sits ("in <Documento>", "Commento su <Documento>") and a two-line `xs`
  excerpt; matched words are `<mark>`s in `--accent-strong` semibold on no
  background (`.search-match`). The active result (arrows or hover) has the
  accent's light background, like a mention suggestion. A Note or Comment
  reached through its anchor fades from that same light background
  (`.anchor-flash`, instant with reduced motion).
- **Favorite image** (`DocumentImageGallery`, 2026-09-23, spec 07): an Owner
  picks the image that leads the Document — and so its card — with a heart
  `ActionIcon` at the **bottom right of the image itself**, opposite the
  delete button at the top right. Filled and `--accent-primary` when it's the
  favorite, `regular` weight otherwise; the current favorite's button is
  disabled (`aria-pressed`), so the heart reads as a state, not just a
  button. Unlike deleting, it asks for no confirmation — picking a different
  image undoes it — and it is not gated on edit mode, only on being an Owner.
- **Modals**: centered overlay with backdrop blur, used for Room
  creation, invitations, and the Reveal confirmation (Reveal is
  destructive/irreversible in effect, so it always confirms in a
  modal, styled with `--state-warning`, never the default accent).
- **Empty states**: illustrated with a single large Phosphor
  duotone icon in `--text-muted`, not a stock illustration.

## Language

The UI is in **twelve languages** (spec 09, then 34: English, Italian,
German, Spanish, French, Dutch, Polish, European Portuguese, Russian,
Japanese, Korean, Simplified Chinese; see `architecture.md` → UI
Language). The browser locale picks the language (English for anything
unsupported), and the flag selector in the top bar overrides it for
good. Terminology is the spec's in every language (shared
terms in `context/i18n-glossary.md`), e.g. Room/Stanza,
Document/Documento, Tag, Owner, Master, Player, Comment/Commento
(English/Italian). UI strings quoted in this file are the
English ones; the Italian text is in `it.json` under the same keys. Roles
and "Owner" stay English in Italian too, as
before. The landing page (spec 45) carries the language selector too,
so a signed-out visitor can switch before signing in.

## Icons

**Phosphor Icons**, `regular` weight for inline/UI icons at 18px
(`size={18}`), `bold` weight for standalone action icons at 24px
(`size={24}`), `duotone` weight reserved for empty states and
onboarding at 32px+. Since spec 49 no UI icon is under 16px; the only
exception is a Badge's left/right section, at 14px. Icon color always follows `--text-muted` at
rest and `--accent-primary` on hover/active — never a hardcoded
color per icon.

## Bookmarks (#450, maps #467)

- **Colour**: `--accent-spotlight` (`#e0b25a`, gold) is only for the Master's
  spotlight: the "Spotlighted by the Master" group heading and star, the "new"
  dot. Contrast 9.4:1 on `--bg-surface`, 8.8:1 on `--bg-raised`, 10.0:1 on
  `--bg-base`. Never on buttons or links, which stay `--accent-primary`.
- **Top bar** (design v1, placement A): `BookmarksButton` right of Search on
  every Room page (`data-tour="bookmarks"`), its icon filled and in
  `--accent-primary` while open (no tinted background); Ctrl B
  / ⌘ B toggles it, except in a text field or the editor (Ctrl B is bold there).
- **Panel** (`BookmarksPanel`): a Drawer from the right, 340 px, full screen
  below 48em. Header: icon, "Bookmarks", "Reorder" (a "Done" button while on),
  close ("Reorder" only once there are bookmarks: not while loading, on an
  error or when empty). Sections: the spotlight group first (only when not empty, gold, a
  star, no menu), the member's groups in their order (shown even when empty),
  then "No group" (always). A heading folds its section and has the count;
  a real group's ⋯ menu renames (inline field, Enter/Esc/×), moves up/down and
  deletes after a confirm Modal saying its bookmarks stay, with no group.
  "New group" at the end. Loading: skeleton rows; error: a `danger` Alert with
  "Try again"; empty: `EmptyState`.
- **Row** (`BookmarkRow`): drag handle, the favourite image as a 26 px
  thumbnail only when there is one (a map's row, #467: its icon in a 26 px
  `--bg-raised` square, `.bookmark-map-icon`, `MapTrifoldIcon` for a
  geographic map and `GraphIcon` for a free one, as on the Maps page; it opens
  the map page and is marked there), the name (one line, ellipsis; bold with an
  inset accent bar when it is the open Document, `aria-current="page"`), the
  gold "new" dot, the first Tag in muted text, then ⋯. The row is a link that
  closes the panel. ⋯ has Move up / Move down, one entry per other group, "No
  group", "New group…" (names a group, then moves the bookmark into it) and
  "Remove" in `danger`; on a phone the same entries open in a short bottom
  sheet (`.bookmark-sheet`: as tall as its entries, at most 85dvh, rounded
  top, a grab handle) over the dimmed panel. The group ⋯ menu has no exit
  animation, so it is gone when the delete confirm opens. Esc closes only the
  innermost dialog (the confirm or the sheet), not the panel under it
  (`panelDialogs.ts`).
- **Drag** (`@dnd-kit/sortable`, same `SortableItem`/`DragHandle` as the
  landing): on a mouse, rows drag at once by their handle (5 px); on a touch
  screen only in "Reorder" mode, where the rows stop being links, the ⋯ menus
  hide and the handles grow to 40 px. Dropping on a heading puts it last in
  that section; a bookmark the Master didn't spotlight can't go into the
  spotlight group. Moves show at once and go back if the request fails.
- **Document page and cards**: `BookmarkButton` (a bookmark icon, filled and
  `--accent-primary` when on, no tinted background) right of the Document's name and on each Document card
  of the Documents page and of a custom Section's Documents blocks while the Section is read, never in its
  edit mode (#462; both use `useDocumentCardActions`, one rule); not on the #mention hover preview; hidden
  under View as.
- **Maps** (#467): the same two buttons (one rule, `useMapCardActions` beside `useDocumentCardActions`)
  on each Maps page card (beside the visibility badge; the card's link now covers the card, as on a
  Document card, so the buttons are not inside it), on a Section's maps block cards (`LandingCard`
  `actions`, right of the title) and `md` right of the map's name on its page, free and geographic.
  Never on a mention map (its panel on the Document page and its full-screen page). The spotlight
  dialog's warning names the map ("can't see this map yet"). The Master also gets `SpotlightButton` (a star) that
  opens `SpotlightModal` (its sentence names the group in bold
  `--accent-spotlight`): "All Players" / "Choose Players" (SegmentedControl),
  one row per Player with avatar, name and their Character, or an eye-slash
  "doesn't see it yet"; a `--state-warning` note names who can't see it yet
  (it appears once they can). The toast says for how many Players. However the
  dialog closes (Esc, close button, Cancel, click outside, after confirming),
  focus goes back to the star it was opened from, without scrolling (#464:
  the dialog is mounted only while open, so Mantine's own focus return can't).

## Name generator (#494, #496)

- `components/nameGenerator/NameGeneratorPopover`: a dice `LabeledActionIcon` that opens the generator, a 360px popover on `--bg-raised` (`bottom-end`) on desktop, a bottom sheet with the bookmarks' grip (`bookmark-sheet`) under 48em. It renders nothing under View as. Used in two places only, both through `DocumentFields`' `withNameGenerator` (the "New Document" dialog and a Document's edit mode): the Name field's `rightSection` (a name replaces the text through `execCommand('insertText')`, so Ctrl+Z undoes it) and the last icon of `MarkdownEditor`'s toolbar after a 1px `--border-default` separator (`nameGeneratorRoomId`; inserts at the cursor; hidden in Preview with the toolbar).
- Inside (`NameGeneratorPanel`): nationality (`CulturePicker`, #496 direction A: a Mantine `Combobox` with our own options, one scrolling list (360px max) of 81 in groups: "Usate di recente" (the last 3 chosen, hidden until the first change, no count, the current one in accent text), "Le lingue di Ex Libris", then Europa; Caucaso e Asia centrale; Medio Oriente e Nord Africa; Asia meridionale; Asia orientale e sud-orientale; Africa subsahariana; Americhe e Oceania, each alphabetical in the UI language. Group headers are sticky (12px semibold muted on `--bg-raised`, 1px `--border-default` line, count right-aligned in regular weight). Rows: the label (15px, wraps) and, for a non-Latin script only, the culture's own name muted 13px (ellipsis before it pushes the row) and a bordered 11px script tag (`nameGenerator.scripts.*`). Search ignores "Usate di recente", is accent-insensitive, matches the own name too, shows the match in accent bold and highlights the first result for Enter; on the highlighted option everything takes the option's text colour. On a phone the same groups and headers in the full-screen list, search on top, 44px rows; it is an always-open `Combobox` too, so the first match is highlighted, the arrows move and Enter picks), gender `SegmentedControl`, "Con cognome" switch, the script `SegmentedControl` for the 12 cultures written both ways (Korean since #537; "Latino / Originale" on a phone) or a muted "Solo in …" for the 14 written only in their script (`nameGenerator.only.<script>`), six 36px rows (48px on a phone, hover in Mantine's dark-5 with the name in the accent, a copy icon shown on hover/focus, always on touch, check mark for 1.5 s and a live "Copiato"), the hint and "Altri nomi". For Thai in Latin letters the gender control gives way to a muted "Nomi non divisi per genere" (back with the Thai script, the remembered gender kept). Loading keeps six skeleton rows; 429 and other failures show an alert with "Riprova". Arrow keys move through the names; Escape closes back onto the dice (the dropdown's content is a Mantine Escape layer, so a dialog around it stays open). Choices (`lib/nameGeneratorChoices`) are one set per browser in `localStorage` (`ttrpg.nameGenerator`).
- Layout rules from the fix round: the gender control has a visible "Genere" caption; the script control wraps under "Con cognome" when the row is too narrow (no label is ever cut); "Altri nomi" (with the refresh icon) never shrinks, the hint wraps instead; the popover flips or shifts (cross axis) to stay in the window and scrolls past the window's height; Enter in the nationality search picks the first match (`selectFirstOptionOnChange`); a refused copy shows a `role="alert"` line. In `MarkdownEditor` the last two actions, the separator and the dice form one no-wrap group, so on a phone the toolbar wraps 5 + 3 and the dice is never alone on a row.

## Glossary (spec 79)

- **Page** `/rooms/:roomId/glossary` (`RoomGlossaryPage`): heading, a filter box and the Tag filter (`TagFilter`), a letter bar, then entries grouped under a letter heading (`#` first). An entry is a `Card` with the term in `--font-display` and `--accent-glossary`, aliases in dimmed small text, the definition as `MarkdownText`, Tag badges and linked Documents as links; the Administrator and Master see edit and delete buttons, "New term" in the heading opens a Modal with `GlossaryEntryForm`. `?entry=<id>` scrolls to an entry and outlines it. Linked from the Room Index card, right under "Room home".
- **Highlighted term** (`GlossaryTermPreview`, via `MentionSegmentView`): own color token `--accent-glossary` (#4fb3a9) plus a dotted underline (not color alone), `cursor: help`, focusable. A mouse opens a `HoverCard` (400 ms, 380 px) with the term, aliases, definition (its own terms are not highlighted again), Tags, linked Documents and "Open in the Glossary"; a touch screen opens the same card in a `Popover` on tap. Only the first occurrence of each entry in a text is highlighted. The device switch is on the Account page ("Glossary terms", kept in `localStorage`).

## Markdown text and editor (spec 48)

- **Reading**: `MarkdownText` shows a description or Note text formatted on
  the Document page, the split view and the Session 0 DDI step. Markdown
  `#` is an h3 at the size of a Note title, `##` smaller, the rest body
  size in bold (`.markdown-heading`, display font). Paragraphs are `div`s
  (a mention's hover card can't nest in a `<p>`). Quotes have an
  accent-coloured left bar; code and table headers sit on `--bg-raised`; a
  table scrolls sideways on its own on a phone and keeps words whole. Web
  links open in a new tab.
- **Short previews stay plain**: the Document card and "Mentioned in"
  excerpts show the words without the signs (`markdownToPlain`).
- **Editing**: `MarkdownEditor` wraps `MentionTextarea` in the Document and
  Note forms: a row with the toolbar (bold, italic, heading `##`, bulleted
  and numbered list, quote, link; subtle gray icon buttons) on the left and
  a Write / Preview `SegmentedControl` on the right. The toolbar only adds
  signs around the selection, so mentions inside it stay whole;
  Ctrl/Cmd+B, I and K do the same. In Preview the toolbar goes away. The
  hint under the label ends with a "Markdown supported" link opening a
  cheat sheet popover. A `#` at the start of a line opens no `#`
  suggestions until a letter follows (it may be a heading).

## Room setup page (spec 11)

`/rooms/:roomId/setup` (`RoomSetupPage`, 2026-09-30), opened from the
"Impostazioni" button on a `RoomCard`. The button, and the page, are for
Administrators of that Room only; anyone else who reaches the URL gets a
full-page "Solo un Amministratore…" message with a way back (the backend
enforces the same on every write). It has two sections under a `Title`
order 2, each with an order-3 `Title`. At the top (2026-10-26), **Membri**
and **Immagine della Stanza** + **Visibilità predefinita** are two bordered
`Paper` cards (`--bg-surface`) side by side from `lg` (half each, equal
height), stacked below:

- **Membri** (`setup/MemberManagement`): the table that used to be the
  members page — avatar, name, pronouns, bio, role `Select`, Administrator
  `Switch`, Remove/Leave. Every control is offered, since the page is
  Administrator-only.
- **Tag** (`setup/TagsSection`, spec 25c, 2026-10-07; it replaced the
  separate "Tag principali" editor, its combination adder and "Salva ordine",
  and the boxed Tag list): one section, two bordered `Paper` parts side by
  side from `lg` (half each since 2026-10-26), stacked below. Each part has
  an `h3` (`fz="h5"`), a gray count `Badge` and a one-line dimmed description.
  - **Raggruppamento** (`GroupingEditor`): the Main items as a `CompactList`
    `ol` (position, `#A` or `#A + #B`, up / down / remove `ActionIcon`s
    `sm`), at most 640px wide so the actions stay near the names. **Every
    change saves at once** (no "Salva ordine", no toast): `useSetMainItems`
    updates the cache optimistically, runs the saves one at a time (mutation
    `scope`) and on failure puts the list back and shows the error. Items hold
    Tag ids and resolve names from the Tags, so a rename shows at once.
    Reordering is buttons, not drag and drop. One field adds an item
    (`GroupAdder`): a searchable `MultiSelect` + "Aggiungi"; one Tag is a Main
    Tag, two or more a combination (spec 11_2); a set already listed (any
    order) disables "Aggiungi" with the reason in red under the field.
  - **Tutti i Tag** (`AllTagsList`, `TagRow`): a "Filtra i Tag" field (accent
    and case insensitive, like the mention popup) and a "Nuovo Tag" field
    (Enter or its "+", a refused name shown as the field's error), then every
    Tag alphabetically in a `CompactList` laid out in columns of at least
    240px: `#Name`, the category dimmed, a `Stack` icon (tooltip "Nel
    raggruppamento") when the Grouping uses it, then Rename (pencil) and
    Delete (trash). Rename turns the row into a prefilled, selected
    `TextInput` (Enter or check saves, Esc or X cancels, a 409/422 shows
    under the field), one row at a time. Delete keeps spec 13's confirmation
    `Modal`.

**`CompactList`** (`components/CompactList.tsx`, spec 25 Decision 3, built
with 25c): one bordered `md` box with thin `--border-default` dividers between
~36px rows (`CompactListItem`: leading, label, actions right after the label
or, with `actionsAtEnd`, at the row's end); `columnWidth` lays the rows out in
a grid of as many columns as fit. Rows highlight `--bg-raised` on hover.

## Friends (spec 18_2)

- **Account page, "I tuoi dati"** (spec 31, last card, after "Accesso"):
  "Scarica i miei dati" (`default` button, success toast), a link to
  "Informativa privacy", then a dimmed paragraph and "Elimina account"
  (`outline` red). Its modal follows the Room deletion (spec 13): the red
  "Elimina definitivamente" stays disabled until the word "ELIMINA"
  ("DELETE" in English) is typed; the backend's refusal (e.g. Rooms that
  need a successor) shows as an error toast.
- **Privacy notice** (`/privacy`, `pages/PrivacyPage.tsx`): public, so no
  `AppHeader`; a `Container size="md"` with a back link, title, date, intro
  and one `PageCard` per section; a section's text in the locale files is
  split on blank lines, and a block of "- " lines renders as a `List`. The
  sign-in screen links to it under the provider buttons (dimmed, `sm`).
- **Account page, "Colori delle mappe"** (spec 78, after "Lettura ad alta
  voce"): four `Radio.Card`s (`palette-card`, one column on a phone, two
  from `sm`), each with the palette name, a hint and 16 swatches of 14 px in
  its own shades; the checked card has the accent border (no fading, so the
  swatches stay true). The pick is drawn at once and saved on the account.
- **Account page, "Layout dei Documenti"** (ticket 86, after "Colori delle
  mappe"): two `Radio.Card`s, "Due colonne" (default) and "Una colonna",
  name and hint each; saved on the account (`document_layout`).
- **Account page**: "Inviti alle Stanze" (only while some wait) comes
  right after the page title, "Amici" after "Profilo". Each person is a
  `FriendRow`: `md` avatar, name, pronouns or a detail line, the email only
  when the backend sends it, buttons on the right (wrapping under on
  narrow screens). Accept is `filled` `xs`, Decline and Cancel are
  `subtle` gray, Remove is `subtle` red and confirms in a small popover.
  The friend link is a read-only `TextInput` with a copy `ActionIcon`
  and a `default` "Rigenera" button.
- **Setup member table**: under a member's details, a `compact-xs`
  `light` "Aggiungi agli amici" button, or a `xs` `light` badge (accent for
  "Amico", gray for a pending request).
- **Invite modal**: `Tabs` "Link" | "Amici" (Phosphor icons); the Friends
  tab has a searchable Friend `Select`, the role `Select` and "Invia invito".
- **Friend link page** (`/friends/add/:code`): full-page and centered like
  the invite page, with buttons to the Account page and the Rooms list.

## Relationship maps (spec 28)

- **Document subtitle** (28_0): one dimmed line under the Document's name on
  its page and on cards; edited with the name.
- **Entry points**: a Maps button (`MapTrifoldIcon`) in the Room title
  actions, before export; during View As, a read-only Maps link on the
  Documents page. `/rooms/:roomId/maps` lists the maps as cards (name,
  `VisibilityBadge`, description, Document count, last edit) with "Nuova
  mappa" for whoever may create Documents.
- **The board** (`components/maps/MapBoard`, React Flow): full width under
  the map's title, dark canvas with a dotted background and zoom controls.
  A toolbar panel holds "Aggiungi Documenti" (side panel with search, Tag
  filter and multi-select; Documents already on the map are disabled),
  "Aggiungi testo" and "Raggruppa" (frames the selected cards).
- **The first view** (ticket #554, `lib/mapFit.ts`): the map opens with all
  its cards in the room the toolbar (top), the help line (bottom), the zoom
  controls and the legend (bottom corners) leave free, 12 px clear of them
  and of the board's edge. For each bottom corner the cards go beside or
  above what stands there, whichever leaves them larger: a wide map keeps a
  phone's whole width. The "fit view" control gives the same view; until the
  view is moved, or the map is changed on the board (a card or a group
  dragged, moved by keys, resized, added, an arrow drawn, an undo), it
  follows the board's size (the page's height, a split pane). The control
  makes it follow again. A map opened empty keeps its view when the first
  card comes.
- **Cards**: a Document card is 160 px wide. Its image (picked in the card's
  dialog, else the Document's favorite) is the card's whole background,
  fading into the card surface towards the bottom (`FADE_INTO_CARD`, like a
  Document card's image fades into its own), where the name, linking to the
  Document, and the caption (the map's own or the subtitle) sit; without an
  image the card is just name and caption. A text card is free text, a "title" size has no frame.
  Colors come from the fixed theme set (`MAP_COLORS`), never a free picker.
  Struck cards and groups are drawn crossed out; Master-only items carry a
  small "Solo Master" marker.
- **Moving and selecting** (while editing): a card shows a grab cursor, an
  accent ring on hover and a small grip mark top-left; any part of its body
  (not the name link nor the pencil) picks it up. Dragging on empty canvas
  draws a selection box that selects every card or group it touches
  (`SelectionMode.Partial`), and the selection moves as one. The board itself
  pans with the middle or right mouse button, or with Space held; a hint
  under the board says so. On a touch screen (`pointer: coarse`) and on a
  read-only board a plain drag pans, and there is no selection box nor hint.
- **Groups**: a tinted frame with an optional title, resizable while
  editing; dragging a card into a group puts it in that group. The frame is
  drawn under the cards and the relations (`zIndex: -1`); its pencil and
  resize handles are in a frame of their own in React Flow's
  `ViewportPortal`, above everything, so a relation passing by (its click
  area is wide, and constant on screen) never takes their clicks. What an
  arrow draws in the labels' layer (labels, mark, handle) takes the z-index
  React Flow gives the line when an end is selected or in a selected group.
  **Resizing** (ticket #503, `GroupResizer` in `GroupNode.tsx`): React
  Flow's `NodeResizeControl`s one by one, not its `NodeResizer`. Each side
  line is drawn 1 px thick on screen below zoom 1 and has a grab area 10 px
  across with a mouse, 44 px on touch, whatever the zoom; each corner handle
  a grab area of 12 px, 44 px on touch (`useOnScreenSize`, shared with the
  relation's bend handle and click area). **Every grab area lies outside
  the frame** (a side's along the border, a corner's away from the box):
  the controls are above the group's cards, title and pencil, and inside
  the frame they would take their presses. Out there, while the group is
  selected, they win over a card or relation that close to the border; the
  board's panels are above them. The right side line is in two parts that
  stop 2 px on screen (never less than a board unit) above and below the
  connection dot. **The dot is pressed above everything** (ticket #500
  after QA, `MapHandle.tsx`): the dot in the box is doubled by a second one
  drawn exactly over it in a frame of its own in the `ViewportPortal`
  (`CONTROLS_Z_INDEX` in `lib/maps.ts`, 5000, the z-index of the group's
  controls' frame too; the frame takes no press, the dot does), for cards,
  text cards and groups, because a relation fixed to the right side ends
  on the dot and its click area (wide, constant on screen, raised with a
  selected end) took the press. A drag that starts on a dot always draws a
  relation, selected or not, at any zoom; a read-only board and a mention
  map have neither dot. **Except under a card** (QA re-check): while
  another card drawn above lies on the dot (`dotCovered` in `lib/maps.ts`:
  a higher z-index, or the same and later in the drawing order; touching
  the dot's 12 px box is enough; a group's frame covers nothing) the second
  dot is left out, so the card hides the dot and takes the press there,
  as it hides anything under it. A resize changes only the frame
  (`resizeGroup`): the cards keep their place on the map, also when the
  left or top side moves, and a card whose center the frame no longer holds
  leaves the group as one dragged out of it does (`dropCard`).
- **Arrows**: gentle curves edge to edge between cards or groups (spec 62,
  the geographic map's curve: the middle 12% of the length to the right of
  the arrow's way), drawn by dragging from a card's handle and dropping
  anywhere on the other card. Arrows joining the same two cards fan out,
  40 px apart (A → B and B → A bend to opposite sides); the plain lines of
  a bundle share one curve as 7 px lanes. Ends leave the cards toward the
  curve, arrowheads follow it, labels ride it (dragging one finds the
  nearest point of the curve), and the click area follows the curve.
  **Adjustable arc** (spec 67): the selected arrow shows a round handle
  (14 px, 20 px in a 44 px touch area on a touch screen; the handle, its
  pressable area and the line's keep their size on screen whatever
  the zoom) on its curve, at
  the middle or just past a label or the Master-only mark sitting there
  (toward the end, else toward the start). **Beside the line** (ticket
  #506): where its area would lie on an end handle's or under a card, it
  sits beside the middle of the line instead, joined by a 1 px stem in the
  relation's color at 75%, and the curve follows it at the same distance;
  dragging it bends the curve through the pointer (either side, 0 is
  straight), double-click or the card's "Reimposta arco" gives the
  automatic curve back. An arrow with its own bend leaves the fan; a bundle
  of plain lines bends as one. Anyone who may move a card may bend an
  arrow; mention maps keep the automatic curve.
  One-way, two-way (a label near each end) or a plain line.
  **Look** (ticket #499): the line is 2 px with round caps, solid, dashed
  (`9 6`) or dotted (`0.1 6.5`); each end that has an arrowhead has its
  own shape, 15 px: filled triangle (default), open chevron or dot. The
  heads are drawn by `MapArrow` itself (`ArrowLook.tsx`), not React Flow
  markers. **Master only is a mark, not a line style**: a 22 px round
  badge with the crossed eye (`EyeSlashIcon`, tooltip "Visibile solo ai
  Master") on the middle of the arrow, which a label gives room to (and
  the mark moves beside a label dragged onto the middle). The selected
  arrow has a 9 px halo under it (`--text-primary` at 28%).
  **Ends on a side** (ticket #500, `EndHandle.tsx`): the selected arrow of
  a board that can be edited shows a square handle per end (12 px, 2 px
  radius, in a 28 px area; 16 px in 44 px on touch; named "Sposta
  l'estremità su <card>") on the line, 22 px from the card (30 px on
  touch). Hollow = the map chooses where the end touches (the default),
  filled = fixed to a side. Dragged within 48 px of its own card or group
  it shows four side targets (10 px discs, the nearest one 14 px with a
  3 px line along its side; a picture only, drawn above the cards through
  React Flow's `ViewportPortal`, taking no press) and the relation follows
  the nearest side; dropped there the end is fixed to the middle of that
  side, dropped farther away nothing changes. A double click on a filled
  handle, or "Reimposta > Estremità automatiche" in the card, gives the end
  back to the map. A relation with a fixed end is a cubic curve
  (`sideCurve` in `lib/maps.ts`) that leaves the side going outward and
  goes round its own card when the other end is behind it; with no fixed
  end the curve is the one it always was. **Room and size** (ticket #506,
  `layoutHandles` in `lib/relationLayout.ts`): the square keeps its size on
  screen at any zoom, and the handle slides along the line until its whole
  area is off both cards, the two areas never on each other; on a line with
  no room for both (under 56 px on screen, 88 px on touch) the areas are cut
  to share it. **Keyboard** (ticket #506): Tab reaches both end handles; the
  focused one has a 2 px `--accent-primary` ring round its square and shows
  the four side targets, the lit one being the side it is fixed to; an arrow
  key fixes the end to that side, Delete or Backspace gives it back to the
  map, and a hint beside the zoom controls names the keys in place of the
  hint about selecting. Who wins where controls meet:

  | Where | Wins | Why |
  | --- | --- | --- |
  | End handle over a label or the Master-only mark | the end handle | it is drawn after them in the labels' layer (DOM order, no z-index of its own) |
  | Label dropped past an end, over a card (ticket #519) | the label: it is drawn just above the cards | under the card it would be lost; the relation's end handles go up with it and still win over it |
  | Double click on an end handle's area over a label (a short relation) | the label: it is edited; on the square of a fixed end, the end goes back to automatic | the area is not seen, the label under it is (ticket #506) |
  | End handle near the card's connection dot | each its own: the handle sits 22 px out on the line, the dot on the card's edge | they never overlap |
  | Connection dot and a relation ending on it (fixed to the right side) or raised over it | the dot, on its 12 px | its pressed twin is in a frame above the nodes, the relations and their labels' layer |
  | Connection dot and another card lying on it | the card: the dot is hidden and not pressed there | the twin is left out while a card drawn above covers the dot (`dotCovered`) |
  | Second click of a double click on a label, with a handle or the relation card just shown under the pointer | the label: it is edited | a handle or card that appears where the board was just pressed (8 px of slack with a mouse, 12 px with a finger; 40 px until ticket #506 held back handles 23 px from the finger) takes no press until 500 ms after that press (`usePressableSoon`; `MapBoard` records every press) |
  | A handle pressed right after the relation is selected | the handle, unless it came up under the pointer | only what appears under the selecting press waits |
  | Bend handle and end handles on a short relation | each its own: the bend handle moves beside the line | their areas never overlap (ticket #506) |
  | Side targets over a card while dragging | nothing: they take no press | the drag belongs to the handle |
  | Bend with a fixed end | both: the bend moves the middle of the fixed-side curve, the fan spreads from 0 | a fixed end does not leave the fan |

  **Labels** (ticket #500): a label is as wide as its text up to 200 px,
  then wraps (centered, line height 1.35), up to 120 characters. A label
  dragged away is joined to its relation by a **leader line** when the gap
  between its box and the curve is more than 16 px (measured on the gap,
  not on the stored offset): 1 px on screen at any zoom, solid whatever
  the relation's style, the relation's color at 75%, with a 5 px dot on
  the curve; it takes no press and fades with the relation under the
  legend highlight. A label the board places never has one. A dropped label
  lands under the pointer on a bent relation too (`labelSpotAt`, ticket
  #506), past an end of the relation too, up to 2000 px (`labelPast`, ticket
  #519): it keeps its distance past that end and to the side when a card
  moves. **Along the
  relation**: with the card's orientation choice both labels are turned to
  the curve's direction at their place (at the leader's point when dragged
  away), never upside down (`readableAngle`: -90 to 90 degrees); they are
  still dragged and double-clicked the same way.
  **Which card a label is towards** (ticket #529, `LabelSign.tsx`): each
  label of a two-way relation carries a sign, 18 px wide and as tall as the
  label, on a ground of the relation's color, with an `ArrowRightIcon` (13 px,
  bold, `--bg-base`) turned straight to the center of that card or group. It is
  on the left of the words when the card is there, else on the right, also for
  a card almost straight above or below; on a label along the relation both
  are measured as the label is read. The words stay on the label's place and
  wrap where they do without it: only the box grows, on that side, and that
  box is what the leader line, the handles and the board's placing use
  (`layoutRelation`). Within 12 px of its own card's center a label has no
  direction, so the sign keeps the one from the other card. A label the board
  places is placed as on any relation, without its sign; where the sign then
  touches a card or the other label, it goes to the nearest clear place on the
  line or beside it, at most 24 px from it (`beside`, about a label's height),
  and stays where it was if there is none, even under a card. None on one-way relations and plain lines. Screen readers
  are told the card's name instead ("alleata, verso Anna"), on a read-only
  board through hidden text. The relation card has the same sign (18 x 16 px,
  3 px radius) before "Etichetta verso <card>", turning with the one on the map.
- **Relation card** (ticket #499, `RelationCard.tsx`): a click on an arrow,
  its label or its mark selects it and opens a floating card on the board
  (292 px, 324 px on touch; `--bg-raised`, 1 px `dark.4` border, `md`
  radius, shadow; not a `Modal`, the board behind stays usable). **Where it
  opens** (`placeRelationCard` in `lib/relationCard.ts`; ticket #500 after
  QA): where it covers none of the relation's own controls (the two end
  handles, the bend handle, the labels: `relationControls` in
  `lib/relationLayout.ts`, the layout `MapArrow` draws) and none of its
  line, trying below the middle, below the whole relation, above the
  middle, above the whole relation, then the same beside it, the freer
  side first; it prefers a place that leaves the two joined cards or groups
  in view too (ticket #506). **Folded** (ticket #506): with no place clear of
  the controls it opens folded (title, ends, first label field, without the
  orientation buttons) and is placed at that size, where it covers the
  fewest controls, then the fewest joined cards, then the least of the
  line. The caret beside the close button ("Riduci" / "Mostra tutte le
  opzioni", 44 px on touch) is always there; unfolded, the card stays where
  it is as far as the board lets it, folded it is placed clear again. Always inside the board, dragged by its
  header and never out of it. Opened under the pointer, it takes no press
  until 500 ms after the press that opened it (`usePressableSoon`, like
  the handles): the second click of a double click on a label goes to the
  label, never to a control of the card; opened anywhere else it is
  pressed at once. Taller than the board it scrolls, and grows by the
  scrollbar's width so nothing is cut. It is measured and placed as wide
  as it is seen: the touch width is read in the first render
  (`getInitialValueInEffect: false`) and the scrollbar's width is settled
  before the place is chosen. Every choice is in view and applies at once, with no Save: the
  two ends, direction (`SegmentedControl`), label (two fields "Etichetta
  verso <card>" when two-way), color (6 swatches + "Altri"; 22 px discs, on touch 32 px discs in 44 px
  targets, six to a row, "Altri" / "Meno" 44 px wide too; the legend's
  meaning under them), "Tratto" and "Punta" as rows of three 38 px buttons
  with a drawn sample (44 px on touch; one "Punta verso <card>" row per
  arrowhead, none for a plain line), the Master-only `Switch` (Master
  only), and a footer with a "Reimposta" menu ("Reimposta arco", off for
  the automatic curve, and "Estremità automatiche", off when both ends are
  automatic; the button itself is off when both are) and "Elimina la
  relazione". Right of the first label field, two joined icon buttons
  (30 px, 44 px on touch, `aria-pressed`, tooltips "Etichette orizzontali"
  / "Etichette lungo la relazione"; `LabelOrientationSample` in
  `ArrowLook.tsx`: a slanted line with a bar level or along it) turn both
  labels (ticket #500), so the card is no taller.
  The close button, Esc and a click on the empty board close it. A new
  arrow opens its card with the cursor in the label (set once the card is
  placed and visible, not with `autoFocus`: a browser gives no focus to a
  hidden field), so typing goes into the label at once. **Label in place**: a
  double click on a label turns it into a field on the map (2 px accent
  ring, hint "Invio salva · Esc annulla"); Enter or a click outside
  saves, Esc gives the label back, an emptied label is removed. The field
  wraps like the label (up to 200 px wide, no line break: Enter saves) and
  is horizontal while typed. Geographic links still use `ArrowDialog`,
  and keep their 60 characters.
- **Editing**: cards, texts and groups have a small pencil button that
  opens their dialog; a relation has its card (above). Saving is
  automatic; the header shows
  "Modifiche non salvate", "Salvataggio…", "Salvato", or the error with
  "Riprova". Below the `sm` breakpoint the board is read-only with a note.
  **Leaving with something unsaved** (ticket #527, all three kinds of map):
  another page of the app, View As or another tab sends it at once, and
  closing or reloading the tab has the browser ask first, in its own words
  (never in the Demo). If the save sent on leaving fails, a red notification
  says "Le ultime modifiche alla mappa non sono state salvate.". A label
  still being typed on the map is saved too; a drag not released is not.
  A viewer who has lost the right to edit (the map closed to Players, a role
  changed) gets that notification once, on the page, when the save fails; the
  browser no longer asks. The change stays drawn, with "Riprova", and can be
  saved if the map is opened again before the page is left. A narrow window
  takes no right away: a waiting change is still saved.
  On a board that can't be edited (ticket #521) a relation's label is plain
  text, not a control: a drag that starts on it pans the board, with the
  default pointer. A label being dragged when the board turns read-only goes
  back to its place and nothing is saved.
  So does a card or a group being dragged, and a group being resized
  (ticket #523, `useBoardGesture`), a mention map's cards included, also if
  the board can be edited again before the pointer is released.
  **A second finger** (ticket #525) gives a drag or a resize up in the same
  way, and the pinch zooms the board. **Arrow keys** (ticket #525) move the
  selected cards and groups 5 px a press, 20 with Shift (React Flow's own
  keys), and the move is saved; a card joins or leaves a group as when it is
  dropped there. The keys do nothing during a drag or a resize.
- **Undo and redo** (ticket #501; built without a mockup, on the product
  owner's word): two icon buttons at the end of the board's toolbar
  (`ArrowUUpLeftIcon` "Annulla l'ultima modifica", `ArrowUUpRightIcon`
  "Ripeti la modifica"; 30 px, 44 px on touch), each off when it has nothing
  to do; Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y (Cmd on a Mac) do the same, except
  in a text field, under an open dialog and during a drag. The letters typed
  in one go in the relation card's label field are one step, and so are the
  arrow keys pressed in a row on the same cards, however slowly: a press on
  the board, another change, an undo or a redo ends the run. A relation
  brought back does not open its card. A read-only board and a mention map
  have neither.
- **Alignment** (ticket #501): "Allinea", beside "Raggruppa", is a menu with
  six ways to line up the selected cards and two to space them evenly; off
  with fewer than two cards, the last two items with fewer than three. A
  group's frame does not count as a card. A dragged card, group or selection
  (as one box) snaps within 6 px on screen to another card in view, edge to
  edge or center to center; **guide** = a line 1 px thick on screen in
  `--text-primary` (the accent is the color of selected cards), 12 px longer
  at both ends than what stands on it (`AlignmentGuides.tsx`), one per axis.
  Alt held: no guide, no snap.
- **Color legend** (spec 68): a free map's relation colors can each carry a
  meaning ("Rosso: Avversario"). The board shows a "Legenda" panel
  bottom-right (250 px, one row per color in use with a meaning: a short
  curved sample in the color and the meaning), foldable to a pill chip with
  colored dots, remembered per map in `localStorage`. **It gives way to
  the selected relation** (ticket #506, `YieldingLegend.tsx`): while it lies
  on one of that relation's handles or labels it folds to the chip, and is
  whole again once the relation is closed; nothing is remembered, and opened
  from the chip meanwhile it stays open until then. Clicking a row
  highlights its relations (the others fade to 20%); clicking it again, the
  empty board or `Esc` clears it. On a phone and on the small linked-map
  board of a Document page the legend is only the chip, opening a bottom
  drawer. Nothing shows to a viewer when no used color has a meaning; an
  editor then gets a "+ Legenda" chip. The pencil opens "Legenda dei
  colori" (`MapLegendDialog`): used colors first, meanings of unused colors
  folded below, and views to apply a Room preset (radio cards with a
  replace warning), save the map as a preset and manage presets (Master
  only). A linked map names its preset; only the Master edits it there,
  others can "Scollega". The relation dialog shows the chosen color's
  meaning, and the color swatches name it on hover.
- **Area legend** (ticket 77b): a geographic map has the same panel,
  titled "Legenda aree", bottom left of the canvas, 12 px in (ticket #542;
  a chip on a narrow board, see Geographic map); each row's sample is a
  16 px rounded square filled at 35% with a 2 px outline in the area's
  color (`LegendSample kind="areas"`, always through `colorValue`).
  Clicking a row fades every area of another color (and its name) to 20%;
  pins and links stay. The area dialog shows the chosen color's meaning
  like the relation dialog. "Gestisci preset" lists two separate sections,
  "Leggende delle relazioni" and "Leggende delle aree", each headed by its
  sample and with its own "Nuovo preset"; a map applies only presets of
  its kind.
- **Several areas of one Document** (ticket 77): selecting one outlines
  all its areas (a halo in `--text-primary` at 45%, not a new hue), its
  card says "Area 1 of 3 of this Document" and offers "Aggiungi un'area".

## Mention map (spec 36)

- **Entry point**: a `GraphIcon` button in the Document page's title
  actions, before History, for whoever may create Documents (or manage the
  existing map). It opens `MentionMapModal`: a depth control (0 to 3, a
  `SegmentedControl`), a live preview line ("Documenti: N · Relazioni: N"),
  the cap notice, and Create or Save; for an existing map also Delete (with
  an inline confirm) and "Copia come mappa libera", which opens the copy.
  When the viewer manages free maps, a `NativeSelect` "Mappa" between the
  depth and the preview offers "Nuova mappa delle menzioni" (or the
  Document's own map) and those maps; picking one hides the depth, the
  preview, Delete and Copy, shows a one-line note that the map shows on
  the page as it is, and the button becomes "Collega al Documento", which
  links the map unchanged and closes the modal (spec 36 Decision 15).
- **Linked map**: `LinkedMapPanel`, under `MentionMapPanel` in the aside:
  the map's name, a read-only board 360 px high, "Schermo intero" to the
  map's page and, for its managers outside View As, a `LinkBreakIcon`
  button "Togli dalla pagina del Documento".
- **On the Document page**: `MentionMapPanel` sits in the aside under the
  Document's images (the aside is wide when there is a map), a read-only
  board 360 px high with a "Schermo intero" link, shown only when the map
  has at least one arrow for the viewer.
- **Full screen**: `/rooms/:roomId/documents/:documentId/mention-map`
  (`MentionMapPage`). `MapBoard` in `mode="mention"`: cards can be moved and
  recolored (`CardColorDialog`), nothing else (no adding, deleting,
  connecting, arrow editing, toolbar). Changes save automatically like a
  free map; read-only on phones and in View As. The center card is gold.

## Geographic map (spec 38)

- **Creating**: "Nuova mappa" has a `SegmentedControl` "Tipo di mappa"
  (Lavagna libera / Mappa geografica) with a one-line description; the Maps
  list marks a geographic map with a gray "Geografica" badge.
- **The board** (`GeographicBoard`): the plane on `--bg-surface` (or its
  background image, stretched) inside the same bordered box as the free
  board, under the toolbar strip (below). Areas: a polygon in their
  palette color, filled at 22% or outline only, dashed when "proposed".
  Links: a 2 px dashed curve over a 4.5 px `--bg-base` line at 70%, with an
  arrowhead (1 px `--bg-base` edge), from an area's outline or short of a
  pin. Markers, names, handles and strokes keep their screen size whatever
  the zoom. Master-only items are drawn at 65%, items the Tag filter leaves
  out at 20%.
- **Names** (ticket #543, `GeoLabelLayer`, placed by `lib/geoLabels.ts`):
  every name is SVG text on a **plate**, `--bg-base` at 90%, radius 3 px,
  padding 1 x 6 px, no border; the picture is not dimmed. A place's name:
  Inter 13 px / 500, `--text-primary`, beside its marker on the side chosen
  for it. An area's name: EB Garamond 16 px / 600 with its subtitle (Inter
  12 px, `--text-muted`) on the same plate, centred. A link's label: Inter
  12.5 px italic in `--text-primary`, after a **dot in the link's color**
  (`colorValue`; 6 / 7 / 9 px at the three sizes, 5 px before the text,
  inside the plate and counted in its width), beside the curve. Never write
  a link's label in the link's color: `brown`, `midnight` and `cobalt` stay
  under 4.5:1 on the plate (fix round of #543). **Master only**: the
  name in `--text-muted` after an `EyeSlashIcon` (13 px), the plate at full
  strength; on a link the dot comes first, then the eye. **Left out by the Tag filter** (or by a legend row): name and
  plate at 20%. Do not put a halo or a text stroke back: the plate is what
  makes a name readable on a picture.
- **Where names go** (ticket #543): no plate covers another plate or a
  marker, and none leaves the plane. Names are placed in priority order,
  places, then areas, then area subtitles, then link labels; one with no
  free spot at this zoom is **not drawn**, and comes back when zooming in
  makes room (no fixed zoom threshold). A place's name moves to another
  side when its own is taken, first where it runs along no area's outline.
  An area's name goes inside its area near the centre where its subtitle
  has room under it too; else over the area's edges where the subtitle has
  room (the plate's centre still in the area; second fix round of #543: a
  name inside without its subtitle comes only after that); else inside
  without the subtitle; when it doesn't fit inside it is left out if the
  same Document is named on another of its areas, else written whole over
  the area's edges (up to half as wide again as the area), else whole
  beside the area; it is cut to fit inside only when the whole name has no
  free spot. A link's label slides along its curve, never onto an area's
  outline. **Widest text** before the ellipsis, at the medium size: a
  place's name and a link's label 156 px (a plate of 168 px), an area's name
  236 px, a subtitle 168 px; the eye and the dot are added to the plate, not
  taken from the name. The other sizes get the same widths in ems
  (`widestText`), so every name is cut at the same character at the three
  sizes and a smaller size never shows less of it; do not give a size a
  width of its own. No plate is wider than the plane: zoomed far out a name
  is cut to what the plane holds and left out when not even that fits, on
  hover too. The **whole name** shows on hover and on keyboard focus of its
  item, raised (`--bg-raised`, 1 px `--text-primary` ring, over the other
  names), never over a place's marker, its own or another's (ticket #549,
  `wholeBox`): it keeps its line when that covers no marker, else it goes
  to the nearest line over or under the markers in its way (14 px from the
  marker's point, over first), no further than three plate heights from its
  own line. With no such line the name is shown **cut** (ticket #563,
  `activeBox`): a cut name stays on its plate, with the full name as its
  title; a name that was left out at rest is drawn cut where it was tried,
  moved the same way to the nearest line that covers no marker, inside the
  plane. Only when that has no line either, or the plane is smaller than
  the cut name's plate, nothing is drawn: the place's marker (and a named
  area's shape) then carries the full name in a `<title>` while the pointer
  or the keyboard is on it, so the pointer gets the browser's tooltip, and
  only then (a tooltip beside a name that is on screen says it twice; the
  product owner may ask for it always). **Where a name goes under the
  pointer is looked for on hover and focus, for that one item, never for
  every name when the names are placed** (#563 fix round): doing it for
  each name left out froze a map of 300 places for 12 to 27 s at each zoom
  step. `offMarkers` looks only at the markers over the plate's width and
  within reach, and tries each line once. A cut name drawn this way for a
  place or an area keeps its `<title>` for the pointer but is `aria-hidden`
  (the marker or the area tells the name); a link's label is not, because
  the link says only which places it joins. It
  may lie on other names. When the plate left its line, the cut name's spot and the way from
  it to the plate (`bridgeOutline`, transparent) still count as the name,
  so the pointer can go from one to the other in a straight line. A name
  with no room shows the same way, and the selected item's name is always
  drawn. The full name is always the item's accessible name. **Markers are
  drawn after every name**, so a marker is always in sight and takes its
  own hover and click; do not draw anything of a name over them.
  **No name's element moves in the document** (ticket #550): a raised or
  focused name is a second copy drawn after the others (`data-label`),
  over its own name, which stays in place unseen (`data-label-under`,
  opacity 0) and still takes the pointer. Do not re-order the names to
  draw one last: the browser sends no `pointerout` for an element taken
  out and put back under the pointer, and the place then stays looking
  hovered after the pointer has left. The unseen name is `aria-hidden` and
  has no `<title>` while its copy is drawn (ticket #563), so assistive
  technology meets the name once; at rest a cut name keeps its title.
  **What is hovered is read on the map, not on each item** (ticket #563):
  every marker, area, link and name says which item it is (`data-hover`),
  and the board sets the hover from the `pointerover` it hears on the
  `svg` (none when the pointer is on the plane, or leaves the map). Do
  not go back to `onPointerEnter` / `onPointerLeave` on the items: a zoom
  places the names again and can take the element under a resting pointer
  out of the map (a name with no room any more, the way to a whole plate),
  the browser then sends no `pointerout` for it, only a `pointerover` for
  what is under the pointer next, and the place stayed looking hovered.
  Nothing is checked at a view change or at a pointer move.
- **Places** (ticket #543, `GeoPinMarker`): a Document's place is a 15 px
  square turned 45° with a 2.4 px `--bg-base` dot in its centre, a plain one
  a 16 px circle: they differ in shape, not only in color. Both in their
  palette color with a 2 px `--bg-base` stroke and a soft shadow. Hover: a
  30 px ring (`--text-primary` 1.5 px, 18% fill) and the raised plate.
  Keyboard focus (places are reached with Tab; Enter or Space opens one): a
  2 px `--accent-primary` ring on marker and plate. Selected: a 2 px
  `--text-primary` ring. Markers do not change with the names' size.
- **"Dimensione dei nomi"** (ticket #543, `LabelSizeMenu`): a `md`
  `ActionIcon` (`TextAaIcon`) first in the strip's right group, before the
  zoom, light accent while its popover is open. The popover (270 px): the
  title, a `SegmentedControl` Piccoli / Medi / Grandi, a muted line "Vale
  solo per te. Misura della mappa: <size>.", then, default-variant and full
  width: "Usa <size> per tutti" only for a manager of the map whose choice
  differs from the map's size, and "Torna alla misura della mappa" for
  anyone with a choice of their own. The three sizes scale every name
  together: places 11 / 13 / 16 px, areas 14 / 16 / 20, subtitles 11 / 12 /
  15, link labels 11 / 12.5 / 15.5. With no choice of their own a member
  sees the map's size, selected in the control. A member's own choice is
  kept in the browser **per member and per map** (`lib/geoLabelSize.ts`,
  `localStorage` key `ttrpg.geoLabelSize.<userId>.<mapId>`): another member
  signing in on the same browser starts from the map's size. The Master's
  "Vedi come" does not inherit the Master's choice: the preview has its own
  (`<masterId>.as.<memberId>`), apart from that member's too. The Demo keeps
  it under the sample Master's id. On a Document's page (the
  linked map) the menu is there without "per tutti".
- **Toolbar strip** (`GeoToolbar`, ticket #542): one strip on top of the
  board's box, never over the plane: 48 px, `--bg-surface`, a
  `--border-default` line under it, 8 px gaps, `role="toolbar"`. Left: the
  map opens for reading (38b); its managers see a default-variant "Modifica
  la mappa" button (`PencilSimpleIcon`), which swaps in the tools Seleziona /
  Area / Luogo / Collegamento (a `SegmentedControl`) and a light "Fine
  modifiche" (`CheckIcon`); "Filtra per Tag" (a `Select`, 180 px) is for
  everyone. Right, in the same places while reading and editing:
  "Dimensione dei nomi" (ticket #543, see below) | zoom out,
  the zoom as a percentage (`--font-mono`, 13 px, muted, written the
  language's way), zoom in | "Mostra tutta la mappa" (`FrameCornersIcon`) and
  "Riempi il riquadro" (`ArrowsOutLineHorizontalIcon`) | "Schermo intero" /
  "Esci da schermo intero" (`CornersOutIcon` / `CornersInIcon`); 1 x 24 px
  dividers; every one a `md` `ActionIcon` with a tooltip and an accessible
  name. **Narrow form** (canvas under 720 px, e.g. beside the split pane;
  always on a Document's page): "Modifica la mappa", "Fine modifiche" and
  the filter are icon buttons (the filter a `FunnelIcon` opening the Tags as
  radio items in a menu, light accent while a Tag is chosen), no percentage,
  and the legend is its chip, opening the panel above it until folded again
  (nothing remembered). Where even that doesn't fit on a row (a phone in
  full screen, long labels) the right group wraps under the left.
  **"Luoghi"** (ticket #544): after the filter, a default-variant button
  (`ListBulletsIcon`), an icon in the narrow form, light accent with
  `aria-pressed` while the places list shows; not on a Document's page.
  **Phone form** (below `sm`, ticket #544): 52 px, 6 px gaps, every button a
  40 px `ActionIcon`: Luoghi, the filter and "Dimensione dei nomi" on the
  left; the two fits and full screen on the right. No zoom buttons, no
  percentage and no dividers: a phone zooms with two fingers.
- **Places list** (ticket #544, `GeoPlacesList`, rows from
  `lib/geoPlaces.ts`): the map's areas and places, not its links, a
  Document with several areas once, sorted by name (`compareNames`). It is
  built only from the board the viewer received, so nothing hidden is in it
  (VR-07), and it holds only what the Tag filter leaves lit. **Header**:
  "Luoghi" (15 px / 600), the count in `--text-muted` ("7", or "3 di 7"
  while the search or the Tag filter narrows it), a `sm` close button
  (40 px on a phone).
  **Search**: "Cerca un luogo" with a magnifier, on the name and the
  subtitle, ignoring case and accents; it has the focus when the list
  opens, except on a phone, where the list itself has it and the field
  takes it when tapped (the on-screen keyboard would cover the list). An
  empty list says why: "Nessun luogo con questo nome." for a search,
  "Nessun luogo con questo Tag." with nothing typed under a Tag filter,
  "Questa mappa non ha ancora luoghi." for a map with none. **Row** (at least
  44 px, 7 x 8 px padding, radius `sm`): the place's sign (`GeoPlaceSign`:
  the map's own marker for a pin, the legend's sample for an area) in its
  color, the name (15 px) with the subtitle under it (13 px,
  `--text-muted`), and right the kind in `--text-muted` (12.5 px):
  "Documento", "Luogo", "Area" or "N aree"; a Master-only place has a 14 px
  `EyeSlashIcon` before it. Hover and the selected place's row: dark-5; the
  row the arrow keys are on: a 2 px `--accent-primary` outline. **Keyboard**:
  the rows are a `listbox` named "Luoghi" the search field points at
  (`aria-controls`, `aria-activedescendant`); Up and Down move through them
  from the field, Enter chooses (the first row when none). Escape closes
  the popover and the sheet wherever the focus is, with the focus back on
  "Luoghi" (in full screen the next Escape then leaves it); in the docked
  panel it gives the focus to the map. The list's own close button gives
  the focus back to "Luoghi" in every form. After a choice the focus is on the
  chosen place's marker, with the keyboard's ring, or on the map for an
  area, which has no marker. **Three forms**: on a wide board (720 px or more) a panel
  docked on the board's left, a grid column of 312 px on `--bg-surface`
  with a right border, so both fits use the canvas that is left and the
  legend stays clear of it; it stays open after a choice, until its close
  button or "Luoghi". On a narrow board a popover over the canvas (8 px in,
  312 px, `--bg-raised`, border, shadow, at most 520 px, a `dialog`), which
  a choice closes; a docked list that a choice makes narrow (the split pane
  opening) steps aside the same way and is back when the board is wide
  again. On a phone a `BottomSheet` three quarters of the screen. Closed
  when the map opens; not saved. **A choice** centres the map on the place
  at the same zoom (an area on its middle, zoomed out until it fits with
  24 px around; several areas on all of them), selects it and opens it as a
  click would. It never zooms out past the whole-plane fit (under a tall
  sheet an area may then be larger than the strip left free), and the zoom
  a fit forced is not kept: the next place, or the same one once its sheet
  is shorter, is shown at the zoom the reader had. When a Document's areas
  do not fit the free part together at that zoom (far apart, above a
  phone's sheet), the one that was tapped is centred there, the first one
  for a choice from the list, so part of the place is always in view; an
  area taller than the strip has its centre in it. The tapped area stays
  the selected one when the pane opens for its Document.
- **Bottom sheet** (ticket #544, `BottomSheet`, phones): fixed to the
  bottom of the screen, `--bg-surface`, a top border, 14 px top corners, a
  shadow above, a 40 x 4 px grab bar (dark-4), z-index 150 (over a map's
  full screen, under dialogs and menus); its content scrolls inside. Not
  modal: the map above still pans and zooms. A plain place's sheet is as
  tall as its content, half the screen at most; a Document's is half the
  screen and its bar is a button ("Ingrandisci il pannello" / "Riduci il
  pannello", dragged or pressed; the click a mouse drag ends with is not a
  press) that takes it up to the app's header and back; the places list is three quarters, over the place's sheet. The
  panes inside paint their sticky header with `--pane-bg`, which the sheet
  sets to its own color.
- **Two fits** (ticket #542): the map opens with the **whole plane**, 12 px
  clear of the canvas edges; "Riempi il riquadro" fills the canvas on its
  looser side (a portrait plane takes the width), centered, the rest by
  panning. The one in view has the light accent variant and `aria-pressed`
  ("Riempi" stays marked while only panned); neither once zoomed. Not saved.
- **Places on the canvas**, each 12 px in, so none covers another: the
  legend bottom left, the selected place's card top right, the drawing hint
  bottom centre (beside the legend when the canvas is too narrow for both;
  its sentence wraps, its buttons don't), a failed save top left in full
  screen. Bottom right stays empty. While a tool is on, the hint says what
  to click, with "Togli l'ultimo angolo" and "Chiudi l'area" while drawing,
  and Annulla.
- **Full screen** (ticket #542, on the map's page only): the page's split
  (`SplitView cover`) becomes a fixed layer over the window, z-index 140
  (under the phone's lower pane, dialogs and menus); the top bar with the
  Demo banner and the page heading are not drawn; the board has no border
  or radius and the map's name (display font, 20 px, the page's `h1`) is
  first in the strip. The split pane stays beside the map and a click on a
  place still opens it. The same button, or Escape once no dialog, menu,
  filter list, highlighted legend color or tool is open, leaves it; zoom
  and position are kept; not saved. Not the browser's Fullscreen API.
  Meanwhile the page under it does not scroll and keeps no scrollbar gutter
  (`html.window-covered`), so the layer reaches the window's right edge; an
  expanded control in the pane (`aria-expanded` alone) does not hold Escape.
- **Page heading** (ticket #542, geographic maps from `sm`): the description
  sits on the name's line (15 px, muted, a left `--border-default` line,
  one line with an ellipsis, whole in a tooltip on hover or focus), and the
  board starts 12 px under the heading. On a free map the description keeps
  its own line. **On a phone** (ticket #544) a geographic map's heading is
  the breadcrumb and one row: the name (one line, ellipsis), the bookmark,
  the spotlight and "Azioni" as a 40 px icon button (`ActionsMenu
  iconOnly`); no description, no visibility or "unlocked" badge, and the
  sentence "Su uno schermo così piccolo la mappa è in sola lettura." is a
  dimmed first line of the "Azioni" menu, for who could edit the map on a
  larger screen. The board then runs from under the heading to the page's
  bottom margin and opens with the whole plane. A free map's phone heading
  is unchanged.
- **A clicked place** (38b, 50): while reading, a Document's place opens in
  the split pane (opening it if needed), and so does a plain place
  (`?side=place:<area|pin>:<id>`, `PlaceSidePane`: sticky header with the
  name and close button; a muted line with the place's sign in its color
  and "Luogo sulla mappa" or "Area sulla mappa", followed by " · " and the
  legend's meaning of the area's color when it has one; the area's
  subtitle; the note as Markdown; and "Collegamenti", a row per link (top
  border, at least 40 px) with the other end's sign, its name in
  `--accent-primary` and the link's label in italic `--text-muted`, each
  opening in the pane; a dimmed "Nessuna nota" only when there is no
  subtitle, no note and no link; "Luogo non trovato" once it is gone). **On
  a phone** (ticket #544) both open in a `BottomSheet` over the map, which
  keeps its height: the map moves so the place sits in the middle of the
  canvas left above the sheet, twice as close when it was showing the whole
  plane, and closing the sheet keeps the view; the legend's chip stays
  under the sheet. The map's selection follows the pane. While editing, every
  selected place shows the card top right with Modifica; on a phone a Document's card
  has "Apri il Documento". Area names (display font, subtitle under them)
  sit at the centroid unless pins or labels are there, then at the nearest
  free spot, inside their area when they fit.
- **Editing**: a selected area shows square corner handles (drag; double
  click removes one) and round "+" handles mid-side (adds one); a selected
  link shows a round handle on its curve (drag; double click resets).
  `AreaDialog` and `PinDialog` pick a Document (or none, then name, subtitle
  and note), color, fill/dashed or label side, and Master only for plain
  items; links reuse `ArrowDialog`. The header's `MapTrifoldIcon` "Mappa"
  opens `GeoMapDialog` (plane width and height, background upload, URL or
  removal). Delete removes the selection; Escape puts the tool away.
- **Import and export** (38_3): the Maps list has a default-variant
  "Importa mappa" button (`FileArrowUpIcon`) beside "Nuova mappa". Its
  `MapImportModal` picks a `.json` file, reads and checks it, then shows the
  report (counts, plane, how many are bound to a Document, and lists of names
  kept as plain labels: not found, ambiguous, already on the map) above the
  name, description and visibility fields, prefilled from the file; the
  background is uploaded afterwards on the new map. A geographic map's
  header has a `DownloadSimpleIcon` "Esporta la mappa (JSON)" for everyone
  who sees it; a failure shows the error toast.

## Document preview and split view (spec 37)

- **Open menu** (`DocumentOpenMenu`): a click on a `#Document` mention
  (Document page, and the Documents page's cards, where Document mentions
  are links raised above the card's own link while Tag mentions stay
  plain), opens a two-item Mantine `Menu`: "Apri a metà schermo"
  (`SquareSplitHorizontalIcon`) and "Apri il Documento"
  (`ArrowSquareOutIcon`). Ctrl/Cmd/Shift-click keeps the browser's default.
  Below `sm` there is no menu: a click just follows the link.
- **Maps (2026-10-16 rework)**: no hover preview and no open menu on map
  cards. The map pages (free and geographic map, mention map full page)
  have a labeled `SplitToggle` button "Anteprima"
  (`SquareSplitHorizontalIcon`, header before the ⋮ menu, `sm` and up,
  tooltip "Mostra/Nascondi il pannello affiancato"; spec 62c moved it out
  of the ⋮ menu) that opens/closes the split (`?side=` with no value =
  open, nothing picked: the pane says "Seleziona una card per vederne le
  info"). A click anywhere on a Document card, name included, never leaves
  the map: it shows that Document in the pane, opening it if closed
  (`MapBoard`'s `onNodeClick` -> `onSelectDocument`, read-only boards too).
  There the name is plain text (#484: no link, no tooltip, no Ctrl/Cmd-click
  tab, and it drags like the rest of the card); while editing, the name and
  caption keep 28 px from the sides so the grip and the pencil never cover
  them. The small boards on a Document's page have no pane: their names
  still go to the Document.
- **Split view**: `?side=<documentId>` on any Room page (`PageLayout`; an empty
  `?side=` counts as open only where `PageLayout` gets `allowEmptySide`, i.e. the two map pages, and is ignored elsewhere); a `place:` value shows what `PageLayout`'s `renderSide` gives (a geographic map's place, spec 50) and is ignored on a page without it
  (on a phone a geographic map shows either in its own bottom sheet,
  `PageLayout ownPhonePane`, ticket #544; a free map still in the lower half)
  splits it in `SplitView`: the page left, `DocumentSidePane` right (sticky
  header with the name, an "Apri il Documento" icon link and a close
  button, then the whole `DocumentView`). The divider is 8 px, a
  `role="separator"` moved by pointer or arrow keys (5% steps), each pane
  at least 320 px; the ratio is kept in `localStorage` (`splitView.ratio`).
  **Two independent scrolls** (ticket 84, 2026-12-08): open on a page that
  is not a map page, the split fills the screen below its top edge
  (`.split-view-independent`, height `100dvh` less its top and the page's
  bottom padding), the window stops scrolling and each half scrolls on its
  own (`.split-pane-scroll` on the left, the pane's `aside` on the right),
  with a visible thin bar on its own right edge and `overscroll-behavior:
  contain`; the page's scroll moves into the left half on opening and back
  on closing. Card grids sit in `CardGrid` (`.card-grid-scope`, a CSS size
  container), so `.documents-grid` takes its columns from the space it has
  (`@container` 42 / 69 / 114 / 154 / 194em for 2 to 6 columns), not the
  screen. Opening or closing
  the pane **replaces** the history entry (2026-10-15), so the browser's Back
  leaves the page instead of stepping through pane changes; a reload keeps it.

## Landing page, home and sign-in page (spec 45_1, ticket 85)

- `/` (`HomePage`) shows the visitor's landing (`LandingPage`) or, signed in,
  the home with the user's Rooms (`SignedInHome`); the full Rooms list stays
  at `/rooms` (`MyRoomsPage`). Signing in has its own page, `/login`
  (`LoginPage`).
- **Visitor top bar** (`PublicTopBar`): 32px logo from `/favicon.svg` and the
  app name (a link to `/`), `LanguageSelector`, a default "Accedi" button to
  `/login` (left out on `/login`). Signed in, the `AppHeader`.
- **Landing** (ticket #459, direction A "Archivio", replacing ticket 85_2's):
  one `Container size="lg"` column. **Hero** on two columns
  (`.landing-hero-split`, one column below 62em): `h1` at 2.125rem (1.75rem
  below `sm`), the intro dimmed at most 520px, "Prova la demo" (filled,
  `size="lg"` with a 20px bold label, a plain `<a href="/demo">`, the hero's only button) with
  "Senza account. Niente viene salvato."; on the right the **live preview**
  and a dimmed hint under it. Then three sections with a display-font `h4`
  title and a fine rule: **"Per chi gioca"**, two equal columns
  (`.landing-role`, crown and user icons) of four reasons numbered in the
  mono accent (`.landing-step-number`, `ol.landing-role-list`); **"Invece
  di…"**, a Mantine `Table` (`.landing-cmp`) of five needs against a shared
  document, a group chat, a wiki and Ex Libris (column tinted 6% accent,
  `.landing-us`), each cell an icon and a word (`.landing-mark-y` success,
  `-n` muted, `-p` warning) with an optional dimmed line; below `sm` one
  `.landing-slim` card per tool and one for Ex Libris instead (no product or
  brand is named); **"Cosa puoi fare"**, the nine features as before, each a
  link to its Demo tour step. One bordered strip "Inizia la tua campagna"
  with "Accedi e crea una Stanza" (the page's only sign-in call besides the
  top bar; `size="lg"`, 20px bold; its label wraps on a phone,
  `.landing-cta-button`, which centres it on one line or two), then the footer with the privacy link. **Why
  large:** the theme's primary button is `#e8e3ea` on `#ea3333`, 3.31:1
  (even white is about 4.2:1), under AA's 4.5:1 for normal text; at 20px
  bold the label is large text (WCAG 1.4.3: at least 18.66px bold), where
  3:1 is AA. The accent is app-wide and stays as it is (ticket #459 review).
  Each role reason is its bold title on one line and the dimmed text under
  it (both sentence-cased), never one run-on line. No provider buttons; the provider names
  (Google, Discord, GitHub) appear only in the texts that say how to sign in
  (the Players' invite line and the closing strip), never in "Invece di…".
- **Live preview** (`components/landing/LandingPreview`, lazy chunk; data from
  `lib/demo/landingPreview.ts` over `demoData(language)`, Italian for `it`,
  English otherwise): a bordered `.landing-preview` box. A bar
  (`.landing-preview-bar`) with "Vedi come" and the Demo banner's
  `SegmentedControl` (Master / Marco / Giulia, a radio group: arrows choose)
  and a subtle "Ricomincia" (below 48em an icon-only `ActionIcon size="lg"`
  with the same name and a tooltip, so it stays on the switch's row). The
  box is a `section` named "Anteprima della Demo: Hoshino Mirai"; the
  Document's name and the Notes' titles are styled text, not headings, so
  the page outline is the page's own. While its chunk loads, a placeholder
  of about its height (660px, 580px below 62em, 813px below 48em),
  `aria-busy` and named "Caricamento dell'anteprima della Demo". The
  Document as the app lays it out: kicker, name, subtitle, `VisibilityBadge`, Tags, the first two blocks of the
  description and the Notes as `MarkdownText linked={false}` (mentions
  colored, never links; Markdown links and images would still be links, the
  sample text has none), the portrait (150px, hidden below `sm`). The Master
  sees "Cosa nasconde" (Solo Master) with an orange light **Rivela** (its
  text without the sample data's opening "Solo Master." / "Master only.",
  which would contradict Rivelato; the Demo keeps it); a Player
  doesn't see it at all and sees no Note badges. After Rivela the focus moves
  to the Note's title; a Player then sees it with `RevealedBadge` and a 2px
  accent rule (`.landing-preview-revealed`). A caption
  (`.landing-preview-caption`, `role="status"`) says what changed. Nothing is
  sent and Demo mode stays off; a reload starts over. With reduced motion the
  preview has no transitions.
- **Home** (ticket 85_1): `PageHeading` "Ciao, {name}" (no name: "La tua
  home"), description "Il taccuino condiviso delle tue campagne", actions
  "Prova la demo" (subtle gray, from `sm`) and "Crea Stanza" (filled, the
  `CreateRoomModal`). Then the user's Rooms (variant B, 2026-12-09) in two
  groups **"Da Master"** and **"Da Player"** (`HomeRooms`): a heading row
  (20px role icon, `h2` at `h4` size, square outline count badge, a fine rule,
  and "Tutte le Stanze (n)" dimmed link to `/rooms` when the group is cut)
  over the My Rooms `RoomCard` grid (`ROOM_COLUMNS`, unchanged cards with their
  "⋮" menu), at most 6 cards per group; a role with no Room is left out.
  Order: last opened on this device first (`lib/recentRooms.ts`), the rest by
  name. Archived Rooms only as "n Stanze archiviate" in a slim line. With no
  Room: a bordered "Le tue Stanze" card with the lead text and two bordered choices on `--bg-base` ("Guidi una
  campagna?" with "Crea Stanza", "Giochi in una campagna?" with a "Serve il
  link del Master" badge), footer "Prova la demo guidata". Below the card a
  slim line to the Demo; footer with privacy.
- **Sign-in page** (ticket 85_3): the visitor top bar without "Accedi", one
  centred bordered `Paper` at most 420px: 48px logo, `h1` at `h2` size "Accedi
  a Ex Libris", one dimmed line, a red `Alert` when `?signInError=1`, the
  provider buttons full width (Google filled, D-07), then "Torna alla home"
  and Privacy over a fine rule.
- Every "Accedi" (landing, Demo banner and tour end, invite and friend pages,
  `SignInRequired`) goes to `/login`; `SignInRequired` adds `?next=` with the
  page it was shown on. `/#sign-in` and `/?signInError=1` redirect there.
- Screenshots: `home-redesign/built/` in the project files (mockups in
  `home-redesign/`).

## Room landing page (spec 55)

- **Route**: `/rooms/:roomId` (`RoomLandingPage`) is what a Room card
  and the quick menu open; `/rooms/:roomId/sections/:sectionId`
  (`RoomSectionPage`) is a custom Section. The Room's name is the
  landing's heading under a "Home" kicker; a Section's kicker is the
  Room's name. Back from Documents, Maps, Session 0 and setup reads
  "Home della Stanza".
- **Cards** (`components/landing/LandingCard`): the Document card's look
  (`document-card room-landing-card`: border, shadow, hover lift, reduced
  motion), title in the display font, an optional single image on the
  right half fading in (`DocumentCardImages`), the description on three
  lines with its mentions accent-coloured but not linked, an optional badge
  ("In corso"). The whole card is one link: no preview, no open menu, no
  split view. Map cards carry no image. Grids reuse `.documents-grid`.
  **A Documents block shows the Documents page's own `DocumentCard`**
  (spec 57c, product owner 2026-11-02), not a `LandingCard`.
- **Blocks** (`SectionBlock`): heading (h2 at `h4` size), then the cards.
  **Since spec 60** the heading is `BlockHeading` (`.block-heading-toggle`:
  caret, name in the display font, a count badge of the cards, each
  Document once), one button that folds the block for every viewer (open
  at first, not remembered); the Index fires `REVEAL_BLOCK_EVENT` so a
  folded block opens before it scrolls there. In edit mode a caret
  `ActionIcon` sits before the block bar. The Documents page draws its
  Main item groups with the same `BlockHeading` (`gap="xl"` between them,
  "Senza Tag principale" last), and its Administrator gets the block's
  "Raggruppa" chip beside the heading (the same `GroupsEditor` popover,
  writing the Main items) and ⠿ handles on the group headings;
  a Documents block's groups and a Session 0 block's features are
  foldable sub-sections styled like the Documents page groups
  (`.document-group`, count badge). A block the viewer sees nothing of is
  left out; the Master reads "Niente da mostrare".
- **Edit mode** (Master, "Modifica" / "Fine" beside the title,
  `EditModeButton`): no layout change, only handles. Drag by a ⠿ handle
  (`components/landing/Sortable`, `@dnd-kit/sortable`: mouse, long press
  250 ms on touch so a swipe still scrolls, keyboard Space/arrows/Space,
  Esc cancels). Landing: each card gets a handle and a ⋮ (Modifica info,
  Elimina; none on the Documents card), and a dashed "Nuova sezione" card
  ends the grid (since spec 60 shown to the Master outside edit mode too) (title inline, Enter creates and opens the Section with
  the add-block tiles), with "Riaggiungi …" for a deleted page card. A
  Section: each block under a bar (`BlockBar`, `.room-landing-bar`): ⠿,
  kind icon, heading edited in place (empty = named after its source),
  Tag chips (`.room-landing-chip`, the last one can't be removed), "+
  Tag", "Raggruppa" (groups popover: sortable chips one per line, "+
  Gruppo" with Tag checkboxes, stays open across saves until closed,
  "Usa i raggruppamenti della Stanza"), the map kind menu, or sortable
  feature chips and "+ Funzione"; a ⋮ with "Elimina blocco"
  (toast with "Annulla" for 5 s). "+ Blocco" is a dashed bar after the
  last block (`.room-landing-add`) and a small "+" between two
  (`.room-landing-insert`, shown on hover or focus), opening the tiles
  (`.room-landing-tile`). Pickers are popovers, bottom sheets (`Drawer`)
  under 48em. Edited areas carry `.room-landing-editing`.
  **Since spec 60**, on a Section in edit mode the title is edited in
  place (`SectionTitleEditor`, `.section-title-input` keeps the heading's
  font; Enter saves, Esc cancels, empty refused), the description under it
  (`SectionDescriptionEditor`, "Aggiungi una descrizione" when empty, a
  textarea saved on blur), and an image button beside the title opens
  "Modifica info".
  **Tool blocks** (spec 60_3, `ToolBlock`): a Session 0 step drawn inline
  under a `BlockHeading`, with the Session 0 page's own step components
  (since #476 the step frame drops its own `h2` there and keeps its
  buttons on a right-aligned row; skeletons while the tool loads).
  The add-block popover (spec 63) has two groups: a "Contenuti della
  Stanza" `Divider` over three tiles (Documenti, Mappe, Clock), then a
  "Sessione 0" `Divider` with a wide "Panoramica" tile and, under a hint,
  the tools as compact default buttons with the toolbox icon.
  A tool hidden from the Players shows the Master a gray light "Bozza"
  badge and, in reading mode, a compact light "Mostra ai giocatori" button
  (eye icon); in edit mode the bar has an eye `ActionIcon` instead (show or
  hide). Deleting a tool opens a confirm `Modal` (no undo toast). The block
  ⋮ menu has "Chiuso all'apertura" with a check when set.
- **Strings** live under `roomLanding.*` (`landing.*` is the public
  landing page's).

## Clocks (spec 61)

- **Face** (`ClockFace`, `.clock-face`): an SVG circle of wedges, one per
  segment, 28 / 64 / 84 / 140 px (`xs` / `sm` / `md` / `lg`, #452). A filled wedge takes its
  mark kind's colour, else the clock's colour from the map palette; empty
  wedges are `--bg-base` with a dark stroke. Each wedge is a `button` (fill
  to it, or empty from it), focus ring on `:focus-visible`; a wedge marked
  by someone else glows for 300 ms (`.clock-wedge-glow`, off under reduced
  motion). A corner badge shows closed (check), lapsed (minus) or locked
  (padlock). The face's `aria-label` reads "Name: 4 of 8, Open".
- **Card** (`ClockCard`, `.clock-card`, #452): horizontal, 340 px (290 px
  `sm` in a Section block, the whole width on a phone), a bordered `Card`.
  Face left (84 px `md`, 64 px `sm`); the name in the display font (two
  lines, a button opening the details), "n/m" in mono, then state, Room
  label and "Decisivo: …" badges on one row; then **one** content line: "Tappa
  N: <label>" with a 2px left rule in the clock's colour (`.clock-card-stage`,
  a 300 ms tint when the clock is marked live, none under reduced motion), a
  dashed rule and "Prossima tappa: …" while nothing is marked, else a 2-line
  plain excerpt of the description, else nothing. Under a rule
  (`.clock-card-controls`): − / + / kind chevron, or "Si sblocca quando si
  chiude «X»" for a locked sequence clock; "Dettagli" (subtle, sidebar icon)
  on the right. The ⋮ menu (`.clock-card-menu`) top right: "Segna…",
  history, edit, archive, delete. Closing condition and Document live in the
  details. `ClockMiniCard` (`.clock-mini-card`): a 28 px face and the name,
  for archived clocks. The legend (`MarkKindLegend`): "Tipi di segno:" and
  each kind's swatch with who may use it.
- **Details** (`ClockDetails`, #452): a right `Drawer` 440 px, a bottom
  sheet at 92dvh below 48em. Header: the group (or "Fuori dai gruppi") as a
  dimmed kicker, the name, state and decisive badges. Face 140 px with "N su
  M", − / + / a labelled "Segna con" button and a dimmed wedge hint. Sections
  only when filled: Descrizione (`MarkdownText`), Tappe with an "N di M"
  badge (`ClockStepList`: reached steps filled in the clock's colour with a
  check, the last reached one bold with "A che punto è"), the Master's
  consequence in a warning-tinted box (`.clock-details-consequence`, eye-slash
  icon, "Solo Master · i Giocatori non la vedono"), Informazioni (a `dl`:
  group and mode, outcome, closing condition, Document, who marks, who sees).
  Footer: Cronologia, Modifica (Master) and an `ActionsMenu` (Segna…,
  archive/restore, delete). It reads the clock from the live list, so marks
  update it with the card.
- **Clocks page** (#452): `PageHeading` with New clock (filled), New group
  and Rules (default, Master) and the Actions menu ("Tutti gli strumenti");
  the legend under it; then areas, each an `h2` (`h4` size, display font)
  with a count badge, absent when empty: "Da approvare" (a Player reads "Le
  tue proposte", or "Proposte" when others' show too, with a violet "In
  attesa del Master" badge; rows `.clock-proposal` with a violet left
  border and a 28 px face), "Gruppi" (bands: a bordered `Card`, the name as
  an `h3`, the mode as an outline badge, one dimmed line on what the mode
  does, "Terminato" and the result, the Master's ⋮ and yellow prompt), "Fuori
  dai gruppi" (no heading when there are no groups), "Conclusi" (one
  bordered box, `.clock-fold` rows "Chiusi e non avvenuti" and "Archiviati"
  with count and a dimmed hint, folded; archived clocks as mini cards). Cards
  wrap in `.clock-grid`. Empty: `EmptyState` with New clock; error: a danger
  `Alert` with "Riprova".
- **Clocks block** in Sections: the `sm` cards in `.clock-grid` and the
  legend; "Dettagli" opens the same panel. In edit mode its `BlockBar` shows
  the "All open clocks" switch and sortable chips (a group reads "Group
  «Name»"), then "+ Clock" opening a picker with the free groups and clocks
  and "New clock…".
- **Clock dialog** (`ClockDialog`, #452): `lg`, full screen below 48em.
  Templates (`.clock-template-tile`) on create, Name and Size; then a
  contained `Accordion` (multiple, chevron left) of four sections, each with
  a dimmed summary on the right while closed: "Cosa legge il tavolo"
  (description, one numbered step input per segment, closing condition,
  Document), "Cosa succede quando si chiude" (Master only, warning tint
  `.clock-dialog-master-only`, "Solo Master" badge), "Colore ed etichette",
  "Chi lo vede e chi lo segna" (visibility, selective members, mark policy,
  "Solo avanti" when the Room allows emptying). Create opens them all
  closed; edit opens those that hold a value. "Salva come modello" on the
  footer's left.
- **Rules dialog** (`ClockRulesDialog`, #452): `Tabs` "Regole", "Etichette
  e segni" and "Modelli" (count badges). Regole: presets and the three
  policies as `Radio.Card`s (`.clock-choice`, accent border when checked),
  each with one dimmed sentence on what it changes; "Annulla" / "Salva le
  regole" only on this tab. The other tabs keep the per-row forms.
- Other dialogs: `ClockGroupDialog`, `MarkDialog`, `ClockHistoryModal`
  (`.clock-history`). Screenshots: `clocks/` in the project files; the #452
  mockups in the private artifact "#452 clocks-ux - design"
  (https://claude.ai/artifact/WymqRFtpC2J6btufkse8NN).

## Demo (spec 45_2)

- While the Demo is on, `AppHeader` shows `DemoBanner` as a full-width row
  under its three columns (`.demo-banner`: raised background, default
  border, `md` radius; deliberately not the accent, which belongs to the
  "view as" preview banner it replaces): a flask icon and "Demo: a sample
  campaign, read-only.", then "View as" + a `SegmentedControl` (Master /
  Marco / Giulia, `xs`), "Exit demo" (default) and "Sign in" (filled),
  `compact-sm`. On a phone it is one line (ticket 84 Decision 12): a flask,
  "Demo", the `SegmentedControl` and a "⋮" holding Restart tour, Exit demo
  and Sign in.
- All the real controls stay visible; a write shows the read-only notice
  where that action shows its errors (form error or `notifyError` toast).
- The Account page shows a `FullPageMessage` ("there is no account in the
  demo") with a way back to the Rooms.
- **Tour** (spec 45_3): a fixed `Paper` card (340px, `withBorder`,
  `shadow="lg"`, `md` radius, z-index 151) with a dimmed "Demo tour · N of
  13" line, an `h2` at `h4` size, `sm` body, then Skip (subtle gray) on
  the left and Back (default) / Next (filled) on the right, all
  `compact-sm`; the last card has Keep exploring (default) and Sign in
  (filled). The lit element is `.demo-tour-spot` (z-index 150, `md`
  radius, a 55% black shadow around it); with nothing to light the whole
  page dims at 40%. The banner gains "Restart tour" (default). Landing
  feature cards gain a `sm` "See it in the demo" anchor.
- Screenshots: `demo/` (and `demo/tour/`) in the project files.

## Session 0 (specs 46, 46c, 46d and 47; ticket #476)

- Steps (spec 47, `ModuleStepper` in `components/sessionZero/ModuleChain.tsx`):
  a wrapping row under the header, `nav` "Steps". Each step is a
  `compact-sm` button "1. Retro": the current one `filled` (with
  `aria-current="step"`), the one on screen but not current `light`, the
  others `default`; a click opens that step on this screen only. A
  Player's steps not reached yet are a grey light badge with a padlock,
  "+N", whose tooltip says how many are hidden. Pushed right, the
  Master's "Next" (filled, caret right) or, while another step is on
  screen, "Bring the table here"; then "Edit steps" (subtle grey).
  **Below 48em** (#552, option H1, `.sz-steps-scroll`): one row, no wrap.
  The steps scroll sideways in their own scroller (no scrollbar, a 24px
  fade at its right edge, the step on screen centred in it when it
  changes); outside it, at the right end, the Master's "Next" (filled) or
  "Bring the table here" (outline in `--state-warning`). "Edit steps" is
  in the heading's "⋮" menu there. A Player has the steps and the locked
  "+N" only.
- "Edit steps" and the chain in "Start Session 0" / "New session": one
  bordered row per step ("2. Stars and Wishes") with "Move up", "Move
  down" and "Remove" icon buttons (arrows rather than a drag, the same
  on a phone), then a "Step" select and "Add step" (default, "+"); "At
  most 10 steps." in dimmed `xs` at the limit. In "New session" each
  Retro, Questions and DDI row has an `xs` "Carry over from the previous
  session" checkbox beside its name, off (spec 47b); "Edit steps" has
  the same checkbox under "Add step" for those kinds once the Room has
  an earlier session. In "Edit steps" each
  change goes at once; removing a step with post-its or questions asks
  first, inside the same dialog.
- The body shows the step on screen: Retro is the two boards as below,
  Lines & Veils alone at full width, Stars and Wishes the post-it board
  with its two fixed columns, Stars (gold) and Wishes (blue), named in
  the viewer's language, with no column menu, no drag by the heading and
  no "Add column".
- Step frame (ticket #476, `StepFrame` in `components/sessionZero/StepFrame.tsx`):
  the Questions, DDI and Poll steps share one frame, `.sz-step`. An `h2`
  (the step's name) with the Master's actions on the right ("Edit
  questions", "Edit polls": default `compact-sm` with a pencil; a Player's
  green "Accepted" badge on a DDI); a **Settings** button (`compact-sm`
  default, gear, caret, `aria-expanded`) only when the step has settings,
  which opens an inline panel on `--bg-raised` (`.sz-settings`, one
  `SettingRow` per setting: the name, one dimmed line on what it changes,
  the control on the right; stacked on a phone), closed whenever the step
  opens and left out of the DOM while closed; then the table strip; then
  the step body. Inside a Section's tool block (`InToolBlockContext`) the
  `h2` gives way to the block's heading and the buttons sit on a
  right-aligned row. An empty step is a dashed box (`EmptyStep`,
  `.sz-step-empty`) with a bold line, a dimmed one and what the viewer can
  do. The viewer's last action ("Create my Document", "I have read and
  accept") sits in a box at the end (`StepFinish`, `.sz-step-finish`,
  `--bg-raised`, green tint and border once done); on a phone
  (`max-width: 48em`) it sticks to the bottom of the screen while the step
  is on it, and when it holds a button only the status line (save state,
  "N of M") stays beside it (design variant A). On a touch screen
  (`pointer: coarse`) every control of a step, its Settings and its editors
  is at least 44px to tap (QA on PR #482): buttons, text inputs and selects
  (44px tall), a clearable select's "x" (44px, the right section widened
  to 72px for it and the chevron; set on the elements by
  `useTouchClearable`, since Mantine writes the button's size inline), a switch's whole row (44px), the icon
  buttons (Move up / Move down, "Remove the choice") and the editor's close
  (44px); the poll editor's number input drops its steppers there
  (`hideControls`, numeric keyboard). Scoped to `.sz-step` and
  `.sz-editor-modal`: the Session 0 header and step bar keep their size.
- Table strip (`TableStrip`, `.sz-strip`): a bordered `md` row on
  `--bg-surface`: the members' avatars (34px circles, `aria-hidden`) with a
  2px ring for their state (green with a check mark = done, dashed green
  = partly, `--state-warning` with a retry mark = to accept again, 50%
  opacity = not yet), the summary ("Answered everything: 1 of 2",
  "Accepted: ...", "Voted: ..."), a 6px success meter (hidden when the
  strip's own column is under 480px: a container query) and a subtle
  "Details" / "Hide details" that opens one row per member (avatar, name,
  a dimmed line, the state badge on the right). Names only come from what
  the API sent: a poll whose names the viewer can't see shows only the
  count; an anonymous one a mask, "Anonymous" and the count. With nobody
  to count it is a dimmed line "No Players in the Room yet...".
- Questions step (spec 47_2, `QuestionsBoard`): the Master's frame has
  "Edit questions", the settings "Tag of the Players' Documents" (hidden
  without a Name question, spec 70) and "Players create their own
  Documents" (switch), and the strip (done = every question answered,
  partly = some). Then a bar: who reads the answers as a grey chip with an
  eye (`.sz-readers`) on the left, "Reveal the answers" / "Hide the
  answers" and "Create everyone's Documents (N)" (filled; only with a
  Name or "New Document" question) on the right; the questions folded into
  one separated accordion row "The questions N" (the targets listed on
  the right, hidden on a phone; open: number in mono, text, target and Tag,
  hint in italics); then one closed accordion row per Player (avatar,
  name, "2/5 answers"), open: "Open the Document" (light) and, since spec
  70, the Player's own fields, editable and autosaved, the Private toggle
  disabled, with the save state under them ("Saved. Giulia sees your
  changes right away."); read-only in a "View as" preview, also in a
  closed session. Empty: a dashed box "No questions yet." with "Write the
  questions" (filled). A Player sees a dimmed lead line, one bordered `md`
  card per question (the number in mono before the question, aria-hidden;
  under it the dimmed "where it goes" line and the hint; a one-line input
  for Name and Subtitle, an autosized textarea otherwise), and on Note
  answers the Private tick as a `compact-sm` toggle button
  (`aria-pressed`): grape light with a padlock "Private: only you and the
  Master read it", or default with an eye "Seen by the table when the
  Master reveals". Answers save 800 ms after typing stops, when a field is
  left and when the step goes away; the save state ("Saving…" / "Saved",
  `role="status"`) and "N of M" sit in the finish box with "Create my
  Document" and why, the green "Your Document is ready." with "Open your
  Document", or what it waits for. Once revealed, the other Players'
  answers in the same accordion. "Edit questions" is an `xl` dialog (full
  screen on a phone) that a click outside doesn't close; closing it with
  unsaved changes swaps the buttons for "You have unsaved changes." with
  "Keep editing" and "Discard" (red light). One folded row per question
  (`EditorRow`, `.sz-editor-row`: number in mono, the text cut to one
  line, the target badge, a caret; the text keeps at least half the row
  and a long badge ("New Document · Place") is cut with an ellipsis first,
  `.sz-editor-row-text` / `.sz-editor-row-summary`; Move up / Move down on the right, inside
  the open row on a phone), one open at a time with the accent border, a
  new question opening on its own; open: text, hint, "Where the answer
  goes" and a Tag select for "New Document" (side by side from `sm`),
  "Remove the question" (subtle red). "Add question", the first problem in
  red `xs`, and Save disabled while there is one.
- DDI step (spec 47_3, `DdiBoard`): titled "Declaration of Intent". The
  Master's settings are the searchable, clearable "DDI Document" select
  and "Start from the template" ("From the template", default); with no
  Document they sit in the empty box instead ("Pick the table's DDI.").
  The strip counts the accepted (to accept again shows "had accepted
  before the change of 18 December"), then the Document: a bordered `md`
  paper with no title of its own (the step's `h2` is the only one, QA on
  PR #482): a top row with the Document's name in dimmed `xs` only when it
  differs from the step's name, and "Open the Document" (light,
  `compact-sm`, file icon) on the right, then the description and each Note the viewer sees;
  skeletons while it loads, a red alert with "Try again" if it can't be
  read. A Player sees a yellow light alert when it changed after they
  accepted, a green "Accepted" badge in the frame once they did, the
  Document, and the finish box "Read it all?" with "I have read and
  accept" (filled `lg`; disabled in a "View as" preview) or the green
  "You accepted this version." with a subtle "Withdraw"; a dashed box
  when there is no DDI yet or they don't see it.
- Poll step (spec 53, `PollBoard` in `components/sessionZero/PollModule.tsx`):
  the frame with the Master's "Edit polls", then one bordered `md` paper
  per poll (from 1200px, two or more polls sit **two per row** in
  `.sz-polls-grid`, each card filling its poll and the winner growing 2%
  instead of 4%; a lone poll and narrower screens keep one column): the
  question (bold) and its hint (dimmed), and at most two light badges on
  the right (ticket #476): green "Open" / grey "Closed" and, for a voter
  with more than one vote, a filled blue "N votes left" (grey at 0). Under
  them the poll's rules in one dimmed `xs` line with an icon each
  (`.sz-poll-rules`, a list named "Poll rules"): "One vote each" / "N votes
  each", "Live results" / "Results secret until revealed" / "Results
  revealed", "Names shown" / "Names seen by the Master only" /
  "Anonymous". The choices are **cards in one centred column** (spec 54,
  at most 44rem, `.sz-poll-cards`), at least 52px tall: `bg-raised`, `md`
  radius, the title bold and under it the description (`MarkdownText`,
  `sm`, dimmed). A voter's card has its radio (one vote) or checkbox
  (unticked ones dimmed once no votes are left) before the title and a
  click anywhere on it but a link ticks it, saved on each change; the
  voter's card has an accent border. Anyone else sees their own vote with
  a filled check. When the viewer sees the tally each card shows "N votes"
  on the right (a tooltip with the names when they may see them) and its
  **left edge** (5px) fills from the bottom in `--accent-primary` to the
  choice's share of all the votes cast. Once the poll shows its results
  (closed, or a secret one revealed) the cards **turn over** (rotateY
  600ms, 80ms apart) to a back that keeps the title and the description
  (v2) and adds the share in `--font-display` 2rem accent on the right and
  "N votes" with, when the viewer may see names, the first five voters'
  avatars (22px) and names and "+N" ("No votes" at 0); the winner card(s)
  get an accent ring and glow, scale 1.04 (1.02 on a phone) and a trophy.
  Transitions run only after mount (`data-ready`), so a page opened on
  results shows them at once; with reduced motion nothing turns or grows.
  Under the cards the dimmed secret hint, then a row with a subtle "Show
  the options"/"Show the results" and "Withdraw vote" on the left and the
  Master's "Close poll"/"Reopen" and "Reveal results"/"Hide results"
  (secret polls) on the right, and the table strip last (the Master
  counted when "The Master votes too" is on). The Master gets a success
  toast when the last voter votes live. "Edit polls" is an `xl` modal like
  "Edit questions" (full screen on a phone, no close on outside click,
  asks before dropping changes), one folded row per poll (number, question,
  "N choices"), one open at a time: question, hint, the choices (2 to 20,
  each with an "x" to remove down to 2 and an autosizing "Choice N
  description (optional)" mention textarea under it, spec 54), "Add
  choice", then a "Voting rules" fold with its summary in the header
  ("One vote each · Live results · Names seen by the Master only"):
  "Votes per person" and "Results", "Who sees the names" and "The Master
  votes too"; a voted poll's rules are disabled under a padlock line. Then
  "Remove the poll" (subtle red).

- Header (`SessionZeroHeader`, spec 46d Decision 4; the page's
  `PageHeading` since #490): the `h1` "Session 0" with the session
  selector (`SessionPicker`, `.sz-session-picker`: display font, bold,
  16px) and the timer chip beside it; as the heading's actions "Publish
  drafts (N)" (filled, small) while the viewer has drafts and the
  Master's "New session" (default, small, "+") and Actions menu; the
  steps as the heading's second row. A closed session carries a grey
  "Closed" badge whose tooltip says it is read-only. Sessions are named
  freely: the name replaces
  "Session N" (spec 53; was "Session 0.5 #N"), which is only the prefilled default.
- Header **below 48em** (#552, option H1; `SZ_PHONE_QUERY`
  `(max-width: 47.99em)` in `components/sessionZero/phone.ts` and the same
  query in `index.css`, so 768px is already the desktop heading): two rows
  under the breadcrumb, about 121px in all against 165 to 320px before
  (`.sz-heading`: padding `xs` / `sm`, gap `xs`). Row 1, never wrapping,
  everything 40px high, gap 6px: the session selector as the visible
  title, taking the free width (at least 72px; its text drops to `sm`
  at 360px and under), the `h1` "Session 0" kept for screen readers
  (`PageHeading` `titleHidden`); the timer chip; "Publish drafts" as a
  filled button with the paper-plane icon and the count alone, its full
  name as `aria-label`; for the Master a 40px "⋮" (`ActionsMenu`
  `iconOnly` with `icon`) holding "New session", "Edit steps" and, under
  a rule, "Delete Session 0" (red). Row 2: the steps (see Steps). On that
  row the timer chip keeps to the clock: a paused timer shows a small
  pause icon instead of "Paused", an expired one "0:00" in
  `--state-warning` instead of "Time's up"; the words stay for screen
  readers.
- Timer chip: a pill on `--bg-raised`
  with the default border, a clock icon and the time left in monospace
  (`9:58`; "Paused" beside it, dimmed; "Time's up" in `--state-warning`).
  For the Master the chip is the button that opens the timer menu, and
  with no timer it is the clock alone; a Player without a timer sees no
  chip. Nothing is sticky. The Master's "⋮" at the end of the row holds
  "Delete Session 0" (red), which asks first.
- Headings (spec 46d Decision 1): Retro column and Lines & Veils row
  titles are `h2` in the display font, 16px, bold. "Add column" is a 32px
  "+" icon button (tooltip) at the end of the columns.
- Reactions on post-its (spec 46d Decision 6): `ReactionChips` and
  `AddReaction` with `size="lg"`: the emoji at 18px, the count at 13px,
  the add smiley at 20px. Comments keep the small size.
- Columns on a phone (#552, option A2): below 48em a Retro or Stars and
  Wishes board with several columns makes each `calc(100% - 28px)` wide
  with an 8px gap, so about 20px of the next column (its band and tint)
  shows at the right edge and says there is more; scroll snap stays
  (`x mandatory`, `start`) and the last column ends flush right. Nothing
  is added to read or focus. A board with one column (`data-single` on
  `.sz-retro-scroll`) keeps the whole width. At 768px and up nothing
  changes.
- Columns (`.sz-column` in `index.css`): a 4px band on top in the column's
  colour (`--sz-color`, set inline from `colorValue`, the maps' palette)
  and a 6% tint of it over `--bg-surface`. Presets are green ("We want it
  at the table"), gold ("Handle with care") and red ("To avoid"); Lines &
  Veils are Must green, Veils gold, Lines red, in that order. The Master
  picks a new column's colour with `MapColorPicker`, and changes it from
  the column's "⋮" → "Colour" (a dialog with the same picker).
- Post-its (`.sz-post-it`): sticky notes, 10px radius, a 16% tint of the
  column's colour over `--bg-raised`, a two-layer soft shadow that grows
  (and lifts 1px) on hover; reduced motion drops the lift. A draft
  (`data-draft`) is flat: `--bg-raised`, dashed border, no shadow, 85%
  opacity, with a filled `compact-xs` "Publish" at the end of its author
  line.
- Drag and drop (spec 46d Decision 7): a post-it the viewer can place
  shows a `grab` cursor; a group and a Retro column are picked up by their
  heading. While dragging, the item stays in place at 35% opacity
  (`[data-dragging]`) and a copy tilted 2° with a deeper shadow follows
  the pointer (`.sz-drag-overlay`). Where it lands, a 3px accent line
  opens a gap (`.sz-drop-line`, vertical `.sz-drop-line-x` between Lines &
  Veils post-its and between columns); the post-it or group it would join
  shows the accent ring, scales up 2% and wears a small "Group" badge at
  its top right (`[data-group-target]`, `.sz-group-here`); a Lines & Veils
  row it would be promoted to takes the accent border
  (`.sz-column[data-drop-over]`). Reduced motion: no gap animation, no
  scale, nothing slides back after a drop.
- "Publish all drafts (N)" (filled `compact-sm`, paper-plane icon) sits
  above the Retro columns while the viewer has drafts in the open round.
- Groups (`.sz-group`): a frame of the column's colour (45% into the
  border, 8% tint) around its post-its, headed by the title (bold `xs`,
  "Group" when untitled) and the count (dimmed); the Master's "⋮" renames
  it inline or ungroups all.
- Layout (spec 46c Decisions 10 and 11): from 62em the two boards sit
  side by side with a handle between them (`BoardsSplit`,
  `.sz-split-handle`: the Document split view's divider, an 8px
  `col-resize` strip with a quiet 2px line in `--border-default`; product
  owner, 2026-10-27: the accent line was too loud); Lines &
  Veils starts at a third, stays between 280px and 60%, double click
  resets, arrows/Home/End move it, the width is kept in `localStorage`.
  Retro columns share the board's width (`flex: 1 1 0`, at least 220px);
  on a phone each takes the board's whole width and the board snaps from
  one to the next. Lines & Veils alternates the layout (product owner,
  2026-10-27): Must, Veils and Lines are horizontal rows one under the
  other (`.sz-lines-veils-row`, a 4px band in the column's colour on the
  left), each with its post-its side by side in a grid
  (`.sz-lines-veils-cards`, `repeat(auto-fill, minmax(200px, 1fr))`).
  Side by side, the two boards fill the screen's height under the header
  and each scrolls on its own (`.sz-pane`, spec 46d Decision 5;
  `BoardsSplit` refits the height on window resize and through a
  `ResizeObserver` on the page, at least 360px); on a phone the
  page scrolls as before.
- Live updates (spec 46_4): what another member just changed (a post-it,
  a Retro column, a group) glows once for 1.5 s, a 3px ring in its own
  `--sz-color` fading out (`[data-glow]`, `@keyframes sz-glow`); no
  animation with `prefers-reduced-motion`.
- Screenshots: `session-zero/` in the project files.
