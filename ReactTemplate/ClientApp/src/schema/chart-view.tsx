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
// NEW file (Dec 24, 2026).

import type { ReactElement } from "react";
import { pieSlices, scalePoints, segmentsTotal, type ChartPoint, type ChartSegment, type ChartType } from "./charts";

const WIDTH = 320;
const HEIGHT = 180;
const PALETTE = ["#4e79a7", "#f28e2b", "#e15759", "#76b7b2", "#59a14f", "#edc948", "#af7aa1", "#ff9da7"];

function colorAt(index: number): string {
  return PALETTE[index % PALETTE.length]!;
}

function polar(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function BarChart(props: { segments: readonly ChartSegment[] }): ReactElement {
  const max = Math.max(1, ...props.segments.map((s) => s.value));
  const slot = WIDTH / Math.max(1, props.segments.length);
  return (
    <g>
      {props.segments.map((segment, i) => {
        const h = (segment.value / max) * (HEIGHT - 30);
        return (
          <g key={segment.label}>
            <rect x={i * slot + 4} y={HEIGHT - 18 - h} width={Math.max(2, slot - 8)} height={h} fill={colorAt(i)} />
            <text x={i * slot + slot / 2} y={HEIGHT - 4} textAnchor="middle" fontSize={9}>
              {segment.label.length > 10 ? `${segment.label.slice(0, 9)}…` : segment.label}
            </text>
            <text x={i * slot + slot / 2} y={HEIGHT - 22 - h} textAnchor="middle" fontSize={9}>
              {segment.value}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function PieChart(props: { segments: readonly ChartSegment[] }): ReactElement {
  const slices = pieSlices(props.segments);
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

function PointChart(props: { points: readonly ChartPoint[]; line: boolean }): ReactElement {
  const scaled = scalePoints(props.points, WIDTH, HEIGHT, 12);
  return (
    <g>
      {props.line && scaled.length > 1 && (
        <polyline
          points={scaled.map((p) => `${p.cx},${p.cy}`).join(" ")}
          fill="none"
          stroke={colorAt(0)}
          strokeWidth={1.5}
        />
      )}
      {scaled.map((p, i) => (
        <circle key={i} cx={p.cx} cy={p.cy} r={3} fill={colorAt(0)}>
          <title>{`${props.points[i]!.x}, ${props.points[i]!.y}`}</title>
        </circle>
      ))}
    </g>
  );
}

/** Render one chart. Bar/pie draw from `segments`; line/point
 * draw from `points` (a line chart over grouped data passes the
 * segments as points — index as x, value as y — which the
 * caller builds with charts.ts). An empty data set renders an
 * honest "no data" note, never a blank box. */
export function ChartView(props: {
  type: ChartType;
  segments?: readonly ChartSegment[];
  points?: readonly ChartPoint[];
  title?: string;
}): ReactElement {
  const segments = props.segments ?? [];
  const points = props.points ?? [];
  const empty =
    props.type === "bar" || props.type === "pie"
      ? segments.length === 0 || segmentsTotal(segments) <= 0
      : points.length === 0;
  return (
    <div className="chart-view">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={props.title ?? "Chart"} style={{ width: "100%", maxWidth: 480 }}>
        {props.title ? <title>{props.title}</title> : null}
        {empty ? (
          <text x={WIDTH / 2} y={HEIGHT / 2} textAnchor="middle" fontSize={11}>
            No data to chart.
          </text>
        ) : props.type === "bar" ? (
          <BarChart segments={segments} />
        ) : props.type === "pie" ? (
          <PieChart segments={segments} />
        ) : (
          <PointChart points={points} line={props.type === "line"} />
        )}
      </svg>
      {(props.type === "bar" || props.type === "pie") && segments.length > 0 && (
        <ul className="chart-legend sub" style={{ fontSize: 12 }}>
          {segments.map((segment, i) => (
            <li key={segment.label}>
              <span aria-hidden="true" style={{ color: colorAt(i) }}>■</span> {segment.label}: {segment.value}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
