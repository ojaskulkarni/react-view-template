// --------------------------------------- panel settings
// The SAVED SETTINGS for the schema panels (Dec 25, 2026,
// PanelHost 0.7.0 — the second half of the Dashboard
// Template integration): in the Dashboard Template a panel's
// query spec is SAVED WITH THE PANEL — it persists with the
// layout and is restored when the panel reopens or the app
// reloads, so a panel the user tuned comes back tuned. The
// first 0.7.0 cut kept the schema panels' query state as body
// state (lost on close); this module carries the persistence
// the steer requires, in RVT's own state model: the settings
// live in the LAYOUT slice (store/layoutSlice.ts), keyed by
// the panel descriptor's id, and the layout slice is the one
// redux-persist persists — so the settings ride the exact
// same save/restore path as the arrangement, the navigation
// history, and the shell visibility, with no new store.
//
// What a panel saves (the dashboard's saved spec, mapped onto
// the schema panels' toolbar state):
//   - filterText — the toolbar's "Filter rows…" text;
//   - conditions — the query option's conditions
//     (query-conditions.ts — the ported dashboard builder);
//   - view — the List/Chart toggle;
//   - chartType — the chosen chart type (a plain string here;
//     the bodies resolve it against the types they can render
//     via charts.ts' resolveChartType, as they already do);
//   - chartField — the direct entity panel's category field and
//     the predefined chart's numeric value field;
//   - chartSeriesField / chartMeasureField — the direct entity
//     chart's optional series and numeric sum (blank measure = row count);
//   - chartXField / chartYField — the direct entity scatter axes;
//   - monthFilter — the chart panel's group lens (the month
//     a legend click filtered the list to; "" = show all).
// NOT saved, deliberately: the query editor's OPEN state and
// the add/edit form's values — transient interaction state,
// not panel settings (the dashboard saves the spec, not the
// builder's open dialog).
//
// Keyed by DESCRIPTOR id: the engine's panel identity is
// deterministic (focus-or-create), so reopening a panel —
// after a close, after a reload — lands on the same key and
// restores its settings; a related panel opened for a
// different master is a different descriptor and keeps its
// own settings.
//
// Pure: no React, no fetch, no store. The sanitize function
// is the trust boundary for persisted payloads: a settings
// object written by an older build (or a hand-edited store)
// is read through it, and anything malformed falls back to
// the defaults field by field — the same defensive rule the
// layout selectors apply to the visibility state.

import {
  MAX_QUERY_CONDITIONS,
  QUERY_CONDITION_OPS,
  type QueryCondition,
  type QueryConditionOp,
} from "./query-conditions";
import { sanitizeEntityPanelMode, type EntityPanelMode } from "./entity-panel-modes";

/** One panel's saved toolbar/view settings. Every field has
 * a default (DEFAULT_PANEL_SETTINGS), so a partial persisted
 * object is always completable. `view` is nullable BY DESIGN:
 * the two schema bodies land on different views (the chart
 * panels open on the chart, the direct entity panels on the
 * list), so "the user never picked a view" must be
 * representable — null means exactly that, and each body
 * applies its own landing default over it. Once the user
 * toggles, the picked view is what persists. */
export interface PanelSettings {
  /** The direct entity surface: View / Lookup / Graph / Search. */
  mode: EntityPanelMode;
  /** Schema field selected by Lookup mode. */
  lookupField: string;
  filterText: string;
  conditions: QueryCondition[];
  view: "list" | "chart" | null;
  chartType: string;
  /** Category field for direct-entity charts; numeric value field
   * for the predefined monthly charts. */
  chartField: string;
  chartSeriesField: string;
  chartMeasureField: string;
  chartXField: string;
  chartYField: string;
  monthFilter: string;
}

/** The settings a panel starts with before the user tunes
 * anything — and what Reset layout restores (the layout
 * slice clears the saved map on reset). */
export const DEFAULT_PANEL_SETTINGS: PanelSettings = {
  mode: "view",
  lookupField: "",
  filterText: "",
  conditions: [],
  view: null,
  chartType: "bar",
  chartField: "",
  chartSeriesField: "",
  chartMeasureField: "",
  chartXField: "",
  chartYField: "",
  monthFilter: "",
};

const CONDITION_OPS: ReadonlySet<string> = new Set(QUERY_CONDITION_OPS.map((o) => o.value));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** One persisted condition, validated: a record whose field
 * and value are strings and whose op is in the dashboard
 * vocabulary. Anything else is dropped (a condition the
 * current builder cannot express must not filter rows). */
function sanitizeCondition(value: unknown): QueryCondition | null {
  if (!isRecord(value)) return null;
  if (typeof value.field !== "string" || typeof value.value !== "string") return null;
  if (typeof value.op !== "string" || !CONDITION_OPS.has(value.op)) return null;
  return { field: value.field, op: value.op as QueryConditionOp, value: value.value };
}

/** Read an untrusted persisted value as PanelSettings: each
 * field independently falls back to its default when missing
 * or malformed; conditions are validated one by one and
 * capped at the builder's cap. Never throws. Pure; the
 * input is not mutated and the result shares no references
 * with it. */
export function sanitizePanelSettings(value: unknown): PanelSettings {
  if (!isRecord(value)) return { ...DEFAULT_PANEL_SETTINGS, conditions: [] };
  const rawConditions = Array.isArray(value.conditions) ? value.conditions : [];
  return {
    mode: sanitizeEntityPanelMode(value.mode),
    lookupField: asString(value.lookupField),
    filterText: asString(value.filterText),
    conditions: rawConditions
      .map(sanitizeCondition)
      .filter((c): c is QueryCondition => c !== null)
      .slice(0, MAX_QUERY_CONDITIONS),
    view: value.view === "chart" || value.view === "list" ? value.view : null,
    chartType: asString(value.chartType) || DEFAULT_PANEL_SETTINGS.chartType,
    chartField: asString(value.chartField),
    chartSeriesField: asString(value.chartSeriesField),
    chartMeasureField: asString(value.chartMeasureField),
    chartXField: asString(value.chartXField),
    chartYField: asString(value.chartYField),
    monthFilter: asString(value.monthFilter),
  };
}

/** Merge a partial patch over a panel's current settings —
 * the write the bodies dispatch on every toolbar change. The
 * result is sanitized, so what lands in the persisted slice
 * is always a well-formed settings object. Pure. */
export function mergePanelSettings(
  current: PanelSettings,
  patch: Partial<PanelSettings>,
): PanelSettings {
  return sanitizePanelSettings({ ...current, ...patch });
}

/** The view a body renders: the saved view when the user
 * picked one, otherwise the body's own landing default (the
 * chart panels pass "chart", the direct entity panels
 * "list"). Pure. */
export function panelSettingsView(
  settings: PanelSettings,
  landingDefault: "list" | "chart",
): "list" | "chart" {
  return settings.view ?? landingDefault;
}
