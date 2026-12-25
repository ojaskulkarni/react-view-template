// ---------------------------------------- schema: refresh merge
// Phase 3 (Dec 24, 2026): the refresh merge's SPEC semantics —
// structure wins, overrides preserved, overrides on changed or
// vanished fields flagged (not dropped). The headline case:
// change the schema, refresh, and the override SURVIVES — while
// the report flags it for review.

import { describe, expect, test } from "bun:test";
import { getEntitySchema, type EntitySchemaDoc, type SchemaEntity } from "../src/schema/entity-schema";
import type { EntityMapping } from "../src/schema/entity-mapping";
import { mergeSchema } from "../src/schema/schema-refresh";

const existing = getEntitySchema();

function withEntity(doc: EntitySchemaDoc, entity: SchemaEntity): EntitySchemaDoc {
  return { ...doc, entities: doc.entities.map((e) => (e.key === entity.key ? entity : e)) };
}

function withoutEntity(doc: EntitySchemaDoc, key: string): EntitySchemaDoc {
  return { ...doc, entities: doc.entities.filter((e) => e.key !== key) };
}

const contactsOf = (doc: EntitySchemaDoc): SchemaEntity => doc.entities.find((e) => e.key === "contacts")!;

describe("schema-refresh: no change", () => {
  test("refreshing with the same structure reports no structural changes", () => {
    const { merged, report } = mergeSchema(existing, existing, { version: 1, overrides: [] });
    expect(merged).toBe(existing);
    expect(report.addedEntities).toEqual([]);
    expect(report.removedEntities).toEqual([]);
    expect(report.addedFields).toEqual([]);
    expect(report.changedFields).toEqual([]);
    expect(report.summaryLines).toContain("No structural changes.");
  });
});

describe("schema-refresh: structural diff", () => {
  test("added/removed entities and fields are reported", () => {
    const contacts = contactsOf(existing);
    const changedContacts: SchemaEntity = {
      ...contacts,
      fields: [
        ...contacts.fields.filter((f) => f.name !== "phone"),
        { name: "website", type: "text", required: false },
      ],
    };
    const structure = withoutEntity(withEntity(existing, changedContacts), "employees");
    const { report } = mergeSchema(structure, existing, { version: 1, overrides: [] });
    expect(report.removedEntities).toEqual(["employees"]);
    expect(report.addedFields).toEqual(["contacts.website"]);
    expect(report.removedFields).toEqual(["contacts.phone"]);
    expect(report.summaryLines.join("\n")).toContain("Removed entities: employees.");
  });

  test("a changed field type is reported with both types", () => {
    const account = existing.entities.find((e) => e.key === "account")!;
    const changed: SchemaEntity = {
      ...account,
      fields: account.fields.map((f) => (f.name === "balance" ? { ...f, type: "bigint" } : f)),
    };
    const { report } = mergeSchema(withEntity(existing, changed), existing, { version: 1, overrides: [] });
    expect(report.changedFields).toEqual(["account.balance (type numeric → bigint)"]);
  });

  test("a flipped required seed is reported", () => {
    const contacts = contactsOf(existing);
    const changed: SchemaEntity = {
      ...contacts,
      fields: contacts.fields.map((f) => (f.name === "name" ? { ...f, required: false } : f)),
    };
    const { report } = mergeSchema(withEntity(existing, changed), existing, { version: 1, overrides: [] });
    expect(report.changedFields).toEqual(["contacts.name (required true → false)"]);
  });
});

describe("schema-refresh: overrides survive", () => {
  const mapping: EntityMapping = {
    version: 1,
    overrides: [
      { entity: "contacts", field: "email", required: true },
      { entity: "contacts", field: "phone", required: true },
      { entity: "employees", field: "role", required: false },
    ],
  };

  test("change-schema → refresh → the override survives, flagged when its field moved", () => {
    const contacts = contactsOf(existing);
    // The changed structure: contacts.phone is REMOVED,
    // contacts.email's TYPE changes (text → character varying),
    // and the employees entity is REMOVED.
    const changedContacts: SchemaEntity = {
      ...contacts,
      fields: contacts.fields
        .filter((f) => f.name !== "phone")
        .map((f) => (f.name === "email" ? { ...f, type: "character varying" } : f)),
    };
    const structure = withoutEntity(withEntity(existing, changedContacts), "employees");

    const { merged, mapping: outMapping, report } = mergeSchema(structure, existing, mapping);

    // Structure wins: the merged document IS the new structure.
    expect(merged).toBe(structure);
    // Overrides preserved — the SAME mapping object, untouched,
    // all three overrides still in it.
    expect(outMapping).toBe(mapping);
    expect(outMapping.overrides).toHaveLength(3);
    // …and each endangered override is FLAGGED, not dropped:
    // email (field changed), phone (field removed), employees
    // .role (entity removed).
    expect(report.flaggedOverrides).toEqual([
      "contacts.email (field changed: type text → character varying)",
      "contacts.phone (field removed)",
      "employees.role (entity removed)",
    ]);
    expect(report.summaryLines.join("\n")).toContain("Mapping overrides preserved: 3.");
  });

  test("an override on an untouched field is not flagged", () => {
    const calm: EntityMapping = {
      version: 1,
      overrides: [{ entity: "users", field: "email", required: true }],
    };
    const { report } = mergeSchema(existing, existing, calm);
    expect(report.flaggedOverrides).toEqual([]);
  });
});
