# PanelHost Library — boundary, inclusion, upgrade

**Library version: 0.7.4** (Dec 26, 2026 — capability-aware
Dockview actions, schema-mapped entity charts, filtered exports
through Ask, keyboard navigation, and delayed editable
dictation; 0.7.3 added Ask window isolation and chart value
fields; 0.7.2 improved panel interactions and Ask routing;
0.7.1 fixed a direct-entity hook-order bug; 0.7.0 was the
Dashboard Template's toolbar query option and saved panel
settings, integrated as the standard for the chart, entity, and
related panels, and Back moved onto the panel in every mode;
0.6.0 was the Single-mode
master-detail split, the Ask mobile fit, hide-everywhere
visibility, the toolbar Back button, and Bootstrap 5 menus;
0.5.1 was the saved-layout blank-page fix; 0.5.0 was the shell
visibility layer: Ask + every panel category shown/hidden at
runtime and at startup; 0.4.0 was the Single layout mode, the
Back button, and Close all panels; 0.3.1 was the Ask
open-panel context round; 0.3.0 was the floating Ask panel, the
default layout with schema chart panels, and title-bar tints;
0.2.0 was the Ask layer; 0.1.0 was the MVC panel host + manifest).
The version constant also lives in code:
`PANELHOST_LIBRARY_VERSION` in `src/agent/ask-core.ts`.

## Repository layout (Dec 24, 2026 — the ClientApp restructure)

The client is its own app project INSIDE the MVC project tree —
it no longer sits at the repository root:

```
react-view-template/
  ReactTemplate/
    ReactTemplate.sln          the solution (contains the one project)
    ReactTemplate.csproj       the MVC project (net8.0)
    Program.cs, Controllers/, Views/, wwwroot/, …
    ClientApp/                 the React client app (its own project)
      package.json, package-lock.json, vite.config.ts, index.html
      src/                     the shell (library half lives here)
      tests/                   the vitest/bun test suite
      scripts/                 the entity-test generator
  tests-ef/                    test-only EF verification (never shipped)
  samples/                     the tiny sample host
```

**Launching (two projects, two processes — development):**

```
cd ReactTemplate        && dotnet run            # MVC app on :5180
cd ReactTemplate/ClientApp && npm run dev        # Vite shell on :5173 (pinned, strictPort)
```

**Publishing (production):** `dotnet publish` on the MVC project
ONLY — the publish targets IN `ReactTemplate.csproj` run
`npm ci` + `npm run build` in ClientApp and include the built
(minified) output in the publish folder via `wwwroot`. There is
no separate manual client-build step, and plain `dotnet build` /
`dotnet run` never run npm. Paths in this document written as
`src/…` are relative to `ReactTemplate/ClientApp/`.

This document defines the **standalone library** built across the
Dec 24, 2026 work: panel logic, manifest handling, the entity/ER
machinery, and the Ask layer. The **React View Template is the
reference host** — it includes the library in-tree, and the library
must stay liftable into other hosts (above all the Dashboard-based
implementation) without surgery. The boundary rule: library files
never import host-specific code; everything host-specific arrives
through the seams listed under "What a host supplies".

**The product definition (Ojas, Dec 25, 2026).** The library has
THREE panel types: (1) the **predefined panel** — a built-in panel
with the full toolbar; (2) the **MVC form panel** — a panel the
host's MVC project declares in its panel manifest, with the simple
toolbar; and (3) the **dynamically loaded entity panel** — a
schema-driven panel over one entity, generated from the served
schema document, including the panels opened from related-record
buttons. Onto that interface the library carries the React
Dashboard Template's extra features — **more query capability**
(the toolbar query option, 0.7.0) and **saving the settings** (a
panel's query, filters, and chart settings persist with the panel,
0.7.0). The end goal: a library-based interface that can be
incorporated into ANY MVC application as a standard, tested
library.

## What is in the library

### Server half — `ReactTemplate/Agent/` + `ReactTemplate/Auth/` (C#, net8.0)

| File | Role |
|---|---|
| `AgentContract.cs` | The contract declaration: entities (from the panel manifest), fields, operations, write flags, per-entity updatable-by roles. The contract, the Ask tools, and the system prompt are ALL built from it. |
| `AgentDispatcher.cs` | The one execution path for contract operations (the Dashboard `IAskBridge` analog), over the host's repositories. |
| `AgentParams.cs` | JSON parameter reading for agent calls. |
| `AskSettings.cs` | `AiSettings` + `AskSettings` (the confirmation-gate settings) + `AskGate` (the pure gate decision). |
| `ContractTool.cs` | One contract operation as an `IChatClient` function tool, built from the declaration; write tools pass the gate first. |
| `DirectiveTool.cs` | A panel-directive tool: records a directive the shell executes in the browser. |
| `AskService.cs` | Prompt → function calling → dispatch/directives → summary; the designed system prompt, built from the contract + settings. |
| `StubChatClient.cs` | The scripted `IChatClient` test double (deterministic grammar; no live model needed). |
| `../Auth/PanelHostAuth.cs` | The auth startup call (`builder.AddPanelHostAuth()`): registers the sign-in mechanism for `Auth:Mode` (cookie default / windows Negotiate / none), installs the access gate (fallback policy: every endpoint requires sign-in), and SEEDS the library's two test users (supervisor + regular, each with a default panel set) — hosts write no seeding code. |
| `../Auth/EmployeeDirectory.cs` | The seeded employee store the sign-in identity maps to (name + role claims + the per-user default panel set). Production swap point: back `FindByAccount` with the host's real employee store. |
| `../Schema/` (Phase 3, Dec 24, 2026) | The schema pipeline: `EntitySchema.cs` (the entity-document model — fields carry type, required, and `hasDefault` for database-filled columns), `SchemaIntrospector.cs` (EF→entity-JSON: information_schema → document, pure builder), `SchemaStore.cs` (the served document + its config-driven paths), `EntityMapping.cs` (mapping overrides over the document; validation), `SchemaRefresh.cs` (structure-wins merge with flagged overrides), `SchemaStartup.cs` (the opt-in startup refresh, `Schema:RefreshOnStartup`, default off), `DirectEntityService.cs` (master-detail reads/writes against the document), `SchemaController.cs` (`/Schema/Entities`, `/Schema/Data/{key}`). |
| `../Support/PanelChangeHub.cs` (Phase 3) | The server→shell push: native WebSockets (no SignalR), notification-only (`{ entity, event }` in the manifest's changedEvent vocabulary). The EF repositories and the direct-entity service call `NotifyChanged` after a successful write; the endpoint is mapped in `Program.cs` at `/Panels/Events` behind the data-surface auth rule. |
| `../Support/ShellSettings.cs` (0.5.0) | The startup shell VISIBILITY settings, bound from the host's `Shell` configuration section: `ShowAsk` / `ShowPredefined` / `ShowMvcPanels` / `ShowDirectEntity` / `ShowCharts`, all defaulting to true. `Controllers/PanelsController.cs` serves them on the manifest document as its additive `shell` member (manifest version stays 1); the shell seeds its visibility state from it. Visibility only — never an authorization input. |
| `../Agent/RawSelect.cs` + `../Agent/AskImage.cs` + `../Agent/AskFile.cs` (Phase 3) | The Ask attachments: a raw SELECT prompt runs read-only on the PanelDb connection and returns a table (guard rejects writes/DDL/multi-statements; NO result cap); an image rides the prompt as IChatClient image content; an .xlsx/.docx is parsed server-side (ExcelDataReader / DocumentFormat.OpenXml) — content feeds the prompt as text, and an .xlsx with an import target maps rows onto an entity through the schema mapping and writes through the contract dispatcher under the gate. |
| `../Controllers/ExportController.cs` + `../Support/OpenXmlExport.cs` + `../Support/PdfReport.cs` (Phase 3) | Server-side downloads: entity full-set .xlsx/.docx, Ask-table exports, and chart reports (xlsx: report sheet with a native Excel chart + summary, plus the data sheet; pdf: QuestPDF report with the chart drawn as SVG + summary + full list; docx: summary + list). All rows, no cap. Chart-image reports represent a single categorical series; point, multi-series, and signed-value mappings export the filtered table instead of a misleading chart. |

Host-side adapters that are NOT library (they bind the library to
this host): `Controllers/AskController.cs`, `Controllers/AccountController.cs` (the test-user sign-in page — the production host replaces it at the swap point), the `AgentController`
extension, the `Program.cs` registrations, `appsettings.json`'s
`Ai`/`Ask`/`Shell` sections, and the repositories/view models the
dispatcher runs over.

### Shell half — `src/agent/`, parts of `src/panels/`, `src/store/`

| File | Role |
|---|---|
| `src/agent/ask-core.ts` | Pure Ask logic: settings shape (incl. the Surface visibility flag), the three panel categories + verb sets, panel-name addressing, the manifest-driven surface, the form field model + bulk operations, the validation readout parser, the gate mirror, and the title-bar tint mapping (`tabTintClassForPanel`). No React/DOM/store imports. |
| `src/agent/ask-panels.ts` | The browser executor for Ask directives: panel-handle registry, rendered-form field I/O, directive execution through the openers/facade. |
| `src/agent/ask-client.ts` | The `/Agent/Ask` HTTP client: discovery/settings cache, response application. |
| `src/agent/ask-voice.ts` | The Ask voice controls' logic: speakAnswer (ported from the Dashboard Ask panel) + dictation over the Web Speech APIs. |
| `src/agent/AskVoiceControls.tsx` | The mic + speaker buttons (presentational; the Ask panel owns the wiring). |
| `src/agent/AskPanel.tsx` (0.3.0) | The Ask PANEL body: Ask as a floating Dockview panel (see "Shell behaviors" below) — prompt form, reply log, held-update confirmations, paste/attach, voice. Moved out of the launcher's docked Ask box; the conversation logic is unchanged. |
| `src/panels/mvc-manifest.ts` | Manifest types, parser (with named problems), built-in fallback entities, the manifest cache, the compatibility status. |
| `src/panels/mvc-core.ts` | Generic panel machinery over the manifest: URLs, descriptors, panel ids, the changed bus, launcher sections + related entries, the related-entities structure. |
| `src/panels/mvc-bodies.tsx` | The generic master/edit Dockview bodies (fragment hosting, cache integration, Ask handle registration, processing overlay, the standard error state). |
| `src/panels/diagnostics-core.ts` + `src/panels/diagnostics.tsx` | The diagnostics summary/render (pure) and the Diagnostics panel body. |
| `src/panels/user-profile.ts` | The signed-in profile (`/Account/Me`): the employee's role + default panel set, and the launcher-section filtering by that set. |
| `src/panels/shell-visibility.ts` (0.5.0) | The shell VISIBILITY layer's pure rules + module mirror: the five categories (ask / predefined / mvc / direct / charts — charts carved out of predefined for its own toggle), the descriptor→category classification, the startup-config normalization (`shellVisibilityFromConfig`), the launcher-section filter, and the hide rule's close target sets. The layout slice holds the state; `store.ts` mirrors it here for the module-level open paths. |
| `src/store/panelDataSlice.ts` | The Redux fragment cache + per-panel loading flags. No record cap anywhere (Dec 24, 2026 correction — full result sets; rendering may page/stream, data is never truncated). |
| `src/store/logSlice.ts` + `src/store/log.ts` | The library log (bounded ring buffer in Redux) and its write bridge (`libraryLog`). |
| `src/store/refreshQueueSlice.ts` + `src/panels/refresh-queue.ts` (Phase 3) | The refresh queue: FIFO, concurrency cap 2, same-panel coalescing, per-panel status (`selectPanelStatus` / `panelStatusText`). Refreshes (reads) only — writes are never queued. |
| `src/panels/panel-events.ts` (Phase 3) | The shell's push client: native WebSocket to `/Panels/Events`; notifications publish onto the changed bus, whose subscribers enqueue refreshes through the queue. Reconnects on its own; the shell works without it. |
| `src/panels/ExportMenu.tsx` + `src/panels/export-client.ts` (Phase 3) | The download control: a small toolbar icon with a tooltip (never a large button) opening the format list; the client validates the returned file type and nonempty body before saving it. Table exports use the currently displayed columns and all rows matching active filters. Chart panels export a chart report only for mappings the server can represent; other mappings export the filtered table. |
| `src/schema/` (Phase 3) | The client schema modules: `entity-schema.ts` (document parser/cache), `entity-mapping.ts` (overrides + validation, mirroring the server), `schema-refresh.ts` (the merge), `schema-refresh-run.ts` (the shell-triggered refresh task), `er-diagram-core.ts` + `er-diagram.tsx` (the Entity Diagram panel), `direct-entity-core.ts` + `direct-entity.tsx` (the direct entity panel), `related-entities.ts`, `charts.ts` + `chart-view.tsx` (dependency-free SVG charts), `schema-openers.ts`. The canonical document + mapping ship as `src/schema/entity-schema.json` / `entity-mapping.json`, mirroring `ReactTemplate/Schema/`. |
| `src/schema/chart-panels-core.ts` + `src/schema/chart-panels.tsx` (0.3.0) | The schema CHART panels: monthly-sum aggregation (pure) and the full-toolbar chart panel body (chart type / filter / queued refresh / chart-report export). Two are registered — the Ledger Chart (entry forecast + adjustment by month) and Monthly Expenses (paymentRecord amount by month paid) — and both open in the default layout. |

Host-side shell code that is NOT library: the launcher component
itself (it hosts the library's sections), the Dockview
binding, the layout slice (the library's modes extend its
`LayoutMode` type — see the delivery notes), and the predefined
panel bodies.

### Shell behaviors (0.3.0, Dec 24, 2026)

- **Floating Ask.** Ask is a real Dockview panel, not a
  launcher block: a descriptor with `floating: true`
  (`ViewPanelDescriptor.floating`, preserved by the layout
  sanitize/restore) opens as a floating group in every layout
  mode — movable, resizable, maximize/restore through the
  framework — and stays open while the user works. The shell
  frame renders a floating "Ask" button (lower right) while
  the panel is closed; the panel is NOT in the launcher
  registry — the button is its one entry point (the React
  Dashboard Template's arrangement). An explicit Dock-all
  build docks it like everything else; the Ask Surface
  visibility flag still governs (hidden ⇒ no button, no panel
  content).
- **Default layout.** On first load with no saved layout the
  shell opens the list panel and the chart panels with their
  full toolbars: the Entries (Ledger) list plus the Ledger
  Chart and the Monthly Expenses chart, docked, the list
  active (`STARTUP_CONFIG` in the layout slice). A saved
  layout still wins; Reset layout restores this config.
- **Title-bar colors by panel type (light shades).** The
  binding's tab component tints each panel's tab by category
  (`tabTintClassForPanel` in ask-core, shades in shell.css):
  predefined panels keep the standard title bar; MVC-based
  panels tint light blue (`#dbeafe`); direct entity panels
  tint light green (`#dcfce7`).
- **Server identity.** When the MVC host has authenticated the
  user, the shell reads the identity from `GET /Account/Me` at
  startup and installs it as claims (`issueServerToken` in
  auth/claims.ts — the host-token swap the claims module always
  prescribed): the header band and the launcher show the real
  signed-in user, the client-side DEMO sign-in is hidden, and
  every role gate follows the MVC role (supervisor → the
  template's admin: editing + approve; regular → read-only).
  The Ask prompt role follows the same identity (the host role
  string, the gate's vocabulary). Sign-out ends the host
  session (`signOutOfServer`, user-profile.ts). The demo
  sign-in remains available only where no MVC user is
  authenticated — the standalone shell and local/dev.

### Shell behaviors (0.4.0, Dec 25, 2026)

- **Single layout mode.** A fifth presentation mode beside
  Tabbed / Docked / Stacked / Overlay (`LayoutMode` gains
  `"single"`): exactly ONE docked panel open at a time. Any
  open — a launcher click, an Ask open directive, any
  programmatic open through the facade — closes the currently
  open docked panel first (through the facade's one close
  path, dirty guard included; a refused close holds the open)
  and then opens the new one; opening the panel that is
  already open just focuses it. Floating panels are exempt:
  the Ask panel is never closed by a panel switch, and opening
  it closes nothing. Switching INTO Single collapses the
  layout to the active panel and PARKS the rest of the docked
  set in the layout slice (`parkedPanels`, persisted with the
  layout); switching back restores the parked set merged with
  whatever the detour opened — a Single detour never destroys
  another mode's panel set. On first load the default layout
  applies as usual and collapses to its primary panel (the
  Entries list). Like every mode, Single is the saved
  (persisted) mode; the mobile presentation override still
  applies (a narrow viewport presents tabbed).
- **Back button.** The launcher carries a Back button above
  the Layout menu. The layout slice keeps a navigation
  history (`panelHistory`, capped at 20) of the docked panels
  the user has OPENED — the binding records an entry on every
  docked add; a focus is not an opening. Back goes to the
  previous distinct panel: focused when it is still open,
  reopened from its stored descriptor when a Single-mode
  switch or a close took it away (the reopen follows the
  current mode's open rules). Taking Back trims the history
  to the target, so repeated Backs walk backwards instead of
  toggling. With nowhere to go back to, the button renders
  disabled. Reset layout clears the history.
- **Close all panels.** The layout menu's Close all panels
  item runs the facade's `closeAllDockedPanels`: every DOCKED
  panel closes through the one close path, in open order;
  floating panels (the Ask panel) are NOT closed — they are
  not part of the docked layout it clears. Works in every
  mode.

### Shell behaviors (0.5.0, Dec 25, 2026)

- **Shell visibility (Ask + panel categories), at runtime and
  at startup.** The shell's five surfaces — **Ask**, the
  **predefined** panels, the **MVC** panels, the **direct
  entity** panels, and the **chart** panels (their own toggle,
  carved out of predefined) — can each be shown or hidden two
  ways. AT STARTUP, the host's `Shell` configuration section
  (`ShellSettings`: `ShowAsk` / `ShowPredefined` /
  `ShowMvcPanels` / `ShowDirectEntity` / `ShowCharts`, all
  defaulting to true) sets the initial visibility; the server
  serves it on the manifest document as the additive `shell`
  member (the manifest version stays 1; a member only an
  explicit false can hide through, and a missing member means
  all shown), and the launcher seeds it into the layout
  slice's visibility state when the manifest lands. AT
  RUNTIME, the layout menu carries one small checkbox per
  category ("Show: …"): toggling overrides the startup value
  live and persists per user with the layout (redux-persist,
  the layout slice), and from the first toggle on, the
  startup seed no longer applies — the same "config until
  the user changes it" rule the layout itself follows. The
  checkboxes are not navigation picks: the menu stays open
  across flips, and a toggle never touches the persisted
  layout envelope or the arrangement — **no flicker**, by
  construction; the only envelope changes a hide produces
  are the closes themselves, through the normal close path.
- **Hide semantics.** Hiding a category removes its launcher
  entries and closes its currently open panels through the
  facade's one close path (the unsaved-edits guard applies
  exactly as for a manual close). Hiding Ask closes the
  floating panel, removes the floating Ask button, and makes
  Ask's directives no-ops. Hiding Direct Entity leaves the
  Entity Diagram panel itself in place; its direct-panel
  open action is disabled (and the openers refuse the open).
  Every open path respects the state — the launcher entries,
  the typed openers, the schema openers, the ER diagram, and
  the Ask executor (whose refused opens answer with a
  plain-words outcome, never a false "Opened …"). Showing a
  category restores its launcher entries; panels that were
  open are NOT auto-reopened.
- **Visibility is not authorization.** This layer decides
  only what the shell shows and offers to open. The seeded
  per-user panel sets (`PanelHostAuth`, served via
  `/Account/Me`) remain the authority for what a user MAY
  open: a panel outside the user's set stays unopenable
  however the toggles stand, and hiding a category changes
  nothing about sign-in, roles, or the Ask confirmation
  gate.

### Shell behaviors (0.6.0, Dec 25, 2026)

- **Single mode is a master-detail split.** The launcher
  placement gains the mode-aware rule
  (`launcherPlacementInMode`, read by the shell frame through
  `selectLauncherPlacementInMode`): in Single mode the
  launcher list stays on screen as the left column and the
  one open panel renders to its right — the master half never
  steps aside behind the toggle while a panel is open. Every
  other mode keeps the open-count rule (nothing open → the
  column; anything open → the toggle + overlay drawer). On a
  mobile viewport the effective mode is tabbed, so the split
  never presents there: the launcher opens as the overlay
  drawer and the open panel keeps the full width — the
  standard Material/Fluent responsive pattern. The split is
  presentational only: the one-panel rule, parking, and
  history are unchanged from 0.4.0. (A resizable sash for this
  split, on react-resizable-panels, is the scheduled 0.6.1
  follow-on — see DELIVERY-single-mode-split.md.)
- **Back in the panel toolbar (Single mode).** The docked
  panel's header-action slot (the binding's
  PanelHeaderActions, beside maximize/close) carries a Back
  button in Single mode — the launcher's Back is no longer
  the only seat. It drives the SAME persisted history with
  the same composition (trim to the target, focus when open,
  reopen when taken away) and the same disabled semantics
  ("No panel to go back to"). Floating groups (the Ask
  panel) and every other mode render the framework pair
  alone.
- **Hide means hide everywhere.** The 0.5.0 visibility
  filter now also covers the launcher's remaining list
  surfaces: the Open panels list renders through
  `filterOpenEntriesByVisibility` (a panel restored from a
  saved layout can be open while its category is hidden —
  it no longer appears in the left list either), and the
  MVC Related block renders only while MVC is shown (its
  entries open MVC masters and create forms). Sections and
  schema-relations entries were already filtered in 0.5.0.
- **Ask fits a phone.** A floating group the shell opens
  fresh (the Ask panel, the overlay mode's windows) is FIT
  into the measured surface area before it is placed (the
  engine's `fitFloatingGeometry`): an oversized request
  shrinks to the area less a 12px margin and lands fully on
  screen — on a phone the Ask panel is the screen's width
  less the margins, with every control reachable; on a
  desktop the usual 760×500 request is untouched. Inside the
  panel, the prompt form wraps, so the input and the
  Ask/Attach/voice controls are never clipped. Restore and
  maximize geometry keep the older clamp rules (exact size,
  position pulled in) — the fit governs fresh placement only.
- **The shell's menus are Bootstrap 5.** Bootstrap 5 was
  already the shell's base CSS layer and a package
  dependency; 0.6.0 puts its JS bundle (imported in
  `main.tsx`) and its dropdown/list markup under the shell
  chrome: the launcher's Layout menu is a Bootstrap dropdown
  (dropup; `data-bs-auto-close="outside"` keeps it open
  across visibility-checkbox flips; Bootstrap's show/hide
  events mirror into the lifted menu state the binding's
  Escape rule reads), the launcher's Related / Schema
  relations / Open panels lists are Bootstrap list groups,
  and the panels' ExportMenu is a Bootstrap dropdown
  (end-aligned). No react-bootstrap — plain classes + the
  bundle, per the adoption note in
  DELIVERY-single-mode-split.md. Custom menu/list CSS the
  markup made redundant was removed from shell.css.

### Shell behaviors (0.7.0, Dec 25, 2026)

- **The toolbar query option (the Dashboard Template's chart
  panel, integrated as the standard).** The predefined chart
  panels, the direct entity panels, and the related panels
  (the direct entity body opened from related-record buttons)
  carry the Dashboard Template's per-panel query builder in
  their toolbars: a "Query (n)" toggle opens condition rows
  over the entity's declared fields — field, comparison
  (contains / is exactly / starts with / does not contain /
  is empty / is not empty), value — combined with AND and
  with the toolbar's text filter; "+ Add condition" (cap 8),
  Remove per row, and "Clear query" complete the builder.
  The list AND the chart render from the filtered rows, so
  the two views can never disagree. The implementation is
  the dashboard code ported, not paralleled
  (`src/schema/query-conditions.ts` from
  @ojaskulkarni/dashboard-ui 0.8.6's `applyQueryConditions`;
  `src/schema/QueryConditionsEditor.tsx` from its
  QueryBuilderFields) — DELIVERY-panel-list-filters.md states
  file by file what was integrated, what was adapted, and
  what was deliberately not ported and why. The chart panels
  also gain the dashboard's list↔chart relationship: a
  List/Chart toggle beside the chart, and legend groups as
  buttons that bring up the list filtered to that group
  ("show all" clears it). MVC panels are out of this round's
  scope (see the delivery note).
- **Panel settings are saved with the panel.** A schema
  panel's chosen query (text filter + conditions), its
  List/Chart view, and its chart settings (chart type; the
  entity panel's group field; the chart panel's group lens)
  persist in the layout slice's per-panel settings map
  (`src/schema/panel-settings.ts`; the slice's
  `panelSettingsChanged` / `selectPanelSettings`), keyed by
  the panel descriptor's id. The layout slice is the
  persisted slice, so the settings ride the same
  save/restore path as the arrangement: close and reopen a
  panel, or reload the app, and the panel comes back as it
  was left. A panel that was never tuned lands on its body's
  own defaults (chart panels open on the chart, entity
  panels on the list). Reset layout clears the saved
  settings with the arrangement. Not saved, deliberately:
  the query editor's open state and the entity form's
  values — interaction state, not settings.
- **Back is on the panel, in every mode.** The 0.6.0 rule
  (Back in the panel header, Single mode only) and the
  launcher drawer's Back (0.4.0) are both superseded: Back
  now renders in the panel header actions wherever the
  panel sits in a docked (grid) group — every layout mode —
  and the launcher carries no Back at all. One Back, on the
  panel. The persisted history, its composition (trim to
  the target, focus when open, reopen when taken away), and
  the disabled semantics ("No panel to go back to") are
  unchanged; floating and popout groups (the Ask panel)
  have no panel header history and render no Back.

### Shell behaviors (0.7.4, Dec 26, 2026)

- The Dockview header keeps Back / maximize / close visible and
  groups supported dock, undock, query, refresh, and Excel actions
  behind a compact accessible menu. Actions use the active panel's
  registered body callback; unsupported actions are omitted, and
  Ask remains a separate floating utility.
- Ctrl+Tab and Ctrl+Shift+Tab cycle the workspace through Dockview's
  activation API, excluding Ask and pausing in inputs, editors, and
  other controls. The Layout dropup supports arrows, Home/End, Enter,
  Escape, focus return, and viewport-fit sizing.
- Direct-entity charts map schema fields to category, optional series,
  numeric measure (or row count), and numeric scatter axes. The
  mappings live in the existing per-panel settings map; old settings
  default safely and Reset layout clears the map.
- Schema rows are cached across chart, direct-entity, and Entity
  Diagram views by entity/master identity. The diagram's selected
  entity view reuses its direct panel's filter and chart settings.
- A forced refresh that overlaps an active shared-row request waits
  for a follow-up fetch; all open panels subscribe to the shared result.
- Point, multi-series, and signed-value chart exports omit the unsupported
  chart image and contain the filtered table data instead. A pie chart
  with negative values explains that a signed-value chart type is required.
- Ask recognizes current-panel table exports. Excel, Word, and PDF
  contain all rows matching the active filters and the displayed data
  columns (not a page); a "ready" response follows a successful file
  generation only. The client rejects login/error pages and empty or
  wrong-format responses. Negated export instructions do not start a
  download; pending dictation waits until an active Ask action completes.
- Dictation deduplicates final results and waits 1.2 seconds after
  speech ends. The recognized request remains visible; editing or
  cancelling prevents automatic submission. The shell also shows a
  processing indicator before React mounts and while saved state loads.
- Vite's CJS/ESM interop unwraps redux-persist's `autoMergeLevel2`
  export, so rehydration receives a callable reconciler and the startup
  loading screen settles into the shell.
- No manifest, server, host-configuration, or dependency changes.
  MVC master search and MVC edit submit/confirmation/validation paths
  remain unchanged.

## What a host supplies

1. **Configuration** — the `Ai` section (`Provider`/`Endpoint`/
   `Model`/`ApiKey`), the `Ask` section
   (`RequireConfirmationForUpdates`, `ConfirmerRole`,
   `SaveConfirmationDialog`, `Surface`), the `Shell` section
   (`ShowAsk`, `ShowPredefined`, `ShowMvcPanels`,
   `ShowDirectEntity`, `ShowCharts` — the startup shell
   visibility, 0.5.0; omitting it shows everything), and the `Auth` section
   (`Mode`: cookie/windows/none) in the host's configuration.
   The reference host commits `Ai:Provider = "stub"` as its
   default, so Ask answers through the scripted demo client
   out of the box; a real provider is a configuration change
   (`Endpoint` + `Model`, + `ApiKey`) — an ApiKey value is
   NEVER committed to the repo, it arrives through the host's
   secret channels only;
   plus the ONE library startup call
   `builder.AddPanelHostAuth()` in `Program.cs`, which seeds
   the library's test user — a production host additionally
   supplies its real employee store behind
   `EmployeeDirectory.FindByAccount`.
2. **Contract endpoints** — `GET /Panels/Manifest`,
   `GET /Agent/Contract`, `POST /Agent/Dispatch`,
   `POST + GET /Agent/Ask` (the library's controllers pattern;
   a host with its own routing mounts the same shapes).
3. **Repositories / data layer** — the dispatcher's constructor
   takes the host's per-entity repositories (search/get/add/
   update/delete) and its form view models (validation). The
   reference implementation is EF Core over the host's
   configured connection string (`GetConnectionString("PanelDb")`
   — the value lives in the host's configuration only, never in
   the repo), repositories behind the same interfaces
   (`Data/PanelDbContext.cs` + `Services/EfRepositories.cs`).
   There is no in-memory runtime fallback.
4. **The manifest declaration** — the host MVC project's
   `PanelManifest` (entities, URLs, relations).
5. **A launcher hook** — a place in the host's navigation for the
   two launcher sections (certified + dynamic) and the Related
   block; a floating Ask button in the shell frame (the Ask
   panel's entry point — see "Shell behaviors"); and the Redux
   store registration of `panelDataSlice` and `logSlice` (one
   line each in the host's root reducer) plus the one-line
   `registerLogDispatch` call.
6. **CSS** — the shell styles for fragments, the processing
   overlay, the Ask panel + floating button, and the tab tints
   (in the reference host: `src/styles/mvc-contacts.css` + the
   marked blocks in `src/styles/shell.css`).

## Add a feature to the library

1. Put the new code in the library files above (a new file in the
   same folders if it is a new concern); keep it free of
   host imports — host facts arrive through the seams.
2. If the feature needs a new host seam, add it to "What a host
   supplies" here AND to the reference host in the same change.
3. Add a use case to `USE-CASES-ask-panels.md` (the blank
   template at its top) and tests written from it; no scenario
   without a test. For a new ENTITY: its test cases are
   generated, not hand-written — add the entity definition,
   then run `bun scripts/generate-entity-tests.ts` (the
   generated file's freshness check fails until every entity
   has its generated tests).
4. Bump the library version (here + `PANELHOST_LIBRARY_VERSION`)
   and note the feature in the phase's delivery note, with the
   per-file status markers (new / existing-extended /
   existing-unchanged) and the Copilot reintegration inventory
   updated.

## Packaging rule — node_modules NEVER ships

**No deployment artifact or delivered package ever includes
`node_modules`** (the PayLedger artifact-quota lesson, Dec 24,
2026). The shell is delivered as source + a built `dist/`; the
consumer runs `npm install` (or `bun install`) on their side.
Any packaging script, CI artifact, or zip that finds itself
carrying `node_modules` is wrong — exclude it explicitly and
verify the artifact's contents before publishing.

## Hosting arrangements — two first-class shapes

1. **Separate shell (development arrangement).** The React
   shell runs on its own dev server (Vite, :5173) and fetches
   fragments cross-origin from the MVC app (:5180) under the
   dev CORS policy. `VITE_MVC_BASE_URL` names the MVC origin;
   unset, the dev server defaults to `http://localhost:5180`.
   This is the reference host's working arrangement.
2. **In-MVC hosting (same-origin, THE production deployment
   arrangement).** The MVC project deploys the React app — not
   the other way around: build the shell (`npm run build`),
   copy `dist/` into the MVC project's `wwwroot/`, and publish
   the MVC project ONCE; the single publish carries both. A
   production build defaults to same-origin when
   `VITE_MVC_BASE_URL` is unset (setting it to the app's own
   origin, or empty for relative URLs, at shell build time
   remains supported and equivalent); drop the dev CORS policy
   (same-origin needs none); the antiforgery cookie flows
   without cross-origin credential handling. The manifest
   spec's same-origin arrangement is this one.

Both arrangements run the identical library code — only the
base URL and the CORS policy differ. The base-URL default is
build-dependent on purpose (Dec 24, 2026 fix): the dev-server
default (`http://localhost:5180`) must never leak into a
production bundle, where it would point every visitor's
browser at the visitor's own machine.

## Include the library in an existing project

1. Copy the server half (`ReactTemplate/Agent/`) into the host's
   web project (net8.0; add the `Microsoft.Extensions.AI` +
   `Microsoft.Extensions.AI.OpenAI` package references, 10.3.0).
2. Copy the shell half (the files in the table) into the host's
   client tree; register `panelDataSlice` in the host's store.
3. Supply the host seams: configuration sections, the manifest
   declaration for the host's entities, the dispatcher
   registrations over the host's repositories, the controllers
   (adapted to the host's routing), and the launcher hook.
4. Run the library's test files against the host's tree; then the
   host's own suite.

## Create a NEW project from this library

1. Scaffold a net8.0 ASP.NET Core MVC project and a Vite + React
   + Redux Toolkit shell (the reference host's `package.json`
   dependency set is the known-good one: dockview 8.11.1,
   @reduxjs/toolkit 2.x, react 19).
2. Copy BOTH library halves in (steps 1–2 of "Include").
3. Write the new project's `PanelManifest` for its entities and
   one MVC form pair per entity (the Contacts pattern: master +
   edit controllers, dual-mode actions, in-memory or real
   repository).
4. Register the repositories + dispatcher + Ask services in
   `Program.cs` (the reference host's block is copyable as-is),
   add the `Ai`/`Ask` configuration sections (empty `Ai` = the
   not-configured answer; `Ai:Provider = "stub"` for the demo).
5. Mount the launcher sections + Ask box in the new shell's
   navigation; include the library CSS.
6. Verify: build both halves, run the library tests, curl the
   manifest + contract + Ask (stub) endpoints, click through one
   create flow.
7. Deploy the production arrangement: build the shell, copy
   `dist/` into the MVC project's `wwwroot/` (the production
   build defaults to same-origin; `VITE_MVC_BASE_URL` may
   still name the app's own origin, or empty, explicitly),
   remove the dev CORS policy, and publish
   the MVC project once — it carries the React app with it.
   The delivered artifact contains no `node_modules`
   (packaging rule, above).

## Upgrade the reference project when the library changes

1. Diff the library files (the tables above) between the old and
   new library versions; host files change ONLY where a seam
   changed (a new configuration key, a new supplied item).
2. Copy the changed library files over the reference host's
   copies, file by file; never overwrite a host adapter
   (`Program.cs`, controllers, launcher) wholesale — merge the
   seam changes into it.
3. Apply any configuration additions to `appsettings.json` (new
   keys ship with defaults that preserve current behavior).
4. Run the full suite (`npm test`), coverage (`npm run test:coverage`),
   `npm run build`, `npm run lint`, `dotnet build`, and the delivery
   note's curl checks.
5. Update the version constant and this file's version line.
6. For the production (in-MVC) deployment, rebuild the shell
   and re-copy `dist/` into `wwwroot/` as part of the same
   upgrade, then publish the MVC project once; the deploy
   artifact still excludes `node_modules`.

## Deliberate non-features

- **No undo.** Layout history in this library means only that
  panels can be closed and reopened (restored from the persisted
  envelope). No action-undo exists or is planned (Ojas,
  Dec 24, 2026).
- **No runtime external API calls** for entity data: schemas are
  read at coding time and generated into real code (see
  DELIVERY-schema-forms.md).
