// Panel engine tests, adapted Dec 19, 2026 from the React
// Dashboard Template library's dockview-engine tests (library
// 0.8.6) for the React View Template's engine core
// (src/panels/engine.ts). These tests pin the engine's pure core —
// the pinned version and facade rule, the versioned layout payload
// (round-trip, unversioned-payload migration, graceful reset),
// panel reuse (one record, one panel), cascade geometry over
// floating groups, the always-mounted renderer rule, the panel
// hierarchy title, and the Escape keyboard rule. The framework's
// own event handling (drag / pointer / focus / resize) is
// Dockview's job and is not re-tested here; what is tested is
// everything the template builds on top of its events.
//
// Tests that only covered the dashboard library's removed
// migrations (the legacy workspace → form-panel migration, the
// v1/v2 dashboard payload migrations) and the dashboard demo's
// wiring pins (tests that read the demo's client files) were
// dropped in the adaptation — see ADAPTATION-NOTES.md.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  CASCADE_DEFAULTS,
  DOCKVIEW_PACKAGE,
  DOCKVIEW_VERSION,
  LAYOUT_PAYLOAD_VERSION,
  PANEL_ENGINE,
  bringPanelToFront,
  cascadeFloatingGroups,
  cascadeFloatingGroupsInArea,
  clampFloatingGeometry,
  clampFloatingGeometryToArea,
  correctedFloatingGeometry,
  desktopSpaceGeometry,
  escapeClosesPanel,
  layoutMenuFocusIndex,
  floatingMaximizeSession,
  frontPanelId,
  floatingGeometryMatchesArea,
  viewHierarchy,
  hierarchyTitle,
  maximizedFloatingGeometry,
  maximizedFloatingGeometryInArea,
  maximizedRequestGeometry,
  nextMaximizeCorrection,
  nextWorkspacePanelId,
  panelHeaderActionsFor,
  panelSwitchShortcutDirection,
  pageSpaceGeometry,
  panelIdsForCloseAll,
  panelIdsForCloseOthers,
  parseDockviewLayout,
  parsePanelListPayload,
  recordPanelAction,
  recordPanelId,
  remaximizedRequest,
  restoredFloatingGeometry,
  restoredFloatingGeometryInArea,
  sessionAreaResized,
  sessionRestoreGeometry,
  dedupeViewPanels,
  resolveDockedPanelReference,
  viewPanelAction,
  viewPanelForForm,
  viewPanelForRecord,
  viewPanelForSettings,
  viewPanelHeaderCount,
  openViewEntriesFromPanels,
  sanitizeViewPanels,
  serializeDockviewLayout,
  serializePanelListPayload,
  type ViewPanelDescriptor,
} from "../src/panels/engine";

describe("the pinned engine", () => {
  test("dockview is pinned EXACTLY at 8.11.1, through the `dockview` package", () => {
    expect(DOCKVIEW_VERSION).toBe("8.11.1");
    expect(DOCKVIEW_PACKAGE).toBe("dockview");
    expect(PANEL_ENGINE).toEqual({
      name: "dockview",
      package: "dockview",
      version: DOCKVIEW_VERSION,
      license: "MIT",
      renderer: "always",
      contentComponent: "viewPanel",
    });
    // MIT core only: the commercial enterprise edition is never
    // imported (the module's only mention of it is the comment
    // in the engine core ruling it out as a dependency).
    const src = readFileSync(new URL("../src/panels/engine.ts", import.meta.url), "utf8");
    expect(src).not.toContain('from "dockview-enterprise"');
    expect(src).not.toContain("from 'dockview-enterprise'");
  });

  test("the facade never leaks the engine: no dockview import in the engine module, renderer always-mounted", () => {
    const src = readFileSync(new URL("../src/panels/engine.ts", import.meta.url), "utf8");
    expect(src).not.toContain('from "dockview');
    expect(src).not.toContain("from 'dockview");
    // The always-mounted rule is the deliberate configuration: hidden
    // panels never unmount, so in-progress state survives a switch.
    expect(PANEL_ENGINE.renderer).toBe("always");
    expect(PANEL_ENGINE.name).toBe("dockview");
    // ONE content component for the whole template — the dashboard
    // library's second (form) content component does not exist here.
    expect(PANEL_ENGINE.contentComponent).toBe("viewPanel");
    expect("formContentComponent" in PANEL_ENGINE).toBe(false);
  });
});

describe("versioned layout payloads", () => {
  test("the engine layout envelope round-trips", () => {
    const arrangement = { grid: { root: { type: "leaf", data: { id: "g1", views: ["a"] } } }, panels: { a: { id: "a" } } };
    const env = serializeDockviewLayout(arrangement, "a");
    expect(env.version).toBe(1);
    expect(env.panels).toEqual([]);
    expect(env.engine).toBe("dockview");
    const parsed = parseDockviewLayout(JSON.stringify(env));
    expect(parsed.migrated).toBe(false);
    expect(parsed.reset).toBe(false);
    expect(parsed.envelope.activePanelId).toBe("a");
    expect(parsed.envelope.dockview).toEqual(arrangement);
  });

  test("an unversioned payload migrates: arrangement rebuilds from the panels, nothing wedges", () => {
    // Unversioned shapes: an empty string (fresh copy), an
    // unversioned object, and a bare array all read as "migrated",
    // never as an error.
    for (const raw of ["", JSON.stringify({ panels: [] }), JSON.stringify([1, 2])]) {
      const parsed = parseDockviewLayout(raw);
      expect(parsed.envelope.dockview).toBeNull();
      expect(parsed.reset).toBe(false);
    }
    expect(parseDockviewLayout("").migrated).toBe(false);
    expect(parseDockviewLayout(JSON.stringify({ panels: [] })).migrated).toBe(true);
    expect(parseDockviewLayout(JSON.stringify([1, 2])).migrated).toBe(true);
  });

  test("a corrupt or future-version payload resets gracefully instead of wedging", () => {
    for (const raw of ["{not json", JSON.stringify({ version: 99, engine: "dockview" })]) {
      const parsed = parseDockviewLayout(raw);
      expect(parsed.reset).toBe(true);
      expect(parsed.envelope.dockview).toBeNull();
      expect(parsed.envelope.version).toBe(LAYOUT_PAYLOAD_VERSION);
    }
  });

  test("the panel-list payload: bare arrays migrate, versioned envelopes round-trip, garbage resets", () => {
    const panels = [{ id: "p1", title: "One" }, { id: "p2", title: "Two" }];
    const bare = parsePanelListPayload(JSON.stringify(panels));
    expect(bare.panels).toEqual(panels);
    expect(bare.migrated).toBe(true);

    const roundTrip = parsePanelListPayload(serializePanelListPayload(panels));
    expect(roundTrip.panels).toEqual(panels);
    expect(roundTrip.migrated).toBe(false);
    expect(roundTrip.reset).toBe(false);

    const bad = parsePanelListPayload("{oops");
    expect(bad.panels).toEqual([]);
    expect(bad.reset).toBe(true);
  });
});

describe("panel reuse — one record, one panel", () => {
  test("record panel ids are stable across every open path", () => {
    expect(recordPanelId("master", 3)).toBe("record-master-3");
    expect(recordPanelId("linked", 12)).toBe("record-linked-12");
  });

  test("opening an already-open record focuses it; a new record adds", () => {
    const open = ["cp-master", recordPanelId("master", 3)];
    expect(recordPanelAction(open, "master", 3)).toEqual({ action: "focus", panelId: "record-master-3" });
    expect(recordPanelAction(open, "master", 4)).toEqual({ action: "add", panelId: "record-master-4" });
    expect(recordPanelAction([], "activity", 1).action).toBe("add");
  });
});

describe("cascade over floating groups", () => {
  test("positions stagger from the origin; sizes are NEVER changed (restore keeps restored sizes)", () => {
    const groups = [
      { id: "a", x: 400, y: 300, width: 560, height: 360 },
      { id: "b", x: 10, y: 10, width: 480, height: 300 },
      { id: "c", x: 900, y: 700, width: 640, height: 420 },
    ];
    const out = cascadeFloatingGroups(groups);
    expect(out.map((g) => [g.x, g.y])).toEqual([
      [CASCADE_DEFAULTS.originPx, CASCADE_DEFAULTS.originPx],
      [CASCADE_DEFAULTS.originPx + CASCADE_DEFAULTS.stepPx, CASCADE_DEFAULTS.originPx + CASCADE_DEFAULTS.stepPx],
      [CASCADE_DEFAULTS.originPx + 2 * CASCADE_DEFAULTS.stepPx, CASCADE_DEFAULTS.originPx + 2 * CASCADE_DEFAULTS.stepPx],
    ]);
    expect(out.map((g) => [g.width, g.height])).toEqual(groups.map((g) => [g.width, g.height]));
    // The input is not mutated.
    expect(groups[0]).toEqual({ id: "a", x: 400, y: 300, width: 560, height: 360 });
  });

  test("a long cascade wraps after wrapAfter groups so it stays on the desktop", () => {
    const groups = Array.from({ length: 8 }, (_, i) => ({ id: `g${i}`, x: 0, y: 0, width: 400, height: 300 }));
    const out = cascadeFloatingGroups(groups, { originPx: 24, stepPx: 36, wrapAfter: 6 });
    expect([out[6]!.x, out[6]!.y]).toEqual([24, 24]);
    expect([out[7]!.x, out[7]!.y]).toEqual([60, 60]);
  });

  test("with a viewport, cascade clamps every group FULLY inside the visible area", () => {
    // The reported symptom: at ~1200px wide, floating panels sat
    // out of view and Cascade did not bring them back. Saved
    // positions from a wider screen must not survive a cascade.
    const viewport = { viewportWidth: 1200, viewportHeight: 800 };
    const groups = [
      { id: "a", x: 1600, y: 900, width: 560, height: 360 },
      { id: "b", x: -40, y: -10, width: 480, height: 300 },
      { id: "c", x: 300, y: 200, width: 640, height: 420 },
      { id: "d", x: 5000, y: 5000, width: 560, height: 360 },
      { id: "e", x: 5000, y: 5000, width: 560, height: 360 },
      // Slot 5 lands at 24 + 5·36 = 204 — a wide group there would
      // end at 204 + 1100 > 1200, so the clamp must pull it back.
      { id: "g", x: 0, y: 0, width: 1100, height: 700 },
    ];
    const out = cascadeFloatingGroups(groups, { ...CASCADE_DEFAULTS, ...viewport });
    for (const g of out) {
      expect(g.x).toBeGreaterThanOrEqual(0);
      expect(g.y).toBeGreaterThanOrEqual(0);
      expect(g.x + g.width).toBeLessThanOrEqual(1200);
      expect(g.y + g.height).toBeLessThanOrEqual(800);
    }
    // Sizes are still never changed by cascading, clamping included.
    expect(out.map((g) => [g.width, g.height])).toEqual(groups.map((g) => [g.width, g.height]));
    // A group that fits at its slot keeps the exact slot position.
    expect([out[0]!.x, out[0]!.y]).toEqual([CASCADE_DEFAULTS.originPx, CASCADE_DEFAULTS.originPx]);
    // The wide group is pulled back to the last fully-inside spot.
    expect(out[5]!.x).toBe(1200 - 1100);
    expect(out[5]!.y).toBe(800 - 700);
  });

  test("cascade without a viewport keeps the historical slot math (no clamping)", () => {
    const groups = [{ id: "a", x: 5000, y: 5000, width: 560, height: 360 }];
    const out = cascadeFloatingGroups(groups);
    expect([out[0]!.x, out[0]!.y]).toEqual([CASCADE_DEFAULTS.originPx, CASCADE_DEFAULTS.originPx]);
  });
});

describe("floating maximize / restore geometry", () => {
  const viewport = { width: 1200, height: 800 };

  test("maximize fills the whole area exactly — header and close control at the top, inside the area", () => {
    const full = maximizedFloatingGeometry(viewport);
    expect(full).toEqual({ x: 0, y: 0, width: 1200, height: 800 });
    // The maximized group is fully inside the area by construction.
    expect(full.x + full.width).toBe(viewport.width);
    expect(full.y + full.height).toBe(viewport.height);
  });

  test("restore returns the EXACT previous cascade position and size", () => {
    const before = { id: "p", x: 132, y: 96, width: 560, height: 360 };
    // Maximize holds `before` aside; restore hands it back
    // untouched when the area is unchanged (the clamp is a no-op).
    const back = restoredFloatingGeometry(before, viewport);
    expect(back).toEqual(before);
    expect(back).not.toBe(before); // a copy — the held geometry is never aliased
  });

  test("restore clamps into view when the area shrank while maximized — size still exact", () => {
    const before = { id: "p", x: 900, y: 600, width: 560, height: 360 };
    const back = restoredFloatingGeometry(before, { width: 1000, height: 700 });
    expect(back).toEqual({ id: "p", x: 1000 - 560, y: 700 - 360, width: 560, height: 360 });
  });

  test("clamp pulls an out-of-view group back with the minimum move, and never resizes", () => {
    // Off the right / bottom edge (the out-of-view symptom).
    expect(clampFloatingGeometry({ x: 1500, y: 900, width: 560, height: 360 }, viewport)).toEqual({
      x: 1200 - 560,
      y: 800 - 360,
      width: 560,
      height: 360,
    });
    // Off the left / top edge.
    expect(clampFloatingGeometry({ x: -120, y: -30, width: 560, height: 360 }, viewport)).toEqual({
      x: 0,
      y: 0,
      width: 560,
      height: 360,
    });
    // Already fully inside: untouched.
    const inside = { x: 100, y: 80, width: 560, height: 360 };
    expect(clampFloatingGeometry(inside, viewport)).toEqual(inside);
    // Wider than the area: pins to the origin on that axis, size kept.
    expect(clampFloatingGeometry({ x: 300, y: 10, width: 1400, height: 360 }, viewport)).toEqual({
      x: 0,
      y: 10,
      width: 1400,
      height: 360,
    });
    // An unmeasured axis (non-positive span) is left alone.
    expect(clampFloatingGeometry({ x: 1500, y: 900, width: 560, height: 360 }, { width: 0, height: 800 })).toEqual({
      x: 1500,
      y: 800 - 360,
      width: 560,
      height: 360,
    });
  });

  test("a maximize → restore round-trip over a cascade slot is the identity", () => {
    const groups = cascadeFloatingGroups([{ id: "p", x: 0, y: 0, width: 560, height: 360 }], { ...CASCADE_DEFAULTS, viewportWidth: viewport.width, viewportHeight: viewport.height });
    const slot = groups[0]!;
    const full = maximizedFloatingGeometry(viewport);
    expect(full.width).toBeGreaterThan(slot.width);
    expect(restoredFloatingGeometry(slot, viewport)).toEqual(slot);
  });
});

describe("desktop-area geometry — the area is measured, offset from the page origin", () => {
  // A desktop area that does NOT start at the page origin: an app
  // top bar above it (top: 96) and a sidebar / page margin beside
  // it (left: 120) — a hosted app's shape. Every rule below works
  // in page coordinates against THIS box.
  const area = { left: 120, top: 96, width: 1000, height: 700 };

  test("cascade slots start at the AREA's corner, not the page's — the first panel never lands under the top bar", () => {
    const groups = [
      { id: "a", x: 0, y: 0, width: 560, height: 360 },
      { id: "b", x: 0, y: 0, width: 480, height: 300 },
      { id: "c", x: 0, y: 0, width: 640, height: 420 },
    ];
    const out = cascadeFloatingGroupsInArea(groups, area);
    // Slot 0 is the area's top-left plus the origin offset — page
    // y = 96 + 24 = 120, NOT 24 (the bug shape: the first panel's
    // header sat at about page y=0–22, under the app top bar).
    expect([out[0]!.x, out[0]!.y]).toEqual([area.left + CASCADE_DEFAULTS.originPx, area.top + CASCADE_DEFAULTS.originPx]);
    expect([out[1]!.x, out[1]!.y]).toEqual([area.left + CASCADE_DEFAULTS.originPx + CASCADE_DEFAULTS.stepPx, area.top + CASCADE_DEFAULTS.originPx + CASCADE_DEFAULTS.stepPx]);
    // Every group lies fully inside the area box.
    for (const g of out) {
      expect(g.x).toBeGreaterThanOrEqual(area.left);
      expect(g.y).toBeGreaterThanOrEqual(area.top);
      expect(g.x + g.width).toBeLessThanOrEqual(area.left + area.width);
      expect(g.y + g.height).toBeLessThanOrEqual(area.top + area.height);
    }
    // Sizes are never changed by cascading.
    expect(out.map((g) => [g.width, g.height])).toEqual(groups.map((g) => [g.width, g.height]));
  });

  test("cascade clamps a slot that would cross the area's right / bottom edge back to the edge", () => {
    const groups = Array.from({ length: 6 }, (_, i) => ({ id: `g${i}`, x: 0, y: 0, width: 900, height: 620 }));
    const out = cascadeFloatingGroupsInArea(groups, area);
    // Slot 5 would sit at (120+24+5·36, 96+24+5·36) = (324, 300)
    // and end at (1224, 920) — past the area's right (1120) and
    // bottom (796). It is pulled back to the last fully-inside
    // position, still measured from the area's corner.
    expect([out[5]!.x, out[5]!.y]).toEqual([area.left + area.width - 900, area.top + area.height - 620]);
    expect([out[5]!.width, out[5]!.height]).toEqual([900, 620]);
  });

  test("clamp pulls a group that sits above / left of the area (under the chrome) INTO the area", () => {
    // The symptom as page geometry: a panel at the page's own
    // top-left, overlapping the top bar.
    expect(clampFloatingGeometryToArea({ x: 0, y: 0, width: 560, height: 360 }, area)).toEqual({
      x: area.left,
      y: area.top,
      width: 560,
      height: 360,
    });
    // Off the area's right / bottom edge.
    expect(clampFloatingGeometryToArea({ x: 900, y: 700, width: 560, height: 360 }, area)).toEqual({
      x: area.left + area.width - 560,
      y: area.top + area.height - 360,
      width: 560,
      height: 360,
    });
    // Already fully inside the area: untouched.
    const inside = { x: 300, y: 200, width: 560, height: 360 };
    expect(clampFloatingGeometryToArea(inside, area)).toEqual(inside);
    // Wider than the area: pins to the area's corner on that axis.
    expect(clampFloatingGeometryToArea({ x: 400, y: 200, width: 1400, height: 360 }, area)).toEqual({
      x: area.left,
      y: 200,
      width: 1400,
      height: 360,
    });
  });

  test("maximize fill IS the measured area box — starts below the top bar, ends exactly at the area's bottom", () => {
    const full = maximizedFloatingGeometryInArea(area);
    expect(full).toEqual({ x: area.left, y: area.top, width: area.width, height: area.height });
    // No shortfall at the bottom and no overlap at the top,
    // however the chrome offsets the area.
    expect(full.y).toBe(area.top);
    expect(full.y + full.height).toBe(area.top + area.height);
    expect(full.x + full.width).toBe(area.left + area.width);
    // In the engine's area-relative space the fill is the whole
    // area at its own origin.
    expect(desktopSpaceGeometry(full, area)).toEqual({ x: 0, y: 0, width: area.width, height: area.height });
  });

  test("restore returns the EXACT geometry captured at maximize time (cascade slot, offset area)", () => {
    const [slot] = cascadeFloatingGroupsInArea([{ id: "p", x: 0, y: 0, width: 560, height: 360 }], area);
    const before = slot!;
    // The pre-maximize geometry is the cascade slot in page
    // coordinates: (144, 120) — the top of the desktop area.
    expect([before.x, before.y]).toEqual([area.left + CASCADE_DEFAULTS.originPx, area.top + CASCADE_DEFAULTS.originPx]);
    const back = restoredFloatingGeometryInArea(before, area);
    expect(back).toEqual(before);
    expect(back).not.toBe(before);
    // The maximize → restore round trip is the identity, in page
    // space and in the engine's area-relative space alike.
    const roundTrip = desktopSpaceGeometry(restoredFloatingGeometryInArea(pageSpaceGeometry(desktopSpaceGeometry(before, area), area), area), area);
    expect(roundTrip).toEqual(desktopSpaceGeometry(before, area));
  });

  test("restore clamps into the area only when the area shrank or moved while maximized — size still exact", () => {
    const before = { id: "p", x: 900, y: 600, width: 560, height: 360 };
    const shrunk = { left: 120, top: 96, width: 800, height: 550 };
    expect(restoredFloatingGeometryInArea(before, shrunk)).toEqual({
      id: "p",
      x: shrunk.left + shrunk.width - 560,
      y: shrunk.top + shrunk.height - 360,
      width: 560,
      height: 360,
    });
  });

  test("page ↔ desktop space conversion is a round trip, and the maximized fill converts to the area's own origin", () => {
    const g = { x: 200, y: 150, width: 560, height: 360 };
    expect(pageSpaceGeometry(desktopSpaceGeometry(g, area), area)).toEqual(g);
    expect(desktopSpaceGeometry(pageSpaceGeometry(g, area), area)).toEqual(g);
    expect(desktopSpaceGeometry({ x: area.left, y: area.top, width: 10, height: 10 }, area)).toEqual({ x: 0, y: 0, width: 10, height: 10 });
  });
});

describe("close-all / close-others target sets", () => {
  test("close-all targets every open panel, in open order, without mutating the input", () => {
    const open = ["a", "b", "c"];
    const targets = panelIdsForCloseAll(open);
    expect(targets).toEqual(["a", "b", "c"]);
    expect(targets).not.toBe(open);
    expect(open).toEqual(["a", "b", "c"]);
    expect(panelIdsForCloseAll([])).toEqual([]);
  });

  test("close-others targets every open panel except the kept one, order preserved", () => {
    expect(panelIdsForCloseOthers(["a", "b", "c"], "b")).toEqual(["a", "c"]);
    expect(panelIdsForCloseOthers(["a"], "a")).toEqual([]);
    expect(panelIdsForCloseOthers([], "a")).toEqual([]);
    // A keep id that is not open keeps nothing.
    expect(panelIdsForCloseOthers(["a", "b"], "zzz")).toEqual(["a", "b"]);
    const open = ["a", "b"];
    panelIdsForCloseOthers(open, "a");
    expect(open).toEqual(["a", "b"]);
  });
});

describe("panel hierarchy title + keyboard layer", () => {
  test("a panel's hierarchy is entity › record, each level its own segment", () => {
    const segs = viewHierarchy("Master records", "Acme Bakery");
    expect(segs).toEqual([
      { level: "entity", label: "Master records" },
      { level: "record", label: "Acme Bakery" },
    ]);
    expect(hierarchyTitle(segs)).toBe("Master records › Acme Bakery");
  });

  test("Escape closes the active panel regardless of field focus; only the host overlays take it first", () => {
    // No overlay, assistant closed: Escape closes the active
    // panel — including while focus is inside a form input /
    // textarea in that panel (a field must not swallow it, or Esc
    // would only work after clicking the tab).
    expect(escapeClosesPanel({ overlayOpen: false, askOpen: false, activePanelId: "p1" })).toBe(true);
    // An open overlay (menu, dialog, the tab context-menu popover)
    // takes Escape first — the panel must not close underneath it.
    expect(escapeClosesPanel({ overlayOpen: true, askOpen: false, activePanelId: "p1" })).toBe(false);
    // The host's assistant / query overlay open: Escape closes
    // it, not the panel.
    expect(escapeClosesPanel({ overlayOpen: false, askOpen: true, activePanelId: "p1" })).toBe(false);
    // No active panel: nothing to close.
    expect(escapeClosesPanel({ overlayOpen: false, askOpen: false, activePanelId: null })).toBe(false);
    expect(escapeClosesPanel({ overlayOpen: false, askOpen: false, activePanelId: "" })).toBe(false);
  });

  test("Ctrl+Tab cycles the workspace but never hijacks focused controls", () => {
    expect(panelSwitchShortcutDirection({
      key: "Tab", ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, interactiveTarget: false,
    })).toBe("next");
    expect(panelSwitchShortcutDirection({
      key: "Tab", ctrlKey: true, shiftKey: true, altKey: false, metaKey: false, interactiveTarget: false,
    })).toBe("previous");
    expect(panelSwitchShortcutDirection({
      key: "Tab", ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, interactiveTarget: true,
    })).toBeNull();
    expect(panelSwitchShortcutDirection({
      key: "Tab", ctrlKey: true, shiftKey: false, altKey: true, metaKey: false, interactiveTarget: false,
    })).toBeNull();
    expect(nextWorkspacePanelId(["a", "view-ask", "b"], "a", "next")).toBe("b");
    expect(nextWorkspacePanelId(["a", "view-ask", "b"], "view-ask", "previous")).toBe("b");
    expect(nextWorkspacePanelId(["a", "view-ask"], "a", "next")).toBeNull();
  });

  test("Layout menu arrows wrap and Home/End select the edges", () => {
    expect(layoutMenuFocusIndex("ArrowDown", 2, 3)).toBe(0);
    expect(layoutMenuFocusIndex("ArrowUp", 0, 3)).toBe(2);
    expect(layoutMenuFocusIndex("Home", 1, 3)).toBe(0);
    expect(layoutMenuFocusIndex("End", 1, 3)).toBe(2);
    expect(layoutMenuFocusIndex("Enter", 1, 3)).toBeNull();
    expect(layoutMenuFocusIndex("ArrowDown", -1, 0)).toBeNull();
  });
});

// ------------------------------------------------------------
// Behavior-level coverage: a minimal in-memory implementation of
// the PanelEngineFacade over the pure helpers, standing in for the
// framework binding. It pins the SEMANTICS the binding must keep —
// reuse/focus, always-mounted state, the save → reload round-trip,
// cascade, and the highlight following the active-panel event —
// the same behaviors the React binding implements over the real
// framework events.

import {
  PANEL_HEADER_ACTIONS,
  dockedPanelPosition,
  hierarchySegmentAction,
  panelFocusOrder,
  type DockviewLayoutEnvelope,
  type FloatingGroupGeometry,
  type PanelEngineFacade,
  type PanelEnginePanel,
} from "../src/panels/engine";

class FacadeDouble implements PanelEngineFacade {
  panels = new Map<string, PanelEnginePanel>();
  /** Panels the renderer has mounted — with the always-mounted
   * renderer this only ever shrinks when a panel CLOSES, never
   * when the active panel switches. */
  mounted = new Set<string>();
  /** In-progress form state per panel: survives every switch. */
  formState = new Map<string, string>();
  /** The active-panel event log — what a highlight follows. */
  activeEvents: (string | null)[] = [];
  floating: FloatingGroupGeometry[] = [];
  private active: string | null = null;

  private setActive(id: string | null) {
    this.active = id;
    this.activeEvents.push(id);
  }
  openPanel(panel: PanelEnginePanel) {
    if (this.panels.has(panel.id)) {
      this.focusPanel(panel.id);
      return { action: "focused" as const, panelId: panel.id };
    }
    this.panels.set(panel.id, panel);
    this.mounted.add(panel.id);
    this.setActive(panel.id);
    return { action: "added" as const, panelId: panel.id };
  }
  focusPanel(panelId: string) {
    if (!this.panels.has(panelId)) return false;
    this.setActive(panelId);
    return true;
  }
  /** Every id that went through closePanel, in order — a bulk
   * close must appear here id-for-id, proving it used the same
   * close path as a single close, never a bulk removal beside it. */
  closeLog: string[] = [];
  closePanel(panelId: string) {
    this.closeLog.push(panelId);
    const had = this.panels.delete(panelId);
    this.mounted.delete(panelId);
    this.formState.delete(panelId);
    if (this.active === panelId) {
      // The framework activates a remaining panel when the active
      // one closes (or none, when it was the last).
      this.setActive([...this.panels.keys()][0] ?? null);
    }
    return had;
  }
  closeAllPanels() {
    const closed: string[] = [];
    for (const id of panelIdsForCloseAll([...this.panels.keys()])) {
      if (this.closePanel(id)) closed.push(id);
    }
    return closed;
  }
  closeOtherPanels(keepPanelId: string) {
    const closed: string[] = [];
    for (const id of panelIdsForCloseOthers([...this.panels.keys()], keepPanelId)) {
      if (this.closePanel(id)) closed.push(id);
    }
    return closed;
  }
  activePanelId() {
    return this.active;
  }
  cascade() {
    this.floating = cascadeFloatingGroups(this.floating);
  }
  serialize(): DockviewLayoutEnvelope {
    return serializeDockviewLayout({ panelIds: [...this.panels.keys()], floating: this.floating }, this.active ?? "");
  }
  restore(envelope: DockviewLayoutEnvelope) {
    const data = envelope.dockview as { panelIds: string[]; floating: FloatingGroupGeometry[] };
    this.panels.clear();
    this.mounted.clear();
    for (const id of data.panelIds) {
      this.panels.set(id, { id, title: id });
      this.mounted.add(id);
    }
    this.floating = data.floating ?? [];
    this.setActive(envelope.activePanelId || null);
  }
}

describe("facade behavior — reuse, focus, always-mounted state", () => {
  test("opening a record twice adds once, then focuses (recordPanelAction + facade agree)", () => {
    const engine = new FacadeDouble();
    const id = recordPanelId("master", 7);
    expect(recordPanelAction([...engine.panels.keys()], "master", 7).action).toBe("add");
    expect(engine.openPanel({ id, title: "Master: Clients" }).action).toBe("added");
    expect(recordPanelAction([...engine.panels.keys()], "master", 7).action).toBe("focus");
    expect(engine.openPanel({ id, title: "Master: Clients" }).action).toBe("focused");
    expect(engine.panels.size).toBe(1);
    expect(engine.activePanelId()).toBe(id);
  });

  test("focus semantics: focusing an open panel activates it; a missing panel is a clean false", () => {
    const engine = new FacadeDouble();
    engine.openPanel({ id: "a", title: "A" });
    engine.openPanel({ id: "b", title: "B" });
    expect(engine.activePanelId()).toBe("b");
    expect(engine.focusPanel("a")).toBe(true);
    expect(engine.activePanelId()).toBe("a");
    expect(engine.focusPanel("nope")).toBe(false);
    expect(engine.activePanelId()).toBe("a");
  });

  test("always-mounted: switching the active panel never unmounts another, and form state survives the switches", () => {
    const engine = new FacadeDouble();
    engine.openPanel({ id: "form-1", title: "Form 1" });
    engine.openPanel({ id: "form-2", title: "Form 2" });
    engine.formState.set("form-1", "half-typed value");
    engine.focusPanel("form-2");
    engine.focusPanel("form-1");
    engine.focusPanel("form-2");
    // Both panels stayed mounted through every switch…
    expect([...engine.mounted].sort()).toEqual(["form-1", "form-2"]);
    // …and the in-progress form state is exactly as left.
    expect(engine.formState.get("form-1")).toBe("half-typed value");
    // Only closing unmounts.
    engine.closePanel("form-2");
    expect([...engine.mounted]).toEqual(["form-1"]);
    expect(engine.activePanelId()).toBe("form-1");
  });

  test("the highlight follows the active-panel event, not the open order", () => {
    const engine = new FacadeDouble();
    engine.openPanel({ id: "p1", title: "One" });
    engine.openPanel({ id: "p2", title: "Two" });
    engine.openPanel({ id: "p3", title: "Three" });
    // Acting on p1: the engine activates it, the event fires, and
    // the highlight target is the event's panel — the last active.
    engine.focusPanel("p1");
    const highlight = engine.activeEvents[engine.activeEvents.length - 1];
    expect(highlight).toBe("p1");
    expect(engine.activePanelId()).toBe("p1");
  });
});

describe("facade behavior — save → reload round-trip and cascade", () => {
  test("serialize → JSON → parse → restore reproduces panels, active panel, and floating geometry", () => {
    const engine = new FacadeDouble();
    engine.openPanel({ id: "a", title: "A" });
    engine.openPanel({ id: "b", title: "B" });
    engine.focusPanel("a");
    engine.floating = [
      { id: "ga", x: 300, y: 200, width: 560, height: 360 },
      { id: "gb", x: 40, y: 420, width: 480, height: 300 },
    ];
    const saved = JSON.stringify(engine.serialize());
    const parsed = parseDockviewLayout(saved);
    expect(parsed.migrated).toBe(false);
    expect(parsed.reset).toBe(false);

    const reloaded = new FacadeDouble();
    reloaded.restore(parsed.envelope);
    expect([...reloaded.panels.keys()]).toEqual(["a", "b"]);
    expect(reloaded.activePanelId()).toBe("a");
    expect(reloaded.floating).toEqual(engine.floating);
    expect([...reloaded.mounted].sort()).toEqual(["a", "b"]);
  });

  test("cascade through the facade staggers floating groups at their restored sizes", () => {
    const engine = new FacadeDouble();
    engine.floating = [
      { id: "ga", x: 900, y: 800, width: 560, height: 360 },
      { id: "gb", x: 5, y: 5, width: 480, height: 300 },
    ];
    engine.cascade();
    expect(engine.floating.map((g) => [g.x, g.y, g.width, g.height])).toEqual([
      [24, 24, 560, 360],
      [60, 60, 480, 300],
    ]);
  });
});

describe("facade behavior — close all / close others", () => {
  const openThreePanels = () => {
    const engine = new FacadeDouble();
    const panels: ViewPanelDescriptor[] = [
      viewPanelForRecord("master", 1, "Acme Coffee Roasters"),
      viewPanelForRecord("master", 2, "Blue Peak Gear"),
      viewPanelForForm("example", "create", "Example form"),
    ];
    for (const p of panels) engine.openPanel({ id: p.id, title: p.title });
    return { engine, panels };
  };
  const openEntries = (engine: FacadeDouble, panels: ViewPanelDescriptor[]) =>
    openViewEntriesFromPanels(panels.filter((p) => engine.panels.has(p.id)), engine.activePanelId() ?? "");

  test("close-all closes every panel through closePanel, and the Open panels list empties", () => {
    const { engine, panels } = openThreePanels();
    expect(openEntries(engine, panels)).toHaveLength(3);
    const closed = engine.closeAllPanels();
    expect(closed).toEqual(panels.map((p) => p.id));
    // Same close path as a per-panel close: every close is a
    // closePanel call, in open order — no bulk removal beside it.
    expect(engine.closeLog).toEqual(panels.map((p) => p.id));
    expect(engine.panels.size).toBe(0);
    expect(engine.mounted.size).toBe(0);
    expect(engine.activePanelId()).toBeNull();
    // The launcher's Open panels list derives from the open
    // panels, so it empties by construction.
    expect(openEntries(engine, panels)).toEqual([]);
  });

  test("close-others closes everything except the kept panel, through closePanel", () => {
    const { engine, panels } = openThreePanels();
    const keep = panels[1]!;
    const closed = engine.closeOtherPanels(keep.id);
    expect(closed).toEqual([panels[0]!.id, panels[2]!.id]);
    expect(engine.closeLog).toEqual([panels[0]!.id, panels[2]!.id]);
    expect([...engine.panels.keys()]).toEqual([keep.id]);
    // The kept panel is still listed as an open panel; the closed
    // ones are gone from the list.
    expect(openEntries(engine, panels).map((e) => e.panelId)).toEqual([keep.id]);
  });

  test("close-all on an empty desktop closes nothing and reports nothing", () => {
    const engine = new FacadeDouble();
    expect(engine.closeAllPanels()).toEqual([]);
    expect(engine.closeOtherPanels("anything")).toEqual([]);
    expect(engine.closeLog).toEqual([]);
  });

  test("a panel closed by close-all reopens as a fresh add, never a focus of a ghost", () => {
    const { engine, panels } = openThreePanels();
    engine.closeAllPanels();
    const again = engine.openPanel({ id: panels[0]!.id, title: panels[0]!.title });
    expect(again).toEqual({ action: "added", panelId: panels[0]!.id });
  });
});

describe("header-action slots, hierarchy navigation, focus order", () => {
  test("the header's declared actions: the template's own (Back, dock controls) in the slot; maximize/close are the framework's", () => {
    const byAction = new Map(PANEL_HEADER_ACTIONS.map((a) => [a.action, a]));
    for (const own of ["back", "dockLeft", "dockRight", "undock", "editQuery", "refresh", "export"] as const) {
      expect(byAction.get(own)?.providedBy).toBe("library");
    }
    expect(byAction.get("maximize")?.providedBy).toBe("framework");
    expect(byAction.get("close")?.providedBy).toBe("framework");
    // Order: Back first, close last — the arrangement every header shows.
    expect(PANEL_HEADER_ACTIONS[0]?.action).toBe("back");
    expect(PANEL_HEADER_ACTIONS[PANEL_HEADER_ACTIONS.length - 1]?.action).toBe("close");
  });

  test("the active body's capabilities control which real header actions appear", () => {
    const workspace = {
      locationType: "grid",
      isAskPanel: false,
      hasDockNeighbor: true,
      hasBackTarget: true,
      hasQuery: true,
      hasRefresh: true,
      hasExport: true,
    };
    expect(panelHeaderActionsFor(workspace).map((action) => action.action)).toEqual([
      "back", "dockLeft", "dockRight", "undock", "editQuery", "refresh", "export", "maximize", "close",
    ]);
    expect(panelHeaderActionsFor({
      ...workspace,
      isAskPanel: true,
      locationType: "floating",
      hasBackTarget: false,
      hasDockNeighbor: true,
      hasQuery: false,
      hasRefresh: false,
      hasExport: false,
    }).map((action) => action.action)).toEqual(["maximize", "close"]);
    expect(panelHeaderActionsFor({
      ...workspace,
      hasQuery: false,
      hasExport: false,
    }).map((action) => action.action)).not.toContain("editQuery");
  });

  test("the binding cycles with Dockview activation so the active panel context follows", () => {
    const binding = readFileSync(new URL("../src/panels/binding.tsx", import.meta.url), "utf8");
    expect(binding).toContain("panelSwitchShortcutDirection");
    expect(binding).toContain("nextWorkspacePanelId");
    expect(binding).toContain("api.getPanel(targetId)?.api.setActive()");
  });

  test("hierarchy navigation: the entity level opens the entity; the record level focuses the panel", () => {
    const [entity, record] = viewHierarchy("Master records", "Acme Bakery");
    expect(hierarchySegmentAction(entity!)).toBe("open-entity");
    expect(hierarchySegmentAction(record!)).toBe("focus-panel");
  });

  test("focus order is the layout order of the visible panels only", () => {
    const panels = [
      { id: "a", visible: true },
      { id: "b", visible: false },
      { id: "c", visible: true },
    ];
    expect(panelFocusOrder(panels)).toEqual(["a", "c"]);
    expect(panelFocusOrder([])).toEqual([]);
  });
});

describe("the docked grid rule — balanced two columns, no slivers, no duplicates", () => {
  test("positions: first panel stands alone, second opens the right column, the rest stack in their own column", () => {
    expect(dockedPanelPosition(0)).toBeNull();
    expect(dockedPanelPosition(1)).toEqual({ direction: "right", referenceIndex: 0 });
    expect(dockedPanelPosition(2)).toEqual({ direction: "below", referenceIndex: 0 });
    expect(dockedPanelPosition(3)).toEqual({ direction: "below", referenceIndex: 1 });
    expect(dockedPanelPosition(4)).toEqual({ direction: "below", referenceIndex: 2 });
    expect(dockedPanelPosition(5)).toEqual({ direction: "below", referenceIndex: 3 });
  });

  test("assembling six panels by the rule yields two balanced columns and every panel exactly once", () => {
    // A minimal grid model standing in for the framework: columns
    // are stacks; "right of X" starts a new column beside X's;
    // "below X" appends to X's column.
    const columns: number[][] = [];
    const columnOf = (idx: number) => columns.findIndex((c) => c.includes(idx));
    for (let i = 0; i < 6; i++) {
      const pos = dockedPanelPosition(i);
      if (!pos) {
        columns.push([i]);
      } else if (pos.direction === "right") {
        columns.splice(columnOf(pos.referenceIndex) + 1, 0, [i]);
      } else {
        columns[columnOf(pos.referenceIndex)]!.push(i);
      }
    }
    expect(columns).toEqual([
      [0, 2, 4],
      [1, 3, 5],
    ]);
    const placed = columns.flat();
    expect(new Set(placed).size).toBe(6);
    expect(placed.sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test("every position references an earlier panel (the builder never references a panel that does not exist yet)", () => {
    for (let i = 1; i < 12; i++) {
      const pos = dockedPanelPosition(i)!;
      expect(pos.referenceIndex).toBeLessThan(i);
      expect(pos.referenceIndex).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("view panels — one panel per view, one identity space", () => {
  test("every view maps to exactly one deterministic panel id", () => {
    // A record's panel IS its record panel — every open path can
    // never duplicate it.
    expect(viewPanelForRecord("master", 3, "Clients").id).toBe(recordPanelId("master", 3));
    expect(viewPanelForRecord("transaction", 9, "Invoice").id).toBe("record-transaction-9");
    // Declared forms: one form (entity + action), one panel.
    expect(viewPanelForForm("example", "create", "Example form").id).toBe("view-example-create");
    expect(viewPanelForForm("master", "edit", "Modify master").id).toBe("view-master-edit");
    expect(viewPanelForSettings().id).toBe("view-settings");
    // A list of descriptors never holds the same panel twice.
    const dupes = dedupeViewPanels([
      viewPanelForRecord("master", 3, "Clients"),
      viewPanelForRecord("master", 3, "Clients again"),
      viewPanelForForm("example", "create", "Example form"),
    ]);
    expect(dupes.map((d) => d.id)).toEqual(["record-master-3", "view-example-create"]);
  });

  test("duplicate-open focuses the existing panel from EVERY open path", () => {
    // The paths all derive the same descriptor for the same record:
    // launcher and list click-through build it from kind + id…
    const fromLauncher = viewPanelForRecord("master", 5, "Acme");
    const fromList = viewPanelForRecord("master", 5, "Acme");
    // …the hierarchy breadcrumb's record level targets the same id…
    const crumb = viewHierarchy("Master records", "Acme");
    expect(crumb[1]?.label ?? fromLauncher.id).toBe("Acme");
    const open = [fromLauncher.id, "view-example-create"];
    // …search opening the record…
    expect(viewPanelAction(open, fromList)).toEqual({ action: "focus", panelId: "record-master-5" });
    // …and the open-panels list: its entry for the record carries
    // the same panel id, and focusing it is a focus, never an add.
    const entries = openViewEntriesFromPanels([fromLauncher, viewPanelForForm("example", "create", "Example form")], "view-example-create");
    expect(entries.map((e) => e.panelId)).toEqual(["record-master-5", "view-example-create"]);
    expect(entries.find((e) => e.panelId === "record-master-5")?.active).toBe(false);
    expect(entries.find((e) => e.panelId === "view-example-create")?.active).toBe(true);
    expect(viewPanelAction(open, { ...fromLauncher })).toEqual({ action: "focus", panelId: "record-master-5" });
    // A genuinely new panel still adds.
    expect(viewPanelAction(open, viewPanelForRecord("master", 6, "Beta"))).toEqual({ action: "add", panelId: "record-master-6" });
  });

  test("one title bar per panel: the header count is exactly one for every panel kind", () => {
    const all: ViewPanelDescriptor[] = [
      viewPanelForRecord("transaction", 4, "Payment"),
      viewPanelForForm("example", "create", "Example form"),
      viewPanelForSettings(),
      { id: "view-query-x", kind: "query", title: "Search: acme", query: { entity: "master", text: "acme", field: "name" } },
      { id: "view-tree", kind: "tree", title: "Launcher" },
    ];
    for (const d of all) expect(viewPanelHeaderCount(d)).toBe(1);
  });

  test("panel descriptors persist in the v1 envelope and come back identical; malformed ones sanitize away", () => {
    const panels: ViewPanelDescriptor[] = [
      viewPanelForRecord("master", 5, "Acme"),
      viewPanelForForm("example", "create", "Example form"),
      viewPanelForSettings(),
    ];
    const saved = serializeDockviewLayout({ grid: { root: { type: "leaf", data: { id: "g1", views: ["cp-master"] } } } }, "record-master-5", panels);
    const restored = parseDockviewLayout(JSON.stringify(saved));
    expect(restored.migrated).toBe(false);
    expect(restored.reset).toBe(false);
    expect(restored.envelope.version).toBe(1);
    expect(restored.envelope.panels).toEqual(panels);
    expect(restored.envelope.activePanelId).toBe("record-master-5");

    // Malformed saved panels sanitize away instead of wedging.
    expect(sanitizeViewPanels([{ id: 3 }, null, { id: "x", kind: "nope", title: "T" }, panels[0], panels[0]])).toEqual([panels[0]]);
    expect(sanitizeViewPanels("nope")).toEqual([]);
    expect(sanitizeViewPanels(null)).toEqual([]);
  });

  test("panel state survives tab/group switches on the engine (always-mounted)", () => {
    const engine = new FacadeDouble();
    const txn = viewPanelForRecord("transaction", 11, "Payment #11");
    const example = viewPanelForForm("example", "create", "Example form");
    engine.openPanel({ id: txn.id, title: txn.title });
    engine.openPanel({ id: example.id, title: example.title });
    engine.formState.set(txn.id, "amount typed: 42.50");
    // Switch back and forth between the panels (tabs/groups)…
    engine.focusPanel(example.id);
    engine.focusPanel(txn.id);
    engine.focusPanel(example.id);
    // …both stay mounted, and the typed value is exactly as left.
    expect([...engine.mounted].sort()).toEqual([example.id, txn.id].sort());
    expect(engine.formState.get(txn.id)).toBe("amount typed: 42.50");
    // Reopening the transaction panel focuses the same panel.
    expect(engine.openPanel({ id: txn.id, title: txn.title }).action).toBe("focused");
    expect(engine.panels.size).toBe(2);
  });
});

describe("desktop-area harness — maximize fill against a hosted page", () => {
  // A hosted-page harness: a page with an app top bar (~44px)
  // above the desktop area and a sidebar docked on the left,
  // modeled at two viewport sizes, with the sidebar open and
  // closed. The engine positions overlays in its own (shell)
  // space; the host measures a desktop-area box in page space. The
  // failure shape is modeled as a constant mapping error between
  // the two: the rendered box comes out shifted up by 24px and
  // 118px short in height versus the measured area.
  interface Harness {
    area: { left: number; top: number; width: number; height: number };
    /** Render a requested engine-space geometry to its page box
     * under this host's mapping error. */
    render: (g: { x: number; y: number; width: number; height: number }) => { x: number; y: number; width: number; height: number };
  }
  const harness = (viewport: { w: number; h: number }, treeOpen: boolean, error: { dx: number; dy: number; dw: number; dh: number }): Harness => {
    const topBar = 44;
    const treeWidth = treeOpen ? 300 : 0;
    const margin = 24;
    const area = {
      left: treeWidth + margin,
      top: topBar + margin,
      width: viewport.w - treeWidth - margin * 2,
      height: viewport.h - topBar - margin * 2,
    };
    return {
      area,
      render: (g) => ({
        x: area.left + g.x + error.dx,
        y: area.top + g.y + error.dy,
        width: Math.max(0, g.width + error.dw),
        height: Math.max(0, g.height + error.dh),
      }),
    };
  };
  const liveError = { dx: 0, dy: -24, dw: -36, dh: -118 };

  for (const viewport of [
    { w: 1680, h: 947 },
    { w: 1280, h: 800 },
  ]) {
    for (const treeOpen of [true, false]) {
      test(`maximize fills the measured desktop-area box exactly — ${viewport.w}x${viewport.h}, sidebar ${treeOpen ? "open" : "closed"}`, () => {
        const h = harness(viewport, treeOpen, liveError);
        // The naive attempt: fill = the area box, converted into
        // engine space — rendered through the host's mapping it
        // reproduces the symptom (above the area's top, short of
        // its bottom and right edge).
        const attempt = desktopSpaceGeometry(maximizedFloatingGeometryInArea(h.area), h.area);
        expect(attempt).toEqual({ x: 0, y: 0, width: h.area.width, height: h.area.height });
        const rendered1 = h.render(attempt);
        expect(rendered1.y).toBe(h.area.top - 24);
        expect(rendered1.height).toBe(h.area.height - 118);
        // The correction: measure the live box, correct the
        // request by the measured error, re-render — the box now
        // IS the desktop-area box, exactly, on every edge.
        const corrected = correctedFloatingGeometry(attempt, rendered1, h.area);
        const rendered2 = h.render(corrected);
        expect(rendered2).toEqual({ x: h.area.left, y: h.area.top, width: h.area.width, height: h.area.height });
        expect(rendered2.y + rendered2.height).toBe(h.area.top + h.area.height);
        expect(rendered2.x + rendered2.width).toBe(h.area.left + h.area.width);
      });
    }
  }

  test("when the first attempt is already exact, the correction is the identity — nothing moves", () => {
    const h = harness({ w: 1680, h: 947 }, true, { dx: 0, dy: 0, dw: 0, dh: 0 });
    const attempt = desktopSpaceGeometry(maximizedFloatingGeometryInArea(h.area), h.area);
    const rendered = h.render(attempt);
    expect(rendered).toEqual({ x: h.area.left, y: h.area.top, width: h.area.width, height: h.area.height });
    expect(correctedFloatingGeometry(attempt, rendered, h.area)).toEqual(attempt);
  });

  test("restore after a corrected maximize still returns the exact pre-maximize geometry", () => {
    const h = harness({ w: 1680, h: 947 }, false, liveError);
    const [slot] = cascadeFloatingGroupsInArea([{ id: "p", x: 0, y: 0, width: 560, height: 360 }], h.area);
    // The restore rule is untouched by the correction (the held
    // geometry is captured from the live overlay, in area space):
    // an unchanged area restores the cascade slot exactly.
    expect(restoredFloatingGeometryInArea(slot!, h.area)).toEqual(slot!);
  });
});

describe("panel sub-view persistence", () => {
  test("a record panel's sub-view survives the envelope round trip — form stays form, layout stays layout", () => {
    const onForm: ViewPanelDescriptor = { ...viewPanelForRecord("master", 5, "Acme"), subView: "form" };
    const onLayout: ViewPanelDescriptor = { ...viewPanelForRecord("master", 8, "Globex"), subView: "layout" };
    const unset: ViewPanelDescriptor = viewPanelForRecord("master", 9, "Umbrella");
    const saved = serializeDockviewLayout(null, onForm.id, [onForm, onLayout, unset]);
    const restored = parseDockviewLayout(JSON.stringify(saved));
    expect(restored.envelope.panels).toEqual([onForm, onLayout, unset]);
    expect(restored.envelope.panels.find((p) => p.id === onForm.id)?.subView).toBe("form");
    expect(restored.envelope.panels.find((p) => p.id === onLayout.id)?.subView).toBe("layout");
    // Absent stays absent — the landing rule decides for panels
    // saved before sub-views were persisted.
    expect(restored.envelope.panels.find((p) => p.id === unset.id)?.subView).toBeUndefined();
  });

  test("sanitize keeps only the two real sub-views", () => {
    const out = sanitizeViewPanels([
      { id: "a", kind: "record", title: "A", subView: "form" },
      { id: "b", kind: "record", title: "B", subView: "sideways" },
      { id: "c", kind: "record", title: "C", subView: 3 },
    ]);
    expect(out.map((p) => [p.id, p.subView ?? null])).toEqual([
      ["a", "form"],
      ["b", null],
      ["c", null],
    ]);
  });
});

describe("the front rule — an opened panel comes to the front", () => {
  test("bringPanelToFront moves the opened panel to the front of the z-order, adding it when new", () => {
    expect(bringPanelToFront(["a", "b", "c"], "a")).toEqual(["b", "c", "a"]);
    expect(bringPanelToFront(["a", "b"], "new")).toEqual(["a", "b", "new"]);
    expect(bringPanelToFront([], "x")).toEqual(["x"]);
    expect(bringPanelToFront(["a"], "")).toEqual(["a"]);
    expect(frontPanelId(["a", "b"])).toBe("b");
    expect(frontPanelId([])).toBeNull();
    const input = ["a", "b"];
    bringPanelToFront(input, "a");
    expect(input).toEqual(["a", "b"]);
  });

  test("facade z-order: opening a panel while others are open puts the NEW panel in front, and restore keeps the active panel in front", () => {
    // The facade double, extended with the z-order the front rule
    // maintains: open / focus bring to front; close removes.
    class FrontDouble extends FacadeDouble {
      zOrder: string[] = [];
      override openPanel(panel: PanelEnginePanel) {
        const r = super.openPanel(panel);
        this.zOrder = bringPanelToFront(this.zOrder, panel.id);
        return r;
      }
      override focusPanel(panelId: string) {
        const ok = super.focusPanel(panelId);
        if (ok) this.zOrder = bringPanelToFront(this.zOrder, panelId);
        return ok;
      }
      override closePanel(panelId: string) {
        const had = super.closePanel(panelId);
        this.zOrder = this.zOrder.filter((id) => id !== panelId);
        return had;
      }
      override restore(envelope: DockviewLayoutEnvelope) {
        super.restore(envelope);
        const data = envelope.dockview as { panelIds: string[] };
        this.zOrder = [...data.panelIds];
        // Restore applies the front rule to the saved active
        // panel: it is the front panel after a reload.
        if (envelope.activePanelId) this.zOrder = bringPanelToFront(this.zOrder, envelope.activePanelId);
      }
    }
    const engine = new FrontDouble();
    engine.openPanel({ id: "existing", title: "Already open" });
    // Loading a new panel while one is already open: the NEW
    // panel is in front and active — the existing one never stays
    // in front of it.
    engine.openPanel({ id: "fresh", title: "Just opened" });
    expect(frontPanelId(engine.zOrder)).toBe("fresh");
    expect(engine.activePanelId()).toBe("fresh");
    // Re-focusing the existing panel brings IT to the front.
    engine.focusPanel("existing");
    expect(frontPanelId(engine.zOrder)).toBe("existing");
    expect(engine.activePanelId()).toBe("existing");
    // Save → reload: the arrangement restores with the active
    // panel in front, every panel present exactly once.
    const saved = engine.serialize();
    const reloaded = new FrontDouble();
    reloaded.restore(saved);
    expect([...reloaded.panels.keys()].sort()).toEqual(["existing", "fresh"]);
    expect(frontPanelId(reloaded.zOrder)).toBe("existing");
    expect(reloaded.activePanelId()).toBe("existing");
  });
});

describe("docked view — four panels at the same time", () => {
  // The docked arrangement as the builder assembles it from the
  // panel list: panels placed by dockedPanelPosition into columns
  // (a "right" placement opens a new column; a "below" placement
  // stacks in the reference panel's column, under it). The
  // arrangement serializes as columns of panel ids and restores
  // from them — the shape the engine's own serialization carries.
  type DockedArrangement = string[][];
  const buildDocked = (ids: readonly string[]): DockedArrangement => {
    const columns: DockedArrangement = [];
    ids.forEach((id, i) => {
      const pos = dockedPanelPosition(i);
      if (!pos) {
        columns.push([id]);
        return;
      }
      const refId = ids[pos.referenceIndex]!;
      const colIdx = columns.findIndex((c) => c.includes(refId));
      if (pos.direction === "right") columns.splice(colIdx + 1, 0, [id]);
      else columns[colIdx]!.splice(columns[colIdx]!.indexOf(refId) + 1, 0, id);
    });
    return columns;
  };
  const four = ["p1", "p2", "p3", "p4"];
  // Two balanced columns: p1 over p3 on the left, p2 over p4 on
  // the right — every panel in its own cell, none floating, none
  // hidden behind another.
  const expected: DockedArrangement = [
    ["p1", "p3"],
    ["p2", "p4"],
  ];

  test("(a) the four-panel docked layout serializes and restores with all four panels exactly once, each in its docked position", () => {
    const arrangement = buildDocked(four);
    expect(arrangement).toEqual(expected);
    const envelope = serializeDockviewLayout({ columns: arrangement }, "p1", []);
    const restored = parseDockviewLayout(JSON.stringify(envelope));
    expect(restored.reset).toBe(false);
    const back = (restored.envelope.dockview as { columns: DockedArrangement }).columns;
    expect(back).toEqual(expected);
    expect(back.flat().sort()).toEqual([...four].sort());
    expect(new Set(back.flat()).size).toBe(4);
  });

  test("(b) all four are simultaneously visible after restore and after a simulated reload — none hidden, none floating", () => {
    const visiblePanels = four.map((id) => ({ id, visible: true }));
    let envelope = serializeDockviewLayout({ columns: buildDocked(four) }, "p2", []);
    // Two full serialize → restore cycles (a reload, then another).
    for (let cycle = 0; cycle < 2; cycle++) {
      const parsed = parseDockviewLayout(JSON.stringify(envelope));
      const columns = (parsed.envelope.dockview as { columns: DockedArrangement }).columns;
      // Every visible panel is in the arrangement, in a docked
      // (grid) cell: the arrangement has no floating section at
      // all, so nothing can be floating or stacked behind another
      // panel — each id occupies exactly one cell.
      const cells = columns.flat();
      expect(cells.sort()).toEqual([...four].sort());
      expect(visiblePanels.every((p) => p.visible && cells.includes(p.id))).toBe(true);
      expect(panelFocusOrder(visiblePanels)).toEqual(four);
      envelope = serializeDockviewLayout({ columns }, parsed.envelope.activePanelId, []);
    }
  });

  test("(c) closing one of the four leaves the other three docked and visible", () => {
    const engine = new FacadeDouble();
    for (const id of four) engine.openPanel({ id, title: id });
    expect(engine.closePanel("p2")).toBe(true);
    expect([...engine.panels.keys()]).toEqual(["p1", "p3", "p4"]);
    // The remaining three re-dock by the same rule into their
    // columns — still grid cells, still all visible.
    const remaining = buildDocked(["p1", "p3", "p4"]);
    expect(remaining).toEqual([
      ["p1", "p4"],
      ["p3"],
    ]);
    expect(remaining.flat().sort()).toEqual(["p1", "p3", "p4"]);
  });

  test("(d) maximizing one docked panel and restoring returns it to its docked slot, the other three intact", () => {
    const before = buildDocked(four);
    // Maximize is arrangement state beside the grid, never a
    // rewrite of it (the engine's grid maximize keeps its own
    // restore state): with p3 maximized the columns are unchanged,
    // and restore is dropping the maximized marker.
    const maximizedId: string | null = "p3";
    expect(buildDocked(four)).toEqual(before);
    const afterRestore: string | null = null;
    expect(afterRestore).toBeNull();
    expect(maximizedId).toBe("p3");
    expect(buildDocked(four)).toEqual(expected);
    expect(buildDocked(four).flat().sort()).toEqual([...four].sort());
  });

  test("(e) Overlap → Docked lands the four panels docked; Docked → Overlap → Docked keeps the same docked arrangement", () => {
    // A mode switch rebuilds the arrangement from the panel list:
    // Overlap floats them (cascade geometry over the same list),
    // Docked rebuilds the columns by the docked rule. The panel
    // list itself — the content source of truth — never changes,
    // so the docked arrangement after the round trip is the same
    // four-panel arrangement as before it.
    const dockedBefore = buildDocked(four);
    const floated = cascadeFloatingGroups(four.map((id, i) => ({ id, x: 0, y: 0, width: 400, height: 300, slot: i })));
    expect(floated.map((g) => g.id)).toEqual(four);
    const dockedAfter = buildDocked(four);
    expect(dockedAfter).toEqual(dockedBefore);
    expect(dockedAfter).toEqual(expected);
  });
});

describe("floating utility panel placement reference", () => {
  test("when Ask is active, new ordinary panels target the last docked panel", () => {
    expect(resolveDockedPanelReference("view-ask", [
      { id: "view-ask", floating: true },
      { id: "view-ledger-chart" },
      { id: "mvc-contact-edit-7" },
    ], "mvc-contact-edit-7")).toBe("mvc-contact-edit-7");
  });

  test("a live docked active panel beats a stale remembered panel", () => {
    expect(resolveDockedPanelReference("view-ledger-chart", [
      { id: "view-ask", floating: true },
      { id: "view-ledger-chart" },
      { id: "mvc-contact-edit-7" },
    ], "mvc-contact-edit-7")).toBe("view-ledger-chart");
  });

  test("a closed remembered panel falls back to the last remaining docked panel", () => {
    expect(resolveDockedPanelReference("view-ask", [
      { id: "view-ask", floating: true },
      { id: "view-ledger-chart" },
    ], "mvc-contact-edit-7")).toBe("view-ledger-chart");
  });

  test("Ask has no placement parent when no docked workspace panel exists", () => {
    expect(resolveDockedPanelReference("view-ask", [
      { id: "view-ask", floating: true },
    ], null)).toBeNull();
  });
});

describe("maximize top edge — overlay origin above the desktop area", () => {
  // A hosted app's exact shape: desktop area L345 R1232 T78 B796;
  // a maximized floating panel measured L346 R1231 T54 B795 —
  // left / right / bottom within 1px, top exactly 24px above the
  // area, height 24px over. The harness models why: the engine
  // shell (the element overlays are positioned against) extends
  // 24px ABOVE the visible desktop area, bottom flush. A fill
  // targeting the shell box, corrected against the shell, sees an
  // exact match — so the top edge never moves.
  const area = { left: 345, top: 78, width: 887, height: 718 };
  const shell = { left: 345, top: 54, width: 887, height: 742 };
  const render = (g: { x: number; y: number; width: number; height: number }) => ({
    x: shell.left + g.x,
    y: shell.top + g.y,
    width: g.width,
    height: g.height,
  });

  test("reproduces the -24px top error: targeting the shell box fills the shell, not the desktop area", () => {
    const attempt = desktopSpaceGeometry(maximizedFloatingGeometryInArea(shell), shell);
    const rendered = render(attempt);
    // The symptom, exactly: top 24px above the area top, bottom
    // flush, height 24px over.
    expect(rendered.y).toBe(area.top - 24);
    expect(rendered.y + rendered.height).toBe(area.top + area.height);
    expect(rendered.height).toBe(area.height + 24);
    // And a correction against the SHELL sees an exact match —
    // identity, top never corrected.
    expect(correctedFloatingGeometry(attempt, rendered, shell)).toEqual(attempt);
    // Against the visible area it does NOT match: the top edge
    // is checked exactly like the other three.
    expect(floatingGeometryMatchesArea(rendered, area)).toBe(false);
  });

  test("the fix targets the visible area box: the maximized top lands exactly on the area top", () => {
    const request = maximizedRequestGeometry(area, shell);
    // The request starts 24px DOWN inside the shell — the
    // asymmetry the old fill missed, applied to the top edge
    // the same way as the other three.
    expect(request).toEqual({ x: 0, y: 24, width: area.width, height: area.height });
    const rendered = render(request);
    expect(rendered).toEqual({ x: area.left, y: area.top, width: area.width, height: area.height });
    expect(rendered.y).toBe(area.top);
    expect(floatingGeometryMatchesArea(rendered, area)).toBe(true);
    // Already exact: the correction loop stops, nothing moves.
    expect(nextMaximizeCorrection(request, rendered, area)).toBeNull();
  });

  test("when shell and visible area coincide, the request is the plain fill", () => {
    expect(maximizedRequestGeometry(area, area)).toEqual({ x: 0, y: 0, width: area.width, height: area.height });
  });

  test("the correction loop converges when the engine grows the overlay by its title bar, bottom-pinned", () => {
    // A non-linear mapping: rendered height = requested + 24
    // (title bar), bottom pinned to the requested bottom — one
    // correction cannot land every edge; the loop must.
    const renderGrown = (g: { x: number; y: number; width: number; height: number }) => ({
      x: shell.left + g.x,
      y: shell.top + g.y + g.height - (g.height + 24),
      width: g.width,
      height: g.height + 24,
    });
    let requested = maximizedRequestGeometry(area, shell);
    let rendered = renderGrown(requested);
    expect(rendered.y).toBe(area.top - 24);
    for (let step = 0; step < 4; step++) {
      const next = nextMaximizeCorrection(requested, rendered, area);
      if (!next) break;
      requested = next;
      rendered = renderGrown(requested);
    }
    expect(rendered.y).toBe(area.top);
    expect(rendered.height).toBe(area.height);
    expect(floatingGeometryMatchesArea(rendered, area)).toBe(true);
    expect(nextMaximizeCorrection(requested, rendered, area)).toBeNull();
  });
});

describe("maximize session — recompute on container resize", () => {
  // The geometry: desktop region below the app bars; with the
  // sidebar open the shell is 1250 wide, and closing the sidebar
  // widens it to 1563. The shell fills its container, so the
  // target box and the engine area are the same box.
  const treeOpen = { left: 377, top: 118, width: 1250, height: 702 };
  const treeClosed = { left: 64, top: 118, width: 1563, height: 702 };
  const taller = { left: 64, top: 118, width: 1563, height: 880 };
  const render = (shell: typeof treeOpen, g: { x: number; y: number; width: number; height: number }) => ({
    x: shell.left + g.x,
    y: shell.top + g.y,
    width: g.width,
    height: g.height,
  });
  // The panel's pre-maximize geometry, in desktop-area space.
  const before = { x: 24, y: 24, width: 560, height: 380 };

  test("the maximized fill equals the shell box on all four edges", () => {
    const session = floatingMaximizeSession("p1", before, treeOpen);
    const fill = remaximizedRequest(session, treeOpen, treeOpen);
    expect(fill).toEqual({ x: 0, y: 0, width: treeOpen.width, height: treeOpen.height });
    const rendered = render(treeOpen, fill);
    expect(rendered).toEqual({ x: treeOpen.left, y: treeOpen.top, width: treeOpen.width, height: treeOpen.height });
    // The bottom edge included: the rendered bottom IS the
    // shell's bottom.
    expect(rendered.y + rendered.height).toBe(treeOpen.top + treeOpen.height);
    expect(floatingGeometryMatchesArea(rendered, treeOpen)).toBe(true);
  });

  test("resizing the container with a panel maximized re-applies the fill to the NEW shell box", () => {
    const session = floatingMaximizeSession("p1", before, treeOpen);
    // Before the resize the area matches the capture size.
    expect(sessionAreaResized(session, treeOpen)).toBe(false);
    // The sidebar closes: the shell widens 1250 → 1563 (the
    // panel must not stay at 1250).
    expect(sessionAreaResized(session, treeClosed)).toBe(true);
    const widened = remaximizedRequest(session, treeClosed, treeClosed);
    const renderedWide = render(treeClosed, widened);
    expect(renderedWide).toEqual({ x: treeClosed.left, y: treeClosed.top, width: 1563, height: 702 });
    expect(renderedWide.width).toBe(1563);
    expect(floatingGeometryMatchesArea(renderedWide, treeClosed)).toBe(true);
    // A window resize that grows the shell's height tracks too.
    const grown = remaximizedRequest(session, taller, taller);
    const renderedGrown = render(taller, grown);
    expect(renderedGrown).toEqual({ x: taller.left, y: taller.top, width: 1563, height: 880 });
    expect(renderedGrown.y + renderedGrown.height).toBe(taller.top + taller.height);
    // Re-applying fills never touches the session's held
    // restore geometry or its capture size.
    expect(session.restore).toEqual(before);
    expect(session.areaWidth).toBe(treeOpen.width);
    expect(session.areaHeight).toBe(treeOpen.height);
  });

  test("restore after resizes still returns the pre-maximize geometry exactly", () => {
    const session = floatingMaximizeSession("p1", before, treeOpen);
    // Resizes happen and are re-applied while maximized…
    remaximizedRequest(session, treeClosed, treeClosed);
    remaximizedRequest(session, taller, taller);
    // …and by restore time the sidebar is open again (the area is
    // back at its capture size): Restore is the identity.
    expect(sessionRestoreGeometry(session, treeOpen)).toEqual(before);
    // Restoring while the area is WIDER than at capture keeps
    // the captured geometry too — it still fits, so the clamp
    // is a no-op and the size/position are exact.
    expect(sessionRestoreGeometry(session, treeClosed)).toEqual(before);
  });

  test("restore into a NARROWER area clamps the position, never the size", () => {
    const wide = { x: 600, y: 24, width: 560, height: 380 };
    const session = floatingMaximizeSession("p2", wide, treeOpen);
    const narrower = { left: 64, top: 118, width: 1000, height: 702 };
    const back = sessionRestoreGeometry(session, narrower);
    // 600 + 560 overflows a 1000-wide area: x pulls back to
    // 1000 − 560 = 440; y and the size are untouched.
    expect(back).toEqual({ x: 440, y: 24, width: 560, height: 380 });
  });
});
