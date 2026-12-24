// Agent contract tests (Dec 24, 2026): the declared contract is
// the agent interface's whole documentation, so its shape is
// pinned here — every collection in AppData is declared, field
// metadata is complete and honest, and every operation an agent
// may call carries a purpose and a worked example. The honesty
// rules matter most: the contract declares only what the source
// layer can do (INTEGRATION.md §4.2), never more.

import { describe, expect, test } from "bun:test";
import { AGENT_CONTRACT, collectionContract, operationContract } from "../src/agent/contract";

describe("agent contract — shape", () => {
  test("declares every AppData collection exactly once", () => {
    const names = AGENT_CONTRACT.collections.map((c) => c.collection);
    expect(names).toEqual([
      "businesses",
      "contacts",
      "users",
      "periods",
      "workflowSteps",
      "messages",
      "attachments",
      "businessContacts",
      "workflowHistory",
    ]);
    expect(new Set(names).size).toBe(names.length);
  });

  test("carries the call shape, the result shape, and the standing rules", () => {
    expect(AGENT_CONTRACT.version).toBe(1);
    expect(AGENT_CONTRACT.callShape).toContain("collection");
    expect(AGENT_CONTRACT.resultShape).toContain("succeeded");
    expect(AGENT_CONTRACT.rules.length).toBeGreaterThanOrEqual(5);
    expect(AGENT_CONTRACT.rules.join(" ")).toContain("admin");
    expect(AGENT_CONTRACT.rules.join(" ")).toContain("needsScheduling");
  });

  test("every field declaration is complete: known type, enum values where enum", () => {
    for (const collection of AGENT_CONTRACT.collections) {
      expect(collection.fields.length).toBeGreaterThan(0);
      for (const field of collection.fields) {
        expect(["number", "string", "boolean", "enum", "date", "timestamp", "file"]).toContain(field.type);
        expect(field.label.length).toBeGreaterThan(0);
        if (field.type === "enum") expect(field.values?.length ?? 0).toBeGreaterThan(0);
      }
    }
  });

  test("ids are never writable, on any collection that has one", () => {
    for (const collection of AGENT_CONTRACT.collections) {
      const id = collection.fields.find((f) => f.name === "id");
      if (id) expect(id.writable).toBe(false);
    }
  });

  test("every declared operation has a purpose, declared input fields, and a worked example", () => {
    for (const collection of AGENT_CONTRACT.collections) {
      for (const operation of collection.operations) {
        expect(operation.purpose.length).toBeGreaterThan(10);
        // The example call is for THIS collection and operation.
        expect(operation.example.call.collection).toBe(collection.collection);
        expect(operation.example.call.operation).toBe(operation.operation);
        // The example result has the summary shape the bridge returns.
        const counts = operation.example.result.counts as { requested: number; succeeded: number; refused: number };
        expect(counts.succeeded + counts.refused).toBe(counts.requested);
        expect(Array.isArray(operation.example.result.succeeded)).toBe(true);
        expect(Array.isArray(operation.example.result.refused)).toBe(true);
        // Input fields are real fields of the collection.
        const fieldNames = collection.fields.map((f) => f.name);
        for (const input of operation.inputFields) expect(fieldNames).toContain(input);
      }
    }
  });
});

describe("agent contract — honesty about the source layer", () => {
  test("delete and bulkDelete are declared only where the source layer has a delete: attachments", () => {
    for (const collection of AGENT_CONTRACT.collections) {
      const ops = collection.operations.map((o) => o.operation);
      if (collection.collection === "attachments") {
        expect(ops).toContain("delete");
        expect(ops).toContain("bulkDelete");
      } else {
        expect(ops).not.toContain("delete");
        expect(ops).not.toContain("bulkDelete");
      }
    }
  });

  test("add is declared only where the source layer has an add", () => {
    for (const name of ["users", "periods", "workflowSteps"] as const) {
      expect(operationContract(name, "add")).toBeUndefined();
    }
    for (const name of ["businesses", "contacts", "messages", "attachments"] as const) {
      expect(operationContract(name, "add")).toBeDefined();
    }
  });

  test("modify is declared for every saveable collection, and not for attachments (no save)", () => {
    for (const name of ["businesses", "contacts", "users", "periods", "workflowSteps", "messages"] as const) {
      expect(operationContract(name, "modify")).toBeDefined();
      expect(operationContract(name, "bulkModify")).toBeDefined();
    }
    expect(operationContract("attachments", "modify")).toBeUndefined();
  });

  test("the join and history collections are discovery-only", () => {
    expect(collectionContract("businessContacts")?.operations).toEqual([]);
    expect(collectionContract("workflowHistory")?.operations).toEqual([]);
  });

  test("lookup helpers answer for unknown names without throwing", () => {
    expect(collectionContract("nope")).toBeUndefined();
    expect(operationContract("contacts", "delete")).toBeUndefined();
    expect(operationContract("nope", "lookup")).toBeUndefined();
  });
});
