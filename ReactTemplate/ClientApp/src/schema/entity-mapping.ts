// ------------------------------------------------ entity mapping
// The JSON mapping layer (Dec 24, 2026, Phase 3): the mapping
// document (entity-mapping.json) carries the integrator's
// OVERRIDES over the canonical schema — today the required
// (nullability) flag per field; the shape leaves room for more
// per-field mapping facts without a format change. The schema
// document's `required` is the SEED (it comes from EF
// introspection); an override, when present, WINS:
//
//     effectiveRequired = override ?? field.required
//
// validateRecord is the one validation rule every schema-driven
// writer runs through (the direct entity panel's add/modify,
// and any future schema form): missing/blank effective-required
// fields, plus type checks for the values that ARE present
// (numeric / date / boolean). Pure — the mapping is a parameter
// with the bundled document as the default, so tests can flip a
// required flag in a mapping and watch validation follow it.
//
// NEW file (Dec 24, 2026).

import { libraryLog } from "../store/log";
import mappingDocument from "./entity-mapping.json";
import type { SchemaEntity, SchemaField } from "./entity-schema";

/** One override: a single field of a single entity whose
 * mapping fact differs from the schema seed. `required` is the
 * only fact today; absent means "no override for that fact". */
export interface FieldOverride {
  entity: string;
  field: string;
  required?: boolean;
}

/** The mapping document: a version and the override list. */
export interface EntityMapping {
  version: number;
  overrides: FieldOverride[];
}

/** The mapping version this shell understands. */
export const SUPPORTED_MAPPING_VERSION = 1;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Validate one mapping document, naming the problem when it
 * does not parse (the entity-schema parser's discipline). */
export function parseEntityMappingWithProblem(
  data: unknown,
): { mapping: EntityMapping; problem: null } | { mapping: null; problem: string } {
  if (!isRecord(data)) return { mapping: null, problem: "the document is not an object" };
  const { version, overrides } = data;
  if (version !== SUPPORTED_MAPPING_VERSION) {
    return {
      mapping: null,
      problem: `version ${JSON.stringify(version) ?? "missing"} (this shell supports ${SUPPORTED_MAPPING_VERSION})`,
    };
  }
  if (!Array.isArray(overrides)) return { mapping: null, problem: "overrides is missing or not a list" };
  const parsed: FieldOverride[] = [];
  for (const [index, raw] of overrides.entries()) {
    if (!isRecord(raw)) return { mapping: null, problem: `override ${index} is not an object` };
    const { entity, field, required } = raw;
    if (typeof entity !== "string" || entity === "") return { mapping: null, problem: `override ${index} has no entity` };
    if (typeof field !== "string" || field === "") {
      return { mapping: null, problem: `override ${index} (entity "${entity}") has no field` };
    }
    if (required !== undefined && typeof required !== "boolean") {
      return { mapping: null, problem: `override for ${entity}.${field} has a non-boolean required` };
    }
    const entry: FieldOverride = { entity, field };
    if (typeof required === "boolean") entry.required = required;
    parsed.push(entry);
  }
  return { mapping: { version: SUPPORTED_MAPPING_VERSION, overrides: parsed }, problem: null };
}

/** Read one mapping document (null when it does not parse). */
export function parseEntityMapping(data: unknown): EntityMapping | null {
  return parseEntityMappingWithProblem(data).mapping;
}

/** An empty mapping (no overrides) — the neutral default. */
export const EMPTY_MAPPING: EntityMapping = { version: SUPPORTED_MAPPING_VERSION, overrides: [] };

// ------------------------------------------------------- cache
// The bundled mapping, parsed once and cached at module level,
// like the schema document and the panel manifest.

let cachedMapping: EntityMapping | null = null;

/** The bundled mapping document, parsed and cached. A bundled
 * document that fails to parse degrades to the empty mapping
 * (schema seeds rule) with a library-log error. */
export function getEntityMapping(): EntityMapping {
  if (cachedMapping) return cachedMapping;
  const { mapping, problem } = parseEntityMappingWithProblem(mappingDocument as unknown);
  if (mapping) {
    cachedMapping = mapping;
  } else {
    libraryLog("error", `Entity mapping failed to parse: ${problem ?? "unknown problem"}; schema seeds are in use.`);
    cachedMapping = EMPTY_MAPPING;
  }
  return cachedMapping;
}

/** Test hook: forget the cached mapping. */
export function resetEntityMappingCache(): void {
  cachedMapping = null;
}

// -------------------------------------------------- effective facts

/** The override for one field of one entity, or undefined. */
export function overrideFor(
  mapping: EntityMapping,
  entityKey: string,
  fieldName: string,
): FieldOverride | undefined {
  return mapping.overrides.find((o) => o.entity === entityKey && o.field === fieldName);
}

/** Whether a field is effectively required: the mapping
 * override when one exists, the schema seed otherwise. */
export function effectiveRequired(
  entity: SchemaEntity,
  field: SchemaField,
  mapping: EntityMapping = getEntityMapping(),
): boolean {
  return overrideFor(mapping, entity.key, field.name)?.required ?? field.required;
}

/** Whether INPUT must supply the field: effectively required
 * AND not database-filled (Dec 24, 2026 — mirrors
 * EntityMapping.EffectiveRequiredForInput server-side). A NOT
 * NULL column with a default / sequence / identity may be
 * omitted; the database fills it. Record validation and the
 * direct panel's required marks use this. */
export function effectiveRequiredForInput(
  entity: SchemaEntity,
  field: SchemaField,
  mapping: EntityMapping = getEntityMapping(),
): boolean {
  return effectiveRequired(entity, field, mapping) && !field.hasDefault;
}

// ------------------------------------------------------ validation

/** The database types validateRecord type-checks as numbers. */
const NUMERIC_TYPES = new Set(["bigint", "integer", "smallint", "numeric", "real", "double precision"]);

/** Whether a schema type is numeric. */
export function isNumericType(type: string): boolean {
  return NUMERIC_TYPES.has(type);
}

/** Whether a schema type is a date or timestamp. */
export function isDateType(type: string): boolean {
  return type === "date" || type.startsWith("timestamp");
}

/** Whether a value counts as missing/blank: undefined, null, a
 * whitespace-only string, or an empty list. `false` and `0` are
 * PRESENT values — a required boolean/integer may legitimately
 * be false/0. */
export function isBlankValue(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function isNumericValue(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return value.trim() !== "" && Number.isFinite(Number(value));
  return false;
}

function isBooleanValue(value: unknown): boolean {
  if (typeof value === "boolean") return true;
  if (typeof value === "string") return ["true", "false"].includes(value.trim().toLowerCase());
  return false;
}

function isDateValue(value: unknown): boolean {
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  if (typeof value !== "string") return false;
  const text = value.trim();
  if (text === "") return false;
  // A bare date must be a real calendar date in ISO shape; a
  // timestamp just has to parse (the input control produces
  // ISO; free text gets Date.parse's leniency).
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const parsed = new Date(`${text}T12:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text;
  }
  return !Number.isNaN(Date.parse(text));
}

/** Validate a record's values against an entity's fields under
 * a mapping: returns { fieldName: message } — EMPTY when the
 * record is valid. Rules: an effectively-required field that is
 * missing/blank is an error; a PRESENT value is type-checked
 * (numeric fields must be numeric, boolean fields boolean,
 * date/timestamp fields parseable). Unknown keys in `values`
 * are ignored — a form may carry more than the schema. */
export function validateRecord(
  entity: SchemaEntity,
  values: Record<string, unknown>,
  mapping: EntityMapping = getEntityMapping(),
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of entity.fields) {
    const value = values[field.name];
    if (isBlankValue(value)) {
      if (effectiveRequiredForInput(entity, field, mapping)) {
        errors[field.name] = `${field.name} is required.`;
      }
      continue;
    }
    if (isNumericType(field.type) && !isNumericValue(value)) {
      errors[field.name] = `${field.name} must be a number.`;
    } else if (field.type === "boolean" && !isBooleanValue(value)) {
      errors[field.name] = `${field.name} must be true or false.`;
    } else if (isDateType(field.type) && !isDateValue(value)) {
      errors[field.name] = `${field.name} must be a valid date.`;
    }
  }
  return errors;
}
