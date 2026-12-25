import { describe, expect, test } from "bun:test";
import { entityModeSwitchPatch, filterEntityPanelRows, sanitizeEntityPanelMode } from "../src/schema/entity-panel-modes";

const rows = [
  { id: 1, name: "Harbor Books", status: "open" },
  { id: 2, name: "Northwind", status: "Harbor" },
  { id: 3, name: "Harbor Books Annex", status: "closed" },
];

describe("entity panel modes", () => {
  test("mode settings accept the four panel modes and default malformed values to View", () => {
    for (const mode of ["view", "lookup", "graph", "search"] as const) {
      expect(sanitizeEntityPanelMode(mode)).toBe(mode);
    }
    expect(sanitizeEntityPanelMode("chart")).toBe("view");
    expect(sanitizeEntityPanelMode(null)).toBe("view");
  });

  test("mode switches update the current panel's display without opening another panel", () => {
    expect(entityModeSwitchPatch("view")).toEqual({ mode: "view" });
    expect(entityModeSwitchPatch("lookup")).toEqual({ mode: "lookup" });
    expect(entityModeSwitchPatch("graph")).toEqual({ mode: "graph" });
    expect(entityModeSwitchPatch("search")).toEqual({ mode: "search" });
  });

  test("Lookup searches only its selected declared field; Search searches all fields", () => {
    expect(filterEntityPanelRows(rows, "lookup", "name", "harbor", []).map((row) => row.id)).toEqual([1, 3]);
    expect(filterEntityPanelRows(rows, "lookup", "status", "harbor", []).map((row) => row.id)).toEqual([2]);
    expect(filterEntityPanelRows(rows, "search", "name", "harbor", []).map((row) => row.id)).toEqual([1, 2, 3]);
  });

  test("View and Graph retain the shared all-fields filter and query-condition pipeline", () => {
    const conditions = [{ field: "status", op: "equals" as const, value: "open" }];
    expect(filterEntityPanelRows(rows, "view", "name", "harbor", conditions).map((row) => row.id)).toEqual([1]);
    expect(filterEntityPanelRows(rows, "graph", "name", "harbor", conditions).map((row) => row.id)).toEqual([1]);
  });
});
