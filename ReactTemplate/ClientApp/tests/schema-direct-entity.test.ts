// ------------------------------------- schema: direct entity
// Phase 3 (Dec 24, 2026): the direct entity panel's pure core —
// field sets (master first, referenced context columns), the
// Schema data request, payload coercion, validated save plans,
// and the descriptor/master round trip.

import { describe, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { entityByKey, getEntitySchema } from "../src/schema/entity-schema";
import { EMPTY_MAPPING } from "../src/schema/entity-mapping";
import { fetchSharedSchemaRows, subscribeSharedSchemaRows } from "../src/data/queryClient";
import { displayedTableData } from "../src/panels/export-client";
import { filterEntityPanelRows } from "../src/schema/entity-panel-modes";
import { queryConditionsForFields, type QueryCondition } from "../src/schema/query-conditions";
import { aggregateChartRows } from "../src/schema/charts";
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
  schemaEntityQueryKey,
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

  describe("direct-entity: shared schema rows", () => {
    test("chart and direct views share one fresh fetch; forced refresh reloads once", async () => {
      const client = new QueryClient();
      const key = schemaEntityQueryKey(BASE, "entry", null);
      const rows = [{ id: 1, amount: 10 }];
      let calls = 0;
      const fetchRows = async () => {
        calls++;
        await Promise.resolve();
        return rows;
      };
      try {
        const [directRows, chartRows] = await Promise.all([
          fetchSharedSchemaRows(client, key, fetchRows),
          fetchSharedSchemaRows(client, key, fetchRows),
        ]);
        expect(directRows).toBe(rows);
        expect(chartRows).toBe(rows);
        expect(calls).toBe(1);

        await fetchSharedSchemaRows(client, key, fetchRows, true);
        expect(calls).toBe(2);
      } finally {
        client.clear();
      }
    });

    test("a forced refresh waits for an active request and updates every subscriber", async () => {
      const client = new QueryClient();
      const key = schemaEntityQueryKey(BASE, "entry", null);
      const staleRows = [{ id: 1, amount: 10 }];
      const freshRows = [{ id: 1, amount: 20 }];
      let releaseInitial: (rows: typeof staleRows) => void = () => {
        throw new Error("The initial request was not started.");
      };
      let markStarted: () => void = () => {};
      const started = new Promise<void>((resolve) => {
        markStarted = resolve;
      });
      let calls = 0;
      const fetchRows = (): Promise<typeof staleRows> => {
        calls++;
        if (calls === 1) {
          return new Promise((resolve) => {
            releaseInitial = resolve;
            markStarted();
          });
        }
        return Promise.resolve(freshRows);
      };
      const observedRows: typeof staleRows[] = [];
      const unsubscribe = subscribeSharedSchemaRows<typeof staleRows>(
        client,
        key,
        (rows) => observedRows.push(rows),
      );
      try {
        const initial = fetchSharedSchemaRows(client, key, fetchRows);
        await started;
        const forced = fetchSharedSchemaRows(client, key, fetchRows, true);
        releaseInitial(staleRows);
        const [initialRows, forcedRows] = await Promise.all([initial, forced]);
        expect(initialRows).toEqual(freshRows);
        expect(forcedRows).toEqual(freshRows);
        expect(calls).toBe(2);
        expect(observedRows.at(-1)).toEqual(freshRows);
      } finally {
        unsubscribe();
        client.clear();
      }
    });

    test("a forced refresh follows a fetch already active in the query cache", async () => {
      const client = new QueryClient();
      const key = schemaEntityQueryKey(BASE, "entry", null);
      const staleRows = [{ id: 1, amount: 10 }];
      const freshRows = [{ id: 1, amount: 20 }];
      let releaseInitial: (rows: typeof staleRows) => void = () => {
        throw new Error("The initial request was not started.");
      };
      let markStarted: () => void = () => {};
      const started = new Promise<void>((resolve) => {
        markStarted = resolve;
      });
      let calls = 0;
      const fetchRows = (): Promise<typeof staleRows> => {
        calls++;
        if (calls === 1) {
          return new Promise((resolve) => {
            releaseInitial = resolve;
            markStarted();
          });
        }
        return Promise.resolve(freshRows);
      };
      try {
        const initial = client.fetchQuery({ queryKey: key, queryFn: fetchRows, staleTime: 0 });
        await started;
        const forced = fetchSharedSchemaRows(client, key, fetchRows, true);
        releaseInitial(staleRows);
        const [initialRows, forcedRows] = await Promise.all([initial, forced]);
        expect(initialRows).toEqual(staleRows);
        expect(forcedRows).toEqual(freshRows);
        expect(calls).toBe(2);
      } finally {
        client.clear();
      }
    });

    describe("direct-entity: table export snapshot", () => {
      test("keeps displayed rows and columns and removes blank action headings", () => {
        expect(displayedTableData(
          ["Name", "", "Forecast"],
          [["Alex", "Open", 12], ["Priya", "Open", 18]],
        )).toEqual({
          columns: ["Name", "Forecast"],
          rows: [["Alex", 12], ["Priya", 18]],
        });
      });

      describe("direct-entity: schema filters feed the chart rows", () => {
        test("stale field conditions are removed and valid filters apply to the same chart input", () => {
          const conditions: QueryCondition[] = [
            { field: "status", op: "equals", value: "paid" },
            { field: "removed_field", op: "equals", value: "stale" },
            { field: "", op: "contains", value: "" },
          ];
          const current = queryConditionsForFields(conditions, ["status", "category", "amount"]);
          expect(current).toEqual([
            { field: "status", op: "equals", value: "paid" },
            { field: "", op: "contains", value: "" },
          ]);
          const rows = [
            { status: "paid", category: "North", amount: 10 },
            { status: "draft", category: "North", amount: 20 },
            { status: "paid", category: "South", amount: 30 },
          ];
          const filtered = filterEntityPanelRows(rows, "view", "", "", current);
          expect(filtered).toEqual([
            rows[0],
            rows[2],
          ]);
          expect(aggregateChartRows(filtered, "category", "", "amount")).toEqual([
            { label: "North", value: 10 },
            { label: "South", value: 30 },
          ]);
        });
      });
    });

    test("master-filtered panels do not share rows with unfiltered panels", () => {
      const master = masterRefFor(workflowSteps, "businesses", "42")!;
      expect(schemaEntityQueryKey(BASE, "workflowSteps", master)).not.toEqual(
        schemaEntityQueryKey(BASE, "workflowSteps", null),
      );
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
