// ---------------------------------- panel settings
// PanelHost 0.7.0 (Dec 25, 2026): the SAVED SETTINGS — the
// second half of the Dashboard Template integration. In the
// dashboard a panel's query spec is saved with the panel and
// restored on reopen/reload; here the schema panels' toolbar
// query (text filter + query-builder conditions), view, and
// chart settings persist in the LAYOUT slice (the persisted
// slice), keyed by panel descriptor id. Pinned here:
//
//   - panel-settings.ts — the sanitize trust boundary
//     (malformed persisted values fall back field by field,
//     conditions are validated against the dashboard op
//     vocabulary and capped), the patch merge, and the view
//     landing rule (a saved view wins; an unpicked view falls
//     back to the body's own landing default).
//   - the layout slice's half: panelSettingsChanged writes a
//     sanitized entry per panel id and touches nothing else
//     (the envelope is reference-identical after a write);
//     patches accumulate; selectPanelSettings reads defaults
//     for an unsaved panel and survives a state that predates
//     the field; layoutReset clears the saved settings with
//     the arrangement.
//   - the persistence round trip: a JSON serialize/parse of
//     the layout state (what redux-persist storage does)
//     restores the settings intact.
//   - the bodies' wiring, structurally: both schema bodies
//     read their settings through the selector and write
//     through the action — no body-local useState carries a
//     saved setting any more.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  DEFAULT_PANEL_SETTINGS,
  mergePanelSettings,
  panelSettingsView,
  sanitizePanelSettings,
  type PanelSettings,
} from "../src/schema/panel-settings";
import type { QueryCondition } from "../src/schema/query-conditions";
import layoutReducer, {
  layoutReset,
  panelSettingsChanged,
  selectPanelSettings,
  type LayoutState,
} from "../src/store/layoutSlice";

const initLayout = (): LayoutState => layoutReducer(undefined, { type: "@@init" });

const cond = (field: string, op: QueryCondition["op"], value: string): QueryCondition => ({
  field,
  op,
  value,
});

describe("sanitizePanelSettings", () => {
  test("a non-record reads as the defaults", () => {
    expect(sanitizePanelSettings(null)).toEqual(DEFAULT_PANEL_SETTINGS);
    expect(sanitizePanelSettings(undefined)).toEqual(DEFAULT_PANEL_SETTINGS);
    expect(sanitizePanelSettings("nope")).toEqual(DEFAULT_PANEL_SETTINGS);
    expect(sanitizePanelSettings([1, 2])).toEqual(DEFAULT_PANEL_SETTINGS);
  });

  test("a partial object completes from the defaults, field by field", () => {
    const s = sanitizePanelSettings({ filterText: "rent" });
    expect(s.mode).toBe("view");
    expect(s.lookupField).toBe("");
    expect(s.filterText).toBe("rent");
    expect(s.conditions).toEqual([]);
    expect(s.view).toBeNull();
    expect(s.chartType).toBe("bar");
    expect(s.chartField).toBe("");
    expect(s.chartSeriesField).toBe("");
    expect(s.chartMeasureField).toBe("");
    expect(s.chartXField).toBe("");
    expect(s.chartYField).toBe("");
    expect(s.monthFilter).toBe("");
  });

  test("malformed fields fall back individually, good ones survive", () => {
    const s = sanitizePanelSettings({
      mode: "unknown",
      lookupField: "status",
      filterText: 42,
      view: "sideways",
      chartType: "",
      chartField: "status",
      chartSeriesField: "category",
      chartMeasureField: "amount",
      chartXField: "period_id",
      chartYField: "forecast",
      monthFilter: "2026-12",
    });
    expect(s.mode).toBe("view");
    expect(s.lookupField).toBe("status");
    expect(s.filterText).toBe("");
    expect(s.view).toBeNull();
    expect(s.chartType).toBe("bar");
    expect(s.chartField).toBe("status");
    expect(s.chartSeriesField).toBe("category");
    expect(s.chartMeasureField).toBe("amount");
    expect(s.chartXField).toBe("period_id");
    expect(s.chartYField).toBe("forecast");
    expect(s.monthFilter).toBe("2026-12");
  });

  test("the saved view is kept when it is a real view", () => {
    expect(sanitizePanelSettings({ view: "chart" }).view).toBe("chart");
    expect(sanitizePanelSettings({ view: "list" }).view).toBe("list");
  });

  test("the entity mode and Lookup field persist with the panel settings", () => {
    const s = sanitizePanelSettings({ mode: "lookup", lookupField: "company" });
    expect(s.mode).toBe("lookup");
    expect(s.lookupField).toBe("company");
  });

  test("conditions are validated: bad shapes and unknown ops drop, good ones stay", () => {
    const s = sanitizePanelSettings({
      conditions: [
        cond("item", "contains", "rent"),
        { field: "item", op: "regex", value: "x" },
        { field: 7, op: "equals", value: "x" },
        { field: "status", op: "equals" },
        "junk",
        cond("status", "notempty", ""),
      ],
    });
    expect(s.conditions).toEqual([cond("item", "contains", "rent"), cond("status", "notempty", "")]);
  });

  test("conditions are capped at the builder's cap", () => {
    const many = Array.from({ length: 12 }, (_, i) => cond(`f${i}`, "contains", "x"));
    expect(sanitizePanelSettings({ conditions: many }).conditions).toHaveLength(8);
  });

  test("the result shares no references with the input", () => {
    const input = { conditions: [cond("a", "equals", "1")] };
    const s = sanitizePanelSettings(input);
    s.conditions.push(cond("b", "equals", "2"));
    expect(input.conditions).toHaveLength(1);
  });
});

describe("mergePanelSettings + panelSettingsView", () => {
  test("a patch merges over the current settings and sanitizes the whole", () => {
    const current: PanelSettings = {
      ...DEFAULT_PANEL_SETTINGS,
      filterText: "rent",
      view: "chart",
    };
    const next = mergePanelSettings(current, { conditions: [cond("status", "equals", "paid")] });
    expect(next.filterText).toBe("rent");
    expect(next.view).toBe("chart");
    expect(next.conditions).toEqual([cond("status", "equals", "paid")]);
  });

  test("the saved view wins over either landing default", () => {
    const saved: PanelSettings = { ...DEFAULT_PANEL_SETTINGS, view: "list" };
    expect(panelSettingsView(saved, "chart")).toBe("list");
    expect(panelSettingsView(saved, "list")).toBe("list");
  });

  test("an unpicked view falls back to the body's landing default", () => {
    expect(panelSettingsView(DEFAULT_PANEL_SETTINGS, "chart")).toBe("chart");
    expect(panelSettingsView(DEFAULT_PANEL_SETTINGS, "list")).toBe("list");
  });
});

describe("the layout slice's saved settings", () => {
  test("a fresh state has no saved settings and reads defaults per panel", () => {
    const s = initLayout();
    expect(s.panelSettings).toEqual({});
    expect(selectPanelSettings({ layout: s }, "view-ledger-chart")).toEqual(DEFAULT_PANEL_SETTINGS);
    expect(selectPanelSettings({ layout: s }, "view-ledger-chart"))
      .toBe(selectPanelSettings({ layout: s }, "view-ledger-chart"));
  });

  test("panelSettingsChanged writes the panel's entry, keyed by descriptor id", () => {
    const s = layoutReducer(
      initLayout(),
      panelSettingsChanged({
        panelId: "view-ledger-chart",
        patch: { filterText: "rent", conditions: [cond("item", "contains", "rent")] },
      }),
    );
    const read = selectPanelSettings({ layout: s }, "view-ledger-chart");
    expect(read).toBe(selectPanelSettings({ layout: s }, "view-ledger-chart"));
    expect(read.filterText).toBe("rent");
    expect(read.conditions).toEqual([cond("item", "contains", "rent")]);
    // Another panel's settings are untouched — still defaults.
    expect(selectPanelSettings({ layout: s }, "view-expense-chart")).toEqual(DEFAULT_PANEL_SETTINGS);
  });

  test("patches accumulate over the saved entry", () => {
    let s = initLayout();
    s = layoutReducer(s, panelSettingsChanged({ panelId: "p1", patch: { filterText: "a" } }));
    s = layoutReducer(s, panelSettingsChanged({ panelId: "p1", patch: { view: "chart" } }));
    s = layoutReducer(s, panelSettingsChanged({ panelId: "p1", patch: { mode: "graph", lookupField: "status" } }));
    const read = selectPanelSettings({ layout: s }, "p1");
    expect(read.filterText).toBe("a");
    expect(read.view).toBe("chart");
    expect(read.mode).toBe("graph");
    expect(read.lookupField).toBe("status");
  });

  test("a settings write touches nothing else — the envelope is reference-identical", () => {
    const before = initLayout();
    const after = layoutReducer(
      before,
      panelSettingsChanged({ panelId: "p1", patch: { filterText: "x" } }),
    );
    expect(after.envelope).toBe(before.envelope);
    expect(after.panelHistory).toBe(before.panelHistory);
    expect(after.layoutMode).toBe(before.layoutMode);
  });

  test("a malformed patch is sanitized on the way in", () => {
    const s = layoutReducer(
      initLayout(),
      panelSettingsChanged({
        panelId: "p1",
        patch: { conditions: [{ field: "a", op: "bogus" as never, value: "1" }] },
      }),
    );
    expect(selectPanelSettings({ layout: s }, "p1").conditions).toEqual([]);
  });

  test("the selector survives a state that predates the field", () => {
    const { panelSettings: _dropped, ...rest } = initLayout();
    const old = rest as LayoutState;
    expect(
      selectPanelSettings({ layout: old }, "p1"),
    ).toEqual(DEFAULT_PANEL_SETTINGS);
  });

  test("layoutReset clears the saved settings with the arrangement", () => {
    let s = initLayout();
    s = layoutReducer(s, panelSettingsChanged({ panelId: "p1", patch: { filterText: "x" } }));
    s = layoutReducer(s, layoutReset());
    expect(s.panelSettings).toEqual({});
    expect(selectPanelSettings({ layout: s }, "p1")).toEqual(DEFAULT_PANEL_SETTINGS);
  });

  test("the persistence round trip: JSON out and back restores the settings", () => {
    let s = initLayout();
    s = layoutReducer(
      s,
      panelSettingsChanged({
        panelId: "view-ledger-chart",
        patch: {
          filterText: "rent",
          conditions: [cond("status", "equals", "paid")],
          view: "list",
          chartType: "pie",
          chartField: "category",
          chartSeriesField: "status",
          chartMeasureField: "forecast",
          chartXField: "amount",
          chartYField: "forecast",
          monthFilter: "2026-12",
        },
      }),
    );
    // What redux-persist does with the layout slice: serialize
    // to storage, parse it back on the next launch.
    const revived = JSON.parse(JSON.stringify(s)) as LayoutState;
    expect(selectPanelSettings({ layout: revived }, "view-ledger-chart")).toEqual({
      mode: "view",
      lookupField: "",
      filterText: "rent",
      conditions: [cond("status", "equals", "paid")],
      view: "list",
      chartType: "pie",
      chartField: "category",
      chartSeriesField: "status",
      chartMeasureField: "forecast",
      chartXField: "amount",
      chartYField: "forecast",
      monthFilter: "2026-12",
    });
  });
});

describe("the bodies' wiring (structural)", () => {
  const chartBody = readFileSync(new URL("../src/schema/chart-panels.tsx", import.meta.url), "utf8");
  const entityBody = readFileSync(
    new URL("../src/schema/direct-entity.tsx", import.meta.url),
    "utf8",
  );

  test("both bodies read settings through the selector and write through the action", () => {
    for (const src of [chartBody, entityBody]) {
      expect(src).toContain("selectPanelSettings");
      expect(src).toContain("panelSettingsChanged");
      expect(src).toContain("panelSettingsView");
    }
  });

  test("neither body keeps a saved setting in body-local state", () => {
    for (const src of [chartBody, entityBody]) {
      expect(src).not.toContain("useState<QueryCondition[]>");
      expect(src).not.toContain('useState<"list" | "chart">');
      expect(src).not.toContain('useState<"chart" | "list">');
    }
    expect(chartBody).not.toContain("useState<ChartType>");
    expect(entityBody).not.toContain("useState<ChartType>");
  });

  test("the chart body lands on the chart, the entity body on the list", () => {
    expect(chartBody).toContain('panelSettingsView(settings, "chart")');
    expect(entityBody).toContain('panelSettingsView(settings, "list")');
  });

  test("chart and entity field-query builders are visible on first open", () => {
    expect(chartBody).toContain("const [queryOpen, setQueryOpen] = useState(true)");
    expect(entityBody).toContain("const [queryOpen, setQueryOpen] = useState(true)");
    expect(chartBody).toContain("fields={columns}");
    expect(entityBody).toContain("fields={fieldSet.fields.map((f) => f.name)}");
  });

  test("entity chart category, series, and numeric measure controls use the filtered schema rows", () => {
    expect(entityBody).toContain('aria-label="Chart category field"');
    expect(entityBody).toContain('aria-label="Chart series field"');
    expect(entityBody).toContain('aria-label="Chart numeric measure"');
    expect(entityBody).toContain('aria-label="Chart X-axis field"');
    expect(entityBody).toContain('aria-label="Chart Y-axis field"');
    expect(entityBody).toContain("aggregateChartRows(filteredRows, groupField, seriesField, measureField)");
  });
});
