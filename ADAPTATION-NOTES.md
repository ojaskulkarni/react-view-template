# Dockview engine adaptation — notes (Dec 19, 2026)

Staging step 1 for the React View Template: the panel-engine core,
adapted from the React Dashboard Template library. These files are
staged in `~/workspace/react-view-template/` on the VM; nothing has
been delivered to the Mac project yet.

## Source used

- Engine: `~/workspace/react-dashboard-template/host-build-086/library/src/dockview.ts`
  (1,034 lines, library 0.8.6). The requested `host-build/library/src/dockview.ts`
  path does not exist in the VM copies; `host-build-086` is the newest
  non-`delivery-staging` copy and matches the current library version (0.8.6).
- Tests: the matching `host-build-086/library/tests/dockview-engine.test.ts`
  (1,539 lines).

## Output

- `src/panels/engine.ts` (932 lines) — the adapted pure core.
- `tests/engine.test.ts` (1,331 lines) — the adapted tests.

## Kept (behavior unchanged)

- The `PanelEngineFacade` shape: open / focus / close / closeAll /
  closeOthers / activePanelId / cascade / serialize / restore.
- The panel identity / reuse rule: `recordPanelId`, `recordPanelAction`
  (one record, one panel; open = focus + refresh, never a duplicate).
- The layout serialize/restore envelope logic and the panel-list payload
  helpers (`parsePanelListPayload` / `serializePanelListPayload`),
  renumbered to the template's own payload version 1.
- The `renderer: "always"` requirement (always-mounted panels).
- The keyboard rule (`escapeClosesPanel`, including the `askOpen` slot —
  kept as the generic "a host overlay takes Escape first" input; the
  view template's host decides what fills it).
- Everything geometric: cascade, floating clamp/maximize/restore,
  desktop-area geometry, the maximize correction loop, the maximize
  session + resize rules, close-all/close-others target sets, the
  front/z-order rule, the hierarchy title, header actions, focus order,
  and the docked two-column grid rule.

## Renamed (the single panel model)

- Content component: `dashboardPanel` → **`viewPanel`**. `PANEL_ENGINE`
  no longer carries a second content component — the dashboard library's
  `formPanel` / `formContentComponent` concept is dropped; the template
  has ONE panel content component.
- The form-panel model is merged into the single panel model:
  `FormPanelDescriptor` → `ViewPanelDescriptor`, `FormPanelKind` →
  `ViewPanelKind`, and `formPanel*` / `dedupeFormPanels` /
  `sanitizeFormPanels` / `formPanelHeaderCount` / `openFormEntriesFromFormPanels`
  → the `viewPanel*` / `dedupeViewPanels` / `sanitizeViewPanels` /
  `viewPanelHeaderCount` / `openViewEntriesFromPanels` equivalents. All
  descriptor payload fields (`recordKind`, `recordId`, `form`, `panelId`,
  `query`, `subView`) are retained on the single model.
- Envelope field `formPanels` → `panels`.
- Panel id prefixes `form-…` → `view-…` (`view-settings`, `view-query`,
  `view-tree`, `view-<entity>-<action>`). No saved view-template payloads
  exist yet, so no id compatibility is owed.
- `formHierarchy` → `viewHierarchy`; the record segment's action
  `"focus-form"` → `"focus-panel"`.

## Removed (dashboard-specific, no meaning in a fresh template)

- `migrateWorkspaceToFormPanels`, `formPanelForLegacyScreen`, and the
  `LegacyWorkspace*` types — the pre-0.8.0 hand-rolled workspace
  migration. The view template never had a legacy workspace.
- The dashboard payload migrations inside `parseDockviewLayout` /
  `parsePanelListPayload` (the v2→v3 envelope branch and the v1/v2
  panel-list branches). The template's payload starts at
  `LAYOUT_PAYLOAD_VERSION = 1`; unversioned/bare payloads still read as
  "migrated" and unknown/future versions still reset gracefully.
- Tests that only covered the removed migrations, plus the dashboard
  demo's wiring-pin tests (they read the demo's `client/src/App.tsx` /
  `theme.css`, which do not exist in this template) and the
  `openWindowsWithViews` test (that helper is not part of the engine
  core). The pinned-engine test no longer reads the dashboard library's
  `package.json` / MVC behavior config; it pins the module constants
  and the source-level no-import rule instead.

## Judgment calls (smallest coherent change)

- `viewPanelIdForForm` drops the dashboard's special case that gave the
  demo "Example" form the singleton id `form-example`. The rule is now
  uniform — `view-<entity>-<action>` for every declared form — because
  the template has no Example-form concept; a special case would be
  dead code.
- One assertion in the duplicate-open test was reworded to check the
  hierarchy segment's label instead of a `panelId` property the segment
  type never had (the original relied on an untyped access); the
  behavior pinned is unchanged.
- Version tags from the dashboard library's history (0.8.2–0.8.6) were
  trimmed from comments where they only dated a rule; the rules and
  their rationale are unchanged.

## Dockview 7.0.4 → 8.11.1 risk

Minimal, by design: **the core imports nothing**, so no Dockview API
surface exists in these files to break — the constants now read
`DOCKVIEW_PACKAGE = "dockview"`, `DOCKVIEW_VERSION = "8.11.1"`, and the
engine's serialized arrangement is treated as opaque JSON throughout.
All version risk sits in the React binding layer (below), chiefly:
the package rename itself (`dockview-react` → `dockview`), and any
v7→v8 changes in the component/api surface the binding consumes
(panel add options, `toJSON`/`fromJSON` shape, floating-group and
popover APIs, theme CSS variables). The binding must re-verify those
against 8.11.1; the core absorbs serialization-shape changes because
it never inspects the arrangement.

## What the facade still expects a React binding layer to provide

- A `DockviewReact` host configured with `defaultRenderer: "always"`
  and a single content component registered as **`viewPanel`**.
- An implementation of `PanelEngineFacade` over the Dockview api:
  add-or-focus on open (via `viewPanelAction` / `recordPanelAction`),
  close through one path only (bulk closes iterate `closePanel`),
  the active panel sourced from the framework's active-panel-change
  event, and `serialize`/`restore` wrapping `toJSON`/`fromJSON` in
  this module's envelope (`serializeDockviewLayout` /
  `parseDockviewLayout`).
- Measured desktop-area geometry (a bounding box, re-measured on
  resize) fed to the area geometry rules, plus a `ResizeObserver`
  (or equivalent) driving `remaximizedRequest` while a maximize
  session is live.
- Header chrome: the engine's tab + header-action slot rendering
  `PANEL_HEADER_ACTIONS`, with maximize/close driven through the
  framework — never re-implemented — and panel content carrying no
  title bar of its own (`viewPanelHeaderCount` = 1).
- Persistence: storing the envelope + panel list (redux-persist in
  this template's stack) and rehydrating through the parse functions
  above, honoring the startup-config vs saved-state rule (saved
  state wins once the user changes the layout).
- The data layer behind the panels (TanStack Query in this
  template's stack): the core is data-free by design.

## Verification

- `tsc --noEmit --strict` on `src/panels/engine.ts`: **clean**
  (run with an already-installed local TypeScript; nothing was
  installed and no `npm install` was run anywhere).
- `bun test tests/engine.test.ts`: **72 pass, 0 fail** (359
  assertions). The tests keep the source library's `bun:test`
  import; when the Mac project's test setup is wired, the same
  file runs under bun as-is, or the import swaps to vitest
  (identical describe/test/expect surface) — one line.
