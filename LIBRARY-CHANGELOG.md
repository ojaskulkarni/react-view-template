# PanelHost Library — Changelog + Compatibility Matrix

The library is **PanelHost** (see `LIBRARY.md` for the boundary and the
host-supplies list). The View Template in this tree is its reference host.
This file is kept in the library tree and updated with every library
change: what changed, and which versions work together.

## Compatibility matrix

| Library | Manifest | Host requirements |
|---|---|---|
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
