// MVC multi-entity panel tests (Dec 24, 2026): pin the generic
// core (mvc-core.ts) the Contacts POC generalized into — the
// per-entity fragment URLs and descriptors for businesses, users
// and periods (all resolved through the manifest with the
// built-in fallback, exactly like contacts), the per-entity
// save-outcome rule and changed bus (a users save never refreshes
// a contacts master), the related-entity create-link resolution
// (the URL comes from the RELATED entity's createUrl in the same
// manifest — never hardcoded), and the launcher's two sections
// (certified = the built-in registry; dynamic = one entry per
// manifest entity, built-in fallbacks when the manifest is
// unreachable).

import { beforeEach, describe, expect, test } from "bun:test";
import {
  launcherRelatedEntries,
  launcherSections,
  mvcEditPanelId,
  mvcEntityEditDescriptor,
  mvcEntityEditUrl,
  mvcEntityFor,
  mvcEntityMasterDescriptor,
  mvcEntityMasterUrl,
  mvcEntityResultsUrl,
  mvcMasterPanelId,
  mvcRelatedStructure,
  mvcRelationCreateUrl,
  mvcRelationFor,
  mvcRelationOpenUrl,
  notifyMvcChanged,
  panelSaveOutcomeFor,
  subscribeMvcChanged,
} from "../src/panels/mvc-core";
import {
  BUILTIN_BUSINESSES_ENTITY,
  BUILTIN_ENTITIES,
  BUILTIN_PERIODS_ENTITY,
  BUILTIN_USERS_ENTITY,
  loadMvcManifest,
  resetMvcManifest,
  type MvcPanelEntity,
  type MvcPanelManifest,
} from "../src/panels/mvc-manifest";
import { sanitizeViewPanels, type ViewPanelDescriptor } from "../src/panels/engine";
import { PANEL_REGISTRY } from "../src/store/layoutSlice";

const BASE = "http://localhost:5180";

type Fetcher = typeof fetch;

function okFetcher(document: unknown): Fetcher {
  return (async () => ({ ok: true, json: async () => document })) as unknown as Fetcher;
}

beforeEach(() => {
  resetMvcManifest();
});

describe("per-entity fragment URLs (built-in fallback)", () => {
  test("businesses: master, results, open, create", () => {
    const e = BUILTIN_BUSINESSES_ENTITY;
    expect(mvcEntityMasterUrl(BASE, e)).toBe("http://localhost:5180/Businesses?panel=1");
    expect(mvcEntityMasterUrl(BASE, e, "cafe")).toBe("http://localhost:5180/Businesses?panel=1&q=cafe");
    expect(mvcEntityResultsUrl(BASE, e, "cafe")).toBe("http://localhost:5180/Businesses/Results?panel=1&q=cafe");
    expect(mvcEntityEditUrl(BASE, e, 2)).toBe("http://localhost:5180/BusinessesEdit/Open/2?panel=1");
    expect(mvcEntityEditUrl(BASE, e, null)).toBe("http://localhost:5180/BusinessesEdit/Create?panel=1");
  });

  test("users: master, results, open, create", () => {
    const e = BUILTIN_USERS_ENTITY;
    expect(mvcEntityMasterUrl(BASE, e)).toBe("http://localhost:5180/Users?panel=1");
    expect(mvcEntityResultsUrl(BASE, e)).toBe("http://localhost:5180/Users/Results?panel=1");
    expect(mvcEntityEditUrl(BASE, e, 3)).toBe("http://localhost:5180/UsersEdit/Open/3?panel=1");
    expect(mvcEntityEditUrl(BASE, e, null)).toBe("http://localhost:5180/UsersEdit/Create?panel=1");
  });

  test("periods: master, results, open, create", () => {
    const e = BUILTIN_PERIODS_ENTITY;
    expect(mvcEntityMasterUrl(BASE, e)).toBe("http://localhost:5180/Periods?panel=1");
    expect(mvcEntityResultsUrl(BASE, e, "december")).toBe("http://localhost:5180/Periods/Results?panel=1&q=december");
    expect(mvcEntityEditUrl(BASE, e, 4)).toBe("http://localhost:5180/PeriodsEdit/Open/4?panel=1");
    expect(mvcEntityEditUrl(BASE, e, null)).toBe("http://localhost:5180/PeriodsEdit/Create?panel=1");
  });

  test("entity resolution: the fallback answers every declared key, nothing else", () => {
    expect(mvcEntityFor("contacts")?.key).toBe("contacts");
    expect(mvcEntityFor("businesses")).toEqual(BUILTIN_BUSINESSES_ENTITY);
    expect(mvcEntityFor("users")).toEqual(BUILTIN_USERS_ENTITY);
    expect(mvcEntityFor("periods")).toEqual(BUILTIN_PERIODS_ENTITY);
    expect(mvcEntityFor("orders")).toBeUndefined();
  });
});

describe("per-entity panel identity + descriptors", () => {
  test("panel ids are deterministic and per entity", () => {
    expect(mvcMasterPanelId("users")).toBe("view-mvc-users");
    expect(mvcEditPanelId("users", 3)).toBe("mvc-edit-users-3");
    expect(mvcEditPanelId("users", null)).toBe("mvc-edit-users-new");
    expect(mvcEditPanelId("users", 3)).not.toBe(mvcEditPanelId("periods", 3));
    expect(mvcEditPanelId("businesses", 3)).not.toBe(mvcEditPanelId("users", 3));
  });

  test("a master descriptor carries the entity in recordKind — identity only, no content", () => {
    expect(mvcEntityMasterDescriptor(BUILTIN_USERS_ENTITY)).toEqual({
      id: "view-mvc-users",
      kind: "panel",
      title: "Users",
      panelId: "mvc-master",
      recordKind: "users",
    });
  });

  test("an edit descriptor carries panel key + entity + recordId", () => {
    expect(mvcEntityEditDescriptor(BUILTIN_PERIODS_ENTITY, 4, "December 2026 review")).toEqual({
      id: "mvc-edit-periods-4",
      kind: "panel",
      title: "December 2026 review",
      panelId: "mvc-edit",
      recordKind: "periods",
      recordId: 4,
    });
    const fresh = mvcEntityEditDescriptor(BUILTIN_BUSINESSES_ENTITY, null);
    expect(fresh.id).toBe("mvc-edit-businesses-new");
    expect("recordId" in fresh).toBe(false);
  });

  test("the new descriptors survive a layout save/restore round trip", () => {
    const panels: ViewPanelDescriptor[] = [
      mvcEntityMasterDescriptor(BUILTIN_BUSINESSES_ENTITY),
      mvcEntityMasterDescriptor(BUILTIN_USERS_ENTITY),
      mvcEntityMasterDescriptor(BUILTIN_PERIODS_ENTITY),
      mvcEntityEditDescriptor(BUILTIN_USERS_ENTITY, 3, "Priya Nair"),
      mvcEntityEditDescriptor(BUILTIN_PERIODS_ENTITY, null),
    ];
    expect(sanitizeViewPanels(JSON.parse(JSON.stringify(panels)))).toEqual(panels);
  });
});

describe("per-entity save outcome + changed bus", () => {
  const headers = (value: string | null) => ({
    get: (name: string) => (name === "HX-Trigger" ? value : null),
  });

  test("each entity's outcome reads its OWN change event", () => {
    expect(panelSaveOutcomeFor(BUILTIN_USERS_ENTITY, headers("users:changed"))).toBe("changed");
    expect(panelSaveOutcomeFor(BUILTIN_USERS_ENTITY, headers("contacts:changed"))).toBe("form");
    expect(panelSaveOutcomeFor(BUILTIN_PERIODS_ENTITY, headers("periods:changed"))).toBe("changed");
    expect(panelSaveOutcomeFor(BUILTIN_BUSINESSES_ENTITY, headers(null))).toBe("form");
  });

  test("the bus is per entity: a users change never reaches a contacts master", () => {
    const seen: string[] = [];
    const offUsers = subscribeMvcChanged(BUILTIN_USERS_ENTITY, () => seen.push("users"));
    const offContacts = subscribeMvcChanged(mvcEntityFor("contacts")!, () => seen.push("contacts"));
    notifyMvcChanged(BUILTIN_USERS_ENTITY);
    expect(seen).toEqual(["users"]);
    notifyMvcChanged(mvcEntityFor("contacts")!);
    expect(seen).toEqual(["users", "contacts"]);
    offUsers();
    offContacts();
  });
});

describe("related-entity create links", () => {
  test("the relations are the domain's own: users.contactId, periods.businessId", () => {
    expect(mvcRelationFor(BUILTIN_USERS_ENTITY, "contactId")).toEqual({
      field: "contactId",
      entity: "contacts",
      label: "+ Add contact",
    });
    expect(mvcRelationFor(BUILTIN_PERIODS_ENTITY, "businessId")).toEqual({
      field: "businessId",
      entity: "businesses",
      label: "+ Add business",
    });
  });

  test("entities without a related-entity column declare none — nothing is faked", () => {
    // Contacts' Company is free text in the domain, NOT a foreign
    // key: no relation, no create link.
    expect(mvcRelationFor(mvcEntityFor("contacts")!, "company")).toBeUndefined();
    expect(mvcRelationFor(BUILTIN_BUSINESSES_ENTITY, "name")).toBeUndefined();
    expect(mvcRelationCreateUrl(BASE, mvcEntityFor("contacts")!, "company")).toBeNull();
  });

  test("the create URL resolves from the RELATED entity's createUrl", () => {
    expect(mvcRelationCreateUrl(BASE, BUILTIN_USERS_ENTITY, "contactId")).toBe(
      "http://localhost:5180/ContactsEdit/Create?panel=1",
    );
    expect(mvcRelationCreateUrl(BASE, BUILTIN_PERIODS_ENTITY, "businessId")).toBe(
      "http://localhost:5180/BusinessesEdit/Create?panel=1",
    );
    expect(mvcRelationCreateUrl(BASE, BUILTIN_USERS_ENTITY, "name")).toBeNull();
  });

  test("a redeclared manifest moves the link — resolution is the manifest's, not hardcoded", async () => {
    const redeclared: MvcPanelManifest = {
      version: 1,
      entities: [
        { ...BUILTIN_USERS_ENTITY },
        {
          key: "contacts",
          title: "People",
          masterUrl: "/People?panel=1",
          resultsUrl: "/People/Results?panel=1",
          openUrl: "/PeopleEdit/Open/{id}?panel=1",
          createUrl: "/PeopleEdit/Create?panel=1",
          searchParam: "q",
          changedEvent: "contacts:changed",
          relations: [],
        },
      ],
    };
    await loadMvcManifest(BASE, okFetcher(redeclared));
    const users = mvcEntityFor("users")!;
    expect(mvcRelationCreateUrl(BASE, users, "contactId")).toBe(
      "http://localhost:5180/PeopleEdit/Create?panel=1",
    );
  });

  test("the open URL for a linked record resolves from the related entity's openUrl", () => {
    expect(mvcRelationOpenUrl(BASE, BUILTIN_USERS_ENTITY, "contactId", 3)).toBe(
      "http://localhost:5180/ContactsEdit/Open/3?panel=1",
    );
    expect(mvcRelationOpenUrl(BASE, BUILTIN_PERIODS_ENTITY, "businessId", 2)).toBe(
      "http://localhost:5180/BusinessesEdit/Open/2?panel=1",
    );
    expect(mvcRelationOpenUrl(BASE, BUILTIN_USERS_ENTITY, "name", 3)).toBeNull();
  });
});

describe("related-entities structure", () => {
  test("one lean summary per declared relation — field, related entity, label, URL templates", () => {
    expect(mvcRelatedStructure(BUILTIN_USERS_ENTITY)).toEqual([
      {
        field: "contactId",
        entity: "contacts",
        title: "Contacts POC",
        label: "+ Add contact",
        createUrl: "/ContactsEdit/Create?panel=1",
        openUrl: "/ContactsEdit/Open/{id}?panel=1",
      },
    ]);
    expect(mvcRelatedStructure(BUILTIN_PERIODS_ENTITY)).toEqual([
      {
        field: "businessId",
        entity: "businesses",
        title: "Businesses",
        label: "+ Add business",
        createUrl: "/BusinessesEdit/Create?panel=1",
        openUrl: "/BusinessesEdit/Open/{id}?panel=1",
      },
    ]);
    expect(mvcRelatedStructure(BUILTIN_BUSINESSES_ENTITY)).toEqual([]);
  });

  test("a wide entity (~100 fields) still renders the compact structure — relations only, no field dump", () => {
    // A wide entity as a schema-generated manifest would declare
    // it: the manifest carries NO field list (fields live in the
    // agent contract); the structure derives from relations only.
    const wide: MvcPanelEntity = {
      key: "wide",
      title: "Wide records",
      masterUrl: "/Wide?panel=1",
      resultsUrl: "/Wide/Results?panel=1",
      openUrl: "/WideEdit/Open/{id}?panel=1",
      createUrl: "/WideEdit/Create?panel=1",
      searchParam: "q",
      changedEvent: "wide:changed",
      relations: [
        { field: "contactId", entity: "contacts", label: "+ Add contact" },
        { field: "businessId", entity: "businesses", label: "+ Add business" },
      ],
    };
    // The entity's contract-side field list (100 fields) exists
    // elsewhere; the structure must not pull any of it in.
    const contractFields = Array.from({ length: 100 }, (_, i) => `field${i + 1}`);
    const structure = mvcRelatedStructure(wide);
    expect(structure).toHaveLength(2);
    const serialized = JSON.stringify(structure);
    for (const fieldName of contractFields) {
      expect(serialized).not.toContain(fieldName);
    }
    // The whole summary for a 100-field entity stays a few
    // hundred bytes — readable at a glance in a panel.
    expect(serialized.length).toBeLessThan(600);
  });

  test("the manifest payload itself stays lean: four entities, relations included, under 2.5 KB", () => {
    const payload = JSON.stringify(BUILTIN_ENTITIES);
    expect(payload.length).toBeLessThan(2500);
  });
});

describe("launcher sections", () => {
  test("certified is the built-in registry, with no MVC panel in it", () => {
    const { certified } = launcherSections();
    expect(certified).toEqual(PANEL_REGISTRY);
    expect(certified.map((p) => p.id)).toEqual([
      "view-periods",
      "view-workflow",
      "view-contacts",
      "view-businesses",
      "view-users",
      "view-documents",
      "view-communication",
      "view-directory",
      "view-compliance",
      "view-search",
      // Dec 24, 2026: the Library Diagnostics panel joined the
      // certified section (the diagnostics gap-filler) — the
      // registry is still the whole certified section, and it
      // still contains no MVC panel.
      "view-diagnostics",
      // Dec 24, 2026 (Phase 3): the Entity Diagram panel joined
      // the certified section.
      "view-er-diagram",
      // Dec 24, 2026 (ask/layout round): the two schema chart
      // panels joined the certified section — they are the
      // default layout's chart panels, registered so the
      // launcher can reopen them after a close.
      "view-ledger-chart",
      "view-expense-chart",
    ]);
    expect(certified.some((p) => p.id.startsWith("view-mvc-"))).toBe(false);
  });

  test("dynamic falls back to the built-in entities when the manifest is unreachable", () => {
    const { dynamic } = launcherSections();
    expect(dynamic.map((p) => p.id)).toEqual([
      "view-mvc-contacts",
      "view-mvc-businesses",
      "view-mvc-users",
      "view-mvc-periods",
      // Dec 24, 2026 (Phase 3): the schema-forms entities joined
      // the built-in fallbacks (entries, paymentRecords).
      "view-mvc-entries",
      "view-mvc-paymentRecords",
    ]);
    expect(dynamic.map((p) => p.title)).toEqual([
      "Contacts POC",
      "Businesses",
      "Users",
      "Periods",
      "Entries",
      "Payment Records",
    ]);
    expect(dynamic.every((p) => p.panelId === "mvc-master")).toBe(true);
    expect(dynamic.map((p) => p.recordKind)).toEqual([
      "contacts",
      "businesses",
      "users",
      "periods",
      "entries",
      "paymentRecords",
    ]);
  });

  test("dynamic derives from the loaded manifest — a server-side entity appears with no shell change", async () => {
    const served: MvcPanelManifest = {
      version: 1,
      entities: [
        {
          key: "orders",
          title: "Orders",
          masterUrl: "/Orders?panel=1",
          resultsUrl: "/Orders/Results?panel=1",
          openUrl: "/OrdersEdit/Open/{id}?panel=1",
          createUrl: "/OrdersEdit/Create?panel=1",
          searchParam: "q",
          changedEvent: "orders:changed",
          relations: [],
        },
      ],
    };
    await loadMvcManifest(BASE, okFetcher(served));
    const { dynamic } = launcherSections();
    expect(dynamic).toEqual([
      {
        id: "view-mvc-orders",
        kind: "panel",
        title: "Orders",
        panelId: "mvc-master",
        recordKind: "orders",
      },
    ]);
  });
});

describe("launcher related-entities block (the left panel's structure)", () => {
  test("the active users panel shows its contact relation, with open + create targets", () => {
    const active = mvcEntityMasterDescriptor(BUILTIN_USERS_ENTITY);
    const entries = launcherRelatedEntries(active);
    expect(entries).toEqual([
      { field: "contactId", entity: "contacts", title: "Contacts POC", label: "+ Add contact" },
    ]);
    // The entry's Open target is the related entity's master
    // descriptor; its create target is the related create panel —
    // the same focus-or-create openers the dynamic section uses.
    expect(mvcMasterPanelId(entries[0].entity)).toBe("view-mvc-contacts");
    expect(mvcEditPanelId(entries[0].entity, null)).toBe("mvc-edit-contacts-new");
  });

  test("an active periods EDIT panel shows the business relation (recordKind carries the entity)", () => {
    const active = mvcEntityEditDescriptor(BUILTIN_PERIODS_ENTITY, 4, "January 2027 review");
    expect(launcherRelatedEntries(active)).toEqual([
      { field: "businessId", entity: "businesses", title: "Businesses", label: "+ Add business" },
    ]);
  });

  test("no block for relation-less entities, certified panels, or no active panel", () => {
    expect(launcherRelatedEntries(mvcEntityMasterDescriptor(BUILTIN_BUSINESSES_ENTITY))).toEqual([]);
    expect(launcherRelatedEntries(mvcEntityMasterDescriptor(mvcEntityFor("contacts")!))).toEqual([]);
    expect(
      launcherRelatedEntries({ id: "view-periods", kind: "panel", title: "Periods", panelId: "periods" }),
    ).toEqual([]);
    expect(launcherRelatedEntries(undefined)).toEqual([]);
  });

  test("switching the active panel switches the block — it follows the selection", () => {
    const users = launcherRelatedEntries(mvcEntityMasterDescriptor(BUILTIN_USERS_ENTITY));
    const periods = launcherRelatedEntries(mvcEntityMasterDescriptor(BUILTIN_PERIODS_ENTITY));
    expect(users.map((e) => e.entity)).toEqual(["contacts"]);
    expect(periods.map((e) => e.entity)).toEqual(["businesses"]);
    expect(users).not.toEqual(periods);
  });
});
