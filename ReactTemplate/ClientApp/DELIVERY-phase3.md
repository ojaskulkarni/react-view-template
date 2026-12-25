# DELIVERY — Phase 3 + ClientApp restructure (React View Template)

**Date:** Dec 24, 2026 · **Staging:** `~/workspace/react-view-template`
**Delivered to:** the PC clone `C:\Users\ojas_\source\repos\react-view-template`
(byte-verified, file by file — see §9). **Nothing committed or pushed.**

This round: **Part A** (the ClientApp restructure + the cookie fix) and
**Part B** (Phase 3: schema-forms, the EF→entity-JSON pipeline, the JSON
mapping layer, schema refresh, master-detail/direct entity panels + ER
diagram + charts, per-controller config), plus every steer added during
the evening: the refresh queue and its scope rules, per-panel status,
no pinned panels, native-WebSocket push, updates-never-queued, Ask
queueing, Ask voice, Ask raw SELECT, the NO-CAP correction, Ask image,
Ask Excel/Word (parse + import), and downloadable exports (xlsx/docx/pdf)
with the subtle toolbar icon.

---

## 1. Part A — restructure

- The React client moved from the repo root into `ReactTemplate/ClientApp/`
  (package.json, package-lock.json, vite.config.ts, index.html,
  tsconfig*.json, src/, tests/, scripts/). `tests-ef/` stayed at the repo
  root; `samples/` untouched. Root `dist/` and `node_modules/` deleted in
  staging.
- `ReactTemplate/ReactTemplate.sln` created (contains the one project).
- `vite.config.ts`: `server: { port: 5173, strictPort: true }` — Vite can
  no longer drift to 5181 and fall outside the CORS policy.
- `ReactTemplate.csproj`: ClientApp excluded from .NET content; a
  publish-only target runs `npm ci` + `npm run build` in ClientApp during
  `dotnet publish` and ships `ClientApp/dist` as wwwroot. Plain
  `dotnet build`/`dotnet run` never invoke npm.
- Cookie fix (`Auth/PanelHostAuth.cs`, cookie mode): `SameSite=None` +
  `CookieSecurePolicy.Always`, so the auth cookie rides the cross-origin
  shell (5173) → MVC (5180) calls on localhost. Data surfaces still return
  401; page requests still redirect to login; the CORS policy is unchanged.
- Docs updated: LIBRARY.md layout section, INTEGRATION.md §3.3,
  DEPLOY-VIEW-DEMO.md, and the deploy workflow
  (`.github/workflows/deploy-view-demo.yml` now builds from ClientApp).

**Run it (two processes):**

```
cd ReactTemplate && dotnet run                 # MVC host, http://localhost:5180
cd ReactTemplate\ClientApp && npm run dev      # shell, http://localhost:5173 (strict)
```

**Publish:** `dotnet publish ReactTemplate.csproj -c Release` — the only
command; it builds the client and packs it into wwwroot.

## 2. Part B — Phase 3

1. **Schema-forms** for `entry` + `paymentRecord` — see
   `DELIVERY-schema-forms.md`. No runtime PayLedger API reference anywhere
   in the shipped tree (pinned by test).
2. **EF→entity-JSON pipeline** (`ReactTemplate/Schema/`): the introspector
   reads `information_schema` over the PanelDb connection and builds the
   entity document (fields with type + required + `hasDefault`, primary
   keys, FK relationships) through a pure builder
   (`SchemaDocumentBuilder.Build`). The checked-in JSON is
   fallback-for-shape only.
3. **JSON mapping layer**: `entity-mapping.json` overrides sit over the
   document; `EffectiveRequired` = override else DB nullability — and a
   field the database fills (`hasDefault`: identity, `nextval`, `now()`,
   literal defaults) is never required on input. Panels/forms validate
   from the mapping on both sides (server `EntityMapping.ValidateRecord`,
   client mirror). A test flips a required flag and validation follows.
   **The hasDefault rule was found by a live round trip** (a POST
   demanding `sort_order`/`updated_at` the DB defaults) and is implemented
   end to end: introspector, both JSON copies, C# + TS validation,
   EfCheck pins.
4. **Schema refresh**: structure wins; manual overrides survive;
   overrides on changed/vanished fields are flagged, never silently kept
   or dropped; a diff summary is produced. Triggered by the
   `Schema:RefreshOnStartup` setting (default **off**) or from the shell
   (ER diagram's Refresh button, through the queue).
5. **Master-detail / direct entity panels**: the direct panel's master
   key comes from the relationship data; referenced panels open filtered
   by it; add + modify write related records through the automatic panel
   (`DirectEntityService` — identifiers only from the loaded document,
   values always parameters). **ER diagram panel**: neighborhood view,
   expand, search-to-jump, click opens the entity's panel. **Charts**:
   bar/line/point/pie, per-panel selectable, dependency-free SVG.
6. **Per-controller specifics via config**: realized as the `Schema:*`
   configuration keys (entity/mapping JSON paths, refresh-on-startup) —
   implemented fresh here (the Dashboard Template never implemented its
   design; see the reuse map).

## 3. The evening steers, as built

- **Refresh queue** (`src/store/refreshQueueSlice.ts` +
  `src/panels/refresh-queue.ts`): FIFO, concurrency cap **2**, same-panel
  coalescing (a duplicate while queued returns the existing job; a
  duplicate while running schedules exactly one follow-up),
  enqueue/start/finish/coalesced/failure all recorded in the library log,
  panel data updates on completion through the store.
- **Scope (final)**: the queue serves chart-panel and direct-entity-panel
  loads/refreshes (manual or push-triggered) and Ask prompt runs.
  Action loads (opening a panel, toolbar actions, MVC master reloads)
  load immediately, unqueued.
- **Per panel, never whole-page**: processing state is per panel; no
  page-level overlay or modal exists. Every panel shows its own status
  line (idle / queued / refreshing / last-updated / error) driven by its
  queue state (`PanelStatusLine`, `panelStatusText`).
- **No pinned panels**: every panel closes and reopens; a queued/running
  refresh for a closed panel still completes (queue + cache live in
  store/module scope), and reopening restores updated data + status.
- **Updates are NOT queued**: writes execute immediately at high
  priority, bypassing the queue; a completed write fires the push
  notification and the refreshes it triggers go through the queue.
- **Live push — native WebSockets, NOT SignalR** (`Support/
  PanelChangeHub.cs`, `/Panels/Events`): notification-only payloads
  `{ entity, event }` in the manifest's changedEvent vocabulary, no data;
  panels refetch over HTTP. The EF repositories and the direct-entity
  service notify after every successful write.
- **Ask**: prompt runs queue alongside chart/entity loads (each result
  delivered as it completes; no cross-prompt context); a resolved WRITE
  executes immediately once dispatched. **Voice** input (mic) ships in
  the Ask panel alongside typed/pasted text; the mapping stays
  constrained to the predefined contract + manifest action set.
- **Ask raw SELECT**: a pasted SELECT runs read-only on the PanelDb
  connection (read-only transaction, 30 s statement timeout) and returns
  a table into the Ask panel. The guard rejects writes, DDL, and
  multiple statements with a clear message and nothing executes;
  SQL-shaped prompts route to the guard, plain English (even starting
  "update…") does not.
- **NO RECORD CAP anywhere** (correction, supersedes the earlier
  1,000 line): Ask SELECT results and panel data are never truncated;
  the panel-data slice's limit machinery was removed, and
  `PanelRequest.RecordLimit` honors only an explicit positive `take`.
  Rendering may page/stream; the data is not cut off.
- **Ask image**: paste/attach; the image travels with the prompt as
  image content through IChatClient (strict data-URL validation;
  malformed attachments are refused with a clear message). Vision
  interpretation depends on the host's configured provider.
- **Ask Excel/Word**: .xlsx/.docx parsed server-side — Excel to
  rows/cells, Word to text/tables — and the parsed content feeds the
  prompt as text. With an import target chosen, Excel rows map onto the
  entity through the schema-JSON mapping, validate all-or-nothing, pass
  the standing Ask write gate (held for confirmation exactly like any
  Ask write; a role that cannot confirm stays held), and then write
  through the contract dispatcher, immediately. A malformed file fails
  with a clear error and writes nothing.
- **Exports**: panels and Ask results download server-side — tabular as
  .xlsx, report-style as .docx, and the chart report as a workbook whose
  Report sheet carries the chart itself (a native Excel chart over the
  grouped series) + the summary, with the full data list on the Data
  sheet; the same chart report as PDF (QuestPDF; the chart drawn as SVG
  + summary + full list). Full data sets, no cap. The control is a
  **small download icon with a tooltip** in the panel toolbar (chart
  panels included) — never a large button.

## 4. New dependencies (all approved by Ojas for these features)

| Package | Version | License | For |
|---|---|---|---|
| ExcelDataReader | 3.7.0 | MIT | Ask .xlsx parsing |
| DocumentFormat.OpenXml | 2.20.0 | MIT | Ask .docx parsing; .xlsx/.docx export generation (incl. the native Excel chart) |
| QuestPDF | 2024.12.3 | Community | PDF chart report |

Notes: OpenXml is pinned to the 2.20.0 line because the 3.x line
renamed/moved the Drawing.Charts types the native chart is built on.
QuestPDF's deprecated Canvas API is not used — the PDF chart is composed
as SVG and embedded via its Svg element. QuestPDF ships native Skia
assets for every RID, which is most of the publish size growth (§7); a
host that publishes for one RID can trim the rest.

## 5. Reuse map

| Piece | Source | How |
|---|---|---|
| Schema-forms (entries/paymentRecords) | RVT Contacts pattern | Same master/edit dual-mode shape, generated tests via the existing generator |
| Chart data pattern (groupedCounts, list↔chart) | React Dashboard Template | Pattern reused; the chart VIEWS were **not** ported — Dashboard's are Recharts-based and no new client deps were allowed, so RVT charts are dependency-free SVG |
| WebSocket push (notification-only, refetch over HTTP) | PayLedger (Dec 24) | The workspace PayLedger copy is frontend-only — no server code existed to lift; the pattern was implemented fresh in `PanelChangeHub.cs` |
| Per-controller config | Dashboard Template design intent | Never implemented there; implemented fresh as the `Schema:*` config keys — stated plainly, per instructions |
| Ask gate / contract / dispatcher | RVT Phase 2 | Unchanged; the Excel import routes through them |
| Refresh queue | New in RVT | Documented for Dashboard in `QUEUE.md` (docs only, no Dashboard code changes): `~/workspace/react-dashboard-template/source/react-dashboard-template/QUEUE.md` |

**Integration decision to know about:** the launcher filters panels by
the signed-in user's panel set, so the new panels were added to the
seeded standard set (`view-mvc-entries`, `view-mvc-paymentRecords`,
`view-er-diagram`): standard 11 → 14 panels, supervisor 15 → 18. The
EfCheck counts and the client fixtures were updated to match.

## 6. Tests

| Suite | Result |
|---|---|
| Client (`bun test`, ClientApp) | **428 pass / 0 fail**, 40 files, 2,061 assertions |
| Client coverage | **82.71% functions / 86.51% lines** (Phase 2 baseline 86.26 / 88.61 — the dip is the large new Phase 3 surface: queue, schema panels, exports, Ask attachments) |
| Server checks (tests-ef/EfCheck) | **88 checks, ALL PASS** |
| `dotnet build` | 0 warnings, 0 errors |
| oxlint + `npm run build` | clean |

Coverage of the steers: queue order/cap/coalescing/interactivity/
completion/write-bypass/action-not-queued/chart-queued/Ask-queued
(tests/refresh-queue.test.ts, 13 tests); push→refresh routing
(tests/panel-events.test.ts); raw-SELECT guard + table passthrough
(EfCheck ×12, tests/ask-raw-select.test.ts); image passthrough
(tests/ask-image.test.ts + EfCheck ×5); file passthrough + export URL
(tests/ask-file-export.test.ts); xlsx/docx parse, malformed refusal,
import mapping, 1,500-row export, chart-workbook shape, PDF validity
(EfCheck ×9).

## 7. Publish verification (staging, SDK 8.0.428)

`dotnet publish ReactTemplate.csproj -c Release`:

- **91 files, 111,909,581 bytes total**; wwwroot **1,259,500 bytes**
  (the built client). Schema JSON ships beside the assembly
  (`Schema/entity-schema.json`, `entity-mapping.json`).
- Zero `node_modules`, `*.test.*`, `*.cs`, or `obj` entries in the output.
- Size growth vs Phase 2 (~17 MB) is QuestPDF's multi-RID native assets
  (~6–7 MB × 12 runtime folders) + DocumentFormat.OpenXml (5.9 MB).

## 8. Runtime verification (local PostgreSQL 16.4 + the published app)

Measured on the final build (warm, local):

| Check | Result |
|---|---|
| Login Set-Cookie | `SameSite=None; Secure; HttpOnly` present |
| `GET /Account/Me` (cookie + Origin 5173) | 200, supervisor, all 18 panels incl. the 3 new |
| Unauthenticated data surfaces | 401, no redirects |
| `GET /Entries?panel=1` (1,000 seeded entries) | 363,935 B fragment in 0.016–0.035 s |
| `GET /Schema/Entities` | 12 entities, 0.011 s |
| WebSocket push | panel form write + direct write each produced `{"entity":"entries","event":"entries:changed"}` on the authenticated socket; unauthenticated handshake refused |
| Raw SELECT | `SELECT 1` → table; `generate_series(1,2500)` → **exactly 2,500 rows** (no cap); INSERT prompt → guard rejection, nothing executed; `SELECT 1; SELECT 2` → rejected; English "update the contact's phone number" → NOT guard-routed, planned normally |
| Ask image | valid PNG data URL + "search contacts" → stub planned `contacts.search` with the image attached; non-image data URL → clear refusal |
| Ask Excel import | supervisor: unconfirmed → held (`pendingConfirmation: import`), count unchanged; confirmed → "Imported 2 row(s) into Contacts POC", count +2. Regular user session: held, and the confirmed resubmit **stays held**, count unchanged (the gate takes the role from the signed-in session — AskController overrides the body's role with the claims role) |
| Ask Word feed | a .docx whose text says "search contacts for Imported" → the stub planned `contacts.search` from the parsed text |
| Exports | `GET /Export/Entity/contacts?format=xlsx` → 200, spreadsheet content type, 0.135 s; chart .xlsx contains `xl/drawings/charts/chart1.xml` + Report/Data sheets; chart PDF → `%PDF` |

## 9. PC delivery

All changed/new files were delivered to
`C:\Users\ojas_\source\repos\react-view-template` and read back
byte-verified. Per instructions, his root `package-lock.json` (from his
commit ccf7854) was **moved** into `ReactTemplate\ClientApp\` — his file,
not staging's — and the other moved client files' root originals were
deleted after their ClientApp copies verified. His root `dist/` and
`node_modules/` were left untouched (stale — safe to delete). Nothing was
committed or pushed.

**Known schema gap (not part of this build):** the live `rvt.periods`
table still needs creating via the dev API when a periods panel is first
opened. Until then the schema document serves periods from the EF model,
as designed.

## 10. His steps

1. `dotnet run` in `ReactTemplate` (5180); `npm run dev` in
   `ReactTemplate\ClientApp` (5173); sign in at 5180, reopen the
   Contacts POC panel from the shell — the sign-in loop from Dec 24
   should be gone (cookie fix + pinned port).
2. Smoke the new panels: Entries, Payment Records, Entity Diagram,
   a direct entity panel (list ↔ chart, the download icon), and Ask
   (voice, a pasted SELECT, an attached spreadsheet import).
3. Commit and push when satisfied.
