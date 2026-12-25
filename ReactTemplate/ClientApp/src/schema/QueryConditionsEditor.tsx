// --------------------------------- query conditions editor
// The toolbar QUERY OPTION (Dec 25, 2026, PanelHost 0.7.0):
// the React Dashboard Template's QueryBuilderFields (0.8.6),
// integrated and adapted — the standard chart-panel code, per
// Ojas's standing plan. In the Dashboard Template the builder
// edits a panel's declared query: condition rows of [field
// select — generated from the entity's declared fields]
// [comparison select] [value], "+ Add condition" (cap 8),
// Remove per row, AND semantics, and the panel's list and
// chart both render from what survives.
//
// The adaptation to the schema panels: the entity is the
// panel's own (no entity pills — the descriptor fixes it), the
// fields come from the entity's schema field list, the markup
// is the panels' Bootstrap 5 (the dashboard's copy is Tailwind
// over its own Data model), and the conditions live in the
// panel body's state — the schema panels' state model —
// instead of a persisted querySpec. The row structure, the
// wording ("Pick a field…", "+ Add condition", "Remove"), the
// operator labels, the value input hiding for the empty
// checks, and the cap are the dashboard's, unchanged. The
// pure rules are query-conditions.ts (the ported
// applyQueryConditions and its editing helpers); this
// component is a thin shell over them.
//
// The editor sits in the panel's toolbar behind a "Query"
// toggle: closed, it costs one small button (carrying the
// active-condition count when a query is applied); open, the
// condition rows render under the toolbar — the dashboard
// opens a separate builder dialog from its header action;
// the schema panels keep their chrome in the body toolbar
// (the full-toolbar convention), so the builder expands in
// place instead. NEW file (Dec 25, 2026).

import type { ReactElement } from "react";
import {
  MAX_QUERY_CONDITIONS,
  QUERY_CONDITION_OPS,
  activeQueryConditions,
  addQueryCondition,
  patchQueryCondition,
  queryConditionRows,
  queryConditionTakesValue,
  removeQueryCondition,
  type QueryCondition,
  type QueryConditionOp,
} from "./query-conditions";

export function QueryConditionsEditor(props: {
  /** Prefix for the controls' ids/labels — the panel's id, so
   * two panels' editors never collide. */
  idPrefix: string;
  /** The entity's declared field names — the field select's
   * options, generated from the schema (the dashboard
   * generates them from its contract's declared fields). */
  fields: readonly string[];
  conditions: readonly QueryCondition[];
  onChange: (conditions: QueryCondition[]) => void;
  /** The builder's open state, owned by the panel body (the
   * dashboard's builder is likewise a controlled surface —
   * its dialog opens and closes from the panel's controls).
   * Controlled, and hook-free in here, so the component is a
   * pure function of its props: the tests drive its handlers
   * straight off the element tree. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}): ReactElement {
  const rows = queryConditionRows(props.conditions);
  const activeCount = activeQueryConditions(props.conditions).length;
  const setCond = (i: number, patch: Partial<QueryCondition>) =>
    props.onChange(patchQueryCondition(rows, i, patch));

  return (
    <>
      <button
        type="button"
        className="btn btn-sm btn-outline-secondary"
        aria-expanded={props.open}
        aria-label={props.open ? "Hide the query builder" : "Show the query builder"}
        onClick={() => props.onOpenChange(!props.open)}
      >
        Query{activeCount > 0 ? ` (${activeCount})` : ""}
      </button>
      {props.open && (
        <div style={{ flexBasis: "100%" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, margin: "4px 0" }}>
            {rows.map((c, i) => (
              <div key={i} style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <label className="visually-hidden" htmlFor={`${props.idPrefix}-query-field-${i}`}>
                  Condition {i + 1} field
                </label>
                <select
                  id={`${props.idPrefix}-query-field-${i}`}
                  className="form-select form-select-sm w-auto"
                  value={c.field}
                  onChange={(e) => setCond(i, { field: e.target.value })}
                >
                  <option value="">Pick a field…</option>
                  {props.fields.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <label className="visually-hidden" htmlFor={`${props.idPrefix}-query-op-${i}`}>
                  Condition {i + 1} comparison
                </label>
                <select
                  id={`${props.idPrefix}-query-op-${i}`}
                  className="form-select form-select-sm w-auto"
                  value={c.op}
                  onChange={(e) => setCond(i, { op: e.target.value as QueryConditionOp })}
                >
                  {QUERY_CONDITION_OPS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                {queryConditionTakesValue(c.op) && (
                  <>
                    <label className="visually-hidden" htmlFor={`${props.idPrefix}-query-value-${i}`}>
                      Condition {i + 1} value
                    </label>
                    <input
                      id={`${props.idPrefix}-query-value-${i}`}
                      type="text"
                      className="form-control form-control-sm w-auto"
                      value={c.value}
                      placeholder="Value"
                      onChange={(e) => setCond(i, { value: e.target.value })}
                    />
                  </>
                )}
                {rows.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    aria-label={`Remove condition ${i + 1}`}
                    onClick={() => props.onChange(removeQueryCondition(rows, i))}
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              aria-label="Add condition"
              disabled={rows.length >= MAX_QUERY_CONDITIONS}
              onClick={() => props.onChange(addQueryCondition(rows))}
            >
              + Add condition
            </button>
            {props.conditions.length > 0 && (
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                aria-label="Clear the query"
                onClick={() => props.onChange([])}
              >
                Clear query
              </button>
            )}
            <span className="sub">
              {activeCount === 0
                ? "Every condition must match (AND)."
                : `${activeCount} condition${activeCount === 1 ? "" : "s"} applied — every one must match.`}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
