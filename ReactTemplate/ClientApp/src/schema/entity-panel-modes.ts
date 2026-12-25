// ----------------------------------------- entity panel modes
// The Dashboard Template's per-entity View / Lookup / Graph /
// Search mode vocabulary, adapted to the schema-backed rows the
// View Template already loads for each direct entity panel.

import { applyQueryConditions, filterRowsByText, queryFieldText, type QueryCondition } from "./query-conditions";

export type EntityPanelMode = "view" | "lookup" | "graph" | "search";

export const ENTITY_PANEL_MODES: readonly { mode: EntityPanelMode; label: string; description: string }[] = [
  { mode: "view", label: "View", description: "The entity form and its list or chart." },
  { mode: "lookup", label: "Lookup", description: "Find rows by one declared field." },
  { mode: "graph", label: "Graph", description: "Group rows by a declared field and view the chart." },
  { mode: "search", label: "Search", description: "Search across every declared field." },
];

export function sanitizeEntityPanelMode(value: unknown): EntityPanelMode {
  return value === "lookup" || value === "graph" || value === "search" ? value : "view";
}

/** A mode switch stays inside the current panel and leaves the
 * separate View-mode List/Chart preference intact. */
export function entityModeSwitchPatch(
  mode: EntityPanelMode,
): { mode: EntityPanelMode } {
  return { mode };
}

/** Apply mode-specific text matching, then the common schema query.
 * Lookup searches only its selected field; Search and the regular
 * View/Graph filters search all row fields. */
export function filterEntityPanelRows<T extends Record<string, unknown>>(
  rows: readonly T[],
  mode: EntityPanelMode,
  lookupField: string,
  text: string,
  conditions: readonly QueryCondition[],
): T[] {
  const needle = text.trim().toLowerCase();
  const textFiltered = mode === "lookup" && lookupField && needle
    ? rows.filter((row) => queryFieldText(row, lookupField).toLowerCase().includes(needle))
    : filterRowsByText(rows, text);
  return applyQueryConditions(textFiltered, conditions);
}
