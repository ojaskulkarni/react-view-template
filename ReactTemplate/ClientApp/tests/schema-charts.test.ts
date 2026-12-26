// -------------------------------------------- schema: charts
// Phase 3 (Dec 24, 2026): the chart data pattern reused from
// the React Dashboard Template (groupedCounts grouped
// statistics, per-panel chart type) with dependency-free SVG
// rendering — groupedCounts, pointSeries, pie geometry, and
// chart-type resolution.

import { describe, expect, test } from "bun:test";
import {
  aggregateChartRows,
  categoryLinePoints,
  chartExportOmissionReason,
  formatAxisValue,
  groupedCounts,
  niceAxisTicks,
  pieSlices,
  pointSeries,
  resolveChartType,
  scalePoints,
  segmentsTotal,
} from "../src/schema/charts";

describe("charts: groupedCounts", () => {
  test("counts values, sorted by count desc then label asc", () => {
    expect(groupedCounts(["b", "a", "b", "c", "a", "b"])).toEqual([
      { label: "b", value: 3 },
      { label: "a", value: 2 },
      { label: "c", value: 1 },
    ]);
    expect(groupedCounts(["y", "x"])).toEqual([
      { label: "x", value: 1 },
      { label: "y", value: 1 },
    ]);
  });

  describe("charts: schema field mapping", () => {
    test("groups by category and series, sums selected measures, and counts rows by default", () => {
      const rows = [
        { category: "North", kind: "Actual", amount: 10 },
        { category: "North", kind: "Actual", amount: "5" },
        { category: "North", kind: "Forecast", amount: 20 },
        { category: "South", kind: "Actual", amount: null },
        { category: "", kind: "Forecast", amount: "invalid" },
      ];
      expect(aggregateChartRows(rows, "category", "kind", "amount")).toEqual([
        { label: "(blank)", series: "Forecast", value: 0 },
        { label: "North", series: "Actual", value: 15 },
        { label: "North", series: "Forecast", value: 20 },
        { label: "South", series: "Actual", value: 0 },
      ]);
      expect(aggregateChartRows(rows, "category", "kind")).toEqual([
        { label: "(blank)", series: "Forecast", value: 1 },
        { label: "North", series: "Actual", value: 2 },
        { label: "North", series: "Forecast", value: 1 },
        { label: "South", series: "Actual", value: 1 },
      ]);
    });

    test("category line points retain category and series identity", () => {
      expect(categoryLinePoints([
        { label: "North", series: "Actual", value: 15 },
        { label: "North", series: "Forecast", value: 20 },
        { label: "South", series: "Actual", value: 3 },
      ])).toEqual([
        { x: 0, y: 15, label: "North", series: "Actual" },
        { x: 0, y: 20, label: "North", series: "Forecast" },
        { x: 1, y: 3, label: "South", series: "Actual" },
      ]);
    });
  });

  test("blank and missing values group under (blank)", () => {
    expect(groupedCounts(["a", null, " ", undefined, "a"])).toEqual([
      { label: "(blank)", value: 3 },
      { label: "a", value: 2 },
    ]);
    expect(groupedCounts([])).toEqual([]);
  });
});

describe("charts: pointSeries", () => {
  const rows = [
    { balance: "10", apr: 5 },
    { balance: 20, apr: "7.5" },
    { balance: "soon", apr: 3 },
    { balance: 30 },
    { apr: 1, balance: null },
  ];

  test("keeps only rows where both fields are finite numbers", () => {
    expect(pointSeries(rows, "balance", "apr")).toEqual([
      { x: 10, y: 5 },
      { x: 20, y: 7.5 },
    ]);
  });

  test("an empty row set gives an empty series", () => {
    expect(pointSeries([], "a", "b")).toEqual([]);
  });
});

describe("charts: resolveChartType", () => {
  test("the panel config's type wins when available", () => {
    expect(resolveChartType({ chartType: "pie" }, ["bar", "pie"])).toBe("pie");
    expect(resolveChartType({ chartType: "point" }, ["bar", "point"])).toBe("point");
  });

  test("an unavailable or unknown config type falls back to the first available", () => {
    expect(resolveChartType({ chartType: "point" }, ["bar", "pie"])).toBe("bar");
    expect(resolveChartType({ chartType: "radar" }, ["pie"])).toBe("pie");
    expect(resolveChartType(null, ["line"])).toBe("line");
    expect(resolveChartType(undefined, [])).toBe("bar");
  });
});

describe("charts: geometry helpers", () => {
  test("pieSlices divide the circle by share", () => {
    const slices = pieSlices([
      { label: "a", value: 1 },
      { label: "b", value: 3 },
    ]);
    expect(segmentsTotal([{ label: "a", value: 1 }, { label: "b", value: 3 }])).toBe(4);
    expect(slices[0]).toMatchObject({ fraction: 0.25, startAngle: 0, endAngle: 90 });
    expect(slices[1]).toMatchObject({ fraction: 0.75, startAngle: 90, endAngle: 360 });
    expect(pieSlices([])).toEqual([]);
    expect(pieSlices([
      { label: "positive", value: 10 },
      { label: "negative", value: -2 },
    ])).toEqual([]);
  });

  test("chart reports omit mappings they cannot represent", () => {
    expect(chartExportOmissionReason("point", false, [])).not.toBeNull();
    expect(chartExportOmissionReason("line", true, [{ label: "a", value: 1 }])).not.toBeNull();
    expect(chartExportOmissionReason("pie", false, [{ label: "a", value: -1 }])).not.toBeNull();
    expect(chartExportOmissionReason("pie", false, [{ label: "a", value: 1 }])).toBeNull();
    expect(chartExportOmissionReason("bar", false, [{ label: "a", value: -1 }])).not.toBeNull();
  });

  test("scalePoints maps into the box with y flipped and centers degenerate ranges", () => {
    const scaled = scalePoints(
      [
        { x: 0, y: 0 },
        { x: 10, y: 10 },
      ],
      100,
      100,
      0,
    );
    expect(scaled).toEqual([
      { cx: 0, cy: 100 },
      { cx: 100, cy: 0 },
    ]);
    const single = scalePoints([{ x: 5, y: 5 }], 100, 80, 10);
    expect(single).toEqual([{ cx: 50, cy: 40 }]);
    expect(scalePoints([], 100, 100)).toEqual([]);
  });
});

describe("charts: niceAxisTicks", () => {
  test("snaps the domain outward to round steps", () => {
    expect(niceAxisTicks(0, 170, 4)).toEqual({ ticks: [0, 50, 100, 150, 200], min: 0, max: 200, step: 50 });
    expect(niceAxisTicks(0, 4472, 4)).toEqual({
      ticks: [0, 2000, 4000, 6000],
      min: 0,
      max: 6000,
      step: 2000,
    });
  });

  test("fractional ranges get fractional steps", () => {
    expect(niceAxisTicks(5, 7.5, 4)).toEqual({ ticks: [5, 6, 7, 8], min: 5, max: 8, step: 1 });
    expect(niceAxisTicks(10, 20, 4).ticks).toEqual([10, 12.5, 15, 17.5, 20]);
  });

  test("negative values keep their sign on the scale", () => {
    expect(niceAxisTicks(-50, 100, 4)).toEqual({ ticks: [-50, 0, 50, 100], min: -50, max: 100, step: 50 });
  });

  test("degenerate ranges widen instead of dividing by zero", () => {
    const flat = niceAxisTicks(3, 3, 4);
    expect(flat.min).toBeLessThan(3);
    expect(flat.max).toBeGreaterThan(3);
    expect(flat.ticks).toContain(3);
    const zero = niceAxisTicks(0, 0, 4);
    expect(zero.ticks).toContain(0);
    expect(zero.max).toBeGreaterThan(zero.min);
  });
});

describe("charts: formatAxisValue", () => {
  test("integers group their thousands", () => {
    expect(formatAxisValue(2000, 2000)).toBe("2,000");
    expect(formatAxisValue(6000, 2000)).toBe("6,000");
    expect(formatAxisValue(0, 50)).toBe("0");
    expect(formatAxisValue(-50, 50)).toBe("-50");
  });

  test("fractional steps keep exactly the decimals the step needs", () => {
    expect(formatAxisValue(12.5, 2.5)).toBe("12.5");
    expect(formatAxisValue(0.25, 0.25)).toBe("0.25");
    expect(formatAxisValue(10, 2.5)).toBe("10.0");
  });
});
