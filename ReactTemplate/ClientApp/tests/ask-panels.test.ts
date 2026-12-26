// Ask panel-tool tests (Dec 24, 2026): name resolution, the
// creation/opening directives resolving to the same descriptors
// the launcher's clicks use, the category-gated verb surface,
// the shell-side confirmation gate on updates, and close/cancel
// through the facade's ONE close path (the dirty guard). The
// executor runs against a recording fake facade — the same
// PanelEngineFacade the binding implements — so these tests pin
// the production call path without Dockview.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  addressablePanels,
  executeDirective,
  exportPanelData,
  invokePanelToolbarAction,
  registerPanelHandle,
  subscribePanelHandles,
  type OpenPanelInfo,
} from "../src/agent/ask-panels";
import {
  DEFAULT_ASK_SETTINGS,
  resolvePanelName,
  verbAllowed,
  verbsForCategory,
  type FormFieldModel,
} from "../src/agent/ask-core";
import { facadeRef, isPanelDirty, setPanelDirty, subscribePanelDirty } from "../src/panels/facade";
import type { PanelEngineFacade, ViewPanelDescriptor } from "../src/panels/engine";

// ------------------------------------------------------------ fake facade

interface OpenCall {
  descriptor: ViewPanelDescriptor;
  action: "added" | "focused";
}

let openCalls: OpenCall[] = [];
let openIds: string[] = [];
let focusedIds: string[] = [];
let closedIds: string[] = [];

function installFakeFacade(): void {
  openCalls = [];
  openIds = [];
  focusedIds = [];
  closedIds = [];
  facadeRef.current = {
    openPanel: (panel) => {
      const descriptor = panel as ViewPanelDescriptor;
      const action = openIds.includes(descriptor.id) ? "focused" : "added";
      if (action === "added") openIds.push(descriptor.id);
      openCalls.push({ descriptor, action });
      return { action, panelId: descriptor.id };
    },
    focusPanel: (panelId) => {
      focusedIds.push(panelId);
      return openIds.includes(panelId);
    },
    closePanel: (panelId) => {
      // The binding's ONE close path asks before discarding a
      // dirty panel; the fake mirrors the outcome (refused).
      if (isPanelDirty(panelId)) return false;
      closedIds.push(panelId);
      openIds = openIds.filter((id) => id !== panelId);
      return true;
    },
    closeAllPanels: () => [],
    closeOtherPanels: () => [],
    activePanelId: () => openIds[openIds.length - 1] ?? null,
    cascade: () => undefined,
    serialize: () => ({ version: 1, dockview: null, activePanelId: "", panels: [] }) as never,
    restore: () => undefined,
  } as PanelEngineFacade;
}

const OPEN_PANELS: OpenPanelInfo[] = [
  { panelId: "view-mvc-users", title: "Users", panelKey: "mvc-master", entityKey: "users" },
  { panelId: "mvc-edit-users-3", title: "Priya Nair", panelKey: "mvc-edit", entityKey: "users" },
  { panelId: "view-compliance", title: "Compliance Report", panelKey: "compliance" },
];

function ctx(role = "admin", confirmed = false) {
  return {
    openPanels: OPEN_PANELS,
    role,
    updatableBy: { contacts: ["admin"], businesses: ["admin"], users: ["admin"], periods: ["admin"] },
    settings: { ...DEFAULT_ASK_SETTINGS },
    confirmed,
  };
}

const FAKE_ROOT = { querySelector: () => null } as unknown as HTMLElement;

beforeEach(() => {
  installFakeFacade();
  // The openers warm the manifest through fetch; answer it with
  // an invalid body so the built-in fallback stays in charge.
  globalThis.fetch = (async () =>
    new Response("not json", { status: 200 })) as typeof fetch;
  (globalThis as { CSS?: unknown }).CSS = { escape: (s: string) => s };
});

afterEach(() => {
  facadeRef.current = null;
  setPanelDirty("mvc-edit-users-3", false);
});

describe("panel dirty state notifications", () => {
  test("header subscribers learn when an edit becomes dirty or clean", () => {
    const seen: boolean[] = [];
    const unsubscribe = subscribePanelDirty(() => seen.push(isPanelDirty("dirty-panel")));
    try {
      setPanelDirty("dirty-panel", true);
      setPanelDirty("dirty-panel", true);
      setPanelDirty("dirty-panel", false);
      expect(seen).toEqual([true, false]);
    } finally {
      setPanelDirty("dirty-panel", false);
      unsubscribe();
    }
  });
});

// ------------------------------------------------------------- creation

describe("creation and opening directives (UC-01, UC-03, UC-19)", () => {
  test("openCreate resolves to the entity's create descriptor", async () => {
    const outcome = await executeDirective({ verb: "openCreate", entity: "businesses" }, ctx());
    expect(outcome.ok).toBe(true);
    expect(openCalls).toHaveLength(1);
    expect(openCalls[0].descriptor.id).toBe("mvc-edit-businesses-new");
    // A second identical directive focuses — never a duplicate.
    const again = await executeDirective({ verb: "openCreate", entity: "businesses" }, ctx());
    expect(again.ok).toBe(true);
    expect(openCalls[1].action).toBe("focused");
    expect(openIds.filter((id) => id === "mvc-edit-businesses-new")).toHaveLength(1);
  });

  test("openRecord resolves to the record's edit descriptor", async () => {
    const outcome = await executeDirective({ verb: "openRecord", entity: "users", id: 3 }, ctx());
    expect(outcome.ok).toBe(true);
    expect(openCalls[0].descriptor.id).toBe("mvc-edit-users-3");
  });

  test("openMaster resolves to the entity's master descriptor", async () => {
    const outcome = await executeDirective({ verb: "openMaster", entity: "periods" }, ctx());
    expect(outcome.ok).toBe(true);
    expect(openCalls[0].descriptor.id).toBe("view-mvc-periods");
  });

  test("an unknown entity is refused with the entity list (Dashboard style)", async () => {
    const outcome = await executeDirective({ verb: "openCreate", entity: "orders" }, ctx());
    expect(outcome.ok).toBe(false);
    expect(outcome.text).toContain("couldn't match that to an entity");
    expect(openCalls).toHaveLength(0);
  });
});

// ------------------------------------------------------------ addressing

describe("name resolution + scroll planning (UC-04)", () => {
  test("resolvePanelName matches by title, id, entity key, and unique partial", () => {
    const addressable = addressablePanels(OPEN_PANELS);
    expect(resolvePanelName("Users", addressable)?.panelId).toBe("view-mvc-users");
    expect(resolvePanelName("view-compliance", addressable)?.panelId).toBe("view-compliance");
    expect(resolvePanelName("users", addressable)?.entityKey).toBe("users");
    expect(resolvePanelName("Compliance", addressable)?.panelId).toBe("view-compliance");
    expect(resolvePanelName("nope", addressable)).toBeNull();
  });

  test("scrollToTop on a named panel resolves and runs", async () => {
    const outcome = await executeDirective({ verb: "scrollToTop", panel: "Users" }, ctx());
    expect(outcome.ok).toBe(true);
    expect(outcome.text).toContain("to the top");
    expect(focusedIds).toContain("view-mvc-users");
  });

  test("an unresolvable panel name is refused with the panel list", async () => {
    const outcome = await executeDirective({ verb: "scroll", panel: "Nowhere" }, ctx());
    expect(outcome.ok).toBe(false);
    expect(outcome.text).toContain("couldn't match that to a panel title");
  });

  test("opening a closed registered chart opens the real panel", async () => {
    const outcome = await executeDirective({ verb: "open", panel: "Ledger Chart" }, { ...ctx(), openPanels: [] });
    expect(outcome.ok).toBe(true);
    expect(openCalls[0]?.descriptor.id).toBe("view-ledger-chart");
  });
});

// ------------------------------------------------------- category gating

describe("panel categories gate the verb surface (UC-22, UC-21)", () => {
  test("verbAllowed follows the category taxonomy", () => {
    expect(verbAllowed("predefined", "editQuery")).toBe(true);
    expect(verbAllowed("predefined", "filter")).toBe(true);
    expect(verbAllowed("predefined", "changeField")).toBe(false);
    expect(verbAllowed("predefined", "save")).toBe(false);
    expect(verbAllowed("mvc", "save")).toBe(true);
    expect(verbAllowed("mvc", "bulkUpdate")).toBe(true);
    expect(verbAllowed("mvc", "editQuery")).toBe(false);
    expect(verbAllowed("direct", "filter")).toBe(true);
    expect(verbAllowed("direct", "editQuery")).toBe(true);
    expect(verbAllowed("direct", "openRelated")).toBe(true);
    expect(verbAllowed("direct", "save")).toBe(false);
    expect(verbAllowed("direct", "bulkUpdate")).toBe(false);
    for (const category of ["predefined", "mvc", "direct"] as const) {
      expect(verbsForCategory(category)).toContain("refresh");
      expect(verbsForCategory(category)).toContain("close");
    }
  });

  test("a form verb on a predefined panel is refused, naming its category and verbs", async () => {
    const outcome = await executeDirective(
      { verb: "changeField", panel: "Compliance Report", field: "Name", value: "x" },
      ctx(),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.text).toContain("predefined");
    expect(outcome.text).toContain("editQuery");
  });

  test("editQuery on a predefined panel focuses it (its own toolbar carries the surface)", async () => {
    const outcome = await executeDirective({ verb: "editQuery", panel: "Compliance Report" }, ctx());
    expect(outcome.ok).toBe(true);
    expect(focusedIds).toContain("view-compliance");
  });
});

// ------------------------------------------------------------ field verbs

describe("highlight planning + changeField planning (UC-05, UC-06)", () => {
  const FIELDS: FormFieldModel[] = [
    { name: "Name", label: "Name", type: "text", value: "Priya Nair", defaultValue: "Priya Nair" },
    { name: "Role", label: "Role", type: "select", value: "contact", defaultValue: "contact", options: ["admin", "regular", "contact"] },
  ];

  function installEditHandle(submitSave?: () => Promise<Record<string, string[]> | null>) {
    return registerPanelHandle("mvc-edit-users-3", {
      root: () => FAKE_ROOT,
      getFields: () => FIELDS.map((f) => ({ ...f })),
      submitSave,
    });
  }

  test("changeField sets the field through the field model", async () => {
    const unregister = installEditHandle();
    const outcome = await executeDirective(
      { verb: "changeField", panel: "Priya Nair", field: "Name", value: "Priya N." },
      ctx("admin"),
    );
    expect(outcome.ok).toBe(true);
    expect(outcome.text).toContain("Set Name");
    unregister();
  });

  test("changeField with an unknown field names the form's fields", async () => {
    const unregister = installEditHandle();
    const outcome = await executeDirective(
      { verb: "changeField", panel: "Priya Nair", field: "Nope", value: "x" },
      ctx("admin"),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.text).toContain("Name, Role");
    unregister();
  });

  test("gate applied to changes: a held changeField does not run (UC-09)", async () => {
    const unregister = installEditHandle();
    const outcome = await executeDirective(
      { verb: "changeField", panel: "Priya Nair", field: "Name", value: "X" },
      ctx("regular"),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.held?.directive.field).toBe("Name");
    // A confirmation attempted AS the regular user stays held —
    // her sign-in cannot satisfy the supervisor gate (UC-35).
    const confirmedAsRegular = await executeDirective(
      { verb: "changeField", panel: "Priya Nair", field: "Name", value: "X" },
      ctx("regular", true),
    );
    expect(confirmedAsRegular.ok).toBe(false);
    expect(confirmedAsRegular.held?.directive.field).toBe("Name");
    // With the confirmer's (supervisor's) confirmation it proceeds.
    const confirmed = await executeDirective(
      { verb: "changeField", panel: "Priya Nair", field: "Name", value: "X" },
      ctx("supervisor", true),
    );
    expect(confirmed.ok).toBe(true);
    unregister();
  });

  test("highlight on a panel without the field is refused by name", async () => {
    const unregister = installEditHandle();
    const outcome = await executeDirective(
      { verb: "highlightField", panel: "Priya Nair", field: "Missing" },
      ctx("admin"),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.text).toContain("Missing");
    unregister();
  });
});

// ------------------------------------------------------------ save/close

describe("save, cancel, close (UC-11, UC-12, UC-13)", () => {
  test("save surfaces the handle's validation errors structured (UC-13)", async () => {
    const unregister = registerPanelHandle("mvc-edit-users-3", {
      root: () => FAKE_ROOT,
      getFields: () => [],
      submitSave: async () => ({ Name: ["The Name field is required."] }),
    });
    const outcome = await executeDirective({ verb: "save", panel: "Priya Nair" }, ctx("admin"));
    expect(outcome.ok).toBe(false);
    expect(outcome.validationErrors).toEqual({ Name: ["The Name field is required."] });
    expect(outcome.text).toContain("Name: The Name field is required.");
    unregister();
  });

  test("close planning goes through the facade's one close path; the dirty guard refuses (UC-12)", async () => {
    openIds.push("mvc-edit-users-3");
    const clean = await executeDirective({ verb: "close", panel: "Priya Nair" }, ctx());
    expect(clean.ok).toBe(true);
    expect(closedIds).toContain("mvc-edit-users-3");

    openIds.push("mvc-edit-users-3");
    setPanelDirty("mvc-edit-users-3", true);
    expect(isPanelDirty("mvc-edit-users-3")).toBe(true);
    const dirty = await executeDirective({ verb: "close", panel: "Priya Nair" }, ctx());
    expect(dirty.ok).toBe(false);
    setPanelDirty("mvc-edit-users-3", false);
  });

  test("cancel planning closes through the same path (UC-11)", async () => {
    openIds.push("mvc-edit-users-3");
    const outcome = await executeDirective({ verb: "cancel", panel: "Priya Nair" }, ctx());
    expect(outcome.ok).toBe(true);
    expect(closedIds).toContain("mvc-edit-users-3");
  });

  test("openFirstRecord opens the first record supplied by the live master body", async () => {
    const unregister = registerPanelHandle("view-mvc-users", {
      root: () => FAKE_ROOT,
      openFirstRecord: () => "Priya Nair",
    });
    const outcome = await executeDirective({ verb: "openFirstRecord", panel: "Users" }, ctx());
    expect(outcome.ok).toBe(true);
    expect(outcome.text).toContain("first displayed record, Priya Nair");
    unregister();
  });

  test("refresh refuses when the body has no refresh callback", async () => {
    const outcome = await executeDirective({ verb: "refresh", panel: "Users" }, ctx());
    expect(outcome.ok).toBe(false);
    expect(outcome.text).toContain("does not provide a refresh action");
  });

  test("refresh planning calls the panel handle's refresh (UC-19)", async () => {
    let refreshed = 0;
    const unregister = registerPanelHandle("view-mvc-users", {
      root: () => FAKE_ROOT,
      refresh: () => {
        refreshed += 1;
      },
    });
    const outcome = await executeDirective({ verb: "refresh", panel: "Users" }, ctx());
    expect(outcome.ok).toBe(true);
    expect(refreshed).toBe(1);
    unregister();
  });

  test("header actions call the registered panel's real query, refresh, and export callbacks", async () => {
    const actions: string[] = [];
    let notifications = 0;
    const unsubscribe = subscribePanelHandles(() => notifications++);
    const unregister = registerPanelHandle("view-mvc-users", {
      root: () => FAKE_ROOT,
      openQuery: () => actions.push("query"),
      refresh: () => actions.push("refresh"),
      exportFormats: ["xlsx"],
      exportData: async (format) => {
        actions.push(`export:${format}`);
        return { fileName: "users.xlsx", rowCount: 3, columnCount: 2 };
      },
    });
    try {
      expect(await invokePanelToolbarAction("view-mvc-users", "editQuery")).toBe(true);
      expect(await invokePanelToolbarAction("view-mvc-users", "refresh")).toBe(true);
      expect(await invokePanelToolbarAction("view-mvc-users", "export", "xlsx")).toBe(true);
      expect(actions).toEqual(["query", "refresh", "export:xlsx"]);
      expect(await invokePanelToolbarAction("view-mvc-users", "export", "pdf")).toBe(false);
      expect(await exportPanelData("view-mvc-users", "xlsx")).toEqual({
        fileName: "users.xlsx",
        rowCount: 3,
        columnCount: 2,
      });
      expect(notifications).toBeGreaterThanOrEqual(1);
    } finally {
      unregister();
      unsubscribe();
    }
  });

  test("an export callback failure remains a failure and never produces a receipt", async () => {
    const unregister = registerPanelHandle("view-mvc-users", {
      root: () => FAKE_ROOT,
      exportFormats: ["pdf"],
      exportData: async () => {
        throw new Error("Export failed (503).");
      },
    });
    try {
      await expect(exportPanelData("view-mvc-users", "pdf")).rejects.toThrow("Export failed (503).");
    } finally {
      unregister();
    }
  });
});
