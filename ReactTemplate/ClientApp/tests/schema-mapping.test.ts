// ----------------------------------------- schema: entity mapping
// Phase 3 (Dec 24, 2026): the mapping layer — overrides over the
// schema's required seeds, and validateRecord. Includes the
// required flip test: a mapping that flips a field's required
// flag changes validation outcomes for the same values.

import { describe, expect, test } from "bun:test";
import { entityByKey, getEntitySchema } from "../src/schema/entity-schema";
import {
  EMPTY_MAPPING,
  effectiveRequired,
  getEntityMapping,
  overrideFor,
  parseEntityMapping,
  validateRecord,
  type EntityMapping,
} from "../src/schema/entity-mapping";

const doc = getEntitySchema();
const contacts = entityByKey(doc, "contacts")!;
const emailField = contacts.fields.find((f) => f.name === "email")!;
const nameField = contacts.fields.find((f) => f.name === "name")!;

describe("entity-mapping: the bundled document", () => {
  test("parses with no overrides — the schema seeds rule", () => {
    const mapping = getEntityMapping();
    expect(mapping.version).toBe(1);
    expect(mapping.overrides).toEqual([]);
    expect(effectiveRequired(contacts, emailField, mapping)).toBe(false);
    expect(effectiveRequired(contacts, nameField, mapping)).toBe(true);
  });
});

describe("entity-mapping: overrides", () => {
  const flipped: EntityMapping = {
    version: 1,
    overrides: [
      { entity: "contacts", field: "email", required: true },
      { entity: "contacts", field: "name", required: false },
    ],
  };

  test("overrideFor finds only the named entity+field", () => {
    expect(overrideFor(flipped, "contacts", "email")?.required).toBe(true);
    expect(overrideFor(flipped, "contacts", "phone")).toBeUndefined();
    expect(overrideFor(flipped, "users", "email")).toBeUndefined();
  });

  test("effectiveRequired: the override wins over the seed", () => {
    expect(effectiveRequired(contacts, emailField, flipped)).toBe(true);
    expect(effectiveRequired(contacts, nameField, flipped)).toBe(false);
    // Untouched fields keep their seeds under the same mapping.
    const phone = contacts.fields.find((f) => f.name === "phone")!;
    expect(effectiveRequired(contacts, phone, flipped)).toBe(false);
  });

  test("validation follows a flipped required flag", () => {
    const values = { id: 1, name: "Ada", can_approve: true, created_at: "2026-12-24T00:00:00Z" };
    // Seed rules: email optional — the record is valid.
    expect(validateRecord(contacts, values, EMPTY_MAPPING)).toEqual({});
    // Flipped: email is now required — the same record fails on
    // exactly that field.
    expect(validateRecord(contacts, values, flipped)).toEqual({ email: "email is required." });
    // And the reverse flip: name (seed-required) becomes
    // optional, so a nameless record with an email passes.
    const nameless = { id: 1, email: "a@b.c", can_approve: false, created_at: "2026-12-24T00:00:00Z" };
    expect(validateRecord(contacts, nameless, EMPTY_MAPPING)).toEqual({ name: "name is required." });
    expect(validateRecord(contacts, nameless, flipped)).toEqual({});
  });
});

describe("entity-mapping: validateRecord", () => {
  const valid = {
    id: 7,
    name: "Ada",
    email: "ada@example.com",
    can_approve: false,
    created_at: "2026-12-24T10:00:00Z",
  };

  test("a complete record is valid; false is a present boolean", () => {
    expect(validateRecord(contacts, valid, EMPTY_MAPPING)).toEqual({});
  });

  test("missing and blank required fields are errors", () => {
    const errors = validateRecord(contacts, { id: 7, name: "   " }, EMPTY_MAPPING);
    expect(errors.name).toBe("name is required.");
    expect(errors.email).toBeUndefined();
  });

  test("hasDefault: database-filled NOT NULL fields may be omitted (Dec 24, 2026)", () => {
    // contacts.can_approve (default true) and contacts.created_at
    // (default now()) are NOT NULL in the database but carry
    // hasDefault in the schema document — omitting them is fine;
    // the database fills them. name (no default) is still owed.
    const errors = validateRecord(contacts, { id: 7, name: "Ada" }, EMPTY_MAPPING);
    expect(errors).toEqual({});
    // The account entity pins the same rule on the PayLedger
    // side: balance / sort_order / updated_at are defaulted;
    // name and kind are not.
    const account = entityByKey(doc, "account")!;
    expect(validateRecord(account, { id: "a1", name: "Checking", kind: "bank" }, EMPTY_MAPPING)).toEqual({});
    const missing = validateRecord(account, { id: "a1" }, EMPTY_MAPPING);
    expect(missing.name).toBe("name is required.");
    expect(missing.kind).toBe("kind is required.");
    expect(missing.balance).toBeUndefined();
    expect(missing.sort_order).toBeUndefined();
    expect(missing.updated_at).toBeUndefined();
  });

  test("numeric fields reject non-numeric present values, accept numeric strings", () => {
    const entry = entityByKey(doc, "entry")!;
    const base = {
      id: 1,
      period_id: "dec25",
      entry_date: "2026-12-25",
      item: "Rent",
      forecast: "750",
      adjustment: 0,
      status: "due",
      locked: false,
      sort_order: 3,
    };
    expect(validateRecord(entry, base, EMPTY_MAPPING)).toEqual({});
    expect(validateRecord(entry, { ...base, forecast: "soon" }, EMPTY_MAPPING)).toEqual({
      forecast: "forecast must be a number.",
    });
  });

  test("boolean and date fields type-check present values", () => {
    expect(validateRecord(contacts, { ...valid, can_approve: "yes" }, EMPTY_MAPPING)).toEqual({
      can_approve: "can_approve must be true or false.",
    });
    expect(validateRecord(contacts, { ...valid, can_approve: "true" }, EMPTY_MAPPING)).toEqual({});
    const periods = entityByKey(doc, "periods")!;
    const period = { id: 1, business_id: 2, label: "Q1", status: "pending", starts_on: "2026-02-30" };
    expect(validateRecord(periods, period, EMPTY_MAPPING)).toEqual({
      starts_on: "starts_on must be a valid date.",
    });
    expect(validateRecord(periods, { ...period, starts_on: "2026-02-27" }, EMPTY_MAPPING)).toEqual({});
  });

  test("the parser refuses a bad mapping document", () => {
    expect(parseEntityMapping({ version: 2, overrides: [] })).toBeNull();
    expect(parseEntityMapping({ version: 1, overrides: [{ entity: "a" }] })).toBeNull();
    expect(parseEntityMapping({ version: 1, overrides: [] })?.overrides).toEqual([]);
  });
});
