// ------------------------------------ schema: related entities
// Phase 3 (Dec 24, 2026): the launcher's schema-relations group
// selection — outgoing and incoming relations for the active
// entity, resolved from panel keys as well as schema keys.

import { describe, expect, test } from "bun:test";
import { getEntitySchema } from "../src/schema/entity-schema";
import { relatedEntriesForPanelKey, relatedEntityEntries } from "../src/schema/related-entities";

const doc = getEntitySchema();

describe("related-entities: entries", () => {
  test("outgoing entries name the target, field, and mvc link", () => {
    const entries = relatedEntityEntries(doc, "users");
    expect(entries).toEqual([
      {
        entityKey: "contacts",
        title: "Contacts",
        field: "contact_id",
        direction: "outgoing",
        mvcEntity: "contacts",
        viaLabel: "Contacts via contact_id",
      },
    ]);
  });

  test("incoming entries name the referrers", () => {
    const entries = relatedEntityEntries(doc, "businesses");
    expect(entries.map((e) => `${e.entityKey}:${e.direction}`)).toEqual([
      "periods:incoming",
      "businessContacts:incoming",
      "workflowSteps:incoming",
      "workflowHistory:incoming",
    ]);
    // A direct-only target is marked with a null mvcEntity.
    expect(entries.find((e) => e.entityKey === "workflowSteps")!.mvcEntity).toBeNull();
  });

  test("an entity with no relations has no entries; unknown keys neither", () => {
    expect(relatedEntityEntries(doc, "employees")).toEqual([]);
    expect(relatedEntityEntries(doc, "nope")).toEqual([]);
  });

  test("entry's outgoing relations reach payPeriod and account", () => {
    const entries = relatedEntityEntries(doc, "entry");
    expect(entries.map((e) => e.entityKey)).toEqual(["payPeriod", "account"]);
    expect(entries.every((e) => e.mvcEntity === null)).toBe(true);
  });
});

describe("related-entities: panel-key resolution", () => {
  test("a manifest key resolves to its schema entity first", () => {
    // The active MVC master for entries carries recordKind
    // "entries" — the schema entity is "entry".
    const entries = relatedEntriesForPanelKey(doc, "entries");
    expect(entries.map((e) => e.entityKey)).toEqual(["payPeriod", "account"]);
  });

  test("schema keys work directly; missing keys give no entries", () => {
    expect(relatedEntriesForPanelKey(doc, "users")).toHaveLength(1);
    expect(relatedEntriesForPanelKey(doc, undefined)).toEqual([]);
    expect(relatedEntriesForPanelKey(doc, "diagnostics")).toEqual([]);
  });
});
