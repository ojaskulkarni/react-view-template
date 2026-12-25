# Step 3 — shell wiring: binding notes (Dec 19, 2026)

What was built, every dockview 8.11.1 API detail that had to be
guessed, and what the Mac-side verification must check. Files are
staged in `~/workspace/react-view-template/` at their project
paths; nothing has been delivered to the Mac project yet.

## Files

| File | Role |
|---|---|
| `src/store/layoutSlice.ts` | Layout slice: envelope + userModified + arrangement requests; PANEL_REGISTRY and STARTUP_CONFIG; the startup-config vs saved-state rule |
| `src/store/store.ts` | RTK store, redux-persist (key `rvt-layout`, version 1, layout whitelisted), typed hooks, persistor |
| `src/panels/binding.tsx` | DockviewReact host implementing PanelEngineFacade; header chrome; floating-maximize sessions; Escape rule; ResizeObserver |
| `src/panels/ViewPanel.tsx` | The single `viewPanel` content component; dispatch on panelId/kind; step-3 placeholder bodies with live data counts |
| `src/panels/Launcher.tsx` | Left launcher: panel list, open-panels list, the one layout overlay menu (Dock / Reset layout) |
| `src/domain/types.ts` | POC domain types mirroring the `rvt` schema |
| `src/data/app-data.ts` | AppData, emptyData, the seed (mirrors the `rvt` seed rows), shape validation |
| `src/data/source.ts` | DataSource + LocalSeedSource + ApiSource (the MVC-portal swap point), watchData |
| `src/data/queryClient.ts` | TanStack Query client + the one app-data query key |
| `src/data/hooks.ts` | useAppData / useBusinesses / useContacts / useUsers / useWorkflowSteps / usePeriods |
| `src/App.tsx`, `src/main.tsx` | Composition; providers (Redux, PersistGate, Query); style imports |
| `src/styles/shell.css` | The app frame (header band, launcher, surface); panel content stays in responsive.css |

## How the obligations were discharged

All nine React-binding obligations from ADAPTATION-NOTES.md are
implemented in binding.tsx, each marked inline: `defaultRenderer
"always"`; one content component (`viewPanel`); add-or-focus via
`viewPanelAction`; one close path (`closePanel` → `panel.api.close()`,
bulk closes iterate it over `panelIdsForCloseAll/Others`); active
panel from `onDidActivePanelChange`; serialize/restore wrapping
`toJSON`/`fromJSON` in `serializeDockviewLayout`/`parseDockviewLayout`;
header chrome rendering PANEL_HEADER_ACTIONS' framework pair in
`rightHeaderActionsComponent`; measured desktop-area geometry (the
surface element's bounding box, re-measured per use) with a
ResizeObserver driving `remaximizedRequest` during a floating-
maximize session; `escapeClosesPanel` with `askOpen` as a host prop.

Decisions worth knowing:

- **Panel chrome is maximize + close only** — the spec's settled
  rule. The engine's library header actions (back, dockLeft,
  dockRight, undock, editQuery, refresh, export) are declared in
  PANEL_HEADER_ACTIONS but get buttons only when their behaviors
  land (step 4). Framework maximize/close render for every group.
- **Floating maximize is the engine's geometry pair, not the
  framework's** — dockview's docs state floating groups cannot be
  maximized (the group maximize is a no-op there). The binding
  follows the dashboard v7 binding's proven shape in miniature:
  session capture from the LIVE overlay element
  (`.dv-resize-container` bounding box), fill via
  `maximizedRequestGeometry(area, area)`, a bounded
  `nextMaximizeCorrection` loop, resize re-application via
  `remaximizedRequest` with the dashboard's 1px anti-chase guard,
  exact restore via `sessionRestoreGeometry`, all applied through
  `api.addFloatingGroup`. Grid groups use the framework's own
  `group.api.maximize()/exitMaximized()/isMaximized()`.
- **The store is the persistence truth; the binding is its only
  writer.** Every engine change re-serializes and dispatches
  `layoutChanged`; a JSON-string guard stops dispatch loops.
  Reset/Dock travel as one-shot `arrangementRequest`s the binding
  watches by id (a stale persisted request is consumed silently).
- **Startup build uses the engine's docked two-column rule**
  (`dockedPanelPosition`): Periods alone, Workflow right of it,
  Contacts below Workflow. Search is registered, not opened.
- **Periods have no `rvt` table** — the type is the contract; the
  local source derives two periods per business (current pending,
  next upcoming) until a portal periods endpoint exists.

## Verification done in staging

- `tsc --noEmit --strict` (TypeScript 5.7.3, pre-existing local
  install — nothing was installed) over ALL staged `src/` files:
  **clean**. Because the Mac project's node_modules is not visible
  from the VM, imports of `react`, `dockview`, `@reduxjs/toolkit`,
  `react-redux`, `redux-persist`, `@tanstack/react-query` were
  resolved against hand-written stub declarations in
  `/tmp/rvt-check/stubs/` modeled on the documented APIs. This
  verifies the staged files against EACH OTHER and against the
  assumed API shapes — it does NOT verify the assumed shapes
  against the real packages. That is the Mac build's job (below).
- The engine core and its 72 tests were verified in step 1
  (ADAPTATION-NOTES.md); unchanged by this step.

## v8 API guesses — what the Mac build must settle

Ordered by blast radius. `npm run build` in the Mac project
settles 1–7 and 12–13 immediately (they are import/type level).

1. **Package surface (highest risk).** binding.tsx and
   ViewPanel.tsx import `DockviewReact`, `DockviewReadyEvent`,
   `IDockviewPanelProps`, `IDockviewHeaderActionsProps`,
   `SerializedDockview`, `DockviewApi` from **`dockview`**, per
   the engine's pinned `DOCKVIEW_PACKAGE = "dockview"`. Evidence
   is mixed: dockview.dev examples and DeepWiki import the React
   bindings from `dockview`, but the current GitHub README lists
   a separate **`dockview-react`** package for the React bindings.
   If the build fails on these imports, the fix is mechanical:
   move the React component/type imports to `dockview-react`
   (adding that dependency) and the CSS import (item 2) with
   them; no logic changes.
   **SETTLED Dec 19, 2026:** the first Mac build failed exactly
   here. Verified from the installed packages: `dockview`
   8.11.1's type entry is a thin re-export of `dockview-core`
   (no React surface); `dockview-react` 8.11.1 re-exports all of
   `dockview` plus the React components, and its exports map
   allows `./dist/styles/*`. Fix applied: `dockview-react@8.11.1`
   installed; the imports in binding.tsx and ViewPanel.tsx and
   the CSS import in main.tsx now point at `dockview-react`.
   Open naming point: the engine's `DOCKVIEW_PACKAGE` constant
   still says "dockview" (metadata only; the payload envelope
   tag `engine: "dockview"` is separate and stays). Changing the
   constant means updating the engine tests' expectations too —
   decide deliberately, not as part of this fix.
2. **CSS path:** `dockview/dist/styles/dockview.css` in main.tsx
   (the v7 `dockview-react` equivalent was
   `dockview-react/dist/styles/dockview.css`). Follows item 1.
3. **`defaultRenderer` prop** on DockviewReact, value `"always"`
   — v7 name/value, carried by the engine contract. If renamed in
   v8, the build errors on the prop; the obligation (always-
   mounted panels) must be re-expressed, not dropped.
4. **`rightHeaderActionsComponent` prop name** and the
   `IDockviewHeaderActionsProps` shape (`containerApi`, `group`,
   `activePanel`). The header component actually reads
   `props.group.activePanel` and `props.group.api`, so only the
   prop name and `containerApi` are load-bearing.
5. **Group api maximize trio** (`maximize` / `exitMaximized` /
   `isMaximized`) — documented on dockview.dev's Group API page
   (crawled Dec 19, 2026); high confidence, still type-level.
6. **Panel api:** `location.type` union including `"floating"`,
   `setActive()`, `close()`; `api.onDidActivePanelChange` event
   payload carrying `.panel`; `api.onDidLayoutChange`;
   `api.width` / `api.height`; `api.clear()`. All v7-proven in
   the dashboard binding; re-verify against v8 types.
7. **addPanel position shape:** `{ direction: "right" | "below",
   referencePanel: <panel id string> }` — v7-proven; the docked
   startup build depends on it.
8. **`addFloatingGroup` repositions an already-floating group**
   (runtime behavior, not type level). Proven in the dashboard's
   v7 binding (cascade, maximize, restore all ride on it). The
   smoke test below settles it for v8: if a floating panel does
   not move on maximize, this is the suspect.
9. **Serialized floating-group shape** (`toJSON().floatingGroups[]`
   with `data.views` and `position` left/top or right/bottom
   anchors) — used ONLY as the fallback geometry read when the
   live overlay element can't be measured. A shape change degrades
   the fallback, not the main path.
10. **`.dv-resize-container` overlay class + `group.element`** —
    the live-geometry measurement, taken from the v7 binding. If
    v8 renamed the class, floating maximize captures fall back to
    the serialized geometry (item 9) and the correction loop
    no-ops; watch for maximize landing a title-bar height off.
11. **`onDidMaximizedGroupChange`** — accessed defensively through
    a structural cast, so a rename cannot break the build; worst
    case the header maximize glyph refreshes on click instead of
    on the event.
12. **redux-persist v6 paths:** `redux-persist/lib/storage`
    (default export) and `redux-persist/integration/react`
    (PersistGate) — standard v6, type-level.
13. **React 19 types for `MutableRefObject`** — binding.tsx types
    the host's engine handle as `MutableRefObject<PanelEngineFacade
    | null>`; if @types/react 19 deprecates the name, swap to
    `RefObject` (React 19's RefObject has a mutable `current`).

## Mac-side verification checklist

Build first, then the dev-server smoke points:

- [ ] `npm run build` — settles guesses 1–7, 12–13.
- [ ] App loads with NO console errors; header band, launcher,
      and three docked startup panels render (Periods left,
      Workflow right, Contacts stacked under Workflow).
- [ ] Launcher: Search opens; clicking Periods again FOCUSES it
      (no duplicate tab). Open-panels list appears once a record/
      form panel exists (step 4) — registry panels alone don't
      populate it (engine rule: record/form kinds only).
- [ ] Header chrome: maximize + close on every group; the tab's
      own close cross and the header ✕ both close through the
      same path.
- [ ] Grid maximize fills the surface; restore returns the group.
- [ ] Drag a panel out to a floating group → maximize fills the
      surface exactly (top edge flush, close reachable) → restore
      returns the EXACT pre-maximize geometry. (Guesses 8–10.)
- [ ] Resize the window while a floating panel is maximized: the
      fill tracks the new size; restore is still exact.
- [ ] Escape closes the active panel; with the launcher's Layout
      menu open, Escape closes the menu's claim first (the menu
      itself stays the host's to dismiss — check the panel does
      NOT close behind it).
- [ ] Layout → Dock: floating groups re-dock, panels kept.
      Layout → Reset layout: back to the three startup panels.
- [ ] Rearrange panels, reload the page: the SAVED layout wins
      (not the startup config). Reset, reload: startup config.
- [ ] Panel state survives tab switches (the always-mounted
      renderer): scroll a panel body, switch tabs, return — the
      scroll position is kept.
- [ ] Placeholders show live seed counts (Periods 2 pending /
      2 upcoming; Workflow 14 steps; Contacts 3).

## Deliberately left for step 4

- Real panel bodies: Periods list with click-through to a
  business's workflow, the seven-step Workflow panel (status
  actions; step 1's calendar scheduling gate), Contacts list with
  in-panel filter + edit screen, the field-based Search panel.
  ViewPanel's dispatch tables are where the cases land.
- The engine's library header actions (back, dockLeft, dockRight,
  undock, editQuery, refresh, export) — buttons arrive with their
  behaviors.
- A typed open-helper for record/form panels: the facade accepts
  `{id, title}` and binding.descriptorFor synthesizes a minimal
  descriptor for unknown ids; step 4 should register full
  descriptors when lists/search open record panels.
- The ApiSource endpoint contract (`GET {VITE_RVT_API}/api/rvt/data`
  returning the AppData object) is a placeholder shape for the
  .NET MVC portal to confirm or replace.
- Binding/store tests (needs the Mac project's DOM test setup;
  the engine's pure tests already exist in tests/engine.test.ts).
- A watermark component for the empty surface (all panels
  closed) — currently the framework default.
- Popout groups: no special handling; close/maximize act only on
  grid and floating locations.
- StrictMode double-mount in dev: onReady runs per mount and the
  runtime is re-installed; harmless, but if the dev console shows
  doubled layout-change dispatches, this is why (production is
  unaffected).

## Step 4 additions (Dec 19, 2026, evening)

What step 4 added on top of the shell, and the new API-shape
assumptions the Mac build / smoke run must settle:

- **Full-descriptor opens.** The facade's `openPanel` now honors a
  FULL ViewPanelDescriptor when the caller passes one (detected
  structurally: a string `kind`); plain `{id, title}` calls keep
  the step-3 descriptorFor path. This is how record panels carry
  recordKind/recordId (openers.ts) — the descriptor registers in
  descriptorsRef, serializes with the layout, and survives a
  restore through sanitizeViewPanels (which keeps exactly those
  fields).
- **Layout mode (tabbed / docked)** lives in the layout slice
  (persisted with it; Reset layout restores the startup mode,
  "docked"). The binding's build is mode-aware: docked uses
  dockedPanelPosition; tabbed adds panels with NO position.
  NEW GUESS: sequential addPanel calls without a position stack
  as tabs in the one (active) group — the tabbed startup build
  and tabbed post-startup opens both rely on it. If panels land
  in separate groups instead, the tabbed build needs explicit
  `position: { direction: "within", referencePanel: <first> }`.
- **Docked post-startup opens** pass
  `position: { direction: "right", referencePanel: <active panel
  id> }` (guess 7's shape, reused). If v8 rejects a reference to
  the ACTIVE panel, fall back to no position for opens.
- **Unsaved-edit guard.** Bodies register dirty panels in
  panels/facade.ts; the facade's closePanel asks (window.confirm)
  before discarding. This covers every FACADE close (header ✕,
  Escape, bulk closes). KNOWN LIMIT: the framework's own tab ✕
  calls panel.api.close() directly — dockview 8 exposes no
  veto/close-request event the binding could hook — so a dirty
  panel closed from its tab cross closes without asking. If the
  smoke run shows the tab cross is the common path, the fix is
  to hide the framework tab close (a Dockview option) and let
  the header ✕ be the only close affordance.
- **Auth is session-only.** The claims token (auth/claims.ts,
  demo-issued, unsigned, "demo." prefix) and the ui slice are
  NOT persisted (persist whitelist stays ["layout"]). A reload
  signs out to the read-only default. The host-issued-token swap
  point is parseClaims — one reader for both token kinds.
- **Data mutations** live on the DataSource interface
  (data/source.ts): LocalSeedSource is stateful in-memory (a
  reload re-seeds); ApiSource PUTs/POSTs to
  `${VITE_RVT_API}/api/rvt/<collection>[/<id>]` then re-loads —
  placeholder routes for the portal to confirm, same status as
  the load route. Every mutation resolves to the full AppData,
  which hooks.ts drops into the one query cache.


## Step 4 — Mac build fixes and the tab-close fix (Dec 19, 2026, late)

The step-4 delivery passed the staging tsc harness but failed the real
`npm run build` on the Mac. Antigravity (Gemini, Hydrogen) fixed it on
the Mac; the four changed files were pulled back and staging synced:
- src/data/hooks.ts — TanStack Query v5 mutation generics need the
  Error parameter: useMutation<AppData, Error, TVariables>.
- src/panels/binding.tsx — ref writes during render moved into
  useLayoutEffect; facadeRef aliased on import; descriptor lookup
  reworked.
- src/panels/bodies.tsx — Saved-flash state reworked to a dismissedAt
  timestamp comparison.
- src/panels/Launcher.tsx — layout menu gained an Escape-key close.
Lesson: the stub harness does not reproduce the real build. The Mac
build is the authority; treat staging tsc as a pre-check only.

Tab-close fix (Dev, same night, at Ojas's direction): shell.css now
hides .dv-default-tab-action, so the default tab's unguarded close no
longer exists; the header close (PANEL_HEADER_ACTIONS, facade path) is
the only close, and the unsaved-edit guard covers every close.

## Step 5 — Bootstrap (Dec 19, 2026)

Bootstrap 5 is the template's base styling layer (Ojas: the
hand-written shell CSS alone looked plain next to PayLedger, which
layers its rules on Bootstrap 5).

- package.json: "bootstrap": "^5.3.3" added to dependencies. The Mac
  must run `npm install` before `npm run build` — that regenerates
  package-lock.json (no lock file is delivered from staging).
- src/main.tsx import order: bootstrap/dist/css/bootstrap.min.css
  FIRST, then dockview's stylesheet, then responsive.css, then
  shell.css — the template's own sheets load last so they win ties.
- Restyled (presentation only; no logic or behavior changes):
  bodies.tsx — every table is table table-striped table-hover
  table-sm align-middle; row buttons are btn btn-sm (Edit
  btn-outline-primary, Save btn-primary, Cancel
  btn-outline-secondary, Add btn-primary, Approve btn-success);
  inputs form-control form-control-sm, selects form-select
  form-select-sm; status badges are badge + text-bg-secondary
  (draft/pending), text-bg-warning (reviewed/upcoming), text-bg-success
  (complete); the workflow progress is Bootstrap progress/progress-bar
  with the "N of 7 steps reviewed" text kept; list and record error
  states are alert alert-danger with a btn-outline-danger Retry.
  Launcher.tsx — the panel list buttons are btn btn-sm (active:
  btn-primary, keeping the .on hook), sign-in and Layout buttons are
  btn btn-sm; the launcher's own shell.css chrome still governs
  their box look, deliberately.
- Workflow overview (same pass, Ojas's add): the top of the
  Workflow panel now carries a bullet list, one bullet per
  business — the name is a link-button that selects that business
  (the same workflowBusinessSelected state the selector uses, and
  it clears an open row edit just like the selector), followed by
  that business's progress bar and "N of 7 steps reviewed" text
  (the shared WorkflowProgress component). The selected business's
  bullet is fw-bold. Presentation + selection only; step editing,
  the step-1 scheduling rule, and Approve are untouched.
- Read-only parity (Ojas's note): signed-out and regular-user
  views render the SAME Bootstrap classes — tables, badges, and
  progress are outside every `editable` conditional in bodies.tsx;
  the role gate only removes the Actions column and the edit/add/
  approve controls, never the styling.
- shell.css: everything kept, including .dv-default-tab-action.
  Two surgical adjustments: (1) the generic .panel-section
  input/select/button fallback rules are now scoped with
  :not(.form-control)/:not(.form-select)/:not(.btn):not(.link-btn)
  so they style only unclassed controls and never flatten a
  Bootstrap control (they load after Bootstrap and would otherwise
  win on specificity); (2) the legacy .progress-bar/.progress-fill
  rules were removed — superseded by Bootstrap's progress markup
  and actively harmful to it — while .progress-wrap (the layout
  hook pairing bar + text) stays. A .workflow-overview rule was
  added for the new bullet list.
- App.tsx deliberately unchanged: the contact no-access state
  keeps .panel-section (alert-warning would only half-apply —
  responsive.css's .panel-section background loads after Bootstrap
  and wins, leaving warning-colored text on a white card).
