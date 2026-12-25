# DELIVERY — Single-mode split + Ask mobile fit + hide everywhere + toolbar Back + Bootstrap 5 menus (Dec 25, 2026)

Four shell changes approved by Ojas on Dec 25, 2026, plus his
same-day direction to build the shell's menus on **Bootstrap
5**: (1) the **Single** layout becomes a master-detail split —
the Panels list stays visible on the left and the one open
panel renders to its right; (2) the floating **Ask** panel
must fit a phone screen; (3) the **Show:** visibility toggles
must hide a category's panels from the left panel's list view
too; (4) **Back** belongs in the open panel's toolbar in
Single mode, not only in the launcher. PanelHost library
**0.5.1 → 0.6.0** (`PANELHOST_LIBRARY_VERSION`, LIBRARY.md,
LIBRARY-CHANGELOG.md updated). Client-only round — no server
changes, no TFM changes; the tree stays net8.0 + RollForward
LatestMajor. `AccountController.cs` was not touched.

## What was built

### 1. Single layout = master-detail split

- The placement rule gains a mode-aware variant in the layout
  slice: `launcherPlacementInMode(openPanelCount, mode)` —
  `"single"` is always `"column"`; every other mode follows
  the standing open-count rule (`launcherPlacement`, unchanged
  for its existing readers). The cross-slice selector
  `selectLauncherPlacementInMode` feeds it the EFFECTIVE mode
  (saved mode + viewport), and `App.tsx` renders the frame
  from it.
- Desktop: the launcher column simply stops stepping aside in
  Single — it stays the left column and the one open panel
  takes the rest of the flex row (the surface already flexes;
  no new frame code, no CSS grid/flex construction added).
  Picks in the column don't dismiss it (the column placement
  never carried `onNavigate`), so the split is a true
  master-detail: list always up, detail on the right.
- Mobile/narrow: the effective mode there is tabbed (the
  standing override), never single — so the split never
  presents on a phone. The count rule stands: with a panel
  open the launcher is behind the toggle and opens as the
  overlay drawer, and the open panel keeps the full width.
  That is the Material/Fluent pattern the round brief named
  (permanent drawer on desktop, overlay on mobile), reached
  through the existing mode machinery rather than a second
  breakpoint.
- Nothing about Single's panel behavior changed: the
  one-panel replace rule, the parked set, and the history
  are 0.4.0's, untouched.

### 2. Ask prompt mobile fit

- The bug: a fresh float was placed at a fixed 760×500
  (`floatPanelGroup` in the binding) — on a phone-width
  surface the Ask panel hung off the right edge with its
  controls unreachable. The engine's existing clamps never
  shrink a size, so position clamping alone could not fix it.
- New pure rule in `engine.ts`: **`fitFloatingGeometry`** —
  shrink an oversized geometry to the viewport less a margin
  (12px, `FLOATING_FIT_MARGIN_PX`), then place it inside the
  margin box; a geometry already inside is returned
  untouched, and a non-positive span leaves that axis alone
  (the clamp family's standing convention).
- `floatPanelGroup` — the ONE placement every fresh float
  goes through (the Ask open, overlay-mode windows, and every
  build's floating descriptors) — now fits the request into
  the measured surface area (`measureArea`) before applying
  it. Desktop: 760×500 at the cascade offset, exactly as
  before. Phone: the panel is the surface's width less 24px,
  fully on screen. Restore/maximize keep the older exact-size
  clamp rules — the fit governs fresh placement only.
- Inside the panel, the prompt form now wraps
  (`flex-wrap: wrap` in shell.css): on a narrow panel the
  input takes its row and the Ask / Attach / voice controls
  flow onto the next — no clipped controls — and `.ask-panel`
  is capped at the panel's width.

### 3. Hide means hide everywhere

The 0.5.0 filter covered the launcher's sections and the
schema-relations entries. Two list surfaces in the left panel
were NOT filtered; both are now:

- **Open panels list** — new pure rule
  `filterOpenEntriesByVisibility` (shell-visibility.ts): the
  list renders only entries whose panel's category is shown.
  This is the case that could actually occur: a panel
  restored from a saved layout (the "saved layout wins" rule)
  can be open while its category is hidden, and it used to
  stay listed. An entry whose descriptor is gone is kept
  (unclassifiable is not hidden — the module's lenient rule).
- **MVC Related block** — its entries open MVC masters and
  create forms, so the block now renders only while MVC is
  shown, like the MVC section itself.
- The 0.5.1 rehydration tolerance is untouched: a missing
  visibility still reads as all-shown everywhere.

### 4. Back button in the toolbar (Single mode)

- The seat is the binding's `PanelHeaderActions` — the
  framework's right header-action slot, the panel toolbar
  where maximize/close already live. In Single mode, the
  DOCKED panel's group additionally renders a **← Back**
  button there. Floating groups (the Ask panel, exempt from
  the one-panel rule) and all other modes render the
  framework pair alone.
- It drives the same machinery as the launcher's Back: the
  target is `selectBackTarget` over the persisted history;
  the click trims the history to the target
  (`panelHistoryNavigated`), then focuses the target when it
  is still open or reopens it from its stored descriptor
  (in Single, through the replace rule). Disabled with the
  same "No panel to go back to" title when the history has
  nowhere to go. The launcher's own Back stays where it was.
- The header actions render through Dockview's portal, so
  the button reads the store through `useSyncExternalStore`
  — the tab component's established channel — and reads the
  target fresh at click time.

### 5. Bootstrap 5 for the shell menus (his direction, Dec 25, 2026)

- Bootstrap 5 was already a client dependency and its CSS
  already the base layer (main.tsx, since step 5); the
  launcher already used its button classes. What was
  hand-rolled was the menu/list markup and all of its CSS.
  This round: `main.tsx` also imports the **Bootstrap JS
  bundle** (`bootstrap/dist/js/bootstrap.bundle.min.js` —
  plain classes + the bundle, no react-bootstrap), and the
  shell chrome is Bootstrap markup:
  - **Layout menu** → a Bootstrap **dropdown (dropup)**:
    `dropdown-menu` / `dropdown-item` / `dropdown-divider`,
    the current mode marked with Bootstrap's `active`. The
    toggle carries `data-bs-auto-close="outside"`, so the
    visibility checkboxes can be flipped several in a row
    without the menu closing (the 0.5.0 no-close-on-flip
    behavior, now Bootstrap's own rule). Bootstrap owns the
    open state; its `show.bs.dropdown` / `hide.bs.dropdown`
    events mirror into the lifted `menuOpen` state, because
    the binding's Escape rule reads it through App's
    `overlayOpen` — and an external close (a pick, Escape,
    the drawer closing) is driven back into the dropdown by
    an effect that clicks the toggle only while Bootstrap
    shows it open. Pick handlers are byte-for-byte the old
    ones.
  - **Launcher lists** → Bootstrap **list groups**: Related,
    Schema relations, and Open panels render as
    `list-group` / `list-group-item list-group-item-action`
    (the active open panel takes Bootstrap's `active`).
  - **ExportMenu** (the panels' download control) → a
    Bootstrap **dropdown**, end-aligned; it keeps only its
    busy state — Bootstrap owns open/close.
- Custom CSS removed where Bootstrap took over: the
  `.launcher-menu*`, `.launcher-related` list, `.launcher-open`
  list, and `.export-menu-list/-item` rules in shell.css are
  gone; what remains is the block headings, one active-item
  detail color, and the launcher's pill chrome shared by the
  Back button and the dropdown toggle.
- **Bundle impact** (production build, this run): JS
  926.85 kB → **1,008.53 kB** (+81.68 kB; gzip 251.09 →
  **274.74 kB**, +23.65 kB — the Bootstrap JS bundle); CSS
  385.18 kB → **383.19 kB** (−1.99 kB; gzip −0.23 kB — the
  removed custom CSS). `package.json` is unchanged:
  bootstrap ^5.3.3 was already there.

## REUSE MAP

| Need | Reused |
|---|---|
| The split's frame | App's existing flex row + the launcher column — the placement derivation is the only change; no new layout component |
| Mobile overlay behavior | The standing effective-mode override (mobile presents tabbed) + the existing toggle/drawer — the split inherits both |
| Back in the toolbar | The header-action slot and maximize/close rendering already in PanelHeaderActions; the store channel (`useSyncExternalStore`) from the binding's PanelTab; the history selector/actions the launcher's Back already uses |
| Floating fit | `measureArea` (the binding's own surface measurement) + a new pure helper placed in engine.ts beside `clampFloatingGeometry` / `restoredFloatingGeometry`, in their style |
| Visibility list filtering | `panelShownInShell` / `shellCategoryOfPanel` — the new filter is a composition over them, in shell-visibility.ts with the other pure rules |
| Menus | Bootstrap 5 itself — already the base CSS layer and a dependency; only its JS bundle import is new |
| Test patterns | mobile-layout.test.ts's cross-slice selector tests; shell-visibility.test.ts's pure-rule tests over real descriptors; engine.test.ts's geometry-rule style |

## Verification (all observed this run)

| Gate | Result |
|---|---|
| New tests (`tests/single-mode-split.test.ts`) | **20 pass / 0 fail** — the placement truth table (single = column at 0/1/3 open; other modes = count rule); the cross-slice selector (single + panel open + desktop → column; single + mobile → toggle; single + nothing open + mobile → column; docked regression; leaving single restores the count rule); `fitFloatingGeometry` (desktop untouched; phone width shrinks to span − 24 with the position inside; oversized height; non-positive span; zero margin); `filterOpenEntriesByVisibility` (per-category drops over real entry/descriptor shapes, ghost entry kept, inputs unmutated); the toolbar Back's render inputs (single + desktop + history → target; mobile → tabbed, no button; empty history → null target) |
| Full client suite | **592 pass / 0 fail** (572 before + 20 new), 51 files |
| Coverage | **86.61% functions / 88.83% lines** — above the Phase 3 gate (82.71 / 86.51) and the last round (86.58 / 88.82) |
| Client build | `tsc -b && vite build` clean (pre-existing chunk-size advisory only). JS 1,008.53 kB (gzip 274.74), CSS 383.19 kB (gzip 45.61) |
| Lint | oxlint over `src` + `tests`: **0 warnings / 0 errors** |
| Server build / EfCheck | Untouched — no server files in this round |
| Production-bundle smoke (local jsdom harness) | **Partial — see the note below.** Fresh-state mount of the built bundle: shell renders, startup layout behind the toggle as before. The seeded-payload scenarios (single/docked/mobile) hit the harness's known redux-persist artifact (next note) and could not carry the split's DOM check; the split's rule is unit-tested above, and its live check is in the smoke steps below |

**Harness note (the 0.5.1 artifact, re-confirmed):** under
the local jsdom harness, ANY seeded `persist:rvt-layout`
payload — old- or new-format — makes redux-persist's
rehydrate completion log an unhandled rejection
(`TypeError: r is not a function`, inside the reconciler
call) and the store falls back to the startup state. It does
not occur in the fresh run, it is in code this round did not
touch (store.ts / the 0.5.1 reconciler import), and the live
0.5.1 verification proved real-browser rehydration works.
It is a limitation of the harness's storage emulation, not
of the app — but it means the seeded single-mode DOM check
remains a live-smoke item, not a harness result. The harness
did confirm, on the fallback state, that the shell mounts
and the Layout toggle renders as a Bootstrap dropdown
(`data-bs-toggle="dropdown"` present in the built bundle's
DOM).

Not covered by the unit suite (needs the real browser, in
the smoke checklist below): the Bootstrap dropdown's open/
close behavior in the live DOM (incl. staying open across
checkbox flips), the toolbar Back button's rendering in the
live header, the fitted Ask panel on a real phone width, and
the split's live DOM.

## Next round (0.6.1) — the side split moves to react-resizable-panels

Decided by Ojas on Dec 25, 2026, per
`PANEL-FRAMEWORK-RESEARCH.md` (option (b), the hybrid): the
hand-rolled side split built above is replaced by
**react-resizable-panels** (MIT, zero-dependency, v4.x —
4.28.0 seen Dec 2026, ~11 kB gzip) — `Group` / `Panel` /
`Separator`, a collapsible launcher, a keyboard-accessible
sash. This round's split was already built and tested when
the decision landed, so it ships as-is and the swap is the
immediate follow-on, **0.6.1**. What it touches, file by
file:

| File | Change |
|---|---|
| `ReactTemplate\ClientApp\package.json` (+ lockfile) | Add `react-resizable-panels` ^4 — the round's one new dependency; measure and report the bundle delta in the 0.6.1 note (research estimate ~11 kB gzip) |
| `ReactTemplate\ClientApp\src\App.tsx` | The app-body row becomes a horizontal `Group`: the launcher column a `Panel` (default size ≈ today's 232px, `collapsible` with a collapsed size of 0), a `Separator`, and the surface a flexible `Panel`. The placement rule from this round stays the driver — Single keeps the launcher Panel mounted; the toggle/drawer placements render as today, with the imperative collapse/expand API available for the drawer-less transitions |
| `ReactTemplate\ClientApp\src\store\layoutSlice.ts` | New persisted split state (the two panels' sizes) + its change reducer + selector, beside the envelope — initial value = the default sizes, so a payload that predates the field fills in through autoMergeLevel2 (the 0.5.1 tolerance: old saved layouts load, missing split state = default sizes) |
| `ReactTemplate\ClientApp\src\App.tsx` (storage adapter) | `useDefaultLayout` with a CUSTOM storage adapter that reads/writes the layout slice (dispatch on change, selector on read) — NOT the library's default localStorage persistence: redux-persist stays the one persistence owner |
| `ReactTemplate\ClientApp\src\styles\shell.css` | The fixed 232px `.launcher` width/flex sizing goes away in the split context (the Panel sizes it); add the Separator's sash styling (hit area + focus ring for the keyboard-accessible separator); the drawer CSS stays |
| `ReactTemplate\ClientApp\tests\` (new test file) | The storage adapter round-trip (sizes → slice → sizes), missing split state → defaults, an old-format payload rehydrating with default sizes; the 0.6.0 placement tests carry over unchanged |
| `LIBRARY.md` / `LIBRARY-CHANGELOG.md` / `src\agent\ask-core.ts` | The 0.6.1 entry + compatibility row; `PANELHOST_LIBRARY_VERSION` 0.6.0 → 0.6.1 |

Untouched by the swap, by design: Dockview and the whole
panel layer (modes, parking, history, visibility, refresh
queue), the persisted envelope and its format, and this
round's placement rule — the seam is presentational only,
which is why the research rates its risk low.

## Files in this round (staging)

| File | Bytes | Status |
|---|---|---|
| `ReactTemplate\ClientApp\src\panels\engine.ts` | 55,204 | CHANGED (fitFloatingGeometry) |
| `ReactTemplate\ClientApp\src\panels\binding.tsx` | 48,238 | CHANGED (float fit + toolbar Back) |
| `ReactTemplate\ClientApp\src\panels\Launcher.tsx` | 30,314 | CHANGED (Bootstrap dropdown + list groups; list filtering) |
| `ReactTemplate\ClientApp\src\panels\shell-visibility.ts` | 11,465 | CHANGED (filterOpenEntriesByVisibility) |
| `ReactTemplate\ClientApp\src\panels\ExportMenu.tsx` | 2,617 | CHANGED (Bootstrap dropdown) |
| `ReactTemplate\ClientApp\src\App.tsx` | 16,639 | CHANGED (mode-aware placement) |
| `ReactTemplate\ClientApp\src\main.tsx` | 2,453 | CHANGED (Bootstrap JS bundle import) |
| `ReactTemplate\ClientApp\src\store\layoutSlice.ts` | 25,426 | CHANGED (placement rule + selector) |
| `ReactTemplate\ClientApp\src\agent\ask-core.ts` | 17,797 | CHANGED (version 0.6.0) |
| `ReactTemplate\ClientApp\src\styles\shell.css` | 20,841 | CHANGED (menu/list CSS removed; Ask wrap; header Back) |
| `ReactTemplate\ClientApp\tests\single-mode-split.test.ts` | 10,298 | NEW |
| `LIBRARY.md` | 32,392 | CHANGED (0.6.0 section) |
| `LIBRARY-CHANGELOG.md` | 16,962 | CHANGED (0.6.0 entry + row) |
| `DELIVERY-single-mode-split.md` | (this note) | NEW |

No PC delivery in this round — staging only, per the round's
instructions. `ReactTemplate\Controllers\AccountController.cs`
was not touched. No commit, no push.

## Ojas's steps

1. Run locally — `dotnet run` in `ReactTemplate` (5180),
   `npm run dev` in `ClientApp`, open http://localhost:5173
   and sign in (or use the live site after the push).
2. Smoke, in order:
   - Layout menu → **Single layout**: the Panels list STAYS
     on the left and the one open panel sits to its right —
     the master-detail split. Open Contacts, then the Ledger
     Chart from the list: each replaces the panel on the
     right; the list never leaves.
   - In Single, look at the open panel's own header bar: a
     **← Back** button sits beside maximize/close. Click it:
     the previous panel returns. Walk it to the start: the
     button greys out ("No panel to go back to"). The
     launcher's Back (above the Layout button) still works
     the same.
   - Layout menu itself: it is a Bootstrap dropdown now —
     it opens upward, the current mode is highlighted, and
     flipping **Show:** checkboxes does NOT close it. Flip
     **Show: MVC panels** off with an MVC panel open and a
     saved layout restored: the open MVC panel closes, and
     its entry is gone from the **Open panels** list too;
     the **Related** block is gone while MVC is hidden.
   - Open Ask from the floating button, then narrow the
     browser window to phone width (or use a phone): the
     Ask panel fits the screen — no sideways overflow, the
     input and the Ask / Attach / mic / speaker controls all
     reachable (the form wraps). In Single on that narrow
     width, the presentation is tabbed with the Panels
     toggle/drawer, as before — the split is desktop-only.
   - Switch back to Docked: the launcher steps aside behind
     the Panels toggle again, exactly as before this round.
3. Commit + push when you're satisfied — the deploy then
   carries the split, the toolbar Back, the mobile-fitted
   Ask, and the Bootstrap menus to view.ojas.here.
4. On the live site, repeat step 2 quickly as **ojas**,
   including one pass on the phone: same split, same
   toolbar Back, Ask fully on screen.
