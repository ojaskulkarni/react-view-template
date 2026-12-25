// --------------------------------- ask floating + layout round
// The Dec 24, 2026 (late) round, pinned at the logic level:
//
//   - FLOATING ASK: the Ask descriptor is floating, Ask is NOT
//     in the launcher registry (its entry point is the shell's
//     floating button), and the descriptor's floating flag
//     survives the layout sanitize/restore round-trip.
//   - DEFAULT LAYOUT: STARTUP_CONFIG opens the Entries (Ledger)
//     list + the Ledger Chart + the Monthly Expenses chart, in
//     docked mode, the list active; the startup entries literal
//     is exactly the descriptor mvc-core's builder produces for
//     the built-in entries entity.
//   - TITLE-BAR TINTS: the category → tint-class mapping
//     (predefined = none, MVC = light blue class, direct =
//     light green class) the binding's tab component applies.

import { describe, expect, test } from "bun:test";
import { panelAddPlacement, resolveDockedPanelReference, sanitizeViewPanels, type ViewPanelDescriptor } from "../src/panels/engine";
import { ASK_PANEL_DESCRIPTOR } from "../src/panels/openers";
import { mvcEntityMasterDescriptor } from "../src/panels/mvc-core";
import { BUILTIN_ENTRIES_ENTITY } from "../src/panels/mvc-manifest";
import {
  PANEL_REGISTRY,
  STARTUP_CONFIG,
  STARTUP_ENTRIES_PANEL,
  registryPanel,
} from "../src/store/layoutSlice";
import { categoryForPanelId, tabTintClassForPanel } from "../src/agent/ask-core";

describe("floating Ask", () => {
  test("the Ask descriptor is a floating panel, keyed for the Ask body", () => {
    expect(ASK_PANEL_DESCRIPTOR.id).toBe("view-ask");
    expect(ASK_PANEL_DESCRIPTOR.panelId).toBe("ask");
    expect(ASK_PANEL_DESCRIPTOR.floating).toBe(true);
  });

  test("Ask is NOT in the launcher registry — the floating button is its entry point", () => {
    expect(PANEL_REGISTRY.some((p) => p.id === "view-ask")).toBe(false);
    expect(registryPanel("ask")).toBeUndefined();
  });

  test("the floating flag survives sanitize (a saved layout restores Ask floating)", () => {
    const [restored] = sanitizeViewPanels([ASK_PANEL_DESCRIPTOR]);
    expect(restored).toEqual(ASK_PANEL_DESCRIPTOR);
  });

  test("sanitize drops a non-true floating value", () => {
    const raw = [{ id: "view-x", kind: "panel", title: "X", floating: "yes" }];
    const [restored] = sanitizeViewPanels(raw as unknown as ViewPanelDescriptor[]);
    expect(restored?.floating).toBeUndefined();
  });
});

describe("the default layout (first load, no saved layout)", () => {
  test("opens the Entries list + Ledger Chart + Monthly Expenses, docked, list active", () => {
    expect(STARTUP_CONFIG.panels.map((p) => p.id)).toEqual([
      "view-mvc-entries",
      "view-ledger-chart",
      "view-expense-chart",
    ]);
    expect(STARTUP_CONFIG.activePanelId).toBe("view-mvc-entries");
    expect(STARTUP_CONFIG.layoutMode).toBe("docked");
  });

  test("the chart panels are registered (the launcher can reopen them)", () => {
    expect(registryPanel("ledger-chart")?.id).toBe("view-ledger-chart");
    expect(registryPanel("expense-chart")?.id).toBe("view-expense-chart");
  });

  test("the startup entries literal equals mvc-core's built descriptor for the entries entity", () => {
    expect(STARTUP_ENTRIES_PANEL).toEqual(mvcEntityMasterDescriptor(BUILTIN_ENTRIES_ENTITY));
  });

  test("the startup list panel is the entries MVC master (simple-toolbar category)", () => {
    expect(STARTUP_ENTRIES_PANEL.panelId).toBe("mvc-master");
    expect(STARTUP_ENTRIES_PANEL.recordKind).toBe("entries");
  });
});

describe("title-bar tints by panel type (light shades)", () => {
  test("predefined panels carry no tint — the standard title bar", () => {
    expect(tabTintClassForPanel("view-periods", "periods")).toBe("");
    expect(tabTintClassForPanel("view-ledger-chart", "ledger-chart")).toBe("");
    expect(tabTintClassForPanel("view-ask", "ask")).toBe("");
  });

  test("MVC-based panels tint light blue", () => {
    expect(tabTintClassForPanel("view-mvc-entries", "mvc-master")).toBe("tab-tint-mvc");
    expect(tabTintClassForPanel("view-mvc-contacts", "mvc-contacts")).toBe("tab-tint-mvc");
    expect(tabTintClassForPanel("mvc-contact-edit-3", "mvc-contact-edit")).toBe("tab-tint-mvc");
  });

  test("real direct panels classify as the direct category (the tint's input)", () => {
    // Regression pin for the gap this round found: direct panel
    // ids are "view-direct-…" (never the bare "direct-" prefix
    // the classifier originally keyed on), so real direct
    // panels used to classify as predefined — wrong tint AND
    // the wrong Ask verb set.
    expect(categoryForPanelId("view-direct-account", "direct-entity")).toBe("direct");
    expect(categoryForPanelId("view-direct-entry-of-payPeriod-dec25", "direct-entity")).toBe("direct");
    expect(categoryForPanelId("direct-businesses-1")).toBe("direct");
  });

  test("direct entity panels tint light green", () => {
    // The real id shapes (direct-entity-core's
    // directEntityPanelId): bare and master-detail forms, plus
    // the panel key alone.
    expect(tabTintClassForPanel("view-direct-account", "direct-entity")).toBe("tab-tint-direct");
    expect(tabTintClassForPanel("view-direct-entry-of-payPeriod-dec25", "direct-entity")).toBe("tab-tint-direct");
    expect(tabTintClassForPanel("view-direct-account")).toBe("tab-tint-direct");
  });
});

describe("ordinary panel opened while Ask is active", () => {
  test("a new ordinary panel stays docked when Ask is the only open panel", () => {
    const reference = resolveDockedPanelReference("view-ask", [{ id: "view-ask", floating: true }]);
    expect(reference).toBeNull();
    expect(panelAddPlacement("docked", reference, "view-mvc-contacts")).toEqual({});
  });
});
