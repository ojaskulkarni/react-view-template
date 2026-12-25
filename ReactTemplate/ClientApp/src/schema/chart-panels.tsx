// --------------------------------------- chart panels (body)
// The schema CHART panels (Dec 24, 2026): predefined panels
// (category 1 — full toolbar) that chart one schema entity's
// rows as monthly sums. Two are registered (layoutSlice's
// PANEL_REGISTRY) and both open in the DEFAULT LAYOUT:
//
//   - Ledger Chart (panelId "ledger-chart"): entry amounts
//     (forecast + adjustment) by month of entry_date.
//   - Monthly Expenses (panelId "expense-chart"):
//     paymentRecord amounts by month paid.
//
// The body follows the direct entity panel's conventions
// (direct-entity.tsx): rows load from the host's Schema data
// endpoint (GET {mvcBase}/Schema/Data/{entity} — the COMPLETE
// set, no record cap) THROUGH THE REFRESH QUEUE (chart-panel
// loads are the queue's scope: capped, coalesced, per-panel
// status on the status line; the panel's own state stays
// interactive while a load waits or runs); a server push for
// the entity re-queues a refresh; failures land in the library
// log plus a retry-able error state — never a blank panel.
//
// The FULL TOOLBAR (predefined category): chart-type picker
// (bar / line / point / pie — every type charts.ts renders),
// text filter over the rows, queued Refresh, and the subtle
// download icon with the format menu (chart report .xlsx /
// .docx / .pdf — export-client's downloadChartExport, the full
// underlying rows riding along). The chart itself is the
// shell's dependency-free SVG (chart-view.tsx), the Dashboard
// Template's grouped-statistics pattern without its Recharts
// dependency (the standing no-new-dependencies rule).
//
// EXTENDED Dec 25, 2026 (0.7.0 — the Dashboard Template's
// query option, integrated as the standard): the toolbar
// gains the QUERY option (QueryConditionsEditor over
// query-conditions.ts — the dashboard query builder's
// conditions over the entity's declared fields, AND-combined
// with the text filter) and the dashboard's list↔chart
// relationship: a List/Chart toggle (the panel opens on the
// chart, as it always has), the rows as a table in List view,
// and the chart's legend groups as buttons — clicking a month
// brings up the list filtered to that group ("show all"
// clears it). Segments and the export's rows derive from the
// query-filtered set, so chart, list, and report can never
// disagree. And the panel's SETTINGS SAVE with the panel
// (panel-settings.ts, the layout slice): the text filter, the
// query conditions, the view, the chart type, and the group
// lens persist with the layout and are restored on reopen and
// on reload — the dashboard's saved-spec behavior. Only the
// query editor's open state stays body-local.
//
// NEW file (Dec 24, 2026).

import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import type { BodyProps } from "../panels/bodies";
import { PanelErrorState, PanelStatusLine } from "../panels/mvc-bodies";
import { ExportMenu } from "../panels/ExportMenu";
import { downloadChartExport, type ExportFormat } from "../panels/export-client";
import { enqueuePanelRefresh } from "../panels/refresh-queue";
import { subscribeSchemaChanged } from "../panels/panel-events";
import { handleMvcUnauthorized, mvcBaseUrl } from "../panels/mvc-core";
import { libraryLog } from "../store/log";
import { useAppDispatch, useAppSelector } from "../store/store";
import { panelSettingsChanged, selectPanelSettings } from "../store/layoutSlice";
import { panelSettingsView, type PanelSettings } from "./panel-settings";
import { entityByKey, getEntitySchema } from "./entity-schema";
import { buildDataRequest } from "./direct-entity-core";
import {
  CHART_PANEL_SPECS,
  chartValueFieldOptions,
  DEFAULT_CHART_VALUE_FIELD,
  filterChartRows,
  filterRowsByMonth,
  monthlySumSegments,
  type ChartRow,
} from "./chart-panels-core";
import { QueryConditionsEditor } from "./QueryConditionsEditor";
import {
  applyQueryConditions,
  queryConditionsApplied,
  type QueryCondition,
} from "./query-conditions";
import { CHART_TYPES, resolveChartType } from "./charts";
import { ChartView } from "./chart-view";
import { relatedEntityEntries } from "./related-entities";
import { openSchemaEntity } from "./schema-openers";
import { registerPanelHandle } from "../agent/ask-panels";

const PANEL_HEADERS = { "X-Panel": "1" } as const;

export function SchemaChartBody(props: BodyProps): ReactElement {
  const doc = getEntitySchema();
  const spec = props.descriptor.panelId ? CHART_PANEL_SPECS[props.descriptor.panelId] : undefined;
  const entity = spec ? entityByKey(doc, spec.entityKey) : undefined;
  const base = mvcBaseUrl();
  const rootRef = useRef<HTMLElement | null>(null);

  const [rows, setRows] = useState<ChartRow[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  // The QUERY OPTION (Dec 25, 2026, 0.7.0): the Dashboard
  // Template's query-builder conditions over the entity's
  // declared fields (query-conditions.ts — the ported
  // standard), plus its list↔chart relationship: the panel
  // gains the List view the dashboard's query panels carry
  // beside the chart, and clicking a chart group (a month in
  // the legend) brings up the list filtered to that group.
  // The settings themselves — text filter, conditions, view,
  // chart type, group lens — are SAVED WITH THE PANEL (the
  // layout slice's panelSettings, keyed by this descriptor's
  // id; panel-settings.ts): every change dispatches, and a
  // reopen or a reload restores them. The landing view is the
  // chart (panelSettingsView over the saved view), as it
  // always has been. Only the query editor's open state is
  // body-local — a builder dialog's openness is not a setting.
  const dispatch = useAppDispatch();
  const settings = useAppSelector((s) => selectPanelSettings(s, props.descriptor.id));
  const patchSettings = useCallback(
    (patch: Partial<PanelSettings>) =>
      dispatch(panelSettingsChanged({ panelId: props.descriptor.id, patch })),
    [dispatch, props.descriptor.id],
  );
  const chartTypeChoice = settings.chartType;
  const filterText = settings.filterText;
  const conditions: QueryCondition[] = settings.conditions;
  const view = panelSettingsView(settings, "chart");
  const monthFilter = settings.monthFilter;
  const [queryOpen, setQueryOpen] = useState(true);

  const load = useCallback(async () => {
    if (!spec || !entity) return;
    setError(null);
    setStatus((s) => (s === "ready" ? s : "loading"));
    try {
      const request = buildDataRequest(base, entity, null);
      const res = await fetch(request.url, { headers: PANEL_HEADERS, credentials: "include" });
      if (handleMvcUnauthorized(res.status, base)) return;
      if (!res.ok) throw new Error(`The MVC app answered ${res.status}.`);
      const data: unknown = await res.json();
      const list = Array.isArray(data)
        ? (data as ChartRow[])
        : Array.isArray((data as { rows?: unknown })?.rows)
          ? ((data as { rows: ChartRow[] }).rows)
          : null;
      if (!list) throw new Error("the Schema endpoint answered an unexpected shape");
      setRows(list);
      setStatus("ready");
    } catch (e) {
      const message = e instanceof Error ? e.message : "unknown error";
      libraryLog("error", `Chart load failed for panel ${props.panelId} (${spec.title}): ${message}.`);
      setStatus("error");
      setError(`Could not load ${spec.title} data (${message}). Is the ReactTemplate MVC app running at ${base}?`);
    }
  }, [base, entity, spec, props.panelId]);

  // Chart-panel loads are the refresh queue's scope (Dec 24,
  // 2026): the initial load, the toolbar Refresh, and
  // push-triggered refreshes all enqueue under this panel's id.
  const queuedLoad = useCallback(() => {
    if (spec) enqueuePanelRefresh(props.panelId, spec.title, () => load());
  }, [spec, load, props.panelId]);

  useEffect(() => {
    queuedLoad();
  }, [queuedLoad]);
  useEffect(() => registerPanelHandle(props.panelId, {
    root: () => rootRef.current,
    refresh: queuedLoad,
  }), [props.panelId, queuedLoad]);

  // A server-side change to this entity (the WebSocket push)
  // refreshes the chart — through the queue, like every load.
  useEffect(() => {
    if (!spec) return;
    return subscribeSchemaChanged(spec.entityKey, queuedLoad);
  }, [spec, queuedLoad]);

  const filteredRows = useMemo(
    () => applyQueryConditions(filterChartRows(rows, filterText), conditions),
    [rows, filterText, conditions],
  );
  const valueFieldOptions = useMemo(
    () => spec && entity ? chartValueFieldOptions(spec, entity.fields) : [],
    [spec, entity],
  );
  const requestedValueField = settings.chartField || DEFAULT_CHART_VALUE_FIELD;
  const selectedValueField = valueFieldOptions.find((option) => option.value === requestedValueField) ?? valueFieldOptions[0];
  const chartSpec = useMemo(
    () => spec && selectedValueField ? { ...spec, valueFields: selectedValueField.valueFields } : spec,
    [spec, selectedValueField],
  );
  const segments = useMemo(
    () => (chartSpec ? monthlySumSegments(filteredRows, chartSpec) : []),
    [chartSpec, filteredRows],
  );
  const listRows = useMemo(
    () => (chartSpec ? filterRowsByMonth(filteredRows, chartSpec, monthFilter) : filteredRows),
    [chartSpec, filteredRows, monthFilter],
  );
  const queryApplied = filterText.trim() !== "" || queryConditionsApplied(conditions);
  const chartType = resolveChartType({ chartType: chartTypeChoice }, [...CHART_TYPES]);
  const linePoints = segments.map((s, i) => ({ x: i, y: s.value }));

  if (!spec || !entity) {
    return (
      <section ref={rootRef} className="panel-section view-panel-body">
        <div className="section-banner">Chart</div>
        <p className="sub" style={{ marginTop: 10 }}>
          This panel names chart “{props.descriptor.panelId ?? ""}”, which the shell does not carry.
        </p>
      </section>
    );
  }

  const related = relatedEntityEntries(doc, entity.key);
  const columns = entity.fields.map((f) => f.name);
  const tableRows = filteredRows.map((r) => columns.map((c) => r[c] ?? null));
  const loading = status === "loading";

  return (
    <section ref={rootRef} className="panel-section view-panel-body">
      <div className="section-banner">{spec.title}</div>
      {related.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "8px 0" }}>
          <span className="sub">Related:</span>
          {related.map((entry) => (
            <button
              key={`${entry.direction}-${entry.entityKey}-${entry.field}`}
              type="button"
              className="btn btn-sm btn-outline-secondary"
              title={entry.direction === "outgoing" ? `Referenced via ${entry.field}` : `References this via ${entry.field}`}
              onClick={() => openSchemaEntity(doc, entry.entityKey)}
            >
              {entry.viaLabel}
            </button>
          ))}
        </div>
      )}
      <PanelStatusLine panelId={props.panelId} />
      {/* The full toolbar: the List/Chart toggle, chart type,
          row filter, the QUERY option (the Dashboard Template's
          query builder over the entity's declared fields —
          0.7.0), queued refresh, and the download icon + format
          menu (the chart report in every format). */}
      <div style={{ display: "flex", gap: 8, margin: "8px 0", flexWrap: "wrap", alignItems: "center" }}>
        <div className="btn-group" role="group" aria-label={`View for ${spec.title}`}>
          <button
            type="button"
            className={view === "list" ? "btn btn-sm btn-primary" : "btn btn-sm btn-outline-secondary"}
            aria-pressed={view === "list"}
            onClick={() => patchSettings({ view: "list" })}
          >
            List
          </button>
          <button
            type="button"
            className={view === "chart" ? "btn btn-sm btn-primary" : "btn btn-sm btn-outline-secondary"}
            aria-pressed={view === "chart"}
            onClick={() => patchSettings({ view: "chart" })}
          >
            Chart
          </button>
        </div>
        {view === "chart" && (
          <>
            <select
              className="form-select form-select-sm w-auto"
              aria-label="Chart type"
              value={chartType}
              onChange={(e) => patchSettings({ chartType: e.target.value })}
            >
              {CHART_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <label className="d-inline-flex align-items-center gap-1">
              <span className="sub">Value</span>
              <select
                className="form-select form-select-sm w-auto"
                aria-label={`${spec.title} value field`}
                value={selectedValueField?.value ?? DEFAULT_CHART_VALUE_FIELD}
                onChange={(e) => patchSettings({
                  chartField: e.target.value === DEFAULT_CHART_VALUE_FIELD ? "" : e.target.value,
                })}
              >
                {valueFieldOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
          </>
        )}
        <input
          type="text"
          className="form-control form-control-sm w-auto"
          aria-label={`Filter ${entity.title} rows`}
          placeholder="Filter rows…"
          value={filterText}
          onChange={(e) => patchSettings({ filterText: e.target.value })}
        />
        <QueryConditionsEditor
          idPrefix={props.panelId}
          fields={columns}
          conditions={conditions}
          onChange={(next) => patchSettings({ conditions: next })}
          open={queryOpen}
          onOpenChange={setQueryOpen}
        />
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={queuedLoad}>
          Refresh
        </button>
        <ExportMenu
          formats={["xlsx", "docx", "pdf"]}
          tooltip="Download chart report"
          onExport={async (format: ExportFormat) => {
            await downloadChartExport(spec.title, chartType, segments, columns, tableRows, format);
          }}
        />
        <span className="sub">
          {view === "list" ? (
            <>
              {listRows.length} of {rows.length} rows
              {monthFilter && (
                <>
                  {" "}
                  in group “{monthFilter}” (
                  <button type="button" className="link-btn" onClick={() => patchSettings({ monthFilter: "" })}>
                    show all
                  </button>
                  )
                </>
              )}
            </>
          ) : (
            <>
              {filteredRows.length} of {rows.length} rows · {segments.length} months
            </>
          )}
        </span>
      </div>
      {status === "error" ? (
        <PanelErrorState message={error ?? "Could not load the rows."} onRetry={queuedLoad} />
      ) : (
        <>
          {loading && (
            <div className="panel-processing" role="status" aria-live="polite">
              <span className="panel-processing-spinner" aria-hidden="true" />
              <span>Loading {spec.title}…</span>
            </div>
          )}
          {view === "chart" ? (
            <ChartView
              type={chartType}
              segments={segments}
              points={chartType === "point" || chartType === "line" ? linePoints : undefined}
              title={spec.title}
              onSegmentSelect={(label) => {
                patchSettings({ monthFilter: label, view: "list" });
              }}
            />
          ) : listRows.length === 0 ? (
            <p className="sub">{queryApplied || monthFilter ? "No records match this query." : "No rows yet."}</p>
          ) : (
            <table className="table table-sm table-striped align-middle">
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {listRows.map((row, i) => (
                  <tr key={i}>
                    {columns.map((c) => (
                      <td key={c}>{row[c] == null ? "—" : String(row[c])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
