# DELIVERY — Floating Ask, default layout, title-bar tints, Ai stub, queue load test (Dec 24, 2026)

The queued client round for the React View Template, built in staging
(`~/workspace/react-view-template`; net8.0 + RollForward LatestMajor —
no TFM or package version changed), plus the two same-night additions:
the Dashboard gap-check and the server-identity fix found on the live
site. Reference implementation: the React Dashboard Template
(`~/workspace/react-dashboard-template`), per the reuse-first rule in
`~/workspace/mvc-panel-host/SPEC.md`. Library version 0.2.0 → **0.3.0**
(`PANELHOST_LIBRARY_VERSION` + LIBRARY.md + LIBRARY-CHANGELOG.md).

## The five items

### 1. Floating Ask — DONE
The Ask box is out of the launcher (the docked block, its mount, and
its CSS are removed — no dead code; see the quality gates). Ask is now
a real Dockview panel:

- `src/agent/AskPanel.tsx` (NEW) — the Ask conversation as a panel
  body: prompt form, reply log, raw-SELECT result table with its
  download icon, held-update Confirm buttons (server + directive
  gates), voice controls. The conversation logic is the launcher
  block's, unchanged; the panel plumbing is new.
- The descriptor (`src/panels/openers.ts`): `{ id: "view-ask",
  panelId: "ask", floating: true }` — deliberately NOT in the
  launcher registry. `ViewPanelDescriptor.floating` is new in the
  engine and survives the layout sanitize/restore round-trip, so a
  saved layout restores Ask floating.
- The binding floats `floating` descriptors in every layout mode
  (cascade offset via the existing `floatPanelGroup`), on open and on
  every rebuild — except an explicit **Dock** build, which docks it
  like everything else (that is the Dock action's point). As a
  floating Dockview group the panel is movable, resizable, and
  maximize/restore works through the framework's floating-maximize
  machinery (the header pair) — it stays open while you work.
- The button (App.tsx): a pill fixed at the surface's lower right,
  accent-filled with a speech-bubble icon + "Ask" — the Dashboard
  Template's arrangement (its fixed right/bottom pill, shown only
  while Ask is closed). It hides while the Ask panel is open, for a
  contact sign-in, and when the Ask Surface setting is "hidden".
- **Paste-to-attach** works anywhere in the panel (the paste handler
  sits on the panel and the input): pasting an image attaches it as
  image content; pasting an .xlsx/.docx file fills the document slot.
  The Attach picker remains as the twin path. (Follow-up requirement:
  a separate attach button is not required — paste is the verified
  path; the button simply stayed.)

### 2. Default layout — DONE
First load with no saved layout opens, docked, with the list active:

| Panel | What it is |
|---|---|
| **Entries** (`view-mvc-entries`) | The list panel — the schema-forms MVC master over the `entry` entity (the Ledger list), simple toolbar |
| **Ledger Chart** (`view-ledger-chart`) | NEW chart panel: entry amounts (forecast + adjustment) summed by month of `entry_date` |
| **Monthly Expenses** (`view-expense-chart`) | NEW chart panel: `paymentRecord` amounts summed by month paid (`paid_date`, `entry_date` fallback) |

A saved layout still wins; Reset layout restores this config. The
chart panels are NEW files `src/schema/chart-panels.tsx` +
`chart-panels-core.ts`: rows load from `GET /Schema/Data/{entity}`
(the complete set, no cap) **through the refresh queue**, with the
predefined category's full toolbar — chart-type picker (bar / line /
point / pie), text filter over the rows, queued Refresh, the download
icon with the format menu (chart report .xlsx / .docx / .pdf), the
per-panel status line, the processing overlay while loading, related-
entity chips, and push-triggered queued refresh. Both panels joined
the certified registry so the launcher can reopen them after a close.

The startup Entries descriptor is a literal in layoutSlice
(mvc-core imports the registry from layoutSlice, so the builder
cannot be called there); a test pins the literal equal to
`mvcEntityMasterDescriptor(BUILTIN_ENTRIES_ENTITY)`.

**Follow-up (flagged Dec 24, DONE Dec 25, 2026 — see the
Dec 25 section below):** the seeded panel sets in
`PanelHostAuth.cs` now include `view-ledger-chart` /
`view-expense-chart`, so in a hosted session the launcher's
profile filter lists the two chart panels for reopening after a
close. Counts: standard 14 → **16**, supervisor 18 → **20**.

### 3. Title-bar coloring by panel type — DONE (light shades)
The binding now renders a tab component (`defaultTabComponent`
wrapping Dockview's own default tab) that tints each panel's tab by
category — `tabTintClassForPanel` in ask-core, shades in shell.css:

| Category | Tint |
|---|---|
| Predefined (full toolbar) | standard title bar, unchanged |
| MVC-based (simple toolbar) | light blue `#dbeafe` |
| Direct entity | light green `#dcfce7` |

**Gap found and fixed on the way:** `categoryForPanelId` keyed the
direct category on a bare `direct-` id prefix, but real direct
panels carry `view-direct-…` ids — they were classifying as
*predefined*, which also gave them the wrong Ask verb set
(predefined's `editRelationships` instead of direct's
`openRelated`/`createRelated`). The classifier now also accepts the
`view-direct-` prefix and the `direct-entity` panel key; a
regression test pins the real id shapes.

### 4. Ai stub setting — DONE
`ReactTemplate/appsettings.json` now commits `"Ai": { "Provider":
"stub", "Endpoint": "", "Model": "", "ApiKey": "" }` — Ask answers
through the scripted demo client out of the box instead of returning
"AI provider not configured" (verified live in both smokes below).
Endpoint/Model stay present-but-empty for a later OpenAI-compatible
provider. **No ApiKey value exists in appsettings.json or any
committed file** (the key is the empty string; a real key belongs in
the host's secret channels only).

### 5. Queue load test — DONE (own section below)

## Server identity fix — DONE (own item, found on view.ojas.here Dec 24, ~11:02 PM ET)

Live testing after the password-login deploy: the MVC cookie sign-in
worked end to end (sign in → shell → 18 supervisor panels → MVC views
in panels), but the shell never surfaced the MVC user — the header
showed nobody, the launcher still offered the client-side **DEMO
SIGN-IN** (Alex Morgan / Sam Lee / Priya Nair), and Workflow reported
"Read-only: sign in as the admin to edit" because the shell's demo
identity state considered the session signed out.

Fix: on load, the shell reads the server identity from
`GET /Account/Me` (the endpoint already existed and already fed the
launcher's panel-set filtering) and installs it as the shell's
claims:

- `src/auth/claims.ts`: `issueServerToken(profile)` — the host-token
  swap the claims module always prescribed — plus
  `roleForServerRole` (supervisor → the template's **admin**;
  regular → **regular**; anything else → regular, least privilege),
  claims `source: "server"` + `serverRole`, and the pure display
  derivations `authView` (server / demo / picker) and
  `identityLabel`. `parseClaims` reads the source from the token
  prefix — still the only claims reader.
- App.tsx installs the server claims once at startup (the cached
  profile load the launcher already made) and the **header band now
  shows "Signed in as Name · Role"**.
- The launcher's sign-in block has three states now: **server**
  (the real user + role + "MVC sign-in", sign-out posts the host
  logout — `signOutOfServer` in user-profile.ts: fetch the sign-in
  page's antiforgery token, POST /Account/Logout, navigate to the
  sign-in page); **demo user** (unchanged); **picker** (the demo
  sign-in). The DEMO SIGN-IN therefore renders **only when no MVC
  user is authenticated** — the standalone shell and local/dev.
- Every role gate follows the MVC role with no panel changes:
  panels already gate on claims (supervisor → admin → editing and
  approve enabled; regular → read-only). The **Ask prompt role**
  now also follows the identity: a server session sends the host
  role string ("supervisor" / "regular" — the Ask gate's own
  vocabulary, so a supervisor's confirmations satisfy it).
- Tests (`tests/server-identity.test.ts`, 7 tests): supervisor →
  identity shown, demo hidden, editing enabled; regular → identity
  shown, read-only; anonymous/standalone → demo sign-in available;
  demo identity still reads as demo.

## REUSE MAP

| Need | Reused from | How |
|---|---|---|
| Floating Ask arrangement (button ↔ panel pairing, button shown only while closed) | Dashboard Template `App.tsx` (floating button ~line 1760; `AskPanel` ~line 5128) | Behavior ported, implementation NOT copied: the Dashboard hand-rolls drag/resize/maximize on a fixed div; RVT makes Ask a real Dockview panel, so the framework's floating groups + the binding's existing floating-maximize sessions provide all of it. The Dashboard's Ask conversation logic was already ported in the Ask layer round and is reused as-is (ask-client / ask-panels / ask-voice). |
| Chart data pattern (grouped statistics, per-panel chart type, list↔chart relationship) | Dashboard Template chart panels + `charts.ts` (Phase 3 reuse) | The monthly-sum aggregation is the groupedCounts pattern with sums + chronological order (chart-panels-core); rendering stays the shell's dependency-free SVG (`chart-view.tsx`). Recharts NOT taken — no new dependencies (standing rule). Dashboard chart types are bar + pie; RVT's set (bar / line / point / pie) already covers them — nothing to port. |
| Chart panel body conventions (queued loads, status line, error state, related chips, export menu) | `src/schema/direct-entity.tsx` (Phase 3) | Mirrored structure-for-structure in chart-panels.tsx; loads reuse `buildDataRequest`, `enqueuePanelRefresh`, `subscribeSchemaChanged`, `PanelStatusLine`, `PanelErrorState`, `ExportMenu` + `downloadChartExport` unchanged. |
| Default-layout mechanism (startup config vs saved layout) | Existing engine/layoutSlice contract | Only the config's contents changed; the restore/reset machinery is untouched. The startup Entries descriptor is pinned equal to mvc-core's existing builder output. |
| Tab component | dockview-react's exported `DockviewDefaultTab` + `defaultTabComponent` prop | Wrapped, not reimplemented: tint class on a wrapper div (+ a `:has` rule so the whole tab takes the shade). The category source is ask-core's existing `categoryForPanelId`. |
| Server identity | Existing `GET /Account/Me` + `loadCurrentUserProfile` (user-profile.ts) and the claims token shape (claims.ts) | The endpoint and profile loader already existed (they shaped the launcher's sections); the round adds the claims hand-off the claims module's header prescribed. Sign-out reuses the host's existing `POST /Account/Logout`. |
| Queue load test harness | `tests/refresh-queue.test.ts` store harness | Same real-store + real-worker arrangement, extended to 2,500-row tasks and concurrency tracking inside the tasks. |

## QUEUE LOAD TEST RESULTS (item 5 — its own section)

`tests/refresh-queue-load.test.ts` (4 tests, all passing), driving
the real worker + slice against a real Redux store, every job
processing a full **2,500-row** entry set (monthly aggregation;
expected total 7,500 per set):

| Requirement | Result |
|---|---|
| Cap-2 concurrency holds under load | **PASS** — 6 panels enqueued at once (2 chart, 2 direct-entity, 2 schema-style); max simultaneous runs tracked inside the tasks = **2**, never more; 4 waited in the queue |
| Duplicate refreshes coalesce | **PASS** — 3 requests for one waiting panel produced **1** queued job (same job id returned); duplicates against a running panel owed exactly **1** follow-up run (2 total runs, not 3) |
| Per-panel status reported | **PASS** — under load: running panel = `refreshing`, waiting panel = `queued`, untouched panel = `idle`; after drain, every panel settled to `idle` with its own `lastUpdatedAt` |
| Page never blocks | **PASS** — all 6 enqueues returned synchronously (job ids in hand) while the tasks sat blocked on gates; the test's main flow proceeded — enqueue is non-blocking by construction and verified so |
| Action loads + ALL writes bypass under load | **PASS** — with both runners blocked and a chart refresh waiting, a write on its own path and an action load both completed immediately; the queue was untouched (still 2 running / 1 queued) |
| No truncation at scale | **PASS** — every panel's 2,500-row aggregation completed with the exact expected total (7,500 × 6 panels) |
| Ask run under load | **PASS** — an Ask prompt run queued behind blocked jobs (status `queued` under the Ask key), then ran and resolved with its 2,500-row result (7,500) |

## Dashboard gap-check (the Dec 24 follow-up) — per feature

| Feature | State | Evidence |
|---|---|---|
| Export, all formats | **Already present (Phase 3), verified** | Entity export .xlsx/.docx and chart report .xlsx/.docx/.pdf all exercised in the smokes (200 + correct content types). Format menu = the download icon + Excel/Word/PDF list (ExportMenu) on panels, chart panels included (new this round for the two chart panels). |
| ALL chart types | **Already present, verified** | Dashboard renders bar + pie. RVT renders bar / line / point / pie (charts.ts + chart-view.tsx) — a superset; the new chart panels expose all four in their type picker. Pinned by schema-charts tests + chart-panels tests. |
| Query | **Already present, verified** | Search panel, Ask raw SELECT (guarded, no cap), Ask natural-language directives. Raw SELECT exercised in the smoke (results path + failing-query path). |
| Filters | **Already present; extended** | Panel filter boxes (MVC masters), direct-entity field form, Search panel — and the new chart panels add a text filter over their rows (filterChartRows, tested). |
| Redux Toolkit caching for performance | **Verified, not assumed** | `panelDataSlice` is the fragment cache: serve-from-state (a panel with a ready entry never refetches on switch), invalidation only on the entity's changed event or an explicit refresh; the processing indicator reads its loading flags. Pinned by panel-data.test.ts + refresh-queue tests (closed panel's refresh completes into the cache; reopening restores updated data). |
| Processing indicator on long operations | **Verified** | Per-panel overlay (panelDataSlice loading flag) on the MVC bodies; the new chart panels render the same overlay markup while loading, and every queued load shows its per-panel status line (queued / refreshing / updated / error) — including queued-behind-others states, per the load test's status assertions. |
| Paste-attach in Ask | **Verified** | Paste handler on the Ask input (pre-existing) and now on the whole panel; the image payload path is exercised in the smoke (200, configured, no error). Existing ask-image / attachments tests pin the client logic. |
| Plain-English Ask prompts | **Verified** | With the committed stub default, the smokes ran "search contacts for imported" (returned the seeded contacts), "create business" (panel directive returned), and a gated write in plain words — all answered, none "not configured". |
| ER / related data (the Dec 24 question) | **Verified in smoke** | `/Schema/Entities` carries the relations; master-detail reads return the related rows (entries of account amex-green = 3; payment records of period dec25 = 2); the direct `account` panel's data loads; related chips on chart + direct panels open the related entity. |
| Test-user (regular) flow, end to end | **Verified in both smokes** | See the smoke tables: exactly the 14 standard panels, no management panels, lands on the shell, her write is held by the Ask gate and her own confirmation cannot execute it. |

## Quality gates (Dec 24 directive — each with its number)

| Gate | Result |
|---|---|
| Server build warnings | **PASS — 0 warnings, 0 errors** (`dotnet build -c Release`) |
| Client build | **PASS** — `tsc -b && vite build` clean, 0 errors. (Vite prints a pre-existing chunk-size advisory for the ~915 kB bundle — informational, present before this round, not a compile warning.) |
| Lint | **PASS — oxlint over `src` + `tests`: 0 warnings, 0 errors** (102 files) |
| Client tests | **PASS — 481 pass / 0 fail**, 45 files, 2,234 expect() calls (baseline 449; +32 this round: ask-floating-layout 11, chart-panels 10, refresh-queue-load 4, server-identity 7; 1 existing expectation updated for the registry's two new panels) |
| Coverage vs Phase 3 (82.71% funcs / 86.51% lines) | **PASS — 85.02% functions / 87.20% lines** (`bun test --coverage`) — no regression, both above Phase 3 |
| EfCheck | **PASS — 98 PASS / 0 FAIL** (unchanged; no server code changed this round except appsettings.json) |
| Error logging (spec must-pass) | **PASS** — the client library log takes error entries from every failure path (21 `libraryLog("error", …)` call sites; the ring buffer's MUST-PASS test renders a manifest failure in Diagnostics); in the smokes, failures surface as structured errors (unknown entity → clean 404; failing raw SELECT → error in the Ask response, no crash). Note: the server has no ILogger pipeline by design — errors surface via responses + the client log; the app logs show the requests with **zero unhandled exceptions** across both smokes |
| No console errors in the published-app smoke | **PASS at the level a headless HTTP smoke can check** — both app logs are free of unhandled exceptions/failures across all 82 checks, and every smoke request succeeded or returned its designed error. A real browser-console pass is step 9 of the tomorrow checklist (no live browser is available to this worker) |
| No dead code from the Ask move | **PASS** — AskBlock, its launcher mount, its exclusive imports, and the `.launcher-ask*` CSS are all removed; a tree-wide grep finds no `AskBlock` / `launcher-ask` references left (one provenance comment in AskPanel.tsx excepted) |
| Naming / conventions | **PASS** — new files follow the house pattern (core/body split like direct-entity, dated comments marking new code, no new dependencies, no TFM/package changes) |
| LIBRARY.md updated | **PASS** — floating Ask, default layout, title-bar colors, Ai stub default, and the server-identity behavior are documented; version bumped to 0.3.0 in LIBRARY.md, LIBRARY-CHANGELOG.md (with a compatibility row), and `PANELHOST_LIBRARY_VERSION` |

## Verification — published-app smoke

`dotnet publish -c Release` (91 files, zero node_modules) run in
Production mode against the local scratch PostgreSQL (`paneltest`,
`rvt` schema + seeded public entries/payment_records/accounts/
periods; test-only seed rows and fake test credentials — no real
connection string or password used or recorded). Two runs, same
script, after the final build (identity fix included):

**Picker mode — 40/40 PASS.** Anonymous `/` → 302 to login; picker
sign-in (supervisor) → 302 to `/`; authenticated `/` serves the
shell, byte-identical to /index.html; the bundle carries this
round's markers (`ask-fab`, `tab-tint-mvc`, `tab-tint-direct`,
"Ledger Chart", "Monthly Expenses", `view-ask`, "Signed in as",
"Account/Logout"); `/Account/Me` = supervisor with exactly 18
panels; manifest v1; **Ask answers with the committed stub**
(configured, plain-English search returns the seeded contacts,
"create business" returns its directive, supervisor write executes
through the gate, image attachment accepted); schema data +
master-detail + ER checks (above); all exports; clean 404 and
failing-SELECT error surfaces; **Test User flow** (picker): lands on
the shell, exactly 14 standard panels, no management panels, write
held and unconfirmable by her.

**Password mode — 42/42 PASS.** The same script with fake
`LEDGER_*` values: the password form shows and the picker is NOT
offered; a wrong password gets the generic refusal with no cookie;
supervisor pair → shell + 18 panels; viewer pair (Test User) →
shell + exactly the 14 standard panels; Ask + data + export checks
identical. Zero unhandled exceptions in either run's app log.

Client suite: **481 pass / 0 fail**; `dotnet build` **0/0**;
EfCheck **98/98**.

## Dec 25, 2026 — chart panels added to the seeded sets (Ojas's decision)

The follow-up flagged in item 2 is done. Ojas decided Dec 25,
2026: add both chart panels to the seeded sets — **20 supervisor /
16 standard**.

| File | Change |
|---|---|
| `ReactTemplate/Auth/PanelHostAuth.cs` | `view-ledger-chart` + `view-expense-chart` added to `StandardPanels` (so both seeded users carry them; the supervisor's set is standard + management as before). Standard 14 → 16, supervisor 18 → 20. |
| `tests-ef/EfCheck/Program.cs` | Exact count assertions updated (18 → 20, 14 → 16) + two new membership checks: both seeded sets contain both chart panel ids. |
| `ReactTemplate/ClientApp/tests/user-panels.test.ts` | The mirrored `STANDARD_PANELS` fixture gains the two chart ids; the regular-set length expectation 14 → 16. (LIBRARY.md / LIBRARY-CHANGELOG.md were checked — neither asserts the counts or lists the sets, so neither needed an edit.) |

Verification (Dec 25, 2026, staging):

| Check | Result |
|---|---|
| `dotnet build -c Release` | **0 warnings, 0 errors** |
| EfCheck | **ALL PASS** — "supervisor panel set = standard + management (20, got 20)", "regular panel set = standard only (16, got 16)", both chart-membership checks PASS |
| Client tests | **481 pass / 0 fail** (2,236 expect() calls) — the updated user-panels fixture passes, including the regular user's certified sections now listing both chart panels |
| Scratch DB seed (EF model `EnsureCreated` against the local scratch PostgreSQL) | `test-supervisor`: **20 panels**, charts True/True; `test-user`: **16 panels**, charts True/True — the HasData seed carries the new sets |
| Published-app smoke spot-check (Production, publish output, scratch PostgreSQL) | Anonymous `/` → 302 to login; picker sign-in supervisor → 302 to `/`; `GET /Account/Me` = supervisor with **exactly 20 panels** incl. both chart ids and all 4 management panels; `GET /` → 200; `GET /Panels/Manifest` → 200. Fresh sign-in as the regular user → `/Account/Me` = **exactly 16 panels** incl. both chart ids, **no management panels**. App log: zero exceptions/failures. |

Close/reopen under a hosted sign-in: the mechanism is the
`/Account/Me` profile filter — now verified live above (both
chart ids are in each user's set, so the launcher lists them for
reopening after a close) — and the launcher-side filtering is
pinned by the updated `user-panels.test.ts`. A real-browser
click-through (close tab → reopen from launcher) remains part of
the tomorrow smoke checklist on the PC.

## PC delivery — DELIVERED (Dec 25, 2026)

**Delivery completed — Fri Dec 25, 2026 (morning, ET).** An earlier attempt the same morning (~8:26 AM ET) found OJAS-2N1 offline (connection_state offline, last seen Dec 24, 10:54 PM ET) and delivered 0 files. On the successful run the PC was back online; **all 25 files were delivered** — the 22 from the table below plus the 3 Dec 25 seeded-set files (`PanelHostAuth.cs`, EfCheck `Program.cs`, `user-panels.test.ts`), which are no longer deferred. Per file: the PC copy was uploaded and its sha256 compared with staging; every differing or absent file was written via `files.write` (vm_path), then read back and verified **byte-identical (full sha256 match with staging)** — see the verification table after the file list. `ReactTemplate\Controllers\AccountController.cs` was not touched. No commit, no push.

The first attempt (Dec 24 night) could not run — the PC went offline before the delivery step; nothing was written then. Scope of the completed delivery: ClientApp files + `appsettings.json`, plus LIBRARY.md / LIBRARY-CHANGELOG.md at the repo root (docs the round was directed to update) and the three Dec 25 seeded-set files. Staging sha256 (first 12) per file:

| File | sha256 (first 12) |
|---|---|
| `ReactTemplate\appsettings.json` | 4f51999f89bc |
| `ReactTemplate\ClientApp\src\panels\engine.ts` | 2fedcfdfdf4f |
| `ReactTemplate\ClientApp\src\agent\ask-core.ts` | 99c869be385a |
| `ReactTemplate\ClientApp\src\store\layoutSlice.ts` | e9330d7fa556 |
| `ReactTemplate\ClientApp\src\schema\chart-panels-core.ts` (NEW) | fc810b052e46 |
| `ReactTemplate\ClientApp\src\schema\chart-panels.tsx` (NEW) | d850d76f7654 |
| `ReactTemplate\ClientApp\src\agent\AskPanel.tsx` (NEW) | 47603e46fe50 |
| `ReactTemplate\ClientApp\src\panels\openers.ts` | 7e32af2a3156 |
| `ReactTemplate\ClientApp\src\panels\Launcher.tsx` | ae52899c0bb2 |
| `ReactTemplate\ClientApp\src\panels\ViewPanel.tsx` | 002fc1245a39 |
| `ReactTemplate\ClientApp\src\panels\binding.tsx` | 3980930a778e |
| `ReactTemplate\ClientApp\src\App.tsx` | eb29a634c0c2 |
| `ReactTemplate\ClientApp\src\styles\shell.css` | 3b613d22ff7b |
| `ReactTemplate\ClientApp\src\auth\claims.ts` | b4e4f0ce8e2f |
| `ReactTemplate\ClientApp\src\panels\user-profile.ts` | d4fb63395167 |
| `ReactTemplate\ClientApp\tests\mvc-entities.test.ts` | aa713118da9b |
| `ReactTemplate\ClientApp\tests\ask-floating-layout.test.ts` (NEW) | 59e3bcdd6ad4 |
| `ReactTemplate\ClientApp\tests\chart-panels.test.ts` (NEW) | b1228e320e70 |
| `ReactTemplate\ClientApp\tests\refresh-queue-load.test.ts` (NEW) | c724edf68799 |
| `ReactTemplate\ClientApp\tests\server-identity.test.ts` (NEW) | b0110970c809 |
| `LIBRARY.md` | e6d49bfd3309 |
| `LIBRARY-CHANGELOG.md` | 395ef0b9f96f |
| `ReactTemplate\Auth\PanelHostAuth.cs` (Dec 25: chart panels seeded) | 50a3547593b4 |
| `tests-ef\EfCheck\Program.cs` (Dec 25: counts 20/16 + membership checks) | 796de047b6ce |
| `ReactTemplate\ClientApp\tests\user-panels.test.ts` (Dec 25: mirrored set, 16) | 8cf29fea9ff3 |

Delivery verification — full sha256 of the PC copy read back after writing (identical to staging for every file):

| File | sha256 (full, PC read-back = staging) | Status |
|---|---|---|
| `ReactTemplate\appsettings.json` | `4f51999f89bc54253e72ab4892058e052d3f03e24bfaa546baaba6275dd63fc6` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\src\panels\engine.ts` | `2fedcfdfdf4f0f7a81c78961072bae83f48d81855cbafb0188b50467ff2c158c` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\src\agent\ask-core.ts` | `99c869be385a3421f2f16721bcc371a5e2f1c921dc1a7b91571a7c57f7873570` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\src\store\layoutSlice.ts` | `e9330d7fa5562c48a76d3ec4d6d8c7f1d19f7fbd6e06a6d37e0af27c93c0d0b7` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\src\schema\chart-panels-core.ts` | `fc810b052e46fc89e2cf6738009bcfb1b1babb6d73fcf1bef4406ab4c49b5d7d` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\src\schema\chart-panels.tsx` | `d850d76f7654d3962ae454718d513fb6de7b368abfdbcfb1bb24313ac447ad28` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\src\agent\AskPanel.tsx` | `47603e46fe508fe79a8ff66eae578504761a68479ce50548a51cd4658918eef7` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\src\panels\openers.ts` | `7e32af2a31567d04411f233b8f822888cc3f525069b14db4b1cdd794e15966bc` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\src\panels\Launcher.tsx` | `ae52899c0bb29725c5b1f3aca6ede339d9d3e0920c3bbed22d9c8e70aad09b3d` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\src\panels\ViewPanel.tsx` | `002fc1245a391cb16b1334695bdae0199cf6eaaef2a19b6234dbfeced0f2849f` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\src\panels\binding.tsx` | `3980930a778e6959f8076655d798f354fe7f23bb82dc44dd4d2b1b7e4911834e` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\src\App.tsx` | `eb29a634c0c23cf631d1bcac0d72dbf3d5ec9dd07ece91fd728980fe693eac7a` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\src\styles\shell.css` | `3b613d22ff7b585800a55ba70d295aa2558b727fea15e05704e4e1e1431cdc7b` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\src\auth\claims.ts` | `b4e4f0ce8e2fdf337b6480dc85cb2a3642a6eb3728152c2b22d8edbc87f9e157` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\src\panels\user-profile.ts` | `d4fb633951671c942e7ee64321c353fae0b1aba9385490ad5943a0fa476e3d55` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\tests\mvc-entities.test.ts` | `aa713118da9b61a25b475fed3714e21e9a2246bbc6b91517d01ca88ef1205fdb` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\tests\ask-floating-layout.test.ts` | `59e3bcdd6ad4e55e42d84e6f0d770e017596eb8d89c749b43ba3849bb94b771e` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\tests\chart-panels.test.ts` | `b1228e320e70dcc71b5b596d9bce4a055ceee94f4fa7171a0760c6d98c21896c` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\tests\refresh-queue-load.test.ts` | `c724edf6879908d3a3d94d1d2db640d9f95d4d0de928321238f7f8ff15419040` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\tests\server-identity.test.ts` | `b0110970c8093a915cb20bca47b88070e2bff536bef63005ad9df6b6bc111a2c` | DELIVERED — Dec 25, 2026 |
| `LIBRARY.md` | `e6d49bfd3309af0506017bc93caa5d7059a56c7066ccd8571b91f35a44336cfe` | DELIVERED — Dec 25, 2026 |
| `LIBRARY-CHANGELOG.md` | `395ef0b9f96fde18e1c9935ca7bd07c55fdb8f6a46e04d73805714bc995af059` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\Auth\PanelHostAuth.cs` | `50a3547593b4b9c43b74d628b24742a0d08fcdd44c782772f3801f0fa3cfc5f0` | DELIVERED — Dec 25, 2026 |
| `tests-ef\EfCheck\Program.cs` | `796de047b6cec1734c335343646f9b4272cd5523756119840990e086d900476f` | DELIVERED — Dec 25, 2026 |
| `ReactTemplate\ClientApp\tests\user-panels.test.ts` | `8cf29fea9ff3eb8a1b0e607cccc9c094d907bbb8c086788e8776498720542627` | DELIVERED — Dec 25, 2026 |

## Tomorrow smoke (Fri Dec 25) — Ojas's checklist

Prerequisite: the PC delivery above must land first (ask Dev to run
it when the PC is on), then commit + push from the PC clone and let
the Azure workflow go green — or run locally first with the same
build. Local run, from `C:\Users\ojas_\source\repos\react-view-template\ReactTemplate`:

```
dotnet run
```
(uses your PanelDb user secret; the app listens on
http://localhost:5180 per launchSettings). For the client dev
server as well, in `ReactTemplate\ClientApp`: `npm run dev`
(port 5173). Then, in order:

| # | Do this | Expect |
|---|---|---|
| 1 | Open http://localhost:5180 signed out | You land on the sign-in page (the gate) |
| 2 | Sign in as **ojas** with the password | You land on the **React shell** (not a Contacts page) |
| 3 | Look at the header (top right) and the launcher's sign-in block | Header shows **"Signed in as Ojas · Supervisor"** (your seeded name/role); the launcher shows the same identity with "MVC sign-in" — and **no DEMO SIGN-IN section** anywhere (no Alex Morgan / Sam Lee / Priya Nair) |
| 4 | Look at the default layout | Three panels open, docked: **Entries** list (active), **Ledger Chart**, **Monthly Expenses**. Tab colors: Entries tab is **light blue** (MVC); the two chart tabs are the standard color (predefined) |
| 5 | In the Ledger Chart: switch the chart type (bar → line → point → pie), type a filter word, click Refresh, open the download icon | Chart redraws per type; rows count narrows with the filter; Refresh shows the panel's status line (Refreshing… → updated time); the download menu offers Excel / Word / PDF and the chart report downloads |
| 6 | Open a direct entity panel (launcher → Schema relations on an Entries row, or Ask "open the accounts panel"-style directive) | Its tab is **light green**; related data shows (accounts load; entries-of-account style master-detail works from the Related chips) |
| 7 | Click the **Ask** button (lower right) | Ask opens as a **floating panel**: drag it by its tab, resize it, maximize/restore from its header pair — it stays open while you click other panels. The button disappears while Ask is open and returns when you close the panel |
| 8 | In Ask, type `search contacts for <a name you know>` and run it; then copy an image (e.g. screenshot a region) and **paste** it into the Ask panel, add a prompt, run | Plain-English answer with the matching contacts; the paste shows "Image attached: pasted image" and the run accepts it. No "AI provider not configured" anywhere (the stub is the committed default) |
| 9 | Open the browser DevTools console (F12) and reload | No red console errors |
| 10 | Open the **Workflow** panel and edit something | Editing is **enabled** (you are the supervisor — no "Read-only: sign in as the admin" note) |
| 11 | Sign out from the launcher, then sign in with the **viewer** pair (Neeta's) | Header + launcher show **her** identity (Regular); Workflow and grids are **read-only**; her launcher has **no** Users / Compliance / Diagnostics; an Ask write is held and her Confirm does not execute it |
| 12 | (Hosted check, after the push deploys) Repeat steps 2–8 at https://view.ojas.here | Same results on the live site |

## Ojas's remaining steps

1. When the PC is on, tell Dev to run the PC delivery (above) —
   then commit + push (this round rides with the password login,
   net8 roll-forward, and shell-default work already in the clone).
2. Run the tomorrow smoke checklist.
3. ~~Decide the flagged follow-up: add the two chart panels to
   `PanelHostAuth`'s standard set~~ — **decided and done Dec 25,
   2026** (see the Dec 25 section above; counts are 20 / 16, and
   the three changed files ride in the same pending PC delivery).
