// --------------------------------------- chart view (SVG)
// The chart renderer's axes and legend (Dec 25, 2026): bar /
// line / point draw a real X axis (line + category or numeric
// tick labels) and Y axis (line + gridlines + the nice
// round-number tick scale), and the legend lists the segments
// for every type that carries them. The first cut drew bars
// and dots with no scale at all — point charts floated
// unlabeled (the user's live screenshots, Dec 25, 2026).
// Server-rendered markup of the real ChartView, the
// ask-voice.test.tsx pattern.

import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChartView } from "../src/schema/chart-view";
import type { ChartSegment, ChartType, ChartPoint } from "../src/schema/charts";

// The Ledger Chart's live shape (the user's screenshot):
// monthly sums in the thousands.
const ledgerSegments: ChartSegment[] = [
  { label: "2001-01", value: 4472 },
  { label: "2001-02", value: 4012 },
  { label: "2001-12", value: 4441.45 },
];

// Monthly segments in the hundreds, for the line/point cases.
const monthlySegments: ChartSegment[] = [
  { label: "2026-11", value: 150 },
  { label: "2026-12", value: 170 },
  { label: "2027-01", value: 10 },
];
const monthlyPoints = monthlySegments.map((s, i) => ({ x: i, y: s.value }));

function render(props: {
  type: ChartType;
  segments?: readonly ChartSegment[];
  points?: readonly ChartPoint[];
  title?: string;
}): string {
  return renderToStaticMarkup(createElement(ChartView, props));
}

describe("chart view: bar axes and legend", () => {
  const markup = render({ type: "bar", segments: ledgerSegments, title: "Ledger Chart" });

  test("the y axis carries the nice round-number tick scale", () => {
    expect(markup).toContain("chart-y-axis");
    // 0..4,472 snaps to 0 / 2,000 / 4,000 / 6,000.
    expect(markup).toContain(">0</text>");
    expect(markup).toContain(">2,000</text>");
    expect(markup).toContain(">4,000</text>");
    expect(markup).toContain(">6,000</text>");
  });

  test("the x axis labels the categories", () => {
    expect(markup).toContain("chart-x-label");
    expect(markup).toContain("2001-01");
    expect(markup).toContain("2001-12");
  });

  test("the legend lists every segment with its value", () => {
    expect(markup).toContain("chart-legend");
    expect(markup).toContain("2001-01: 4472");
    expect(markup).toContain("2001-12: 4441.45");
  });
});

describe("chart view: multiple mapped series", () => {
  const mapped = [
    { label: "North", series: "Actual", value: 15 },
    { label: "North", series: "Forecast", value: 20 },
    { label: "South", series: "Actual", value: 3 },
    { label: "South", series: "Forecast", value: 8 },
  ];

  test("bar and line charts render separate series and one legend item per series", () => {
    const bars = render({ type: "bar", segments: mapped });
    expect(bars.match(/<rect/g)?.length).toBe(4);
    expect(bars).toContain("Actual: 18");
    expect(bars).toContain("Forecast: 28");

    const points = mapped.map((segment, index) => ({
      x: index < 2 ? 0 : 1,
      y: segment.value,
      label: segment.label,
      series: segment.series,
    }));
    const line = render({ type: "line", segments: mapped, points });
    expect(line.match(/<polyline/g)?.length).toBe(2);
    expect(line).toContain("Actual: 18");
    expect(line).toContain("Forecast: 28");
  });

  test("pie slices distinguish category-series pairs in its legend", () => {
    const markup = render({ type: "pie", segments: mapped });
    expect(markup).toContain("North — Actual: 15");
    expect(markup).toContain("North — Forecast: 20");
  });

  test("pie charts with negative values show a clear explanation instead of invalid slices", () => {
    const markup = render({
      type: "pie",
      segments: [
        { label: "Income", value: 10 },
        { label: "Expense", value: -2 },
      ],
    });
    expect(markup).toContain("Pie charts cannot display negative values. Choose bar, line, or point.");
    expect(markup).not.toContain("<path");
  });
});

describe("chart view: line axes and legend", () => {
  const markup = render({
    type: "line",
    segments: monthlySegments,
    points: monthlyPoints,
    title: "Ledger Chart",
  });

  test("the y axis carries a tick scale (0..170 → 0/50/100/150/200)", () => {
    expect(markup).toContain("chart-y-axis");
    expect(markup).toContain(">50</text>");
    expect(markup).toContain(">200</text>");
  });

  test("the x axis labels the segment categories", () => {
    expect(markup).toContain("chart-x-label");
    expect(markup).toContain("2026-11");
    expect(markup).toContain("2027-01");
  });

  test("the line itself and the legend both render", () => {
    expect(markup).toContain("<polyline");
    expect(markup).toContain("chart-legend");
    expect(markup).toContain("2026-12: 170");
  });
});

describe("chart view: point axes and legend", () => {
  test("segment points get axes, category labels, per-segment colors, and the legend", () => {
    const markup = render({
      type: "point",
      segments: monthlySegments,
      points: monthlyPoints,
      title: "Ledger Chart",
    });
    expect(markup).toContain("chart-y-axis");
    expect(markup).toContain(">200</text>");
    expect(markup).toContain("chart-x-label");
    expect(markup).toContain("2026-12");
    // Points take their segment's palette color (segment 2 is
    // the palette's third entry), matching the legend swatches.
    expect(markup).toContain('fill="#e15759"');
    expect(markup).toContain("chart-legend");
    expect(markup).toContain("2027-01: 10");
  });

  test("a points-only scatter gets numeric scales on BOTH axes and no category legend", () => {
    const markup = render({
      type: "point",
      points: [
        { x: 10, y: 5 },
        { x: 20, y: 7.5 },
      ],
      title: "Scatter",
    });
    // Y scale 5..7.5 → ticks 5/6/7/8; X scale 10..20 → 2.5 steps.
    expect(markup).toContain(">8</text>");
    expect(markup).toContain(">12.5</text>");
    expect(markup).toContain(">17.5</text>");
    expect(markup).not.toContain("chart-legend");
  });
});

describe("chart view: pie keeps its legend and grows no axes", () => {
  test("legend lists the slices; no axis groups render", () => {
    const markup = render({ type: "pie", segments: monthlySegments, title: "Share" });
    expect(markup).toContain("chart-legend");
    expect(markup).toContain("2026-11: 150");
    expect(markup).not.toContain("chart-y-axis");
  });
});
