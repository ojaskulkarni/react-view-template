// --------------------------------------- query conditions
// The QUERY OPTION for the schema panels' toolbars (Dec 25,
// 2026, PanelHost 0.7.0): the React Dashboard Template's
// per-panel query builder, INTEGRATED as the standard — per
// Ojas's standing plan, the Dashboard Template's chart panel
// is the standard implementation and its code is ported, not
// paralleled. In the Dashboard Template a panel carries a
// declared query (its querySpec): the user opens the builder
// from the panel's own controls ("Edit query" in the panel
// header) and edits CONDITIONS over the entity's declared
// fields — each condition is a field (picked from the entity's
// declared field list), a comparison, and a value; conditions
// combine with AND; the panel's list and its chart both render
// from the rows that survive, and a live count says how many
// records match.
//
// PORTED from @ojaskulkarni/dashboard-ui (0.8.6),
// library/src/helpers.ts: the QueryCondition shape, the
// operator vocabulary and labels, the active-condition rule,
// and applyQueryConditions' AND semantics are the dashboard
// code, adapted at exactly one seam — the dashboard evaluates
// rows shaped { values: Record<string, string> } (its panel-
// mode row adapter), while the schema panels' rows ARE the
// field-keyed records (the Schema endpoints' JSON), so the
// port reads row[field] directly and stringifies. Everything
// else — case-insensitive comparisons, a missing field reads
// as blank so only "is empty" holds, half-built conditions
// filter nothing, the 8-condition cap — is the dashboard rule
// unchanged. The toolbar editor (QueryConditionsEditor.tsx)
// is likewise the dashboard's QueryBuilderFields, adapted to
// the panels' Bootstrap markup and schema field lists.
//
// The port drops what the schema panels cannot honestly
// carry: the panel's entity is fixed by its descriptor (no
// entity picker — the panel IS that entity's panel), there is
// no created-date condition (the schema document declares no
// created field to condition on), and there are no NAMED
// saved views (the dashboard's save-as-name writes a view
// into its configuration data; PanelHost has no configuration
// store to write one into — see the delivery note). The
// conditions themselves are this module: the pure rules the
// toolbar editor and the panel bodies share, pinned by tests.
//
// A condition set IS saved with its panel, as the dashboard
// saves its spec: it lives in the panel's saved settings
// (panel-settings.ts — the layout slice's per-panel map,
// persisted with the layout) alongside the text filter, the
// view, and the chart settings, and is restored when the
// panel reopens or the app reloads.
//
// Pure: no React, no fetch, no store.

/** One query condition: a declared field, a comparison, and
 * the value it is compared against (blank for the empty
 * checks). The Dashboard Template's QueryCondition shape and
 * operator vocabulary, verbatim. */
export interface QueryCondition {
  field: string;
  op: QueryConditionOp;
  value: string;
}

export type QueryConditionOp =
  | "contains"
  | "equals"
  | "starts"
  | "notcontains"
  | "empty"
  | "notempty";

/** The operator select's options — the Dashboard Template's
 * labels, verbatim ("is exactly", "does not contain", …). */
export const QUERY_CONDITION_OPS: readonly { value: QueryConditionOp; label: string }[] = [
  { value: "contains", label: "contains" },
  { value: "equals", label: "is exactly" },
  { value: "starts", label: "starts with" },
  { value: "notcontains", label: "does not contain" },
  { value: "empty", label: "is empty" },
  { value: "notempty", label: "is not empty" },
];

/** The Dashboard Template's builder cap: at most 8 conditions. */
export const MAX_QUERY_CONDITIONS = 8;

/** A fresh, unpicked condition row (the builder's starting
 * row and what "+ Add condition" appends). */
export function emptyQueryCondition(): QueryCondition {
  return { field: "", op: "contains", value: "" };
}

/** Whether an operator takes a value at all: the empty checks
 * compare against blankness, so their value input never
 * renders (the Dashboard Template's rule). */
export function queryConditionTakesValue(op: QueryConditionOp): boolean {
  return op !== "empty" && op !== "notempty";
}

/** The conditions that actually filter: a condition counts
 * when its field is picked AND (it is an empty check OR its
 * value is non-blank). A half-built row — a field with no
 * value yet, a value with no field — filters nothing, exactly
 * as the Dashboard Template's applyQueryConditions treats it.
 * Pure; order preserved. */
export function activeQueryConditions(
  conditions: readonly QueryCondition[],
): QueryCondition[] {
  return conditions.filter(
    (c) => c.field !== "" && (!queryConditionTakesValue(c.op) || c.value.trim() !== ""),
  );
}

/** Whether any condition in the set is doing work — the
 * bodies' "a query is applied" fact (the filtered empty
 * state's wording, the editor's Clear affordance). */
export function queryConditionsApplied(conditions: readonly QueryCondition[]): boolean {
  return activeQueryConditions(conditions).length > 0;
}

/** A row's field value as the string conditions compare:
 * null/undefined read as blank; everything else stringifies
 * (numbers, booleans, dates all compare by their text form —
 * the rows the schema endpoints serve are JSON values). */
export function queryFieldText(row: Record<string, unknown>, field: string): string {
  const v = row[field];
  return v == null ? "" : String(v);
}

/** Apply query conditions to rows (AND semantics): every
 * ACTIVE condition must hold for a row to stay. Comparisons
 * are case-insensitive over the row's declared field values;
 * a condition naming a field the row doesn't carry reads the
 * value as blank, so only the "empty" check holds for it.
 * The Dashboard Template's applyQueryConditions, over the
 * schema panels' row shape. Pure; inputs unmutated. */
export function applyQueryConditions<T extends Record<string, unknown>>(
  rows: readonly T[],
  conditions: readonly QueryCondition[],
): T[] {
  const active = activeQueryConditions(conditions);
  if (active.length === 0) return [...rows];
  return rows.filter((row) =>
    active.every((c) => {
      const v = queryFieldText(row, c.field).trim().toLowerCase();
      const want = c.value.trim().toLowerCase();
      switch (c.op) {
        case "contains":
          return v.includes(want);
        case "equals":
          return v === want;
        case "starts":
          return v.startsWith(want);
        case "notcontains":
          return !v.includes(want);
        case "empty":
          return v === "";
        case "notempty":
          return v !== "";
      }
    }),
  );
}

/** Drop persisted conditions for fields no longer present in the
 * loaded schema. Incomplete rows stay editable but do not filter. */
export function queryConditionsForFields(
  conditions: readonly QueryCondition[],
  fields: readonly string[],
): readonly QueryCondition[] {
  const available = new Set(fields);
  const current = conditions.filter((condition) => condition.field === "" || available.has(condition.field));
  return current.length === conditions.length ? conditions : current;
}

/** The toolbar text filter (the chart panels' standing
 * "Filter rows…" box): keep rows where ANY field's string
 * form contains the needle, case-insensitive; a blank filter
 * keeps every row. The same rule chart-panels-core's
 * filterChartRows pins for the chart panels — stated here for
 * the panels that had no text filter (the direct entity
 * panels), so both read as one rule. Pure. */
export function filterRowsByText<T extends Record<string, unknown>>(
  rows: readonly T[],
  filterText: string,
): T[] {
  const needle = filterText.trim().toLowerCase();
  if (!needle) return [...rows];
  return rows.filter((row) =>
    Object.values(row).some((v) => v != null && String(v).toLowerCase().includes(needle)),
  );
}

/** The full toolbar pipeline the schema panels run their
 * loaded rows through: the text filter first, then the query
 * conditions (AND across both — the Dashboard Template
 * combines its text search with its conditions the same way).
 * Pure; the bodies derive their list AND their chart from
 * what survives, so the two views can never disagree. */
export function applyPanelQuery<T extends Record<string, unknown>>(
  rows: readonly T[],
  filterText: string,
  conditions: readonly QueryCondition[],
): T[] {
  return applyQueryConditions(filterRowsByText(rows, filterText), conditions);
}

// -------------------------------------------------- editing
// The editor's list edits, as pure functions (the component
// stays a thin shell over them — the codebase's core/component
// split, and what the tests pin).

/** Patch one condition row. Out-of-range indexes return the
 * list unchanged. Inputs unmutated. */
export function patchQueryCondition(
  conditions: readonly QueryCondition[],
  index: number,
  patch: Partial<QueryCondition>,
): QueryCondition[] {
  return conditions.map((c, i) => (i === index ? { ...c, ...patch } : c));
}

/** Append a fresh condition row; at the cap the list comes
 * back unchanged (the editor disables the button there). */
export function addQueryCondition(conditions: readonly QueryCondition[]): QueryCondition[] {
  if (conditions.length >= MAX_QUERY_CONDITIONS) return [...conditions];
  return [...conditions, emptyQueryCondition()];
}

/** Remove one condition row. Removing the last row leaves an
 * empty list — the editor renders one fresh row for an empty
 * list (the builder always shows a row to build on). */
export function removeQueryCondition(
  conditions: readonly QueryCondition[],
  index: number,
): QueryCondition[] {
  return conditions.filter((_, i) => i !== index);
}

/** The rows the editor renders: the conditions as held, or
 * one fresh row when the list is empty. */
export function queryConditionRows(conditions: readonly QueryCondition[]): QueryCondition[] {
  return conditions.length > 0 ? [...conditions] : [emptyQueryCondition()];
}
