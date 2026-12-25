# Copilot Instructions — React View Template / PanelHost

This file is the complete working brief for this repository. It was written so GitHub Copilot (or any AI assistant, including ChatGPT) can continue development exactly where it left off, without needing any other context. Read it fully before changing code.

## What this project is

**React View Template (RVT)** is a reference application and test bed for **PanelHost**, a React + TypeScript panel-shell library for ASP.NET Core MVC applications. The end goal, in the owner's words: *a library-based interface that can be incorporated into any MVC application as a standard, tested library.*

- Host: ASP.NET Core MVC, **net8.0** with `<RollForward>LatestMajor</RollForward>` (the Azure host runs .NET 10). Live demo: https://view.ojas.here (Azure Linux app `view-ojas-linux`, resource group `tripagent-rg`).
- Client: React + TypeScript in `ReactTemplate/ClientApp`, built with Vite (`tsc -b && vite build`), state in **Redux Toolkit** with **redux-persist** (layout slice, `autoMergeLevel2` reconciler — see "Persistence rules" below, this is load-bearing).
- Panel docking engine: **Dockview** (`dockview-react`, MIT). This is a settled decision — do not propose replacing it. A Dec 25, 2026 framework survey (see `PANEL-FRAMEWORK-RESEARCH.md` in the repo root) evaluated FlexLayout, rc-dock, Golden Layout, Lumino, and Kendo DockManager; Dockview stays, FlexLayout is the documented fallback only.
- Menus and shell chrome: **Bootstrap 5** (5.3.3, already a dependency; CSS is the base layer, JS bundle imported in `src/main.tsx`). Do NOT add react-bootstrap.
- Tests: **Bun test** (not Vitest). Lint: **oxlint**. Server data: EF Core + Npgsql only, connection string name `PanelDb`. There is NO in-memory repository fallback — it was removed deliberately.
- Deploy: GitHub Actions workflow `.github/workflows/deploy-view-demo.yml` (artifact `mvc-app`, 1-day retention, OIDC login). Push to `main` deploys.
- Full library documentation: `LIBRARY.md` and `LIBRARY-CHANGELOG.md` in the repo root. They are kept current with every version — update both in every round (see "Round conventions").

## The library's product definition

PanelHost has **three panel types**:

1. **Predefined panels** — declared panels with a full toolbar (query option, filters, chart toggles, list).
2. **MVC panels** — server-rendered MVC action content in a panel with a simple toolbar.
3. **Direct-entity panels** — generated dynamically from `entity-schema.json` (fields, relations, charts, related-record panels) by one generic server controller (`Schema/SchemaController.cs` + `DirectEntityService.cs` at `/Schema/Data/{entityKey}`).

Features carried in from the owner's other project, the **React Dashboard Template** (`@ojaskulkarni/dashboard-ui`), which is the standard the chart panel is integrated from: list alongside the panel, a **query option in the panel toolbar**, chart ⇄ list toggle over one query, related-record opening, and **saved panel settings**.

**Layout modes (five):** Tabbed, Docked, Stacked, Overlay, Single (master-detail: launcher list pinned left, one open panel right; on mobile widths the effective mode is tabbed and the launcher becomes an overlay drawer).

**Design rationale (owner, Dec 25, 2026):** everything in the layout is conditional — five "Show:" category visibility toggles (Ask, Predefined, MVC, Direct entity, Charts) in one global setting, driven by server `ShellSettings` in the manifest — so each user adapts the shell instead of needing a new build per acceptance pass. Do not hard-code visibility decisions that belong in those toggles.

## Hard rules (do not violate)

1. **No undo** anywhere in the library. Do not add it. (It would require paid Dockview Enterprise, which the owner does not want.)
2. **No record cap.** Result sets are never truncated (2,500 rows verified). Never add paging caps like 100 rows.
3. **Writes and action loads are never queued.** The per-panel refresh queue is FIFO, cap 2, coalescing — for refreshes only.
4. **Push channel is native WebSockets** at `/Panels/Events`. Not SignalR.
5. **Ask** (the floating AI prompt) goes through the `IChatClient` abstraction only. No AI provider packages in the library; no cross-prompt context. Ask is exempt from layout operations (Close All, parking) and must fit the screen on mobile (floats are fitted to the surface less a 12px margin — `fitFloatingGeometry` in the engine).
6. **Raw SELECT guard:** user-supplied queries must be a single read-only SELECT, 30-second timeout. Do not weaken it.
7. **Persistence tolerance:** saved layouts from older versions must always load. The layout slice is rehydrated with `autoMergeLevel2`; every selector and reducer must tolerate missing fields (a missing `visibility` means all-shown, etc.). A regression here caused a blank page for every returning user on Dec 25, 2026 — the regression tests in `ClientApp/tests/rehydrate-old-layout.test.ts` must keep passing, and any new persisted field needs a rehydration test.
8. **No secrets in code or config files in the repo.** Connection strings and API keys live in user secrets / Azure app settings only.
9. **Do not touch `AccountController.cs`** unless a round explicitly calls for it (none currently does).
10. **Excel import** uses ExcelDataReader with mapping + confirmation, all-or-nothing. **Chart PDF** export uses QuestPDF. **Excel export** uses the existing Chart.xlsx path — do not regress the schema fixes from Dec 25.
11. Server changes require the EF check suite (`EfCheck`) to pass with its full count reported.
12. The owner reviews and pushes himself. Deliver code + a delivery note (see below); never commit or push on his behalf unless he explicitly asks in that session.

## Current state (Dec 25, 2026)

- **PanelHost 0.7.0** is the latest version (`PANELHOST_LIBRARY_VERSION` in `src/agent/ask-core.ts`). 0.6.0 and 0.7.0 are delivered to this clone and may be pushed together.
- 0.6.0: Single-mode master-detail split, Ask mobile fit, visibility toggles filter the launcher list, Bootstrap 5 menus.
- 0.7.0: toolbar query option on chart panels / entity chart panels / related panels (dashboard-ported conditions model: field/comparison/value, AND, cap 8); List/Chart toggle with legend-group list lens; **saved panel settings** (`panelSettings` map in the layout slice: filter text, conditions, view, chart type/field, month filter — cleared by Reset layout); **Back button on the panel header in every mode** (pure rule `panelHeaderBackApplies` — docked/grid groups only; floating groups such as Ask have no Back), launcher-drawer Back removed. MVC panels deliberately have NO query option (owner's ruling).
- Test baseline at 0.7.0: **647 client tests pass / 0 fail**, coverage **87.56% functions / 89.64% lines**, oxlint 0/0, `tsc -b && vite build` clean, production JS ≈ 1,015.85 kB (gzip ≈ 276 kB). Every round must hold or beat the coverage gate and report real numbers.
- Delivery notes for every round live in the repo root as `DELIVERY-<name>.md` and describe what changed file-by-file, gate numbers, and the owner's smoke steps.

## Queued work — in this order

### 1. Components-stack adoption (approved by the owner Dec 25, 2026)

Full research: `PANEL-FLOW-COMPONENTS-RESEARCH.md` (repo root). Adopt three MIT libraries, one per hand-built layer, **in this exact order**, each as its own version bump with its own delivery note:

**Step A — Recharts 3 (PanelHost 0.8.0).** Replace the hand-drawn SVG chart implementation (`src/schema/chart-view.tsx`, ~335 lines, plus most of `src/schema/charts.ts`) with **Recharts**, which is already the chart engine of the React Dashboard Template (`recharts ^3.0.0` in its library package) — this completes the dashboard integration. Preserve: bar/line/point/pie chart types, the legend-group buttons that open the list filtered to that group (0.7.0 behavior), axes/legend quality from the Dec 25 fix (nice ticks, category labels, zero baseline), the chart-type selector, and the server-side chart report/PDF export path (the PDF is generated server-side with QuestPDF and must not depend on the client renderer). Delete the SVG code only when the Recharts rendering passes the full suite + smoke list.

**Step B — TanStack Table v9 (PanelHost 0.9.0).** Replace the hand-rolled filter/sort state in the generic lists (`src/panels/bodies.tsx` list code and the direct-entity list in `src/schema/direct-entity.tsx`) with **@tanstack/react-table** (headless — it manages state and renders nothing). Markup stays Bootstrap 5; do not adopt any styled grid. Column definitions must be **generated from `entity-schema.json`** (see "Schema-driven mapping"). Add column sorting (the lists have none today). Preserve: the text filter + query-conditions pipeline (`applyPanelQuery` — text filter, then conditions, AND across both), the "N of M rows" count, and the no-record-cap rule (client-side over the full result set).

**Step C — react-querybuilder (PanelHost 0.10.0).** Replace `src/schema/QueryConditionsEditor.tsx` + `src/schema/query-conditions.ts` with **react-querybuilder** + **@react-querybuilder/bootstrap** (the official Bootstrap 5 styling package — the only query builder that has one). Field list **generated from `entity-schema.json`**: declared fields become query fields; foreign-key relations become select/lookup editors. **Migration (the delicate part):** saved panel settings store conditions in the current flat shape; convert them to react-querybuilder's nested rule-group tree in the sanitize path of `src/schema/panel-settings.ts`, so existing saved settings survive. Keep the dashboard op vocabulary mapping (contains / is exactly / starts with / does not contain / is empty / is not empty) and the AND semantics. The 8-condition cap is a product rule — enforce it in the adapter if the library does not.

Explicitly rejected — do not substitute: PrimeReact (v11 is commercial and its free tier excludes public-sector organizations), Syncfusion (same government exclusion), MUI X (Community caps pages at 100 rows — violates rule 2), AG Grid Enterprise and KendoReact (paid per-developer), Ant Design/ProTable (a second design system inside a Bootstrap shell), Refine / react-admin (app frameworks that would displace the PanelHost shell).

### 2. react-resizable-panels side-split swap

Plan is written file-by-file in `DELIVERY-single-mode-split.md` (the 0.6.1 follow-on section). Adopt **react-resizable-panels** (MIT, zero-dependency) for the Single-mode master-detail split: `Group`/`Panel`/`Separator` in `App.tsx`, collapsible launcher panel, split sizes persisted through a custom storage adapter into the **Redux layout slice** (NOT the component's default localStorage — Redux stays the single persistence owner), old saved layouts get default sizes via the existing rehydration tolerance. Dockview and the panel envelope are untouched by this swap.

### 3. Playwright smoke suite (headed)

Per `FRAMEWORK-RECOMMENDATIONS.md` (repo root): add a **Playwright** smoke suite, run **headed** (the owner wants to watch it drive the shell). Minimum scenarios: shell loads with a pre-0.5.1-format saved layout (the blank-page regression), sign-in, default layout renders (Entries + both charts), Layout menu + five Show toggles, Single mode split, a chart panel's query option applied, an entity panel opened from the Entity Diagram, settings surviving reload. This suite exists because the Dec 25 blank page escaped unit tests — it is the acceptance gate for future rounds.

### 4. Schema-copy build seam

Verified Dec 25, 2026: the server schema document (`ReactTemplate/Schema/entity-schema.json`) and the client copy are byte-identical (15,121 bytes) but the copy is made **by hand** when the schema changes. Add a small build step (MSBuild target or npm script) that copies the server document over the client copy at build time, so a new build always picks up schema changes with no manual step. Context: schema refresh is **build-time, on demand, one time per build** (owner's clarification) — do NOT build a runtime refresh endpoint or hot-reload.

### 5. Tooling adoption order (after the above)

From `FRAMEWORK-RECOMMENDATIONS.md`: Prettier (and remove the unused ESLint dependency — lint stays oxlint), Plop generators (new panel type / new entity / delivery-note skeleton), MSW for API mocking in tests, Changesets run manually for versioning, VitePress + TypeDoc for docs, Storybook 9 scoped to presentational components (charts, Ask, export) last. Do NOT migrate tests from Bun to Vitest.

## Schema-driven mapping (design requirement)

The schema is given in a **one-time load** (client: `entity-schema.json` statically imported; manifest: `GET /Panels/Manifest` once per session). From the schema, the framework maps automatically — preserve and extend this, never hand-wire per entity:

- Direct-entity forms and lists are generated from the schema (fields, input types, required/key/master rules).
- Entity chart group field is auto-picked; chart types are offered by field types.
- Query fields are generated from declared fields; related entries derive from schema relations in both directions (MVC-master vs direct routing via the `mvcEntity` link); the ER diagram is generated.
- Known non-automatic parts (accepted, by design): the two predefined chart specs are hand-written constants (`CHART_PANEL_SPECS`); `entity-mapping.json` is a hand-authored override layer.

## Round conventions (how every change is delivered)

1. Build in the repo; run the full gate set and record real numbers: Bun test suite (pass/fail), coverage (functions/lines), oxlint, `tsc -b && vite build`, bundle sizes (JS/CSS, raw + gzip), EfCheck if server code changed.
2. Bump `PANELHOST_LIBRARY_VERSION`, add a `LIBRARY-CHANGELOG.md` entry + compatibility row, update `LIBRARY.md` where behavior is described.
3. Write `DELIVERY-<name>.md` in the repo root: what changed file-by-file with byte counts, gate numbers, what was deliberately NOT done and why, honest gaps (anything not verifiable locally), and the owner's steps in order — build → smoke (explicit checklist) → commit/push when satisfied. No "push now" tail.
4. New persisted state always ships with: a sanitize/merge function, a rehydration regression test with an old-format payload, and a note of what Reset layout does to it.

## Working with the owner

- He directs in short messages, often by voice; requirements arrive in fragments. Play back your reading of a requirement before building when it is ambiguous.
- Numbers and comparisons go in tables.
- He builds, smokes, commits, and pushes himself unless he says otherwise in the session. Show exact entries/changes before applying anything he has flagged as "let me know before you update anything."
- Payments/money, immigration, and his work at the Ohio Department of Agriculture are out of scope for this repository entirely — this file is only about the View Template / PanelHost library.
