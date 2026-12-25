// ---------------------------------- panel list filters
// (render + handler half) — PanelHost 0.7.0 (Dec 25, 2026).
// Server-rendered markup of the real components, the
// chart-view.test.tsx pattern, plus handler drives: both
// components under test are hook-free pure functions of
// their props (the editor's open state is controlled, owned
// by the panel body), so a test can call the component,
// walk the returned element tree, and invoke a control's
// handler with a fake event — pinning what the handler
// emits without a DOM.
//
//   - QueryConditionsEditor: the toolbar QUERY option —
//     closed it is one "Query" toggle button (carrying the
//     active-condition count); open it is the Dashboard
//     Template's QueryBuilderFields rows: a field select
//     generated from the entity's declared fields ("Pick a
//     field…"), the dashboard's operator labels, a value
//     input that the empty checks hide, "+ Add condition",
//     and Remove when there is more than one row. Every
//     handler (toggle / field / operator / value / add /
//     remove / clear) is driven and its emitted conditions
//     asserted.
//   - ChartView's legend with onSegmentSelect: the segment
//     rows become buttons ("Show the … records in the
//     list") — the dashboard's chart→list link; clicking
//     one emits its group label. Without the handler the
//     legend is the plain list it always was.

import { describe, expect, test } from "bun:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryConditionsEditor } from "../src/schema/QueryConditionsEditor";
import type { QueryCondition } from "../src/schema/query-conditions";
import { ChartView } from "../src/schema/chart-view";

// ------------------------------------------------ tree walk

type El = {
  type?: unknown;
  props?: Record<string, unknown> & { children?: unknown };
};

function* walk(node: unknown): Generator<El> {
  if (Array.isArray(node)) {
    for (const n of node) yield* walk(n);
    return;
  }
  if (node !== null && typeof node === "object" && "props" in node) {
    const el = node as El;
    yield el;
    yield* walk(el.props?.children);
  }
}

function findAll(root: unknown, pred: (el: El) => boolean): El[] {
  return [...walk(root)].filter(pred);
}

const byId = (root: unknown, id: string): El =>
  findAll(root, (el) => el.props?.id === id)[0]!;
const byAriaLabel = (root: unknown, label: string): El =>
  findAll(root, (el) => el.props?.["aria-label"] === label)[0]!;

// ------------------------------------------------ the editor

const fields = ["status", "item", "forecast"];

function editorTree(props: {
  conditions: QueryCondition[];
  open: boolean;
  onChange?: (conditions: QueryCondition[]) => void;
  onOpenChange?: (open: boolean) => void;
}): ReactElement {
  return QueryConditionsEditor({
    idPrefix: "panel-1",
    fields,
    onChange: () => {},
    onOpenChange: () => {},
    ...props,
  });
}

function renderEditor(props: { conditions: QueryCondition[]; open: boolean }): string {
  return renderToStaticMarkup(editorTree(props));
}

describe("QueryConditionsEditor — markup", () => {
  test("closed, it is one Query toggle and no builder rows", () => {
    const html = renderEditor({ conditions: [], open: false });
    expect(html).toContain("Query");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("Pick a field");
    expect(html).not.toContain("Add condition");
  });

  test("the toggle carries the active-condition count", () => {
    const html = renderEditor({
      open: false,
      conditions: [
        { field: "status", op: "equals", value: "paid" },
        { field: "item", op: "empty", value: "" },
        { field: "", op: "contains", value: "half-built" },
      ],
    });
    expect(html).toContain("Query (2)");
  });

  test("open, the field select is generated from the declared fields", () => {
    const html = renderEditor({ conditions: [], open: true });
    expect(html).toContain("Pick a field…");
    for (const f of fields) expect(html).toContain(`value="${f}"`);
    // The dashboard's operator labels.
    expect(html).toContain("is exactly");
    expect(html).toContain("does not contain");
    expect(html).toContain("is not empty");
    // One starting row: no Remove yet; the Add affordance is there.
    expect(html).toContain('aria-label="Add condition"');
    expect(html).not.toContain("Remove condition");
  });

  test("the empty checks hide their value input; two rows offer Remove and Clear", () => {
    const html = renderEditor({
      open: true,
      conditions: [
        { field: "status", op: "equals", value: "paid" },
        { field: "item", op: "empty", value: "" },
      ],
    });
    // Exactly one value input (the equals row); the empty row has none.
    expect(html.split('placeholder="Value"').length - 1).toBe(1);
    expect(html).toContain('aria-label="Remove condition 1"');
    expect(html).toContain('aria-label="Remove condition 2"');
    expect(html).toContain('aria-label="Clear the query"');
    expect(html).toContain("2 conditions applied");
  });
});

describe("QueryConditionsEditor — handlers", () => {
  test("the toggle emits the flipped open state", () => {
    const seen: boolean[] = [];
    const tree = editorTree({ conditions: [], open: false, onOpenChange: (v) => seen.push(v) });
    const toggle = findAll(tree, (el) => el.props?.["aria-expanded"] !== undefined)[0]!;
    (toggle.props!.onClick as () => void)();
    expect(seen).toEqual([true]);
  });

  test("picking a field patches that condition row", () => {
    const seen: QueryCondition[][] = [];
    const tree = editorTree({ conditions: [], open: true, onChange: (c) => seen.push([...c]) });
    const select = byId(tree, "panel-1-query-field-0");
    (select.props!.onChange as (e: unknown) => void)({ target: { value: "status" } });
    expect(seen).toEqual([[{ field: "status", op: "contains", value: "" }]]);
  });

  test("picking an operator and typing a value patch the same row", () => {
    const seen: QueryCondition[][] = [];
    const start: QueryCondition[] = [{ field: "status", op: "contains", value: "" }];
    const onChange = (c: QueryCondition[]) => seen.push([...c]);
    let tree = editorTree({ conditions: start, open: true, onChange });
    (byId(tree, "panel-1-query-op-0").props!.onChange as (e: unknown) => void)({
      target: { value: "equals" },
    });
    expect(seen.pop()).toEqual([{ field: "status", op: "equals", value: "" }]);
    tree = editorTree({ conditions: start, open: true, onChange });
    (byId(tree, "panel-1-query-value-0").props!.onChange as (e: unknown) => void)({
      target: { value: "paid" },
    });
    expect(seen.pop()).toEqual([{ field: "status", op: "contains", value: "paid" }]);
  });

  test("Add appends a fresh row; Remove drops its row; Clear empties the query", () => {
    const seen: QueryCondition[][] = [];
    const start: QueryCondition[] = [
      { field: "status", op: "equals", value: "paid" },
      { field: "item", op: "empty", value: "" },
    ];
    const onChange = (c: QueryCondition[]) => seen.push([...c]);
    let tree = editorTree({ conditions: start, open: true, onChange });
    (byAriaLabel(tree, "Add condition").props!.onClick as () => void)();
    expect(seen.pop()).toEqual([...start, { field: "", op: "contains", value: "" }]);
    tree = editorTree({ conditions: start, open: true, onChange });
    (byAriaLabel(tree, "Remove condition 1").props!.onClick as () => void)();
    expect(seen.pop()).toEqual([start[1]]);
    tree = editorTree({ conditions: start, open: true, onChange });
    (byAriaLabel(tree, "Clear the query").props!.onClick as () => void)();
    expect(seen.pop()).toEqual([]);
  });
});

// ------------------------------------------------ the legend

describe("ChartView's legend as the chart→list link", () => {
  const segments = [
    { label: "2026-11", value: 10 },
    { label: "2026-12", value: 30 },
  ];

  test("with onSegmentSelect the legend rows are buttons naming the group", () => {
    const html = renderToStaticMarkup(
      createElement(ChartView, { type: "bar", segments, onSegmentSelect: () => {} }),
    );
    expect(html).toContain('aria-label="Show the 2026-12 records in the list"');
    expect(html).toContain("<button");
  });

  test("clicking a legend button emits that group's label", () => {
    const seen: string[] = [];
    const tree = ChartView({ type: "bar", segments, onSegmentSelect: (l) => seen.push(l) });
    const btn = byAriaLabel(tree, "Show the 2026-12 records in the list");
    (btn.props!.onClick as () => void)();
    expect(seen).toEqual(["2026-12"]);
  });

  test("without it the legend stays the plain list (every other consumer unchanged)", () => {
    const html = renderToStaticMarkup(createElement(ChartView, { type: "bar", segments }));
    expect(html).toContain("2026-12: 30");
    expect(html).not.toContain("Show the 2026-12 records");
  });
});
