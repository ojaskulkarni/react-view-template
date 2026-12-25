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
// NEW file (Dec 24, 2026).

import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import type { BodyProps } from "../panels/bodies";
import { PanelErrorState, PanelStatusLine } from "../panels/mvc-bodies";
import { ExportMenu } from "../panels/ExportMenu";
import { downloadChartExport, type ExportFormat } from "../panels/export-client";
import { enqueuePanelRefresh } from "../panels/refresh-queue";
import { subscribeSchemaChanged } from "../panels/panel-events";
import { handleMvcUnauthorized, mvcBaseUrl } from "../panels/mvc-core";
import { libraryLog } from "../store/log";
import { entityByKey, getEntitySchema } from "./entity-schema";
import { buildDataRequest } from "./direct-entity-core";
import { CHART_PANEL_SPECS, filterChartRows, monthlySumSegments, type ChartRow } from "./chart-panels-core";
import { CHART_TYPES, resolveChartType, type ChartType } from "./charts";
import { ChartView } from "./chart-view";
import { relatedEntityEntries } from "./related-entities";
import { openSchemaEntity } from "./schema-openers";

const PANEL_HEADERS = { "X-Panel": "1" } as const;

export function SchemaChartBody(props: BodyProps): ReactElement {
  const doc = getEntitySchema();
  const spec = props.descriptor.panelId ? CHART_PANEL_SPECS[props.descriptor.panelId] : undefined;
  const entity = spec ? entityByKey(doc, spec.entityKey) : undefined;
  const base = mvcBaseUrl();

  const [rows, setRows] = useState<ChartRow[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [chartTypeChoice, setChartTypeChoice] = useState<ChartType>("bar");
  const [filterText, setFilterText] = useState("");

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

  // A server-side change to this entity (the WebSocket push)
  // refreshes the chart — through the queue, like every load.
  useEffect(() => {
    if (!spec) return;
    return subscribeSchemaChanged(spec.entityKey, queuedLoad);
  }, [spec, queuedLoad]);

  const filteredRows = useMemo(() => filterChartRows(rows, filterText), [rows, filterText]);
  const segments = useMemo(
    () => (spec ? monthlySumSegments(filteredRows, spec) : []),
    [spec, filteredRows],
  );
  const chartType = resolveChartType({ chartType: chartTypeChoice }, [...CHART_TYPES]);
  const linePoints = segments.map((s, i) => ({ x: i, y: s.value }));

  if (!spec || !entity) {
    return (
      <section className="panel-section view-panel-body">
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
    <section className="panel-section view-panel-body">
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
      {/* The full toolbar: chart type, row filter, queued
          refresh, and the download icon + format menu (the
          chart report in every format). */}
      <div style={{ display: "flex", gap: 8, margin: "8px 0", flexWrap: "wrap", alignItems: "center" }}>
        <select
          className="form-select form-select-sm w-auto"
          aria-label="Chart type"
          value={chartType}
          onChange={(e) => setChartTypeChoice(e.target.value as ChartType)}
        >
          {CHART_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <input
          type="text"
          className="form-control form-control-sm w-auto"
          aria-label={`Filter ${entity.title} rows`}
          placeholder="Filter rows…"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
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
          {filteredRows.length} of {rows.length} rows · {segments.length} months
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
          <ChartView
            type={chartType}
            segments={chartType === "bar" || chartType === "pie" ? segments : undefined}
            points={chartType === "point" || chartType === "line" ? linePoints : undefined}
            title={spec.title}
          />
        </>
      )}
    </section>
  );
}
