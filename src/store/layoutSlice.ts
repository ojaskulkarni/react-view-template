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

/** Every panel the launcher can open. Panel identity is the
 * descriptor id (deterministic — the engine's reuse rule); kind
 * "panel" + panelId names the hosted view ViewPanel dispatches on. */
export const PANEL_REGISTRY: ViewPanelDescriptor[] = [
  { id: "view-periods", kind: "panel", title: "Periods", panelId: "periods" },
  { id: "view-workflow", kind: "panel", title: "Workflow", panelId: "workflow" },
  { id: "view-contacts", kind: "panel", title: "Contacts", panelId: "contacts" },
  { id: "view-search", kind: "panel", title: "Search", panelId: "search" },
];

export function registryPanel(panelId: string): ViewPanelDescriptor | undefined {
  return PANEL_REGISTRY.find((p) => p.panelId === panelId);
}

/** Which panels open at first launch, and which is active. The
 * Search panel is registered but not opened — it opens on demand
 * from the launcher. */
export const STARTUP_CONFIG: { panels: ViewPanelDescriptor[]; activePanelId: string } = {
  panels: [
    registryPanel("periods")!,
    registryPanel("workflow")!,
    registryPanel("contacts")!,
  ],
  activePanelId: "view-periods",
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
   * floating groups (the layout menu's Dock action). */
  arrangementRequest: { id: number; mode: "startup" | "docked" } | null;
}

const initialState: LayoutState = {
  envelope: startupEnvelope(),
  userModified: false,
  arrangementRequest: null,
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
     * until the user changes the layout again). */
    layoutReset(state) {
      state.envelope = startupEnvelope();
      state.userModified = true;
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
  },
});

export const { layoutChanged, layoutReset, dockAllRequested } = layoutSlice.actions;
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
