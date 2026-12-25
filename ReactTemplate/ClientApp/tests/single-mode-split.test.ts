// ---------------------------------- single-mode split round
// Dec 25, 2026 (PanelHost 0.6.0): the four behaviors of the
// round, pinned at the levels this codebase tests at:
//
//   - SINGLE = MASTER-DETAIL SPLIT: the mode-aware launcher
//     placement (layoutSlice's launcherPlacementInMode /
//     selectLauncherPlacementInMode) — single keeps the
//     launcher as the left column beside the one open panel on
//     desktop; on a mobile viewport the effective mode is
//     tabbed, so the count rule (overlay drawer) stands.
//   - ASK MOBILE FIT: the engine's fitFloatingGeometry — a
//     fresh float (the Ask panel's 760×500 request) is shrunk
//     and placed fully inside a phone-width area, untouched on
//     a desktop area.
//   - HIDE MEANS HIDE EVERYWHERE: filterOpenEntriesByVisibility
//     — the launcher's OPEN-PANELS list drops a hidden
//     category's entries (a panel restored from a saved layout
//     can be open while its category is hidden).
//   - BACK IN THE PANEL TOOLBAR: the header button's target
//     input over the real slices — a back target exists (or
//     not); the click composition itself (trim + focus/reopen)
//     is pinned in single-panel-mode.test.ts. 0.6.0 ALSO
//     gated the button's rendering on the effective mode
//     being single; 0.7.0 removed the mode gate (Back is a
//     panel-level control in every mode — the placement rule
//     is the engine's panelHeaderBackApplies, pinned in
//     panel-list-filters.test.ts), so the mode assertions
//     below now pin only the target and the presentation
//     facts they always measured.
//
// The Bootstrap menu/list markup (the Layout dropdown, the
// list groups, the ExportMenu dropdown) is rendering — the
// smoke checklist in DELIVERY-single-mode-split.md covers it.

import { describe, expect, test } from "bun:test";
import {
  fitFloatingGeometry,
  openViewEntriesFromPanels,
  serializeDockviewLayout,
  type ViewPanelDescriptor,
} from "../src/panels/engine";
import {
  SHELL_VISIBILITY_ALL,
  filterOpenEntriesByVisibility,
  type ShellVisibility,
} from "../src/panels/shell-visibility";
import layoutReducer, {
  STARTUP_CONFIG,
  launcherPlacementInMode,
  layoutChanged,
  layoutModeChanged,
  panelHistoryPushed,
  registryPanel,
  selectBackTarget,
  selectEffectiveLayoutMode,
  selectLauncherPlacementInMode,
  selectPanels,
  type LayoutState,
} from "../src/store/layoutSlice";
import uiReducer, { viewportMobileChanged, type UiState } from "../src/store/uiSlice";

const initLayout = (): LayoutState => layoutReducer(undefined, { type: "@@init" });
const initUi = (): UiState => uiReducer(undefined, { type: "@@init" });
const mobileUi = (): UiState => uiReducer(initUi(), viewportMobileChanged(true));
const state = (layout: LayoutState, ui: UiState) => ({ layout, ui });

const ALL: ShellVisibility = { ...SHELL_VISIBILITY_ALL };
const withOff = (patch: Partial<ShellVisibility>): ShellVisibility => ({ ...ALL, ...patch });

// ------------------------------------------------- the split

describe("launcherPlacementInMode (the master-detail exception)", () => {
  test("single is the column at every open count", () => {
    expect(launcherPlacementInMode(0, "single")).toBe("column");
    expect(launcherPlacementInMode(1, "single")).toBe("column");
    expect(launcherPlacementInMode(3, "single")).toBe("column");
  });

  test("every other mode follows the open-panel count", () => {
    for (const mode of ["tabbed", "docked", "stacked", "overlay"] as const) {
      expect(launcherPlacementInMode(0, mode)).toBe("column");
      expect(launcherPlacementInMode(1, mode)).toBe("toggle");
      expect(launcherPlacementInMode(3, mode)).toBe("toggle");
    }
  });
});

describe("selectLauncherPlacementInMode over the real slices", () => {
  test("single with a panel open keeps the column (the split)", () => {
    const single = layoutReducer(initLayout(), layoutModeChanged("single"));
    // The mode switch collapsed the startup set to its one
    // docked panel — a panel IS open, and the placement is
    // still the column (the count rule alone would say toggle).
    expect(selectPanels({ layout: single })).toHaveLength(1);
    expect(selectLauncherPlacementInMode(state(single, initUi()))).toBe("column");
  });

  test("single on a mobile viewport presents tabbed — the drawer rule stands", () => {
    const single = layoutReducer(initLayout(), layoutModeChanged("single"));
    expect(selectEffectiveLayoutMode(state(single, mobileUi()))).toBe("tabbed");
    expect(selectLauncherPlacementInMode(state(single, mobileUi()))).toBe("toggle");
  });

  test("single with nothing open is the column on mobile too (nothing to overlay)", () => {
    const single = layoutReducer(initLayout(), layoutModeChanged("single"));
    const emptied = layoutReducer(single, layoutChanged(serializeDockviewLayout(null, "", [])));
    expect(selectLauncherPlacementInMode(state(emptied, mobileUi()))).toBe("column");
  });

  test("docked with panels open stays the toggle (no regression)", () => {
    expect(selectLauncherPlacementInMode(state(initLayout(), initUi()))).toBe("toggle");
  });

  test("leaving single restores the count rule", () => {
    const single = layoutReducer(initLayout(), layoutModeChanged("single"));
    const back = layoutReducer(single, layoutModeChanged("docked"));
    expect(selectPanels({ layout: back }).length).toBeGreaterThan(0);
    expect(selectLauncherPlacementInMode(state(back, initUi()))).toBe("toggle");
  });
});

// --------------------------------------------- the Ask fit

describe("fitFloatingGeometry (a fresh float fits the area)", () => {
  const askRequest = { x: 28, y: 28, width: 760, height: 500 };

  test("a desktop area leaves the request untouched", () => {
    expect(fitFloatingGeometry(askRequest, { width: 1440, height: 900 })).toEqual(askRequest);
  });

  test("a phone-width area shrinks the width and keeps the margin", () => {
    const fitted = fitFloatingGeometry(askRequest, { width: 390, height: 844 });
    expect(fitted.width).toBe(390 - 24);
    expect(fitted.x).toBe(12);
    expect(fitted.x + fitted.width).toBeLessThanOrEqual(390 - 12);
    // The height already fits: size and position unchanged.
    expect(fitted.height).toBe(500);
    expect(fitted.y).toBe(28);
  });

  test("an oversized height shrinks too, and the position pulls inside", () => {
    const fitted = fitFloatingGeometry(
      { x: 300, y: 640, width: 200, height: 900 },
      { width: 390, height: 700 },
    );
    expect(fitted.height).toBe(700 - 24);
    expect(fitted.y).toBe(12);
    expect(fitted.y + fitted.height).toBeLessThanOrEqual(700 - 12);
    expect(fitted.x + fitted.width).toBeLessThanOrEqual(390 - 12);
  });

  test("a non-positive span leaves that axis untouched (the clamp convention)", () => {
    const fitted = fitFloatingGeometry(askRequest, { width: 0, height: 844 });
    expect(fitted.x).toBe(askRequest.x);
    expect(fitted.width).toBe(askRequest.width);
    expect(fitted.height).toBe(askRequest.height);
  });

  test("a zero margin fits edge to edge", () => {
    const fitted = fitFloatingGeometry(askRequest, { width: 390, height: 844 }, 0);
    expect(fitted.width).toBe(390);
    expect(fitted.x).toBe(0);
  });
});

// --------------------------------------- hide means hide

describe("filterOpenEntriesByVisibility (the open-panels list)", () => {
  const recordPanel: ViewPanelDescriptor = {
    id: "record-business-3",
    kind: "record",
    title: "Sunny Day Cafe",
    recordKind: "business",
    recordId: 3,
  };
  const mvcEdit: ViewPanelDescriptor = {
    id: "mvc-edit-users-5",
    kind: "form",
    title: "Edit User",
    panelId: "mvc-edit",
    recordKind: "users",
    recordId: 5,
  };
  const panels = [recordPanel, mvcEdit];
  const entries = openViewEntriesFromPanels(panels, recordPanel.id);
  const ghost = { panelId: "view-gone", title: "Gone", detail: "", active: false };

  test("everything shown keeps every entry", () => {
    expect(filterOpenEntriesByVisibility(entries, panels, ALL)).toEqual(entries);
  });

  test("hiding MVC drops the MVC form's entry, keeps the record's", () => {
    const out = filterOpenEntriesByVisibility(entries, panels, withOff({ mvc: false }));
    expect(out.map((e) => e.panelId)).toEqual([recordPanel.id]);
  });

  test("hiding predefined drops the record's entry, keeps the form's", () => {
    const out = filterOpenEntriesByVisibility(entries, panels, withOff({ predefined: false }));
    expect(out.map((e) => e.panelId)).toEqual([mvcEdit.id]);
  });

  test("an entry whose descriptor is gone is kept (unclassifiable is not hidden)", () => {
    const out = filterOpenEntriesByVisibility(
      [...entries, ghost],
      panels,
      withOff({ mvc: false, predefined: false }),
    );
    expect(out.map((e) => e.panelId)).toEqual([ghost.panelId]);
  });

  test("the inputs are not mutated", () => {
    const before = [...entries];
    filterOpenEntriesByVisibility(entries, panels, withOff({ mvc: false }));
    expect(entries).toEqual(before);
  });
});

// --------------------------------------- the toolbar Back

describe("the toolbar Back button's render inputs", () => {
  const entriesPanel = STARTUP_CONFIG.panels[0]!;
  const ledger = registryPanel("ledger-chart")!;
  const periods = registryPanel("periods")!;

  /** A single-mode state that opened Entries → Ledger Chart →
   * Periods, with Periods active: the toolbar Back target is
   * the Ledger Chart. */
  const singleWithHistory = (): LayoutState => {
    let s = layoutReducer(initLayout(), layoutModeChanged("single"));
    s = layoutReducer(s, panelHistoryPushed(entriesPanel));
    s = layoutReducer(s, panelHistoryPushed(ledger));
    s = layoutReducer(s, panelHistoryPushed(periods));
    s = layoutReducer(
      s,
      layoutChanged(serializeDockviewLayout(null, periods.id, [periods])),
    );
    return s;
  };

  test("single on desktop + a history target → the button renders enabled", () => {
    const s = singleWithHistory();
    expect(selectEffectiveLayoutMode(state(s, initUi()))).toBe("single");
    expect(selectBackTarget({ layout: s })?.id).toBe(ledger.id);
  });

  test("the same state on mobile presents tabbed — and the target survives (0.7.0: the header Back follows the panel's location, not the mode)", () => {
    const s = singleWithHistory();
    expect(selectEffectiveLayoutMode(state(s, mobileUi()))).toBe("tabbed");
    expect(selectBackTarget({ layout: s })?.id).toBe(ledger.id);
  });

  test("single with no history → no target (the button's disabled state)", () => {
    const s = layoutReducer(initLayout(), layoutModeChanged("single"));
    expect(selectBackTarget({ layout: s })).toBeNull();
  });
});
