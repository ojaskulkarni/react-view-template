// -------------------------------------------------- chart view
// The dependency-free SVG chart renderer (Dec 24, 2026,
// Phase 3): bar / line / point / pie from the segments and
// points charts.ts shapes. This is the rendering half of the
// Dashboard chart reuse: the Dashboard Template's chart views
// are Recharts-based and RVT may NOT add dependencies — the
// DATA pattern (groupedCounts grouped statistics, list↔chart
// toggle, per-panel chart type in panel config) is reused, and
// the rendering is the shell's own dependency-free SVG (the
// PayLedger chart habit). All math lives in charts.ts; this
// component only draws.
//
// Axes (Dec 25, 2026): bar / line / point draw a real X axis
// (axis line + category or numeric tick labels) and Y axis
// (axis line + gridlines + the nice round-number scale from
// charts.ts niceAxisTicks) — the first cut drew bars and dots
// with no scale at all, so point charts floated unlabeled.
// The legend lists categories for single-series charts and
// series totals for mapped multi-series charts; a points-only
// scatter has no categories to list.

import type { ReactElement } from "react";
import {
  formatAxisValue,
  niceAxisTicks,
  pieSlices,
  segmentsTotal,
  type AxisTicks,
  type ChartPoint,
  type ChartSegment,
  type ChartType,
} from "./charts";

const WIDTH = 320;
const HEIGHT = 180;
const PALETTE = ["#4e79a7", "#f28e2b", "#e15759", "#76b7b2", "#59a14f", "#edc948", "#af7aa1", "#ff9da7"];

// Plot geometry: the margins reserve room for the y tick
// labels (left), the bar value labels (top), and the x tick /
// category labels (bottom). Everything chart-shaped draws
// inside the plot box; axes and labels live in the margins.
const AXIS_LEFT = 44;
const AXIS_RIGHT = 8;
const AXIS_TOP = 14;
const AXIS_BOTTOM = 18;
const PLOT_W = WIDTH - AXIS_LEFT - AXIS_RIGHT;
const PLOT_H = HEIGHT - AXIS_TOP - AXIS_BOTTOM;
const PLOT_BOTTOM = AXIS_TOP + PLOT_H;

const AXIS_LINE = "#b6bcc4";
const GRID_LINE = "#e6e9ec";
const TICK_FILL = "#666";

function colorAt(index: number): string {
  return PALETTE[index % PALETTE.length]!;
}

function polar(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

/** Map a value to its SVG y under an axis scale (SVG y grows
 * downward, so the axis max sits at the plot top). */
function yFor(axis: AxisTicks, value: number): number {
  return PLOT_BOTTOM - ((value - axis.min) / (axis.max - axis.min)) * PLOT_H;
}

/** The y axis: a light gridline and a right-aligned tick label
 * at every tick, plus the axis line itself. */
function YAxis(props: { axis: AxisTicks }): ReactElement {
  return (
    <g className="chart-y-axis">
      {props.axis.ticks.map((tick) => {
        const y = yFor(props.axis, tick);
        return (
          <g key={tick}>
            <line x1={AXIS_LEFT} y1={y} x2={WIDTH - AXIS_RIGHT} y2={y} stroke={GRID_LINE} strokeWidth={1} />
            <text className="chart-y-tick" x={AXIS_LEFT - 4} y={y + 3} textAnchor="end" fontSize={9} fill={TICK_FILL}>
              {formatAxisValue(tick, props.axis.step)}
            </text>
          </g>
        );
      })}
      <line x1={AXIS_LEFT} y1={AXIS_TOP} x2={AXIS_LEFT} y2={PLOT_BOTTOM} stroke={AXIS_LINE} strokeWidth={1} />
    </g>
  );
}

/** How many category labels fit across the plot before they
 * collide: every Nth label draws when the set is crowded. */
function labelEvery(count: number): number {
  const maxLabels = Math.max(1, Math.floor(PLOT_W / 34));
  return Math.max(1, Math.ceil(count / maxLabels));
}

function truncateLabel(label: string): string {
  return label.length > 10 ? `${label.slice(0, 9)}…` : label;
}

/** Category labels under the x axis at the given centers,
 * thinned when crowded (see labelEvery). */
function CategoryLabels(props: { labels: readonly string[]; centers: readonly number[] }): ReactElement {
  const every = labelEvery(props.labels.length);
  return (
    <g className="chart-x-labels">
      {props.labels.map((label, i) =>
        i % every === 0 ? (
          <text key={i} className="chart-x-label" x={props.centers[i]} y={PLOT_BOTTOM + 12} textAnchor="middle" fontSize={9}>
            {truncateLabel(label)}
          </text>
        ) : null,
      )}
    </g>
  );
}

function BarChart(props: { segments: readonly ChartSegment[] }): ReactElement {
  const multiSeries = props.segments.some((segment) => segment.series !== undefined);
  const categories = multiSeries
    ? [...new Set(props.segments.map((segment) => segment.label))]
    : props.segments.map((segment) => segment.label);
  const series = multiSeries
    ? [...new Set(props.segments.map((segment) => segment.series ?? ""))]
    : [""];
  const values = props.segments.map((s) => s.value);
  // Bars measure from zero: the domain always spans it, and
  // the axis line sits ON the zero line (not the plot bottom)
  // when negative values pull it up into the plot.
  const axis = niceAxisTicks(Math.min(0, ...values), Math.max(0, ...values), 4);
  const zeroY = yFor(axis, 0);
  const slot = PLOT_W / Math.max(1, categories.length);
  const centers = categories.map((_, i) => AXIS_LEFT + i * slot + slot / 2);
  const barWidth = Math.max(2, (slot - 10) / series.length - 3);
  const clusterWidth = series.length * barWidth + (series.length - 1) * 3;
  return (
    <g>
      <YAxis axis={axis} />
      <line x1={AXIS_LEFT} y1={zeroY} x2={WIDTH - AXIS_RIGHT} y2={zeroY} stroke={AXIS_LINE} strokeWidth={1} />
      {categories.map((category, categoryIndex) => (
        <g key={category}>
          {series.map((seriesName, seriesIndex) => {
            const segment = props.segments.find(
              (item) => item.label === category && (item.series ?? "") === seriesName,
            );
            if (!segment) return null;
            const top = yFor(axis, Math.max(0, segment.value));
            const bottom = yFor(axis, Math.min(0, segment.value));
            const x = AXIS_LEFT + categoryIndex * slot + (slot - clusterWidth) / 2 + seriesIndex * (barWidth + 3);
            return (
              <g key={seriesName}>
                <rect
                  x={x}
                  y={top}
                  width={barWidth}
                  height={Math.max(0, bottom - top)}
                  fill={colorAt(multiSeries ? seriesIndex : categoryIndex)}
                />
                {(series.length === 1 || barWidth >= 24) && (
                  <text
                    x={x + barWidth / 2}
                    y={segment.value >= 0 ? top - 3 : bottom + 10}
                    textAnchor="middle"
                    fontSize={9}
                  >
                    {segment.value}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      ))}
      <CategoryLabels labels={categories} centers={centers} />
    </g>
  );
}

function PieChart(props: { segments: readonly ChartSegment[] }): ReactElement {
  const slices = pieSlices(props.segments.map((segment) => ({
    ...segment,
    label: segment.series === undefined ? segment.label : `${segment.label} — ${segment.series}`,
  })));
  const cx = WIDTH / 2;
  const cy = HEIGHT / 2;
  const r = Math.min(WIDTH, HEIGHT) / 2 - 10;
  if (slices.length === 1) {
    return <circle cx={cx} cy={cy} r={r} fill={colorAt(0)} />;
  }
  return (
    <g>
      {slices.map((slice, i) => {
        const start = polar(cx, cy, r, slice.startAngle);
        const end = polar(cx, cy, r, slice.endAngle);
        const largeArc = slice.endAngle - slice.startAngle > 180 ? 1 : 0;
        return (
          <path
            key={slice.label}
            d={`M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y} Z`}
            fill={colorAt(i)}
            stroke="#fff"
            strokeWidth={1}
          >
            <title>{`${slice.label}: ${slice.value}`}</title>
          </path>
        );
      })}
    </g>
  );
}

function PointChart(props: {
  points: readonly ChartPoint[];
  line: boolean;
  segments?: readonly ChartSegment[];
}): ReactElement {
  const points = props.points;
  // Segment mode: the points are the segments in order (index
  // as x, value as y — the caller builds them with charts.ts),
  // so the x axis labels are the segment labels and each point
  // takes its segment's palette color, matching the legend.
  // Scatter mode (no segments): both axes are numeric scales.
  const segments =
    props.segments && props.segments.length === points.length ? props.segments : undefined;
  const labeledCategories = points.every((point) => point.label !== undefined)
    ? [...new Set(points.map((point) => point.label!))]
    : segments?.map((segment) => segment.label);
  const categoryIndexes = labeledCategories
    ? new Map(labeledCategories.map((label, index) => [label, index]))
    : null;
  const yAxis = niceAxisTicks(
    Math.min(...points.map((p) => p.y)),
    Math.max(...points.map((p) => p.y)),
    4,
  );
  const xAxis = categoryIndexes
    ? null
    : niceAxisTicks(
        Math.min(...points.map((p) => p.x)),
        Math.max(...points.map((p) => p.x)),
        4,
      );
  const cxFor = (point: ChartPoint, i: number): number => {
    if (categoryIndexes && labeledCategories) {
      const label = point.label ?? segments?.[i]?.label ?? "";
      const index = categoryIndexes.get(label) ?? 0;
      return labeledCategories.length === 1
        ? AXIS_LEFT + PLOT_W / 2
        : AXIS_LEFT + (index / (labeledCategories.length - 1)) * PLOT_W;
    }
    const axis = xAxis!;
    return AXIS_LEFT + ((point.x - axis.min) / (axis.max - axis.min)) * PLOT_W;
  };
  const scaled = points.map((point, index) => ({
    point,
    index,
    cx: cxFor(point, index),
    cy: yFor(yAxis, point.y),
  }));
  const seriesNames = [...new Set(points.map((point) => point.series ?? ""))];
  const seriesIndexes = new Map(seriesNames.map((name, index) => [name, index]));
  return (
    <g>
      <YAxis axis={yAxis} />
      <line x1={AXIS_LEFT} y1={PLOT_BOTTOM} x2={WIDTH - AXIS_RIGHT} y2={PLOT_BOTTOM} stroke={AXIS_LINE} strokeWidth={1} />
      {labeledCategories ? (
        <CategoryLabels
          labels={labeledCategories}
          centers={labeledCategories.map((_, index) =>
            labeledCategories.length === 1
              ? AXIS_LEFT + PLOT_W / 2
              : AXIS_LEFT + (index / (labeledCategories.length - 1)) * PLOT_W,
          )}
        />
      ) : (
        <g className="chart-x-labels">
          {xAxis!.ticks.map((tick) => (
            <text
              key={tick}
              className="chart-x-label"
              x={AXIS_LEFT + ((tick - xAxis!.min) / (xAxis!.max - xAxis!.min)) * PLOT_W}
              y={PLOT_BOTTOM + 12}
              textAnchor="middle"
              fontSize={9}
              fill={TICK_FILL}
            >
              {formatAxisValue(tick, xAxis!.step)}
            </text>
          ))}
        </g>
      )}
      {props.line && seriesNames.map((seriesName, seriesIndex) => {
        const line = scaled
          .filter((point) => (point.point.series ?? "") === seriesName)
          .sort((a, b) => a.point.x - b.point.x);
        return line.length > 1 ? (
          <polyline
            key={seriesName}
            points={line.map((point) => `${point.cx},${point.cy}`).join(" ")}
            fill="none"
            stroke={colorAt(seriesIndexes.get(seriesName) ?? seriesIndex)}
            strokeWidth={1.5}
          />
        ) : null;
      })}
      {scaled.map((p, i) => (
        <circle
          key={`${p.point.series ?? ""}-${p.point.label ?? i}`}
          cx={p.cx}
          cy={p.cy}
          r={props.line ? 2.5 : 3}
          fill={p.point.series !== undefined
            ? colorAt(seriesIndexes.get(p.point.series) ?? 0)
            : segments
              ? colorAt(i)
              : colorAt(0)}
        >
          <title>
            {p.point.label !== undefined
              ? `${p.point.label}${p.point.series ? ` — ${p.point.series}` : ""}: ${p.point.y}`
              : segments
                ? `${segments[i]!.label}: ${segments[i]!.value}`
                : `${points[i]!.x}, ${points[i]!.y}`}
          </title>
        </circle>
      ))}
    </g>
  );
}

function legendForSegments(segments: readonly ChartSegment[], type: ChartType): ChartSegment[] {
  if (!segments.some((segment) => segment.series !== undefined)) return [...segments];
  if (type === "pie") {
    return segments.map((segment) => ({
      ...segment,
      label: `${segment.label} — ${segment.series ?? ""}`,
    }));
  }
  const totals = new Map<string, number>();
  for (const segment of segments) {
    const series = segment.series ?? "";
    totals.set(series, (totals.get(series) ?? 0) + segment.value);
  }
  return [...totals].map(([label, value]) => ({ label: label || "(blank)", value }));
}

/** Render one chart. Bar/pie draw from `segments`; line/point
 * draw from `points` (a line chart over grouped data passes the
 * segments as points — index as x, value as y — which the
 * caller builds with charts.ts; pass the segments alongside so
 * the chart labels its x axis with the segment labels and
 * lists them in the legend). An empty data set renders an
 * honest "no data" note, never a blank box. */
export function ChartView(props: {
  type: ChartType;
  segments?: readonly ChartSegment[];
  points?: readonly ChartPoint[];
  title?: string;
  /** The Dashboard Template's chart→list link (Dec 25, 2026,
   * 0.7.0): when the caller supplies it, the legend's segment
   * rows render as BUTTONS — clicking one asks the caller to
   * show that group's records (the chart panel switches to
   * its list, filtered to the group). Absent, the legend is
   * the plain list it has always been — every other consumer
   * renders unchanged. */
  onSegmentSelect?: (label: string) => void;
}): ReactElement {
  const segments = props.segments ?? [];
  const points = props.points ?? [];
  const legend = legendForSegments(segments, props.type);
  const invalidPie = props.type === "pie" && segments.some((segment) => segment.value < 0);
  const empty =
    invalidPie ||
    (props.type === "pie"
      ? segments.length === 0 || segmentsTotal(segments) <= 0
      : props.type === "bar"
        ? segments.length === 0
        : points.length === 0);
  const emptyMessage = invalidPie
    ? "Pie charts cannot display negative values. Choose bar, line, or point."
    : "No data to chart.";
  return (
    <div className="chart-view">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={props.title ?? "Chart"} style={{ width: "100%", maxWidth: 480 }}>
        {props.title ? <title>{props.title}</title> : null}
        {empty ? (
          <text x={WIDTH / 2} y={HEIGHT / 2} textAnchor="middle" fontSize={11}>
            {emptyMessage}
          </text>
        ) : props.type === "bar" ? (
          <BarChart segments={segments} />
        ) : props.type === "pie" ? (
          <PieChart segments={segments} />
        ) : (
          <PointChart points={points} line={props.type === "line"} segments={segments} />
        )}
      </svg>
      {legend.length > 0 && (
        <ul className="chart-legend sub" style={{ fontSize: 12 }}>
          {legend.map((segment, i) =>
            props.onSegmentSelect ? (
              <li key={segment.label}>
                <button
                  type="button"
                  className="link-btn"
                  aria-label={`Show the ${segment.label} records in the list`}
                  onClick={() => props.onSegmentSelect!(segment.label)}
                >
                  <span aria-hidden="true" style={{ color: colorAt(i) }}>■</span> {segment.label}: {segment.value}
                </button>
              </li>
            ) : (
              <li key={segment.label}>
                <span aria-hidden="true" style={{ color: colorAt(i) }}>■</span> {segment.label}: {segment.value}
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
