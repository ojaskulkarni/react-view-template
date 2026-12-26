// ---------------------------------- panel list filters
// PanelHost 0.7.0 (Dec 25, 2026): the Dashboard Template's
// toolbar QUERY option, integrated as the standard, plus the
// Back placement change. Pinned here:
//
//   - query-conditions.ts — the PORTED dashboard rules
//     (library/src/helpers.ts applyQueryConditions): the
//     operator semantics, the active-condition rule, AND
//     combination, case-insensitivity, a missing field reads
//     as blank, and the editor's pure list edits (patch /
//     add-with-cap / remove / rendered rows).
//   - the toolbar pipeline (applyPanelQuery): the text
//     filter and the conditions combine with AND, so a
//     panel's list and chart derive from one filtered set.
//   - filterRowsByMonth (chart-panels-core): the dashboard's
//     chart→list group filter over the monthly chart spec —
//     the spec's bucketing rule decides membership.
//   - panelHeaderBackApplies (engine): Back is a PANEL-level
//     control — it applies to a docked (grid) group in EVERY
//     layout mode (the rule takes no mode at all) and never
//     to a floating or popout group.
//   - the placement's structural half: the binding renders
//     the header Back through that rule (no mode gate), and
//     the launcher no longer carries a Back at all — one
//     Back, on the panel.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  MAX_QUERY_CONDITIONS,
  QUERY_CONDITION_OPS,
  activeQueryConditions,
  addQueryCondition,
  applyPanelQuery,
  applyQueryConditions,
  emptyQueryCondition,
  filterRowsByText,
  patchQueryCondition,
  queryConditionRows,
  queryConditionTakesValue,
  queryConditionsApplied,
  removeQueryCondition,
  type QueryCondition,
} from "../src/schema/query-conditions";
import {
  LEDGER_CHART_SPEC,
  filterRowsByMonth,
  type ChartRow,
} from "../src/schema/chart-panels-core";
import { panelHeaderBackApplies } from "../src/panels/engine";

// ------------------------------------------------ conditions

const rows: Record<string, unknown>[] = [
  { id: 1, item: "Rent", status: "paid", forecast: 700 },
  { id: 2, item: "Groceries", status: "planned", forecast: 150 },
  { id: 3, item: "Rent deposit", status: "paid", forecast: 0 },
  { id: 4, item: "", status: "draft", forecast: null },
];
const ids = (rs: readonly Record<string, unknown>[]) => rs.map((r) => r.id);
const cond = (field: string, op: QueryCondition["op"], value = ""): QueryCondition => ({
  field,
  op,
  value,
});

describe("applyQueryConditions — the ported dashboard rules", () => {
  test("contains is a case-insensitive substring over the field's text", () => {
    expect(ids(applyQueryConditions(rows, [cond("status", "contains", "PAI")]))).toEqual([1, 3]);
    expect(ids(applyQueryConditions(rows, [cond("item", "contains", "rent")]))).toEqual([1, 3]);
  });

  test("equals compares the whole field text, case-insensitively", () => {
    expect(ids(applyQueryConditions(rows, [cond("status", "equals", "Paid")]))).toEqual([1, 3]);
    expect(ids(applyQueryConditions(rows, [cond("status", "equals", "pai")]))).toEqual([]);
  });

  test("starts is a prefix match", () => {
    expect(ids(applyQueryConditions(rows, [cond("item", "starts", "rent")]))).toEqual([1, 3]);
    expect(ids(applyQueryConditions(rows, [cond("item", "starts", "ent")]))).toEqual([]);
  });

  test("notcontains keeps the rows the needle misses", () => {
    expect(ids(applyQueryConditions(rows, [cond("status", "notcontains", "paid")]))).toEqual([2, 4]);
  });

  test("empty / notempty read null and missing fields as blank", () => {
    expect(ids(applyQueryConditions(rows, [cond("item", "empty")]))).toEqual([4]);
    expect(ids(applyQueryConditions(rows, [cond("forecast", "empty")]))).toEqual([4]);
    expect(ids(applyQueryConditions(rows, [cond("notes", "empty")]))).toEqual([1, 2, 3, 4]);
    expect(ids(applyQueryConditions(rows, [cond("notes", "notempty")]))).toEqual([]);
    expect(ids(applyQueryConditions(rows, [cond("status", "notempty")]))).toEqual([1, 2, 3, 4]);
  });

  test("non-string values compare by their text form", () => {
    expect(ids(applyQueryConditions(rows, [cond("forecast", "contains", "70")]))).toEqual([1]);
    expect(ids(applyQueryConditions(rows, [cond("forecast", "equals", "0")]))).toEqual([3]);
  });

  test("conditions combine with AND", () => {
    expect(
      ids(applyQueryConditions(rows, [cond("status", "equals", "paid"), cond("item", "contains", "deposit")])),
    ).toEqual([3]);
    expect(
      ids(applyQueryConditions(rows, [cond("status", "equals", "paid"), cond("status", "equals", "draft")])),
    ).toEqual([]);
  });

  test("half-built conditions filter nothing (the dashboard's active rule)", () => {
    // No field picked.
    expect(ids(applyQueryConditions(rows, [cond("", "contains", "paid")]))).toEqual([1, 2, 3, 4]);
    // A field with no value yet, for a value-taking operator.
    expect(ids(applyQueryConditions(rows, [cond("status", "contains", "  ")]))).toEqual([1, 2, 3, 4]);
    // An empty set.
    expect(ids(applyQueryConditions(rows, []))).toEqual([1, 2, 3, 4]);
  });

  test("inputs are not mutated", () => {
    const before = [...rows];
    applyQueryConditions(rows, [cond("status", "equals", "paid")]);
    expect(rows).toEqual(before);
  });
});

describe("the active-condition rule and the operator table", () => {
  test("activeQueryConditions keeps only conditions that can filter", () => {
    const set = [
      cond("status", "equals", "paid"),
      cond("", "contains", "x"),
      cond("item", "contains", ""),
      cond("item", "empty"),
    ];
    expect(activeQueryConditions(set)).toEqual([set[0], set[3]]);
    expect(queryConditionsApplied(set)).toBe(true);
    expect(queryConditionsApplied([])).toBe(false);
    expect(queryConditionsApplied([cond("", "contains", "x")])).toBe(false);
  });

  test("the operator vocabulary is the dashboard's, labels included", () => {
    expect(QUERY_CONDITION_OPS.map((o) => o.value)).toEqual([
      "contains",
      "equals",
      "starts",
      "notcontains",
      "empty",
      "notempty",
    ]);
    expect(QUERY_CONDITION_OPS.map((o) => o.label)).toEqual([
      "contains",
      "is exactly",
      "starts with",
      "does not contain",
      "is empty",
      "is not empty",
    ]);
    expect(queryConditionTakesValue("empty")).toBe(false);
    expect(queryConditionTakesValue("notempty")).toBe(false);
    expect(queryConditionTakesValue("contains")).toBe(true);
  });
});

describe("the editor's pure list edits", () => {
  test("patch replaces one row and leaves the rest", () => {
    const set = [cond("status", "contains", "pa"), cond("item", "starts", "r")];
    const next = patchQueryCondition(set, 1, { value: "re" });
    expect(next[1]).toEqual({ field: "item", op: "starts", value: "re" });
    expect(next[0]).toBe(set[0]);
    expect(patchQueryCondition(set, 9, { value: "x" })).toEqual(set);
  });

  test("add appends a fresh row and stops at the cap", () => {
    expect(addQueryCondition([])).toEqual([emptyQueryCondition()]);
    const full = Array.from({ length: MAX_QUERY_CONDITIONS }, () => cond("status", "empty"));
    expect(addQueryCondition(full)).toHaveLength(MAX_QUERY_CONDITIONS);
  });

  test("remove drops one row; the rendered rows always show a row to build on", () => {
    const set = [cond("status", "empty"), cond("item", "empty")];
    expect(removeQueryCondition(set, 0)).toEqual([set[1]]);
    expect(queryConditionRows([])).toEqual([emptyQueryCondition()]);
    expect(queryConditionRows(set)).toEqual(set);
  });
});

// ------------------------------------------------ the pipeline

describe("the toolbar pipeline (text filter + conditions)", () => {
  test("filterRowsByText matches ANY field, numbers included", () => {
    expect(ids(filterRowsByText(rows, "draft"))).toEqual([4]);
    expect(ids(filterRowsByText(rows, "700"))).toEqual([1]);
    expect(ids(filterRowsByText(rows, "  "))).toEqual([1, 2, 3, 4]);
    expect(ids(filterRowsByText(rows, "zzz"))).toEqual([]);
  });

  test("applyPanelQuery ANDs the text filter with the conditions", () => {
    // Text alone would keep both Rent rows; the condition narrows to one.
    expect(ids(applyPanelQuery(rows, "rent", [cond("forecast", "equals", "0")]))).toEqual([3]);
    expect(ids(applyPanelQuery(rows, "", [cond("status", "equals", "paid")]))).toEqual([1, 3]);
    expect(ids(applyPanelQuery(rows, "rent", []))).toEqual([1, 3]);
  });
});

// ------------------------------------------------ month groups

describe("filterRowsByMonth — the chart→list group filter", () => {
  const chartRows: ChartRow[] = [
    { entry_date: "2026-11-03", forecast: 10, adjustment: 0 },
    { entry_date: "2026-12-01", forecast: 20, adjustment: 0 },
    { entry_date: "2026-12-20", forecast: 30, adjustment: 0 },
    { entry_date: "", forecast: 40, adjustment: 0 },
  ];

  test("a month keeps exactly its bucketed rows (the spec's bucketing rule)", () => {
    expect(filterRowsByMonth(chartRows, LEDGER_CHART_SPEC, "2026-12")).toHaveLength(2);
    expect(filterRowsByMonth(chartRows, LEDGER_CHART_SPEC, "2026-11")).toHaveLength(1);
    expect(filterRowsByMonth(chartRows, LEDGER_CHART_SPEC, "2027-01")).toHaveLength(0);
  });

  test("a blank month keeps every row", () => {
    expect(filterRowsByMonth(chartRows, LEDGER_CHART_SPEC, "")).toHaveLength(4);
  });
});

// ------------------------------------------------ the Back rule

describe("panelHeaderBackApplies — Back lives on the panel", () => {
  test("a docked (grid) group carries Back", () => {
    expect(panelHeaderBackApplies("grid")).toBe(true);
  });

  test("floating and popout groups never carry it (no history seat)", () => {
    expect(panelHeaderBackApplies("floating")).toBe(false);
    expect(panelHeaderBackApplies("popout")).toBe(false);
    expect(panelHeaderBackApplies("")).toBe(false);
  });

  test("the rule takes no layout mode — placement is mode-independent by construction", () => {
    expect(panelHeaderBackApplies.length).toBe(1);
    // Every mode's docked groups share the one rule:
    for (const mode of ["tabbed", "docked", "stacked", "overlay", "single"] as const) {
      void mode;
      expect(panelHeaderBackApplies("grid")).toBe(true);
    }
  });
});

describe("the Back placement, structurally", () => {
  const bindingSrc = readFileSync(new URL("../src/panels/binding.tsx", import.meta.url), "utf8");
  const launcherSrc = readFileSync(new URL("../src/panels/Launcher.tsx", import.meta.url), "utf8");

  test("the binding renders the header Back through the placement rule, with no mode gate", () => {
    expect(bindingSrc).toContain("panelHeaderActionsFor({");
    expect(bindingSrc).toContain("hasBackTarget: Boolean(backTargetId)");
    expect(bindingSrc).not.toContain("singleMode");
  });

  test("the launcher carries no Back anymore — one Back, on the panel", () => {
    expect(launcherSrc).not.toContain("← Back");
    expect(launcherSrc).not.toContain("selectBackTarget");
    expect(launcherSrc).not.toContain("panelHistoryNavigated");
    expect(launcherSrc).not.toContain("goBack");
  });
});
