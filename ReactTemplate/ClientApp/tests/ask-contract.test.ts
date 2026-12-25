// Ask contract-surface tests (Dec 24, 2026): the Ask tool
// surface derives from the SAME panel manifest that drives the
// launcher's dynamic section (UC-14, UC-15) — a manifest change
// updates the menu and Ask's world together, and when the
// manifest is unreachable the built-in fallback entities are the
// surface. Mirrors the Dashboard library tests' rule (contract
// .test.ts there): the declared contract is the whole surface —
// a table added to the host's contract lights up with no library
// change.

import { describe, expect, test } from "bun:test";
import { askSurfaceFromEntities, categoryForPanelId } from "../src/agent/ask-core";
import { mvcEntities, type MvcPanelEntity } from "../src/panels/mvc-manifest";

describe("manifest-driven surface", () => {
  test("the surface is the manifest entities and their four operations each", () => {
    const surface = askSurfaceFromEntities(mvcEntities());
    // Dec 24, 2026 (Phase 3): entries + paymentRecords joined
    // the built-in entities — six entities, four operations each.
    expect(surface.entities.map((e) => e.key)).toEqual([
      "contacts",
      "businesses",
      "users",
      "periods",
      "entries",
      "paymentRecords",
    ]);
    expect(surface.operations).toContain("businesses.search");
    expect(surface.operations).toContain("users.save");
    expect(surface.operations).toContain("periods.delete");
    expect(surface.operations).toContain("entries.search");
    expect(surface.operations).toHaveLength(24);
    expect(surface.panelTools).toContain("open_create_panel");
    expect(surface.panelTools).toContain("panel_bulk_update");
  });

  test("a new manifest entity lights up Ask with no other change (UC-14)", () => {
    const orders: MvcPanelEntity = {
      key: "orders",
      title: "Orders",
      masterUrl: "/Orders?panel=1",
      resultsUrl: "/Orders/Results?panel=1",
      openUrl: "/OrdersEdit/Open/{id}?panel=1",
      createUrl: "/OrdersEdit/Create?panel=1",
      searchParam: "q",
      changedEvent: "orders:changed",
      relations: [],
    };
    const surface = askSurfaceFromEntities([...mvcEntities(), orders]);
    expect(surface.entities.map((e) => e.key)).toContain("orders");
    expect(surface.operations).toContain("orders.search");
    expect(surface.operations).toContain("orders.save");
    // Six built-ins + orders = seven entities × four operations.
    expect(surface.operations).toHaveLength(28);
  });

  test("fallback surface: with no manifest loaded, the built-in entities are the surface (UC-15)", () => {
    // This test process never loads a manifest (no fetch), so
    // mvcEntities() serves the built-in fallback — the same
    // entities the launcher's dynamic section shows offline.
    const entities = mvcEntities();
    expect(entities.length).toBeGreaterThan(0);
    const surface = askSurfaceFromEntities(entities);
    expect(surface.entities[0].key).toBe("contacts");
  });
});

describe("panel categories", () => {
  test("categoryForPanelId classifies mvc, direct, and predefined panels", () => {
    expect(categoryForPanelId("view-mvc-users")).toBe("mvc");
    expect(categoryForPanelId("mvc-edit-users-3")).toBe("mvc");
    expect(categoryForPanelId("view-mvc-contacts", "mvc-contacts")).toBe("mvc");
    expect(categoryForPanelId("direct-businesses-1")).toBe("direct");
    expect(categoryForPanelId("view-compliance", "compliance")).toBe("predefined");
    expect(categoryForPanelId("view-periods", "periods")).toBe("predefined");
  });
});
