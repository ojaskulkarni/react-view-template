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
  /** Recent search texts, newest first, de-duplicated, capped. */
  recentSearches: string[];
}

const initialState: UiState = {
  workflowBusinessId: null,
  recentSearches: [],
};

const MAX_RECENT_SEARCHES = 6;

const uiSlice = createSlice({
  name: "ui",
  initialState,
  reducers: {
    workflowBusinessSelected(state, action: PayloadAction<number>) {
      state.workflowBusinessId = action.payload;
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
  },
});

export const { workflowBusinessSelected, searchRemembered, recentSearchesCleared } = uiSlice.actions;
export default uiSlice.reducer;

// ------------------------------------------------------- selectors

interface UiRootState {
  ui: UiState;
}

export const selectWorkflowBusinessId = (state: UiRootState): number | null =>
  state.ui.workflowBusinessId;
export const selectRecentSearches = (state: UiRootState): string[] => state.ui.recentSearches;
