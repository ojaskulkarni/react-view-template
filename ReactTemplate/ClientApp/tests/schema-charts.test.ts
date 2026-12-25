// -------------------------------------------- schema: charts
// Phase 3 (Dec 24, 2026): the chart data pattern reused from
// the React Dashboard Template (groupedCounts grouped
// statistics, per-panel chart type) with dependency-free SVG
// rendering — groupedCounts, pointSeries, pie geometry, and
// chart-type resolution.

import { describe, expect, test } from "bun:test";
import {
  groupedCounts,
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
