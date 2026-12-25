// --------------------------------------- schema: entity schema
// Phase 3 (Dec 24, 2026): the canonical schema loader/parser and
// its helpers, against the BUNDLED document (the real 12-entity
// entity-schema.json) and against hand-built bad documents.

import { describe, expect, test } from "bun:test";
import {
  entityByKey,
  getEntitySchema,
  labelFieldOf,
  masterKeyOf,
  parseEntitySchema,
  parseEntitySchemaWithProblem,
  relatedEntities,
  schemaEntityForPanelKey,
} from "../src/schema/entity-schema";

describe("entity-schema: the bundled document", () => {
  const doc = getEntitySchema();

  test("parses with all 12 entities", () => {
    expect(doc.version).toBe(1);
    expect(doc.entities.map((e) => e.key)).toEqual([
      "contacts",
      "businesses",
      "users",
      "periods",
      "employees",
      "businessContacts",
      "workflowSteps",
      "workflowHistory",
      "entry",
      "paymentRecord",
      "account",
      "payPeriod",
    ]);
  });

  test("entityByKey finds entities and misses cleanly", () => {
    expect(entityByKey(doc, "users")?.title).toBe("Users");
    expect(entityByKey(doc, "nope")).toBeUndefined();
  });

  test("masterKeyOf returns the declared master key", () => {
    expect(masterKeyOf(entityByKey(doc, "contacts")!)).toBe("id");
    // businessContacts declares masterKey "id" but carries no
    // such field (its key is the business_id/contact_id pair) —
    // the helper falls back to the first key field.
    expect(masterKeyOf(entityByKey(doc, "businessContacts")!)).toBe("business_id");
  });

  test("mvcEntity links: hosted, direct-only, and schema-forms entities", () => {
    expect(entityByKey(doc, "contacts")!.mvcEntity).toBe("contacts");
    expect(entityByKey(doc, "employees")!.mvcEntity).toBeNull();
    expect(entityByKey(doc, "entry")!.mvcEntity).toBe("entries");
    expect(entityByKey(doc, "paymentRecord")!.mvcEntity).toBe("paymentRecords");
    expect(entityByKey(doc, "periods")!.definedBy).toBe("ef-model");
  });

  test("labelFieldOf picks the human label field", () => {
    expect(labelFieldOf(entityByKey(doc, "contacts")!)).toBe("name");
    expect(labelFieldOf(entityByKey(doc, "payPeriod")!)).toBe("label");
    expect(labelFieldOf(entityByKey(doc, "entry")!)).toBe("item");
  });
});

describe("entity-schema: relatedEntities", () => {
  const doc = getEntitySchema();

  test("outgoing relations resolve to their targets", () => {
    const users = entityByKey(doc, "users")!;
    const related = relatedEntities(doc, users);
    expect(related.outgoing).toHaveLength(1);
    expect(related.outgoing[0]!.relation.field).toBe("contact_id");
    expect(related.outgoing[0]!.target?.key).toBe("contacts");
  });

  test("incoming references name the referrer and its field", () => {
    const businesses = entityByKey(doc, "businesses")!;
    const related = relatedEntities(doc, businesses);
    const fromKeys = related.incoming.map((i) => `${i.from.key}.${i.relation.field}`).sort();
    expect(fromKeys).toEqual([
      "businessContacts.business_id",
      "periods.business_id",
      "workflowHistory.business_id",
      "workflowSteps.business_id",
    ]);
    expect(related.outgoing).toHaveLength(0);
  });

  test("schemaEntityForPanelKey resolves manifest keys to schema entities", () => {
    expect(schemaEntityForPanelKey(doc, "entries")?.key).toBe("entry");
    expect(schemaEntityForPanelKey(doc, "paymentRecords")?.key).toBe("paymentRecord");
    expect(schemaEntityForPanelKey(doc, "users")?.key).toBe("users");
    expect(schemaEntityForPanelKey(doc, "nope")).toBeUndefined();
  });
});

describe("entity-schema: parser discipline", () => {
  test("a bad version names the problem", () => {
    const { doc, problem } = parseEntitySchemaWithProblem({ version: 99, source: "x", entities: [] });
    expect(doc).toBeNull();
    expect(problem).toContain("version 99");
    expect(parseEntitySchema({ version: 99, source: "x", entities: [] })).toBeNull();
  });

  test("a field without a required flag names the entity and field", () => {
    const bad = {
      version: 1,
      source: "test",
      entities: [
        {
          key: "things",
          title: "Things",
          schema: "rvt",
          table: "things",
          masterKey: "id",
          mvcEntity: null,
          fields: [{ name: "id", type: "bigint" }],
          relations: [],
        },
      ],
    };
    const { problem } = parseEntitySchemaWithProblem(bad);
    expect(problem).toContain('"things"');
    expect(problem).toContain('"id"');
  });

  test("duplicate entity keys are refused", () => {
    const entity = {
      key: "a",
      title: "A",
      schema: "s",
      table: "a",
      masterKey: "id",
      mvcEntity: null,
      fields: [{ name: "id", type: "bigint", required: true, isKey: true }],
      relations: [],
    };
    const { problem } = parseEntitySchemaWithProblem({ version: 1, source: "t", entities: [entity, entity] });
    expect(problem).toContain('duplicate entity key "a"');
  });

  test("a minimal valid document parses", () => {
    const parsed = parseEntitySchema({
      version: 1,
      source: "test",
      entities: [
        {
          key: "a",
          title: "A",
          schema: "s",
          table: "a",
          masterKey: "id",
          mvcEntity: null,
          fields: [{ name: "id", type: "bigint", required: true, isKey: true }],
          relations: [],
        },
      ],
    });
    expect(parsed?.entities[0]?.fields[0]?.isKey).toBe(true);
  });
});
