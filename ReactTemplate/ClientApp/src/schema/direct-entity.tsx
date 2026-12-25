// ------------------------------------------------ direct entity
// The DIRECT ENTITY panel (Dec 24, 2026, Phase 3, category 3):
// a slim metadata-driven panel over one schema entity, served
// by the host's automatic Schema endpoints — no hand-written
// MVC master/edit pair behind it. The body:
//
//   - loads its rows with the core's data request
//     (GET {mvcBase}/Schema/Data/{entity}?masterField=&
//     masterValue= — no record cap) — fetch conventions mirror
//     mvc-bodies.tsx: credentials "include", the X-Panel
//     header, a 401 routed to sign-in by handleMvcUnauthorized,
//     and failures going to the library log plus a retry-able
//     error state (PanelErrorState) — never a blank panel;
//   - renders a form generated from the field set
//     (direct-entity-core): inputs per field type, effective-
//     required fields marked, the master link field prefilled
//     and read-only (the panel IS the master's detail);
//   - adds and modifies through the core's save plans (POST /
//     PUT to the same Schema endpoints), validated through
//     entity-mapping's validateRecord before any request;
//   - toggles between the rows list and a CHART of the rows
//     (charts.ts + chart-view.tsx — the Dashboard pattern:
//     groupedCounts statistics, list↔chart toggle, per-panel
//     chart type), bar/line/point/pie over a chosen field;
//   - carries the toolbar QUERY option (Dec 25, 2026, 0.7.0 —
//     the Dashboard Template's query builder integrated as the
//     standard: query-conditions.ts + QueryConditionsEditor):
//     a text filter plus conditions over the entity's declared
//     fields; the list and the chart both render from the
//     filtered rows. Panels opened from related-record buttons
//     are this same body, so they carry it too;
//   - SAVES ITS SETTINGS with the panel (panel-settings.ts,
//     the layout slice): the text filter, the query
//     conditions, the List/Chart view, the chart type, and
//     the chart group field persist with the layout and are
//     restored on reopen and on reload — the Dashboard
//     Template's saved-spec behavior. The form's values and
//     the query editor's open state are NOT settings and stay
//     body-local;
//   - shows the entity's related entities (related-entities.ts)
//     as openers, and a row's "Detail" opens the row as the
//     master of its incoming-related entities where the schema
//     supports it — kept simple: related chips open the related
//     entity (MVC master when hosted, direct panel otherwise).
//
// Which entity the panel hosts rides in the descriptor's
// recordKind, exactly like the mvc bodies; the master rides in
// the descriptor's query slot (direct-entity-core).
//
// NEW file (Dec 24, 2026).

import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import type { BodyProps } from "../panels/bodies";
import { PanelErrorState, PanelStatusLine } from "../panels/mvc-bodies";
import { enqueuePanelRefresh } from "../panels/refresh-queue";
import { subscribeSchemaChanged } from "../panels/panel-events";
import { handleMvcUnauthorized, mvcBaseUrl } from "../panels/mvc-core";
import { libraryLog } from "../store/log";
import { useAppDispatch, useAppSelector } from "../store/store";
import { panelSettingsChanged, selectPanelSettings } from "../store/layoutSlice";
import { panelSettingsView, type PanelSettings } from "./panel-settings";
import { entityByKey, getEntitySchema, masterKeyOf } from "./entity-schema";
import { getEntityMapping, isDateType, isNumericType } from "./entity-mapping";
import {
  buildDataRequest,
  buildSaveRequest,
  directFieldSet,
  masterFromDescriptor,
  type MasterRef,
} from "./direct-entity-core";
import { relatedEntityEntries } from "./related-entities";
import { openSchemaEntity } from "./schema-openers";
import { registerPanelHandle } from "../agent/ask-panels";
import { groupedCounts, pointSeries, resolveChartType, CHART_TYPES, type ChartType } from "./charts";
import { QueryConditionsEditor } from "./QueryConditionsEditor";
import { type QueryCondition } from "./query-conditions";
import { ENTITY_PANEL_MODES, entityModeSwitchPatch, filterEntityPanelRows } from "./entity-panel-modes";
import { ChartView } from "./chart-view";
import { ExportMenu } from "../panels/ExportMenu";
import {
  downloadChartExport,
  downloadEntityExport,
  type ExportFormat,
} from "../panels/export-client";

const PANEL_HEADERS = { "X-Panel": "1" } as const;

type Row = Record<string, unknown>;

function inputTypeFor(fieldType: string): string {
  if (isNumericType(fieldType)) return "number";
  if (fieldType === "date") return "date";
  if (isDateType(fieldType)) return "datetime-local";
  return "text";
}

export function DirectEntityBody(props: BodyProps & { dataViewOnly?: boolean }): ReactElement {
  const doc = getEntitySchema();
  const mapping = getEntityMapping();
  const entityKey = props.descriptor.recordKind ?? "";
  const entity = entityByKey(doc, entityKey);
  const master: MasterRef | null = useMemo(() => masterFromDescriptor(props.descriptor), [props.descriptor]);
  const base = mvcBaseUrl();
  const rootRef = useRef<HTMLElement | null>(null);

  const [rows, setRows] = useState<Row[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The QUERY OPTION (Dec 25, 2026, 0.7.0): the Dashboard
  // Template's toolbar query, integrated as the standard
  // (query-conditions.ts + QueryConditionsEditor) — a text
  // filter over any field plus query-builder conditions over
  // the entity's declared fields, AND-combined. The list AND
  // the chart render from the filtered rows (the dashboard's
  // rule: the chart carries statistics over the same results
  // the list shows). Panels opened from related-record
  // buttons are this same body (schema-openers), so the
  // related panels carry the query option with it.
  // The settings — text filter, conditions, view, chart
  // type, chart group field — are SAVED WITH THE PANEL (the
  // layout slice's panelSettings, keyed by this descriptor's
  // id; panel-settings.ts): every change dispatches, and a
  // reopen or a reload restores them. The landing view is
  // the list (panelSettingsView over the saved view), as it
  // always has been. Only the query editor's open state is
  // body-local.
  const dispatch = useAppDispatch();
  const settings = useAppSelector((s) => selectPanelSettings(s, props.descriptor.id));
  const patchSettings = useCallback(
    (patch: Partial<PanelSettings>) =>
      dispatch(panelSettingsChanged({ panelId: props.descriptor.id, patch })),
    [dispatch, props.descriptor.id],
  );
  const view = panelSettingsView(settings, "list");
  const mode = settings.mode;
  const chartTypeChoice = settings.chartType;
  const chartField = settings.chartField;
  const lookupField = settings.lookupField;
  const filterText = settings.filterText;
  const conditions: QueryCondition[] = settings.conditions;
  const [queryOpen, setQueryOpen] = useState(true);
  const fieldSet = useMemo(
    () => (entity ? directFieldSet(doc, entity, master, mapping) : null),
    [doc, entity, master, mapping],
  );
  const activeLookupField =
    fieldSet?.fields.find((field) => field.name === lookupField)?.name ?? fieldSet?.fields[0]?.name ?? "";
  const effectiveView = mode === "graph" ? "chart" : mode === "view" ? view : "list";
  const filteredRows = useMemo(
    () => filterEntityPanelRows(rows, mode, activeLookupField, filterText, conditions),
    [rows, mode, activeLookupField, filterText, conditions],
  );
  const keyField = entity ? masterKeyOf(entity) : "id";

  const load = useCallback(async () => {
    if (!entity) return;
    setError(null);
    setStatus((s) => (s === "ready" ? s : "loading"));
    try {
      const request = buildDataRequest(base, entity, master);
      const res = await fetch(request.url, { headers: PANEL_HEADERS, credentials: "include" });
      if (handleMvcUnauthorized(res.status, base)) return;
      if (!res.ok) throw new Error(`The MVC app answered ${res.status}.`);
      const data: unknown = await res.json();
      const list = Array.isArray(data)
        ? data
        : isRowList((data as { rows?: unknown })?.rows)
          ? ((data as { rows: Row[] }).rows)
          : null;
      if (!list) throw new Error("the Schema endpoint answered an unexpected shape");
      setRows(list);
      setStatus("ready");
    } catch (e) {
      const message = e instanceof Error ? e.message : "unknown error";
      libraryLog("error", `Direct entity load failed for panel ${props.panelId} (${entity.title}): ${message}.`);
      setStatus("error");
      setError(`Could not load ${entity.title} rows (${message}). Is the ReactTemplate MVC app running at ${base}?`);
    }
  }, [base, entity, master, props.panelId]);

  // This panel's loads go through the REFRESH QUEUE (Dec 24,
  // 2026, Ojas's scope rule): direct entity panel loads are the
  // queue's scope — the initial load, manual refreshes, the
  // post-save reload, and push-triggered refreshes all enqueue
  // (capped, coalesced, per-panel status on the status line
  // below). The panel's WRITES never queue: save() posts
  // immediately on its own path, and only the reload after it
  // enqueues.
  const queuedLoad = useCallback(() => {
    if (entity) enqueuePanelRefresh(props.panelId, entity.title, () => load());
  }, [entity, load, props.panelId]);

  useEffect(() => {
    queuedLoad();
  }, [queuedLoad]);
  useEffect(() => registerPanelHandle(props.panelId, {
    root: () => rootRef.current,
    refresh: queuedLoad,
  }), [props.panelId, queuedLoad]);

  // A server-side change to this entity (the WebSocket push)
  // refreshes the panel — through the queue, like every load
  // here.
  useEffect(() => {
    if (!entity) return;
    return subscribeSchemaChanged(entity.key, queuedLoad);
  }, [entity, queuedLoad]);

  // The form starts from the master link (when any) and, when
  // editing, the row's values as strings.
  const startAdd = useCallback(() => {
    setEditingKey(null);
    setFieldErrors({});
    setValues(master && entity ? { [master.field]: master.value } : {});
  }, [entity, master]);

  useEffect(() => {
    startAdd();
  }, [startAdd]);

  const startEdit = (row: Row) => {
    const next: Record<string, string> = {};
    for (const field of fieldSet?.fields ?? []) {
      const v = row[field.name];
      next[field.name] = v == null ? "" : String(v);
    }
    setValues(next);
    setFieldErrors({});
    setEditingKey(String(row[keyField] ?? ""));
  };

  const save = async () => {
    if (!entity || saving) return;
    const plan = buildSaveRequest(base, entity, values, editingKey, mapping);
    if (!plan.ok) {
      setFieldErrors(plan.errors);
      libraryLog(
        "error",
        `Direct entity save refused on panel ${props.panelId}: ${Object.entries(plan.errors)
          .map(([f, m]) => `${f}: ${m}`)
          .join("; ")}`,
      );
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(plan.request.url, {
        method: plan.request.method,
        headers: { ...PANEL_HEADERS, "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(plan.request.payload),
      });
      if (handleMvcUnauthorized(res.status, base)) return;
      if (!res.ok) throw new Error(`The MVC app answered ${res.status}.`);
      libraryLog("panel", `Direct entity ${entity.key} ${editingKey ? "updated" : "added"} from panel ${props.panelId}.`);
      startAdd();
      // The write itself already executed (immediately, above);
      // the reload it triggers goes through the queue.
      queuedLoad();
    } catch (e) {
      const message = e instanceof Error ? e.message : "unknown error";
      libraryLog("error", `Direct entity save failed on panel ${props.panelId} (${entity.title}): ${message}.`);
      setError(`The save did not go through (${message}). Your entries are still in the form — retry when ready.`);
      setStatus("ready");
    } finally {
      setSaving(false);
    }
  };

  if (!entity || !fieldSet) {
    return (
      <section className="panel-section view-panel-body">
        <div className="section-banner">Direct entity</div>
        <p className="sub" style={{ marginTop: 10 }}>
          This panel names entity “{entityKey}”, which the canonical schema does not carry.
        </p>
      </section>
    );
  }

  const related = relatedEntityEntries(doc, entity.key);
  const groupField =
    chartField || fieldSet.fields.find((f) => f.type === "text" && !f.isKey)?.name || keyField;
  const segments = groupedCounts(filteredRows.map((r) => (r[groupField] == null ? null : String(r[groupField]))));
  const numericFields = fieldSet.fields.filter((f) => isNumericType(f.type));
  const points =
    numericFields.length >= 2 ? pointSeries(filteredRows, numericFields[0]!.name, numericFields[1]!.name) : [];
  const available: ChartType[] = [
    "bar",
    "pie",
    ...(points.length > 0 ? (["point", "line"] as ChartType[]) : []),
  ];
  const chartType = resolveChartType({ chartType: chartTypeChoice }, available);
  const linePoints = segments.map((s, i) => ({ x: i, y: s.value }));

  return (
    <section ref={rootRef} className="panel-section view-panel-body">
      <div className="section-banner">
        {entity.title}
        {master ? ` — of ${master.entityKey} ${master.value}` : ""}
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", margin: "8px 0" }} role="group" aria-label={`Mode for ${entity.title}`}>
        <span className="sub" style={{ fontWeight: 600 }}>Mode</span>
        {ENTITY_PANEL_MODES.map((option) => (
          <button
            key={option.mode}
            type="button"
            className={mode === option.mode ? "btn btn-sm btn-primary" : "btn btn-sm btn-outline-secondary"}
            aria-pressed={mode === option.mode}
            title={option.description}
            onClick={() => patchSettings(entityModeSwitchPatch(option.mode))}
          >
            {option.label}
          </button>
        ))}
        <span className="sub">{ENTITY_PANEL_MODES.find((option) => option.mode === mode)?.description}</span>
      </div>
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
      {status === "loading" && <p className="sub">Loading {entity.title}…</p>}
      {status === "error" && (
        <PanelErrorState
          message={error ?? "Could not load the rows."}
          onRetry={() => enqueuePanelRefresh(props.panelId, entity.title, () => load())}
        />
      )}
      {status !== "error" && (
        <>
          {!props.dataViewOnly && mode === "view" && <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {fieldSet.fields.map((field) => (
                <label key={field.name} style={{ fontSize: 12 }}>
                  {field.name}
                  {field.required ? " *" : ""}{" "}
                  {field.type === "boolean" ? (
                    <select
                      className="form-select form-select-sm"
                      value={values[field.name] ?? ""}
                      disabled={field.source === "master"}
                      onChange={(e) => setValues((v) => ({ ...v, [field.name]: e.target.value }))}
                    >
                      <option value="">—</option>
                      <option value="true">true</option>
                      <option value="false">false</option>
                    </select>
                  ) : (
                    <input
                      type={inputTypeFor(field.type)}
                      className="form-control form-control-sm"
                      value={values[field.name] ?? ""}
                      readOnly={field.source === "master"}
                      onChange={(e) => setValues((v) => ({ ...v, [field.name]: e.target.value }))}
                    />
                  )}
                  {fieldErrors[field.name] && (
                    <span className="save-error" role="alert">
                      {fieldErrors[field.name]}
                    </span>
                  )}
                </label>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, margin: "8px 0" }}>
              <button type="submit" className="btn btn-sm btn-primary" disabled={saving}>
                {saving ? "Saving…" : editingKey ? "Save changes" : "Add"}
              </button>
              {editingKey && (
                <button type="button" className="btn btn-sm btn-outline-secondary" onClick={startAdd}>
                  Cancel edit
                </button>
              )}
            </div>
          </form>}
          <div style={{ display: "flex", gap: 8, margin: "8px 0", flexWrap: "wrap" }}>
            {mode === "view" && (
              <>
                <button
                  type="button"
                  className={view === "list" ? "btn btn-sm btn-primary" : "btn btn-sm btn-outline-secondary"}
                  onClick={() => patchSettings({ view: "list" })}
                >
                  List
                </button>
                <button
                  type="button"
                  className={view === "chart" ? "btn btn-sm btn-primary" : "btn btn-sm btn-outline-secondary"}
                  onClick={() => patchSettings({ view: "chart" })}
                >
                  Chart
                </button>
              </>
            )}
            {mode === "lookup" && (
              <select
                className="form-select form-select-sm w-auto"
                aria-label={`Lookup field for ${entity.title}`}
                value={activeLookupField}
                onChange={(e) => patchSettings({ lookupField: e.target.value })}
              >
                {fieldSet.fields.map((field) => <option key={field.name} value={field.name}>{field.name}</option>)}
              </select>
            )}
            <input
              type="text"
              className="form-control form-control-sm w-auto"
              aria-label={mode === "lookup" ? `Look up ${entity.title} by ${activeLookupField}` : `Search ${entity.title} fields`}
              placeholder={mode === "lookup" ? `Lookup ${activeLookupField}…` : mode === "search" ? "Search every field…" : "Filter rows…"}
              value={filterText}
              onChange={(e) => patchSettings({ filterText: e.target.value })}
            />
            <QueryConditionsEditor
              idPrefix={props.panelId}
              fields={fieldSet.fields.map((f) => f.name)}
              conditions={conditions}
              onChange={(next) => patchSettings({ conditions: next })}
              open={queryOpen}
              onOpenChange={setQueryOpen}
            />
            <span className="sub">
              {filteredRows.length} of {rows.length} rows
            </span>
            {/* The subtle download icon (Dec 24, 2026): list
                view exports the entity's full set; chart view
                exports the chart REPORT (chart + summary +
                the full underlying list). */}
            <ExportMenu
              formats={["xlsx", "docx", "pdf"]}
              tooltip={effectiveView === "chart" ? "Download chart report" : "Download data"}
              onExport={async (format: ExportFormat) => {
                const columns = fieldSet.fields.map((f) => f.name);
                const tableRows = filteredRows.map((r) => columns.map((c) => r[c] ?? null));
                if (effectiveView === "chart") {
                  await downloadChartExport(
                    `${entity.title} by ${groupField}`,
                    chartType,
                    segments,
                    columns,
                    tableRows,
                    format,
                  );
                } else if (format === "pdf") {
                  await downloadChartExport(entity.title, chartType, segments, columns, tableRows, "pdf");
                } else {
                  await downloadEntityExport(
                    entity.key,
                    format,
                    master ? { field: master.field, value: master.value } : null,
                  );
                }
              }}
            />
            {effectiveView === "chart" && (
              <>
                <select
                  className="form-select form-select-sm w-auto"
                  aria-label="Chart type"
                  value={chartType}
                  onChange={(e) => patchSettings({ chartType: e.target.value })}
                >
                  {CHART_TYPES.filter((t) => available.includes(t)).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                {(chartType === "bar" || chartType === "pie" || chartType === "line") && (
                  <select
                    className="form-select form-select-sm w-auto"
                    aria-label="Group field"
                    value={groupField}
                    onChange={(e) => patchSettings({ chartField: e.target.value })}
                  >
                    {fieldSet.fields.map((f) => (
                      <option key={f.name} value={f.name}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                )}
              </>
            )}
          </div>
          {effectiveView === "chart" ? (
            <ChartView
              type={chartType}
              segments={chartType === "point" ? undefined : segments}
              points={chartType === "point" ? points : chartType === "line" ? linePoints : undefined}
              title={`${entity.title} by ${groupField}`}
            />
          ) : rows.length === 0 ? (
            <p className="sub">No rows yet.</p>
          ) : filteredRows.length === 0 ? (
            <p className="sub">No records match this query.</p>
          ) : (
            <table className="table table-sm table-striped align-middle">
              <thead>
                <tr>
                  {fieldSet.fields.map((f) => (
                    <th key={f.name}>{f.name}</th>
                  ))}
                  {!props.dataViewOnly && mode === "view" && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, i) => (
                  <tr key={String(row[keyField] ?? i)}>
                    {fieldSet.fields.map((f) => (
                      <td key={f.name}>{row[f.name] == null ? "—" : String(row[f.name])}</td>
                    ))}
                    {!props.dataViewOnly && mode === "view" && <td>
                      <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => startEdit(row)}>
                        Modify
                      </button>
                    </td>}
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

function isRowList(value: unknown): value is Row[] {
  return Array.isArray(value);
}
