// ------------------------------------------------------- ui slice
// Cross-panel UI state that is NOT layout and NOT data: which
// business the workflow panel is showing, and the search panel's
// recent searches. Panels communicate through here (a period row
// click sets the workflow's business, then opens/focuses the
// workflow panel through the facade) instead of through props —
// panels are mounted by Dockview, so there is no common parent to
// pass props through.
//
// Not persisted: these are session conveniences. A reload falls
// back to the defaults (first business; no recent searches),
// which is the honest POC behavior.

import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export interface UiState {
  /** The business whose workflow the workflow panel shows.
   * Null = the first business in the data (the panel derives it). */
  workflowBusinessId: number | null;
  /** The business the Communication panel is filtered to.
   * Null = all businesses. Set when a business record asks for
   * that business's communication history. */
  communicationBusinessId: number | null;
  /** Recent search texts, newest first, de-duplicated, capped. */
  recentSearches: string[];
  /** The viewport is at mobile width (≤ MOBILE_BREAKPOINT_PX,
   * layoutSlice.ts): the effective layout mode is tabbed
   * (layoutSlice's effectiveLayoutMode). A measured fact about
   * the window, kept current by App's matchMedia listener —
   * session-only like everything in this slice, and it lives
   * here (not in the layout slice) precisely so redux-persist
   * never stores it: the persist whitelist is layout-only. */
  viewportMobile: boolean;
  /** The launcher overlay drawer is open. The drawer is how the
   * launcher appears whenever a panel is open (layoutSlice's
   * launcherPlacement "toggle", at every width): the host's
   * floating "☰ Panels" toggle opens it, and a launcher pick,
   * a backdrop tap, Escape or the toggle again closes it (App
   * owns those gestures). Session-only like the rest of this
   * slice — a reload never restores an open drawer. */
  launcherDrawerOpen: boolean;
}

const initialState: UiState = {
  workflowBusinessId: null,
  communicationBusinessId: null,
  recentSearches: [],
  viewportMobile: false,
  launcherDrawerOpen: false,
};

const MAX_RECENT_SEARCHES = 6;

const uiSlice = createSlice({
  name: "ui",
  initialState,
  reducers: {
    workflowBusinessSelected(state, action: PayloadAction<number>) {
      state.workflowBusinessId = action.payload;
    },
    communicationBusinessSelected(state, action: PayloadAction<number | null>) {
      state.communicationBusinessId = action.payload;
    },
    searchRemembered(state, action: PayloadAction<string>) {
      const text = action.payload.trim();
      if (!text) return;
      state.recentSearches = [
        text,
        ...state.recentSearches.filter((s) => s.toLowerCase() !== text.toLowerCase()),
      ].slice(0, MAX_RECENT_SEARCHES);
    },
    recentSearchesCleared(state) {
      state.recentSearches = [];
    },
    viewportMobileChanged(state, action: PayloadAction<boolean>) {
      state.viewportMobile = action.payload;
    },
    launcherDrawerChanged(state, action: PayloadAction<boolean>) {
      state.launcherDrawerOpen = action.payload;
    },
  },
});

export const {
  workflowBusinessSelected,
  communicationBusinessSelected,
  searchRemembered,
  recentSearchesCleared,
  viewportMobileChanged,
  launcherDrawerChanged,
} = uiSlice.actions;
export default uiSlice.reducer;

// ------------------------------------------------------- selectors

interface UiRootState {
  ui: UiState;
}

export const selectWorkflowBusinessId = (state: UiRootState): number | null =>
  state.ui.workflowBusinessId;
export const selectCommunicationBusinessId = (state: UiRootState): number | null =>
  state.ui.communicationBusinessId;
export const selectRecentSearches = (state: UiRootState): string[] => state.ui.recentSearches;
export const selectViewportMobile = (state: UiRootState): boolean => state.ui.viewportMobile;
export const selectLauncherDrawerOpen = (state: UiRootState): boolean =>
  state.ui.launcherDrawerOpen;
