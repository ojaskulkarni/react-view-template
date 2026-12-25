// Ask × Layout — the THOROUGH test group (Dec 24, 2026, Ojas's
// explicit ask): Ask-driven panel operations exercised in EACH
// layout mode (tabbed, docked, stacked, overlay), reset-layout
// with Ask-opened panels present, and the processing indicator
// during Ask-driven loads. The quality bar is the Dashboard
// Template's proven trio: processing icon on load, left-panel
// click-to-load, simple reset layout.
//
// The fake facade records, for every open, the placement the
// binding WOULD apply in the current mode (panelAddPlacement —
// the same pure function binding.tsx calls), so each mode's
// Ask-driven opens are asserted against the real placement
// rules without Dockview.

import { beforeEach, describe, expect, test } from "bun:test";
import { executeDirective, registerPanelHandle } from "../src/agent/ask-panels";
import { DEFAULT_ASK_SETTINGS, type AskDirective } from "../src/agent/ask-core";
import { panelAddPlacement, type PanelEngineFacade, type ViewPanelDescriptor } from "../src/panels/engine";
import { facadeRef } from "../src/panels/facade";
import layoutReducer, {
  layoutChanged,
  layoutReset,
  selectLayoutMode,
  selectPanels,
  STARTUP_CONFIG,
  type LayoutMode,
} from "../src/store/layoutSlice";
import { store } from "../src/store/store";
import {
  panelCacheKey,
  panelLoadStarted,
  panelLoadSucceeded,
  selectPanelLoading,
} from "../src/store/panelDataSlice";

const MODES: LayoutMode[] = ["tabbed", "docked", "stacked", "overlay"];

interface RecordedOpen {
  descriptor: ViewPanelDescriptor;
  action: "added" | "focused";
  placement: ReturnType<typeof panelAddPlacement>;
}

let mode: LayoutMode = "tabbed";
let opens: RecordedOpen[] = [];
let openIds: string[] = [];
let closedIds: string[] = [];
let focusedIds: string[] = [];

function installFakeFacade(): void {
  opens = [];
  openIds = [];
  closedIds = [];
  focusedIds = [];
  facadeRef.current = {
    openPanel: (panel) => {
      const descriptor = panel as ViewPanelDescriptor;
      const active = openIds[openIds.length - 1];
      if (openIds.includes(descriptor.id)) {
        opens.push({ descriptor, action: "focused", placement: panelAddPlacement(mode, active, descriptor.id) });
        return { action: "focused", panelId: descriptor.id };
      }
      const placement = panelAddPlacement(mode, active, descriptor.id);
      openIds.push(descriptor.id);
      opens.push({ descriptor, action: "added", placement });
      return { action: "added", panelId: descriptor.id };
    },
    focusPanel: (panelId) => {
      focusedIds.push(panelId);
      return openIds.includes(panelId);
    },
    closePanel: (panelId) => {
      closedIds.push(panelId);
      openIds = openIds.filter((id) => id !== panelId);
      return true;
    },
    closeAllPanels: () => [],
    closeOtherPanels: () => [],
    activePanelId: () => openIds[openIds.length - 1] ?? null,
    cascade: () => undefined,
    serialize: () => ({}) as never,
    restore: () => undefined,
  } as unknown as PanelEngineFacade;
}

const ctx = {
  openPanels: [
    { panelId: "view-mvc-users", title: "Users", panelKey: "mvc-master", entityKey: "users" },
    { panelId: "mvc-edit-users-new", title: "New user", panelKey: "mvc-edit", entityKey: "users" },
  ],
  role: "admin",
  updatableBy: { users: ["admin"] },
  settings: DEFAULT_ASK_SETTINGS,
  confirmed: false,
};

async function ask(directive: AskDirective) {
  return executeDirective(directive, ctx);
}

describe("Ask-driven operations in EACH layout mode", () => {
  beforeEach(() => {
    installFakeFacade();
  });

  for (const m of MODES) {
    test(`mode=${m}: open by prompt, create-into-panel, re-open focuses, verbs by name, close by prompt`, async () => {
      mode = m;

      // Open by prompt: the Users master, through the manifest.
      const opened = await ask({ verb: "openMaster", entity: "users" });
      expect(opened.ok).toBe(true);
      const masterOpen = opens.find((o) => o.descriptor.id === "view-mvc-users");
      expect(masterOpen?.action).toBe("added");
      // The FIRST panel has nothing to dock against: it becomes
      // the anchor in every mode (overlay still flags floating —
      // the binding floats it once a second panel exists; the
      // placement function reports the intent).
      if (m === "tabbed" || m === "docked" || m === "stacked") expect(masterOpen!.placement).toEqual({});
      if (m === "overlay") expect(masterOpen!.placement.floating).toBe(true);

      // Create-into-panel: the headline flow, in this mode —
      // NOW the mode's placement rule applies, against the
      // master as the reference panel.
      const created = await ask({ verb: "openCreate", entity: "users" });
      expect(created.ok).toBe(true);
      const createOpen = opens.find((o) => o.descriptor.id === "mvc-edit-users-new");
      expect(createOpen?.action).toBe("added");
      if (m === "tabbed") expect(createOpen!.placement).toEqual({});
      if (m === "docked") {
        expect(createOpen!.placement.position?.direction).toBe("right");
        expect(createOpen!.placement.position?.referencePanel).toBe("view-mvc-users");
      }
      if (m === "stacked") {
        expect(createOpen!.placement.position?.direction).toBe("below");
        expect(createOpen!.placement.position?.referencePanel).toBe("view-mvc-users");
      }
      if (m === "overlay") expect(createOpen!.placement.floating).toBe(true);

      // Re-open by prompt focuses — never a duplicate, any mode.
      const again = await ask({ verb: "openMaster", entity: "users" });
      expect(again.ok).toBe(true);
      expect(opens.filter((o) => o.descriptor.id === "view-mvc-users" && o.action === "added").length).toBe(1);
      expect(opens[opens.length - 1]!.action).toBe("focused");

      // Panel verbs by name against the open master.
      let refreshes = 0;
      const root = { scrollTop: 42, scrollLeft: 9, scrollTo: () => {} } as unknown as HTMLElement;
      const unregister = registerPanelHandle("view-mvc-users", {
        root: () => root,
        refresh: () => {
          refreshes++;
        },
      });
      try {
        const scrolled = await ask({ verb: "scrollToTop", panel: "Users" });
        expect(scrolled.ok).toBe(true);
        const refreshed = await ask({ verb: "refresh", panel: "Users" });
        expect(refreshed.ok).toBe(true);
        expect(refreshes).toBe(1);
      } finally {
        unregister();
      }

      // Close by prompt goes through the facade's one close path.
      const closed = await ask({ verb: "close", panel: "Users" });
      expect(closed.ok).toBe(true);
      expect(closedIds).toContain("view-mvc-users");
    });
  }
});

describe("reset layout with Ask-opened panels present", () => {
  test("Reset restores the startup config — Ask-opened panels do not survive it, the mode resets too", () => {
    // An envelope carrying two Ask-opened panels (a master + a
    // create panel) in overlay mode, as the binding would sync.
    const withAskPanels = {
      version: 1,
      dockview: null,
      activePanelId: "mvc-edit-users-new",
      layoutMode: "overlay",
      panels: [
        ...STARTUP_CONFIG.panels,
        { id: "view-mvc-users", kind: "panel", title: "Users", panelId: "mvc-master", recordKind: "users" },
        { id: "mvc-edit-users-new", kind: "panel", title: "New user", panelId: "mvc-edit", recordKind: "users" },
      ],
    };
    let state = layoutReducer(undefined, layoutChanged(withAskPanels as never));
    expect(selectPanels({ layout: state }).map((p) => p.id)).toContain("view-mvc-users");
    state = layoutReducer(state, layoutReset());
    expect(selectPanels({ layout: state }).map((p) => p.id)).toEqual(STARTUP_CONFIG.panels.map((p) => p.id));
    expect(selectLayoutMode({ layout: state })).toBe(STARTUP_CONFIG.layoutMode);
  });
});

describe("processing indicator during Ask-driven loads", () => {
  test("an Ask refresh raises the panel's Redux loading flag for the load's duration, then clears it", async () => {
    installFakeFacade();
    const url = "/Users?panel=1&take=1000";
    const key = panelCacheKey("view-mvc-users", url);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const unregister = registerPanelHandle("view-mvc-users", {
      root: () => null,
      // The body-side load the handle's refresh runs in
      // production: started → (fetch in flight) → succeeded.
      refresh: async () => {
        store.dispatch(panelLoadStarted({ key, url, entityKey: "users" }));
        await gate;
        store.dispatch(panelLoadSucceeded({ key, html: "<p>users</p>" }));
      },
    });
    try {
      const pending = ask({ verb: "refresh", panel: "Users" });
      // Let the refresh begin; the indicator flag is up while
      // the load is in flight.
      await new Promise((r) => setTimeout(r, 0));
      expect(selectPanelLoading(store.getState(), "view-mvc-users")).toBe(true);
      release();
      const outcome = await pending;
      expect(outcome.ok).toBe(true);
      expect(selectPanelLoading(store.getState(), "view-mvc-users")).toBe(false);
    } finally {
      unregister();
      facadeRef.current = null;
    }
  });
});
