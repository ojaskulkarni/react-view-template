# PanelHost Library — Changelog + Compatibility Matrix

The library is **PanelHost** (see `LIBRARY.md` for the boundary and the
host-supplies list). The View Template in this tree is its reference host.
This file is kept in the library tree and updated with every library
change: what changed, and which versions work together.

## Compatibility matrix

| Library | Manifest | Host requirements |
|---|---|---|
| 0.7.4 | v1 | Same host requirements as 0.7.3; no manifest or deployment setting changes |
| 0.7.3 | v1 | Same host requirements as 0.7.2; no manifest or deployment setting changes |
| 0.7.2 | v1 | Same host requirements as 0.7.1; no manifest or deployment setting changes |
| 0.7.1 | v1 | Same host requirements as 0.7.0; no manifest or deployment setting changes |
| 0.7.0 | v1 | .NET 8 host (`net8.0`); Microsoft.Extensions.AI 10.3.0 (+ Microsoft.Extensions.AI.OpenAI 10.3.0 for an OpenAI-compatible provider); React shell with dockview ^8, Redux Toolkit ^2, React ^19; a `/Panels/Manifest` endpoint and an agent contract endpoint in the host |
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

- Added compact active-panel Dockview actions, keyboard panel switching,
  keyboard-accessible Layout navigation, and a viewport-fitted dropup.
- Added schema-driven category/series/measure/scatter mappings to direct
  entity charts and persisted them safely with older settings.
- Shared schema-row caching and direct-panel settings across the Entity
  Diagram and matching direct panel.
- Added filtered current-panel exports through Ask; exports include all
  rows matching the active filters and displayed columns, not a page.
- Kept all open consumers synchronized after a forced shared-row refresh.
  Export responses must be nonempty files of the requested type; point,
  multi-series, and signed-value mappings omit the unsupported chart image
  and export the filtered table instead.
- Added duplicate-safe delayed dictation with an editable/cancellable
  recognized request. Pending speech waits through a busy Ask action,
  and negated export instructions do not trigger downloads.
- Pie charts with negative measures show an explanation instead of
  rendering invalid slices.
- Fixed Vite's CJS/ESM interop for `autoMergeLevel2` so persisted layouts
  rehydrate instead of leaving the shell on its processing screen.
- No manifest/configuration migration is required; the View Template
  classifies `/Export` as a data surface for unauthenticated requests.

### 0.7.3 — Dec 25, 2026 (Ask window and chart value fields)

- Kept Ask in its own resizable floating window and routed new workspace panels to the most recently active docked panel, so Ask cannot become their parent.
- Prefers the active MVC edit form as Ask context and recognizes record-first updates such as changing a named contact's phone number; confirmation-gated saves remain unchanged.
- Added a schema-driven numeric value-field selector to chart panels while retaining each chart's original aggregate and schema-backed query filters.
- Kept the manifest at v1. No configuration migration is required.

### 0.7.2 — Dec 25, 2026 (panel interaction + Ask routing)

- Added a left-edge hover reveal for the hidden panel launcher.
- Made the layout menu React-controlled so one click opens it and outside
  clicks or Escape close it without Bootstrap and React competing.
- Expanded Ask context to include registered closed panels; an Ask open
  request now opens the actual registered chart window.
- Opened chart and direct-entity query builders by default so their
  schema-backed field pickers are visible when panels open.
- Kept the manifest at v1. No configuration migration is required.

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
