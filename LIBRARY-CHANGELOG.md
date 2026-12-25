# PanelHost Library — Changelog + Compatibility Matrix

The library is **PanelHost** (see `LIBRARY.md` for the boundary and the
host-supplies list). The View Template in this tree is its reference host.
This file is kept in the library tree and updated with every library
change: what changed, and which versions work together.

## Compatibility matrix

| Library | Manifest | Host requirements |
|---|---|---|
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
