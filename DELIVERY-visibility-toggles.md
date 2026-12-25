# DELIVERY — Shell visibility toggles (runtime + startup show/hide) (Dec 25, 2026)

Directed by Ojas on Dec 25, 2026: make **Ask and every panel
category** — predefined, MVC, direct entity, and charts —
configurable to show or hide, **at runtime** (small controls in
the layout menu) and **on startup** (appsettings), with **no
flicker** in the layout menu or the surface while toggling.
PanelHost library **0.4.0 → 0.5.0** (`PANELHOST_LIBRARY_VERSION`,
LIBRARY.md, LIBRARY-CHANGELOG.md updated). The tree stays net8.0
+ RollForward LatestMajor; no package changes.

## What was built

### 1. The five categories and the pure rules — `src/panels/shell-visibility.ts` (NEW)

- Categories: **ask**, **predefined**, **mvc**, **direct**,
  **charts**. The chart panels (Ledger Chart, Monthly Expenses)
  get their OWN toggle even though they are predefined by kind —
  for visibility, a chart panel answers to Charts alone.
- `shellCategoryOfPanel(descriptor)` is the one classification:
  Ask by its descriptor identity, charts by panel key/id,
  everything else through ask-core's `categoryForPanelId`
  (so MVC edit forms are "mvc", record panels "predefined",
  direct panels "direct").
- `shellVisibilityFromConfig(raw)` normalizes the server's
  config shape leniently: only an explicit boolean `false`
  hides; a missing field, a non-boolean, or no config at all
  reads as shown — **defaults are all-on**.
- `filterSectionsByVisibility` (the launcher sections) and
  `panelIdsToCloseForHiddenCategory` (the hide rule's close
  set) are pure, so the component and the tests run the same
  code.
- A module-level **mirror** of the current visibility serves the
  module-level open paths (openers, schema openers, Ask
  executor) — the user-profile / mvc-manifest module-cache
  idiom. `store.ts` syncs it from the layout slice on every
  change; before any sync it reads as everything shown.

### 2. State — the layout slice, BESIDE the envelope

- `LayoutState` gains `visibility: ShellVisibility` and
  `visibilityUserSet: boolean`, persisted with the layout
  (redux-persist whitelist) exactly like the mode — a runtime
  toggle survives a reload, per user.
- `shellVisibilitySeeded(config)`: the STARTUP seed. It applies
  ONLY while `visibilityUserSet` is false — after the user's
  first runtime toggle, the persisted runtime state wins on
  every load (the same "config until the user changes it" rule
  the envelope follows against STARTUP_CONFIG).
- `shellVisibilityChanged({category, visible})`: a runtime
  toggle; sets the flag and marks the state user-set.
- **No flicker, by construction:** neither reducer touches the
  envelope or `arrangementRequest` (a test asserts reference
  equality). Visibility changes apply through the facade's
  normal add/remove paths only — there is no rebuild, no
  restore, no flash anywhere in the feature.
- Reset layout deliberately does NOT reset visibility (it is a
  preference of its own, not part of the arrangement).

### 3. Startup config — the `Shell` appsettings section, via the manifest

- NEW `ReactTemplate/Support/ShellSettings.cs`: `ShowAsk`,
  `ShowPredefined`, `ShowMvcPanels`, `ShowDirectEntity`,
  `ShowCharts` — all default `true`. Bound once in `Program.cs`
  beside the Ai/Ask settings and registered as a singleton.
  `appsettings.json` gains the `Shell` section (all true).
- `PanelsController` (constructor-injected settings) serves the
  values on the manifest document as the additive **`shell`**
  member. The manifest **version stays 1**: the member is
  optional, parsed leniently, and ignored by shells that do not
  know it (the `relations` precedent); the entity contract is
  unchanged. (`/Account/Me` was the other candidate channel —
  it lives in AccountController.cs, which this round does not
  touch; the manifest is also the channel the launcher already
  loads at startup.)
- Client side, `mvc-manifest.ts` caches the member separately
  (`mvcManifestShell()`) from a manifest that itself validated —
  an incompatible document's config is not trusted, a failed
  fetch leaves no startup config (everything shown). The
  Launcher seeds the slice when the manifest lands.

### 4. Runtime control — the layout menu's checkboxes

- Below a separator at the menu's end: five small checkbox
  items ("Show: Ask", "Show: Predefined panels", "Show: MVC
  panels", "Show: Direct entity panels", "Show: Chart panels",
  `role="menuitemcheckbox"` + `aria-checked`, ✓ when shown).
- A checkbox is **not** a navigation pick: clicking it does NOT
  close the menu and does NOT fire `onNavigate` — several
  categories can be flipped in a row, and the layout never
  rebuilds while it happens.
- The toggle handler (Launcher): dispatch the flag; on a HIDE,
  close the category's open panels through the facade's ONE
  close path (`panelIdsToCloseForHiddenCategory` names the
  targets; the dirty guard applies exactly as for a manual
  close — a refused close leaves that panel, the rest still
  close). On a SHOW, only the launcher entries return — closed
  panels are NOT reopened.
- The launcher renders through the visibility filter: certified
  entries per their category, the whole MVC block gone while
  MVC is hidden, and the Schema-relations entries filtered to
  the categories that are shown.

### 5. Hide semantics, per surface

- **Ask**: hiding closes the floating panel (it is an ordinary
  member of its category's close set) and removes the FAB
  (App.tsx reads `selectShellVisibility`). While hidden, EVERY
  Ask directive is a no-op (the executor's first gate), and
  `openAskPanel` refuses through the openers' gate.
- **Predefined / MVC / Charts**: launcher entries removed;
  open panels closed; the typed openers (`openers.ts`'s one
  `open()` funnel — registered panels, MVC masters, MVC edit
  forms, record panels, the Ask panel) refuse a hidden open
  with a library-log line. The Ask executor checks visibility
  itself for its open directives (openMaster / openRecord /
  openCreate and the `open` verb) and answers with a
  plain-words outcome — never a false "Opened …".
- **Direct Entity**: the Entity Diagram panel itself stays
  (it is a predefined panel); its per-node **Open panel**
  button renders disabled while Direct Entity is hidden (and
  an MVC node's while MVC is hidden), and `openDirectEntity`
  — the one path the diagram, the related entries, and the
  direct panels' related chips all resolve through — no-ops.
- **A saved layout restores as saved**: visibility governs the
  launcher and NEW opens. If the host config hides a category
  whose panels sit in a previously saved layout, those panels
  restore with the layout (the "saved layout wins" rule); the
  category simply cannot be opened anew or re-offered until
  shown. Hiding at runtime closes them as specified.

### 6. Not authorization

Visibility decides only what the shell shows and offers to
open. The seeded per-user panel sets (PanelHostAuth, served via
`/Account/Me`) remain the authority for what a user MAY open —
a panel outside the user's set stays unopenable however the
toggles stand, and hiding changes nothing about sign-in, roles,
or the Ask confirmation gate. Stated in LIBRARY.md's 0.5.0
section and in `ShellSettings`' doc comment.

## REUSE MAP

| Need | Reused |
|---|---|
| Settings shape + binding | The server `AskSettings` pattern: a sealed settings class, `GetSection(...).Get<T>()` once in Program.cs, singleton registration |
| Config channel | The manifest document the launcher already loads at startup (PanelsController + `loadMvcManifest` cache); additive member, the `relations` precedent — no new endpoint, no AccountController change |
| Category classification | ask-core's `categoryForPanelId` (the tint/verb classification) — visibility adds only the Ask and Charts carve-outs on top |
| State + persistence | The layout slice's redux-persist seat (the layoutMode / panelHistory pattern): state beside the envelope, seed-until-user-changes like STARTUP_CONFIG |
| Closing on hide | The facade's ONE close path (`closePanel`: dirty guard, session cleanup, activity log) — the hide rule only names targets, like the single-mode replace rule |
| Module-level state for open paths | The user-profile / mvc-manifest module-cache idiom (a mirror + a setter seam), synced from the store like `registerLogDispatch`'s bridge |
| Menu chrome | The launcher menu's existing items + separator + full-width button styling — no new CSS |
| Test patterns | The slice-transition tests of launcher-visibility / single-panel-mode, the fake-facade recording pattern, the manifest fetcher fakes from mvc-manifest.test.ts |

## Verification (all observed this run)

| Gate | Result |
|---|---|
| New tests (`tests/shell-visibility.test.ts`) | **31 pass / 0 fail** — config normalization (absent/partial/garbage); the manifest channel (member cached, absent member = all shown, incompatible document's member not trusted, failed fetch = no config); classification (Ask/charts carve-out pinned to the real descriptors); section filtering incl. "startup config off → category absent from the launcher"; slice seed-until-toggle + toggle override; the **no-flicker guard** (envelope + arrangement reference-unchanged across seed and toggle); close target sets per category; the launcher toggle composition (hide closes only its category, dirty-guard refusal respected, show reopens nothing, hiding Ask closes the floating panel); the open gates (openers + schema openers per category); the Ask executor (MVC-hidden open directives no-op, the `open` verb no-op, Ask-hidden = every directive no-op, all-shown regression) |
| Full client suite | **568 pass / 0 fail** (537 before + 31 new), 49 files |
| Coverage | **86.58% functions / 88.81% lines** — above the Phase 3 gate (82.71 / 86.51) and the last round (85.75 / 88.13) |
| Client build | `tsc -b && vite build` clean (pre-existing chunk-size advisory only) |
| Lint | oxlint over `src` + `tests`: **0 warnings / 0 errors** (an unscoped run on this VM also sweeps node_modules — not the project gate) |
| Server build | **0 warnings / 0 errors** |
| EfCheck | **ALL PASS**, incl. 4 new checks: ShellSettings defaults all-on; the `Shell` section binds (two surfaces off, rest default on); the manifest serves the `shell` member with the configured values; the manifest version stays 1 |

Not covered by the unit suite (needs the real browser, in the
smoke checklist below): the menu staying open across checkbox
flips in the live DOM, the FAB's disappearance, and the ER
diagram's disabled buttons rendering — the state and gate logic
behind each is unit-tested; the rendering is the smoke's job.
Also: `samples/SampleHost` keeps its own PanelsController copy —
its manifest simply has no `shell` member, so a sample shell
shows everything (the designed fallback); it was not updated.

## PC delivery (Dec 25, 2026)

Diff-first, byte-verified (read-back sha256 = staging) to
`C:\Users\ojas_\source\repos\react-view-template`:

| File | sha256 (first 12) | Status |
|---|---|---|
| `ReactTemplate\ClientApp\src\panels\shell-visibility.ts` | 0534e80fccfe | DELIVERED (new) |
| `ReactTemplate\ClientApp\src\panels\Launcher.tsx` | 11d6c879834b | DELIVERED |
| `ReactTemplate\ClientApp\src\panels\mvc-manifest.ts` | 1e8ab2403c76 | DELIVERED (see the drift note below) |
| `ReactTemplate\ClientApp\src\panels\openers.ts` | 8ebcfdd48c77 | DELIVERED |
| `ReactTemplate\ClientApp\src\schema\schema-openers.ts` | f19a3048715b | DELIVERED |
| `ReactTemplate\ClientApp\src\schema\er-diagram.tsx` | b8c2fe11e168 | DELIVERED |
| `ReactTemplate\ClientApp\src\agent\ask-panels.ts` | babf16fa333d | DELIVERED |
| `ReactTemplate\ClientApp\src\agent\ask-core.ts` | 78e1258a4ba6 | DELIVERED |
| `ReactTemplate\ClientApp\src\store\layoutSlice.ts` | c8d994a0de6a | DELIVERED |
| `ReactTemplate\ClientApp\src\store\store.ts` | 293d527cda80 | DELIVERED |
| `ReactTemplate\ClientApp\src\App.tsx` | 1dea82b02749 | DELIVERED |
| `ReactTemplate\ClientApp\tests\shell-visibility.test.ts` | bc7e39407f9a | DELIVERED (new) |
| `ReactTemplate\Support\ShellSettings.cs` | 09bebfc38154 | DELIVERED (new) |
| `ReactTemplate\Controllers\PanelsController.cs` | b992da8824f1 | DELIVERED |
| `ReactTemplate\Program.cs` | bd09e596058c | DELIVERED |
| `ReactTemplate\appsettings.json` | e2740702d54b | DELIVERED |
| `tests-ef\EfCheck\Program.cs` | 0c04e1eaf21e | DELIVERED |
| `LIBRARY.md` | d0f69186094a | DELIVERED |
| `LIBRARY-CHANGELOG.md` | d91ff83a415f | DELIVERED |
| `DELIVERY-visibility-toggles.md` | (this note) | DELIVERED |

**Drift found and merged (diff-first did its job):** the PC's
`mvc-manifest.ts` carried one PC-side change staging did not
have — the manifest fetch passes `{ credentials: "include" }`
(the other startup fetches, `/Account/Me` and the Ask
discovery, already did; in the two-origin dev arrangement the
manifest endpoint sits behind the auth gate, so the
credentialed fetch is the correct form). It was ported INTO
staging rather than overwritten, the suite re-ran green
(568/0, build clean), and the merged file is what the hash
above verifies. Every other file's PC↔staging diff was
exactly this round's changes — no other drift.

`ReactTemplate\Controllers\AccountController.cs` was not
touched. No commit, no push.

## Ojas's steps

1. Run locally — `dotnet run` in `ReactTemplate` (5180),
   `npm run dev` in `ClientApp`, open http://localhost:5173
   and sign in (or use the live site after the push).
2. Smoke, in order:
   - Layout menu: below the layout modes there is a separator
     and five **Show:** checkboxes, all ticked. Flip **Show:
     Chart panels** off — the menu STAYS OPEN, the Ledger
     Chart and Monthly Expenses panels close (if open), their
     launcher entries disappear, and nothing else moves or
     flashes. Flip it back on — the entries return; the panels
     do NOT reopen on their own.
   - Open the Contacts POC (MVC) and a direct entity panel
     (from the Entity Diagram), then flip **Show: MVC panels**
     off: both the MVC entries and the open MVC panels go.
     With MVC hidden, ask Ask to "show me the contacts" — it
     answers that MVC panels are hidden and opens nothing.
   - Flip **Show: Direct entity panels** off: open the Entity
     Diagram — the diagram still works, but a non-hosted
     entity's **Open panel** button is greyed out.
   - Open Ask, then flip **Show: Ask** off: the Ask panel
     closes and the floating Ask button disappears. Flip it
     back on — the button returns.
   - Reload the page: your toggle choices are still as you
     left them (they persist with the layout).
   - Startup config: stop the MVC app, set
     `"Shell": { "ShowCharts": false }` in
     `ReactTemplate\appsettings.json` (or as an app setting on
     the hosted app), restart, and clear the browser's saved
     layout for the site (or use a fresh browser profile): the
     chart panels start hidden — until you toggle Charts on
     in the menu, after which your choice wins over the
     config on every later load.
3. Commit + push when you're satisfied — the deploy then
   carries the visibility toggles to view.ojas.here.
4. On the live site, repeat the checkbox flips quickly as
   **ojas**: same behavior, and the hosted `Shell` app
   settings (if you set any) seed the first load.
