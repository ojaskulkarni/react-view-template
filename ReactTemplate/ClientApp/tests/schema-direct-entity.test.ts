// ------------------------------------- schema: direct entity
// Phase 3 (Dec 24, 2026): the direct entity panel's pure core —
// field sets (master first, referenced context columns), the
// Schema data request, payload coercion, validated save plans,
// and the descriptor/master round trip.

import { describe, expect, test } from "bun:test";
import { entityByKey, getEntitySchema } from "../src/schema/entity-schema";
import { EMPTY_MAPPING } from "../src/schema/entity-mapping";
import {
  buildDataRequest,
  buildPayload,
  buildSaveRequest,
  directEntityDescriptor,
  directEntityPanelId,
  directFieldSet,
  masterFieldFor,
  masterFromDescriptor,
  masterRefFor,
} from "../src/schema/direct-entity-core";

const doc = getEntitySchema();
const BASE = "http://localhost:5180";
const workflowSteps = entityByKey(doc, "workflowSteps")!;
const entry = entityByKey(doc, "entry")!;

describe("direct-entity: field set", () => {
  test("without a master, the entity's own fields come in schema order", () => {
    const set = directFieldSet(doc, workflowSteps, null, EMPTY_MAPPING);
    expect(set.fields.map((f) => f.name)).toEqual(workflowSteps.fields.map((f) => f.name));
    expect(set.fields.every((f) => f.source === "entity")).toBe(true);
  });

  test("referenced entities contribute key + label context columns", () => {
    const set = directFieldSet(doc, workflowSteps, null, EMPTY_MAPPING);
    const columns = set.contextFields.map((f) => `${f.ownerKey}.${f.name}`);
    // businesses → id + name; contacts → id + name.
    expect(columns).toEqual(["businesses.id", "businesses.name", "contacts.id", "contacts.name"]);
    expect(set.contextFields.every((f) => f.source === "referenced")).toBe(true);
  });

  test("with a master, the linking field leads and is marked master", () => {
    const master = masterRefFor(workflowSteps, "businesses", "42")!;
    const set = directFieldSet(doc, workflowSteps, master, EMPTY_MAPPING);
    expect(set.fields[0]).toMatchObject({ name: "business_id", source: "master" });
    expect(set.fields.filter((f) => f.source === "master")).toHaveLength(1);
  });

  test("masterFieldFor / masterRefFor follow the relations", () => {
    expect(masterFieldFor(workflowSteps, "businesses")).toBe("business_id");
    expect(masterFieldFor(workflowSteps, "contacts")).toBe("reviewed_by_contact_id");
    expect(masterFieldFor(workflowSteps, "users")).toBeUndefined();
    expect(masterRefFor(workflowSteps, "users", "1")).toBeNull();
    expect(masterRefFor(entry, "payPeriod", "dec25")).toEqual({
      entityKey: "payPeriod",
      field: "period_id",
      value: "dec25",
    });
  });
});

describe("direct-entity: data request", () => {
  test("plain request carries NO take cap — complete result sets (Dec 24, 2026 correction)", () => {
    const request = buildDataRequest(BASE, workflowSteps, null);
    expect(request).toEqual({
      url: `${BASE}/Schema/Data/workflowSteps`,
      method: "GET",
    });
  });

  test("a master request carries masterField/masterValue — and no cap", () => {
    const master = masterRefFor(workflowSteps, "businesses", "42")!;
    const request = buildDataRequest(BASE, workflowSteps, master);
    expect(request.url).toBe(
      `${BASE}/Schema/Data/workflowSteps?masterField=business_id&masterValue=42`,
    );
  });
});

describe("direct-entity: payloads and save plans", () => {
  const stepValues = {
    id: "",
    business_id: "42",
    step_order: "3",
    title: "Upload the documents",
    status: "draft",
    needs_scheduling: "true",
    scheduled_at: "",
    reviewed_by_contact_id: "",
    reviewed_at: "",
  };

  test("buildPayload coerces types and omits blank optionals", () => {
    const payload = buildPayload(workflowSteps, stepValues);
    expect(payload).toEqual({
      business_id: 42,
      step_order: 3,
      title: "Upload the documents",
      status: "draft",
      needs_scheduling: true,
    });
  });

  test("an add plans a POST to the collection", () => {
    const plan = buildSaveRequest(BASE, workflowSteps, stepValues, null, EMPTY_MAPPING);
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.request.method).toBe("POST");
      expect(plan.request.url).toBe(`${BASE}/Schema/Data/workflowSteps`);
    }
  });

  test("a modify plans a PUT to the record's key URL", () => {
    const plan = buildSaveRequest(BASE, workflowSteps, { ...stepValues, id: "9" }, "9", EMPTY_MAPPING);
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.request.method).toBe("PUT");
      expect(plan.request.url).toBe(`${BASE}/Schema/Data/workflowSteps/9`);
      expect(plan.request.payload.id).toBe(9);
    }
  });

  test("an invalid record plans NO request — validation errors instead", () => {
    const plan = buildSaveRequest(BASE, workflowSteps, { ...stepValues, title: " " }, null, EMPTY_MAPPING);
    expect(plan).toEqual({ ok: false, errors: { title: "title is required." } });
  });

  test("a modify with the key only in the URL still validates", () => {
    // id blank in the form (it rides in the URL): not a
    // required-field failure.
    const plan = buildSaveRequest(BASE, workflowSteps, stepValues, "9", EMPTY_MAPPING);
    expect(plan.ok).toBe(true);
  });
});

describe("direct-entity: descriptor round trip", () => {
  test("panel ids are deterministic per entity and per master", () => {
    expect(directEntityPanelId("workflowSteps", null)).toBe("view-direct-workflowSteps");
    const master = masterRefFor(workflowSteps, "businesses", "42")!;
    expect(directEntityPanelId("workflowSteps", master)).toBe(
      "view-direct-workflowSteps-of-businesses-42",
    );
  });

  test("the descriptor carries entity in recordKind and master in the query slot", () => {
    const master = masterRefFor(workflowSteps, "businesses", "42")!;
    const descriptor = directEntityDescriptor(workflowSteps, master);
    expect(descriptor.panelId).toBe("direct-entity");
    expect(descriptor.recordKind).toBe("workflowSteps");
    expect(masterFromDescriptor(descriptor)).toEqual(master);
    expect(masterFromDescriptor(directEntityDescriptor(workflowSteps, null))).toBeNull();
  });
});
