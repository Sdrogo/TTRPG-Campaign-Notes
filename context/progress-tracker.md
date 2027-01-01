# Progress Tracker

Update this file after every meaningful implementation change. Keep it
short: **one or two lines per unit**, with the *why* and anything a future
session must know. Ticket detail belongs in the ticket (`context/feature/`),
design detail in `architecture.md` / `ui-context.md`. When this file grows
past ~400 lines, move the old detail to a new archive file and condense.

Full history is archived; read it only when you need that detail:

- [`archive/progress-tracker-full-2026-11-18.md`](archive/progress-tracker-full-2026-11-18.md):
  the log up to 2026-11-18 (specs 63 to 75 in their long form, ticket 73
  step by step, the old Next Up and Environments).
- [`archive/progress-tracker-full-2026-11-04.md`](archive/progress-tracker-full-2026-11-04.md):
  up to 2026-11-04 (specs 28 to 62: per-unit notes, every migration's apply
  history, Next Up as it stood).
- [`archive/progress-tracker-full-2026-10-10.md`](archive/progress-tracker-full-2026-10-10.md):
  up to 2026-10-10 (specs 12 to 31, browser walk-through checklist,
  "choices beyond the ticket" of specs 21 to 27).
- [`archive/progress-tracker-full-2026-09-30.md`](archive/progress-tracker-full-2026-09-30.md):
  the original log up to 2026-09-30 (specs 01 to 11).

## Current Status (2027-01-01)

- **2027-01-01 Geographic maps: hovering, dragging and zooming stay smooth on a map with hundreds of places** (#569, bug, frontend only, no migration, no design, nothing visible changes): cause found by profiling on a generated board at the caps (60 areas, 300 places, 400 links): `hovered`, `focused` and the view were state of the whole board, which built its about 4,500 shapes inline, so every hover change, every pointer move of a drag and every wheel step (twice: once for the view, once for the deferred names) drew them all again, together with the strip and the legend; the time was React building elements, not the names. Now the areas, links and places are memoized layers with one memoized component per item (`GeoBoardItems.tsx`), a drag redraws none of them (and the strip, list and legend are kept as elements), what is hovered or focused lives in a store outside the board's state (`lib/geoActive.ts`) that each place and the names layer read for themselves, the zoom all the content is drawn for is deferred (`drawnS`: a wheel step moves the view, then the content is drawn in slices), link lines are worked out once per map (`linkLine` / `trimLink`), and on opening the content waits for the canvas's first measure instead of being drawn for the fallback size first. Measured with `frontend/scripts/geo-perf/` (generator `src/test/geoPerfBoard.ts`, fixed seed) on the dev server, 300 places, before -> after: hover worst long task 233-343 ms -> none; Tab 414-452 -> none; drag 1.9-3.6 s blocked, frames up to 300 ms apart -> script 3.7 ms a move, frames 17 ms apart; wheel step 499-633 -> 72-92 ms. Not reached, left as a `## Question` on the issue: a drag still shows an occasional 50-65 ms long task that is the browser painting (and the page's autosave redraw at each release, shared code), and opening is about 0.2-0.4 s longer than the 5-place map (budget 0.3 s). Counting test `GeographicBoard.perf.test.tsx` (AC12). Demo: not needed (no visible change). See ui-context.md -> Geographic maps -> "What is drawn again, and when".
- **2027-01-01 Geographic maps: a place always tells its name, and the hover follows the map** (#563, bug, frontend only, no migration, no design): (1) a name left out at rest is drawn again under the pointer and on keyboard focus when the whole name has no spot: cut, on the nearest line that covers no marker (`lib/geoLabels.ts` `activeBox`); when nothing can be drawn the marker, and a named area, carry the full name in a `<title>` (default taken from the ticket: only then, the product owner may ask for it always). (2) The unseen name under a raised copy is `aria-hidden` and has no `<title>`. (3) Cause found in the browser: after a zoom the names are placed again and the element under a resting pointer can leave the document; Chromium then sends no `pointerout` for it, only a `pointerover` for what is under the pointer next, so the `pointerleave` never came. The board now reads the hover from the `pointerover` on the map (`data-hover` on every item) instead of each item's enter and leave: nothing is computed at a view change or a pointer move. Demo, 1440 px: 10 of 10 stuck before, 0 of 10 after (the steps are in the PR). Fix round (QA): the marker's tooltip is looked for on hover and focus for that one item, not for every name left out each time the names are placed (a 300-place map froze 12 to 27 s per zoom step), `offMarkers` looks only at nearby markers and tries each line once, and a cut name shown on hover is `aria-hidden` (its `<title>` stays for the pointer). See ui-context.md -> Geographic map -> Names. Demo: not needed (bug fixes, the sample map already shows the cases).
- **2026-12-31 Comment composer: readable on a phone** (#553, bug, frontend only, CSS only, no migration): up to 576 px the empty composer gives the text a whole row (the "Post as" chip and Post share the row above it; with no chip, Post goes below) instead of a strip beside them, and the placeholder wraps instead of being cut mid-word in a box taller than its text. Unchanged from 577 px up. Demo: not needed (layout fix). See ui-context.md -> Comments after ticket 88.
- **2026-12-31 Relationship map: the first view fits all the cards** (#554, frontend only, no migration, no design): a map opens with its cards in the room the board's toolbar, legend, zoom controls and help line leave free (`lib/mapFit.ts` `fitPadding`: a band for the toolbar and the help line; for each bottom corner the cards go beside or above what stands there, whichever leaves them larger, so a wide map keeps a phone's whole width), 12 px clear of them and of the edge. `MapBoard` fits once the cards are measured, again when the board changes size until the view is moved (the page gives the board its height after the first render: the first fit used to be made for the wrong height), and from the "fit view" control. A map opened empty keeps its view. See ui-context.md -> Relationship maps. Demo: not needed (the sample map already shows it).
- **2026-12-31 Relationship map: the first view fits all the cards** (#554, frontend only, no migration, no design): a map opens with its cards in the room the board's toolbar, legend, zoom controls and help line leave free (`lib/mapFit.ts` `fitPadding`: a band for the toolbar and the help line; for each bottom corner the cards go beside or above what stands there, whichever leaves them larger, so a wide map keeps a phone's whole width), 12 px clear of them and of the edge. `MapBoard` fits once the cards are measured, again when the board changes size until the view is moved (the page gives the board its height after the first render: the first fit used to be made for the wrong height), and from the "fit view" control. A map opened empty keeps its view. See ui-context.md -> Relationship maps. Demo: not needed (the sample map already shows it). Fix round after QA on staging (2027-01-01): once the map is changed on the board (a card or group dragged, moved by keys, resized, added, an arrow drawn, any other edit, an undo) a change of the board's size leaves the view alone, as after a zoom or a pan; in the Demo the refused save's message above the board used to fit the view again under a card just dropped. The "fit view" control makes the view follow the size again.
- **2026-12-31 Page not found for unknown addresses** (#551, bug, frontend only, no migration): the route table ends with a catch-all (`path="*"`, `NotFoundPage`), so an address no route knows shows "Pagina non trovata" in one `main` under one `h1` instead of an empty page, with a button to My Rooms for a signed-in user and to the home page for a visitor (a loader until the session is known). `FullPageMessage` takes an optional `title`, drawn as the page's `h1`. A new route goes above the catch-all. See ui-context.md -> Accessibility landmarks and targets. Demo: not needed (an error state, no data).
- **2026-12-31 The Glossary loads in the Demo** (#555, bug, frontend only, no migration): the Demo's backend (`lib/demo/demoBackend.ts`) answers `GET .../glossary` and the search's `glossary` group, filtered like `is_glossary_entry_visible` (a linked Document the viewer can't see is dropped, VR-10); writes are refused like every other. Sample terms in `demoData` (English and Italian): Favour, Night-folk, Masquerade, Quiet Court and the Master only "Last page". "View as" does not cover the Glossary page (`ViewAsProvider` `ROOM_PAGES`), so a Player's view shows in the search and in the highlighted terms only. Demo: done (five sample terms, one Master only).
- **2026-12-31 Geographic maps: a place no longer stays looking hovered after the pointer has left** (#550, bug, frontend only, no migration; stacked on #549): `GeoLabelLayer` moved the raised or focused name to the end of its list, so React took its element out and put it back under the pointer, and Chromium then sends no `pointerout` for it (React builds `pointerleave` from that). Now no name moves: the raised or focused name is a second copy drawn last, over its own name left in place unseen. Demo, jump onto a name and away: 40 of 50 stuck before at 1440 px and at 375 px, 0 of 50 after. Demo: not needed (bug fix, the sample map already shows it).
- **2026-12-31 Geographic maps: the whole name keeps off the neighbours' markers** (#549, bug, frontend only, no migration): `wholeBox` takes every place's point and puts the whole name on the nearest line that covers no marker (its own or another's), or returns null and the name stays as at rest; the way from the cut name to a moved plate takes the pointer (`bridgeOutline`); `GeographicBoard` draws the markers after the names. Seen in the Demo at 360 px ("Medi"); at 375 px the opening view no longer shows it since #544. Demo: not needed (bug fix, the sample map already shows it). The cause of #550 is noted on that issue's PR handoff (the raised name is re-inserted in the DOM).
- **2026-12-31 Geographic maps: places list and phone reading** (#544, frontend only, no migration, no new route, design v1; stacked on #543): "Luoghi" in the strip opens a searchable list of the map's areas and places, a Document with several areas once (`lib/geoPlaces.ts`, `GeoPlacesList`), built only from the board the viewer received (VR-07) and following the Tag filter: docked left of the map on a wide board, a popover on a narrow one, a sheet on a phone; a choice centres the map and opens the place as a click would; listbox with arrows, Enter and Escape. On a phone the map takes the screen under a one-row heading (the "sola lettura" sentence is in the "Azioni" menu), the strip has 40 px buttons and no zoom buttons, and a tapped place opens in a bottom sheet (`BottomSheet`, `PageLayout ownPhonePane`) with the map moved so the place stays in view above it. A plain place's pane says what it is, with its links and their labels. The docked list is not remembered between visits. See ui-context.md -> Geographic map. Demo: not needed (no sample data, tour step or card; the `geoMap` step's `data-tour="map"` target is still around the board and its text was left as it is). Fix round after QA (2026-12-31): a choice never zooms out past the whole-plane fit and no longer starts from the zoom a tall sheet forced on the one before; the sheet's handle answers the first tap after a touch drag; after a choice the focus is on the place's marker (the map for an area); Escape closes the popover and the sheet from anywhere, focus back on "Luoghi"; on a phone the search field is focused only when tapped and the close button is 40 px; an empty list says whether the search, the Tag filter or the map itself leaves it empty; "Collegamenti" is a heading and a link to a Master-only place carries the mark. Second fix round (2026-12-31): when a Document's areas do not fit together above a phone's sheet at the whole-plane zoom, the tapped area (the first, from the list) is centred there instead of all of them under the sheet, and stays the selected one; the list's close button gives the focus back to "Luoghi".
- **2026-12-31 Geographic maps: readable names and places** (#543, units 543_1 backend + 543_2 frontend, migration `f4b8d2a6c9e3`, design v2 option A): every name on a plate (`--bg-base` 90%), placed so that none covers another name or a place or leaves the plane (`lib/geoLabels.ts::placeLabels`: places, areas, subtitles, link labels; what finds no room is hidden until zooming in), cut names whole on hover and focus; places are a diamond with a dot (Document) or a circle, with hover, keyboard focus (Tab, Enter) and selected rings. "Dimensione dei nomi" (three sizes): the map's size is `relationship_maps.label_size`, set by its managers only (`get_managed_map`, also on a map unlocked for Players), in the Room copy and the JSON files; a member's own is kept in their browser per map. See ui-context.md -> Geographic map, architecture.md -> Geographic maps. Demo: done (its maps answer `label_size`; the sample map needed no label moved; no tour step or card). **Fix round (2026-12-31, after QA and security)**: a subtitle no longer disappears where it has room (its plate was tested against strips sharing an edge with its own name's plate); name widths are in ems, the same at the three sizes, and a whole name comes before a cut one, so a smaller size never writes less of a name; no plate wider than the plane; link labels in `--text-primary` after a dot in the link's color; a member's own size per member and map (`ttrpg.geoLabelSize.<userId>.<mapId>`, "View as" apart). **Second fix round (2026-12-31, product owner's decision)**: an area's name takes a spot where its subtitle has room too, over the area's edges included (looked for on a 2 px grid, the plate kept in the plane), before a spot inside without it; the whole name shown on hover or focus no longer lies over its own marker on a narrow plane.
- **2026-12-31 Geographic maps: layout, controls and full screen** (#542, frontend only, no migration, design v1 option B): one toolbar strip on top of the board (`GeoToolbar`: tools and filter left; zoom with percentage, "Mostra tutta la mappa" / "Riempi il riquadro", full screen right; narrow form under 720 px), legend bottom left, card top right, hint bottom centre; the map opens with the whole plane 12 px clear (`fitView`), `fillView` fills the board; full screen is the page's split as a fixed layer (`SplitView cover`, `PageLayout fullScreen`), left by the button or Escape; a geographic map's description sits on the name's line. The board is 31 px taller at 1440 x 900 (672 against 641), not the 40 of AC1: to confirm with the product owner, with the zoom percentage and the narrow strip on a Document's page. Leaving full screen puts the page back where it was: `SplitView` follows the page's scroll while in the flow, since `window.scrollY` read on covering is already 0 (QA fix round 2). See ui-context.md -> Geographic map. Demo: not needed (refinement of the `geoMap` step, whose `data-tour="map"` target is still around the board).
- **2026-12-31 Images from a link: a limit on the whole download, nothing held meanwhile** (bug, backend only, no migration): a download ends after 30 s in all, and the six routes that take a link, and the first copy of the Google picture, no longer keep a database connection or a lock during it; rights and limits are checked again afterwards. At most 6 downloads at once, and 3 images being prepared per user; compressed answers are refused. Images are decoded one at a time in the whole process (`app/image_work.py`), uploaded files included, with no connection or lock held. Noting an upload for the cleanup now has its own database connection (`session.bookkeeping_session`), so many images stored at once no longer wait for each other. `running_app` (tests on real, committing connections) moved to `tests/conftest.py`. See architecture.md -> URL imports. Demo: not needed (it has no backend).
- **2026-12-30 Storage removal: no connection held, no broken copied Room** (#536, bug, backend only, no migration): a removal reads the references, calls Storage outside any transaction, then drops the cleanup rows, two objects at a time, so a stuck Storage no longer uses up the pool; one object that times out no longer stops those after it. The Room copy now also holds the geographic maps (a background deleted or replaced during a copy was lost in the copy) and never waits for a lock while holding another (`room_copy_repo.lock_source`), which also ends deadlocks with map and Document edits. `tests/test_storage_removal.py` runs on real, committing connections. See architecture.md -> Keeping Storage and its referencing rows in step. Demo: not needed (it has no Storage).
- **2026-12-30 Errors: a clear translated message when the server fails or can't be reached** (#535, bug, backend and frontend, no migration): an unhandled 500 now carries the CORS headers, and the app words it, and a request with no answer, in the 12 languages instead of "Failed to fetch". See architecture.md -> CORS and Backend text. Demo: not needed (it makes no network calls).
- **2026-12-30 Images: a small copy for Document lists, links for 3 days** (#534, backend and frontend, migration `e2c9f5a7d1b4`): cards, map cards, bookmarks and characters download a copy just large enough to cover 480x640 px; the backend makes the missing ones by itself after the deploy. Image links change every 3 days instead of daily (valid 3 to 6). This reverses ticket 81's "no second stored copy". See architecture.md -> Small copies. Demo: not needed (its images are static files).
- **2026-12-30 Name generator: Korean names in Latin letters** (#537, units 537_1 backend + 537_2 frontend, no migration): Korean has the "Lettere latine / Scrittura originale" switch. Surnames in their common spelling from our list ("Kim", "Lee", "Jung"), given names in the Revised Romanization syllable by syllable, hyphenated ("Kim Min-jun"); Hangul unchanged. `nameGenerator.only.hangul` removed from the 12 locales; 14 cultures stay script-only. See architecture.md → Name generator. Demo: done (the Korean sample in both scripts)
- **2026-12-29 Relationship maps: a label shows which card it is towards** (#529, frontend only, no migration): on a two-way relation an arrow in each label (`LabelSign`) points to its card, on the map and beside the relation card's label fields; screen readers hear the card's name. See ui-context.md -> Relationship maps, Labels. Demo: done (Mirai and Lobn are two-way, with a label each way).
- **2026-12-29 Relationship maps: a hidden card stays put when a Player resizes its group** (#528, bug, backend only, no migration): a resize from the left or top moved the cards the Player doesn't see (VR-16). `plan_board_edit` now keeps them in place, through `PUT` and `PATCH`; cards already moved are not put back. See architecture.md -> Hidden cards in a resized group. Demo: not needed (bug fix, nothing new to show).
- **2026-12-29 Maps: a change is kept when the page is left at once** (#527, bug, frontend only, no migration): the autosave dropped its timer with the page. Its state moved from the hook to `BoardSaver` (`lib/boardSaver.ts`), which outlives the page, sends what is waiting on leaving or hiding it, has the browser ask on closing the tab, and notifies a failed save; board saves never carry `X-View-As`. After QA: a change refused because the viewer lost the right to edit is told once and no longer asked about. See architecture.md -> Leaving a map with something unsaved. Demo: not needed (bug fix, nothing new to show; the Demo asks and notifies nothing).
- **2026-12-28 Relationship maps: resize by finger, arrow keys, second finger** (#525, bug, frontend only, no migration): three gestures that were shown and not saved. The resize controls keep the same handlers across redraws (`GroupResizer`: React Flow sets a control up again for a new handler, and a touch is lost with it); a move by arrow keys is saved, a run being one undo step (`handleKeyMoves` in `MapBoard`); a second finger gives a drag or a resize up (`useBoardGesture`). See ui-context.md -> Relationship maps, Editing. Demo: not needed (bug fix, nothing new to show).
- **2026-12-28 Relationship maps: a card dragged when the map turns read-only goes back** (#523, bug, frontend only, no migration): a drag of cards or groups and a group's resize are given up when the board turns read-only or goes away (View As), and stay so if it is editable again before the release (`useBoardGesture`). React Flow keeps its own gesture going, so `MapBoard` leaves out the moves it still reports and saves only through `changeLayout` (`editable`, so mention maps keep saving). See ui-context.md -> Relationship maps, Editing. Demo: not needed (bug fix, nothing new to show).
- **2026-12-28 Relationship maps: a label stays put on a read-only map** (#521, bug, frontend only, no migration): where the board can't be edited a label is plain text and a drag on it pans; a disabled button still ran its pointer handlers and swallowed the board's. `MapBoard` passes every relation change through `changeRelation`, which drops it when the board is not editable; a drag going on when the board turns read-only is given up (`MapArrow` is keyed on `editable`). See ui-context.md -> Relationship maps, Editing. Demo: not needed (bug fix, nothing new to show).
- **2026-12-28 Relationship maps: a label stays where it is dropped past an end of its relation** (#519, bug, units _1 backend + _2 frontend, migration `d8b3e6f1a4c7`): `label_past` / `reverse_label_past`, px past the end named by the position; null on existing relations, which do not move; a page of before the deploy does not wipe them. A NaN or infinity in any request body is now 422, not 500. See architecture.md -> A label past an end of its relation. Demo: not needed (the sample labels keep their places).
- **2026-12-27 Relationship maps: a relation's controls stay reachable** (#506, bug, frontend only, no migration): the end handles slide off their cards and never overlap, the bend handle goes beside a short line on a stem (`layoutHandles`), handles keep their size at any zoom, end handles work with the arrow keys and Delete, a dropped label lands under the pointer (`labelSpotAt`; the stored format is unchanged, so past a relation's ends the label stays beside the end), the relation card opens folded where the board has no clear place, the Legend folds while it covers a control, and the touch slack goes from 40 to 12 px (measured with touch events). See ui-context.md -> Relationship maps. Demo: not needed (same data; the tour text does not describe these controls).
- **2026-12-27 Dependabot alert 72: `postcss-selector-parser` 7.1.6 -> 7.2.1** (GHSA-67xj-gfww-g738, lockfile only): build-time only, through `postcss-preset-mantine` > `postcss-nested`; the built CSS is byte-identical. Alert 71 (pillow, CVE-2026-137940) stays open: 13.0.0 is still the latest release and has no fix, see the 2026-12-22 entry. Demo: not needed (tooling only).
- **2026-12-23 Backend: answer only after the commit** (#512, bug, backend only, no migration): `SessionDep` has `scope="function"`, so the commit and the after-commit work come before the response and a failed commit answers 500; Storage removal moved to the background (`app/background.py`). See architecture.md -> Backend Data Access. Demo: not needed (nothing to see).
- **2026-12-23 Relationship maps: a reused group id brings no hidden relation back** (#510, bug, backend only, migration `b6d1f4a8c3e7`): a kept relation to a group is forgotten when that group is deleted meanwhile, or when its id is sent again by anyone but who deleted it (`lost_by`) or a Master. See architecture.md -> Relations lost with an end. Demo: not needed (its Room is read-only).
- **2026-12-23 Relationship maps: undoing a deletion brings back hidden relations** (#508, bug, backend only, migration `e4b8d2f6a1c9`): a relation the deleting member can't see is kept a day in `relationship_map_lost_arrows` and comes back when its card or group does; the member is told nothing. Known limit: a hidden card of a deleted group stays outside the group. See architecture.md -> Relations lost with an end. Demo: not needed (its Room is read-only).
- **2026-12-22 Relationship maps: undo, redo and alignment** (#501, units 501_1 undo/redo + 501_2 guides, align and distribute; frontend only, no migration): undo and redo of the editor's own last 50 changes, by key and button (`useBoardHistory`, `lib/boardHistory.ts`); guides a dragged card or group snaps to (Alt drags freely) and an "Allinea" menu (`lib/alignment.ts`). `useBoardAutosave` fixed on the way: a change taken back while it was being saved came back with the answer. Built without a design step, on the product owner's word. Undo on mention maps left out, as the ticket proposes. Demo: not needed (its Room is read-only).
- **2026-12-22 Relationship maps: where a relation touches a card, and clearer labels** (#500, migration `c5e9a3f7d1b4`): each end of a relation can be fixed to a side of its card or group with a square end handle (drag to a side, double click or "Reimposta > Estremità automatiche" to give it back); labels wrap at 200 px and take 120 characters, a label dragged more than 16 px away gets a leader line, and the relation card turns both labels horizontal or along the relation. Existing maps look as before. Demo: not needed (the sample map keeps automatic ends and short horizontal labels; the tour text does not describe these controls). **After QA (fix round, 2026-12-22):** a card's or group's connection dot is pressed above everything (a relation fixed to the right side no longer takes it), the relation card opens clear of the relation's handles and labels when there is room, and for 500 ms after a relation is selected its handles and card take no press, so a double click on a label always edits it. **After the QA re-check (fix round 2, 2026-12-22):** only a handle or card that appears under the pointer waits those 500 ms, so a handle grabbed right after selecting is not ignored; the relation card is placed with its real width (touch width and scrollbar); a connection dot under another card is hidden and not pressed; a relation just drawn has the cursor in its label field (older, from #499); the map suites check `pointer-events` on every press again.
- **2026-12-22 CI: pillow advisory CVE-2026-137940 ignored in the backend dependency audit** (on the #503 PR, CI only): the advisory was published that day against every pillow release up to 13.0.0, the latest, with no fixed release; it is a crash in `ImageMath` integer divide and modulo, which neither the app nor any dependency imports. Ignored by id in `ci.yml` -> Security checks, per spec 72 Decision 14. **To do when pillow ships the fix:** raise the pin in `backend/pyproject.toml`, relock, and remove `--ignore-vuln CVE-2026-137940`. Demo: not needed (CI only).
- **2026-12-22 Relationship maps: a group's dot, sides and resizing** (#503, bug, frontend only, no migration): with a group selected its right resize line no longer covers the connection dot (the line is in two parts around it), so a drag on the dot always draws a relation; the side lines stay 1 px thick on screen and 10 px wide to grab (44 px on touch) at any zoom, the corner handles 12 px (44 px), through `useOnScreenSize`, now shared with `MapArrow`, every grab area outside the frame so the group's cards, title and pencil keep their presses (fix round after QA); resizing from the left, the top or a corner on those sides leaves the cards where they are on the map (`resizeGroup` in `lib/maps.ts`), and a card whose center the frame no longer holds leaves the group as one dragged out does. See ui-context.md -> Groups. Demo: not needed (bug fix; the sample map already has a group).
- **2026-12-21 Name generator in the Document editor** (#494, units 494_1 backend + 494_2 frontend, no migration, new dependency `faker`): `GET /rooms/{id}/name-generator` (members only, closed lists of 26 cultures and 3 genders -> 422, 60 a minute per user -> 429), 6 names from Faker with our Russian and Greek transliteration; the dice in the Name field and the description's toolbar of the create dialog and edit mode, never under View as; 12 locales. See architecture.md -> Name generator, ui-context.md -> Name generator. Demo: done (`demoFetch` answers the route from a fixed sample per culture, `lib/demo/demoNames.ts`; no tour step, no landing card).
- **2026-12-21 Relationship maps: relation card, line styles, arrowhead shapes** (#499, units 499_1 backend + 499_2 drawing + 499_3 editor, migration `a7c3e9f1d5b8`): `relationship_map_arrows` gets `line_style` (solid/dashed/dotted) and `head` / `reverse_head` (filled/open/dot), NOT NULL with defaults and check constraints, carried by the API, map export/import and Room copy. A selected relation of a free map opens `RelationCard` beside it (no Modal, every change applies at once) and shows its bend handle; labels are typed in place on a double click; Master only is a crossed-eye mark on a solid line, no longer a dashed line (`master_only` and its filter untouched). Mention maps and read-only boards select nothing. Demo: done (two sample relations with a look of their own: a dashed line and a dot arrowhead).
- **2026-12-21 Name generator: 81 nationalities** (#496, units 496_1 backend + 496_2 frontend, no migration): 55 new Faker locales with our Ukrainian, Bulgarian, Macedonian, Armenian and Georgian tables, Thai from `en_TH`/`th_TH`, titles never in a name; fix: family name first in Latin letters too (Japanese, Chinese, Taiwanese, Vietnamese). Picker grouped by area with sticky headers, counts, "Usate di recente" (last 3), own name and script tag for non-Latin rows. Product owner's answer to the Question: Pakistani (`en_PK`, a boys' list only) dropped; Thai in Latin letters (`en_TH`, no gendered lists) hides the gender control behind "Nomi non divisi per genere". Demo: done (a sample per new culture in `demoNames.ts`, Japanese and Chinese romanized full names flipped; no tour step, no landing card).
- **2026-12-21 #496 fix round** (after QA and security passed): Enter and arrows in the phone nationality list (an always-open `Combobox`), Faker's "Surname, van" index form written "van Surname" (and Tamil trailing commas dropped), Lithuanian first names split once. Demo: the Dutch sample fixed.
- **2026-12-21 #494 fix round** (QA and security of PR #495): popover labels whole in every locale and kept in the window, toolbar dice no longer alone at 375px, a refused copy is announced (12 locales), Enter picks the first nationality match, "Genere" caption and refresh icon; the throttle counts against the real caller in View as (`TokenUserDep`), architecture.md says what the throttle counts. Demo: not needed (layout and messages only).
- **2026-12-21 Designs live in private artifacts, not in `design/`** (#492, studio workflow only, no app code, no migration): the Designer publishes one private Claude artifact per ticket (`#<n> <slug> - design`, iterations as labelled versions) and links it in the `## Design handoff`; it changes no files. The four folders on `staging` moved to artifacts (#450, #452, #459, #476, each linked from its issue under `## Design moved`), `design/` was removed and added to `.gitignore` (still in git history). See `studio-workflow.md`. Demo: not needed (no app change).
- **2026-12-20 Session 0: the toolbar and steps move into the page heading** (#490, frontend only, no migration): once started, `SessionZeroHeader` is the page's `PageHeading` (picker and timer as `titleAfter`, "Pubblica bozze" / "Nuova sessione" / Azioni as `actions`, `ModuleStepper` in the new optional `below` row above the rule, `data-tour="session-zero"` on the heading); not started stays title only. The picker is 160px under `xs`. Demo: done (the tour anchor moved with the controls; no data change).
- **2026-12-20 Custom Sections: Room actions and create buttons in the heading** (#488, frontend only, no migration): `RoomSectionPage` gets the Documents page's `RoomTitleActions` (hidden in View as) plus "Crea Documento" / "Nuova mappa" when its saved blocks hold Documents / Maps and `canCreateDocuments` allows; `RoomTitleActions.createActions` draws them as filled buttons from `sm` and at the top of Azioni on a phone (no floating button). The "new map" window is shared as `maps/CreateMapModal` (Maps page and Section). Demo: not needed (its Sections already have both blocks; writes are refused as always).
- **2026-12-20 Maps: a save error on its own line under the title** (#486, bug, frontend only, no migration): on the free map and the mention map page the short save states stay in the title row; an error (the Demo's `demo.readOnly` sentence, any long server message) and its Retry move to `components/maps/SaveErrorLine.tsx` under the row, wrapping in the map column, clear of the split pane. The mention map fallback uses `||` like the free map, so an empty server message shows `maps.saveError`. Demo: not needed (no data or tour change; the Demo is where the bug showed).
- **2026-12-20 Map cards: the name drags and clicks like the rest of the card** (#484, bug, frontend only, no migration): on boards with a split pane (`onSelect`) `DocumentCardNode`'s name is plain text, no `Link`/`nodrag`/custom click/"Apri in anteprima" tooltip (the card's `onNodeClick` already opens the pane), so pressing the name or the grip over it drags the card; Ctrl/Cmd-click no longer opens a tab (spec 62b Decision 2 dropped). While editing the text keeps 28 px from the sides, clear of the grip and the pencil, and long names wrap. Mention map panel (no pane) keeps the name as a link. `maps.openPreview` removed from the 12 locales. Demo: not needed (same data, the tour's "clicca una card" stays true).
- **2026-12-20 Session 0 Questions, DDI and Polls: lighter, phone-friendly steps** (#476, frontend only, no migration, no API change): one frame for the three steps and their tool blocks (`StepFrame`: `h2` with the Master's actions, a Settings panel closed on open, the new table strip `TableStrip` with avatars ringed by state, "N su M", a meter hidden under 480 px of column and per-Player Details; `StepFinish`, the last action's box that sticks to the bottom on a phone; `StepEditor`'s folded editor rows, one open at a time). Questions: Tag and creation switch in Settings, questions folded, per-Player rows closed, numbered Player cards with a save state and the Private tick as a lock/eye toggle. DDI: Document and template in Settings (in the empty box while none), acceptances in the strip, "Accettata" on top and "Ho letto e accetto" at the end. Polls: two badges at most, the rules in one line of words, 52 px choice cards, results keep the description and show the voters (first 5 + "+N") when the viewer may see names; names in the strip only from `notVoted`/`voters` (AC10). 12 locales. See ui-context.md -> Session 0. Demo: done (a Questions step with Giulia's and Marco's answers, one Private, and a DDI step with a new "Dichiarazione d'Intenti" Document accepted by Giulia, English and Italian; `demoFetch` narrows both per viewer). QA fix round (PR #482): 44 px touch targets for every control of the steps, Settings and editors on `pointer: coarse` (inputs, selects and their "x", switches, icon buttons; no number steppers), the editor row's text keeps half the row before the badge, and the DDI card drops its repeated title (the Document's name only when it differs). Second fix round: a clearable Select's 44 px "x" comes from `useTouchClearable` (`components/sessionZero/touchClearable.ts`, clear button size, 72 px right section, 76 px text padding on the elements), since Mantine writes the button's size inline and a stylesheet rule could not reach it.
- **2026-12-18 Natural sort of names** (#473, bug, no migration): every name order uses one helper per side, numbers by value ("Capitolo 2" before "Capitolo 10"): frontend `lib/sorting.ts` `compareNames` (cached `Intl.Collator` numeric, rebuilt on a language switch; Documents, Sections, Tags, Glossary listing, mentions, Post as, comments' authors, Rooms menu, recent Rooms, map add panel), backend `domain/sorting.py` `natural_key` (export/PDF incl. the manual's glossary, mentions, mention maps, characters, personal-data download, bot API; accents as before per call site). Glossary's SQL `lower(term)` order untouched (the page re-sorts). Demo: not needed (no numbered sample names).
- **2026-12-18 Bookmarks: one request per page** (#470, bug, frontend only, no migration): `useBookmarkEvents` re-reads once per Room and query client whatever the number of callers (a module-level list of mounted callers; only the first acts, the next takes over when it unmounts), and with `cancelRefetch: false`, so a page of N bookmark toggles sends one `GET /rooms/{id}/bookmarks` per stream event or reopen instead of N (most cancelled); an event during a running read adds exactly one read after it settles (code review: that read may predate the change), skipped if reorder writes got queued meanwhile. Reorder-queue rule unchanged. Demo: not needed (no stream there, no visible change).
- **2026-12-17 Bookmarks and spotlight of maps, frontend** (#467 unit 467_2, no migration): `BookmarkButton`, `SpotlightButton`/`SpotlightModal` and the hooks take a Document or a map (`documentId` / `mapId`, `BookmarkTarget`); the buttons on the map page heading, the Maps page cards and Sections' maps block cards (`useMapCardActions`, #462 rules); a map row in the panel shows the map icon and opens the map page; 12 locales (map waiting note, empty hint); QA fixes: on a phone the map page's name takes its own row, the Maps card link comes first in Tab order with an inset accent focus ring; on a phone the Maps card shows the icon-only visibility badge so it fits next to the bookmark and star in every language. See ui-context.md → Bookmarks. Demo: done (a sample bookmark of the geographic map in "Tonight", English and Italian; `demoFetch` answers the map spotlight read, refuses the writes).
- **2026-12-17 Bookmarks and spotlight of maps, backend** (#467 unit 467_1, migration `64d4db76be3f`): a bookmark points to a Document or a free/geographic map; `POST /rooms/{id}/bookmarks` takes `map_id` (404 through `get_visible_map`), the list hides maps the member can't see and gives name and `map_kind`, the 200 limit counts both, `GET/POST /rooms/{id}/maps/{map_id}/spotlight` (Master only, AuditLog `map_spotlighted`), export and erasure include them (the export drops a bookmark whose Document or map is of another Room, security review). D-54, FR-D17, FR-V7 amended. See architecture.md → Bookmarks and spotlight of maps. Demo: not in this unit (backend only, Document response fields unchanged; 467_2 adds the map buttons, a sample map bookmark and the `demoFetch` routes).
- **2026-12-17 lighter studio workflow** (product owner: agents took too long and too many tokens): CI is the only place the full suites, coverage gates and build run; the Developer runs the changed files' tests (with their coverage), lint and type check, and no longer loads `zizi-skills:tdd-skill` (short Test first rules in `developer.md` instead); the Tester reads CI and checks the criteria in the browser without a language/width matrix; the Security reviewer runs only on tickets with the new `needs-security` label and reads code; a fix round is re-checked on the fixed points only. See `studio-workflow.md` → Checks.
- **2026-12-16 Spotlight dialog gives focus back to the star** (#464, frontend only, no migration): `SpotlightButton` focuses its own star (`preventScroll`) when the dialog closes by any way, on the Document page, the Documents page and Section cards (WCAG 2.4.3). Dialog content and request unchanged. Other dialogs mounted with `{open && <Modal opened>}` lose focus the same way: listed in the #464 Dev handoff for a later ticket. Demo: not needed (the star and dialog are already there).
- **2026-12-16 Bookmark and spotlight on a Section's Document cards** (#462, frontend only, no migration): a custom Section's Documents blocks, while read, give each card the Documents page's bookmark toggle and the Master's spotlight star; neither in edit mode nor under View as. One hook, `useDocumentCardActions`, now builds the buttons for both pages. See ui-context.md → Bookmarks. Demo: not needed (the sample Sections already have Documents blocks and bookmarks work in the Demo since #450_2).
- **2026-12-14 Landing page with a live preview** (#459, frontend only, no migration): direction A "Archivio". Hero on two columns (tagline, "Prova la demo", live preview of "Hoshino Mirai" from `demoData` with "Vedi come" Master/Marco/Giulia and the Master's Reveal, no request, Demo mode untouched), "Per chi gioca" (Master and Players), "Invece di…" (table, cards on a phone, no product names; the sign-in texts name Google, Discord and GitHub, PO decision 2026-12-15), "Cosa puoi fare" (export: four PDF styles), one "Accedi e crea una Stanza". "Come funziona" and its strings are gone; `MarkdownText` gained `linked={false}`. See ui-context.md → Landing page. Demo: not needed (no new data or tour step; the preview reads the existing sample Document). Review fixes (2026-12-15): both primary buttons large text (20px bold, 3:1 applies; accent unchanged), role reasons as title over muted text, "Ricomincia" an icon on a phone, the preview a named `section` without headings, a placeholder of its height (busy, named), the revealed Note without its "Solo Master." opening (preview only; Demo data unchanged). Review fixes (2): the sign-in button centres its label (13/13px on desktop), the phone placeholder 813px (loaded 776-851px over 12 languages).
- **2026-12-14 Bookmarks frontend** (#450 unit 450_2, no migration): the top-bar bookmarks panel (Ctrl B / ⌘ B, drag and the ⋯ menu, groups, a bottom sheet on phones, "Reorder" mode on touch), the toggle on the Document page and cards, the Master's spotlight dialog, the gold `--accent-spotlight` token, re-reads on `bookmarks` and `document` stream events, 12 locales, `/privacy`. See ui-context.md → Bookmarks. Demo: done (the Master's sample groups and bookmarks; empty under a Player preview, as the API under View as; the spotlight dialog shows a Document both Players can't see yet; `demoFetch` answers the list and the Master's spotlight read, refuses the writes; a tour step on the button).
- **2026-12-14 Clocks UI/UX** (#452, frontend only, no migration): a clock's description, steps and (Master only) consequence are now readable in a details side panel (`ClockDetails`, bottom sheet on phones); the card is horizontal with one line for the step reached; the page has distinct areas (Da approvare, Gruppi, Fuori dai gruppi, Conclusi); the clock dialog folds into four sections (create closed, edit opens the filled ones); the Rules dialog has tabs and one sentence per choice. See ui-context.md → Clocks. Demo: done (description and steps on "Il piano della Collezionista"; the `clocks` tour step still targets the heading).
- **2026-12-14 Bookmarks backend** (#450 unit 450_1, migration `b7e2c9d4a1f6`): per-member bookmarks and one-level groups per Room, the Master's spotlight for one, some or all Players (audited), the list filtered by Document visibility (hidden ones kept, never shown or counted), a `bookmarks` topic on the Room stream, cascades, export and erasure. See architecture.md → Bookmarks. Frontend, i18n of the UI, the `/privacy` text and the Demo are unit 450_2. Demo: not in this unit (backend only; 450_2 adds data, `demoFetch` routes and a tour step).

- **2026-12-14 CI runs only what changed** (#448): a `Changes` job turns on the Frontend jobs for `frontend/`, the Backend jobs and image for `backend/`, Security checks for either or `deploy/`; docs-only PRs run no tests. PRs into `main`, pushes to `main`, "Run workflow" and CI changes run everything. See architecture.md → Continuous Integration.
- **2026-12-14 virtual studio** (PR #446): work now flows through role agents (`.claude/agents/`, commands `/ticket`, `/design`, `/implement`, `/qa`, `/security`, project skills in `.claude/skills/`) and GitHub issues with `status:`/`qa:`/`security:` labels; see `studio-workflow.md`. New tickets are issues; `context/feature/` is the archive up to 89. The agents' dashboard is a separate repository, reached through `.claude/studio-status.sh` (no-op without it).
- **2026-12-14 local dev environment** (PR #446): dev is Postgres 17.12 + Garage in Docker on the product owner's machine (`deploy/dev/`), replacing the `.env.dev` that pointed at the deleted Supabase project. `bash deploy/dev/setup.sh` sets it up; backend commands against dev go only through `deploy/dev/with-dev-env.sh`, which never reads `backend/.env` and clears settings inherited from the shell. Verified end to end (migrations to head, upload served by Garage, GitHub sign-in with a dev OAuth app).
- **Built**: features 01 to 80 (27b, 46b-d, 47b, 57b/c, 62b/c, 77b, 79c included);
  23c, 25 and 25b were dropped by the product owner; 46b (DDI invitation)
  is not written yet. Latest: 80 faster Room PDF (PR #393, layout decided per
  chapter in parallel), 79 Glossary (+79c import), 77/77b several areas and
  area legend, 78 color-blind palettes, 75 monitoring, 73 step 6 cleanup,
  CI in parallel shards.
  Image cache (2026-11-23): signed image links are now stable per UTC day (24-48 h) and objects get `max-age=86400`, so the browser stops re-downloading images every hour (see architecture.md, bucket is private).
  Claude review now skips Dependabot PRs (it cannot read Actions secrets
  there).
- **2026-12-09 filters in custom Sections**: a Section page with Documents blocks now shows the Documents page's always-visible row (Tag filter `?tag=`, AND, and sort `?sort=`), applied to every Documents block; hidden in edit mode and in Sections without Documents blocks (no migration).
- **2026-12-08 split-view Document heading**: the name, subtitle and breadcrumb were squeezed into a column of syllables in a split-view pane, because the heading only wrapped its buttons below 48em of screen. `.document-detail-titles` now asks for `flex: 1 1 22rem`, so the badges, read-aloud, Modifica and Azioni wrap under the name whenever the pane is too narrow (no migration).
- **Backend CI shards balanced per test** (2026-12-01): `PYTEST_SHARD=i/n` in `tests/conftest.py` deals tests out one by one instead of whole files; `test_pdf_golden.py` (~7 min locally, ~11 min in CI, the 4 "in pieces" tests ~80 s each) had made one shard take ~14 min while the others took ~2-3.
- **Frontend group bump** (2026-12-01, PR #403, replaces Dependabot #391): `@xyflow/react` 13 (`NodeChangeset.applyTo`, `forceColorMode`), `@testing-library/jest-dom` 8, `@types/react` 19.3.3 (`webkitdirectory` typed, so the `@ts-expect-error` went).
- **2026-12-02 blank Account page on phones**: some phone browsers list the same speech voice twice; Mantine's Select throws on a repeated value, so the voice picker blanked the page once the voices loaded. `useSpeechVoices` now lists each `voiceURI` once (`uniqueVoices`), and a `PageErrorBoundary` in `App` shows "something went wrong" with Reload instead of a blank screen (no migration).
- **2026-11-29 phone fix**: import and export Room/Document dialogs are full screen below 48em and the import footer wraps (no migration).
- **No more Vercel, Render or Supabase** (ticket 73, 2026-11-16 → 11-18):
  frontend, API, sign-in, files and database run on two OVH VPSes
  (production in Strasbourg, staging on the Erith VPS). Both Supabase
  projects were **deleted by the product owner on 2026-12-05**; the
  Supabase line is out of the privacy notice (12 languages, no migration).
- **Release state** (2026-11-29): `main` has everything but #393 (ticket 80,
  PR #394 open for the release, no migration). Releases since the last
  condensing: #357, #365, #373 (2026-11-24), #379 (2026-11-27: 77/77b, 78;
  tag `v.0.8.0` by the product owner), #383 (Glossary, with the
  `db-migration` label), #385 and #387 (2026-11-28, glossary import fixes,
  no migration). Tags and GitHub releases are made by the product owner
  locally (a tag pushed from a session does not work). Dependabot PRs land
  on `main`: merge `main` into `staging` before opening a release PR.
- **Waiting on the product owner**: the external clean-up of ticket 73
  (the `supabase-*.dump` files on the servers, old OAuth redirect URLs at
  Google/Discord/GitHub); GitHub private vulnerability reporting (72); review
  of 55 (Room landing); 52 live updates to test with two browsers; legal
  review of `/privacy` and the DPA with OVHcloud (spec 31, on hold).
  Keeping shared content anonymised after an account deletion is the
  default in place, not explicitly confirmed.
- **Test baseline**: backend and frontend both at 100% coverage with exact
  CI gates (applied by `Frontend coverage` / `Backend coverage` after the
  four shards); `ruff`, `mypy`, `tsc`, lint and build clean.
- **Personal data rule**: any new table that stores a user id must be added
  to `account_repo.erase_personal_rows` (`architecture.md` → Personal data).

## Migrations and Releases

Since 2026-11-17 (ticket 74) migrations run from GitHub Actions: a PR merged
with the `db-migration` label migrates staging, the release PR with the
label migrates production, and Actions → *Migrate database* runs them on
demand (`architecture.md` → Environments). Before any release, list what is
pending here and remind the product owner to label the release PR.

- **Head in the repository**: `a1b4d7e2c9f6` (Glossary tables, ticket 79);
  `b8e2d5f1a3c7` (ticket 82, Retro link and longer titles) on PR #415, labelled
  `db-migration`, not merged yet.
- **Staging database**: `a1b4d7e2c9f6 (head)` (migrated by the
  `db-migration` label on merge: `f2a7c4e9b1d3` and `f3a7c1e9b5d2` on
  2026-11-27, `a1b4d7e2c9f6` on 2026-11-27; `c6f1a9d3e7b2` on 2026-11-17).
- **Production database**: `a1b4d7e2c9f6 (head)` by the label on release
  PRs #379 (`f2a7c4e9b1d3`, `f3a7c1e9b5d2`) and #383 (`a1b4d7e2c9f6`),
  2026-11-27. Both deploys ended green, and a failed migration stops the
  deploy, so they ran; **not read from the database itself in this check**:
  confirm with `alembic current` or the *Migrate database* button if in
  doubt. Before: `c6f1a9d3e7b2` on 2026-11-18 (release PR #349).
- **Pending**: `f4b8d2a6c9e3` (#543_1 `relationship_maps.label_size`, after
  `e2c9f5a7d1b4` of #534, itself after `d8b3e6f1a4c7` of #519) on its PR,
  labelled `db-migration`: staging on merge, production with the next
  release PR (label it). `64d4db76be3f` (#467_1 map bookmarks, after `b7e2c9d4a1f6`) on
  its PR, labelled `db-migration`: staging on merge, production with the
  next release PR. `b7e2c9d4a1f6` (#450_1 bookmarks, after `c4f8a1d6e2b9`) on
  its PR, labelled `db-migration`: staging on merge, production with the
  next release PR. `b8e2d5f1a3c7` (ticket 82) once PR #415 merges: staging by
  the label, production with the next release PR (label it).
  `a6d3f8c2e5b1` (ticket 86, `users.document_layout`, after `b8e2d5f1a3c7`)
  on PR #430, labelled `db-migration`: staging on merge, production with the
  next release PR. Before: none. Release PR #394 (ticket 80) has no migration. Releases
  #333, #335, #341, #343, #345, #351, #357, #365, #373, #385, #387 and #394
  had no migration; ticket 73 step 5 moved each database as it was with
  `deploy/db-setup.sh` (dump, restore, row-count check).

When a new migration lands, update the three lines above and add it to the
top of the chain below. Per-migration apply history up to 2026-11-04 is in
the 2026-11-04 archive.

Chain, newest first (where each came from):
`64d4db76be3f` map bookmarks (#467_1) ←
`b7e2c9d4a1f6` bookmarks (#450_1, after `c4f8a1d6e2b9` API keys) ←
`b8e2d5f1a3c7` Retro link + longer titles (82, PR #415) ←
`a1b4d7e2c9f6` Glossary (79) ←
`f3a7c1e9b5d2` several areas + area legends (77/77b, PR #377) ←
`f2a7c4e9b1d3` color palette (78, PR #378) ←
`c6f1a9d3e7b2` request stats (75) ← `b5e2c8f1a4d7` own sign-in (73 step 3) ← `e7b3d9a1c5f2` color legend and presets (68) ← `d4a8f2c6b9e1` arrow bend (67)
← `c1d7e3a9f5b2` Clocks (61) ← `e9c4a2f7b1d8` import job progress (59) ←
`e8c4a2f6b1d9` Section tools + block `collapsed`, drops
`rooms.maps_position` (60_2) ← `d5b8e1f3a9c7` Room landing page (55) ←
`c8f2d6a4e1b7` poll choice description (54) ← `b9e4c2a7d1f3` Session 0
polls (53) ← `a7d3f9b2c6e1` Session 0 DDI (47_3) ← `f3a9c1e7b5d4` Session 0
Questions (47_2) ← `e5c1a8f3b7d2` Session 0 chain (47_1) ← `d4a7e2c9f1b3`
post-it order (46d_2) ← `c3f8a1d6e9b4` colours and groups (46c) ←
`4797859660e2` Session 0 boards (46_1) ← `b5f1d8e3a7c2` room
maps_position (PR #236) ← `e2b7c4f9a1d6` map players_can_edit and revision
(42_1) ← `a4d9e2c7f1b6` note relational link (41_1) ← `d7c1f5a9e3b8`
geographic maps (38_1) ← `e8b4d2f6a9c1` document linked maps (36
Decision 15) ← `c6e2a9f4d8b3` mention maps (36_1) ← `b4d8f2a6c1e7` map
label offsets (28_3) ← `a9e3c5d7b1f4` map label positions (28_3) ←
`d5a1c8e3f2b7` map card image ← `b3f7d1e9c5a2` relationship maps (28_1) ←
`a8c4e2f6b1d3` Document subtitle (28_0) ← `f7a2d8c4e1b9` import jobs (27_2)
← `e9b4c2d7a1f6` `rooms.image_path` (26) ← `c7d3e9a1f5b2` whole-Document
history (24b) ← `a2e6c9f4b8d1` version history (24_1) ← `d9a4f1c7e3b5`
export jobs (23b_1c) ← `c4e9a7f1d3b2` full-text search (21_1) ←
`b8d2f6a4c9e1` Reveals and Room default visibility (22_1) ← `d7b3a9f2c5e8`
mention tokens (20_1).

Lesson: a release on 2026-10-02 shipped with an unapplied migration
(`f4c7a1d9e2b6`) and broke Comments in production.

## Environments (summary)

Details in `architecture.md` → Environments, `restore-runbook.md` and
`monitoring-guide.md`. `vps-migration-plan.md` is the 2026-10-08 history.

- **Production**: OVH VPS-2 in Strasbourg. Caddy serves the frontend
  (`exlibris.world`, `www` redirects) and the API (`api.exlibris.world`);
  backend image from GHCR, Postgres 17 (`db` compose profile), images on
  Garage (S3). Deployed by `deploy-prod.yml` → shared `deploy-vps.yml`
  after CI on `main`; docs-only merges skip the deploy.
- **Staging**: the older Erith OVH VPS, same stack (`staging.exlibris.world`,
  `api-staging.exlibris.world`), deployed by `deploy-staging.yml` after CI
  on `staging`. It also hosts the monitoring hub (Beszel, Uptime Kuma) and
  receives the nightly encrypted backups (database + bucket, `backup.sh`).
- **Sign-in**: the backend's own OAuth (Google, Discord, GitHub) with
  `AUTH_TOKEN_SECRET`; no Supabase Auth.
- **Local env files**: `.env` is **production**; `.env.staging` and
  `.env.dev` must be loaded explicitly (`architecture.md` → Local env files).
- **Dev**: local Docker (Postgres + Garage, `deploy/dev/`); backend only
  through `deploy/dev/with-dev-env.sh`.
- The Room PDF needs the Docker image (WeasyPrint + Pango); it does not run
  on the product owner's Windows machine, so only CI and the image render
  PDFs.

## Completed Units

One line per unit, dates 2026, newest first. Spec files live in
`context/feature/`; details in the archives and in `architecture.md`.

"no mig." = no migration.

- **2026-12-03 Polls two per row on wide screens** (no mig., CSS + one wrapper): from 1200px a Poll step with two or more polls shows them two per row (`.sz-polls-grid`), the cards filling each poll instead of a 44rem centred column; one poll, tablets and phones keep one column.
- **2026-12-03 Three React lint warnings fixed** (no mig., no behaviour change): CommentSection opens the anchored Comment's branches while rendering instead of in an effect (`set-state-in-effect`); SearchSpotlight computes each group's start position instead of a counter bumped inside `map` (`immutability`); useBoardAutosave builds its initial board once with a lazy state instead of reading `base.current` during render (`refs`). New test: a branch opened by an anchor and then closed by hand stays closed.
- **2026-12-01 Card hover no longer flashes the red accents** (no mig., CSS only): `.document-card` and `.maps-page-card` lift with `top` instead of an animated `transform`, which put the card on its own GPU layer during the animation and switched text antialiasing (Tags and badges changed tone, then settled).
- **2026-12-01 `/privacy` aligned with the real state** (no mig., 12 languages): own sign-in sessions (user agent), maps/Glossary/Clocks/Session 0 answers and votes, masked-IP access logs, log rotation by size, stats 90/30 days, backup rule and deleted data in old backups, monitoring on own servers, rate limits, browser storage list (session-only items split out). Open for the product owner: legal review, Supabase line to drop once deleted.
- **2026-11-23 Postgres pinned back to 17.6** (no mig.): a Dependabot bump to `postgres:18.7` broke the staging `db` (the 18+ image refuses the 17 data directory); pinned back, and Dependabot now ignores postgres major bumps.

### 2026-11-05 → 11-18

- **No 404 for a Document without a map** (11-18, no mig.): first read of
  the logs showed the API's only real 404s were `mention-map` and
  `linked-map` on every Document without one; both now answer `null` (200).
  The rest were scanners (`/.env*`, `/.git`, `/wp-*`), harmless.
- **CI in parallel shards** (11-18, PR #350, no mig.): frontend and backend
  tests each in four jobs; `Frontend coverage` / `Backend coverage` merge
  them and apply the 100% gates; `pip-audit` waits 60 s and retries once.
- **75, Monitoring** (11-17/18, PRs #339, #348, release #349, mig.
  `c6f1a9d3e7b2`): Beszel + Uptime Kuma on staging, agents + Dozzle on both
  servers behind a read-only Docker proxy (SSH tunnel only), email alerts,
  JSON logs, `/health/ready`, `/health/backup`, Admin page `/admin` for
  `ADMIN_USER_IDS`. Set up on both servers (`monitoring-guide.md`).
- **73, Leave Vercel and Supabase** (11-16 → 11-18, PRs #331, #334, #337,
  #342, #344, #346, #347; releases #333 → #351): step 1 frontend on the
  VPS, 2 staging on the Erith VPS, 3 own sign-in (mig. `b5e2c8f1a4d7`), 4
  images on Garage, 5 Postgres on the VPS + nightly backups +
  `restore-runbook.md`, 6 code cleanup (`vercel.json`, Supabase code,
  `CORS_ORIGIN_REGEX`, privacy notice in 12 languages). `own_object_path`
  still reads old Supabase links in exports.
- **74, Migrations from GitHub Actions** (11-16, PR #334, no mig.):
  `deploy/migrate.sh`, `db-migration` label, *Migrate database* button with
  the `migrate-production-approval` reviewer, CI reminder.
- **Docs-only merges skip the deploy** (11-17, PR #342): a deploy recreates
  the backend and briefly shows CORS errors in browsers.
- **View as: Players only, every Room page** (11-15, PR #332, no mig.).
- **License** (11-15, PR #330): GPL-3.0 → `FSL-1.1-ALv2` (each version
  becomes Apache-2.0 after two years), licensor Andrea Partenope.
- **72, Security hardening** (11-14, PRs #325, #327, release #329, no
  mig.): headers in the Caddyfile, CSP enforced (72_3), body caps, `/docs`
  off, per-user rate limits, `SECURITY.md`, CI security job. The PKCE idea
  for supabase-js is moot since 73 step 3.
- **Demo tour highlight beside the Document aside** (11-14, PR #328, no mig.).
- **Map split pane fits the screen** (11-13, PRs #322, #323, no mig.).
- **71, Relational link flag in import-export** (11-10, no mig.): JSON
  export schema 6.
- **69, Same-name Documents on import** (11-10, no mig.): Copy/Replace by
  name when the id matches nothing.
- **70, Master edits Players' answers** (11-12, PR #320, no mig.); Name
  question optional.
- **68, Relationship color legend** (11-09, PR #315, mig. `e7b3d9a1c5f2`):
  per-map meanings, legend, Room presets.
- **67, Adjustable relationship arc** (11-09, PR #314, mig. `d4a8f2c6b9e1`).
- **66, Back arrow navigation** (11-09, PR #313, no mig.): trail on every
  Room link, scroll restored.
- **65, Obsidian vault import** (11-08/09, PR #312, no mig.): zip/folder,
  pictures staged in the private bucket for the job only.
- **Rename a Room** (11-07, PRs #307-#310, no mig.).
- **64, Demo refresh** (11-05, no mig.): "Tokyo by Night", 25-step tour;
  every user-visible feature says whether the Demo needs it.
- **63, Clock out of the Session 0 tools** (11-05, no mig.).

### 2026-10-12 → 11-04

- **Clock dialogs** don't close on an outside click (11-04, no mig.).
- **62, 62b, 62c** curved map arrows, split pane from map cards (11-04, PR
  #301, no mig.). **Section blocks stay mounted** (11-03, PR #299).
  **pypdf 6.21.4** (11-03, PR #297).
- **61, Clocks** (11-03, PRs #293, #294, mig. `c1d7e3a9f5b2`).
- **60, Sections refinements and tools** (11-02/03, PRs #290, #291, mig.
  `e8c4a2f6b1d9`). **59, Large imports in image blocks** (PR #288, mig.
  `e9c4a2f7b1d8`). **58** map zoom in split view (PR #286). **57/57b/57c**
  UI consistency. **56** landing Sections in import-export (PR #284).
- **55, Room landing page** (10-31 → 11-02, PR #283, mig. `d5b8e1f3a9c7`).
  **54** poll choices as cards (mig. `c8f2d6a4e1b7`). **53** Session 0 polls
  (mig. `b9e4c2a7d1f3`). **52** live updates (SSE) for maps and comments.
- **51** Rooms page layout, **50** map places in the split pane, **49**
  larger text, **48** Markdown in Documents and Notes, **27b** PDF of one
  Document (10-28/29).
- **47, 47b, Modular Session 0** (10-28, migs. `e5c1a8f3b7d2`,
  `f3a9c1e7b5d4`, `a7d3f9b2c6e1`). **46, 46c, 46d, Session 0 boards** (10-27,
  migs. `4797859660e2`, `c3f8a1d6e9b4`, `d4a7e2c9f1b3`).
- Figma UI refactor (PR #252), docs aligned (`requirements.md` v0.6, PR
  #248), compact Room setup and Document form (10-26/27).
- **45** landing page, Demo, tour; **44** Room Index tab (mig.
  `b5f1d8e3a7c2`); **42** maps editable by players (mig. `e2b7c4f9a1d6`);
  **43** real-time map editing; Ex Libris rebrand (PR #228); maps on phones
  (10-22 → 10-25).
- **41** relational link Notes (mig. `a4d9e2c7f1b6`); **40** maps in
  duplication/export; **39** generate mentions; **38** geographic maps (mig.
  `d7c1f5a9e3b8`); **37** split view; **36** mention map (migs.
  `c6e2a9f4d8b3`, `e8b4d2f6a9c1`); **35** parchment PDF; **34** twelve UI
  languages; **33** Duplicate Room; **32** mention hover; **28**
  relationship maps (10-12 → 10-19).

### 2026-09-21 → 10-10

Specs 01 to 31: foundations, Documents and Comments, account and security,
localization, Room setup (to 09-30); Notes, Attachments, Characters,
Friends, Comments threads, mention backlinks, Reveal and View as, search,
Room export and PDF, version history, Room image, Document export/import,
image search, read aloud, GDPR (10-01 → 10-10). See the older archives.

## Next Up

- **89, Ex Libris key for Elder Bot** (ticket 2026-12-09, Q1-Q5 answered the same day; **89_1 built 2026-12-09**, migration `c4f8a1d6e2b9` with the `db-migration` label: staging on merge, production with the next release): personal read-only API keys on the Account page ("Chiavi per app e bot", max 5, shown once, sha256 stored), own narrow `GET /bot/v1/...` API that reads as the key's owner (me, rooms, tags, documents as cards); privacy notice updated. 89_2/89_3 are built in Elder Bot by its own session. See `context/feature/89 - Ex Libris key for Elder Bot.md`.
- **88, Document comments and "Post as" picker** (confirmed and BUILT 2026-12-08 on PR #431, no migration): searchable "Post as" picker with Main Tag chips, sections (recent, mentioned here, A-Z), thumbnails and a preview pane; one-line composer; Comments without boxes and a labelled Actions menu. See `context/feature/88 - Document comments and Post as picker.md`.
- **87, Edit the whole Document** (mockup approved 2026-12-09, **built 2026-12-09**, no migration): "Modifica" edits the Document and every Note it shows in one form (each Note a card with the Markdown editor, a ⠿ grip to drag, a trash that marks it, "+ Aggiungi Nota"), sticky save bar, one all-or-nothing `PUT .../documents/{id}/full` with one revision, retried by itself on a network error; a save from an older state (`edit_token`) gets a 409 and a dialog (who and when, Copia il mio testo, Ricarica e riapplica, Torna al modulo). The Note "⋮" lost Edit and Move up/down. See `context/feature/87 - Edit the whole Document.md`.
- **86, Document columns** (layout set and Q1-Q4 answered 2026-12-08; **built 2026-12-08**, PR #430 into staging, migration `a6d3f8c2e5b1` with the `db-migration` label: staging on merge, production with the next release): per-account `users.document_layout`, two balanced columns by default on the Document page (text left, images heading the right column, split by paragraph with "(continua)", justified), one column while editing, beside a pane, below 1000px or when chosen on the Account page. See `context/feature/86 - Document columns.md`.
- **85, Home page with my Rooms** (mockups approved 2026-12-08, variant A, "implementiamolo"; **built 2026-12-08**, frontend only, no migration): signed-in `/` is a home with the user's Room cards in two groups Da Master / Da Player (variant B since 2026-12-09, product owner's choice; last opened first, on this device), the visitor landing is shorter (features as a compact grid to the tour steps), sign-in has its own page `/login` that every "Accedi" leads to, back to the page that asked after signing in. See `context/feature/85 - Home page with my Rooms.md`.
- **84, UI and UX alignment** (mockups approved 2026-12-08, **built 2026-12-08**, PR #428 into staging, frontend only, no migration; differences in the ticket's "As built"): labelled grouped Actions menus instead of icon rows, a Room Tools page, breadcrumb kickers and `PageHeading` on every Room page, split view with two independent scrolls and grids sized by their container, back arrow trail on 15 more links (back stays hierarchical and leaves the split pane as before, product owner's choices), Create Document in the heading from `sm`, visible Documents filters, one-line Demo banner on a phone, square badges. See `context/feature/84 - UI and UX alignment.md`.
- **82, Retro without Lines and Veils** (ticket confirmed 2026-12-03, **built 2026-12-03**, PR #415 into staging, migration `b8e2d5f1a3c7` with the `db-migration` label: staging on merge, production with the next release): a Retro step can be unlinked from Lines & Veils in "Modifica tappe" (full-width board, no promote), default linked, copied by carry-over; column titles 60 → 500, post-its 500 → 2000. Not built: the switch while composing a chain and in the header menu. See `context/feature/82 - Retro without Lines and Veils.md`.
- **81, Faster image loading** (ticket merged 2026-12-01 in #399, confirmed; A-C built 2026-12-01, no migration; E Cache-Control rewrite not done, needs OK; no thumbnails, no bundling): production Section page measured at 148 images, 20 MB, 45 s; card carousels load every slide. Proposal: only the visible slide and its neighbours get a `src`, our own near-screen observer, `fetchpriority`; optional `Cache-Control` rewrite for old objects at `max-age=3600`. A-C released in #400. Real cause found 2026-12-01: `cubic` on a lossy route; BBR on the production VPS made files 3-4x faster (set by hand, see architecture.md → Environments). **To do (product owner)**: make it permanent on production (the two files) and apply it on staging, which still runs `cubic`. See `context/feature/81 - Faster image loading.md`.
- **80, Faster Room PDF** (ticket confirmed 2026-11-29, PR #393 merged into staging, release PR #394, no migration): layout decisions per chapter in parallel processes (`PDF_RENDER_PROCESSES`), same pages (golden test), benchmark scripts; synthetic 150-Document Room 65 s → 30 s with 3 processes. **To do**: try in production with heavy Rooms (Beszel: time and memory), then maybe merge layouts, CJK fonts on demand. First production measurement (2026-11-30, a large Room): about 4 min instead of 5, 2 cores busy at the peak (few or one dominant chapter), then one core for the final layout; memory 550 MB to 1.35 GB of 7.6 GB. Per-phase timing logs (PR #397, in production 2026-12-01): a large Room took 137 s to decide (5 chapters, the largest 100 Documents) and 99 s for the final layout and PDF; the 140 images took only 6.8 s, so the image work is not the cost. **Next (Andrea agreed 2026-12-01)**: the big chapter's layouts cut in pieces laid out in parallel (80b), same pages (golden test with 2, 3 and 7 pieces); synthetic lopsided Room 52 s to 32 s. In production (2026-12-01) decisions 137 s to 64 s, PDF about 2 min 50 s; page 100 then showed a row of two spilling (cross-references measured without page numbers in a piece): fixed with a fixed "000" page while measuring and a final check that splits and lays out again. See `context/feature/80 - Faster Room PDF.md`.
- **79, Glossary** (ticket confirmed 2026-11-27 with the proposals,
  **built 2026-11-27**, PR #380, migration `a1b4d7e2c9f6` applied to
  staging and production, released in #383): terms with aliases, definition, Tags, linked Documents and a
  visibility (FR-N3/N4/N5/VR-10); the Glossary page; terms highlighted in
  texts in their own color with a hover card (FR-N6, the product owner's
  core ask); search kind; Room copy; JSON and Markdown export (schema 7).
  **Not built yet**: a Glossary card on the landing page, a Glossary section in
  the PDF, a server-side Account switch (the highlight switch is per
  device), Reveal for entries.
  Fix 2026-12-03: highlighting ignored accents against Decision 10 ("case
  ignored, accents not"), so `Tantō` underlined the Italian word `tanto`; now
  matched with accents kept (composed or decomposed). Listing, filter and
  term uniqueness still ignore accents.
- **79c, Glossary import** (ticket confirmed 2026-11-27, **built
  2026-11-27**, PR #384 into staging, no migration): the JSON import brings
  the `glossary` list, Salta / Sostituisci for a term already in the Room. Follow-up 2026-11-28: glossary-only JSON files, mentions linked to Room Documents.
- **77, Several areas for one Document** (ticket confirmed 2026-11-27,
  **built 2026-11-27**, PR #377, migration `f3a7c1e9b5d2` applied, released in
  #379): a
  Document may have several areas on a geographic map (patchwork faction
  territory); pins stay one per Document. One migration (drop
  `uq_relationship_map_areas_document`, add `relationship_maps.area_labels`
  and the presets' `kind` for 77b). One color per Document's areas.
- **77b, Area color legend** (ticket confirmed 2026-11-27, **built
  2026-11-27**, same PR as 77):
  spec 68's legend and presets on geographic maps, for area colors. Reuses
  `color_legend`/`legend_preset_id`; presets split by kind (relations,
  areas); Players never get meanings of colors they can't see.
- **78, Color-blind palettes** (built 2026-11-27, PR #378, released in #379):
  per-user palette on the Account page (Standard, Protanopia,
  Deuteranopia, Tritanopia), same 17 color names, `users.color_palette`.
  Migration `f2a7c4e9b1d3` applied and released in #379.
- **76, Security hardening 2** (built 2026-11-18, PR #355 into staging):
  pinned builds from `uv.lock` + digests + `dependabot.yml`, Caddy access
  log with masked IPs, backup vault on staging (`backup-vault.sh`). After
  merge, product owner on the servers: vault first run + cron + monitor,
  then `BACKUP_KEEP_DAYS=7` on production (guide in
  `/mnt/project-files/vps/`). **Live 2026-11-18** (vault on staging, monitor
  green, `BACKUP_KEEP_DAYS=7` on prod). Follow-ups #356, #366: both backup
  scripts check `status/` is writable up front and replace
  `status/backup-last-ok` (Docker had made the folder, and a file in it, as
  root, which failed the runs at their last line). Left: confirm tonight's
  03:30 (prod) and 05:00 (vault) runs.
- **73, external clean-up** (product owner): both Supabase projects deleted
  2026-12-05 and the privacy notice no longer names Supabase. Left: delete
  the `supabase-*.dump` files on the servers, remove the old OAuth redirect
  URLs at Google, Discord and GitHub, finish removing GitHub environments
  other than `vps-production`, `vps-staging`, `migrate-production-approval`.
- **72, left**: turn on GitHub private vulnerability reporting.
- **46b, Dichiarazione d'Intenti invitation**: a Room's invitation opens its
  DDI read-only with "accept and join" (product owner, 2026-10-27). Ticket
  not written yet.
- **Two small tickets, not written yet**: default Tags in the creator's UI
  language (decided 2026-10-03), and a read-only members list for every
  member (the setup page stays Administrator-only).
- **On hold** (product owner, 2026-11-05): 31 GDPR follow-ups; UI audit
  tickets 57 follow-ups (re-align to the latest changes first).
- **38, Geographic maps, open follow-ups**: image search for the
  background, dragging link labels, dragging area names by hand (needs a
  migration), a Tag picking an area's color.
- **43, Real-time maps, not built**: presence, editing from a phone.
- **34, More UI languages, round two**: tr and zh-Hant, later.
- **Requirements not built** (`requirements.md` §14): draft/published (FR-D6), notifications (FR-T9),
  sealed content (VR-09). The product owner decides whether they stay.
- **Parked**: Thread pagination (FR-T3), until Threads get long in practice.
- **Decisions taken while building, still to confirm**: "choices beyond
  the ticket" of specs 21 to 27 (2026-10-10 archive) and the proposed
  Decisions in later tickets.

## Open Questions

None. All open questions were closed with the product owner on 2026-10-03
(`requirements.md` v0.5); v0.6 (2026-10-27) brought the spec in line with
what was built since; v0.7 (2026-11-18, product owner's request) added
Session 0, Sections, Clocks, live updates, Markdown, the import extensions,
the map legend and self-hosting (D-46 to D-53). Log new spec gaps here.

## Architecture Decisions

Full reasoning lives in `architecture.md`; this is the index.

- Stack: React + Vite + TS, FastAPI, PostgreSQL 17, Garage (S3) for files,
  the backend's own OAuth sign-in, all self-hosted on OVH VPSes with Docker
  and Caddy (ticket 73; Supabase + Vercel until 2026-11-17). Mono-repo
  (`/frontend`, `/backend`, `/context`).
- The frontend never talks to Postgres or the bucket directly; visibility
  and ownership rules live only in `backend/app/domain/`. RLS with a deny
  policy stays as a safety net.
- Backend uses SQLAlchemy async + Alembic; no database FK to `users` for
  user ids (→ Backend Data Access).
- Images are proxied through the backend (validate → downscale → WebP →
  upload) rather than client-side signed uploads (→ Storage Model). Comment
  images are Document images linked by `document_images.post_id`, filtered
  per viewer by the Comment's visibility. Avatars reuse the pipeline with a
  square crop.
- Private bucket + 1-hour signed links, signed in one batch per response.
- Storage consistency via a `storage_cleanup` outbox + post-commit removal +
  background sweep, not in-request compensation.
- Favorite image is an `is_favorite` flag with a partial unique index;
  "exactly one while images exist" is application logic
  (`next_favorite_id`).
- "Main Tag" = a Tag with a non-NULL `tags.main_position`; the Glossary
  Index is a navigation over Tags, not the FR-N3/N4 Glossary entity.
- Localization: frontend and backend each have their own resource files with
  the same shape and share no code; domain exceptions carry keys, rendered
  at the API boundary.
- Live updates: one Server-Sent Events stream per Room per tab
  (`GET /rooms/{id}/events`), events sent only to members who may see the
  object; the Caddyfile routes the stream without compression.
- Migrations run from GitHub Actions on the server, inside the new backend
  image, so the database URL never leaves the server (ticket 74).
- Accepted limits: the signed-link cache and the storage sweeper are per
  backend process; a signed link already handed out works until it
  expires.
- A user's email is sent only to that user (NFR-03, 2026-10-03).

## Session Notes (lessons worth keeping)

- **Branch from `origin/staging`** (PRs target `staging`, see
  `code-standards.md`), or `git fetch` first: a branch cut from a stale
  local `main` once made merged files look reverted.
- **Re-check a PR's merge state** before pushing more commits to its branch
  after a gap (PR #19 was merged mid-session; follow-ups went out as #20).
- **A release PR that migrates needs the `db-migration` label before the
  deploy starts** (#349 got it just in time); otherwise run *Migrate
  database* by hand.
- Adding a `NOT NULL` column to a table that has rows needs a hand-added
  `server_default` (autogenerate omits it).
- Phosphor icons: use the `*Icon`-suffixed exports. Mantine v9 renamed
  `Grid`'s `gutter` to `gap`.
- Bash heredocs with backticks break; `Path.write_text` without
  `encoding='utf-8'` **truncates the file** on a non-cp1252 character (it
  emptied `ui-context.md` once). Always pass `encoding='utf-8'`. Prettier
  has no repo config: use `--single-quote --print-width 100`.
- Headless browser checks need a faked signed-in session (OAuth login
  can't be automated) and a stubbed API.
- `requirements.md` is the ID source for `D-`, `FR-`, `UC-`, `VR-`, `I-`,
  `OQ-`; it is protected, so spec gaps are logged under Open Questions
  rather than edited.
