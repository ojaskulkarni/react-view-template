// ----------------------------------------- schema: er diagram
// Phase 3 (Dec 24, 2026): the ER neighborhood graph — selection
// ring, expansion rings, labeled edges, search-to-jump — over
// the bundled canonical schema.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { getEntitySchema } from "../src/schema/entity-schema";
import { buildNeighborhood, neighborKeys, searchEntities } from "../src/schema/er-diagram-core";
import { PANEL_REGISTRY, registryPanel } from "../src/store/layoutSlice";

const doc = getEntitySchema();

describe("er-diagram: neighborhood", () => {
  test("the selected entity's ring is its direct relations, both directions", () => {
    const graph = buildNeighborhood(doc, "businesses", new Set());
    const keys = graph.nodes.map((n) => n.key).sort();
    expect(keys).toEqual([
      "businessContacts",
      "businesses",
      "periods",
      "workflowHistory",
      "workflowSteps",
    ]);
    const selected = graph.nodes.find((n) => n.key === "businesses")!;
    expect(selected.depth).toBe(0);
    expect(selected.expanded).toBe(true);
    expect(graph.nodes.find((n) => n.key === "periods")!.depth).toBe(1);
  });

  test("edges are labeled field → referencesEntity.field", () => {
    const graph = buildNeighborhood(doc, "users", new Set());
    expect(graph.edges.map((e) => e.label)).toEqual(["users.contact_id → contacts.id"]);
  });

  test("an unexpanded neighbor keeps its own neighbors out (hasMore)", () => {
    const graph = buildNeighborhood(doc, "periods", new Set());
    const businesses = graph.nodes.find((n) => n.key === "businesses")!;
    expect(businesses.expanded).toBe(false);
    expect(businesses.hasMore).toBe(true);
    expect(graph.nodes.map((n) => n.key)).not.toContain("workflowSteps");
  });

  test("expanding a node adds the next ring at depth +1", () => {
    const graph = buildNeighborhood(doc, "periods", new Set(["businesses"]));
    const steps = graph.nodes.find((n) => n.key === "workflowSteps");
    expect(steps?.depth).toBe(2);
    expect(graph.nodes.map((n) => n.key)).toContain("businessContacts");
    // workflowSteps' own neighbors (contacts via reviewed_by)
    // stay out until workflowSteps itself is expanded.
    expect(graph.edges.map((e) => e.label)).not.toContain(
      "workflowSteps.reviewed_by_contact_id → contacts.id",
    );
  });

  test("an unknown selection yields an empty graph", () => {
    const graph = buildNeighborhood(doc, "nope", new Set());
    expect(graph.nodes).toEqual([]);
    expect(graph.edges).toEqual([]);
  });

  test("neighborKeys deduplicates both directions", () => {
    const contacts = doc.entities.find((e) => e.key === "contacts")!;
    expect(neighborKeys(doc, contacts).sort()).toEqual([
      "businessContacts",
      "users",
      "workflowSteps",
    ]);
  });
});

describe("er-diagram: search-to-jump", () => {
  test("matches key, title, and table, case-insensitively", () => {
    expect(searchEntities(doc, "WORKFLOW").map((e) => e.key)).toEqual(["workflowSteps", "workflowHistory"]);
    expect(searchEntities(doc, "payment_records").map((e) => e.key)).toEqual(["paymentRecord"]);
    expect(searchEntities(doc, "Pay Period").map((e) => e.key)).toEqual(["payPeriod"]);
  });

  test("a blank query finds nothing", () => {
    expect(searchEntities(doc, "  ")).toEqual([]);
  });
});

describe("er-diagram: panel registration", () => {
  test("the ER diagram is a certified panel in the registry", () => {
    const panel = registryPanel("er-diagram");
    expect(panel).toEqual({
      id: "view-er-diagram",
      kind: "panel",
      title: "Entity Diagram",
      panelId: "er-diagram",
    });
    expect(PANEL_REGISTRY.map((p) => p.panelId)).toContain("er-diagram");
  });

  test("its selected entity data view shares direct-panel filter settings", () => {
    const source = readFileSync(new URL("../src/schema/er-diagram.tsx", import.meta.url), "utf8");
    expect(source).toContain("settingsKey={directEntityPanelId(selectedKey, null)}");
  });
});
