# PanelHost Library — Changelog + Compatibility Matrix

The library is **PanelHost** (see `LIBRARY.md` for the boundary and the
host-supplies list). The View Template in this tree is its reference host.
This file is kept in the library tree and updated with every library
change: what changed, and which versions work together.

## Compatibility matrix

| Library | Manifest | Host requirements |
|---|---|---|
| 0.7.4 | v1 | No manifest/config changes; this host returns 401 for unauthenticated `/Export` requests, and the client rejects non-file or empty responses |
| 0.7.3 | v1 | Same as 0.7.2 — no manifest or deployment setting changes |
| 0.7.2 | v1 | Same as 0.7.1 — no manifest or deployment setting changes |
| 0.7.1 | v1 | Same as 0.7.0 — no new host requirements (client-only hook-order fix and test scripts) |
| 0.7.0 | v1 | Same as 0.6.0 — no new host requirements (client-only round; the saved panel settings ride the existing persisted layout slice — payloads saved by older builds rehydrate safely, the settings map defaulting to empty) |
| 0.6.0 | v1 | Same as 0.5.1 — no new host requirements (client-only round; Bootstrap 5 was already a client dependency and its CSS already the base layer — 0.6.0 also loads its JS bundle in the client entry) |
| 0.5.1 | v1 | Same as 0.5.0 — no new host requirements (persisted-layout compatibility fix, client-only) |
| 0.5.0 | v1 | Same as 0.4.0, plus the OPTIONAL `Shell` configuration section (startup visibility; omitted = everything shown). The manifest document gains an additive `shell` member — the version stays 1 and shells that do not know the member ignore it |
| 0.4.0 | v1 | Same as 0.3.1 — no new host requirements (shell-only behaviors) |
| 0.3.1 | v1 | Same as 0.3.0 — no new host requirements (Ask context/update behavior) |
| 0.3.0 | v1 | Same as 0.2.0 — no new host requirements (shell-only behaviors + one committed config default) |
| 0.2.0 | v1 | .NET 8 host (`net8.0`); Microsoft.Extensions.AI 10.3.0 (+ Microsoft.Extensions.AI.OpenAI 10.3.0 for an OpenAI-compatible provider); React shell with dockview ^8, Redux Toolkit ^2, React ^19; a `/Panels/Manifest` endpoint and an agent contract endpoint in the host |
| 0.1.0 | v1 | .NET 8 host (`net8.0`); React shell with dockview ^8, Redux Toolkit ^2, React ^19; a `/Panels/Manifest` endpoint in the host |

Rules:

- The shell supports exactly the manifest versions listed for its library
  version (`SUPPORTED_MANIFEST_VERSION` in `src/panels/mvc-manifest.ts`).
  A manifest declaring another version degrades to the built-in fallback
  entities with a visible notice and a library-log error — never a
  silent break.
- Server and shell move together: the manifest is the contract between
  them; a manifest change bumps the manifest version, not the library's
  behavior switches.

## Changelog

### 0.7.4 — Dec 26, 2026 (Dockview, chart, export, and Ask improvements)

- Added a compact, capability-aware Dockview action menu for docking,
  undocking, query editing, refresh, and Excel export. Ask remains a
  separate floating utility; refresh and export failures are surfaced.
- Added Ctrl+Tab / Ctrl+Shift+Tab panel switching through Dockview
  activation, plus arrow/Home/End navigation and focus restoration in
  the Layout dropup. The dropup sizes itself to the remaining viewport.
- Direct-entity charts now map schema fields to category, optional
  series, numeric measure (or row count), and scatter axes. The
  selections are sanitized and persisted; pre-mapping layouts receive
  defaults, and Reset layout clears them with the existing settings map.
- Shared schema-row caching prevents chart, entity, and Entity Diagram
  views of the same entity/master pair from issuing duplicate reads.
  The ER Diagram's embedded entity view shares the corresponding
  direct-panel filter and chart settings.
- Ask can export the selected workspace table to Excel, Word, or PDF,
  using displayed columns and all rows matching active filters (not a
  page). Export success is reported only after file generation succeeds.
- A forced schema refresh waits for an in-flight load and shares the
  resulting rows with every open consumer. Exports reject login/error
  pages and empty files; unsupported point/multi-series or signed-value
  chart reports export filtered table data instead. Negative pie charts
  explain why a signed-value chart type is needed.
- Ask dictation now deduplicates final results and waits 1.2 seconds
  before sending. The recognized text stays editable; editing or
  cancelling stops automatic submission, and a pending transcript waits
  for the current Ask action instead of being dropped. Negated export
  requests do not trigger the direct export action. Added startup UI.
- Fixed Vite's CJS/ESM interop for redux-persist's `autoMergeLevel2`;
  `PersistGate` now receives the callable reconciler instead of leaving
  the shell stuck on its loading screen.
- No manifest/configuration migration is required; the View Template's
  auth challenge now treats `/Export` as a data surface.
  MVC search, edit submission, confirmation gates, and validation are
  unchanged; no new dependencies were added.

### 0.7.3 — Dec 25, 2026 (Ask window and chart value fields)

- Kept Ask in its own floating window and routed new workspace panels to
  the most recently active docked panel.
- Preferred the active MVC edit form as Ask context and added a
  schema-driven numeric value selector to chart panels.

### 0.7.2 — Dec 25, 2026 (panel interactions + Ask routing)

- Added the launcher edge reveal, React-owned Layout menu state, and
  closed registered panels to Ask context.
- Opened schema-backed chart/entity query builders by default.

### 0.7.1 — Dec 25, 2026 (direct-entity hook-order fix)

- Moved the direct-entity filtered-row memo before the component's
  invalid-entity early return. React hooks now run in the same order
  for valid and invalid descriptors; lint passes without hook errors.
- Added `npm test` and `npm run test:coverage` scripts that run Bun
  with explicit four-worker parallel execution. The default worker
  mode had cross-file shared-log test failures.
- Client-only patch: no manifest, server, host, or persistence changes.
  Existing hosts need no migration.

### 0.7.0 — Dec 25, 2026 (Dashboard query option + saved panel settings + Back on the panel)

- **The Dashboard Template's toolbar query option,
  integrated as the standard** (per Ojas's standing plan —
  the dashboard chart panel's CODE is the standard
  implementation, ported, not paralleled). The predefined
  chart panels, the direct entity panels, and the related
  panels (the direct entity body opened from related-record
  buttons) gain the query builder in their toolbars:
  conditions over the entity's declared fields (field /
  comparison / value; contains, is exactly, starts with,
  does not contain, is empty, is not empty), AND-combined
  with each other and with the toolbar text filter, cap 8,
  with a live filtered count. `src/schema/query-conditions.ts`
  ports @ojaskulkarni/dashboard-ui 0.8.6's
  `applyQueryConditions` (adapted at one seam: schema rows
  are field-keyed records, not `{values}` wrappers);
  `src/schema/QueryConditionsEditor.tsx` adapts its
  QueryBuilderFields to Bootstrap markup and schema field
  lists. List and chart both render from the filtered rows.
  The chart panels also gain the dashboard's list↔chart
  relationship: a List/Chart toggle and legend groups as
  buttons that open the list filtered to the group. NOT
  ported, with reasons in DELIVERY-panel-list-filters.md:
  the entity picker (a panel's entity is fixed by its
  descriptor), the created-date condition (the schema
  declares no created field), named saved views (no
  configuration store to write them into), the relationship
  pull-in (RVT's Related buttons already do that job), and
  Recharts (the standing no-new-dependencies rule; ChartView
  is the deliberate SVG implementation). MVC panels are out
  of scope this round.
- **Panel settings are saved with the panel** (the
  dashboard's saved-spec behavior, in RVT's state model):
  a schema panel's text filter, query conditions, List/Chart
  view, and chart settings (chart type, group field, group
  lens) persist in the layout slice's per-panel map
  (`src/schema/panel-settings.ts`; `panelSettingsChanged` /
  `selectPanelSettings`), keyed by descriptor id, and are
  restored on reopen and on reload. Persisted payloads from
  older builds rehydrate safely (the map defaults to empty;
  the selector sanitizes defensively). Reset layout clears
  the saved settings with the arrangement. The query
  editor's open state and the entity form's values are not
  saved — interaction state, not settings.
- **Back is on the panel, in every mode.** The panel
  header's Back (0.6.0: Single mode only) now applies to
  every docked (grid) panel in every layout mode — the
  pure rule `panelHeaderBackApplies` takes no mode — and
  the launcher drawer's Back (0.4.0) is removed: one Back,
  on the panel. History composition and the "No panel to
  go back to" disabled semantics are unchanged; floating
  and popout groups render no Back.

### 0.6.0 — Dec 25, 2026 (Single-mode split + Ask mobile fit + hide everywhere + toolbar Back + Bootstrap 5 menus)

- **Single mode is a master-detail split**: the launcher
  placement gains a mode-aware rule (`launcherPlacementInMode`
  / `selectLauncherPlacementInMode` in the layout slice). In
  Single mode the launcher list stays the left column beside
  the one open panel at every open count; other modes keep
  the open-count rule. The mode taken is the EFFECTIVE mode,
  so on a mobile viewport (presentation tabbed) the split
  never applies — the launcher opens as the overlay drawer
  and the panel keeps the full width. Presentational only:
  the 0.4.0 one-panel rule, parking, and history are
  unchanged, and the count-only `selectLauncherPlacement`
  remains for its existing readers.
- **Back in the panel toolbar**: in Single mode the docked
  panel's header-action slot carries a Back button beside
  maximize/close (the binding's PanelHeaderActions, reading
  the store through the tab component's
  useSyncExternalStore channel). Same persisted history,
  same trim-then-focus/reopen composition, same disabled
  semantics as the launcher's Back. Floating groups and
  other modes are unchanged.
- **Hide means hide everywhere**: the visibility filter
  reaches the launcher's remaining lists — the Open panels
  list renders through the new pure
  `filterOpenEntriesByVisibility` (shell-visibility.ts), and
  the MVC Related block renders only while MVC is shown.
  The 0.5.1 rehydration tolerance is untouched.
- **Ask mobile fit**: fresh floating placements (the Ask
  panel's open, overlay-mode windows, build-time floats) are
  fit into the measured surface area by the engine's new
  pure `fitFloatingGeometry` — an oversized request shrinks
  to the area less a 12px margin and lands fully on screen;
  a desktop-size request is untouched. The Ask prompt form
  wraps so its controls are never clipped on a narrow panel.
- **Bootstrap 5 menus (directed by Ojas, Dec 25, 2026)**:
  Bootstrap 5 (already a client dependency; its CSS was
  already the base layer) now also loads its JS bundle in
  `main.tsx`, and the shell chrome is Bootstrap markup: the
  Layout menu is a Bootstrap dropdown (dropup,
  auto-close="outside" so the visibility checkboxes can flip
  in a row; show/hide events mirror into the lifted menu
  state the Escape rule reads), the launcher's Related /
  Schema relations / Open panels lists are Bootstrap list
  groups, and the ExportMenu is a Bootstrap dropdown
  (end-aligned). No react-bootstrap. Bundle impact
  (production build): JS 926.85 → 1,008.53 kB (+81.68 kB;
  gzip 251.09 → 274.74 kB, +23.65 kB — the Bootstrap JS
  bundle), CSS 385.18 → 383.19 kB (−1.99 kB — the custom
  menu/list CSS Bootstrap replaced was removed).
- **Next (0.6.1, decided Dec 25, 2026)**: the side split
  moves onto react-resizable-panels (MIT, zero-dependency;
  `Group`/`Panel`/`Separator`, collapsible launcher,
  keyboard-accessible sash), with sizes persisted through
  its `useDefaultLayout` pluggable storage INTO this layout
  slice — redux-persist keeps owning migration tolerance.
  The file-by-file plan is in DELIVERY-single-mode-split.md.
  Not in 0.6.0: the dependency is not yet added.

### 0.5.1 — Dec 25, 2026 (Fix: blank page for users with a pre-0.5.0 saved layout)

- **Bug**: 0.5.0 added fields to the persisted layout slice
  (`visibility`, `visibilityUserSet`, and 0.4.0's `panelHistory`
  / `parkedPanels`). redux-persist's default reconciler
  (autoMergeLevel1) hard-replaces the whole layout slice with
  the persisted object, so a payload saved by an older build
  rehydrated with the new fields undefined — and
  `selectShellCategoryVisible` read `visibility[category]` on
  undefined, throwing during the first render. Every returning
  user got a blank white page after the 0.5.0 deploy; a fresh
  browser (no saved layout) mounted fine. Reproduced locally
  against the production bundle with a fabricated old payload:
  `TypeError: Cannot read properties of undefined (reading
  'ask')`, root element empty.
- **Fix (client-only)**: the persist config now uses
  autoMergeLevel2, which merges one level deeper — fields a
  payload predates fall back to the slice's initial state, so
  adding a layout field no longer requires a persist version
  bump (its initial value becomes the old users' default).
  Defense in depth: the visibility selectors, the
  `shellVisibilityChanged` reducer, and the shell-visibility
  module mirror all tolerate a missing visibility and read it
  as the all-shown default.
- **Regression tests**: `tests/rehydrate-old-layout.test.ts`
  (4 tests) pins the reconciler fill, the tolerant selectors
  and reducer, and the mirror normalization. Verified end to
  end: the production bundle built from the fixed tree mounts
  and renders the shell with an old-format payload seeded.

### 0.5.0 — Dec 25, 2026 (Shell visibility: runtime + startup show/hide)

- **Five toggleable surfaces**: Ask, predefined panels, MVC
  panels, direct entity panels, and the chart panels (their
  own toggle, carved out of predefined). The pure rules live in
  `src/panels/shell-visibility.ts` (category classification,
  config normalization, section filtering, close target sets);
  the state lives in the layout slice (`visibility` +
  `visibilityUserSet`, persisted with the layout) BESIDE the
  envelope — a toggle never touches the envelope or the
  arrangement, so there is no rebuild and no flicker; the only
  envelope changes a hide produces are the closes themselves.
- **Runtime control**: the launcher's layout menu gains one
  checkbox per category ("Show: …", `menuitemcheckbox`). A
  checkbox does not close the menu and is not a navigation
  pick. Toggling overrides the startup default live, persists
  per user, and ends the startup seed's authority
  (`shellVisibilitySeeded` applies only while
  `visibilityUserSet` is false — the STARTUP_CONFIG rule).
- **Startup config**: the host's `Shell` section
  (`Support/ShellSettings.cs`: `ShowAsk`, `ShowPredefined`,
  `ShowMvcPanels`, `ShowDirectEntity`, `ShowCharts` — all
  default true) is bound in `Program.cs` and served by
  `PanelsController` on the manifest document as the ADDITIVE
  `shell` member (manifest version stays 1; lenient parse —
  only an explicit false hides; absent = all shown). The
  launcher seeds the slice when the manifest lands.
- **Hide semantics**: hiding removes the category's launcher
  entries and closes its open panels through the facade's one
  close path (dirty guard respected). Hiding Ask closes the
  floating panel, removes the FAB (App reads the slice), and
  makes Ask directives no-ops. Hiding Direct Entity leaves
  the Entity Diagram in place with its direct-panel Open
  action disabled. Showing restores entries; nothing reopens.
  Every open path is gated — the typed openers
  (`panels/openers.ts`), the schema openers, the ER diagram,
  and the Ask executor (plain-words no-op outcomes). A
  module-level mirror (`store.ts` syncs it from the slice)
  carries the state to those module-level paths.
- **Not authorization**: the seeded per-user panel sets
  (PanelHostAuth via `/Account/Me`) remain the authority for
  what a user may open; visibility only governs what the
  shell shows and offers. `AccountController.cs` untouched.

### 0.4.0 — Dec 25, 2026 (Single layout mode + Back + Close all panels)

- **Single layout mode**: `LayoutMode` gains `"single"` — one
  docked panel open at a time. The binding's open path closes
  the currently open docked panel first (the engine's
  `panelIdsToCloseForSingleOpen`, through the one close path —
  the dirty guard can hold an open), then opens the new one;
  focus-or-create is unchanged, and floating descriptors (the
  Ask panel) are exempt in both directions. Builds and restores
  in single mode collapse through `splitPanelsForSingleMode`.
  The mode switch itself collapses the envelope and PARKS the
  displaced docked set in the layout slice (`parkedPanels`,
  persisted with the layout); leaving Single restores it merged
  with the detour's opens, so the other modes' panel set is
  never destroyed by a detour. First load in Single: the default
  layout applies, collapsed to its primary panel (Entries).
- **Back button + navigation history**: the layout slice keeps
  `panelHistory` (descriptors, capped at 20, persisted) of the
  docked panels the user opened — the binding records an entry
  on every docked add. The launcher's Back button (above the
  Layout menu) goes to the previous distinct panel
  (`panelHistoryBackTarget`), focusing it when still open and
  reopening it from its descriptor when not; taking Back trims
  the history to the target (`panelHistoryAfterBack`). No
  target ⇒ the button renders disabled. Reset layout clears
  the history (and ends any Single detour).
- **Close all panels**: the facade gains
  `closeAllDockedPanels` (target set:
  `panelIdsForCloseDocked`) and the layout menu gains the
  item — every docked panel closes through the one close
  path; floating panels (Ask) stay open. Works in every mode.

### 0.3.1 — Dec 25, 2026 (Ask open-panel context + field updates)

- **Open-panel context**: the shell sends the open panels with every
  Ask call (`AskRequest.Panels` / `AskPanelContext`: panel id, title,
  panel key, entity key, the record an edit panel holds, and which
  panel is active), built from the layout descriptors by
  `openPanelInfos` (src/agent/ask-panels.ts). The Ask panel also
  re-reads the context live while executing a response's directives,
  so an open-then-write sequence sees the panel it just opened.
- **Field updates resolve against the context** (server,
  `Agent/AskUpdateResolver.cs`): "add phone 6145566086 to Elena
  Brooks" / "add phone … in edit contact" / a bare field update with
  an edit panel active target the EXISTING record — open panels
  first, then the entity search; ambiguous or missing names get a
  clarification, never a create form. A resolved update opens/focuses
  the record's edit panel with the field prefilled (changeField) and
  saves through the standing confirmation gate + the dispatch path
  (the held write carries the record's full field set); a confirmed
  save refreshes the open edit panel. Directive execution now stops
  at a gate hold — the held directive and everything behind it
  resume in order on confirm.
- **Panel-opening discipline**: opening stays an Ask verb, but the
  outcome is context-aware — an already-open panel is focused and
  the reply says so; nothing spawns a duplicate.
- **Stub hardening**: record ids are extracted only from id
  positions and parsed overflow-safely (a 10-digit phone number in
  a prompt crashed the call with an Int32 overflow); the create
  verb requires the entity as its direct object, so "add phone …
  in edit contact" no longer opens a create form. Field references
  in directives are remapped to the rendered form's field names
  (name/label, case-insensitive) before writing, and a form verb
  against a just-opened panel waits for its handle to register.

### 0.3.0 — Dec 24, 2026 (floating Ask + default layout + title-bar tints)

- **Floating Ask**: Ask moved from the launcher's docked box to a real
  floating Dockview panel (`src/agent/AskPanel.tsx`; the launcher mount
  and its CSS were removed, no dead code). Descriptors gain
  `floating?: boolean` (engine + sanitize); the binding floats such
  panels in every layout mode (an explicit Dock-all build excepted);
  the shell frame renders the floating Ask button while the panel is
  closed. Paste-to-attach now works anywhere in the panel, not only
  in the prompt input.
- **Default layout**: first load opens the Entries (Ledger) list +
  Ledger Chart + Monthly Expenses chart (`src/schema/chart-panels*`,
  new), docked, list active. The two chart panels joined the certified
  registry.
- **Title-bar tints**: the binding's tab component
  (`defaultTabComponent`) wraps the default tab and tints by panel
  category — predefined: none; MVC: light blue `#dbeafe`; direct:
  light green `#dcfce7` (`tabTintClassForPanel`, ask-core).
- **Category fix**: `categoryForPanelId` now classifies real direct
  panels (`view-direct-…` ids / the `direct-entity` panel key) as
  direct — they previously fell through to predefined (wrong Ask verb
  set; found by the tint work).
- **Ai stub default**: the reference host's `appsettings.json` commits
  `Ai:Provider = "stub"`, so Ask answers out of the box; no ApiKey
  value is ever committed.
- **Server identity** (fix, found on the live site): the shell now
  reads `GET /Account/Me` at startup and installs the MVC identity
  as claims (`issueServerToken`, claims `source: "server"` +
  `serverRole`): header + launcher show the real user, the DEMO
  sign-in hides while a server user is authenticated, panel
  edit/read-only gating follows the MVC role, the Ask role is the
  host role, and sign-out posts the host logout. Demo sign-in
  remains only where no MVC user is authenticated.

### 0.2.0 — Dec 24, 2026 (Ask layer + platform round)

- Ask layer: `POST /Agent/Ask` (Microsoft.Extensions.AI `IChatClient`,
  function calling over the agent contract), the designed system prompt
  built from contract + manifest, panel directives executed shell-side,
  the settings-driven confirmation gate, hands-free validation readout.
- Panel categories (predefined / mvc / direct) with category verb sets.
- Redux panel data cache (serve-from-state, per-entity invalidation,
  1,000-record default) and the per-panel processing indicator.
- Layout modes extended: tabbed / docked / stacked / overlay.
- **Library log** (`logSlice` + `libraryLog`): timestamped entries for
  panel opens/closes, manifest loads, cache invalidations, Ask
  dispatches, and every failure path; bounded ring buffer (500).
- **Manifest compatibility check** at startup with named parse problems
  and a launcher notice on degradation.
- **Standard error surface**: `PanelErrorState` in the panel bodies and
  the ViewPanel error boundary for unhandled exceptions (logged).
- **Diagnostics panel** (certified section): manifest status, entities
  loaded vs fallbacks, cache shape, the log with errors-only filter and
  Download/Copy export.
- **Sample host** (`samples/SampleHost`): one entity end-to-end.

### 0.1.0 — Dec 24, 2026 (manifest + forms round)

- `/Panels/Manifest` + the shell manifest client with built-in fallback
  entities; generic MVC master/edit panel bodies; the two-section
  launcher (certified + dynamic) with the Related block; related-entity
  create links and the in-form Related section; entities: contacts,
  businesses, users, periods.
