// --------------------------------------------- panel data slice
// The panel data cache (Dec 24, 2026): fragment HTML fetched for
// a panel lives in Redux, keyed by panel + URL (parameters
// included), together with the panel's loading state. The rules
// (Ojas, Dec 24, 2026):
//
//   - SERVE FROM STATE: a panel that has a ready cache entry is
//     served from the store as-is. Switching panels NEVER
//     implicitly refetches.
//   - Refresh is EXPLICIT (a toolbar button, an Ask refresh verb)
//     or triggered by the entity's changed event
//     (HX-Trigger / changedEvent): invalidation drops the
//     entity's entries, and a visible panel then refetches —
//     saved data is never served stale after a change.
//   - The PROCESSING INDICATOR reads the panel's loading flag
//     from this slice (any in-flight entry for the panel).
//   - NO RECORD CAP (Dec 24, 2026, Ojas's correction): panels
//     fetch complete result sets — there is no default limit
//     and no per-panel limit override. (An earlier
//     DEFAULT_PANEL_RECORD_LIMIT of 1,000 was removed by that
//     correction, here and server-side in PanelRequest.)
//
// NEW file (Dec 24, 2026). Not persisted: the cache is a session
// cache — a reload refetches, the LAYOUT (layoutSlice) is what
// persists. Reintegration inventory: DELIVERY-ask-layer.md,
// "For Copilot reintegration" — do not re-add a second cache.

import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export interface PanelDataEntry {
  status: "loading" | "ready" | "error";
  /** The cached fragment HTML ("" until ready). */
  html: string;
  /** The URL (with parameters) the entry was fetched from. */
  url: string;
  /** The manifest entity the entry belongs to — invalidation is
   * per entity (the changed event names the entity). */
  entityKey: string;
}

export interface PanelDataState {
  entries: Record<string, PanelDataEntry>;
}

const initialState: PanelDataState = { entries: {} };

const panelDataSlice = createSlice({
  name: "panelData",
  initialState,
  reducers: {
    panelLoadStarted(
      state,
      action: PayloadAction<{ key: string; url: string; entityKey: string }>,
    ) {
      state.entries[action.payload.key] = {
        status: "loading",
        html: state.entries[action.payload.key]?.html ?? "",
        url: action.payload.url,
        entityKey: action.payload.entityKey,
      };
    },
    panelLoadSucceeded(state, action: PayloadAction<{ key: string; html: string }>) {
      const entry = state.entries[action.payload.key];
      if (entry) {
        entry.status = "ready";
        entry.html = action.payload.html;
      }
    },
    panelLoadFailed(state, action: PayloadAction<{ key: string }>) {
      const entry = state.entries[action.payload.key];
      if (entry) entry.status = "error";
    },
    /** The entity's changed event fired: drop every entry of
     * that entity. Visible panels refetch (with the processing
     * indicator); nothing stale is served afterwards. */
    panelEntityInvalidated(state, action: PayloadAction<{ entityKey: string }>) {
      for (const key of Object.keys(state.entries)) {
        if (state.entries[key].entityKey === action.payload.entityKey) {
          delete state.entries[key];
        }
      }
    },
    /** One panel's explicit refresh: drop just its entries. */
    panelInvalidated(state, action: PayloadAction<{ panelId: string }>) {
      for (const key of Object.keys(state.entries)) {
        if (key.startsWith(`${action.payload.panelId}::`)) delete state.entries[key];
      }
    },
  },
});

export const {
  panelLoadStarted,
  panelLoadSucceeded,
  panelLoadFailed,
  panelEntityInvalidated,
  panelInvalidated,
} = panelDataSlice.actions;
export default panelDataSlice.reducer;

// ------------------------------------------------------------ helpers

/** The cache key for one panel + URL: parameters ride in the
 * URL, so a different search is a different entry. */
export function panelCacheKey(panelId: string, url: string): string {
  return `${panelId}::${url}`;
}

interface PanelDataRootState {
  panelData: PanelDataState;
}

export function selectPanelEntry(
  state: PanelDataRootState,
  key: string,
): PanelDataEntry | undefined {
  return state.panelData.entries[key];
}

/** True while ANY entry for this panel is loading — the flag the
 * per-panel processing indicator renders from. */
export function selectPanelLoading(state: PanelDataRootState, panelId: string): boolean {
  const prefix = `${panelId}::`;
  return Object.entries(state.panelData.entries).some(
    ([key, entry]) => key.startsWith(prefix) && entry.status === "loading",
  );
}

