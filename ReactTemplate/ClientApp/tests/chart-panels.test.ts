// --------------------------------------- chart panels (core)
// The schema chart panels' aggregation (Dec 24, 2026): monthly
// sums over the schema entities' rows — the Ledger Chart
// (entry forecast + adjustment by entry_date month) and the
// Monthly Expenses chart (paymentRecord amount by paid month,
// entry_date fallback). Chronological order, dateless rows
// skipped, the complete set consumed — including a 2,500-row
// case (the standing no-record-cap rule, at the aggregation
// level; the queue-level load case lives in
// refresh-queue-load.test.ts).

import { describe, expect, test } from "bun:test";
import {
  EXPENSE_CHART_SPEC,
  LEDGER_CHART_SPEC,
  chartValueFieldOptions,
  DEFAULT_CHART_VALUE_FIELD,
  filterChartRows,
  monthKeyOf,
  monthlySumSegments,
  numericValue,
} from "../src/schema/chart-panels-core";

describe("monthKeyOf", () => {
  test("ISO dates and datetimes bucket by their year-month", () => {
    expect(monthKeyOf("2026-12-05")).toBe("2026-12");
    expect(monthKeyOf("2027-01-15T08:30:00Z")).toBe("2027-01");
  });

  test("blank, free text, and missing values belong to no month", () => {
    expect(monthKeyOf("")).toBeNull();
    expect(monthKeyOf(null)).toBeNull();
    expect(monthKeyOf(undefined)).toBeNull();
    expect(monthKeyOf("someday")).toBeNull();
  });
});

describe("numericValue", () => {
  test("numbers pass, numeric strings coerce, the rest counts as 0", () => {
    expect(numericValue(12.5)).toBe(12.5);
    expect(numericValue("7.25")).toBe(7.25);
    expect(numericValue("")).toBe(0);
    expect(numericValue(null)).toBe(0);
    expect(numericValue("abc")).toBe(0);
  });
});

describe("monthlySumSegments — Ledger Chart", () => {
  const rows = [
    { entry_date: "2026-12-03", forecast: 100, adjustment: 20 },
    { entry_date: "2026-12-20", forecast: "50", adjustment: null },
    { entry_date: "2026-11-01", forecast: 200, adjustment: -50 },
    { entry_date: "", forecast: 999, adjustment: 999 },
    { entry_date: "2027-01-02", forecast: 10, adjustment: 0 },
  ];

  test("sums forecast + adjustment per month, in chronological order", () => {
    expect(monthlySumSegments(rows, LEDGER_CHART_SPEC)).toEqual([
      { label: "2026-11", value: 150 },
      { label: "2026-12", value: 170 },
      { label: "2027-01", value: 10 },
    ]);
  });

  test("a selected schema field replaces the default amount aggregation", () => {
    expect(monthlySumSegments(rows, { ...LEDGER_CHART_SPEC, valueFields: ["forecast"] })).toEqual([
      { label: "2026-11", value: 200 },
      { label: "2026-12", value: 150 },
      { label: "2027-01", value: 10 },
    ]);
  });

  test("rows with no usable date are skipped, never bucketed", () => {
    const total = monthlySumSegments(rows, LEDGER_CHART_SPEC).reduce((s, x) => s + x.value, 0);
    expect(total).toBe(330);
  });
});

describe("chart value-field options", () => {
  test("keeps the default metric and discovers numeric schema fields dynamically", () => {
    const options = chartValueFieldOptions(LEDGER_CHART_SPEC, [
      { name: "forecast", type: "numeric", required: true },
      { name: "adjustment", type: "numeric", required: true },
      { name: "sort_order", type: "integer", required: true },
      { name: "status", type: "text", required: true },
    ]);
    expect(options).toEqual([
      {
        value: DEFAULT_CHART_VALUE_FIELD,
        label: "Amount (Forecast + Adjustment)",
        valueFields: ["forecast", "adjustment"],
      },
      { value: "forecast", label: "Forecast", valueFields: ["forecast"] },
      { value: "adjustment", label: "Adjustment", valueFields: ["adjustment"] },
      { value: "sort_order", label: "Sort Order", valueFields: ["sort_order"] },
    ]);
  });
});

describe("monthlySumSegments — Monthly Expenses", () => {
  test("sums amount by paid month, falling back to entry_date when unpaid", () => {
    const rows = [
      { paid_date: "2026-12-27", entry_date: "2026-12-20", amount: 143 },
      { paid_date: "", entry_date: "2026-12-22", amount: 60 },
      { paid_date: "2027-01-04", entry_date: "2026-12-28", amount: 265 },
      { paid_date: null, entry_date: null, amount: 1000 },
    ];
    expect(monthlySumSegments(rows, EXPENSE_CHART_SPEC)).toEqual([
      { label: "2026-12", value: 203 },
      { label: "2027-01", value: 265 },
    ]);
  });
});

describe("filterChartRows", () => {
  const rows = [
    { item: "Rent", account_id: "logic-soft", forecast: 750 },
    { item: "Amex Green", account_id: "amex", forecast: 900 },
    { item: "Rent deposit", account_id: "other", forecast: 100 },
  ];

  test("a blank filter keeps every row", () => {
    expect(filterChartRows(rows, "  ")).toHaveLength(3);
  });

  test("matching is case-insensitive across all fields", () => {
    expect(filterChartRows(rows, "rent")).toHaveLength(2);
    expect(filterChartRows(rows, "AMEX")).toHaveLength(1);
    expect(filterChartRows(rows, "900")).toHaveLength(1);
    expect(filterChartRows(rows, "nothing-matches")).toHaveLength(0);
  });
});

describe("the no-cap aggregation case", () => {
  test("2,500 rows aggregate completely and correctly", () => {
    const rows = Array.from({ length: 2500 }, (_, i) => ({
      entry_date: `2026-${String((i % 12) + 1).padStart(2, "0")}-15`,
      forecast: 2,
      adjustment: 1,
    }));
    const segments = monthlySumSegments(rows, LEDGER_CHART_SPEC);
    expect(segments).toHaveLength(12);
    // 2,500 rows × (2 + 1) total, distributed across the months.
    expect(segments.reduce((s, x) => s + x.value, 0)).toBe(7500);
    // Months stay chronological at scale.
    const labels = segments.map((s) => s.label);
    expect(labels).toEqual([...labels].sort());
  });
});
