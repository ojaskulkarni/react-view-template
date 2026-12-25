# DELIVERY — Panel list + toolbar query option + saved settings + Back on the panel (Dec 25, 2026)

Ojas's direction, Dec 25, 2026, in four parts: (1) "make sure
the panels have list and filters, like the
react-dashboard-template" — clarified the same day to mean
specifically the dashboard chart panel's **toolbar query
option** (select query + its filters) with the **list
available alongside the panel**, REQUIRED on the predefined
chart panels, the entity chart panels, and the related
panels; MVC panels explicitly out of scope. (2) The
dashboard chart panel's **code is to be integrated as the
standard** implementation, not paralleled. (3) **Back belongs
on the panel** where applicable, not in the layout — in every
mode, and the launcher's Back goes away. (4) The library's
definition — three panel types (predefined, MVC form,
dynamically loaded entity), a standard tested library for any
MVC app — with the dashboard's extra features carried in:
**more query capability** and **saving the settings** (a
panel's chosen query, filter values, and chart settings are
saved with the panel and restored on reload/reopen).
PanelHost library **0.6.0 → 0.7.0**
(`PANELHOST_LIBRARY_VERSION`, LIBRARY.md,
LIBRARY-CHANGELOG.md updated). Client-only round — no server
changes; the tree stays net8.0 + RollForward LatestMajor.
`AccountController.cs` was not touched. **Staging only — no
PC delivery, no commit, no push in this round.**

## Audit — dashboard template feature → RVT before → RVT after

The reference is the React Dashboard Template
(@ojaskulkarni/dashboard-ui 0.8.6): a panel carries a declared
query (its querySpec); the user opens the query builder from
the panel's own controls ("Edit query" in the panel header)
and edits CONDITIONS over the entity's declared fields — each
condition is a field (picked from the entity's declared field
list), a comparison, and a value; conditions combine with
AND; the panel's list and chart both render from the rows
that survive; a live count says how many records match; the
spec is saved with the panel in the layout.

### Predefined chart panels (Ledger Chart, Monthly Expenses)

| Dashboard feature | RVT before (0.6.0) | RVT after (0.7.0) |
|---|---|---|
| Toolbar query option (query builder over declared fields) | Text filter only; no structured conditions | **Query option in the toolbar** (QueryConditionsEditor): condition rows over the entity's declared fields, dashboard ops/labels, AND with the text filter, cap 8, Clear query |
| List alongside the chart | Chart only — no list view | **List/Chart toggle** (opens on Chart, as before); the list is the rows table over the query-filtered set |
| Chart group → list | Legend was display-only | **Legend groups are buttons**: a month brings up the list filtered to that group, with an "in group … (show all)" chip |
| Live result count | "N of M rows · K months" | Kept; the list view shows its own count incl. the group lens |
| Export | Chart report over the text-filtered set | Chart report over the **query-filtered** set (chart, list, and report derive from one set). Divergence from the dashboard, deliberate: the dashboard exports the group-filtered shown set; RVT's report keeps the query-filtered set and treats the group as a list lens |
| Saved query/settings | Nothing saved | **Saved with the panel** (see "Saved settings" below): text filter, conditions, view, chart type, group lens |

### Entity chart panels (direct entity panels + their chart view)

| Dashboard feature | RVT before (0.6.0) | RVT after (0.7.0) |
|---|---|---|
| Toolbar query option | None — no text filter, no conditions | **Text filter ("Filter rows…") + the query option**, same editor and rules as the chart panels |
| List alongside | List/Chart toggle existed; list unfiltered | List AND chart both render from the **query-filtered rows** ("N of M rows" count; "No records match this query." empty state) |
| Chart over the query result | Chart over all rows | Chart (grouped counts / point series) over the filtered rows; the chart-report export's rows are filtered too (list-view xlsx/docx keep the standing server full-set semantics) |
| Saved query/settings | Nothing saved | **Saved with the panel**: text filter, conditions, view, chart type, chart group field |

### Related panels (opened from related-record buttons)

Related panels are the direct entity body opened through
`openSchemaEntity` (schema-openers.ts), so every row above
applies to them unchanged — they carry the text filter, the
query option, the filtered list/chart, and their own saved
settings (keyed by their own descriptor id, so a related
panel for a different master keeps its own settings). Their
destinations that are MVC masters are out of scope, per the
scope ruling — the MVC panels below.

### MVC panels — out of scope (his ruling)

MVC panels keep exactly what they had (their simple toolbar
and search box). The query option was NOT added there: it did
not fall out of shared toolbar code — the schema panels'
toolbar is body-rendered, the MVC bodies have their own — so
per the round's scope it is left out and recorded here, not
silently skipped.

### Back placement (all panels)

| Before (0.6.0) | After (0.7.0) |
|---|---|
| Back in the panel header actions, **Single mode only**; a second Back at the bottom of the Panels launcher drawer (0.4.0) | **Back on the panel in every mode** where the panel sits in a docked (grid) group — the pure rule `panelHeaderBackApplies(locationType)` takes no mode argument; **the launcher Back is removed** — one Back, on the panel. Same persisted history, same composition, same "No panel to go back to" disabled semantics. Floating/popout groups (the Ask panel) have no applicable panel header history and render no Back — noted here rather than forced, per the round's instruction |

## Integration statement — what was ported from the dashboard template

Per the standing plan, the dashboard chart panel is the
standard implementation; this round integrated its code
rather than writing a parallel one:

| Dashboard module | Integrated as | Adaptation |
|---|---|---|
| `library/src/helpers.ts` — `applyQueryConditions`, the QueryCondition shape, operator vocabulary + labels, the active-condition rule, AND semantics, the 8-condition cap | `src/schema/query-conditions.ts` (NEW) | One seam: the dashboard evaluates rows shaped `{ values: Record<string,string> }`; schema rows ARE the field-keyed records, so the port reads `row[field]` directly and stringifies. Case-insensitivity, missing-field-reads-blank, and the half-built-condition rule are the dashboard's, unchanged |
| `QueryBuilderFields` (the panel query builder UI) | `src/schema/QueryConditionsEditor.tsx` (NEW) | Bootstrap 5 markup; field list from the panel's schema entity instead of the dashboard's service model; controlled open state (props, hook-free) so tests can drive every handler off the element tree |
| The saved querySpec (persisted with the dashboard's layout) | `src/schema/panel-settings.ts` (NEW) + the layout slice's `panelSettings` map | The dashboard persists its spec in its configuration/layout data; RVT's persisted home is the layout slice, so the settings live there, keyed by descriptor id (see "Saved settings") |
| QueryResultPanel's list↔chart relationship (describe line + count, group chip, legend click → filtered list) | `src/schema/chart-panels.tsx` + `filterRowsByMonth` in `chart-panels-core.ts` + the optional `onSegmentSelect` on `chart-view.tsx` | ChartView's legend rows become buttons only when a consumer passes the handler; every other ChartView consumer is unchanged |

Deliberately NOT ported, with reasons:

- **Entity picker** — a dashboard panel's spec names its
  entity; an RVT panel's entity is fixed by its descriptor
  (the panel IS that entity's panel). Nothing to pick.
- **Created-date condition** ("Created: Today / 7 days ago…")
  — the schema document declares no created field to
  condition on; inventing one would be a false affordance.
- **Named saved views** — the dashboard's Save asks a name
  and writes a SavedView into its configuration data.
  PanelHost has no configuration store to write one into.
  What RVT saves instead is the panel's own current query +
  settings (below) — the restore behavior without the named
  library of views. Flagged as a decision, not a gap
  discovered later: if named views are wanted, they need a
  store decision first.
- **Relationship pull-in** (the spec's `related` select) —
  RVT's Related buttons / schema openers already open the
  related entity as its own panel; that job is done by the
  panel system, not by the query.
- **Recharts** — the dashboard charts on Recharts; the
  standing no-new-dependencies rule holds, and ChartView
  (the shell's dependency-free SVG) is the deliberate
  implementation. This is the one place the round knowingly
  keeps a parallel implementation, for that stated reason.
- **The dashboard's global layout filter** — a shell-level
  concern, not the panel toolbar query option this round was
  scoped to; not ported.

## What was built

### 1. The query option (chart panels, entity panels, related panels)

As the audit table states: `query-conditions.ts` (the ported
rules + the toolbar pipeline `applyPanelQuery` — text filter
first, then conditions, AND across both) and
`QueryConditionsEditor.tsx` (the "Query (n)" toggle, condition
rows with the dashboard's op labels, the value input hidden
for the empty checks, "+ Add condition", Remove, "Clear
query"). Both schema bodies derive their list AND their chart
from the one filtered set, so the views cannot disagree.

### 2. Saved settings (the dashboard's saved spec, in RVT's state model)

- `src/schema/panel-settings.ts` (NEW): the `PanelSettings`
  shape — `filterText`, `conditions`, `view` (nullable by
  design: "never picked" must be representable, because the
  chart panels land on Chart and the entity panels on List),
  `chartType`, `chartField`, `monthFilter` — plus
  `sanitizePanelSettings` (the trust boundary for persisted
  payloads: field-by-field fallback, conditions validated
  against the op vocabulary and capped), `mergePanelSettings`,
  and `panelSettingsView` (saved view wins; unpicked falls
  back to the body's landing default).
- The layout slice gains `panelSettings: Record<string,
  PanelSettings>`, keyed by **descriptor id**, with
  `panelSettingsChanged` (sanitize-on-write; touches nothing
  but the one entry — the envelope is reference-identical
  after a write, so saving settings can never flicker the
  layout) and `selectPanelSettings` (defaults for an unsaved
  panel; defensive against a state that predates the field).
  The layout slice is the slice redux-persist persists, so
  the settings ride the exact save/restore path as the
  arrangement, the history, and the visibility — **no new
  store, no persist change**, and payloads saved by older
  builds rehydrate safely (autoMergeLevel2 fills the new
  field from the initial state; the map defaults to empty).
  This is the minimal extension of the panel state model the
  round needed, stated plainly: one new field on the layout
  slice.
- Both bodies read through the selector and write through
  the action on every toolbar change; no saved setting is
  body-local state any more (pinned structurally by tests).
- **Reset layout clears the saved settings** with the
  arrangement — a reset is a fresh start and the startup
  panels come back with default toolbars. Not saved,
  deliberately: the query editor's open state and the entity
  form's values (interaction state, not settings).

### 3. Back on the panel

As the audit table states: the pure rule
`panelHeaderBackApplies` in `src/panels/engine.ts` (true only
for a docked/grid group; it takes NO mode argument, by
design), the binding's `PanelHeaderActions` renders Back
through it with the Single-mode gate removed, and the
launcher's Back button, its `goBack`, and its back-target
reads are deleted. History itself — composition, persistence,
disabled semantics — is untouched; two stale tests were
updated to the new placement (the single-mode split's mobile
test now asserts the Back TARGET survives tabbed
presentation, which is the history property it always meant
to pin).

### 4. LIBRARY.md — the product definition

LIBRARY.md's opening now states the definition plainly (it
did not before): the THREE panel types — (1) predefined,
(2) MVC form, (3) dynamically loaded entity — the dashboard
features carried into the interface (more query capability,
saving the settings), and the end goal: a library-based
interface incorporable into ANY MVC application as a
standard, tested library. Plus a "Shell behaviors (0.7.0)"
section covering this round.

## Schema-driven mapping — verification (his design requirement, Dec 25, 2026, 2:00 PM ET)

The model he stated: the schema is given in a ONE-TIME LOAD;
there must be a PROCESS TO REFRESH the schema and the MVC
actions; once the schema is given, the framework maps the
WHOLE chart layout and lookup logic AUTOMATICALLY from it,
using the standard tested framework code. Verified against
the current code:

**One-time loads — as designed.**
- *Entity schema (client):* `entity-schema.json` is imported
  by `src/schema/entity-schema.ts` and bundled with the shell
  — parsed once, module-cached (`getEntitySchema`). One-time
  at shell load.
- *Panel manifest (client):* fetched ONCE from
  `GET /Panels/Manifest` at first use and module-cached
  (`loadMvcManifest` in `src/panels/mvc-manifest.ts`); the
  fallback entities keep the shell working if the fetch
  fails.
- *Server:* `SchemaStore` serves the stored entity document
  (`GET /Schema/Entities`); the manifest is served from the
  host's `PanelManifest.cs` declaration.

**Refresh — the requirement as clarified (Dec 25, 2026,
2:02 PM ET): ON DEMAND, ONE TIME, WHEN A NEW BUILD IS DONE.**
Refreshing the schema and the MVC actions is a BUILD-TIME
regeneration step: when a new build is produced, the schema
and manifest are re-read and the mappings regenerated as
part of that build. He is NOT asking for a live runtime
refresh endpoint or hot-reload in the running app. What a
new build re-reads and regenerates today:

- *MVC actions + the manifest:* `PanelManifest.cs` and the
  controllers are compiled code, and the shell fetches the
  manifest fresh from the running build on every page load
  (`GET /Panels/Manifest`). A new build's added/changed MVC
  actions and panel registrations are simply in effect —
  nothing else to regenerate, no code edits anywhere else:
  the shell's generic builders resolve the panels from the
  manifest at run time.
- *The server's schema document:* the checked-in
  `ReactTemplate/Schema/entity-schema.json` ships with the
  build and is what `SchemaStore` serves. Its regeneration
  is the build/startup step that already exists: with
  `Schema:RefreshOnStartup=true`, the new build's first
  startup introspects the live database
  (`SchemaIntrospector`), merges (structure wins; mapping
  overrides preserved and flagged — `SchemaRefresh.cs`), and
  **writes the merged document back** (`SchemaStore.
  SaveDocument`), so the served document is regenerated as
  part of bringing the new build up. With the flag off
  (the default), the build serves the checked-in file as it
  stands — i.e. the file is regenerated when the build is
  produced, by the same introspector, rather than at
  startup.
- *The client's schema document:*
  `ClientApp/src/schema/entity-schema.json` is a
  byte-identical copy of the server file (verified this run:
  same 15,121 bytes), bundled by Vite at client build time —
  a new client build picks up whatever the copy holds, and
  everything downstream (forms, charts, query fields,
  related logic) re-derives from it automatically.

**Verification — does a new build pick up schema changes
with no code edits?** YES, with one manual seam, stated
plainly. The manifest/MVC side is build-time by
construction, and no mapping code is per-entity (next
section), so a schema change flows through with zero code
edits. The seam: **no build step automates the client copy**
— there is no MSBuild target, npm script, or Vite plugin
that copies `Schema/entity-schema.json` over the client's
file or runs the introspector; today the copy is made by
hand when the schema changes, and the server file is
regenerated either by that same hand or by the opt-in
startup refresh above. Closing that seam is a small
build-script addition (copy the server document into
ClientApp as part of the client build) whenever he wants
it — a file copy in the build, not framework code. Two
runtime mechanisms also exist and stay as extras, neither
of them the required process: the Entity Diagram panel's
schema-refresh action re-reads the server's stored document
into an open shell (`schema-refresh-run.ts`, through the
refresh queue), and the `/Panels/Events` push carries
DATA-change notifications that re-load panels' rows — it
says nothing about schema or manifest changes. *A live
runtime refresh endpoint / hot-reload was considered in an
earlier draft of this note and is not required, per his
clarification.*

**Automatic mapping from the schema — what is and is not.**
Automatic today (framework code, no per-entity hand code):
- Direct entity panels: the whole form and list are generated
  from the schema document (fields, input types, required /
  key / master rules — `directFieldSet`), validated through
  the mapping.
- The entity panel's chart: group field auto-picked (first
  text non-key field, user-changeable), chart types offered
  by field types (numeric pairs enable point/line), grouped
  statistics computed generically (`charts.ts`).
- This round's query option: condition fields are generated
  from the entity's declared fields — automatic by
  construction.
- Lookups / related logic: related entries are derived from
  the schema's relations in BOTH directions
  (`related-entities.ts`) and rendered as the Related buttons;
  the opener routes to the entity's MVC master when the
  schema's `mvcEntity` link names one, else the direct panel.
  The ER diagram is likewise drawn from the document.
- Chart rendering: segments/axes are computed generically
  from whatever rows and fields the panel carries
  (`monthlySumSegments`, `groupedCounts`, ChartView).
Not automatic:
- The two PREDEFINED chart panels' specs are hand-written
  constants (`CHART_PANEL_SPECS` in `chart-panels-core.ts`:
  Ledger = entry, forecast+adjustment by entry_date;
  Expenses = paymentRecord, amount by paid_date with an
  entry_date fallback). Which entity, date field, and value
  fields a predefined chart shows is a per-panel declaration;
  the bucketing and segment math OVER the spec is generic.
- `entity-mapping.json` is a hand-authored OVERRIDE layer
  over the auto-derived schema — by design (refresh preserves
  overrides rather than regenerating them away).
- The manifest's panels/entities are declared by the host MVC
  project (`PanelManifest.cs`), not derived from the schema;
  the schema's `mvcEntity` link is the join between the two.

No follow-on is proposed for refresh: per the clarification,
the build-time step above IS the refresh process. (The one
optional build-script addition — automating the client copy
of the schema document — is noted in the verification
paragraph, for whenever he wants it.)

## Verification (all observed this run)

| Gate | Result |
|---|---|
| Client tests | **647 pass / 0 fail** (592 at 0.6.0; +34 for the query option + Back placement, +21 for saved settings) |
| New tests (`tests/panel-list-filters.test.ts` + `.test.tsx`) | **34 pass / 0 fail** — the ported op semantics, the active-condition rule, AND combination, the editor's list edits, the text+conditions pipeline, `filterRowsByMonth`, the Back rule's truth table + arity pin, and the structural pins (the binding carries no mode gate; the launcher carries no Back) |
| New tests (`tests/panel-settings.test.ts`) | **21 pass / 0 fail** — sanitize fallbacks + op validation + cap, the merge, the view landing rule, the slice write/accumulate/isolation (envelope reference-identical), the pre-field state, reset clearing, the JSON persistence round trip, and the bodies' structural wiring |
| Coverage | **87.56% functions / 89.64% lines** — above the 0.6.0 gate (86.61 / 88.83). `query-conditions.ts`, `QueryConditionsEditor.tsx`, and `panel-settings.ts` are at 100% |
| Lint | oxlint over `src` + `tests`: **0 warnings / 0 errors** |
| Client build | `tsc -b && vite build` clean (pre-existing chunk-size advisory only). JS 1,015.85 kB (gzip 276.42), CSS 383.19 kB (gzip 45.61) |
| Server build / EfCheck | Untouched — no server files in this round |

**Honest gaps.** (1) The two bodies' own handlers are not in
the coverage denominator (the body files are not imported by
the test suite — the pre-existing harness situation, the same
one the 0.5.1 note recorded for seeded-payload DOM smoke), so
the settings restore, the query editor in a live panel, and
Back in a live header are verified by the pure-core tests,
the structural pins, and the clean build — their live-DOM
check is in the smoke steps below. (2) The chart panels'
export keeps the query-filtered set while the dashboard
exports the group-filtered shown set — a deliberate
divergence, stated in the audit, not an oversight. (3) The
react-resizable-panels side-split swap documented in
DELIVERY-single-mode-split.md as the 0.6.1 plan **remains
queued as its own follow-on round, renumbered 0.7.1 or
later** — this round did not touch the split.

## Files in this round (staging)

| File | Bytes | Status |
|---|---|---|
| `ReactTemplate\ClientApp\src\schema\query-conditions.ts` | 9,680 | NEW (ported dashboard query rules) |
| `ReactTemplate\ClientApp\src\schema\QueryConditionsEditor.tsx` | 7,525 | NEW (adapted dashboard QueryBuilderFields) |
| `ReactTemplate\ClientApp\src\schema\panel-settings.ts` | 6,430 | NEW (saved-settings shape + sanitize/merge/view rules) |
| `ReactTemplate\ClientApp\src\schema\chart-panels.tsx` | 15,089 | CHANGED (query option + list view + group lens + saved settings) |
| `ReactTemplate\ClientApp\src\schema\chart-panels-core.ts` | 6,571 | CHANGED (`filterRowsByMonth`) |
| `ReactTemplate\ClientApp\src\schema\chart-view.tsx` | 12,376 | CHANGED (optional legend `onSegmentSelect`) |
| `ReactTemplate\ClientApp\src\schema\direct-entity.tsx` | 21,947 | CHANGED (text filter + query option + saved settings; related panels ride this body) |
| `ReactTemplate\ClientApp\src\store\layoutSlice.ts` | 28,728 | CHANGED (`panelSettings` map + action + selector; reset clears) |
| `ReactTemplate\ClientApp\src\panels\engine.ts` | 56,217 | CHANGED (`panelHeaderBackApplies`) |
| `ReactTemplate\ClientApp\src\panels\binding.tsx` | 48,508 | CHANGED (panel Back in every mode; mode gate removed) |
| `ReactTemplate\ClientApp\src\panels\Launcher.tsx` | 28,951 | CHANGED (launcher Back removed) |
| `ReactTemplate\ClientApp\src\agent\ask-core.ts` | 17,797 | CHANGED (version 0.7.0) |
| `ReactTemplate\ClientApp\tests\panel-list-filters.test.ts` | 11,152 | NEW |
| `ReactTemplate\ClientApp\tests\panel-list-filters.test.tsx` | 9,073 | NEW |
| `ReactTemplate\ClientApp\tests\panel-settings.test.ts` | 10,736 | NEW |
| `ReactTemplate\ClientApp\tests\single-panel-mode.test.ts` | 24,671 | CHANGED (stale comment) |
| `ReactTemplate\ClientApp\tests\single-mode-split.test.ts` | 10,769 | CHANGED (mobile Back test re-pinned to the history property) |
| `LIBRARY.md` | 36,470 | CHANGED (0.7.0 header, product definition, Shell behaviors 0.7.0) |
| `LIBRARY-CHANGELOG.md` | 20,128 | CHANGED (0.7.0 entry + compatibility row) |
| `DELIVERY-panel-list-filters.md` | (this note) | NEW |

No PC delivery in this round — staging only, per the round's
instructions. `ReactTemplate\Controllers\AccountController.cs`
was not touched. No commit, no push.

## Ojas's steps

1. Build — `dotnet run` in `ReactTemplate` (5180),
   `npm run dev` in `ClientApp`, open http://localhost:5173
   and sign in (or use the live site after the push).
2. Smoke, in order:
   - **Ledger Chart**: the toolbar now has a **Query**
     toggle beside "Filter rows…". Open it, add a condition
     (e.g. a field *contains* a value), and watch the count
     and the chart change together. Switch to **List**: the
     same filtered rows as a table. Back in Chart, click a
     month in the legend: the List opens filtered to that
     month, with the "in group … (show all)" chip.
   - **An entity panel** (Entity Diagram → open an entity):
     the List/Chart toolbar has "Filter rows…" and the same
     **Query** option; filter and confirm the list and the
     chart agree. Open a **Related** panel from its Related
     buttons: it carries the same toolbar.
   - **Settings save**: on any of those panels, set a filter
     + a condition, switch the view, change the chart type.
     Close the panel and reopen it — everything is as you
     left it. Reload the page — still as you left it. Then
     Layout menu → **Reset layout**: the panels come back
     with default toolbars (saved settings cleared).
   - **Back on the panel**: in Docked (not Single) mode, open
     two panels in turn; the active panel's header carries
     **← Back**; click it and you return to the previous
     panel. Open the Panels launcher: there is no Back in it
     any more. With no history, the header Back is disabled
     ("No panel to go back to").
   - **MVC panels unchanged**: Entries and the other MVC
     panels behave exactly as before (no query option this
     round, by the scope ruling).
3. Commit and push when you're satisfied.
