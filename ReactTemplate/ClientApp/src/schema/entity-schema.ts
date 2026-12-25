// ------------------------------------------------ entity schema
// The canonical entity schema's client half (Dec 24, 2026,
// Phase 3): types + loader/parser for entity-schema.json — the
// EF-introspection document that describes every entity the
// library can render generically (the schema-forms pipeline's
// source of truth on the client). The document ships WITH the
// shell (imported below, bundled by Vite); the schema-refresh
// merge (schema-refresh.ts) produces the next version of it
// server-side when the EF model changes.
//
// The parser follows mvc-manifest.ts's discipline exactly:
// strict validation that NAMES the problem (parseEntitySchema-
// WithProblem), a lenient wrapper that reads a bad document as
// "no schema" (parseEntitySchema), and a module-level cache —
// the panel bodies are Dockview-mounted, so there is no prop
// path to carry the document down (getEntitySchema).
//
// NEW file (Dec 24, 2026).

import { libraryLog } from "../store/log";
import schemaDocument from "./entity-schema.json";

/** One field of an entity: its storage name, its database type
 * (as EF introspection reports it — "bigint", "text", "numeric",
 * "timestamp with time zone", ...), whether a value is required
 * (the nullability seed — entity-mapping.ts overrides win), and
 * whether it is (part of) the entity's key. */
export interface SchemaField {
  name: string;
  type: string;
  required: boolean;
  isKey?: boolean;
  /** True when the database fills the column itself (a column
   * default, a sequence, or an identity) — Dec 24, 2026. Input
   * may omit such a field even when the column is NOT NULL;
   * validation uses effectiveRequiredForInput (entity-mapping).
   * Mirrors SchemaField.HasDefault server-side. */
  hasDefault?: boolean;
}

/** One relation: THIS entity's `field` references
 * `referencesField` of `referencesEntity` (a schema entity key). */
export interface SchemaRelation {
  field: string;
  referencesEntity: string;
  referencesField: string;
}

/** One entity of the schema document. `mvcEntity` links the
 * entity to its panel-manifest key when the MVC app hosts a
 * master/edit panel pair for it (the schema-forms category);
 * null means the entity is served by the DIRECT entity panel
 * (direct-entity.tsx) through the Schema endpoints instead.
 * `definedBy` records a non-table origin when present (the
 * periods entity is EF-model-defined, not introspected). */
export interface SchemaEntity {
  key: string;
  title: string;
  schema: string;
  table: string;
  masterKey: string;
  mvcEntity: string | null;
  fields: SchemaField[];
  relations: SchemaRelation[];
  definedBy?: string;
}

/** The schema document: a version, its introspection source,
 * and one entry per entity. */
export interface EntitySchemaDoc {
  version: number;
  source: string;
  entities: SchemaEntity[];
}

/** The schema version this shell understands. */
export const SUPPORTED_SCHEMA_VERSION = 1;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseField(raw: unknown, entityKey: string, index: number): SchemaField | string {
  if (!isRecord(raw)) return `entity "${entityKey}" field ${index} is not an object`;
  const { name, type, required, isKey, hasDefault } = raw;
  if (typeof name !== "string" || name === "") return `entity "${entityKey}" field ${index} has no name`;
  if (typeof type !== "string" || type === "") return `entity "${entityKey}" field "${name}" has no type`;
  if (typeof required !== "boolean") return `entity "${entityKey}" field "${name}" has no required flag`;
  if (isKey !== undefined && typeof isKey !== "boolean") {
    return `entity "${entityKey}" field "${name}" has a non-boolean isKey`;
  }
  if (hasDefault !== undefined && typeof hasDefault !== "boolean") {
    return `entity "${entityKey}" field "${name}" has a non-boolean hasDefault`;
  }
  const field: SchemaField = { name, type, required };
  if (isKey) field.isKey = true;
  if (hasDefault) field.hasDefault = true;
  return field;
}

function parseRelation(raw: unknown, entityKey: string, index: number): SchemaRelation | string {
  if (!isRecord(raw)) return `entity "${entityKey}" relation ${index} is not an object`;
  const { field, referencesEntity, referencesField } = raw;
  if (typeof field !== "string" || field === "") return `entity "${entityKey}" relation ${index} has no field`;
  if (typeof referencesEntity !== "string" || referencesEntity === "") {
    return `entity "${entityKey}" relation on "${field}" has no referencesEntity`;
  }
  if (typeof referencesField !== "string" || referencesField === "") {
    return `entity "${entityKey}" relation on "${field}" has no referencesField`;
  }
  return { field, referencesEntity, referencesField };
}

function parseEntity(raw: unknown, index: number): SchemaEntity | string {
  if (!isRecord(raw)) return `entity ${index} is not an object`;
  const { key, title, schema, table, masterKey, mvcEntity, fields, relations, definedBy } = raw;
  if (typeof key !== "string" || key === "") return `entity ${index} has no key`;
  if (typeof title !== "string" || title === "") return `entity "${key}" has no title`;
  if (typeof schema !== "string" || schema === "") return `entity "${key}" has no schema`;
  if (typeof table !== "string" || table === "") return `entity "${key}" has no table`;
  if (typeof masterKey !== "string" || masterKey === "") return `entity "${key}" has no masterKey`;
  if (mvcEntity !== null && typeof mvcEntity !== "string") {
    return `entity "${key}" has an mvcEntity that is neither a string nor null`;
  }
  if (definedBy !== undefined && typeof definedBy !== "string") {
    return `entity "${key}" has a non-string definedBy`;
  }
  if (!Array.isArray(fields) || fields.length === 0) return `entity "${key}" has no fields`;
  const parsedFields: SchemaField[] = [];
  for (const [fieldIndex, rawField] of fields.entries()) {
    const parsed = parseField(rawField, key, fieldIndex);
    if (typeof parsed === "string") return parsed;
    parsedFields.push(parsed);
  }
  if (!Array.isArray(relations)) return `entity "${key}" relations is missing or not a list`;
  const parsedRelations: SchemaRelation[] = [];
  for (const [relIndex, rawRelation] of relations.entries()) {
    const parsed = parseRelation(rawRelation, key, relIndex);
    if (typeof parsed === "string") return parsed;
    parsedRelations.push(parsed);
  }
  const entity: SchemaEntity = {
    key,
    title,
    schema,
    table,
    masterKey,
    mvcEntity: mvcEntity as string | null,
    fields: parsedFields,
    relations: parsedRelations,
  };
  if (typeof definedBy === "string") entity.definedBy = definedBy;
  return entity;
}

/** Validate one schema document, naming the problem when it
 * does not parse — the schema-refresh tooling and the tests use
 * this to say WHY a document was refused. */
export function parseEntitySchemaWithProblem(
  data: unknown,
): { doc: EntitySchemaDoc; problem: null } | { doc: null; problem: string } {
  if (!isRecord(data)) return { doc: null, problem: "the document is not an object" };
  const { version, source, entities } = data;
  if (version !== SUPPORTED_SCHEMA_VERSION) {
    return {
      doc: null,
      problem: `version ${JSON.stringify(version) ?? "missing"} (this shell supports ${SUPPORTED_SCHEMA_VERSION})`,
    };
  }
  if (typeof source !== "string" || source === "") return { doc: null, problem: "source is missing or empty" };
  if (!Array.isArray(entities)) return { doc: null, problem: "entities is missing or not a list" };
  const parsed: SchemaEntity[] = [];
  const seen = new Set<string>();
  for (const [index, raw] of entities.entries()) {
    const entity = parseEntity(raw, index);
    if (typeof entity === "string") return { doc: null, problem: entity };
    if (seen.has(entity.key)) return { doc: null, problem: `duplicate entity key "${entity.key}"` };
    seen.add(entity.key);
    parsed.push(entity);
  }
  return { doc: { version: SUPPORTED_SCHEMA_VERSION, source, entities: parsed }, problem: null };
}

/** Read one schema document (null when it does not parse). */
export function parseEntitySchema(data: unknown): EntitySchemaDoc | null {
  return parseEntitySchemaWithProblem(data).doc;
}

// ------------------------------------------------------- cache
// The bundled document, parsed once and cached at module level
// (the manifest cache's shape): panel bodies are Dockview-
// mounted, so there is no prop path to carry the document down.
// A bundled document that fails to parse degrades to an EMPTY
// document (and a library-log error) rather than breaking the
// shell — the schema-driven panels then have nothing to show,
// exactly like a manifest fallback with no entities.

const EMPTY_DOC: EntitySchemaDoc = { version: SUPPORTED_SCHEMA_VERSION, source: "unavailable", entities: [] };

let cachedDoc: EntitySchemaDoc | null = null;

/** The bundled canonical schema document, parsed and cached. */
export function getEntitySchema(): EntitySchemaDoc {
  if (cachedDoc) return cachedDoc;
  const { doc, problem } = parseEntitySchemaWithProblem(schemaDocument as unknown);
  if (doc) {
    cachedDoc = doc;
  } else {
    libraryLog("error", `Entity schema failed to parse: ${problem ?? "unknown problem"}; schema panels have no entities.`);
    cachedDoc = EMPTY_DOC;
  }
  return cachedDoc;
}

/** Test hook: forget the cached document. */
export function resetEntitySchemaCache(): void {
  cachedDoc = null;
}

/** Replace the cached document with a refreshed one (Dec 24,
 * 2026): the schema refresh job (the refresh queue's schema
 * task, triggered from the Entity Diagram panel) merges the
 * freshly read structure in and lands the result here, so the
 * schema-driven panels read the new document on their next
 * render. */
export function applyEntitySchema(doc: EntitySchemaDoc): void {
  cachedDoc = doc;
}

// ------------------------------------------------------- helpers

/** One entity by its schema key, or undefined. */
export function entityByKey(doc: EntitySchemaDoc, key: string): SchemaEntity | undefined {
  return doc.entities.find((e) => e.key === key);
}

/** The entity's key fields (isKey), in declaration order. */
export function keyFieldsOf(entity: SchemaEntity): SchemaField[] {
  return entity.fields.filter((f) => f.isKey);
}

/** The entity's master key field name: the document's declared
 * masterKey when it names a real field, else the first key
 * field, else the first field. */
export function masterKeyOf(entity: SchemaEntity): string {
  if (entity.fields.some((f) => f.name === entity.masterKey)) return entity.masterKey;
  return keyFieldsOf(entity)[0]?.name ?? entity.fields[0]?.name ?? entity.masterKey;
}

/** The field a list would label a record by: the first non-key
 * text field named like a label (name / title / label / item),
 * else the first non-key text field, else the master key. Used
 * for related-entity context columns and row summaries. */
export function labelFieldOf(entity: SchemaEntity): string {
  const textFields = entity.fields.filter((f) => !f.isKey && f.type === "text");
  const named = textFields.find((f) => ["name", "title", "label", "item"].includes(f.name));
  return named?.name ?? textFields[0]?.name ?? masterKeyOf(entity);
}

/** One outgoing relation, resolved: the relation plus the
 * entity it references (undefined when the schema names an
 * entity the document does not carry — a dangling reference the
 * refresh report flags elsewhere). */
export interface ResolvedRelation {
  relation: SchemaRelation;
  target: SchemaEntity | undefined;
}

/** One incoming reference: the entity that references this one,
 * plus its relation. */
export interface IncomingReference {
  from: SchemaEntity;
  relation: SchemaRelation;
}

/** An entity's neighborhood in the schema graph: its outgoing
 * relations (resolved to their target entities) and the
 * incoming "referenced by" references from every other entity. */
export interface RelatedEntities {
  outgoing: ResolvedRelation[];
  incoming: IncomingReference[];
}

export function relatedEntities(doc: EntitySchemaDoc, entity: SchemaEntity): RelatedEntities {
  const outgoing = entity.relations.map((relation) => ({
    relation,
    target: entityByKey(doc, relation.referencesEntity),
  }));
  const incoming: IncomingReference[] = [];
  for (const other of doc.entities) {
    if (other.key === entity.key) continue;
    for (const relation of other.relations) {
      if (relation.referencesEntity === entity.key) incoming.push({ from: other, relation });
    }
  }
  return { outgoing, incoming };
}

/** The schema entity behind a panel/manifest key: an exact key
 * match first, then the entity whose mvcEntity link names the
 * key (the manifest key "entries" belongs to schema entity
 * "entry"). The launcher and the openers resolve panel
 * recordKinds through this. */
export function schemaEntityForPanelKey(doc: EntitySchemaDoc, panelKey: string): SchemaEntity | undefined {
  return entityByKey(doc, panelKey) ?? doc.entities.find((e) => e.mvcEntity === panelKey);
}
