# DELIVERY — Single-panel mode + Back button + Close all panels (Dec 25, 2026)

Three shell additions, all confirmed by Ojas on Dec 25, 2026: the
**Single** layout mode (one docked panel at a time — an open
closes the panel that was open), a **Back button** in the
launcher (what makes Single navigable), and **Close all panels**
in the layout menu. PanelHost library **0.3.1 → 0.4.0**
(`PANELHOST_LIBRARY_VERSION`, LIBRARY.md, LIBRARY-CHANGELOG.md
updated). Client-only round — no server changes, no TFM or
package changes; the tree stays net8.0 + RollForward LatestMajor.

## What was built

### 1. Single layout mode

- `LayoutMode` gains `"single"` (layoutSlice), persisted with the
  layout exactly like the other modes (the layout slice is the
  redux-persist whitelist). The launcher's layout menu gains a
  **Single layout** item (desktop only, like Docked/Stacked/
  Overlay — a mobile viewport still presents tabbed for every
  saved mode, the standing override).
- **The replace rule** lives in the binding's one open path
  (`facade.openPanel`): in Single, before a docked panel is
  added, every other DOCKED panel closes through the facade's
  ONE close path — so the unsaved-edits guard, the maximize
  cleanup, and the per-panel activity entries apply exactly as
  for a manual close. A close the guard REFUSES holds the open:
  the panel that stayed becomes active and the open reports as
  a focus of it. The target set is the engine's pure rule
  `panelIdsToCloseForSingleOpen`. Focus-or-create is unchanged —
  opening the panel that is already open just focuses it.
  Every open path funnels through this one place: launcher
  clicks, the typed openers (records, forms, masters, related
  panels), and Ask's open directives (openMaster / openRecord /
  openCreate) all replace the same way.
- **Floating panels are exempt in both directions**: the Ask
  panel is never closed by a panel switch, and opening it
  closes nothing. (Placement in Single is tabbed-like —
  `panelAddPlacement("single", …)` returns no position; the
  replace rule has already emptied the group.)
- **Entering Single collapses; the set is PARKED, not dropped.**
  `layoutModeChanged` rewrites the envelope through the
  engine's `splitPanelsForSingleMode`: the envelope keeps the
  active docked panel (plus floating panels), the saved
  arrangement is nulled (it rebuilds from the panels — the
  envelope's standing rule, so the persisted state is
  self-consistent at every instant), and the displaced docked
  set is stashed in the slice's new `parkedPanels` (persisted
  with the layout, so a reload mid-detour keeps it restorable).
  **Leaving Single** restores the parked set merged with
  whatever the detour opened (deduplicated, parked order first)
  — a Single detour never destroys the panel set another mode
  built. The binding's `buildFromPanels` and `restoreEnvelope`
  collapse through the same split as a second line of defense,
  so no build/restore path can put two docked panels on the
  surface in Single. (The explicit Dock build counts floating
  descriptors as docked, as it always has — for that one build
  the Ask panel joins the one-panel rule.)
- **First load in Single**: the default layout (Entries +
  Ledger Chart + Monthly Expenses) applies, then collapses to
  its primary panel — the Entries list is the one open panel;
  the two charts are one launcher click (or one Back-walk)
  away, and they are in the parked set if the mode is later
  left.

### 2. Back button

- The layout slice keeps a **navigation history**
  (`panelHistory`: descriptors, most recent last, capped at 20
  by the engine's `pushPanelHistory`). The binding records an
  entry on every docked ADD — a focus of an already-open panel
  is not an opening and is not recorded; floating panels never
  enter it. It persists with the layout, so Back survives a
  reload.
- The button sits in the launcher directly above the Layout
  menu button (shell chrome, next to the layout controls). Its
  target is `selectBackTarget` — the most recent history entry
  that is not the active panel (`panelHistoryBackTarget`).
  Clicking trims the history to the target
  (`panelHistoryNavigated` / `panelHistoryAfterBack`, so
  repeated Backs walk backwards instead of toggling), then
  focuses the target when it is still open or REOPENS it from
  its stored descriptor when a Single-mode switch or a close
  took it away — the reopen follows the current mode's open
  rules (in Single it replaces the current panel). No target ⇒
  the button renders **disabled** (with a "No panel to go back
  to" title). Reset layout clears the history.

### 3. Close all panels

- The layout menu gains **Close all panels** (after Reset
  layout). It runs the facade's new `closeAllDockedPanels`:
  every DOCKED panel closes through the one close path, in
  open order; **floating panels (Ask) are NOT closed** — they
  are not part of the docked layout it clears. Target set: the
  engine's `panelIdsForCloseDocked`. Works in every mode. (The
  facade's older `closeAllPanels` — which closes floating
  panels too — is unchanged for its existing callers.)

## REUSE MAP

| Need | Reused |
|---|---|
| Mode switching + persistence | The standing `layoutModeChanged` → arrangementRequest "rebuild" → binding `buildFromPanels` flow, and the layout slice's redux-persist seat — Single is a new value + transition bookkeeping in the same reducer, not a new mechanism |
| Closing panels during a replace | The facade's ONE close path (`closePanel`: dirty guard, session cleanup, activity log) — the replace rule only names targets |
| Pure layout rules | New helpers sit in `engine.ts` beside `panelIdsForCloseAll` / `panelIdsForCloseOthers` / `dockedPanelPosition`, in the same style, so the binding and the tests run identical code |
| Focus-or-create | The engine's `viewPanelAction`, untouched — the replace rule runs only on the add branch |
| Test pattern | `tests/ask-layout-modes.test.ts`' fake-facade approach, extended: the fake implements the binding's flow with the same pure helpers |
| Menu/button chrome | The launcher's existing menu items and full-width button styling (`.launcher-layout > button`) — no new CSS |

## Verification (all observed this run)

| Gate | Result |
|---|---|
| New tests (`tests/single-panel-mode.test.ts`) | **31 pass / 0 fail** — engine split/replace/close-docked/history rules; slice collapse + park + restore-merge + reset; fake-binding opens in Single (replace, Ask exempt both ways) and Tabbed (regression); Ask openMaster/openCreate directives replacing in Single through the real executor; Close all in Tabbed/Docked/Single (Ask survives); Back in Single (reopen + replace) and Tabbed (focus + step-by-step walk), Back with no history → no target |
| Full client suite | **537 pass / 0 fail** (506 before + 31 new), 48 files |
| Coverage | **85.75% functions / 88.13% lines** — above the Phase 3 gate (82.71 / 86.51) and the last round (85.37 / 87.87) |
| Client build | `tsc -b && vite build` clean (pre-existing chunk-size advisory only) |
| Lint | oxlint over `src` + `tests`: **0 warnings / 0 errors** |
| Server build / EfCheck | Untouched — no server files in this round |

Not covered by the unit suite (needs the real browser, in the
smoke checklist below): the Dockview-level rebuild on the mode
switch itself, and the dirty-guard hold (a refused close in
Single aborts the open — implemented in the binding's open path,
which only runs against the live engine).

## PC delivery (Dec 25, 2026)

Diff-first, byte-verified (read-back sha256 = staging) to
`C:\Users\ojas_\source\repos\react-view-template`:

| File | sha256 (first 12) | Status |
|---|---|---|
| `ReactTemplate\ClientApp\src\panels\engine.ts` | c24364641ffa | DELIVERED |
| `ReactTemplate\ClientApp\src\panels\binding.tsx` | e4b7eec99417 | DELIVERED |
| `ReactTemplate\ClientApp\src\panels\Launcher.tsx` | 235a204cd7da | DELIVERED |
| `ReactTemplate\ClientApp\src\store\layoutSlice.ts` | 13573159b7e4 | DELIVERED |
| `ReactTemplate\ClientApp\src\agent\ask-core.ts` | bfd0a0e79a68 | DELIVERED |
| `ReactTemplate\ClientApp\tests\single-panel-mode.test.ts` | cd5d019d91e1 | DELIVERED (new) |
| `LIBRARY.md` | a8661a0497a4 | DELIVERED |
| `LIBRARY-CHANGELOG.md` | 9d25d86fb9c1 | DELIVERED |
| `DELIVERY-single-panel-mode.md` | (this note) | DELIVERED |

`ReactTemplate\Controllers\AccountController.cs` was not
touched. No commit, no push.

## Ojas's steps

1. Run locally — `dotnet run` in `ReactTemplate` (5180),
   `npm run dev` in `ClientApp`, open http://localhost:5173
   and sign in (or use the live site after the push).
2. Smoke, in order:
   - Layout menu → **Single layout**: the layout collapses to
     the panel you were on; the others are parked, not lost.
   - Open Contacts from the launcher: it REPLACES the open
     panel. Open the Ledger Chart: it replaces Contacts.
   - Click **← Back** (above the Layout button): the Ledger
     Chart closes and Contacts returns. Back again: the panel
     before Contacts returns. When there is nowhere further,
     Back is greyed out.
   - Open Ask from the floating button: it floats over the
     panel and STAYS open across panel switches.
   - Layout menu → Tabbed (or Docked): the panels you had
     before Single are back (parked set restored), plus
     anything you opened during the detour.
   - Layout menu → **Close all panels**: every docked panel
     closes; if Ask is open it stays open.
   - In Tabbed/Docked, open two panels, click between them,
     then use Back: it focuses the previously opened panel.
3. Commit + push when you're satisfied — the deploy then
   carries Single mode, Back, and Close all to view.ojas.here.
4. On the live site, repeat step 2 quickly as **ojas**: the
   same sequence should behave identically.
