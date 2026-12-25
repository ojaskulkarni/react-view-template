// ------------------------------------------------ er diagram core
// The pure half of the Entity Diagram panel (Dec 24, 2026,
// Phase 3): the NEIGHBORHOOD graph over the canonical schema —
// the selected entity plus the entities directly related to it,
// with EXPANSION adding the next ring around any expanded node,
// and search-to-jump over keys/titles/tables. The React body
// (er-diagram.tsx) is a thin shell over this, exactly like
// diagnostics.tsx over diagnostics-core.ts.
//
// Neighborhood rule: depth 0 is the selected entity; a node at
// depth d is included when it is related (either direction) to
// an EXPANDED node at depth d−1. The selected entity always
// counts as expanded. Edges are the schema relations between
// included nodes, labeled "field → referencesEntity.field" —
// the connector text the panel renders.
//
// NEW file (Dec 24, 2026).

import {
  entityByKey,
  relatedEntities,
  type EntitySchemaDoc,
  type SchemaEntity,
} from "./entity-schema";

/** One node of the neighborhood graph. `expanded` says whether
 * the node's own neighbors are part of the graph (the selected
 * node always is); `hasMore` says expanding it would add nodes
 * (it has relations to entities not yet in the graph). */
export interface ErNode {
  key: string;
  title: string;
  table: string;
  mvcEntity: string | null;
  depth: number;
  expanded: boolean;
  hasMore: boolean;
}

/** One connector: `fromKey.field → toKey.referencesField`. */
export interface ErEdge {
  fromKey: string;
  toKey: string;
  field: string;
  referencesField: string;
  label: string;
}

export interface ErGraph {
  selectedKey: string;
  nodes: ErNode[];
  edges: ErEdge[];
}

/** Every entity key directly related to `entity` (either
 * direction), deduplicated, in schema order. */
export function neighborKeys(doc: EntitySchemaDoc, entity: SchemaEntity): string[] {
  const { outgoing, incoming } = relatedEntities(doc, entity);
  const keys = new Set<string>();
  for (const { target } of outgoing) if (target) keys.add(target.key);
  for (const { from } of incoming) keys.add(from.key);
  return doc.entities.filter((e) => keys.has(e.key)).map((e) => e.key);
}

/** Build the neighborhood graph for a selected entity and the
 * set of expanded node keys (the selected entity is always
 * treated as expanded, whether or not it is in the set). An
 * unknown selected key yields an empty graph. Breadth-first:
 * nodes carry their shortest distance from the selection. */
export function buildNeighborhood(
  doc: EntitySchemaDoc,
  selectedKey: string,
  expandedKeys: ReadonlySet<string>,
): ErGraph {
  const selected = entityByKey(doc, selectedKey);
  if (!selected) return { selectedKey, nodes: [], edges: [] };
  const expanded = new Set(expandedKeys);
  expanded.add(selectedKey);

  const depthOf = new Map<string, number>([[selectedKey, 0]]);
  const queue: string[] = [selectedKey];
  while (queue.length > 0) {
    const key = queue.shift()!;
    if (!expanded.has(key)) continue;
    const entity = entityByKey(doc, key);
    if (!entity) continue;
    for (const neighbor of neighborKeys(doc, entity)) {
      if (!depthOf.has(neighbor)) {
        depthOf.set(neighbor, depthOf.get(key)! + 1);
        queue.push(neighbor);
      }
    }
  }

  const included = new Set(depthOf.keys());
  const nodes: ErNode[] = doc.entities
    .filter((e) => included.has(e.key))
    .map((e) => ({
      key: e.key,
      title: e.title,
      table: e.table,
      mvcEntity: e.mvcEntity,
      depth: depthOf.get(e.key)!,
      expanded: expanded.has(e.key),
      hasMore: neighborKeys(doc, e).some((k) => !included.has(k)),
    }))
    .sort((a, b) => a.depth - b.depth || a.title.localeCompare(b.title));

  const edges: ErEdge[] = [];
  for (const entity of doc.entities) {
    if (!included.has(entity.key)) continue;
    for (const relation of entity.relations) {
      if (!included.has(relation.referencesEntity)) continue;
      edges.push({
        fromKey: entity.key,
        toKey: relation.referencesEntity,
        field: relation.field,
        referencesField: relation.referencesField,
        label: `${entity.key}.${relation.field} → ${relation.referencesEntity}.${relation.referencesField}`,
      });
    }
  }
  return { selectedKey, nodes, edges };
}

/** Search-to-jump: the entities whose key, title, or table
 * contains the query (case-insensitive). A blank query finds
 * nothing — the panel shows the full list only before a search
 * starts, from the document itself. */
export function searchEntities(doc: EntitySchemaDoc, query: string): SchemaEntity[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [];
  return doc.entities.filter(
    (e) =>
      e.key.toLowerCase().includes(needle) ||
      e.title.toLowerCase().includes(needle) ||
      e.table.toLowerCase().includes(needle),
  );
}
