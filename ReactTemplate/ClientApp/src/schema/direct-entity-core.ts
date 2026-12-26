// ------------------------------------------- direct entity core
// The pure half of the DIRECT ENTITY panel (Dec 24, 2026,
// Phase 3, category 3): a metadata-driven panel over ANY schema
// entity, served by the host's automatic Schema endpoints
// (GET/POST/PUT {mvcBase}/Schema/Data/...) rather than a
// hand-written MVC master/edit pair. Entities whose mvcEntity
// is null live ONLY here; entities with an MVC pair can also be
// opened here when a master context demands it.
//
// What the core computes (the body, direct-entity.tsx, is the
// thin shell):
//
//   - the FIELD SET: with a master, the relation field that
//     links this entity to the master comes first (its value is
//     the master's key — the panel is the master's detail);
//     then the entity's own fields in schema order; then, as
//     display-only CONTEXT columns, each referenced entity's key
//     + label fields (so a row can show what its foreign keys
//     point AT, not just the raw ids);
//   - the DATA REQUEST: GET {base}/Schema/Data/{entity} with
//     masterField/masterValue when a master is present, and
//     take (default 1000 — the shell's record-limit habit);
//   - the SAVE REQUESTS: add (POST) / modify (PUT to the
//     record's key URL), with payloads coerced to the fields'
//     types and validated through entity-mapping's
//     validateRecord first — an invalid payload never becomes
//     a request.
//
// Panel identity mirrors mvc-core: panelId "direct-entity",
// the entity key rides in the descriptor's recordKind, and the
// optional master rides in the descriptor's query slot
// ({ entity: master entity key, field: relation field, text:
// master key value }) — the fields the engine's sanitize keeps,
// so a restored panel re-derives its master exactly.
//
// NEW file (Dec 24, 2026).

import type { ViewPanelDescriptor } from "../panels/engine";
import {
  entityByKey,
  labelFieldOf,
  masterKeyOf,
  type EntitySchemaDoc,
  type SchemaEntity,
  type SchemaField,
} from "./entity-schema";
import {
  effectiveRequiredForInput,
  isBlankValue,
  isNumericType,
  validateRecord,
  type EntityMapping,
} from "./entity-mapping";

/** The direct entity panel's hosted-view key (ViewPanel
 * dispatches on it). */
export const DIRECT_ENTITY_PANEL_KEY = "direct-entity";

/** A master context: the panel shows the rows of its entity
 * that belong to one master record. `field` is THIS entity's
 * relation field referencing the master entity. */
export interface MasterRef {
  entityKey: string;
  field: string;
  value: string;
}

/** The relation field on `entity` that references the master
 * entity, or undefined when the entity does not reference it. */
export function masterFieldFor(entity: SchemaEntity, masterEntityKey: string): string | undefined {
  return entity.relations.find((r) => r.referencesEntity === masterEntityKey)?.field;
}

/** Build a master ref for an entity + master entity + value;
 * null when the entity does not reference the master entity. */
export function masterRefFor(entity: SchemaEntity, masterEntityKey: string, value: string): MasterRef | null {
  const field = masterFieldFor(entity, masterEntityKey);
  return field ? { entityKey: masterEntityKey, field, value } : null;
}

// ------------------------------------------------------ field set

/** One field of the panel's field set. `source` says where it
 * came from: "master" — the linking relation field (first, its
 * value fixed by the master); "entity" — the entity's own
 * field; "referenced" — a display-only context column from a
 * referenced entity (its key or label field). */
export interface DirectField {
  name: string;
  type: string;
  required: boolean;
  isKey: boolean;
  source: "master" | "entity" | "referenced";
  /** For referenced columns: the entity the column belongs to. */
  ownerKey?: string;
  /** The rendered column/field label. */
  label: string;
}

export interface DirectFieldSet {
  /** The entity's own editable fields, master field first. */
  fields: DirectField[];
  /** Display-only context columns from referenced entities. */
  contextFields: DirectField[];
}

export function directFieldSet(
  doc: EntitySchemaDoc,
  entity: SchemaEntity,
  master: MasterRef | null,
  mapping?: EntityMapping,
): DirectFieldSet {
  const own: DirectField[] = entity.fields.map((field) => ({
    name: field.name,
    type: field.type,
    // The form's required marks are INPUT requirements: a
    // database-filled field (hasDefault) is not demanded even
    // when its column is NOT NULL (Dec 24, 2026).
    required: mapping ? effectiveRequiredForInput(entity, field, mapping) : field.required && !field.hasDefault,
    isKey: !!field.isKey,
    source: master && field.name === master.field ? ("master" as const) : ("entity" as const),
    label: field.name,
  }));
  // The master link first — it is the panel's reason to exist.
  own.sort((a, b) => (a.source === "master" ? -1 : 0) - (b.source === "master" ? -1 : 0));

  const context: DirectField[] = [];
  const seen = new Set<string>();
  for (const relation of entity.relations) {
    const target = entityByKey(doc, relation.referencesEntity);
    if (!target) continue;
    for (const name of [masterKeyOf(target), labelFieldOf(target)]) {
      const columnKey = `${target.key}.${name}`;
      if (seen.has(columnKey)) continue;
      seen.add(columnKey);
      const field: SchemaField | undefined = target.fields.find((f) => f.name === name);
      if (!field) continue;
      context.push({
        name,
        type: field.type,
        required: field.required,
        isKey: !!field.isKey,
        source: "referenced",
        ownerKey: target.key,
        label: `${target.title} ${name}`,
      });
    }
  }
  return { fields: own, contextFields: context };
}

// -------------------------------------------------------- requests

export interface DataRequest {
  url: string;
  method: "GET";
}

/** The rows request: GET {base}/Schema/Data/{entity}, with the
 * master filter as a query parameter. No record cap (Dec 24,
 * 2026 correction): no take parameter is sent — the endpoint
 * returns the complete result set. */
export function buildDataRequest(
  base: string,
  entity: SchemaEntity,
  master: MasterRef | null,
): DataRequest {
  const params = new URLSearchParams();
  if (master) {
    params.set("masterField", master.field);
    params.set("masterValue", master.value);
  }
  const query = params.toString();
  return { url: `${base}/Schema/Data/${entity.key}${query ? `?${query}` : ""}`, method: "GET" };
}

/** Shared cache identity for every schema view of the same
 * entity/master pair (direct panels, charts, and the ER diagram). */
export function schemaEntityQueryKey(
  base: string,
  entityKey: string,
  master: MasterRef | null,
): readonly unknown[] {
  return [
    "rvt",
    "schema-entity",
    base,
    entityKey,
    master?.entityKey ?? "",
    master?.field ?? "",
    master?.value ?? "",
  ];
}

/** Coerce form values into a JSON payload: numeric strings
 * become numbers, boolean strings become booleans, blank
 * optional values are OMITTED (an absent field, not a null the
 * server must interpret), text[] values split on commas. Key
 * fields ride along only when they carry a value (an add lets
 * the server assign the key). */
export function buildPayload(entity: SchemaEntity, values: Record<string, unknown>): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of entity.fields) {
    const raw = values[field.name];
    if (isBlankValue(raw)) continue;
    if (isNumericType(field.type)) {
      const n = typeof raw === "number" ? raw : Number(raw);
      payload[field.name] = Number.isFinite(n) ? n : raw;
    } else if (field.type === "boolean") {
      payload[field.name] = typeof raw === "boolean" ? raw : String(raw).trim().toLowerCase() === "true";
    } else if (field.type === "text[]") {
      payload[field.name] = Array.isArray(raw) ? raw : String(raw).split(",").map((s) => s.trim()).filter(Boolean);
    } else {
      payload[field.name] = raw;
    }
  }
  return payload;
}

export interface SaveRequest {
  url: string;
  method: "POST" | "PUT";
  payload: Record<string, unknown>;
}

export type SavePlan =
  | { ok: true; request: SaveRequest }
  | { ok: false; errors: Record<string, string> };

/** Plan an add (existingKey null → POST to the collection) or a
 * modify (PUT to the record's key URL): validate through the
 * mapping first; an invalid record plans NO request. Two key
 * exemptions: for a modify, the key field is merged back from
 * the URL key when the form left it blank (it rides in the URL,
 * not the form); for an add, a NUMERIC key is server-assigned
 * (an identity column), so its required flag does not block the
 * add — a TEXT key is user-supplied and stays required. */
export function buildSaveRequest(
  base: string,
  entity: SchemaEntity,
  values: Record<string, unknown>,
  existingKey: string | null,
  mapping?: EntityMapping,
): SavePlan {
  const keyField = masterKeyOf(entity);
  const effectiveValues =
    existingKey != null && isBlankValue(values[keyField])
      ? { ...values, [keyField]: existingKey }
      : values;
  const errors = validateRecord(entity, effectiveValues, mapping);
  if (existingKey == null) {
    const keyDef = entity.fields.find((f) => f.name === keyField);
    if (keyDef && isNumericType(keyDef.type)) delete errors[keyField];
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const payload = buildPayload(entity, effectiveValues);
  return existingKey == null
    ? { ok: true, request: { url: `${base}/Schema/Data/${entity.key}`, method: "POST", payload } }
    : {
        ok: true,
        request: {
          url: `${base}/Schema/Data/${entity.key}/${encodeURIComponent(existingKey)}`,
          method: "PUT",
          payload,
        },
      };
}

// ------------------------------------------------------ descriptor

/** The direct panel's deterministic id: one panel per entity,
 * plus one per (entity, master) pair. */
export function directEntityPanelId(entityKey: string, master: MasterRef | null): string {
  return master
    ? `view-direct-${entityKey}-of-${master.entityKey}-${master.value}`
    : `view-direct-${entityKey}`;
}

/** A direct panel's descriptor: the entity key rides in
 * recordKind (how mvc bodies carry theirs); the master rides in
 * the query slot (entity/field/text), which the engine's
 * sanitizeViewPanels preserves across a layout save/restore. */
export function directEntityDescriptor(entity: SchemaEntity, master: MasterRef | null): ViewPanelDescriptor {
  const descriptor: ViewPanelDescriptor = {
    id: directEntityPanelId(entity.key, master),
    kind: "panel",
    title: master ? `${entity.title} of ${master.entityKey} ${master.value}` : entity.title,
    panelId: DIRECT_ENTITY_PANEL_KEY,
    recordKind: entity.key,
  };
  if (master) {
    descriptor.query = { entity: master.entityKey, field: master.field, text: master.value };
  }
  return descriptor;
}

/** The master a descriptor carries, or null (a malformed query
 * slot reads as no master, never a crash). */
export function masterFromDescriptor(descriptor: ViewPanelDescriptor): MasterRef | null {
  const q = descriptor.query;
  if (!q || !q.entity || !q.field || q.text === "") return null;
  return { entityKey: q.entity, field: q.field, value: q.text };
}
