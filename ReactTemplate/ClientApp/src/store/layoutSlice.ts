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
  dedupeViewPanels,
  panelHistoryAfterBack,
  panelHistoryBackTarget,
  pushPanelHistory,
  serializeDockviewLayout,
  splitPanelsForSingleMode,
  type DockviewLayoutEnvelope,
  type ViewPanelDescriptor,
} from "../panels/engine";
import {
  SHELL_VISIBILITY_ALL,
  type ShellCategory,
  type ShellVisibility,
} from "../panels/shell-visibility";
import {
  DEFAULT_PANEL_SETTINGS,
  mergePanelSettings,
  sanitizePanelSettings,
  type PanelSettings,
} from "../schema/panel-settings";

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
 * windows; extended Dec 25, 2026 with "single"):
 * "tabbed" — panels stack as tabs in one group; "docked" —
 * panels sit in docked groups side by side; "stacked" — panels
 * in one full-width column, each in its own group below the
 * previous (the Dashboard's stacked arrangement); "overlay" —
 * panels open as floating groups over the surface (the
 * Dashboard's workspace windows, Dockview's floating groups);
 * "single" — exactly ONE docked panel open at a time: opening
 * a panel closes the docked panel that was open (the binding's
 * open path enforces it through the one close path), floating
 * panels (Ask) are exempt, and entering/leaving the mode
 * parks/restores the rest of the docked set (see
 * parkedPanels in LayoutState) so a Single detour never
 * destroys the panel set another mode built.
 * The mode is part of the startup configuration AND a live
 * choice in the launcher's layout menu; it governs the startup
 * build and every panel opened after startup alike.
 * Focus-or-create holds in EVERY mode: an already-open panel is
 * focused, never reopened or duplicated (the engine's
 * viewPanelAction decides before placement is consulted). */
export type LayoutMode = "tabbed" | "docked" | "stacked" | "overlay" | "single";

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
 * selectLauncherPlacement. The one exception is SINGLE mode
 * (Dec 25, 2026, 0.6.0): there the launcher is the master half
 * of a master-detail split and stays the column beside the one
 * open panel — launcherPlacementInMode carries that rule, and
 * the shell frame reads selectLauncherPlacementInMode. */
export type LauncherPlacement = "column" | "toggle";

export function launcherPlacement(openPanelCount: number): LauncherPlacement {
  return openPanelCount > 0 ? "toggle" : "column";
}

/** The placement the SHELL FRAME renders (Dec 25, 2026,
 * PanelHost 0.6.0): the count rule above, with the SINGLE
 * mode's master-detail exception. In single mode the launcher
 * is the master half of a master-detail split — the panel list
 * stays on screen as the left column and the one open panel
 * renders to its right — so the placement is the column
 * however many panels are open (in single, at most one docked
 * panel plus floating ones). The mode this rule takes is the
 * EFFECTIVE mode: on a mobile viewport the presentation is
 * tabbed (effectiveLayoutMode), never single, so a narrow
 * screen keeps the count rule — the launcher steps aside
 * behind the toggle and opens as the overlay drawer, and the
 * open panel keeps the full width. Every other mode follows
 * the count rule exactly as before. Pure. */
export function launcherPlacementInMode(openPanelCount: number, mode: LayoutMode): LauncherPlacement {
  return mode === "single" ? "column" : launcherPlacement(openPanelCount);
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
  /** The Single-mode detour's parked set (Dec 25, 2026): the
   * docked panels that were open when the user switched INTO
   * single mode, set aside by layoutModeChanged while the
   * envelope collapses to the one open panel. Leaving single
   * restores them, merged with whatever the detour opened, and
   * clears this back to null. Null whenever the saved mode is
   * not single — a detour is only ever in progress in single.
   * Persisted with the layout like everything in this slice,
   * so a reload mid-detour keeps the set restorable. */
  parkedPanels: ViewPanelDescriptor[] | null;
  /** The navigation history (Dec 25, 2026): the docked panels
   * the user has OPENED, most recent last, as descriptors —
   * the panel header's Back button walks it (the engine's
   * history helpers carry the rules; the button sat in the
   * launcher until 0.7.0 moved it onto the panel). The
   * binding records an entry on
   * every docked ADD (panelHistoryPushed); a focus of an
   * already-open panel is not an opening and is not recorded.
   * Descriptors, not ids: a Back target is usually a panel
   * single mode (or a close) took away, and reopening it needs
   * the full descriptor. Persisted with the layout, so Back
   * survives a reload like the layout itself does. */
  panelHistory: ViewPanelDescriptor[];
  /** The shell VISIBILITY state (Dec 25, 2026, PanelHost
   * 0.5.0 — panels/shell-visibility.ts carries the rules):
   * which of the five shell surfaces (Ask, predefined, MVC,
   * direct entity, charts) are shown. It lives BESIDE the
   * envelope, never inside it: a visibility toggle must not
   * rebuild or re-serialize the arrangement (the no-flicker
   * rule) — the only envelope changes a hide produces are the
   * closes themselves, through the binding's normal sync.
   * Persisted with the layout like everything in this slice,
   * so a runtime toggle survives a reload. */
  visibility: ShellVisibility;
  /** True once the user has toggled ANY visibility category in
   * the layout menu: from then on the runtime state is the
   * user's, and the startup seed (shellVisibilitySeeded) no
   * longer applies — the same "config until the user changes
   * it" rule the envelope follows against STARTUP_CONFIG.
   * Persisted with the layout. */
  visibilityUserSet: boolean;
  /** The schema panels' SAVED SETTINGS (Dec 25, 2026,
   * PanelHost 0.7.0 — schema/panel-settings.ts carries the
   * shape and the rules): each panel's toolbar query (text
   * filter + query-builder conditions), its List/Chart view,
   * and its chart settings, keyed by the panel DESCRIPTOR's
   * id — the Dashboard Template's "the query spec is saved
   * with the panel" behavior, in this slice because this
   * slice is what redux-persist persists: the settings ride
   * the same save/restore path as the arrangement itself and
   * are restored when a panel reopens or the app reloads.
   * Entries are written whole (sanitized at the reducer) by
   * panelSettingsChanged; a panel with no entry reads as the
   * defaults. Like the visibility state this lives BESIDE the
   * envelope: a settings write never re-serializes the
   * arrangement. */
  panelSettings: Record<string, PanelSettings>;
}

const initialState: LayoutState = {
  envelope: startupEnvelope(),
  userModified: false,
  arrangementRequest: null,
  layoutMode: STARTUP_CONFIG.layoutMode,
  parkedPanels: null,
  panelHistory: [],
  visibility: { ...SHELL_VISIBILITY_ALL },
  visibilityUserSet: false,
  panelSettings: {},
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
     * config's layout mode comes back with it. A reset is a
     * fresh start in every respect: a Single detour in progress
     * ends with it (the parked set is dropped, not restored)
     * and the navigation history clears (its panels are the
     * pre-reset layout's, not the startup config's). The shell
     * VISIBILITY state is deliberately NOT reset: it is a
     * preference of its own (startup-seeded, runtime-toggled),
     * not part of the arrangement this action restores. */
    layoutReset(state) {
      state.envelope = startupEnvelope();
      state.userModified = true;
      state.layoutMode = STARTUP_CONFIG.layoutMode;
      state.parkedPanels = null;
      state.panelHistory = [];
      // The panels' saved settings clear with the arrangement:
      // a reset is a fresh start, and the startup panels come
      // back with their default toolbars (Dec 25, 2026). The
      // visibility state below is the deliberate exception,
      // not this one.
      state.panelSettings = {};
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
     * the mode is already the requested one.
     *
     * SINGLE transitions rewrite the envelope's panel set
     * (Dec 25, 2026): entering single COLLAPSES it to the one
     * open panel (the engine's splitPanelsForSingleMode — the
     * active docked panel, floating panels exempt) and PARKS
     * the rest of the docked set in parkedPanels; leaving
     * single restores the parked set merged with whatever the
     * detour opened. Both directions null the saved arrangement
     * (dockview): a null arrangement rebuilds from the panels —
     * the envelope's standing rule — so the persisted state is
     * self-consistent at every instant, not only once the
     * binding's rebuild lands and re-syncs it. The binding's
     * build collapses too, as the second line of defense. */
    layoutModeChanged(state, action: PayloadAction<LayoutMode>) {
      if (state.layoutMode === action.payload) return;
      if (action.payload === "single") {
        const { kept, parked } = splitPanelsForSingleMode(
          state.envelope.panels,
          state.envelope.activePanelId,
        );
        state.parkedPanels = parked;
        state.envelope = {
          ...state.envelope,
          panels: kept,
          dockview: null,
          activePanelId: kept.some((d) => d.id === state.envelope.activePanelId)
            ? state.envelope.activePanelId
            : (kept.find((d) => d.floating !== true)?.id ?? kept[0]?.id ?? ""),
        };
      } else if (state.layoutMode === "single") {
        const merged = dedupeViewPanels([...(state.parkedPanels ?? []), ...state.envelope.panels]);
        state.parkedPanels = null;
        state.envelope = {
          ...state.envelope,
          panels: merged,
          dockview: null,
          activePanelId: merged.some((d) => d.id === state.envelope.activePanelId)
            ? state.envelope.activePanelId
            : (merged[0]?.id ?? ""),
        };
      }
      state.layoutMode = action.payload;
      state.userModified = true;
      state.arrangementRequest = {
        id: (state.arrangementRequest?.id ?? 0) + 1,
        mode: "rebuild",
      };
    },
    /** A docked panel was OPENED (the binding's add path
     * dispatches this — a focus of an already-open panel is not
     * an opening and never lands here): record it in the
     * navigation history the Back button walks. The engine's
     * helper carries the rules (dedupe to the latest opening,
     * the cap, floating panels never recorded). */
    panelHistoryPushed(state, action: PayloadAction<ViewPanelDescriptor>) {
      state.panelHistory = pushPanelHistory(state.panelHistory, action.payload);
    },
    /** Back was taken to this panel (the panel header's Back
     * dispatches this BEFORE it focuses/reopens the target):
     * the history trims to the target, so the next Back walks
     * one step further back instead of toggling between two
     * panels. */
    panelHistoryNavigated(state, action: PayloadAction<string>) {
      state.panelHistory = panelHistoryAfterBack(state.panelHistory, action.payload);
    },
    /** The STARTUP visibility seed (Dec 25, 2026): the host's
     * "Shell" configuration, served on the manifest document
     * and dispatched by the launcher when the manifest lands.
     * It applies ONLY while the user has never toggled a
     * category (visibilityUserSet false) — after the first
     * runtime toggle the persisted runtime state wins on every
     * load, exactly as the persisted envelope wins over
     * STARTUP_CONFIG. Touches nothing but the visibility
     * fields: no envelope change, no arrangement request — a
     * seed can never flicker the layout. */
    shellVisibilitySeeded(state, action: PayloadAction<ShellVisibility>) {
      if (state.visibilityUserSet) return;
      state.visibility = { ...action.payload };
    },
    /** A schema panel's toolbar/view settings changed (the
     * bodies dispatch this on every query, filter, view, or
     * chart change): merge the patch over the panel's saved
     * entry — or over the defaults when it has none — and
     * store the sanitized whole (schema/panel-settings.ts).
     * Touches nothing but the one entry: no envelope change,
     * no arrangement request — saving settings can never
     * flicker the layout. */
    panelSettingsChanged(
      state,
      action: PayloadAction<{ panelId: string; patch: Partial<PanelSettings> }>,
    ) {
      const current = state.panelSettings?.[action.payload.panelId]
        ? sanitizePanelSettings(state.panelSettings[action.payload.panelId])
        : { ...DEFAULT_PANEL_SETTINGS, conditions: [] };
      // Object.assign over a possibly-absent map (a state that
      // predates the field) instead of a spread of it.
      const next: Record<string, PanelSettings> = {};
      Object.assign(next, state.panelSettings);
      next[action.payload.panelId] = mergePanelSettings(current, action.payload.patch);
      state.panelSettings = next;
    },
    /** A runtime visibility toggle (the layout menu's
     * checkboxes): set one category's flag and mark the state
     * user-set, so the startup seed stops applying. The
     * hide SIDE EFFECTS (closing the category's open panels)
     * are the launcher handler's job — they go through the
     * facade, which no reducer may touch. Like the seed, this
     * reducer touches nothing but the visibility fields. */
    shellVisibilityChanged(
      state,
      action: PayloadAction<{ category: ShellCategory; visible: boolean }>,
    ) {
      // Same defensive rule as the selectors (Dec 25, 2026):
      // a state whose visibility predates the field starts
      // from the all-shown default instead of throwing.
      state.visibility = {
        ...SHELL_VISIBILITY_ALL,
        ...state.visibility,
        [action.payload.category]: action.payload.visible,
      };
      state.visibilityUserSet = true;
    },
  },
});

export const {
  layoutChanged,
  layoutReset,
  dockAllRequested,
  layoutModeChanged,
  panelHistoryPushed,
  panelHistoryNavigated,
  shellVisibilitySeeded,
  shellVisibilityChanged,
  panelSettingsChanged,
} = layoutSlice.actions;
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
/** The Single detour's parked set (null outside a detour). */
export const selectParkedPanels = (state: LayoutRootState): ViewPanelDescriptor[] | null =>
  state.layout.parkedPanels;
/** The navigation history, oldest first. */
export const selectPanelHistory = (state: LayoutRootState): ViewPanelDescriptor[] =>
  state.layout.panelHistory;
/** The Back button's target: the most recent history entry
 * that is not the active panel (the engine's
 * panelHistoryBackTarget) — null when there is nowhere to go
 * back to, which is the button's disabled state. */
export const selectBackTarget = (state: LayoutRootState): ViewPanelDescriptor | null =>
  panelHistoryBackTarget(state.layout.panelHistory, state.layout.envelope.activePanelId || "");
/** The launcher's placement (launcherPlacement over the
 * envelope's open-panel count): what the host renders — the
 * launcher column, or the floating toggle + overlay drawer. */
export const selectLauncherPlacement = (state: LayoutRootState): LauncherPlacement =>
  launcherPlacement(state.layout.envelope.panels.length);
/** The shell visibility state (Dec 25, 2026): which of the
 * five shell surfaces are shown — the launcher's sections and
 * layout-menu checkboxes, the shell frame's Ask button, and
 * the ER diagram's open action all read it here. */
export const selectShellVisibility = (state: LayoutRootState): ShellVisibility =>
  // Defensive (Dec 25, 2026): a state object built outside the
  // persisted store (an old payload reconciled by an older
  // build, a hand-built test state) can carry no visibility at
  // all; readers get the all-shown default rather than a throw.
  state.layout.visibility ?? SHELL_VISIBILITY_ALL;
/** Whether ONE shell category is shown (the per-category
 * read the gates use). */
export const selectShellCategoryVisible = (
  state: LayoutRootState,
  category: ShellCategory,
): boolean => state.layout.visibility?.[category] ?? true;
const panelSettingsCache = new WeakMap<object, PanelSettings>();
/** One panel's saved settings (Dec 25, 2026): the stored
 * entry, sanitized, or the defaults when the panel has never
 * saved any. Defensive like the visibility selectors: a
 * persisted state that predates the field (or a hand-built
 * test state) reads as the defaults rather than throwing —
 * and store.ts' autoMergeLevel2 reconciler fills the field
 * from the initial state on rehydrate besides. */
export const selectPanelSettings = (
  state: LayoutRootState,
  panelId: string,
): PanelSettings => {
  const raw = state.layout.panelSettings?.[panelId];
  if (!raw || typeof raw !== "object") return DEFAULT_PANEL_SETTINGS;
  const cached = panelSettingsCache.get(raw);
  if (cached) return cached;
  const sanitized = sanitizePanelSettings(raw);
  panelSettingsCache.set(raw, sanitized);
  return sanitized;
};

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

/** The launcher placement the shell frame renders
 * (launcherPlacementInMode over the open-panel count and the
 * EFFECTIVE mode): the single-mode master-detail split keeps
 * the launcher as the column beside the one open panel on
 * desktop widths; on a mobile viewport the effective mode is
 * tabbed, so the count rule — and with it the overlay drawer —
 * stands. App.tsx renders from this selector; the count-only
 * selectLauncherPlacement above remains for its own readers. */
export const selectLauncherPlacementInMode = (state: EffectiveLayoutRootState): LauncherPlacement =>
  launcherPlacementInMode(
    state.layout.envelope.panels.length,
    effectiveLayoutMode(state.layout.layoutMode, state.ui.viewportMobile),
  );
