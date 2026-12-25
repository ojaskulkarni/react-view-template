// ---------------------------------------------------- layout slice
// The panel layout's Redux home: the engine's serialized envelope
// (arrangement + panel descriptors) and nothing else. redux-persist
// (store.ts) persists this slice; the binding (panels/binding.tsx)
// is the only writer of layout truth — it serializes the live
// engine on every change and dispatches layoutChanged; every other
// component reads through the selectors.
//
// THE STARTUP-CONFIG RULE (engine contract): STARTUP_CONFIG says
// which panels open at first launch. It applies ONLY until the
// user changes the layout — from then on the persisted envelope
// wins, on every reload, until an explicit Reset layout restores
// the startup config. The envelope itself carries the rule: a
// saved arrangement (envelope.dockview != null) restores as-is; a
// null arrangement means "build the envelope's panels docked",
// which is both the first-launch state and the post-reset state.

import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import {
  serializeDockviewLayout,
  type DockviewLayoutEnvelope,
  type ViewPanelDescriptor,
} from "../panels/engine";

/** Every panel the launcher's CERTIFIED section can open — the
 * template's built-in panels. Panel identity is the descriptor
 * id (deterministic — the engine's reuse rule); kind "panel" +
 * panelId names the hosted view ViewPanel dispatches on. The
 * MVC-hosted panels (Contacts POC, Businesses, Users, Periods)
 * are NOT here: they are declared by the MVC project in its
 * panel manifest and appear in the launcher's DYNAMIC section
 * (mvc-core's launcherSections). */
export const PANEL_REGISTRY: ViewPanelDescriptor[] = [
  { id: "view-periods", kind: "panel", title: "Periods", panelId: "periods" },
  { id: "view-workflow", kind: "panel", title: "Workflow", panelId: "workflow" },
  { id: "view-contacts", kind: "panel", title: "Contacts", panelId: "contacts" },
  { id: "view-businesses", kind: "panel", title: "Businesses", panelId: "businesses" },
  { id: "view-users", kind: "panel", title: "Users", panelId: "users" },
  { id: "view-documents", kind: "panel", title: "Document Library", panelId: "documents" },
  { id: "view-communication", kind: "panel", title: "Communication", panelId: "communication" },
  { id: "view-directory", kind: "panel", title: "Contact Directory", panelId: "directory" },
  { id: "view-compliance", kind: "panel", title: "Compliance Report", panelId: "compliance" },
  { id: "view-search", kind: "panel", title: "Search", panelId: "search" },
  { id: "view-diagnostics", kind: "panel", title: "Library Diagnostics", panelId: "diagnostics" },
  { id: "view-er-diagram", kind: "panel", title: "Entity Diagram", panelId: "er-diagram" },
  // The schema CHART panels (Dec 24, 2026): predefined panels
  // over the schema entities' data (schema/chart-panels.tsx) —
  // the Ledger chart (entry amounts by month) and the Monthly
  // Expenses chart (paymentRecord amounts by month). They are
  // part of the DEFAULT LAYOUT (STARTUP_CONFIG below), and
  // registered here so the launcher can reopen them after a
  // close, exactly like every other certified panel.
  { id: "view-ledger-chart", kind: "panel", title: "Ledger Chart", panelId: "ledger-chart" },
  { id: "view-expense-chart", kind: "panel", title: "Monthly Expenses", panelId: "expense-chart" },
];

export function registryPanel(panelId: string): ViewPanelDescriptor | undefined {
  return PANEL_REGISTRY.find((p) => p.panelId === panelId);
}

/** How the panels are presented (SPEC, Dec 19, 2026 evening;
 * extended Dec 24, 2026 with the Dashboard Template's other
 * layout modes, copied from its library — LayoutMode
 * "docked" | "stacked" there, window arrangements
 * "tabbed" | "docked" | "stacked", and its floating workspace
 * windows):
 * "tabbed" — panels stack as tabs in one group; "docked" —
 * panels sit in docked groups side by side; "stacked" — panels
 * in one full-width column, each in its own group below the
 * previous (the Dashboard's stacked arrangement); "overlay" —
 * panels open as floating groups over the surface (the
 * Dashboard's workspace windows, Dockview's floating groups).
 * The mode is part of the startup configuration AND a live
 * choice in the launcher's layout menu; it governs the startup
 * build and every panel opened after startup alike.
 * Focus-or-create holds in EVERY mode: an already-open panel is
 * focused, never reopened or duplicated (the engine's
 * viewPanelAction decides before placement is consulted). */
export type LayoutMode = "tabbed" | "docked" | "stacked" | "overlay";

/** The mobile shell breakpoint (px): at or under this viewport
 * width the effective layout mode is tabbed (see
 * effectiveLayoutMode). App's matchMedia listener measures the
 * viewport against it and dispatches the result into the ui
 * slice; the binding reads the result through
 * selectEffectiveLayoutMode. (The launcher's placement is NOT
 * width-driven — it derives from the open-panel count, see
 * launcherPlacement below. The pre-mobile shell stacked the
 * launcher above the surface under a 640px rule in shell.css;
 * the overlay drawer replaced that rule — 900px is the
 * breakpoint the mobile design settled on, Dec 23, 2026.) */
export const MOBILE_BREAKPOINT_PX = 900;

/** The mode the panels are actually presented in. On a mobile
 * viewport (the ui slice's viewportMobile — a session fact,
 * never persisted) the presentation is ALWAYS tabbed: docked
 * groups side by side have no room to be useful. The saved mode
 * (LayoutState.layoutMode) is untouched by this — it is only
 * overridden for presentation, never overwritten, and the
 * override never marks the layout user-modified — so widening
 * the viewport back restores exactly the mode the user picked.
 * The binding builds and opens panels in the effective mode
 * (selectEffectiveLayoutMode, below) and rebuilds the current
 * panels when it changes. */
export function effectiveLayoutMode(savedMode: LayoutMode, viewportMobile: boolean): LayoutMode {
  return viewportMobile ? "tabbed" : savedMode;
}

/** Where the launcher lives, derived from how many panels are
 * open (Dec 23, 2026, later the same day): "column" — the
 * launcher is the left column, as the shell always behaved;
 * "toggle" — no column is rendered and the launcher is reached
 * through the host's floating "☰ Panels" toggle, which opens it
 * as an overlay drawer. The rule is a pure function of the open
 * count, at EVERY width: with nothing open the user needs the
 * launcher in front of them to open something, so it is the
 * column; once anything is open the column would only eat the
 * surface's width, so it steps aside behind the toggle, and it
 * returns as the column when the last open panel closes. Note
 * the consequence: STARTUP_CONFIG opens three panels, so a
 * fresh launch starts in "toggle" — the launcher is one tap
 * away, not on screen. Derived, never stored: the envelope's
 * panel list is the only fact, read through
 * selectLauncherPlacement. */
export type LauncherPlacement = "column" | "toggle";

export function launcherPlacement(openPanelCount: number): LauncherPlacement {
  return openPanelCount > 0 ? "toggle" : "column";
}

/** The Entries list descriptor for the startup config: the
 * schema-forms MVC master for the `entry` entity — the Ledger
 * list. It is a LITERAL here (not mvc-core's
 * mvcEntityMasterDescriptor) because mvc-core imports
 * PANEL_REGISTRY from this module; the literal is exactly the
 * descriptor that builder produces for the built-in entries
 * entity (BUILTIN_ENTRIES_ENTITY: key "entries", title
 * "Entries"), and a test pins the two together. */
export const STARTUP_ENTRIES_PANEL: ViewPanelDescriptor = {
  id: "view-mvc-entries",
  kind: "panel",
  title: "Entries",
  panelId: "mvc-master",
  recordKind: "entries",
};

/** Which panels open at first launch, and which is active
 * (Dec 24, 2026, Ojas's default-layout spec): the LIST panel
 * (the Entries / Ledger list) plus the CHART panels — the
 * Ledger Chart and the Monthly Expenses chart — each with its
 * full toolbar, Dashboard-Template style. A saved layout still
 * wins over this config on every later launch; Reset layout
 * restores it. The Search panel is registered but not opened —
 * it opens on demand from the launcher. */
export const STARTUP_CONFIG: {
  panels: ViewPanelDescriptor[];
  activePanelId: string;
  layoutMode: LayoutMode;
} = {
  panels: [
    STARTUP_ENTRIES_PANEL,
    registryPanel("ledger-chart")!,
    registryPanel("expense-chart")!,
  ],
  activePanelId: "view-mvc-entries",
  layoutMode: "docked",
};

function startupEnvelope(): DockviewLayoutEnvelope {
  return serializeDockviewLayout(null, STARTUP_CONFIG.activePanelId, STARTUP_CONFIG.panels);
}

export interface LayoutState {
  /** The last serialized layout envelope. `dockview: null` means
   * no arrangement has been built yet — build one from `panels`. */
  envelope: DockviewLayoutEnvelope;
  /** True once the user has changed the layout (or explicitly
   * reset it): the persisted envelope, not STARTUP_CONFIG, is
   * what a reload restores. */
  userModified: boolean;
  /** One-shot requests from the UI to the binding, watched by id:
   * "startup" = rebuild from STARTUP_CONFIG (Reset layout);
   * "docked" = rebuild the CURRENT panels fully docked, dropping
   * floating groups (the layout menu's Dock action);
   * "rebuild" = rebuild the CURRENT panels in the CURRENT layout
   * mode (issued when the mode changes). */
  arrangementRequest: { id: number; mode: "startup" | "docked" | "rebuild" } | null;
  /** The presentation mode (tabbed / docked). Persisted with the
   * layout: a saved mode wins on reload like any other layout
   * state, until Reset layout restores the startup config's. */
  layoutMode: LayoutMode;
}

const initialState: LayoutState = {
  envelope: startupEnvelope(),
  userModified: false,
  arrangementRequest: null,
  layoutMode: STARTUP_CONFIG.layoutMode,
};

const layoutSlice = createSlice({
  name: "layout",
  initialState,
  reducers: {
    /** The binding serialized the live engine after a change. */
    layoutChanged(state, action: PayloadAction<DockviewLayoutEnvelope>) {
      state.envelope = action.payload;
      state.userModified = true;
    },
    /** Reset layout: back to STARTUP_CONFIG, and the reset state
     * itself is the saved state (it persists and wins on reload
     * until the user changes the layout again). The startup
     * config's layout mode comes back with it. */
    layoutReset(state) {
      state.envelope = startupEnvelope();
      state.userModified = true;
      state.layoutMode = STARTUP_CONFIG.layoutMode;
      state.arrangementRequest = {
        id: (state.arrangementRequest?.id ?? 0) + 1,
        mode: "startup",
      };
    },
    /** Dock (layout menu): keep the open panels, drop the floating
     * arrangement — the binding rebuilds them docked. */
    dockAllRequested(state) {
      state.arrangementRequest = {
        id: (state.arrangementRequest?.id ?? 0) + 1,
        mode: "docked",
      };
    },
    /** Layout mode switch (layout menu): set the mode and ask the
     * binding to rebuild the current panels in it. A no-op when
     * the mode is already the requested one. */
    layoutModeChanged(state, action: PayloadAction<LayoutMode>) {
      if (state.layoutMode === action.payload) return;
      state.layoutMode = action.payload;
      state.userModified = true;
      state.arrangementRequest = {
        id: (state.arrangementRequest?.id ?? 0) + 1,
        mode: "rebuild",
      };
    },
  },
});

export const { layoutChanged, layoutReset, dockAllRequested, layoutModeChanged } = layoutSlice.actions;
export default layoutSlice.reducer;

// ------------------------------------------------------- selectors
// Typed against the minimal shape so they work with the store's
// RootState without a circular import.

interface LayoutRootState {
  layout: LayoutState;
}

export const selectEnvelope = (state: LayoutRootState): DockviewLayoutEnvelope => state.layout.envelope;
export const selectPanels = (state: LayoutRootState): ViewPanelDescriptor[] => state.layout.envelope.panels;
export const selectActivePanelId = (state: LayoutRootState): string =>
  state.layout.envelope.activePanelId || "";
export const selectArrangementRequest = (state: LayoutRootState) => state.layout.arrangementRequest;
export const selectLayoutMode = (state: LayoutRootState): LayoutMode => state.layout.layoutMode;
/** The launcher's placement (launcherPlacement over the
 * envelope's open-panel count): what the host renders — the
 * launcher column, or the floating toggle + overlay drawer. */
export const selectLauncherPlacement = (state: LayoutRootState): LauncherPlacement =>
  launcherPlacement(state.layout.envelope.panels.length);

/** Cross-slice root shape for the effective-mode selector: the
 * saved mode from this slice, the viewport fact from the ui
 * slice (named structurally — the ui slice's own state type
 * stays its own). */
interface EffectiveLayoutRootState {
  layout: LayoutState;
  ui: { viewportMobile: boolean };
}

/** The presentation mode (effectiveLayoutMode over the saved
 * mode and the viewport): what the binding builds in and what
 * post-startup opens follow. The launcher's layout menu keeps
 * reading selectLayoutMode — it edits the SAVED mode, which is
 * exactly what its Tabbed/Docked items set. */
export const selectEffectiveLayoutMode = (state: EffectiveLayoutRootState): LayoutMode =>
  effectiveLayoutMode(state.layout.layoutMode, state.ui.viewportMobile);
