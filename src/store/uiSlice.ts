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
  /** The viewport is in portrait orientation (height ≥ width):
   * the host drops the header band so the surface gets the
   * full viewport height (App.tsx). A measured fact about the
   * window, kept current by App's matchMedia listener —
   * session-only like the viewport width flag beside it, and
   * here (not in the layout slice) so redux-persist never
   * stores it. */
  viewportPortrait: boolean;
  /** The launcher overlay drawer is open. The drawer is how the
   * launcher appears whenever a panel is open (layoutSlice's
   * launcherPlacement "toggle", at every width): the host's
   * floating "☰ Panels" toggle opens it, and a launcher pick,
   * a backdrop tap, Escape or the toggle again closes it (App
   * owns those gestures). Session-only like the rest of this
   * slice — a reload never restores an open drawer. */
  launcherDrawerOpen: boolean;
  /** Where the user has dragged the launcher drawer, as an
   * offset from its default spot (the left edge, full height):
   * null = never dragged, the drawer sits at the default. The
   * drawer is movable by its top handle (App owns the pointer
   * gestures); the reducer clamps every move through
   * clampLauncherDrawerPosition so the drawer can never be
   * parked out of reach. Session-only — a reload returns the
   * drawer to the left edge — and the host resets it to null
   * when the launcher placement flips back to the column. */
  launcherDrawerPos: LauncherDrawerPosition | null;
}

/** The launcher drawer's dragged offset from its default
 * spot (left edge, full height), in CSS pixels. */
export interface LauncherDrawerPosition {
  x: number;
  y: number;
}

/** The measurements a drawer move is clamped against: the
 * viewport the drawer must stay reachable in, and the drawer's
 * own rendered size. Measured by the host at drag start (App) —
 * the reducer never touches the DOM. */
export interface LauncherDrawerBounds {
  viewportWidth: number;
  viewportHeight: number;
  drawerWidth: number;
  drawerHeight: number;
}

/** One drawer move: the raw candidate offset plus the bounds
 * it is clamped against. */
export interface LauncherDrawerMove extends LauncherDrawerBounds {
  x: number;
  y: number;
}

/** How much of the drawer must stay inside the viewport on
 * each axis, however far it is dragged: the drawer can slide
 * mostly off any edge, but at least this strip of it always
 * remains on screen to grab again. */
export const LAUNCHER_DRAWER_KEEP_PX = 48;

/** Clamp a candidate drawer offset so the drawer stays
 * reachable: on each axis the offset keeps at least
 * LAUNCHER_DRAWER_KEEP_PX of the drawer inside the viewport.
 * Pure — the move reducer applies it, the tests pin it. */
export function clampLauncherDrawerPosition(
  pos: LauncherDrawerPosition,
  bounds: LauncherDrawerBounds,
): LauncherDrawerPosition {
  const keep = LAUNCHER_DRAWER_KEEP_PX;
  const clampAxis = (v: number, size: number, viewport: number) =>
    Math.min(Math.max(v, keep - size), viewport - keep);
  return {
    x: clampAxis(pos.x, bounds.drawerWidth, bounds.viewportWidth),
    y: clampAxis(pos.y, bounds.drawerHeight, bounds.viewportHeight),
  };
}

const initialState: UiState = {
  workflowBusinessId: null,
  communicationBusinessId: null,
  recentSearches: [],
  viewportMobile: false,
  viewportPortrait: false,
  launcherDrawerOpen: false,
  launcherDrawerPos: null,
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
    viewportPortraitChanged(state, action: PayloadAction<boolean>) {
      state.viewportPortrait = action.payload;
    },
    launcherDrawerChanged(state, action: PayloadAction<boolean>) {
      state.launcherDrawerOpen = action.payload;
    },
    /** A drawer drag move: the candidate offset is clamped
     * against the measured bounds before it is stored, so the
     * stored position is always a reachable one. */
    launcherDrawerMoved(state, action: PayloadAction<LauncherDrawerMove>) {
      const { x, y, ...bounds } = action.payload;
      state.launcherDrawerPos = clampLauncherDrawerPosition({ x, y }, bounds);
    },
    /** Forget the dragged offset: the drawer returns to its
     * default spot at the left edge. The host dispatches this
     * when the launcher placement flips back to the column
     * (the last open panel closed). */
    launcherDrawerPositionReset(state) {
      state.launcherDrawerPos = null;
    },
  },
});

export const {
  workflowBusinessSelected,
  communicationBusinessSelected,
  searchRemembered,
  recentSearchesCleared,
  viewportMobileChanged,
  viewportPortraitChanged,
  launcherDrawerChanged,
  launcherDrawerMoved,
  launcherDrawerPositionReset,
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
export const selectViewportPortrait = (state: UiRootState): boolean => state.ui.viewportPortrait;
export const selectLauncherDrawerOpen = (state: UiRootState): boolean =>
  state.ui.launcherDrawerOpen;
export const selectLauncherDrawerPos = (state: UiRootState): LauncherDrawerPosition | null =>
  state.ui.launcherDrawerPos;
