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
  series?: string;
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

/** Coerce a schema-backed numeric value for a chart sum. Blank
 * and non-numeric values contribute zero, matching the monthly
 * chart aggregate. */
export function numericValue(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }
  return 0;
}

function chartLabel(value: unknown): string {
  if (value == null) return "(blank)";
  const label = String(value).trim();
  return label === "" ? "(blank)" : label;
}

/** Aggregate rows by a schema-backed category and optional series.
 * With no measure field, each row contributes one; otherwise the
 * selected numeric field is summed. */
export function aggregateChartRows(
  rows: readonly Record<string, unknown>[],
  categoryField: string,
  seriesField = "",
  measureField = "",
): ChartSegment[] {
  const groups = new Map<string, ChartSegment>();
  for (const row of rows) {
    const label = chartLabel(row[categoryField]);
    const series = seriesField ? chartLabel(row[seriesField]) : undefined;
    const key = JSON.stringify([label, series ?? null]);
    const current = groups.get(key);
    const value = measureField ? numericValue(row[measureField]) : 1;
    groups.set(key, {
      label,
      value: (current?.value ?? 0) + value,
      ...(series === undefined ? {} : { series }),
    });
  }
  return [...groups.values()].sort(
    (a, b) => a.label.localeCompare(b.label) || (a.series ?? "").localeCompare(b.series ?? ""),
  );
}

/** The current server chart report represents one categorical
 * series. Keep table exports available when a selected mapping
 * needs scatter axes or distinct series the report cannot encode. */
export function chartExportOmissionReason(
  type: ChartType,
  hasSeries: boolean,
  segments: readonly ChartSegment[],
): string | null {
  if (type === "point") return "the report cannot represent the selected numeric X/Y axes";
  if (hasSeries) return "the report cannot preserve multiple chart series";
  if (segments.some((segment) => segment.value < 0)) {
    return type === "pie"
      ? "pie charts cannot represent negative values"
      : "the report cannot represent negative chart values";
  }
  return null;
}

/** One point of a point (scatter) series. */
export interface ChartPoint {
  x: number;
  y: number;
  label?: string;
  series?: string;
}

/** Convert grouped categories to line points while retaining the
 * category and series labels for the shared chart renderer. */
export function categoryLinePoints(segments: readonly ChartSegment[]): ChartPoint[] {
  const categories = [...new Set(segments.map((segment) => segment.label))];
  const indexes = new Map(categories.map((label, index) => [label, index]));
  return segments.map((segment) => ({
    x: indexes.get(segment.label) ?? 0,
    y: segment.value,
    label: segment.label,
    ...(segment.series === undefined ? {} : { series: segment.series }),
  }));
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
  if (total <= 0 || segments.some((segment) => segment.value < 0)) return [];
  let angle = 0;
  return segments.map((segment) => {
    const fraction = segment.value / total;
    const slice: PieSlice = { ...segment, fraction, startAngle: angle, endAngle: angle + fraction * 360 };
    angle = slice.endAngle;
    return slice;
  });
}

/** A "nice" numeric axis over [min, max]: the domain snapped
 * outward to round step boundaries (steps of 1 / 2 / 2.5 / 5 ×
 * 10^n) with about `targetCount` intervals, and the tick value
 * at every step. Chart axes label from this so the scale reads
 * in round numbers (0 / 2,000 / 4,000 …) instead of the raw
 * data extremes. Degenerate ranges (min == max) widen around
 * the value; non-finite inputs fall back to the unit axis. */
export interface AxisTicks {
  ticks: number[];
  min: number;
  max: number;
  step: number;
}

export function niceAxisTicks(min: number, max: number, targetCount = 4): AxisTicks {
  let lo = Number.isFinite(min) ? min : 0;
  let hi = Number.isFinite(max) ? max : 1;
  if (lo > hi) [lo, hi] = [hi, lo];
  if (lo === hi) {
    const pad = lo === 0 ? 1 : Math.abs(lo) / 2;
    lo -= pad;
    hi += pad;
  }
  const rawStep = (hi - lo) / Math.max(1, targetCount);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const stepMultiplier = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  const step = stepMultiplier * magnitude;
  const niceMin = Math.floor(lo / step) * step;
  const niceMax = Math.ceil(hi / step) * step;
  const count = Math.round((niceMax - niceMin) / step);
  const ticks: number[] = [];
  for (let i = 0; i <= count; i++) {
    // toFixed(10) strips binary float dust (0.30000000000000004).
    ticks.push(Number((niceMin + i * step).toFixed(10)));
  }
  return { ticks, min: Number(niceMin.toFixed(10)), max: Number(niceMax.toFixed(10)), step };
}

/** Format an axis tick value for its label: integers get
 * thousands separators ("4,000"); fractional steps keep only
 * the decimals the step needs ("12.5", never "12.5000000001").
 * Negative zero reads as "0". Deterministic — no locale APIs,
 * so the labels are identical in every runtime. */
export function formatAxisValue(value: number, step: number): string {
  // The decimals a tick label needs are the step's own decimal
  // places (step 2.5 → 1, step 0.25 → 2, step 2,000 → 0).
  const stepText = step.toFixed(10).replace(/0+$/, "").replace(/\.$/, "");
  const decimals = stepText.includes(".") ? stepText.split(".")[1]!.length : 0;
  const rounded = Number(value.toFixed(decimals));
  const text = Math.abs(rounded).toFixed(decimals);
  const [intPart, fracPart] = text.split(".");
  const grouped = (intPart ?? "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const body = fracPart ? `${grouped}.${fracPart}` : grouped;
  return rounded < 0 ? `-${body}` : body;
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
