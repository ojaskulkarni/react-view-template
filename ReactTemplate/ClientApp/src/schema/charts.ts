// ------------------------------------------------------- charts
// Chart data shaping for the schema panels (Dec 24, 2026,
// Phase 3), following the reuse rule for the React Dashboard
// Template's chart views: those views are Recharts-based
// (react-dashboard-template client App.tsx, library helpers
// groupedCounts) and RVT may NOT add dependencies — so this
// module reuses the DATA pattern (groupedCounts grouped
// statistics, list↔chart toggle, per-panel chart type in panel
// config) and renders with the shell's own dependency-free SVG
// (the PayLedger chart habit — chart-view.tsx). No chart
// library is imported anywhere in the shell.
//
// Pure: groupedCounts / pointSeries shape the data, pieSlices /
// scalePoints do the geometry math, resolveChartType applies
// the per-panel config; chart-view.tsx is the thin SVG shell.
//
// NEW file (Dec 24, 2026).

/** The chart types a panel can select (per-panel config). */
export type ChartType = "bar" | "line" | "point" | "pie";

/** Every chart type, in picker order. */
export const CHART_TYPES: readonly ChartType[] = ["bar", "line", "point", "pie"];

/** One grouped statistic: a label and its count/value. */
export interface ChartSegment {
  label: string;
  value: number;
}

/** The Dashboard helpers' groupedCounts pattern: count how
 * often each value occurs. Blank / missing values group under
 * "(blank)". Segments sort by value descending, then label
 * ascending, so the order is stable for equal counts. */
export function groupedCounts(values: readonly (string | null | undefined)[]): ChartSegment[] {
  const counts = new Map<string, number>();
  for (const raw of values) {
    const label = raw == null || raw.trim() === "" ? "(blank)" : raw.trim();
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

/** One point of a point (scatter) series. */
export interface ChartPoint {
  x: number;
  y: number;
}

/** Build a point series from rows: the x and y fields coerced
 * to numbers; rows where either side is not a finite number are
 * SKIPPED (a scatter of half-known points would lie). Order is
 * the rows' order. */
export function pointSeries(
  rows: readonly Record<string, unknown>[],
  xField: string,
  yField: string,
): ChartPoint[] {
  const points: ChartPoint[] = [];
  for (const row of rows) {
    const rawX = row[xField];
    const rawY = row[yField];
    // Missing/blank is not 0: Number(null) and Number("") are
    // both 0, which would invent points the data never had.
    if (rawX == null || rawY == null || rawX === "" || rawY === "") continue;
    const x = Number(rawX);
    const y = Number(rawY);
    if (Number.isFinite(x) && Number.isFinite(y)) points.push({ x, y });
  }
  return points;
}

/** A panel's chart configuration: the chart type the panel
 * config asks for (a panel config field, like the Dashboard
 * template's per-panel chart type). */
export interface ChartPanelConfig {
  chartType?: string;
}

/** Resolve which chart type a panel renders: the config's
 * choice when it names a known type that is AVAILABLE for the
 * panel's data (a point chart needs two numeric fields; a pie
 * needs segments), else the first available type, else "bar". */
export function resolveChartType(
  panelConfig: ChartPanelConfig | null | undefined,
  available: readonly ChartType[],
): ChartType {
  const wanted = panelConfig?.chartType;
  if (wanted && (CHART_TYPES as readonly string[]).includes(wanted)) {
    const type = wanted as ChartType;
    if (available.includes(type)) return type;
  }
  return available[0] ?? "bar";
}

/** The total of a segment list (pie shares divide by it). */
export function segmentsTotal(segments: readonly ChartSegment[]): number {
  return segments.reduce((sum, s) => sum + s.value, 0);
}

/** One pie slice's geometry: its fraction of the whole and its
 * start/end angles in degrees (0 = top, clockwise). */
export interface PieSlice extends ChartSegment {
  fraction: number;
  startAngle: number;
  endAngle: number;
}

export function pieSlices(segments: readonly ChartSegment[]): PieSlice[] {
  const total = segmentsTotal(segments);
  if (total <= 0) return [];
  let angle = 0;
  return segments.map((segment) => {
    const fraction = segment.value / total;
    const slice: PieSlice = { ...segment, fraction, startAngle: angle, endAngle: angle + fraction * 360 };
    angle = slice.endAngle;
    return slice;
  });
}

/** A point scaled into an SVG box: { cx, cy } in a width ×
 * height viewBox with the given padding, y flipped (SVG y grows
 * downward). Degenerate ranges (all x equal, all y equal) center
 * on that axis instead of dividing by zero. */
export function scalePoints(
  points: readonly ChartPoint[],
  width: number,
  height: number,
  padding = 8,
): { cx: number; cy: number }[] {
  if (points.length === 0) return [];
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const innerW = Math.max(0, width - padding * 2);
  const innerH = Math.max(0, height - padding * 2);
  const place = (value: number, min: number, max: number, span: number): number =>
    max === min ? padding + span / 2 : padding + ((value - min) / (max - min)) * span;
  return points.map((p) => ({
    cx: place(p.x, minX, maxX, innerW),
    cy: height - place(p.y, minY, maxY, innerH),
  }));
}
