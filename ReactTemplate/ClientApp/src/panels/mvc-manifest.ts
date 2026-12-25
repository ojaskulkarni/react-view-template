import { handleMvcUnauthorized } from "./mvc-core";
import { shellVisibilityFromConfig, type ShellVisibility } from "./shell-visibility";
import { libraryLog } from "../store/log";

// ------------------------------------------------ mvc manifest
// The panel manifest client (Dec 24, 2026): the ReactTemplate
// MVC app declares its hostable panels at GET /Panels/Manifest
// (PanelsController); the shell fetches that declaration once,
// caches it, and the URL builders in mvc-core resolve through
// it — no entity route is hardcoded in the shell anymore. When
// the manifest cannot be fetched (the MVC app is down, or an
// older build without the endpoint), the builders fall back to
// the built-in entities below, so the panels behave exactly as
// they did before the manifest existed.
//
// Adding an entity is now a server-side act: a manifest entry
// plus its controllers and views on the MVC side. The shell
// picks the entry up on load with no code change.
//
// The cache is module-level, like the facade's registries: the
// panel bodies are Dockview-mounted, so there is no prop path
// to carry the manifest down. loadMvcManifest never rejects —
// a failed fetch resolves null and the fallback keeps working;
// only a successful load is cached for good, so a panel opened
// after the MVC app comes up still discovers the manifest.

/** One related-entity column of an entity: when the named field
 * is empty for a row of the entity's results list, the fragment
 * renders a create link (label) to the RELATED entity's create
 * form. The URL is never declared here — it resolves from the
 * related entity's own createUrl in the same manifest. */
export interface MvcPanelRelation {
  field: string;
  entity: string;
  label: string;
}

/** One hostable entity's panel endpoints, as the MVC app
 * declares them. URLs are relative to the MVC base; openUrl
 * carries an {id} placeholder for the record id. relations is
 * the entity's related-entity create links (empty when it has
 * none); the parser normalizes a missing list to empty. */
export interface MvcPanelEntity {
  key: string;
  title: string;
  masterUrl: string;
  resultsUrl: string;
  openUrl: string;
  createUrl: string;
  searchParam: string;
  changedEvent: string;
  relations: MvcPanelRelation[];
}

/** The manifest document: a version and one entry per entity. */
export interface MvcPanelManifest {
  version: number;
  entities: MvcPanelEntity[];
}

/** The built-in contacts entity — the pre-manifest values, kept
 * as the fallback so the POC works even when the manifest
 * cannot be fetched. Must stay in step with PanelManifest.cs. */
export const BUILTIN_CONTACTS_ENTITY: MvcPanelEntity = {
  key: "contacts",
  title: "Contacts POC",
  masterUrl: "/Contacts?panel=1",
  resultsUrl: "/Contacts/Results?panel=1",
  openUrl: "/ContactsEdit/Open/{id}?panel=1",
  createUrl: "/ContactsEdit/Create?panel=1",
  searchParam: "q",
  changedEvent: "contacts:changed",
  relations: [],
};

/** The built-in businesses entity (Dec 24, 2026) — the same
 * fallback role as contacts. Must stay in step with
 * PanelManifest.cs. */
export const BUILTIN_BUSINESSES_ENTITY: MvcPanelEntity = {
  key: "businesses",
  title: "Businesses",
  masterUrl: "/Businesses?panel=1",
  resultsUrl: "/Businesses/Results?panel=1",
  openUrl: "/BusinessesEdit/Open/{id}?panel=1",
  createUrl: "/BusinessesEdit/Create?panel=1",
  searchParam: "q",
  changedEvent: "businesses:changed",
  relations: [],
};

/** The built-in users entity. Its contactId relation is the
 * domain's optional foreign key to a contact: an empty
 * Represents-contact cell in the users list links to the
 * contacts create form. */
export const BUILTIN_USERS_ENTITY: MvcPanelEntity = {
  key: "users",
  title: "Users",
  masterUrl: "/Users?panel=1",
  resultsUrl: "/Users/Results?panel=1",
  openUrl: "/UsersEdit/Open/{id}?panel=1",
  createUrl: "/UsersEdit/Create?panel=1",
  searchParam: "q",
  changedEvent: "users:changed",
  relations: [{ field: "contactId", entity: "contacts", label: "+ Add contact" }],
};

/** The built-in periods entity. Its businessId relation is the
 * domain's foreign key to a business: a period whose business
 * no longer exists links to the businesses create form. */
export const BUILTIN_PERIODS_ENTITY: MvcPanelEntity = {
  key: "periods",
  title: "Periods",
  masterUrl: "/Periods?panel=1",
  resultsUrl: "/Periods/Results?panel=1",
  openUrl: "/PeriodsEdit/Open/{id}?panel=1",
  createUrl: "/PeriodsEdit/Create?panel=1",
  searchParam: "q",
  changedEvent: "periods:changed",
  relations: [{ field: "businessId", entity: "businesses", label: "+ Add business" }],
};

/** The built-in entries entity (Dec 24, 2026, Phase 3) — the
 * schema-forms master for the schema `entry` entity (public
 * entries table). Must stay in step with PanelManifest.cs. */
export const BUILTIN_ENTRIES_ENTITY: MvcPanelEntity = {
  key: "entries",
  title: "Entries",
  masterUrl: "/Entries?panel=1",
  resultsUrl: "/Entries/Results?panel=1",
  openUrl: "/EntriesEdit/Open/{id}?panel=1",
  createUrl: "/EntriesEdit/Create?panel=1",
  searchParam: "q",
  changedEvent: "entries:changed",
  relations: [],
};

/** The built-in paymentRecords entity (Dec 24, 2026, Phase 3) —
 * the schema-forms master for the schema `paymentRecord` entity
 * (public payment_records table). Must stay in step with
 * PanelManifest.cs. */
export const BUILTIN_PAYMENT_RECORDS_ENTITY: MvcPanelEntity = {
  key: "paymentRecords",
  title: "Payment Records",
  masterUrl: "/PaymentRecords?panel=1",
  resultsUrl: "/PaymentRecords/Results?panel=1",
  openUrl: "/PaymentRecordsEdit/Open/{id}?panel=1",
  createUrl: "/PaymentRecordsEdit/Create?panel=1",
  searchParam: "q",
  changedEvent: "paymentRecords:changed",
  relations: [],
};

/** Every built-in fallback entity, in declaration order — the
 * launcher's dynamic section shows these when the manifest
 * cannot be fetched, and the generic builders resolve through
 * them per entity. Must stay in step with PanelManifest.cs. */
export const BUILTIN_ENTITIES: MvcPanelEntity[] = [
  BUILTIN_CONTACTS_ENTITY,
  BUILTIN_BUSINESSES_ENTITY,
  BUILTIN_USERS_ENTITY,
  BUILTIN_PERIODS_ENTITY,
  BUILTIN_ENTRIES_ENTITY,
  BUILTIN_PAYMENT_RECORDS_ENTITY,
];

const ENTITY_FIELDS = [
  "key",
  "title",
  "masterUrl",
  "resultsUrl",
  "openUrl",
  "createUrl",
  "searchParam",
  "changedEvent",
] as const;

/** The manifest version this shell understands. A manifest
 * declaring any other version is INCOMPATIBLE: the shell
 * degrades to the built-in fallback entities and says so (the
 * launcher notice + the library log), instead of breaking
 * silently — the manifest compatibility check (Dec 24, 2026). */
export const SUPPORTED_MANIFEST_VERSION = 1;

/** Validate one manifest document, naming the problem when it
 * does not parse. Strict on purpose — every field present and a
 * non-empty string, version exactly SUPPORTED_MANIFEST_VERSION —
 * because the builders trust the result blindly; anything off
 * reads as "no manifest" and the fallback takes over. */
function validateManifest(
  data: unknown,
): { manifest: MvcPanelManifest } | { problem: string } {
  if (typeof data !== "object" || data === null) return { problem: "the document is not an object" };
  const { version, entities } = data as { version?: unknown; entities?: unknown };
  if (version !== SUPPORTED_MANIFEST_VERSION) {
    return {
      problem: `version ${JSON.stringify(version) ?? "missing"} (this shell supports ${SUPPORTED_MANIFEST_VERSION})`,
    };
  }
  if (!Array.isArray(entities)) return { problem: "entities is missing or not a list" };
  const parsed: MvcPanelEntity[] = [];
  for (const [index, raw] of entities.entries()) {
    if (typeof raw !== "object" || raw === null) return { problem: `entity ${index} is not an object` };
    const record = raw as Record<string, unknown>;
    const entity = {} as Record<string, string>;
    for (const field of ENTITY_FIELDS) {
      const value = record[field];
      if (typeof value !== "string" || value === "") {
        return { problem: `entity ${index} field "${field}" is missing or empty` };
      }
      entity[field] = value;
    }
    const parsedEntity = entity as unknown as MvcPanelEntity;
    // relations is optional in the document; when present it
    // must be a list of {field, entity, label} non-empty strings
    // or the whole document reads as "no manifest". Absent
    // normalizes to an empty list, so a parsed entity always
    // carries the field (the built-ins do too).
    parsedEntity.relations = [];
    if ("relations" in record) {
      const rawRelations = record.relations;
      if (!Array.isArray(rawRelations)) return { problem: `entity ${index} relations is not a list` };
      for (const rawRelation of rawRelations) {
        if (typeof rawRelation !== "object" || rawRelation === null) {
          return { problem: `entity ${index} has a relation that is not an object` };
        }
        const rel = rawRelation as Record<string, unknown>;
        const { field, entity: relEntity, label } = rel;
        if (typeof field !== "string" || field === "") return { problem: `entity ${index} relation field is missing or empty` };
        if (typeof relEntity !== "string" || relEntity === "") return { problem: `entity ${index} relation entity is missing or empty` };
        if (typeof label !== "string" || label === "") return { problem: `entity ${index} relation label is missing or empty` };
        parsedEntity.relations.push({ field, entity: relEntity, label });
      }
    }
    parsed.push(parsedEntity);
  }
  return { manifest: { version: SUPPORTED_MANIFEST_VERSION, entities: parsed } };
}

/** Read one manifest document (null when it does not parse). */
export function parseMvcManifest(data: unknown): MvcPanelManifest | null {
  const result = validateManifest(data);
  return "manifest" in result ? result.manifest : null;
}

/** Parse with the problem named — the compatibility check and
 * the diagnostics view use this to say WHY the fallback is in
 * use instead of failing silently. */
export function parseMvcManifestWithProblem(
  data: unknown,
): { manifest: MvcPanelManifest | null; problem: string | null } {
  const result = validateManifest(data);
  return "manifest" in result
    ? { manifest: result.manifest, problem: null }
    : { manifest: null, problem: result.problem };
}

// ------------------------------------------------------- cache

let cachedManifest: MvcPanelManifest | null = null;
let manifestRequest: Promise<MvcPanelManifest | null> | null = null;

// ---------------------------------------------- shell visibility
// The manifest document's "shell" member (Dec 25, 2026,
// PanelHost 0.5.0): the host's "Shell" configuration section,
// served by PanelsController alongside the entities — the
// STARTUP visibility for the shell's five surfaces (Ask,
// predefined, MVC, direct entity, charts; see
// shell-visibility.ts). It is an ADDITIVE, OPTIONAL member: it
// is not part of the validated entity contract (the manifest
// version stays 1 — shells that do not know the member ignore
// it, exactly as they ignore any unknown field), it is parsed
// leniently (only an explicit false hides), and it is cached
// separately from the manifest proper so the validated shape
// above is untouched. Null until a manifest loads; the shell
// treats null as "no startup config" (everything shown).

let cachedShellVisibility: ShellVisibility | null = null;

/** The startup shell visibility the loaded manifest declared,
 * or null when no manifest has loaded (yet) or the document
 * carried no usable "shell" member distinction — the value is
 * fully normalized either way: a loaded manifest always yields
 * a complete ShellVisibility (absent member = all shown). */
export function mvcManifestShell(): ShellVisibility | null {
  return cachedShellVisibility;
}

// ------------------------------------------- compatibility status
// The startup compatibility check's outcome (Dec 24, 2026):
// "loaded" (the manifest parsed, version supported), "fallback"
// (unreachable / HTTP error / unparseable — built-in entities in
// use), "incompatible" (a manifest answered but declares a
// version this shell does not support), "not-loaded" (no attempt
// yet). The launcher shows a notice for fallback/incompatible;
// the diagnostics panel shows the full status.

export interface ManifestStatus {
  state: "not-loaded" | "loaded" | "fallback" | "incompatible";
  /** The URL the manifest was (or would be) fetched from. */
  source?: string;
  /** The version the manifest declared, when one answered. */
  version?: number;
  /** Why the fallback is in use, in plain words. */
  problem?: string;
}

let manifestStatus: ManifestStatus = { state: "not-loaded" };

export function mvcManifestStatus(): ManifestStatus {
  return manifestStatus;
}

/** The user-facing line for a degraded manifest state (null
 * when everything is fine or nothing has loaded yet). */
export function manifestStatusMessage(status: ManifestStatus): string | null {
  if (status.state === "incompatible") {
    return `The panel manifest is version ${status.version}, which this shell does not support (version ${SUPPORTED_MANIFEST_VERSION}). Showing the built-in panels instead.`;
  }
  if (status.state === "fallback") {
    return `The panel manifest could not be loaded (${status.problem ?? "unreachable"}). Showing the built-in panels instead.`;
  }
  return null;
}

/** The cached manifest, or null when it has not loaded (yet)
 * or could not be fetched. Synchronous on purpose: the URL
 * builders resolve through it without becoming async. */
export function mvcManifest(): MvcPanelManifest | null {
  return cachedManifest;
}

/** One entity from the cached manifest, or undefined when the
 * manifest has not loaded or declares no such entity. */
export function mvcManifestEntity(key: string): MvcPanelEntity | undefined {
  return cachedManifest?.entities.find((e) => e.key === key);
}

/** One entity from the built-in fallbacks, or undefined when the
 * shell has no built-in copy of that key. */
export function mvcFallbackEntity(key: string): MvcPanelEntity | undefined {
  return BUILTIN_ENTITIES.find((e) => e.key === key);
}

/** The entities the shell can offer right now: the loaded
 * manifest's declaration when it has loaded (the MVC project is
 * the source of truth), the built-in fallbacks otherwise — the
 * launcher's dynamic section renders exactly this list. */
export function mvcEntities(): MvcPanelEntity[] {
  return cachedManifest?.entities ?? BUILTIN_ENTITIES;
}

/** Fetch the manifest once and cache it. Never rejects: a
 * failed fetch (or an unparseable document) resolves null and
 * the builders keep using the built-in fallback; a later call
 * may retry, so a panel opened after the MVC app starts still
 * discovers it. Safe to call from every panel load — only the
 * first in-flight call goes to the network. */
export function loadMvcManifest(
  base: string,
  fetcher: typeof fetch = fetch,
): Promise<MvcPanelManifest | null> {
  if (cachedManifest) return Promise.resolve(cachedManifest);
  if (!manifestRequest) {
    manifestRequest = (async () => {
      const source = `${base}/Panels/Manifest`;
      try {
        const res = await fetcher(source, { credentials: "include" });
        if (!res.ok) {
          if (res.status === 401) handleMvcUnauthorized(res.status, base);
          manifestStatus = { state: "fallback", source, problem: res.status === 401 ? "not signed in (HTTP 401)" : `HTTP ${res.status}` };
          libraryLog("error", `Manifest load failed: HTTP ${res.status} from ${source}; built-in fallback entities in use.`);
          return null;
        }
        const data: unknown = await res.json();
        const { manifest, problem } = parseMvcManifestWithProblem(data);
        if (manifest) {
          cachedManifest = manifest;
          // The additive "shell" member rides the same document
          // (see the shell-visibility note above): parsed from
          // the raw document, leniently, only on a manifest that
          // itself validated — an incompatible document's config
          // is not trusted either.
          cachedShellVisibility = shellVisibilityFromConfig(
            (data as { shell?: unknown }).shell,
          );
          manifestStatus = { state: "loaded", source, version: manifest.version };
          libraryLog(
            "manifest",
            `Manifest loaded from ${source}: ${manifest.entities.length} entities (${manifest.entities.map((e) => e.key).join(", ")}).`,
          );
          return manifest;
        }
        const declaredVersion =
          typeof data === "object" && data !== null && typeof (data as { version?: unknown }).version === "number"
            ? (data as { version: number }).version
            : undefined;
        const incompatible = declaredVersion !== undefined && declaredVersion !== SUPPORTED_MANIFEST_VERSION;
        manifestStatus = {
          state: incompatible ? "incompatible" : "fallback",
          source,
          version: declaredVersion,
          problem: problem ?? "unparseable document",
        };
        libraryLog(
          "error",
          `Manifest ${incompatible ? "incompatible" : "parse failed"}: ${problem ?? "unparseable document"} (${source}); built-in fallback entities in use.`,
        );
        return null;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        manifestStatus = { state: "fallback", source, problem: message };
        libraryLog("error", `Manifest load failed: ${message} (${source}); built-in fallback entities in use.`);
        return null;
      } finally {
        manifestRequest = null;
      }
    })();
  }
  return manifestRequest;
}

/** Test hook: forget the cached manifest and any in-flight
 * load, so a test can start from the not-loaded state. */
export function resetMvcManifest(): void {
  cachedManifest = null;
  manifestRequest = null;
  cachedShellVisibility = null;
  manifestStatus = { state: "not-loaded" };
}
