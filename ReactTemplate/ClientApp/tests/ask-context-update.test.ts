// Ask open-panel context + update tests (Dec 25, 2026):
// the shell sends the open-panel context with every prompt;
// panel opening is context-aware and duplicate-free (an
// already-open panel is FOCUSED, never spawned again); an
// update whose record's edit panel is open lands in THAT
// panel; directive execution stops at a gate hold and the
// held queue resumes in order; a just-opened panel's form
// handle is awaited, not raced; and a prompt's field name
// ("phone") is remapped to the form's field ("Phone").
// The executor runs against the same recording fake facade
// as ask-panels.test.ts.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  askPanelContextInfos,
  executeDirective,
  openPanelInfos,
  registerPanelHandle,
  type OpenPanelInfo,
} from "../src/agent/ask-panels";
import { applyAskResponse, postAsk, type AskResponse } from "../src/agent/ask-client";
import {
  DEFAULT_ASK_SETTINGS,
  resolveFormFieldName,
  type FormFieldModel,
} from "../src/agent/ask-core";
import { facadeRef, setPanelDirty } from "../src/panels/facade";
import type { PanelEngineFacade, ViewPanelDescriptor } from "../src/panels/engine";

// ------------------------------------------------------------ fake facade

interface OpenCall {
  descriptor: ViewPanelDescriptor;
  action: "added" | "focused";
}

let openCalls: OpenCall[] = [];
let openIds: string[] = [];
let focusedIds: string[] = [];

function installFakeFacade(): void {
  openCalls = [];
  openIds = [];
  focusedIds = [];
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

const FAKE_ROOT = { querySelector: () => null } as unknown as HTMLElement;

beforeEach(() => {
  installFakeFacade();
  globalThis.fetch = (async () =>
    new Response("not json", { status: 200 })) as typeof fetch;
  (globalThis as { CSS?: unknown }).CSS = { escape: (s: string) => s };
});

afterEach(() => {
  facadeRef.current = null;
  setPanelDirty("mvc-contact-edit-7", false);
});

function ctx(openPanels: OpenPanelInfo[], role = "admin", confirmed = false) {
  return {
    openPanels,
    role,
    updatableBy: { contacts: ["admin"], businesses: ["admin"], users: ["admin"], periods: ["admin"] },
    settings: { ...DEFAULT_ASK_SETTINGS },
    confirmed,
  };
}

// ------------------------------------------------------------ the context

describe("openPanelInfos — the context the shell sends", () => {
  test("descriptors map to panel id, title, key, entity, record and active", () => {
    const infos = openPanelInfos(
      [
        { id: "view-mvc-contacts", title: "Contacts POC", panelId: "mvc-contacts", recordKind: "contacts" },
        { id: "mvc-contact-edit-7", title: "Elena Brooks", panelId: "mvc-contact-edit", recordKind: "contacts", recordId: 7 },
        { id: "view-mvc-entries", title: "Entries", panelId: "mvc-master", recordKind: "entries" },
      ],
      "mvc-contact-edit-7",
    );
    expect(infos[0]).toEqual({
      panelId: "view-mvc-contacts", title: "Contacts POC", panelKey: "mvc-contacts",
      entityKey: "contacts", recordId: null, active: false, open: true,
    });
    expect(infos[1]).toEqual({
      panelId: "mvc-contact-edit-7", title: "Elena Brooks", panelKey: "mvc-contact-edit",
      entityKey: "contacts", recordId: 7, active: true, open: true,
    });
    expect(infos[2].active).toBe(false);
    expect(infos[2].recordId).toBeNull();
  });

  test("Ask itself is excluded and closed registered charts are marked available", () => {
    const infos = askPanelContextInfos(
      [
        { id: "view-mvc-entries", title: "Entries", panelId: "mvc-master", recordKind: "entries" },
        { id: "view-ask", title: "Ask", panelId: "ask" },
      ],
      "view-ask",
      "view-mvc-entries",
    );
    expect(infos.some((p) => p.panelId === "view-ask")).toBe(false);
    expect(infos.find((p) => p.panelId === "view-mvc-entries")?.active).toBe(true);
    expect(infos.find((p) => p.panelId === "view-ledger-chart")).toMatchObject({
      title: "Ledger Chart",
      open: false,
      active: false,
    });
  });

  test("postAsk carries the panels context in the request body", async () => {
    let body: unknown = null;
    globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
      body = JSON.parse(init?.body ?? "{}");
      return new Response(
        JSON.stringify({ ok: true, configured: true, reply: "ok", settings: DEFAULT_ASK_SETTINGS }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;
    await postAsk({
      prompt: "add phone 6145566086 to Elena Brooks",
      role: "supervisor",
      panels: [
        { panelId: "mvc-contact-edit-7", title: "Elena Brooks", panelKey: "mvc-contact-edit", entityKey: "contacts", recordId: 7, active: true },
      ],
    });
    expect((body as { panels: unknown[] }).panels).toEqual([
      { panelId: "mvc-contact-edit-7", title: "Elena Brooks", panelKey: "mvc-contact-edit", entityKey: "contacts", recordId: 7, active: true, open: true },
    ]);
  });
});

// -------------------------------------------- opening discipline (b) + (c)

describe("panel opening is context-aware and duplicate-free", () => {
  test("(b) 'open Businesses' while Businesses is open focuses it — no duplicate tab", async () => {
    openIds.push("view-mvc-businesses");
    const open: OpenPanelInfo[] = [
      { panelId: "view-mvc-businesses", title: "Businesses", panelKey: "mvc-master", entityKey: "businesses" },
    ];
    const outcome = await executeDirective({ verb: "openMaster", entity: "businesses" }, ctx(open));
    expect(outcome.ok).toBe(true);
    expect(outcome.text).toContain("already open");
    expect(openCalls).toHaveLength(1);
    expect(openCalls[0].action).toBe("focused");
    expect(openIds.filter((id) => id === "view-mvc-businesses")).toHaveLength(1);
  });

  test("(c) 'open Businesses' while it is closed opens it", async () => {
    const outcome = await executeDirective({ verb: "openMaster", entity: "businesses" }, ctx([]));
    expect(outcome.ok).toBe(true);
    expect(outcome.text).toContain("Opened the Businesses panel.");
    expect(openCalls[0].action).toBe("added");
    expect(openIds).toContain("view-mvc-businesses");
  });

  test("openRecord for an already-open record focuses its edit panel", async () => {
    openIds.push("mvc-contact-edit-7");
    const open: OpenPanelInfo[] = [
      { panelId: "mvc-contact-edit-7", title: "Elena Brooks", panelKey: "mvc-contact-edit", entityKey: "contacts", recordId: 7, active: true },
    ];
    const outcome = await executeDirective(
      { verb: "openRecord", entity: "contacts", id: 7, name: "Elena Brooks" },
      ctx(open),
    );
    expect(outcome.ok).toBe(true);
    expect(outcome.text).toContain("already-open edit panel");
    expect(openCalls[0].action).toBe("focused");
    expect(openIds.filter((id) => id === "mvc-contact-edit-7")).toHaveLength(1);
  });
});

// ------------------------------------------------- the update flow (a)

describe("an update lands in the record's already-open edit panel (a)", () => {
  const ELENA_FIELDS: FormFieldModel[] = [
    { name: "Name", label: "Name", type: "text", value: "Elena Brooks", defaultValue: "Elena Brooks" },
    { name: "Email", label: "Email", type: "text", value: "elena@riverside.example", defaultValue: "elena@riverside.example" },
    { name: "Phone", label: "Phone", type: "text", value: "(555) 010-9999", defaultValue: "(555) 010-9999" },
    { name: "Company", label: "Company", type: "text", value: "Riverside Dental Studio", defaultValue: "Riverside Dental Studio" },
  ];

  test("openRecord focuses (no spawn) and changeField sets the phone in the open panel", async () => {
    openIds.push("mvc-contact-edit-7");
    const unregister = registerPanelHandle("mvc-contact-edit-7", {
      root: () => FAKE_ROOT,
      getFields: () => ELENA_FIELDS.map((f) => ({ ...f })),
    });
    const open: OpenPanelInfo[] = [
      { panelId: "mvc-contact-edit-7", title: "Elena Brooks", panelKey: "mvc-contact-edit", entityKey: "contacts", recordId: 7, active: true },
    ];
    const response: AskResponse = {
      ok: true,
      configured: true,
      reply: "Elena Brooks' edit panel shows Phone set to 6145566086. Confirm to save it.",
      directives: [
        { verb: "openRecord", entity: "contacts", id: 7, name: "Elena Brooks" },
        { verb: "changeField", panel: "mvc-contact-edit-7", field: "Phone", value: "6145566086" },
      ],
      settings: { ...DEFAULT_ASK_SETTINGS },
    };
    const applied = await applyAskResponse(response, {
      openPanels: open,
      role: "admin",
      updatableBy: { contacts: ["admin"] },
      confirmed: false,
    });
    expect(applied.outcomes.map((o) => o.ok)).toEqual([true, true]);
    expect(applied.lines[1]).toContain("already-open");
    expect(applied.lines[2]).toContain("Set Phone on Elena Brooks.");
    // Exactly one panel-open call, and it was a focus — no new panel.
    expect(openCalls).toHaveLength(1);
    expect(openCalls[0].action).toBe("focused");
    expect(applied.heldQueue).toBeUndefined();
    unregister();
  });

  test("the prompt's field name remaps to the form's field (phone → Phone)", async () => {
    const unregister = registerPanelHandle("mvc-contact-edit-7", {
      root: () => FAKE_ROOT,
      getFields: () => ELENA_FIELDS.map((f) => ({ ...f })),
    });
    const open: OpenPanelInfo[] = [
      { panelId: "mvc-contact-edit-7", title: "Elena Brooks", panelKey: "mvc-contact-edit", entityKey: "contacts", recordId: 7 },
    ];
    const outcome = await executeDirective(
      { verb: "changeField", panel: "mvc-contact-edit-7", field: "phone", value: "6145566086" },
      ctx(open),
    );
    expect(outcome.ok).toBe(true);
    expect(outcome.text).toContain("Set Phone");
    unregister();
  });

  test("resolveFormFieldName matches by name, case-insensitive name, then label", () => {
    expect(resolveFormFieldName(ELENA_FIELDS, "Phone")).toBe("Phone");
    expect(resolveFormFieldName(ELENA_FIELDS, "phone")).toBe("Phone");
    expect(resolveFormFieldName(ELENA_FIELDS, "EMAIL")).toBe("Email");
    expect(resolveFormFieldName(ELENA_FIELDS, "nope")).toBeNull();
  });

  test("a form verb waits for a just-opened panel's handle instead of failing", async () => {
    const open: OpenPanelInfo[] = [
      { panelId: "mvc-edit-users-3", title: "Priya Nair", panelKey: "mvc-edit", entityKey: "users", recordId: 3 },
    ];
    // The body mounts a beat after the panel opens: register late.
    const timer = setTimeout(() => {
      registerPanelHandle("mvc-edit-users-3", {
        root: () => FAKE_ROOT,
        getFields: () => [
          { name: "Name", label: "Name", type: "text", value: "Priya Nair", defaultValue: "Priya Nair" },
        ],
      });
    }, 150);
    const outcome = await executeDirective(
      { verb: "changeField", panel: "mvc-edit-users-3", field: "Name", value: "Priya N." },
      ctx(open),
    );
    clearTimeout(timer);
    expect(outcome.ok).toBe(true);
    expect(outcome.text).toContain("Set Name");
  });
});

// -------------------------------------------- the held queue (stop + resume)

describe("directive execution stops at a hold and resumes in order", () => {
  test("a held prefill blocks the save behind it; confirming runs both", async () => {
    let saves = 0;
    const unregister = registerPanelHandle("mvc-edit-users-3", {
      root: () => FAKE_ROOT,
      getFields: () => [
        { name: "Name", label: "Name", type: "text", value: "Priya Nair", defaultValue: "Priya Nair" },
      ],
      submitSave: async () => {
        saves += 1;
        return null;
      },
    });
    const open: OpenPanelInfo[] = [
      { panelId: "mvc-edit-users-3", title: "Priya Nair", panelKey: "mvc-edit", entityKey: "users", recordId: 3 },
    ];
    const response: AskResponse = {
      ok: true,
      configured: true,
      directives: [
        { verb: "changeField", panel: "Priya Nair", field: "Name", value: "Priya N." },
        { verb: "save", panel: "Priya Nair" },
      ],
      settings: { ...DEFAULT_ASK_SETTINGS },
    };
    const applied = await applyAskResponse(response, {
      openPanels: open,
      role: "regular",
      updatableBy: { users: ["admin"] },
      confirmed: false,
    });
    // The changeField held; the save behind it did NOT run.
    expect(applied.heldQueue).toHaveLength(2);
    expect(applied.heldQueue?.[0].verb).toBe("changeField");
    expect(applied.heldQueue?.[1].verb).toBe("save");
    expect(saves).toBe(0);
    // Confirming (as the supervisor) resumes the queue in order.
    for (const directive of applied.heldQueue ?? []) {
      const outcome = await executeDirective(directive, ctx(open, "supervisor", true));
      expect(outcome.ok).toBe(true);
    }
    expect(saves).toBe(1);
    unregister();
  });
});
