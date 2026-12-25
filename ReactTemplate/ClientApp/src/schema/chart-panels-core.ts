// --------------------------------------- chart panels (core)
// The pure data shaping for the schema CHART panels (Dec 24,
// 2026): the Ledger Chart and the Monthly Expenses chart — the
// two example charts of Ojas's default-layout spec, predefined
// panels over the schema entities' rows (entry / paymentRecord),
// rendered by chart-panels.tsx over charts.ts + chart-view.tsx.
//
// The Dashboard Template's chart pattern is the reference
// (grouped statistics over the panel's rows, per-panel chart
// type, list↔chart relationship) — the aggregation here is the
// monthly SUM variant of groupedCounts: rows group by the
// month of a date field and sum one or more numeric fields.
// Segments come back in CHRONOLOGICAL month order (a monthly
// series reads left→right in time; groupedCounts' value-desc
// order would scramble it).
//
// Pure: no fetch, no React — pinned by tests, including the
// 2,500-row load case (the standing no-record-cap rule: the
// aggregation consumes the complete set, however large).
//
// NEW file (Dec 24, 2026).

import type { ChartSegment } from "./charts";
import { isNumericType } from "./entity-mapping";
import type { SchemaField } from "./entity-schema";

export type ChartRow = Record<string, unknown>;

/** Which entity a chart panel reads, which date field buckets
 * the rows into months, and which numeric fields sum into each
 * month's value. */
export interface MonthlyChartSpec {
  entityKey: string;
  /** The bucketing date field (ISO text / date values). */
  dateField: string;
  /** A fallback date field when the primary is blank on a row
   * (paymentRecord rows always carry entry_date; paid_date can
   * be blank until the payment lands). */
  fallbackDateField?: string;
  /** The numeric fields summed per month (entry: forecast +
   * adjustment = the ledger amount for the month). */
  valueFields: readonly string[];
  title: string;
}

export interface ChartValueFieldOption {
  value: string;
  label: string;
  valueFields: readonly string[];
}

/** Persisted value used when a panel keeps its chart's original
 * aggregation (for example Ledger Amount = Forecast + Adjustment). */
export const DEFAULT_CHART_VALUE_FIELD = "__chart_default__";

function displayFieldName(name: string): string {
  return name.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** Build the value-field picker from the entity's schema. The
 * original named metric stays available as the default, while
 * numeric fields discovered in the schema become selectable. */
export function chartValueFieldOptions(
  spec: MonthlyChartSpec,
  fields: readonly SchemaField[],
): ChartValueFieldOption[] {
  const defaultLabel = spec.valueFields.length > 1
    ? "Amount (Forecast + Adjustment)"
    : displayFieldName(spec.valueFields[0] ?? "Amount");
  const options: ChartValueFieldOption[] = [{
    value: DEFAULT_CHART_VALUE_FIELD,
    label: defaultLabel,
    valueFields: spec.valueFields,
  }];
  for (const field of fields) {
    if (!isNumericType(field.type)) continue;
    if (spec.valueFields.length === 1 && field.name === spec.valueFields[0]) continue;
    options.push({ value: field.name, label: displayFieldName(field.name), valueFields: [field.name] });
  }
  return options;
}

/** The Ledger Chart: entry amounts (forecast + adjustment) by
 * month of entry_date. */
export const LEDGER_CHART_SPEC: MonthlyChartSpec = {
  entityKey: "entry",
  dateField: "entry_date",
  valueFields: ["forecast", "adjustment"],
  title: "Ledger Chart",
};

/** The Monthly Expenses chart: paymentRecord amounts by month
 * paid (paid_date, falling back to the entry's date). */
export const EXPENSE_CHART_SPEC: MonthlyChartSpec = {
  entityKey: "paymentRecord",
  dateField: "paid_date",
  fallbackDateField: "entry_date",
  valueFields: ["amount"],
  title: "Monthly Expenses",
};

/** The chart-panel bodies by descriptor panelId. */
export const CHART_PANEL_SPECS: Record<string, MonthlyChartSpec> = {
  "ledger-chart": LEDGER_CHART_SPEC,
  "expense-chart": EXPENSE_CHART_SPEC,
};

/** The "YYYY-MM" bucket of a date-ish value, or null when the
 * value carries no usable date. Accepts ISO strings
 * ("2026-12-05", "2026-12-05T…"), Date objects, and epoch
 * numbers; anything else (blank, free text) is null — a row
 * with no date belongs to no month and is skipped, never
 * bucketed into an invented month. */
export function monthKeyOf(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}`;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : monthKeyOf(d);
  }
  if (typeof value === "string") {
    const m = /^(\d{4})-(\d{2})/.exec(value.trim());
    if (m) return `${m[1]}-${m[2]}`;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : monthKeyOf(parsed);
  }
  return null;
}

/** A numeric field's value on a row: numbers pass through,
 * numeric strings coerce, blank / non-numeric counts as 0 for
 * a SUM (an absent adjustment is genuinely no adjustment —
 * unlike pointSeries, which skips half-known points because a
 * scatter would lie; a monthly total with a missing component
 * is still the total of what is there). */
export function numericValue(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

/** Sum rows into monthly segments under a spec: bucket by the
 * month of the date field (fallback field when blank), sum
 * the value fields, return segments in chronological order.
 * Rows with no usable date are skipped. The complete set is
 * consumed — no cap, per the standing rule. */
export function monthlySumSegments(
  rows: readonly ChartRow[],
  spec: MonthlyChartSpec,
): ChartSegment[] {
  const sums = new Map<string, number>();
  for (const row of rows) {
    let key = monthKeyOf(row[spec.dateField]);
    if (key === null && spec.fallbackDateField) key = monthKeyOf(row[spec.fallbackDateField]);
    if (key === null) continue;
    let add = 0;
    for (const field of spec.valueFields) add += numericValue(row[field]);
    sums.set(key, (sums.get(key) ?? 0) + add);
  }
  return [...sums.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([label, value]) => ({ label, value }));
}

/** The chart panel's text filter: keep rows where ANY field's
 * string form contains the needle (case-insensitive). A blank
 * filter keeps every row. Pure; the body re-derives segments
 * from the filtered rows. */
export function filterChartRows(rows: readonly ChartRow[], filterText: string): ChartRow[] {
  const needle = filterText.trim().toLowerCase();
  if (!needle) return [...rows];
  return rows.filter((row) =>
    Object.values(row).some((v) => v != null && String(v).toLowerCase().includes(needle)),
  );
}

/** The rows of ONE month bucket under a spec — the Dashboard
 * Template's chart→list group filter (Dec 25, 2026, 0.7.0):
 * clicking a chart group brings up the list filtered to that
 * group; here the group is the month segment, and a row
 * belongs to it when its bucketing month (the spec's date
 * field, fallback when blank — the same rule
 * monthlySumSegments buckets by) equals the month key. A
 * blank month keeps every row. Pure. */
export function filterRowsByMonth(
  rows: readonly ChartRow[],
  spec: MonthlyChartSpec,
  month: string,
): ChartRow[] {
  if (!month) return [...rows];
  return rows.filter((row) => {
    let key = monthKeyOf(row[spec.dateField]);
    if (key === null && spec.fallbackDateField) key = monthKeyOf(row[spec.fallbackDateField]);
    return key === month;
  });
}
