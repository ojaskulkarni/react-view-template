// ------------------------------------------------ schema refresh
// The client mirror of the schema refresh merge (Dec 24, 2026,
// Phase 3). When the EF model changes, introspection produces a
// NEW structure document; the refresh merges it with the
// existing document and the mapping under the SPEC semantics:
//
//   - STRUCTURE WINS: the merged document IS the new structure
//     (entities, fields, relations, metadata — all of it).
//   - OVERRIDES ARE PRESERVED: the mapping passes through
//     untouched — an override is never dropped by a refresh.
//   - OVERRIDES ON CHANGED / VANISHED FIELDS ARE FLAGGED, NOT
//     DROPPED: an override whose field changed type or required
//     seed, or whose entity/field no longer exists, is listed
//     in the report's flaggedOverrides so a human decides what
//     to do with it; it stays in the mapping meanwhile.
//
// The report is the refresh's audit trail: entities and fields
// added/removed, fields changed (type / required / key), the
// flagged overrides, and plain-language summary lines. Pure —
// the server-side refresh runs the identical merge; this mirror
// exists so the shell can preview/report a refresh and the
// semantics are pinned by tests on both sides.
//
// NEW file (Dec 24, 2026).

import type { EntitySchemaDoc, SchemaEntity } from "./entity-schema";
import type { EntityMapping } from "./entity-mapping";

/** The refresh report. Field-level lists name fields as
 * "entityKey.fieldName". */
export interface SchemaRefreshReport {
  addedEntities: string[];
  removedEntities: string[];
  /** Fields added to entities present in BOTH documents (a new
   * entity's fields are covered by addedEntities). */
  addedFields: string[];
  /** Fields removed from entities present in BOTH documents. */
  removedFields: string[];
  /** Fields present in both whose type, required seed, or key
   * flag changed — described as "entity.field (type a → b)". */
  changedFields: string[];
  /** Mapping overrides whose target changed or vanished —
   * flagged for a human, preserved in the mapping. */
  flaggedOverrides: string[];
  /** The report as plain lines (the refresh log's shape). */
  summaryLines: string[];
}

export interface SchemaRefreshResult {
  /** The merged document — the new structure, verbatim. */
  merged: EntitySchemaDoc;
  /** The mapping, preserved untouched (overrides included). */
  mapping: EntityMapping;
  report: SchemaRefreshReport;
}

function fieldChangeDescription(before: SchemaEntity, after: SchemaEntity, fieldName: string): string | null {
  const a = before.fields.find((f) => f.name === fieldName);
  const b = after.fields.find((f) => f.name === fieldName);
  if (!a || !b) return null;
  const parts: string[] = [];
  if (a.type !== b.type) parts.push(`type ${a.type} → ${b.type}`);
  if (a.required !== b.required) parts.push(`required ${a.required} → ${b.required}`);
  if (!!a.isKey !== !!b.isKey) parts.push(`key ${!!a.isKey} → ${!!b.isKey}`);
  return parts.length > 0 ? `${before.key}.${fieldName} (${parts.join(", ")})` : null;
}

/** Merge a refreshed structure document over the existing one
 * under the SPEC semantics (see the header). `existingDoc` is
 * only READ — for the diff; the merged document is the
 * structure document itself (structure wins), and the mapping
 * is returned by reference, unmodified. */
export function mergeSchema(
  structureDoc: EntitySchemaDoc,
  existingDoc: EntitySchemaDoc,
  mapping: EntityMapping,
): SchemaRefreshResult {
  const existingByKey = new Map(existingDoc.entities.map((e) => [e.key, e]));
  const structureByKey = new Map(structureDoc.entities.map((e) => [e.key, e]));

  const addedEntities = structureDoc.entities.filter((e) => !existingByKey.has(e.key)).map((e) => e.key);
  const removedEntities = existingDoc.entities.filter((e) => !structureByKey.has(e.key)).map((e) => e.key);

  const addedFields: string[] = [];
  const removedFields: string[] = [];
  const changedFields: string[] = [];
  for (const after of structureDoc.entities) {
    const before = existingByKey.get(after.key);
    if (!before) continue; // a new entity — covered by addedEntities
    const beforeFields = new Set(before.fields.map((f) => f.name));
    const afterFields = new Set(after.fields.map((f) => f.name));
    for (const field of after.fields) {
      if (!beforeFields.has(field.name)) addedFields.push(`${after.key}.${field.name}`);
    }
    for (const field of before.fields) {
      if (!afterFields.has(field.name)) removedFields.push(`${before.key}.${field.name}`);
    }
    for (const field of after.fields) {
      const change = fieldChangeDescription(before, after, field.name);
      if (change) changedFields.push(change);
    }
  }
  // (A removed entity's fields are covered by removedEntities,
  // not listed field by field.)

  // Overrides: preserved always; flagged when their target
  // vanished (entity or field gone) or changed (the field's
  // type/required/key facts moved under the override).
  const flaggedOverrides: string[] = [];
  for (const override of mapping.overrides) {
    const label = `${override.entity}.${override.field}`;
    const afterEntity = structureByKey.get(override.entity);
    if (!afterEntity) {
      flaggedOverrides.push(`${label} (entity removed)`);
      continue;
    }
    if (!afterEntity.fields.some((f) => f.name === override.field)) {
      flaggedOverrides.push(`${label} (field removed)`);
      continue;
    }
    const beforeEntity = existingByKey.get(override.entity);
    const change = beforeEntity ? fieldChangeDescription(beforeEntity, afterEntity, override.field) : null;
    if (change) flaggedOverrides.push(`${label} (field changed: ${change.slice(label.length + 2, -1)})`);
  }

  const summaryLines = [
    `Schema refresh: ${structureDoc.entities.length} entities (was ${existingDoc.entities.length}).`,
    ...(addedEntities.length > 0 ? [`Added entities: ${addedEntities.join(", ")}.`] : []),
    ...(removedEntities.length > 0 ? [`Removed entities: ${removedEntities.join(", ")}.`] : []),
    ...(addedFields.length > 0 ? [`Added fields: ${addedFields.join(", ")}.`] : []),
    ...(removedFields.length > 0 ? [`Removed fields: ${removedFields.join(", ")}.`] : []),
    ...(changedFields.length > 0 ? [`Changed fields: ${changedFields.join(", ")}.`] : []),
    ...(flaggedOverrides.length > 0
      ? [`Flagged overrides (preserved, needs review): ${flaggedOverrides.join(", ")}.`]
      : []),
    ...(addedEntities.length === 0 &&
    removedEntities.length === 0 &&
    addedFields.length === 0 &&
    removedFields.length === 0 &&
    changedFields.length === 0
      ? ["No structural changes."]
      : []),
    `Mapping overrides preserved: ${mapping.overrides.length}.`,
  ];

  return {
    merged: structureDoc,
    mapping,
    report: { addedEntities, removedEntities, addedFields, removedFields, changedFields, flaggedOverrides, summaryLines },
  };
}
