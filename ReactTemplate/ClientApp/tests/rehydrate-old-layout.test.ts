// --------------------------------- rehydrate of old payloads
// Dec 25, 2026 (the blank-page fix): the visibility round
// added fields to the persisted layout slice (visibility,
// visibilityUserSet, panelHistory, parkedPanels). A browser
// that had saved its layout under the previous build holds a
// payload WITHOUT those fields. redux-persist's default
// reconciler (autoMergeLevel1) hard-replaces the whole layout
// slice with the persisted object, so the new fields came back
// undefined — and selectShellCategoryVisible, reading
// `visibility[category]` on undefined, threw during the first
// render. Every returning user got a blank white page; a fresh
// browser (no saved layout) mounted fine.
//
// The fix, pinned here:
//   - store.ts's persist config uses autoMergeLevel2, which
//     merges one level deeper: fields the payload predates
//     fall back to the slice's initial state;
//   - the visibility selectors, the toggle reducer, and the
//     module mirror all tolerate a missing visibility anyway
//     (defense in depth — a state built by hand or reconciled
//     by an older build must never throw a reader).

import { describe, expect, test } from "bun:test";
import autoMergeLevel2 from "redux-persist/lib/stateReconciler/autoMergeLevel2";
import { resolvePersistStateReconciler } from "../src/store/store";
import layoutReducer, {
  selectPanelSettings,
  selectShellCategoryVisible,
  selectShellVisibility,
  shellVisibilityChanged,
  type LayoutState,
} from "../src/store/layoutSlice";

const initLayout = (): LayoutState => layoutReducer(undefined, { type: "@@init" });
import { SHELL_VISIBILITY_ALL, setCurrentShellVisibility, currentShellVisibility } from "../src/panels/shell-visibility";
import { DEFAULT_PANEL_SETTINGS } from "../src/schema/panel-settings";

/** A saved layout from before visibility and chart field mappings:
 * it has the older panel-settings shape but none of the newer
 * layout fields or category/series/measure selections. */
const OLD_LAYOUT = {
  envelope: {
    version: 1,
    engine: "dockview",
    engineVersion: "7.0.4",
    activePanelId: "view-mvc-entries",
    dockview: null,
    panels: [
      { id: "view-mvc-entries", kind: "panel", title: "Entries", panelId: "mvc-master", recordKind: "entries" },
      { id: "view-ledger-chart", kind: "panel", title: "Ledger Chart", panelId: "ledger-chart" },
      { id: "view-expense-chart", kind: "panel", title: "Monthly Expenses", panelId: "expense-chart" },
    ],
  },
  userModified: true,
  arrangementRequest: null,
  layoutMode: "docked",
  panelSettings: {
    "view-direct-entry": {
      filterText: "paid",
      conditions: [{ field: "status", op: "equals", value: "paid" }],
      view: "chart",
      chartType: "bar",
      chartField: "status",
      monthFilter: "",
    },
  },
} as const;

describe("rehydrating a pre-visibility payload", () => {
  test("the configured reconciler unwraps the CJS default export used by Vite", () => {
    expect(resolvePersistStateReconciler(autoMergeLevel2)).toBe(autoMergeLevel2);
    expect(resolvePersistStateReconciler({ default: autoMergeLevel2 })).toBe(autoMergeLevel2);
    expect(() => resolvePersistStateReconciler({ default: {} })).toThrow(
      "redux-persist autoMergeLevel2 did not resolve to a callable reconciler.",
    );
  });

  test("autoMergeLevel2 fills the fields the payload predates", () => {
    const initialRoot = {
      layout: initLayout(),
      panelData: undefined,
      refreshQueue: undefined,
      log: undefined,
      auth: undefined,
      ui: undefined,
    };
    const inbound = { layout: OLD_LAYOUT, _persist: { version: 1, rehydrated: true } };
    // autoMergeLevel2(inbound, original, reduced, config)
    const reconciled = autoMergeLevel2(
      inbound as never,
      initialRoot as never,
      initialRoot as never,
      { debug: false } as never,
    ) as { layout: Record<string, unknown> };
    expect(reconciled.layout.visibility).toEqual(SHELL_VISIBILITY_ALL);
    expect(reconciled.layout.visibilityUserSet).toBe(false);
    expect(reconciled.layout.panelHistory).toEqual([]);
    expect(reconciled.layout.parkedPanels).toBeNull();
    // …and the payload's own values survive the merge.
    expect(reconciled.layout.userModified).toBe(true);
    expect(reconciled.layout.layoutMode).toBe("docked");
    expect(selectPanelSettings(
      { layout: reconciled.layout as unknown as LayoutState },
      "view-direct-entry",
    )).toEqual({
      ...DEFAULT_PANEL_SETTINGS,
      filterText: "paid",
      conditions: [{ field: "status", op: "equals", value: "paid" }],
      view: "chart",
      chartField: "status",
    });
  });

  test("the selectors tolerate a layout with no visibility at all", () => {
    const state = { layout: OLD_LAYOUT } as never;
    expect(selectShellVisibility(state)).toEqual(SHELL_VISIBILITY_ALL);
    expect(selectShellCategoryVisible(state, "ask")).toBe(true);
    expect(selectShellCategoryVisible(state, "charts")).toBe(true);
  });

  test("the toggle reducer starts from the default when visibility is missing", () => {
    const broken = OLD_LAYOUT as never;
    const next = layoutReducer(broken, shellVisibilityChanged({ category: "charts", visible: false }));
    expect(next.visibility).toEqual({ ...SHELL_VISIBILITY_ALL, charts: false });
    expect(next.visibilityUserSet).toBe(true);
  });

  test("the module mirror normalizes a missing visibility", () => {
    setCurrentShellVisibility(undefined as never);
    expect(currentShellVisibility()).toEqual(SHELL_VISIBILITY_ALL);
    setCurrentShellVisibility(SHELL_VISIBILITY_ALL);
  });
});
