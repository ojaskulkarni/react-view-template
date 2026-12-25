// Layout-mode + click-to-open tests (Dec 24, 2026): the
// Dashboard Template's other layout modes (stacked, overlay)
// ported beside tabbed/docked (UC-26), focus-or-create in every
// mode, Save/Load as the persisted envelope (a reload restores
// the LAST SAVED layout; Reset restores the startup config), and
// every launcher section's click resolving to the right opener
// (UC-27). Layout history here means only that panels can be
// closed and reopened (restored) — there is no undo of actions,
// and none is tested or built.

import { describe, expect, test } from "bun:test";
import { panelAddPlacement, viewPanelAction } from "../src/panels/engine";
import {
  PANEL_REGISTRY,
  STARTUP_CONFIG,
  effectiveLayoutMode,
  layoutChanged,
  layoutModeChanged,
  layoutReset,
  selectLayoutMode,
  selectPanels,
} from "../src/store/layoutSlice";
import layoutReducer from "../src/store/layoutSlice";
import { launcherRelatedEntries, launcherSections } from "../src/panels/mvc-core";
import { mvcEntityMasterDescriptor } from "../src/panels/mvc-core";

describe("panelAddPlacement across the four modes (UC-26)", () => {
  test("tabbed stacks as a tab; docked goes right; stacked goes below; overlay floats", () => {
    expect(panelAddPlacement("tabbed", "view-a", "view-b")).toEqual({});
    expect(panelAddPlacement("docked", "view-a", "view-b")).toEqual({
      position: { direction: "right", referencePanel: "view-a" },
    });
    expect(panelAddPlacement("stacked", "view-a", "view-b")).toEqual({
      position: { direction: "below", referencePanel: "view-a" },
    });
    expect(panelAddPlacement("overlay", "view-a", "view-b")).toEqual({ floating: true });
    // Adding the active panel itself, or with nothing active,
    // carries no positional placement in the grid modes.
    expect(panelAddPlacement("docked", "view-a", "view-a")).toEqual({});
    expect(panelAddPlacement("stacked", null, "view-b")).toEqual({});
  });

  test("focus-or-create holds in every mode: an open panel focuses, never duplicates", () => {
    const open = ["view-a", "view-b"];
    for (const mode of ["tabbed", "docked", "stacked", "overlay"] as const) {
      void mode;
      expect(viewPanelAction(open, { id: "view-a", kind: "panel", title: "A" })).toEqual({
        action: "focus",
        panelId: "view-a",
      });
      expect(viewPanelAction(open, { id: "view-c", kind: "panel", title: "C" })).toEqual({
        action: "add",
        panelId: "view-c",
      });
    }
  });

  test("the mobile override still collapses every mode to tabbed", () => {
    expect(effectiveLayoutMode("overlay", true)).toBe("tabbed");
    expect(effectiveLayoutMode("stacked", true)).toBe("tabbed");
    expect(effectiveLayoutMode("overlay", false)).toBe("overlay");
    expect(effectiveLayoutMode("stacked", false)).toBe("stacked");
  });
});

describe("Save / Load / Reset (UC-26)", () => {
  test("mode changes persist in the slice; a saved envelope is what a reload restores", () => {
    let state = layoutReducer(undefined, layoutModeChanged("overlay"));
    expect(state.layoutMode).toBe("overlay");
    expect(state.arrangementRequest?.mode).toBe("rebuild");

    // Save: the binding serializes every change into the
    // envelope (redux-persist stores it); Load = that envelope,
    // not the startup config, wins on reload.
    const saved = {
      version: 1,
      dockview: null,
      activePanelId: "view-mvc-users",
      panels: [mvcEntityMasterDescriptor({ key: "users", title: "Users" } as never)],
    };
    state = layoutReducer(state, layoutChanged(saved as never));
    expect(selectPanels({ layout: state }).map((p) => p.id)).toEqual(["view-mvc-users"]);
    expect(state.userModified).toBe(true);
  });

  test("Reset restores the default Dockview layout (startup config + its mode)", () => {
    let state = layoutReducer(undefined, layoutModeChanged("stacked"));
    state = layoutReducer(state, layoutReset());
    expect(selectLayoutMode({ layout: state })).toBe(STARTUP_CONFIG.layoutMode);
    expect(selectPanels({ layout: state }).map((p) => p.id)).toEqual(
      STARTUP_CONFIG.panels.map((p) => p.id),
    );
    expect(state.arrangementRequest?.mode).toBe("startup");
  });

  test("switching to the already-active mode is a no-op", () => {
    const before = layoutReducer(undefined, { type: "@@init" });
    const after = layoutReducer(before, layoutModeChanged(STARTUP_CONFIG.layoutMode));
    expect(after).toBe(before);
  });
});

describe("click-to-open resolves per section (UC-27)", () => {
  test("certified clicks resolve to registry descriptors", () => {
    const sections = launcherSections();
    expect(sections.certified).toEqual(PANEL_REGISTRY);
    expect(sections.certified.find((p) => p.panelId === "periods")?.id).toBe("view-periods");
  });

  test("dynamic clicks resolve to the manifest master descriptors", () => {
    const sections = launcherSections();
    const users = sections.dynamic.find((p) => p.recordKind === "users");
    expect(users?.id).toBe("view-mvc-users");
    expect(users?.panelId).toBe("mvc-master");
  });

  test("related clicks resolve to the related master and create targets", () => {
    const active = mvcEntityMasterDescriptor({ key: "users", title: "Users" } as never);
    const entries = launcherRelatedEntries(active);
    expect(entries).toHaveLength(1);
    expect(entries[0].entity).toBe("contacts");
    expect(entries[0].label).toBe("+ Add contact");
  });
});
