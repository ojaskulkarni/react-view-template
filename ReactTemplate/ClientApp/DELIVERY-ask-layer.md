# DELIVERY — Phase 2: the Ask layer (Extensions.AI / IChatClient) + panel platform round

**Date:** Dec 24, 2026 · **Tree:** React View Template staging (`~/workspace/react-view-template/`) + PC clone (`C:\Users\ojas_\source\repos\react-view-template`) · **Framework: .NET 8 (`net8.0`) throughout** — ReactTemplate, the Ask layer, and the sample host all target net8.0 (the Dec 24, 2026 evening decision; Microsoft.Extensions.AI 10.3.0 has net8.0 builds) · **Library: PanelHost 0.2.0** (`LIBRARY.md`, `LIBRARY-CHANGELOG.md`) · **Deployment:** everything lands in this project only — no new hosting or subdomain; the existing view.ojas.here deployment serves it after Ojas pushes.

**Framing (Ojas, Dec 24, 2026):** the Ask already works in his implementation. This phase ADDS the new AI extensibility interface (Microsoft.Extensions.AI / `IChatClient`) and panel control over the dynamic (manifest) panels — it extends the working pattern; it does not design a new Ask. The system prompt is the one genuinely new design (it existed nowhere — see §4).

**Desktop-first priority:** this is primarily a desktop requirement. Mobile layout comes only where the reused patterns already provide it; no design decision was driven by mobile at the desktop experience's expense.

---

## 1. What was built

**Server (`ReactTemplate/`, net8.0):**
- `POST /Agent/Ask` + `GET /Agent/Ask` (discovery) — an English prompt runs through an `IChatClient` with function calling; the tools are the EXISTING agent contract's operations (search/open/save/delete × the manifest entities), built FROM the contract, and dispatch goes through the same `AgentDispatcher` as `/Agent/Dispatch`. Write-flag semantics are the contract's.
- The **headline flow**: English → a manifest entity's CREATE action → its create form surfaces in a Dockview panel (the server records an `openCreate` directive; the shell opens the panel through the same openers a launcher click uses). Search/open/save/delete are secondary.
- **Provider is configuration-driven** (`Ai:Provider`/`Endpoint`/`Model`/`ApiKey`): an OpenAI-compatible client, or `stub` (the scripted `StubChatClient` test double). Unconfigured → a clear "AI provider not configured" response, never a crash.
- **Confirmation gate** as startup-pulled SETTINGS (`Ask:` section): updates require confirmation by default; confirmer = supervisor role OR entity-level updatable-by access; the save confirmation dialog is part of the same settings. Held writes are returned as `pendingConfirmation` and run only on the confirm round-trip.
- **Visibility flag** (`Ask:Surface` = shown | deemphasized | hidden, default shown): the Ask surface is designed in from the beginning, kept behind the setting until the prompt engineering is finalized.
- **Authentication + access gate (§22)**: sign-in via the standard cookie mechanism, identity mapped to an employee record; the library's startup call seeds TWO test users (supervisor + regular, the PayLedger login pattern) with per-user default panel sets; sign-in gates EVERYTHING in the MVC host (manifest, fragments, contract/dispatch, Ask); the signed-in role feeds the gate (a regular user's confirmation cannot satisfy it).

**Shell (`src/`):**
- The **panel tools**: address panels BY NAME (manifest title / panel id; addressable = manifest entities + open panels), verbs per panel CATEGORY (predefined / mvc / direct), bulk field operations in ONE call (update-all / clear-all / reset-to-defaults over the rendered form's field set — no per-field calls, hundreds of fields OK), open/close by prompt (close on a dirty panel goes through the configured confirmation — the facade's one close path), and the **hands-free validation readout** (panel-mode save errors return as structured field→message data, in the Ask response and as a read-validation-errors tool).
- **Voice controls** on the Ask panel: microphone (dictation into the input) + speaker (reads the latest response aloud, validation readout included).
- **Redux panel data cache** (serve-from-state; explicit refresh or changed-event invalidation only) + the **per-panel processing indicator** from the Redux loading flag; **1,000-record default** per list/master panel.
- **Layout modes** extended: tabbed / docked / **stacked** / **overlay** (the Dashboard's other modes), one minimal Layout menu, focus-or-create in every mode, Save/Load (reload restores the last saved layout), Reset (the existing startup-config behavior, extended across modes). **Left-panel click-to-open** in every section (certified / dynamic / related).
- **Manifest compatibility check** at startup (version validated; mismatch/unreachable degrades to the built-in fallbacks with a launcher notice + a log entry — never silent).
- **Standard error surface**: a failed fragment load shows the retry-able `PanelErrorState` inside the panel (never blank); unhandled panel-body exceptions are caught by the ViewPanel error boundary, logged, and shown the same way; Ask failures answer in plain words.
- **The library log + Diagnostics panel**: a structured, timestamped log in Redux (bounded 500-entry ring) recording panel opens/closes, manifest loads, cache invalidations, Ask dispatches, and every failure path; the Diagnostics panel (certified section) shows manifest status, entities loaded vs fallbacks, cache shape, and the log — filterable to errors only, exportable (Download / Copy).

**Library packaging:** the new code is the generalized standalone **PanelHost** library (v0.2.0) — `LIBRARY.md` carries the boundary, the changelog + compatibility matrix is `LIBRARY-CHANGELOG.md`, and `samples/SampleHost/` is a tiny host with ONE entity (widgets) end-to-end that builds clean and answers its manifest + fragments (verified by curl).

## 2. Dashboard sources ported (do not re-derive)

| Piece | Source in the Dashboard tree | Landed as |
|---|---|---|
| Agent bridge shape (a dispatcher over the declared contract; "the bridge contains no agent intelligence") | `library/dotnet/OjasKulkarni.Dashboard/AskBridge.cs` | `ReactTemplate/Agent/AgentDispatcher.cs` |
| Contract declaration shape (service model: master/linked, relationships, screen forms; "the agent never fills a text box… posts one structured submit on save") | `library/dotnet/OjasKulkarni.Dashboard/Contract.cs` | `ReactTemplate/Agent/AgentContract.cs` (built from the panel manifest) |
| Ask behavior + refusal style ("I couldn't match that to a panel title. Ask me "panels" to see the list.") | host `client/src/App.tsx` (ASK_INTRO ~5033; interpreter; refusals ~5319, ~5756) | `AskService` prompt rules + the stub grammar + shell outcome texts |
| Speaker control (`speakAnswer`: cancel, then speak one utterance; per-answer "Speak answer" button) | host `client/src/App.tsx` ~5796 + ~5901 | `src/agent/ask-voice.ts` (`speakAnswer`, ported) + `src/agent/AskVoiceControls.tsx` |
| Layout modes (`LayoutMode "docked" \| "stacked"`, window arrangement `"tabbed" \| "docked" \| "stacked"`, floating workspace windows) | `library/src/types.ts` :46, :177 | `LayoutMode` extended with stacked + overlay; `panelAddPlacement` + floating groups in the binding |
| Query design (the surface that filters a panel's source) | host `client/src/App.tsx` (`QueryWindow` ~4805, `QueryResultPanel` ~2046) | NOT ported in this phase — it lands with the Phase 3 direct-entity panels; the category verb sets already reserve `editQuery` for predefined + direct panels, and this inventory names the sources so it is reused, not redesigned |
| Chart views | host `client/src/App.tsx` (Recharts `PieChart` ~2141/2357/4340/4778) | NOT ported — no chart view was needed by the forms/Ask work; RVT does not depend on recharts. The reuse lands with Phase 3's direct panels |

**Microphone — checked, not found:** no speech-recognition code exists in the Dashboard tree (searched; its `voice-compat-requirements-2026-12-24.md` is requirement capture only). The dictation wiring in `ask-voice.ts` is therefore NEW, written to the original requirement (Web Speech API; disabled-with-tooltip where unsupported) — see the reuse map, §12.

## 3. Provider configuration

No credentials exist in this environment; nothing is configured by default.

```jsonc
// appsettings.json (or environment variables Ai__Provider etc.)
"Ai":  { "Provider": "", "Endpoint": "", "Model": "", "ApiKey": "" },
"Ask": { "RequireConfirmationForUpdates": true, "ConfirmerRole": "supervisor",
         "SaveConfirmationDialog": true, "Surface": "shown" },
"Auth": { "Mode": "cookie" }   // cookie (default) | windows | none — §22
```

- **Real model:** set `Ai:Endpoint` + `Ai:Model` (+ `Ai:ApiKey` when the endpoint authenticates) to any OpenAI-compatible endpoint. The client is `Microsoft.Extensions.AI.OpenAI` over `OpenAIClient` with that endpoint.
- **Demo/tests:** `Ai:Provider = "stub"` selects the scripted `StubChatClient` — a deterministic grammar over the same tools (create/open/search/save/delete + panel verbs), so the whole English→tool-call→dispatch→summary pipeline runs with no live model.
- **Neither:** `GET /Agent/Ask` reports `configured: false` with the settings + surface; `POST /Agent/Ask` answers `{ ok:false, configured:false, error:"AI provider not configured. …" }`.

## 4. The system prompt (designed in this phase) + rationale

The prompt did not exist anywhere (confirmed Dec 24, 2026) — it is **designed here**, engineered from the agent contract + the panel manifest, and its construction code is **data-driven** (`AskService.SystemPromptText()` interpolates entities, fields, required flags, updatable-by roles, operations + write flags, panel titles, category verb lists, and the live gate settings — no hardcoded entity lists; a manifest/contract change rewrites the prompt). It is served at `GET /Agent/Ask` (`systemPrompt`) for inspection. Full text, exactly as served with the current contract + default settings:

```text
You are the Ask assistant for this application. You work ONLY through the declared contract below — the listed entities, operations, and panel tools. Never invent an entity, a field, or an operation.

HEADLINE FLOW — dynamic entity creation: when the user asks to create, add, or start a new record of an entity ("create business", "new contact", "add a period"), call open_create_panel with that entity key. The shell surfaces the entity's create form in a Dockview panel (focus-or-create); the user fills it there. Do not collect the record's fields in chat unless the user dictates them.

Entities:
- contacts (Contacts POC): fields id, name (required), email (required), phone, company; updatable by: admin
- businesses (Businesses): fields id, name (required); updatable by: admin
- users (Users): fields id, name (required), role (required), contactId; updatable by: admin
- periods (Periods): fields id, businessId (required), label (required), status (required), startsOn, endsOn; updatable by: admin

Data operations (function tools named with '_' for '.'):
- contacts.search: Find contacts by lookup text (name, email, phone, or company, case-insensitive substring). An omitted or blank q returns every contact, in name order.
- contacts.open: Read one contact as the edit form would show it. Omit id (or pass null) for the blank form a new contact starts from.
- contacts.save [WRITE]: Add a contact (no id, or id 0) or modify the contact with the given id. The same validation the edit form applies. Returns the saved record.
- contacts.delete [WRITE]: Delete the contact with the given id.
- businesses.search: Find businesses by lookup text (case-insensitive substring over the text fields). An omitted or blank q returns every business, in display order.
- businesses.open: Read one business as the edit form would show it. Omit id (or pass null) for the blank form a new business starts from.
- businesses.save [WRITE]: Add a business (no id, or id 0) or modify the business with the given id. The same validation the edit form applies. Returns the saved record.
- businesses.delete [WRITE]: Delete the business with the given id.
- users.search: Find users by lookup text (case-insensitive substring over the text fields). An omitted or blank q returns every user, in display order.
- users.open: Read one user as the edit form would show it. Omit id (or pass null) for the blank form a new user starts from.
- users.save [WRITE]: Add a user (no id, or id 0) or modify the user with the given id. The same validation the edit form applies. Returns the saved record.
- users.delete [WRITE]: Delete the user with the given id.
- periods.search: Find periods by lookup text (case-insensitive substring over the text fields). An omitted or blank q returns every period, in display order.
- periods.open: Read one period as the edit form would show it. Omit id (or pass null) for the blank form a new period starts from.
- periods.save [WRITE]: Add a period (no id, or id 0) or modify the period with the given id. The same validation the edit form applies. Returns the saved record.
- periods.delete [WRITE]: Delete the period with the given id.

Panels are addressed BY NAME — the manifest entity titles (Contacts POC, Businesses, Users, Periods) and the titles of currently open panels. Panel tools: open_create_panel, open_record_panel, open_master_panel open panels through the manifest (focus-or-create). panel_action runs a verb on an open panel by name. The verbs a panel supports follow its CATEGORY:
- predefined panels (built-in / chart panels): the full toolbar — open, close, focus, scroll, scrollToTop, scrollToLeft, refresh, filter, editQuery, editRelationships.
- mvc-based panels (the manifest form panels): the form verbs — open, close, focus, scroll, scrollToTop, scrollToLeft, refresh, highlightField, changeField, bulkUpdate, clearFields, resetFields, save, cancel, readValidationErrors.
- direct entity panels (a master entity's referenced entities, from the entity-relationship data): open, close, focus, scroll, scrollToTop, scrollToLeft, refresh, filter, editQuery, openRelated, createRelated.
panel_bulk_update sets MANY fields in ONE call with a field->value map (never call changeField per field on a large form — forms may have hundreds of fields); panel_clear_fields and panel_reset_fields clear or reset a whole form in one call; panel_read_validation_errors returns a form's validation errors as field -> messages.

Rules:
- Writes are marked [WRITE]. Updates require confirmation: a write is HELD until the confirmer (the supervisor role, or a role the entity lists as updatable-by) confirms it; the save confirmation dialog is shown. When a tool reports HELD, tell the user what is waiting and ask them to confirm — never claim a held write happened.
- When a save fails validation, read the errors back field by field so a hands-free user hears exactly what to fix.
- If a request names no entity or panel you know, say so and list the entities — do not guess (the Dashboard Ask's refusal style: "I couldn't match that to a panel title. Ask me "panels" to see the list.").
- Keep replies short and factual: what was called, what came back.
```

**Design rationale:** (1) *Contract-only world* — the model is told to work ONLY through the declared entities/operations/tools, with the Dashboard Ask's refusal style for anything unmatched. (2) *Headline flow first* — creation-into-panel is stated before the data operations, because opening the real form beats collecting fields in chat. (3) *Categories carry the verbs* — the panel-tool section is organized by the three canonical categories so the model never offers a form verb to a chart panel. (4) *The gate is in the prompt* — the confirmation rule is interpolated from the live settings (confirmer role, dialog on/off), and the model is told a HELD write has not happened. (5) *Hands-free readout* — validation failures are to be read back field by field. (6) *Short factual replies* — what was called, what came back.

## 5. Panel tools + the three panel categories

Panels are addressed **by name** — a manifest entity title ("Users"), a panel id, or an open panel's title; resolution runs over the manifest + the open panels (`resolvePanelName` in `ask-core.ts`), never a hardcoded list. The server records directives; the shell executes them (`ask-panels.ts`) through the same openers/facade the launcher's clicks use.

| Verb | predefined | mvc | direct | Notes |
|---|:--:|:--:|:--:|---|
| open / close / focus | ✓ | ✓ | ✓ | close on a dirty panel → the facade's unsaved-changes confirmation |
| scroll / scrollToTop / scrollToLeft | ✓ | ✓ | ✓ | on the panel's scroll root |
| refresh | ✓ | ✓ | ✓ | the body's own load path (indicator + cache rules apply) |
| filter / editQuery / editRelationships | ✓ | — | filter + editQuery | the panel's own toolbar surfaces; Ask focuses the panel and names the surface (query design = the Dashboard's, §2) |
| highlightField / changeField | — | ✓ | — | changeField is a gated update |
| bulkUpdate / clearFields / resetFields | — | ✓ | — | ONE call over the whole field set (below) |
| save / cancel | — | ✓ | — | save is a gated update; cancel = close through the one close path |
| readValidationErrors | — | ✓ | — | structured field→messages (§7) |
| openRelated / createRelated | — | — | ✓ | master-key linked panels (Phase 3 machinery; the verbs + category are in place) |

**Bulk operations:** `panel_bulk_update` carries a field→value map in ONE call; `panel_clear_fields` and `panel_reset_fields` act on the whole form in one call. The field set derives from the RENDERED form in the panel (radio groups collapse to one entry; hidden/submit/button/token inputs are excluded) — never a hardcoded schema — so a form with hundreds of fields costs one call, and unknown field names in a map are reported back, not silently dropped. Survey/radio/select/checkbox fields are set by value (the option's value, as the form posts it) by the same operations.

## 6. The confirmation gate + the visibility flag (settings, not policy)

Startup-pulled from the `Ask` configuration section (and mirrored shell-side from the discovery response):

| Setting | Default | Meaning |
|---|---|---|
| `RequireConfirmationForUpdates` | `true` | Ask-driven updates (contract writes + panel saves) are HELD until confirmed |
| `ConfirmerRole` | `supervisor` | The role that confirms; OR entity-level access (the caller's role is in the entity's `updatableBy`) also allows |
| `SaveConfirmationDialog` | `true` | Whether the save confirmation dialog appears when the gate applies; on confirmation the save proceeds |
| `Surface` | `shown` | Ask visibility: shown / deemphasized (compact toggle) / hidden |

The gate rule lives in exactly two mirrored places: `AskGate.Evaluate` (server, `AskSettings.cs`) and `evaluateGate` (`ask-core.ts`, shell) — same inputs, same decision. The final policy is deliberately NOT hardcoded (Ojas: still to be decided).

**Confirmation standing (Dec 24, 2026):** a confirmation only satisfies the gate when it comes from a caller who could confirm — the confirmer role or entity-level access. A confirmation attempted by a caller with neither (e.g. the seeded regular user) stays HELD, and the Ask confirm round-trip re-issues it as `pendingConfirmation` with the gate's reason instead of running it (§22, UC-35).

## 7. Hands-free flow

1. Ask drives a panel save; the panel-mode save returns the form fragment with validation errors.
2. The errors are parsed into **structured field→message data** (`parseValidationErrors` over the fragments' `data-valmsg-for` spans) and returned in the Ask response (`validationErrors`) and via the `panel_read_validation_errors` tool.
3. The user hears them — the Ask log shows them and the **speaker** reads the latest response (readout included) aloud; the user corrects the named field by voice (changeField / bulkUpdate, gate applies) and re-saves.
4. **Voice controls:** microphone = dictation into the Ask input (Web Speech recognition where available; disabled + tooltip "Voice input is not supported in this browser" where not); speaker = the Dashboard's ported `speakAnswer` (cancel-then-speak). No new runtime dependency — browser APIs only.
5. **Manual exception:** signature panels/fields are NOT voice- or bulk-fillable — they are completed in person; the field model excludes nothing by type, so hosts must keep signature capture out of Ask-driven forms (documented here and in the use-case doc).

## 8. Manifest-driven surface + compatibility

One source of truth: `/Panels/Manifest` drives the launcher's dynamic section AND Ask's entity/operation surface (`AgentContract` is built from `PanelManifest`; the shell's Ask surface is built from the same manifest entities). A manifest change updates both with no shell or prompt change (the prompt is generated). **Compatibility check:** the shell validates the manifest at startup — version must equal `SUPPORTED_MANIFEST_VERSION` (1); parse problems are NAMED (`parseMvcManifestWithProblem`: version, missing field, malformed relations). Degradation (unreachable / HTTP error / incompatible) → built-in fallback entities + a launcher notice in plain words + an error entry in the library log.

## 9. Cache, processing indicator, record default — and the performance contract

- **Cache = maintain-the-state** (Redux Toolkit, `panelDataSlice`): a panel with a ready entry is SERVED FROM STATE as-is — switching panels never implicitly refetches and never shows the indicator. Refresh is explicit (toolbar / Ask verb) or follows the entity's changed event (invalidation drops that entity's entries; a visible panel then refetches — saved data is never served stale after a change).
- **Processing indicator:** a per-panel overlay reading the panel's Redux loading flag; it appears on GENUINE loads only (initial open, refresh, post-change refetch).
- **Record default: 1,000** per list/master panel — `DEFAULT_PANEL_RECORD_LIMIT` in `panelDataSlice.ts`, mirrored server-side by `PanelRequest.DefaultRecordLimit` (the `take` query parameter, capped at 10,000); a panel's own configuration overrides it via `panelRecordLimitSet`.
- **Structure first:** addressing (manifest + open panels), the cache, and the log were defined before the features that use them; startup may take longer (manifest + discovery + warm-up), navigation may not.

### Measured performance (Dec 24, 2026, this VM, localhost)

Server: `dotnet run` (net8.0) on :5180, timed with `curl -w`; shell cache: a bun micro-benchmark over the real slice/parsers. Seed data is small (contacts 6, users 3, businesses 2, periods 4 records), so fragment timings are at the seed sizes with `take=1000` in force — the 1,000 figure is the configured default LIMIT, and the cache figures are at 1,000 held entries.

| Measurement | Result |
|---|---|
| Server startup → first 200 (`/Panels/Manifest`) | **2,049 ms** |
| Manifest fetch (warm) | **~1–5 ms**, 1,220 B (4 entities) |
| First master fragment (cold, first-hit Razor compile) | **69 ms**; warm **1–2 ms** |
| Results fragment, `take=1000` (6 records returned) | **~1–6 ms**, 2,303 B |
| Ask discovery (`GET /Agent/Ask`, incl. generated system prompt) | **~5 ms**, 6,001 B |
| Cache fill: 1,000 entries (started+succeeded pairs) | **160 ms total** (~0.16 ms/entry) |
| **Cached panel switch**: cache-hit lookup (`selectPanelEntry`) | **~0.08 µs** (10,000 lookups in 0.78 ms) — no network, no indicator |
| Per-entity invalidation across 1,000 held entries | **4.4 ms** |
| Parse a 100-entity manifest | **0.54 ms** |

The contract holds by construction and by measurement: a cached switch is one Redux lookup + a render of already-held HTML; the only network loads are first opens, explicit refreshes, and post-change refetches.

## 10. Layout modes, Save/Load/Reset, click-to-open

Modes: **tabbed** (no position — stacks as a tab in the active group), **docked** (own group right of active), **stacked** (own group below — the Dashboard library's mode), **overlay** (own group floated with a cascade offset — the Dashboard's floating workspace windows). The ONE Layout menu gains Stacked + Overlay items (desktop; mobile keeps tabbed presentation, per the existing effective-mode rule). Focus-or-create holds in every mode (an open panel focuses, never duplicates — decided before placement). The persisted envelope IS the save: a reload restores the LAST saved layout; Reset dispatches the existing `layoutReset` (startup config), unchanged in behavior and now spanning the four modes. Every launcher entry in every section (certified, dynamic, related) opens/focus-or-creates on click.

## 11. Error logging (must-pass) + diagnostics

Every failure path writes a timestamped entry with context to the library log (`libraryLog` → `logSlice`, Redux, 500-entry ring, NOT persisted):

| Failure path | Log entry |
|---|---|
| Manifest load / parse / version failure | `error` — source URL, HTTP status or named parse problem |
| Fragment load failure (master + edit bodies, incl. record-gone 404) | `error` — panel id, entity/URL, message |
| Ask dispatch failure (network/HTTP) | `error` — the prompt + message (`postAsk`) |
| Ask directive failure (a panel method throws) | `error` — verb + message; the Ask outcome answers in plain words ("That didn't work (verb): …") |
| Save validation failure | `error` — panel id + field: message list |
| Unhandled exception in a panel body | `error` — panel id + message, via the ViewPanel error boundary, which also renders the standard error state with Retry |

Plus the working events: panel opens/focuses/closes (`panel`), manifest loads with source + entity list (`manifest`), cache invalidations (`cache`), Ask dispatches with call/directive counts (`ask`). **Must-pass test:** `tests/library-log.test.ts` induces a failing manifest fetch and proves the error entry lands in the log AND renders in the diagnostics text (errors-only and full views) — passing (§14).

**Diagnostics panel** ("Library Diagnostics", certified section): manifest source + status + problem, entities loaded vs built-in fallbacks not in the manifest, cache shape (entries / loading / in error), log counts, the log itself with an **Errors only** toggle, and **Download log** / **Copy log** / **Clear log**. All local state — no server round-trips.

## 12. Reuse map (five sources — reuse first, build new only where none has it)

| Piece | Source |
|---|---|
| MVC form pairs, manifest, dual-mode fragments (Phase 1) | (3) the MVC-launching addition itself (Contacts pattern) |
| Agent contract + dispatcher shape | (2) Dashboard Template library (`Contract.cs`, `AskBridge.cs`) |
| Ask behavior, refusals, speaker control | (2) Dashboard Template host (`App.tsx`) |
| Layout modes stacked/overlay, floating windows | (2) Dashboard Template library (`types.ts`) |
| Query design (reserved; lands Phase 3) | (2) Dashboard Template host (`QueryWindow`/`QueryResultPanel`) |
| Panel bodies, launcher, Dockview binding, Redux store patterns | (1) React View Template (existing) |
| Bootstrap look + mobile-rendering patterns | (4) the kulkarni.here common library's patterns, as already embodied in the RVT shell's Bootstrap classes (`btn`, `btn-sm`, form styling) — new views (Ask block, Diagnostics) use the same classes, no new responsive behavior invented |
| Card layout / Bootstrap usage / mobile layout for new views | (5) PayLedger's UI patterns, as embodied in the same shell conventions (section banners, card-like launcher blocks); the Diagnostics view follows the shell's existing section pattern rather than a new card design |
| System prompt | **new** — it existed in NO source (confirmed); designed from contract + manifest (§4) |
| Microphone dictation | **new** — no speech-recognition code exists in any source (searched); written to the requirement over the Web Speech API (§2) |
| Library log + diagnostics, manifest compatibility check, Redux fragment cache in this shape, Ask gate as settings | **new** — no source had them; built to the Dec 24, 2026 requirements on the existing store/manifest seams |

## 13. Adoption simplicity

**The library's public surface is three things**: (1) the manifest endpoint (`GET /Panels/Manifest`), (2) ONE shell hook (the launcher sections + Ask box mount point, plus two one-line store registrations), (3) configuration (`Ai`/`Ask` sections). Everything else is internal.

**Sample-host path — the steps an adopter actually performs** (the fastest integration, `samples/SampleHost` is the worked result):

1. Copy `samples/SampleHost` (or scaffold a net8.0 MVC project) — 1 step.
2. Rename the entity: model + repository + the two view models — the Widget files are the template (≈30 lines each).
3. Copy the Widget controllers/views per entity, changing names + fields.
4. Add one `PanelManifest` entry per entity.
5. Register each repository in `Program.cs` (one line each).
6. Run the MVC app; point the shell at it (`VITE_MVC_BASE_URL`) — the entity appears in the launcher's dynamic section and in Ask with NO shell change.

Six steps, one of them (2–4) being the per-entity repeat. **Flagged as not simply explainable:** the *stub client's grammar* is a test double, not natural-language understanding — with a real provider configured, phrasing is the model's job; with the stub, prompts must follow its documented patterns (create/open/search/save/delete + panel verbs). Everything else in this delivery reduces to the three-item public surface above.

## 14. Tests + coverage (measured)

**Exact counts.** Baseline before Phase 1: **174**. After Phase 1: **214**. After Phase 2 + the auth round (final): **324 pass / 0 fail, 1,753 assertions** (`bun test`). `npm run build` ✓; `npx oxlint src tests scripts` **0 warnings / 0 errors**; `dotnet build` **0 warnings / 0 errors** (net8.0). Sample host builds 0/0 and was curl-verified (manifest + master fragment).

**New Phase 2 tests by area (110):**

| File | Tests | Covers |
|---|---:|---|
| `tests/ask-contract.test.ts` | 4 | manifest-driven Ask surface; contract↔manifest agreement |
| `tests/ask-gate.test.ts` | 9 | the settings-driven gate (held / supervisor / entity access / confirmed-by-confirmer / **regular user's confirmation stays held** / gate-off / dialog flag) |
| `tests/ask-bulk.test.ts` | 5 | bulk update / clear / reset over a 250-field form in one call |
| `tests/ask-validation.test.ts` | 4 | structured validation readout from fragments |
| `tests/ask-panels.test.ts` | 18 | name resolution, category gating, executor verbs, dirty-guard close, open/close by name |
| `tests/panel-data.test.ts` | 5 | serve-from-state cache, invalidation, indicator flag, 1,000 default |
| `tests/layout-modes.test.ts` | 9 | placements per mode, Save/Load/Reset, click-to-open per section |
| `tests/library-log.test.ts` | 9 | log slice + ring bound, bridge, **must-pass induced error**, compatibility degradation, diagnostics render, Ask error surface |
| `tests/ask-voice.test.tsx` | 8 | speaker (mocked synthesis), mic wiring (mocked recognition), controls render, visibility flag |
| `tests/ask-layout-modes.test.ts` | 6 | **the Ask × Layout group, reported separately below** |
| `tests/auth-gate.test.ts` | 4 | signed-out routing (sign-in URL, 401 handling) + the manifest-401 path (status, log, routing) |
| `tests/user-panels.test.ts` | 9 | the two-user scenario: panel sets as data, per-user section filtering, the profile loader, the regular user's limits |
| `tests/mvc-entities-generated.test.ts` | 21 | **GENERATED per-entity tests — their own group, below** |

**Generated-per-entity tests (automatic test cases, Dec 24, 2026):** when an entity/form is added (via the manifest or schema generation), its test cases are added AUTOMATICALLY — `scripts/generate-entity-tests.ts` generates `tests/mvc-entities-generated.test.ts` from the manifest entity definitions, following the Contacts test pattern: manifest entry present + parses, master/results/open/create fragment URLs, tab open/focus behavior, panel save/delete outcome, per-entity changed bus — 5 tests × 4 entities + a freshness check (the generated key list vs the live entity list; it FAILS when an entity lacks generated tests). **A new entity without its generated tests is not complete.** Phase 3's schema-generated entities enter through the same generator.

**Ask × Layout group (Ojas's explicit thorough-testing ask): 6 / 6 pass** — Ask-driven open-by-prompt, create-into-panel, re-open-focuses, verbs-by-name, and close-by-prompt exercised in EACH of tabbed / docked / stacked / overlay (4 tests), reset-layout with Ask-opened panels present (1), processing indicator during an Ask-driven refresh (1). The quality bar was the Dashboard trio — processing icon on load, left-panel click-to-load, simple reset layout — all three are covered by this group plus UC-23/UC-27.

**Coverage (measured, `bun test --coverage`):** all files **86.26% functions / 88.61% lines**. New library code: `ask-core.ts` 96.55 / 98.11 · `diagnostics-core.ts` 100 / 100 · `panelDataSlice.ts` 100 / 100 · `mvc-manifest.ts` 100 / 98.87 · `mvc-core.ts` 100 / 99.22 · `user-profile.ts` 100 / 96.36 · `logSlice.ts` 83.33 / 96.00 · `ask-voice.ts` 75.00 / 69.05 (uncovered: the live-browser env reader) · `ask-panels.ts` 80.00 / 55.00 (uncovered: the DOM form-I/O ranges — exercised through panel handles in tests, not a real DOM; stated, not hidden).

**Use-case → test mapping:** UC-01…UC-35 live in `USE-CASES-ask-panels.md` (blank template at the top, Panel category field per case), each naming its covering tests; the per-area table above is the index. Scenario coverage: **35 / 35 use cases have tests** (UC-33/34/35's server halves are the §22 curl record; their shell halves are in `auth-gate`/`user-panels`/`ask-gate`).

**Spec-driven test changes (disclosed):** (1) `tests/mvc-entities.test.ts`'s certified-list expectation gained `"view-diagnostics"` — the approved Diagnostics panel joined `PANEL_REGISTRY`; the assertion's intent (certified = the registry, no MVC panel in it) is unchanged. (2) The gate's confirm semantics tightened per the Dec 24, 2026 regular-user limit (§6): `tests/ask-gate.test.ts`'s "explicit confirmation proceeds for any caller" became "confirmation from the confirmer role proceeds" + a new held-for-regular test, and `tests/ask-panels.test.ts`'s held-changeField case now confirms as supervisor (its regular-confirm step asserts the hold). Both gate mirrors (server + shell) implement the tightened rule identically.

**Curl verification (Dec 24, 2026, `dotnet run` on :5180):** unconfigured — discovery (configured:false, settings incl. `surface:"shown"`, 4 entities, 16 operations, system prompt 5,186 chars), POST → not-configured shape; contract (4 entities, 16 operations, original contacts shape intact); dispatch (search/save-validation/unknown-op refusal). Stub run (`Ai__Provider=stub`) — "create business" → `openCreate` directive; "search contacts for harbor" → 2 hits via the dispatcher; gated save held as `regular`, saved as `admin`/`supervisor`, confirm round-trip saved; invalid save → structured `validationErrors`; "scroll the Users panel to the top" → scrollToTop directive; "delete contact 6" as regular → held. `take` — results with `take=1` → 1 row, without → all. **Auth round (§22):** every surface 401 unauthenticated; sign-in as each seeded user → cookie → all surfaces 200; `/Account/Me` panel sets exact per user; the regular session's gated save held and her confirm attempt re-held with nothing written; the supervisor's confirm executed; sign-out → 401 again; `Auth:Mode=none` → manifest 200 unauthenticated (pre-auth behavior preserved).

## 15. Comparison with real-life practice (grounded in the Dec 24, 2026 research report)

Source: `~/workspace/research_notes/dockable-ui-patterns-angular-react-20261224-2019/report.md` (web-research agent's report; its facts are index-level reads of primary docs, cited there).

- **Hosting mechanism:** the report's central finding is that server-rendered **fragment injection is the winning standard** for hosting MVC forms in dockable shells (not iframes, not micro-frontends) — dual-mode actions, shared partials, a small shell-side bridge, panel-mode POSTs returning fragments + `HX-Trigger` instead of bare redirects. This implementation is exactly that shape (Phases 1–2), including the report's edge cases: restored panel for a deleted record → the "no longer exists" state; fragments carry no scripts; the shell owns scripting.
- **Dockview:** the report finds Dockview still the default choice in late 2026 (v8.11.1, MIT core, ~1.09M weekly downloads; Golden Layout dormant, FlexLayout/rc-dock React-only alternatives). This work stays on Dockview and uses its documented focus-or-create + serialization patterns (versioned envelope — the report's own persistence advice).
- **Agent split:** the report's "single most important design point" is the two-way tool split — *data tools server-side* (MAF `AIFunction`s over the service layer) and *UI tools in the browser* (only the browser holds the DockviewApi). This implementation matches: contract tools execute server-side through the dispatcher; panel directives execute in the browser session through the openers/facade. **Writes get human approval** in the report's pattern (`ApprovalRequiredAIFunction`) — here, the settings-driven confirmation gate plays that role, with the held call + exact arguments surfaced before anything runs.
- **Differences, stated plainly:** no MCP server and no AG-UI transport — the Ask runs in-process (`IChatClient`) and directives ride the Ask response, which is the right weight for a single-host library; the report notes no off-the-shelf "agent drives Dockview" product exists, so every real implementation composes these pieces itself. If an external/cross-process agent is ever required, the contract + dispatcher are the MCP-tool surface waiting to be exposed, and the directive channel is the piece to re-plumb over AG-UI.

## 16. New runtime dependencies (complete list)

| Dependency | Where | Justification |
|---|---|---|
| `Microsoft.Extensions.AI` 10.3.0 | ReactTemplate (net8.0) | The mandated AI extensibility interface (`IChatClient`, function calling) |
| `Microsoft.Extensions.AI.OpenAI` 10.3.0 | ReactTemplate (net8.0) | The OpenAI-compatible provider client for `Ai:Endpoint`/`Model` |
| `Microsoft.AspNetCore.Authentication.Negotiate` 8.0.34 | ReactTemplate (net8.0) | The preferred network (Windows) sign-in scheme, enabled by host configuration (`Auth:Mode=windows`, §22). 8.0.34 is the patched 8.0.x line — 8.0.11 raised NU1903 vulnerability warnings (the build is 0-warning with 8.0.34). The cookie sign-in itself is in-box framework, no package |
| `Microsoft.EntityFrameworkCore` 8.0.11 + `Npgsql.EntityFrameworkCore.PostgreSQL` 8.0.11 | ReactTemplate (net8.0) | The data layer (§22.6): EF Core over the configured connection string, Npgsql provider for the hosted PostgreSQL database. Test-only exception: `Microsoft.EntityFrameworkCore.InMemory` 8.0.11 in `tests-ef/EfCheck` — never shipped as runtime |

Shell: **none** — voice uses the browser's Web Speech APIs; cache/log use the already-present Redux Toolkit; diagnostics uses the platform Blob/clipboard. Sample host: none.

**Packaging rule (explicit):** no deployment artifact or delivered package includes `node_modules` — ever (the PayLedger artifact-quota lesson). The shell ships as source + built `dist/`; consumers install on their side. **Hosting arrangements:** (a) separate shell (dev: Vite :5173 + MVC :5180, dev CORS) and (b) **in-MVC hosting** (same-origin: build the shell, copy `dist/` into the MVC project's `wwwroot/`, `VITE_MVC_BASE_URL` = the app's own origin or empty, no CORS policy — a single MVC app deploy). Both run identical library code. Procedures: `LIBRARY.md`.

## 17. Build + deploy, end to end (no missing steps)

### 17.1 Prerequisites

- .NET SDK 8.0+ (`dotnet --list-sdks` shows an 8.0.x), Node 20+ or Bun 1.x, a git checkout of this tree. Nothing else: no Azure, no external services, no AI provider account (the stub covers Ask).

### 17.2 The library (PanelHost 0.2.0)

The library is source, in-tree — there is no separate library build step:

- Server half: `ReactTemplate/Agent/*.cs` — compiles as part of the MVC project (17.3).
- Shell half: `src/agent/*`, `src/panels/mvc-*`, `src/panels/diagnostics*`, `src/store/panelDataSlice.ts`, `src/store/logSlice.ts`, `src/store/log.ts` — compiles as part of the shell build (17.4).
- Its tests are the repo's suite (17.5). Version + compatibility: `LIBRARY-CHANGELOG.md`.

### 17.3 The MVC project (ReactTemplate, net8.0)

```bash
cd ReactTemplate
dotnet restore        # pulls Microsoft.Extensions.AI(.OpenAI) 10.3.0 from NuGet
dotnet build          # 0 warnings / 0 errors expected
dotnet run            # http://localhost:5180 — manifest, fragments, contract, Ask
```

Configuration is `appsettings.json` (`Ai`, `Ask`, `Auth` sections, §3) or the same keys as environment variables (`Ai__Provider=stub` etc.). **The data layer additionally requires `ConnectionStrings:PanelDb`** (§22.6: user secrets/appsettings locally, the App Service Configuration setting on Azure; the value is never in the repo) — without it the app stops at startup with the reason, by design. The EF behavior is verified without a string by the test-only project: `dotnet run --project tests-ef/EfCheck` (17/17 checks against the EF in-memory provider).

### 17.4 The client app (the React shell)

```bash
# from the tree root
npm install           # or: bun install — creates node_modules LOCALLY only (never shipped, §16)
npm run build         # type-check + Vite build → dist/ (3 files, ~1.2 MB measured)
npm run dev           # dev server on :5173 (the dev arrangement, 17.6)
```

`VITE_MVC_BASE_URL` (build-time env) names the MVC origin; default `http://localhost:5180`.

### 17.5 Tests + checks (all must pass)

```bash
bun test              # 324 pass / 0 fail expected (or: npm test, if wired)
npx oxlint src tests  # 0 / 0
dotnet build          # in ReactTemplate/ — 0 / 0
```

### 17.6 Deploy — production is the MVC-carried arrangement

**The MVC project deploys the React app; the React template never deploys the MVC project.**

1. Build the client for the target origin: `VITE_MVC_BASE_URL=<the MVC app's own origin, or empty> npm run build`.
2. Copy the client output INTO the MVC project: `cp -r dist/* ReactTemplate/wwwroot/` (the shell's `index.html` + assets land beside the existing `wwwroot/css/site.css`; serve `index.html` as the SPA fallback for non-MVC routes in the host's `Program.cs` — in the reference host the shell is reached at its own route; a same-origin host adds the standard SPA fallback mapping).
3. Remove/skip the dev CORS policy for production (same-origin needs none).
4. Publish ONCE: `dotnet publish ReactTemplate -c Release -o <out>` and deploy `<out>` to the host (for Ojas: his existing view.ojas.here pipeline for this project — no new hosting was created by this work).
5. **Package leanness (verifiable):** the published package contains ONLY the publish output. Measured Dec 24, 2026 (framework-dependent Release publish, before the shell copy, WITH the auth round): **36 files, 8.8 MB** — `ReactTemplate.dll` + dependency dlls (incl. the two Extensions.AI assemblies + OpenAI + Negotiate), `appsettings.json`, `web.config`, `wwwroot/css/site.css`, runtime files. With the shell copied into `wwwroot`: **≈39 files, ≈10.0 MB**. The package must contain **no `node_modules`, no `bin/`/`obj/` copies beyond the publish output itself, no duplicated build output, no test files, no stray artifacts** — verify with `find <out> -type f | wc -l` + `du -sh <out>` against the figures above. (Optional extra trim: the `.pdb` can be dropped with `<DebugType>none</DebugType>`; it is included by default and harmless.)

**Dev arrangement (not a deploy):** the two local processes of §21 — Vite dev server + `dotnet run`, cross-origin under the dev CORS policy.

### 17.7 The Dashboard folder pieces (for the later reintegration)

The Dashboard Template tree (`~/workspace/react-dashboard-template/`) is a SEPARATE artifact with its own builder pipeline — **do not build or edit it from this tree** (its `AGENTS.md` governs it; this phase only READ its sources). What the reintegration (§20.2) touches, factually:

- `source/react-dashboard-template/library/dotnet/OjasKulkarni.Dashboard/` — the .NET library project (`AskBridge.cs`, `Contract.cs`, `DashboardUi.cs`, csproj targeting **net8.0** — the same framework as this library, by design). In a Dashboard-based MVC host it is included as source in the host's solution and builds with the host (`dotnet build` of the host solution).
- `source/react-dashboard-template/client/src/App.tsx` — the host Ask implementation the patterns were ported FROM; the reintegration updates the host through that artifact's own change process, not by hand-editing from here.
- The Dashboard artifact's own build (`bun run build` → `build:server` + `build:client`, per its `package.json`) runs inside its own pipeline when its maintainers ship it — it is not a step in THIS project's deploy.

## 18. Files changed (status markers)

**Server — new:** `ReactTemplate/Agent/AskSettings.cs`, `AgentContract.cs`, `AgentParams.cs`, `AgentDispatcher.cs`, `ContractTool.cs`, `DirectiveTool.cs`, `StubChatClient.cs`, `AskService.cs`, `ReactTemplate/Controllers/AskController.cs`. **Auth round — new:** `ReactTemplate/Auth/PanelHostAuth.cs` (the library startup call + seeded users + panel sets), `ReactTemplate/Auth/EmployeeDirectory.cs`, `ReactTemplate/Controllers/AccountController.cs` (seeded-user sign-in + `/Account/Me`), `ReactTemplate/ViewModels/AccountViewModels.cs`, `ReactTemplate/Views/Account/Login.cshtml`. **Removed in the auth rework:** the Identity-era `Data/AppDbContext.cs`, `Views/Account/Register.cshtml` (deleted — the create-account path is a documented design, §22, not an implementation).
**Server — existing/extended:** `ReactTemplate/ReactTemplate.csproj` (net8.0 retarget + the package references), `ReactTemplate/Program.cs` (settings binding + registrations + the one-line `builder.AddPanelHostAuth()` + the EF data-layer registration), `ReactTemplate/appsettings.json` (`Ai`/`Ask`/`Auth` sections + the empty `ConnectionStrings:PanelDb` key), `ReactTemplate/Controllers/AgentController.cs` (delegates to the dispatcher; contract extended to all entities), `ReactTemplate/Agent/AskService.cs` (a refused confirm re-issues as held), `ReactTemplate/Views/Shared/_Layout.cshtml` (sign-in/user/sign-out nav), the four master controllers + `Support/PanelRequest.cs` (the `take`/1,000-record default). **EF round — new:** `ReactTemplate/Data/PanelDbContext.cs` (context + row entities + employee seed), `ReactTemplate/Services/EfRepositories.cs` (the four EF repositories behind the unchanged interfaces), `tests-ef/EfCheck/` (test-only verification project). **Removed in the EF round:** the four in-memory repository classes (`Services/ContactRepository.cs`, `BusinessRepository.cs`, `UserRepository.cs`, `PeriodRepository.cs` — deleted; interfaces unchanged).
**Shell — new:** `src/agent/ask-core.ts`, `src/agent/ask-panels.ts`, `src/agent/ask-client.ts`, `src/agent/ask-voice.ts`, `src/agent/AskVoiceControls.tsx`, `src/store/panelDataSlice.ts`, `src/store/logSlice.ts`, `src/store/log.ts`, `src/panels/diagnostics-core.ts`, `src/panels/diagnostics.tsx`, `src/panels/user-profile.ts` (the signed-in profile + panel-set filtering).
**Shell — existing/extended:** `src/panels/Launcher.tsx` (Ask block + voice + surface modes + manifest notice + profile-shaped sections), `src/panels/mvc-bodies.tsx` (cache, indicator, handles, error state, logging, 401 routing), `src/panels/mvc-manifest.ts` (compatibility status + parse problems + load logging + 401 path), `src/panels/mvc-core.ts` (signed-out routing helpers: `mvcSignInUrl` / `handleMvcUnauthorized`), `src/agent/ask-client.ts` (401 routing on discovery + Ask POST), `src/agent/ask-core.ts` (gate mirror — confirmation standing), `src/panels/binding.tsx` (stacked/overlay placement + panel logging), `src/panels/engine.ts` (placement per mode), `src/panels/ViewPanel.tsx` (error boundary + diagnostics dispatch), `src/store/store.ts` (panelData + log slices), `src/store/layoutSlice.ts` (four modes + diagnostics registry entry), `src/styles/shell.css` (overlay/indicator/Ask/voice styles).
**Tests — new:** `tests/ask-contract.test.ts`, `tests/ask-gate.test.ts`, `tests/ask-bulk.test.ts`, `tests/ask-validation.test.ts`, `tests/ask-panels.test.ts`, `tests/panel-data.test.ts`, `tests/layout-modes.test.ts`, `tests/library-log.test.ts`, `tests/ask-voice.test.tsx`, `tests/ask-layout-modes.test.ts`, `tests/auth-gate.test.ts`, `tests/user-panels.test.ts`, `scripts/generate-entity-tests.ts` + `tests/mvc-entities-generated.test.ts` (GENERATED). **Existing/extended:** `tests/mvc-entities.test.ts` (certified list +diagnostics, §14), `tests/ask-gate.test.ts` + `tests/ask-panels.test.ts` (confirm-standing semantics, §14).
**Docs — new:** `LIBRARY.md`, `LIBRARY-CHANGELOG.md`, `USE-CASES-ask-panels.md` (extended to UC-32), `samples/` (README + SampleHost, 20 files), this note. **Existing/unchanged:** everything else in the tree, including ALL predefined panel bodies, chart configurations, view/data-source mappings, and lookup setups (§21).

## 19. For Copilot reintegration (do-not-re-add inventory)

When GitHub Copilot (Sol / Luna) integrates this library into the Dashboard-based implementation, these pieces ALREADY EXIST — do not re-implement them:

| Already implemented | Where | Do not re-add |
|---|---|---|
| Panel openers (focus-or-create, all modes) | `src/panels/openers.ts`, `src/panels/binding.tsx` (`openPanel`), `src/panels/engine.ts` (`panelAddPlacement`) | a second open path, per-entity openers |
| Fragment loading + the standard error state | `src/panels/mvc-bodies.tsx` (`MvcMasterBody`/`MvcEditBody`, `PanelErrorState`) | per-entity panel bodies, another error component |
| Manifest parsing (+ compatibility status, named problems) | `src/panels/mvc-manifest.ts` | a second manifest client, hardcoded entity routes |
| Ask dispatch (one execution path) | `ReactTemplate/Agent/AgentDispatcher.cs` (+ `AgentContract.cs`) | a parallel Ask-only data path, per-operation handlers |
| The confirmation gate (one rule, two mirrors) | `AskGate.Evaluate` (server) + `evaluateGate` (`ask-core.ts`) | hardcoded confirmation policy anywhere |
| Panel cache + indicator | `src/store/panelDataSlice.ts` + `PanelProcessingOverlay` | component-local caches/loading flags |
| The library log | `src/store/logSlice.ts` + `libraryLog` (`src/store/log.ts`) | console-logging, a second log store |
| Query design (Dashboard's own) | Dashboard host `client/src/App.tsx` (`QueryWindow`, `QueryResultPanel`) | a new query designer (Phase 3 reuses it) |
| Voice speaker | `src/agent/ask-voice.ts` (ported from the Dashboard's `speakAnswer`) | a second TTS path |
| Layout Save/Load/Reset | `src/store/layoutSlice.ts` (persisted envelope + `layoutReset`) | another persistence mechanism; **any undo feature (deliberately absent)** |
| Authentication + the access gate + seeded users | `ReactTemplate/Auth/PanelHostAuth.cs` (the ONE startup call) + `EmployeeDirectory.cs`; shell: `src/panels/user-profile.ts` + the 401 routing in `mvc-core.ts` | host-side seeding, a second auth mechanism, per-controller `[Authorize]` sprawl (the fallback policy is the gate) |
| Per-entity tests | `scripts/generate-entity-tests.ts` → `tests/mvc-entities-generated.test.ts` | hand-written per-entity test blocks (regenerate instead) |

Header comments in every new library file point back to this inventory.

## 20. Adoption instructions (step-by-step)

### 20.1 Into this tree (the reference host) — already done; to re-apply on a fresh checkout

1. `dotnet build` in `ReactTemplate/` (restores the packages; net8.0).
2. Confirm `appsettings.json` carries the `Ai` (empty) + `Ask` (defaults incl. `Surface`) + `Auth` (`Mode: cookie`) sections, and `Program.cs` carries the ONE library auth call `builder.AddPanelHostAuth()` (it seeds the test users — no host seeding code exists or is needed).
3. `bun install && bun test && npm run build` at the root — the suite (324) must be green before anything else.
4. Set `Ai__Provider=stub` and smoke per §21 (sign-in first — the gate is on).

### 20.2 Into a Dashboard-based implementation (the reintegration)

1. **Server:** copy `ReactTemplate/Agent/` into the Dashboard host's MVC project (net8.0 — the Dashboard dotnet library already targets net8.0); add the two package references (10.3.0); bind the `Ai`/`Ask` sections; register settings + `AgentDispatcher` + `AskService` in `Program.cs` (the reference block copies as-is); mount `AskController` + the manifest endpoint with the host's OWN `PanelManifest` (the host's entities — the contract, tools, and prompt regenerate from it).
2. **Auth:** copy `ReactTemplate/Auth/` + `AccountController` the same way; add the Negotiate package (8.0.34) if the host will use `Auth:Mode=windows`; make the ONE `builder.AddPanelHostAuth()` call; replace the seeded users with the host's employee store behind `EmployeeDirectory.FindByAccount` when the host goes to real network sign-in (§22's swap point). **The concrete two-tier example is Ojas's own PayLedger**: his login is the supervisor login and his sister's is the standard user login — the seeded model here (supervisor = standard defaults + management panels; regular = standard defaults only, no supervisor actions) mirrors that working arrangement exactly. Adopt the tiers the same way; finer per-user/per-entity access comes later, on review.
2. **Contract:** build the host's `AgentContract` entities from ITS manifest, exactly as here — do not port the reference host's entity list.
3. **Shell:** copy the shell-half files (§18) into the Dashboard client tree; register `panelDataSlice` + `logSlice` + `registerLogDispatch` in its store; mount the launcher sections + Ask block at its navigation hook; include the CSS block. The Dashboard host's existing panels become the PREDEFINED category — their view/data-source mappings, chart configurations, and lookup setups are NOT touched (§21).
4. **Voice:** the Dashboard Ask panel already has `speakAnswer` — wire its Speak button to the same `ask-voice.ts` logic (or keep the host's, they are the same code); add the mic + controls from `AskVoiceControls.tsx`.
5. **Verify:** the library tests against the host tree, the host's own suite, the §14 curl checks, one create-into-panel flow per category.
6. **Deploy:** the Dashboard host's own MVC-carried arrangement (§17.6 applies unchanged: client build → host `wwwroot` → one publish; no `node_modules` in the package).

### 20.3 Library procedures (add a feature / include / create new project / upgrade)

`LIBRARY.md` carries the four procedures in full; the new-project procedure ends with the MVC-carried deploy (§17.6), and the upgrade procedure re-copies `dist/` into `wwwroot/` before the single publish. The sample host (§13) is the worked fastest path.

## 21. Preserved wiring, no-undo, and smoke steps

**Preserved wiring (explicit):** the existing panels' view/data-source mappings, chart configurations, and lookup setups were left UNTOUCHED by this phase — the predefined bodies, the domain data layer, and the Phase 1 MVC wiring are unchanged; the full suite (174 baseline tests included) stays green. **No undo** exists anywhere in this work: layout history means only that panels can be closed and reopened (restored); no action-undo was built or ported.

### Smoke steps (dev environment — two local processes only)

**Nothing beyond the two local processes is required**: no Azure, no external services, no live AI provider — the stub `IChatClient` covers Ask end-to-end.

1. Terminal 1: `cd ReactTemplate && Ai__Provider=stub dotnet run` (listens on :5180; on Windows PowerShell: `$env:Ai__Provider="stub"; dotnet run`).
2. Terminal 2: `npm run dev` at the tree root (shell on :5173).
3. **Sign in first** (the access gate is on): open `http://localhost:5180/Account/Login`, pick **Test Supervisor**, Sign in. (Signed out, every surface answers 401/redirect — that IS the gate working; the shell routes you to this page itself.) Then open the shell. The launcher shows the certified section, the dynamic MVC panels (Contacts POC, Businesses, Users, Periods), the Diagnostics panel (a management panel — visible because you are the supervisor), and the Ask block.
4. Sign out (MVC layout header) and sign back in as **Test User**: the launcher now shows the standard panels only — no Users, Compliance, or Diagnostics entries. Sign back in as the supervisor for the remaining steps.
4. Click **Users** (dynamic section) — the master opens; click **Open** on a row — the edit panel opens focus-or-create; switch layout modes (Layout menu: Tabbed/Docked/Stacked/Overlay) and re-open — it focuses, never duplicates.
5. In Ask, type `create business` → the Businesses create form opens in a panel. Type `search contacts for harbor` → the answer reports 2 contacts. Type `save business name=Smoke Co` (as the shell's regular demo user) → the update is HELD with a Confirm button; confirming AS the regular user stays held (her standing cannot satisfy the gate) — switch the shell's demo user to the supervisor and confirm → it runs. Type `scroll the Users panel to the top` → the panel scrolls.
6. Click the **mic** button and dictate a prompt (Chrome/Edge); click the **speaker** button after an answer to hear it read back.
7. Open **Library Diagnostics** (certified section): the manifest shows loaded, the log shows the session's opens/Ask dispatches; toggle **Errors only**; Download the log.
8. Layout → **Reset layout** → the startup layout returns. Reload the page → the layout you left is restored (the persisted envelope is the save; Reset rewrote it to the startup config).
9. Stop the MVC app and reload a panel: the panel shows the retry-able error state (never blank), the launcher shows the manifest notice, and Diagnostics logs the failure.
10. When satisfied: build both halves (§17.3–17.4), run the checks (§17.5), then commit and push.

## 22. Authentication, the access gate, and the seeded users (Dec 24, 2026)

### 22.1 The mechanism — the same one as MVC network authentication

Sign-in is an **HTTP sign-in cookie** (the standard ASP.NET Core cookie authentication scheme) carrying the identity/claims of an **EMPLOYEE record** (`ReactTemplate/Auth/EmployeeDirectory.cs`): name + role claims. This is deliberately the same mechanism a network sign-in feeds — only the identity SOURCE differs by mode. This build does **not** check any network identity.

Modes (`Auth:Mode`, host configuration; registration lives in ONE library startup call, `builder.AddPanelHostAuth()` in `ReactTemplate/Auth/PanelHostAuth.cs`):

| Mode | What it is | Status here |
|---|---|---|
| `cookie` (default) | The standard sign-in cookie, issued by the sign-in page for a seeded user | **Working** — the whole pipeline (roles, gate, panel sets) runs on it |
| `windows` | **PREFERRED where the host supports it**: network sign-in via Windows authentication (Negotiate); the authenticated account maps through `EmployeeDirectory.FindByAccount` into the same cookie + claims | Wired as host configuration (scheme + gate registered); needs a Windows host to exercise |
| `none` | No authentication, no gate (the pre-auth POC behavior; the Ask role comes from the request) | Working (curl-verified) |

### 22.2 The seeded users — part of the library, not the host

The library's startup call seeds the employee directory; **any host that includes the library gets the seeded users automatically — the host writes no seeding code**. Two users, mirroring the **PayLedger logins** (the owner's login is the supervisor login; his sister's is the standard user login — §20.2):

| Seeded user | Account | Role | Default panel set |
|---|---|---|---|
| Test Supervisor | `TEST\supervisor` | `supervisor` | Standard defaults **PLUS** management panels (15 entries) |
| Test User | `TEST\user` | `regular` | Standard defaults only (11 entries) |

- **Standard defaults** (a defined set, NOT empty — the regular user's daily-workflow panels): certified Periods, Workflow, Contacts, Businesses, Document Library, Communication, Contact Directory, Search + the MVC masters for Contacts, Businesses, Periods.
- **Management panels** (supervisors only, on top): certified Users, Compliance Report, Library Diagnostics + the Users MVC master.
- The panel set is **data on the employee record** (`Employee.Panels`, launcher entry ids) so it can grow; finer per-user/per-entity access features come AFTER this build is reviewed — deliberately not built now.
- **The regular user has NO supervisor actions**: no management panels in her set, and her sign-in cannot satisfy the supervisor confirmation gate — her gated writes are held, and a confirmation attempted as her stays held (§6, UC-35).
- Roles are read **from the employee table after sign-in** (`GET /Account/Me` serves the signed-in employee: name, account, role, panel set; the shell shapes its left panel from it). Down the line the same flow runs on claims — **the flow stays identical, only the source changes**.
- The seeded users are a **dev/test fixture**: a production host replaces them with the real network identity source (below) and its own employee store.

### 22.3 The access gate — sign-in gates EVERYTHING

In the `cookie`/`windows` modes the startup call installs a **fallback authorization policy**: every endpoint requires an authenticated user — `/Panels/Manifest`, the panel fragments, `/Agent/Contract`, `/Agent/Dispatch`, `/Agent/Ask`, and `/Account/Me` included. A signed-out user gets access to **none** of it; only the sign-in page is anonymous (`[AllowAnonymous]` on `AccountController`; `Me` carries `[Authorize]`). Challenges fit the surface:

- **Page requests** → 302 redirect to `/Account/Login` (with the local return URL).
- **Data calls** (the `/Agent` + `/Panels` endpoints, and any panel-mode fragment request) → **401**. The shell handles it by routing the user to the sign-in page instead of showing broken panels: every MVC fetch path (manifest, fragments, form POSTs, Ask discovery/POST) funnels its status through `handleMvcUnauthorized` (`mvc-core.ts`), and the manifest loader names the state ("not signed in") in its status + the library log.

**Curl record (Dec 24, 2026, stub provider):** unauthenticated — manifest 401, fragment 401, contract 401, Ask GET 401, dispatch 401, Ask POST 401, Me 401, page 302→login. Sign-in POST → 302 + `.AspNetCore.Cookies`; with the cookie — all surfaces 200. Signed-in role wins BOTH ways (a supervisor session proceeds on a gated save whose request role said "regular"; a regular session's save is HELD even when the request claimed "supervisor"). Regular confirm attempt → re-held as `pendingConfirmation` with the gate reason, nothing written (follow-up search: 0 records); supervisor confirm → executed. Sign-out → manifest 401 again. `Auth:Mode=none` → manifest 200 unauthenticated. Use cases UC-33/34/35.

### 22.4 The production swap point — what a real host configures

To go from the seeded test users to real network sign-in, a production host changes exactly these things; everything downstream (cookie, claims, gate, panel sets, `/Account/Me` shape) is untouched:

1. Set `Auth:Mode` = `windows`.
2. Host on Windows with Windows authentication available: **IIS** with the Windows Authentication feature enabled (and Anonymous disabled for the app), **or Kestrel on Windows** with the Negotiate package registered here; the app pool / process identity and **SPN/domain** arrangement must let the host validate domain credentials (a domain-joined host; SPNs for the host name when the app runs under a service account).
3. Back `EmployeeDirectory.FindByAccount` with the host's real employee store (directory/HR system) returning the same `Employee` shape (name, role, panel set) — the seeded list is replaced, the record shape is not.
4. Replace `AccountController`'s test sign-in (the one host-adapter piece that goes away): the Negotiate challenge authenticates the network identity, the account maps to the employee, and the host issues the same cookie with the same claims.
5. Serve the shell and the MVC app from one origin (the in-MVC arrangement, §17.6) and drop the dev CORS policy.

**The create-account fallback — DESIGN ONLY (not implemented):** where network sign-in cannot be supported at all, the documented fallback is local accounts via ASP.NET Core Identity (register / sign in / sign out, roles regular/supervisor/admin, a first supervisor seeded from configuration). Per Ojas's refinement it is **not** a second implementation in this build — the earlier Identity/EF Core build was removed (packages, `AppDbContext`, register view) in favor of the single cookie mechanism above; the design is recorded here so a host that truly needs it can add it behind the same claims shape (NameIdentifier + Name + Role) without touching the gate, the panel sets, or the shell.

### 22.5 Open design point — ownership (not built)

How ownership maps is an **open question** (all data in this build is created by the admin). The working approach when it is taken up: scope data by **filtering on an owner field (or another field) using the same filter mechanism the panels already have** — an owner filter function, not a separate ownership model. No ownership system is invented or built in this phase.

### 22.6 The data layer — EF Core on the configured connection string (one path only)

**Implemented (Dec 24, 2026, directed change):** the data layer is **EF Core with the Npgsql provider** over the configured connection string — the ONLY data path. The in-memory repositories were **removed from the shipped code** (they were unnecessary extra code); EF Core's in-memory provider appears **only** in the test-only verification project (`tests-ef/EfCheck/`) and is never a runtime fallback.

- **Configuration — exactly this:** the code reads the string through standard configuration, `GetConnectionString("PanelDb")` (`ConnectionStrings:PanelDb`). Locally that is **user secrets / appsettings**; hosted on Azure it comes from the **App Service Configuration connection-strings setting, which overrides the file**. **The value lives in the portal setting (or local secrets) — never in the repo, these notes, or logs.** `appsettings.json` ships the key with an EMPTY value.
- **Consequence, stated plainly:** without a configured connection string the app **does not run its data layer** — startup stops with a clear `InvalidOperationException` naming the missing configuration (verified here). The live EF path is therefore exercised **where the string is configured (Ojas's machine)**; the suite here verifies **compile (0/0) + the EF behavior against the in-memory provider** (`tests-ef/EfCheck`: 17/17 checks — repository CRUD/search for all four entities + the seeded employee rows). The §14 server curl record was gathered earlier the same day against the pre-EF build; the endpoints, contracts, and auth behavior it verified are unchanged code paths above the repository interfaces.
- **EF-backed entities** (modeled on the schema read at coding time from the hosted database's `information_schema` — the `rvt` schema of the PayLedger/Render database, read via the PayLedger dev API; coding-time only, nothing shipped calls it):

| EF entity | Table | Modeled on the read |
|---|---|---|
| `ContactRow` | `rvt.contacts` | id bigint identity PK · name text NOT NULL · email text NULL · can_approve bool NOT NULL default true · created_at timestamptz default now() — plus phone/company columns the domain model carries (a host migration adds them) |
| `BusinessRow` | `rvt.businesses` | id · name NOT NULL · created_at |
| `UserRow` | `rvt.users` | id · name NOT NULL · email NULL · role NOT NULL default 'contact' · contact_id bigint NULL (users→contacts) · created_at |
| `PeriodRow` | `rvt.periods` | No pre-existing table in the read — defined by the EF model in the same schema/conventions (business_id, label, status NOT NULL; starts_on/ends_on dates) |
| `EmployeeRow` | `rvt.employees` | Defined by the EF model: id text PK · account · name · role · panels text[] — seeded via `HasData` from the same `PanelHostAuth` constants that seed the in-process directory (one source, two homes) |

- **Repositories keep their existing interfaces** (`IContactRepository` etc. — unchanged); `Services/EfRepositories.cs` implements them over an `IDbContextFactory<PanelDbContext>` (one context per operation; registrations stay singletons). The **two-user scenario works on this data layer when configured**: the employee table carries both seeded users with roles + panel sets (EfCheck-verified), and the directory/gate flow above it is unchanged.
- **Sample host exception, stated:** `samples/SampleHost` keeps its tiny in-memory widget repository — it is a teaching sample of the panel pattern, not a fallback path of the library or the app.
