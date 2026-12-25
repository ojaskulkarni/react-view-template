// --------------------------------------------------- mvc core
// The generic machinery of the MVC-hosted panels (Dec 24, 2026):
// everything the Contacts POC proved for one entity, parameterized
// by the manifest entity — the fragment URL builders, the
// deterministic panel identities and descriptors, the
// save-outcome rule, the per-entity changed bus, the
// related-entity create-link resolution, and the launcher's
// two-section derivation. mvc-contacts-core.ts is now a thin
// contacts-pinned wrapper over this module (the POC's historical
// panel ids live there); the bodies (mvc-bodies.tsx) run on this
// module directly for every entity.
//
// Resolution rule (mvc-manifest.ts): an entity is the manifest's
// declaration when it has loaded, the built-in fallback
// (BUILTIN_ENTITIES) when it has not — the MVC project is the
// source of truth, and no route is hardcoded here.

import type { ViewPanelDescriptor } from "./engine";
import {
  mvcEntities,
  mvcFallbackEntity,
  mvcManifestEntity,
  type MvcPanelEntity,
  type MvcPanelRelation,
} from "./mvc-manifest";
import { PANEL_REGISTRY } from "../store/layoutSlice";

/** The generic master panel's hosted-view key (ViewPanel
 * dispatches on it). Contacts masters restored from older saved
 * layouts keep the historical "mvc-contacts" key — the same body
 * serves both. */
export const MVC_MASTER_PANEL_KEY = "mvc-master";
/** The generic edit panel's hosted-view key. */
export const MVC_EDIT_PANEL_KEY = "mvc-edit";

/** Where the ReactTemplate MVC app runs, resolved from the
 * build-time environment. An explicit VITE_MVC_BASE_URL always
 * wins — a host that serves the shell and the MVC app from one
 * origin sets it to "" (same-origin relative fetches), and a
 * trailing slash never survives. Unset, the default depends on
 * the build: the Vite DEV SERVER defaults to the POC's
 * standalone dev address (http://localhost:5180, the
 * `dotnet run` origin the shell on :5173 talks to), while a
 * PRODUCTION build defaults to same-origin (""). A deployed
 * shell must never fall back to localhost: that address is the
 * VISITOR's own machine, so every MVC call is refused and the
 * panels spin on Loading… — the Dec 24, 2026 view.ojas.here
 * bug, where the Azure build (no VITE_MVC_BASE_URL set) baked
 * the dev default into the production bundle. */
export function resolveMvcBaseUrl(env: {
  VITE_MVC_BASE_URL?: string;
  DEV?: boolean;
}): string {
  if (typeof env.VITE_MVC_BASE_URL === "string") {
    return env.VITE_MVC_BASE_URL.replace(/\/+$/, "");
  }
  return env.DEV ? "http://localhost:5180" : "";
}

export function mvcBaseUrl(): string {
  const env = (import.meta as { env?: Record<string, string | boolean | undefined> }).env;
  return resolveMvcBaseUrl({
    VITE_MVC_BASE_URL: env?.VITE_MVC_BASE_URL as string | undefined,
    DEV: env?.DEV as boolean | undefined,
  });
}

/** How a base reads in a user-facing message: a same-origin
 * base is "this origin", never a blank after "running at". */
export function mvcBaseLabel(base: string): string {
  return base === "" ? "this origin" : base;
}

// ------------------------------------------- signed-out routing
// The access gate (Dec 24, 2026): sign-in gates EVERYTHING in
// the MVC host — a signed-out user's manifest, fragment, and
// Ask calls answer 401 (page requests redirect server-side).
// The shell's answer to a 401 is to route the user to the
// host's sign-in page instead of showing broken panels: every
// MVC fetch path funnels its response status through
// handleMvcUnauthorized. A returnUrl rides along only for a
// same-origin (local) path — the server's sign-in honors local
// URLs only, by design.

/** The MVC host's sign-in URL for the given base. */
export function mvcSignInUrl(base: string, returnTo?: string): string {
  return returnTo && returnTo.startsWith("/")
    ? `${base}/Account/Login?returnUrl=${encodeURIComponent(returnTo)}`
    : `${base}/Account/Login`;
}

/** Whether a response status is the gate's refusal. */
export function isUnauthorizedStatus(status: number): boolean {
  return status === 401;
}

let unauthorizedHandler: ((url: string) => void) | null = null;

/** Test hook / host override for the signed-out navigation. */
export function setMvcUnauthorizedHandler(handler: ((url: string) => void) | null): void {
  unauthorizedHandler = handler;
}

/** Route the user to sign-in when a response is the gate's 401.
 * Returns true when it handled the response (the caller should
 * stop — the page is going away). In a non-browser environment
 * without a registered handler it still reports handled, so the
 * caller never renders a broken panel from a 401 body. */
export function handleMvcUnauthorized(status: number, base: string = mvcBaseUrl()): boolean {
  if (!isUnauthorizedStatus(status)) return false;
  const url = mvcSignInUrl(base);
  if (unauthorizedHandler) unauthorizedHandler(url);
  else if (typeof window !== "undefined") window.location.assign(url);
  return true;
}

// ------------------------------------------------- fragments
// What a panel-fragment response must look like, and the one
// fetch that enforces it. Fragments are PARTIALS by contract:
// markup with no document wrapper. A same-origin static host
// answers an unknown path with the shell's own index.html (the
// SPA fallback) and a 200 — without this check the panel would
// inject the whole shell page as its fragment, and an empty
// 200 would render as a blank panel. Either reads as a load
// FAILURE here, so the panel lands on its error state.

/** Whether a response body is a panel fragment: non-empty
 * markup that is not a full HTML document (no doctype, no
 * <html> element near the start). */
export function isPanelFragmentHtml(html: string): boolean {
  const text = html.trimStart();
  if (text === "") return false;
  const head = text.slice(0, 1024).toLowerCase();
  return !head.startsWith("<!doctype") && !head.includes("<html");
}

/** The refusal of a fragment fetch: the HTTP status rides
 * along when there is one, so a caller can special-case a
 * status (the edit body's 404 = the record is gone) without
 * parsing the message. */
export class PanelFragmentError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "PanelFragmentError";
    this.status = status;
  }
}

/** Fetch one panel fragment and return its HTML. Throws
 * PanelFragmentError (or the fetcher's own error) on ANY
 * failure: a refused/unreachable fetch, a non-OK status, or a
 * body that is not a fragment. A 401 is routed to sign-in
 * first (handleMvcUnauthorized), like every MVC fetch path.
 * The caller owns the panel-data dispatches around the call:
 * panelLoadStarted before, panelLoadSucceeded on the returned
 * HTML, panelLoadFailed on a throw — a throw must ALWAYS pair
 * with panelLoadFailed, or the panel's processing indicator
 * spins forever over its error state. */
export async function fetchPanelFragment(
  url: string,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const res = await fetcher(url, {
    headers: { "X-Panel": "1" },
    credentials: "include",
  });
  handleMvcUnauthorized(res.status);
  if (!res.ok) {
    throw new PanelFragmentError(`The MVC app answered ${res.status}.`, res.status);
  }
  const text = await res.text();
  if (!isPanelFragmentHtml(text)) {
    throw new PanelFragmentError(
      "the answer was a full page, not a panel fragment (no MVC app is serving panel fragments at this address)",
    );
  }
  return text;
}

/** The entity the builders resolve through: the manifest's
 * declaration when it has loaded, the built-in fallback
 * otherwise; undefined when neither knows the key. */
export function mvcEntityFor(key: string): MvcPanelEntity | undefined {
  return mvcManifestEntity(key) ?? mvcFallbackEntity(key);
}

/** Append the search parameter to a declared fragment URL. A
 * blank query leaves the URL as declared; the separator follows
 * the URL (the declared URLs already carry ?panel=1). */
function withSearch(url: string, param: string, query?: string): string {
  const q = query?.trim();
  if (!q) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}${param}=${encodeURIComponent(q)}`;
}

/** The master fragment URL: search form + New + list, no layout. */
export function mvcEntityMasterUrl(base: string, entity: MvcPanelEntity, query?: string): string {
  return `${base}${withSearch(entity.masterUrl, entity.searchParam, query)}`;
}

/** The results-list fragment URL (the master panel's list region,
 * when a caller wants just the list). */
export function mvcEntityResultsUrl(base: string, entity: MvcPanelEntity, query?: string): string {
  return `${base}${withSearch(entity.resultsUrl, entity.searchParam, query)}`;
}

/** The edit fragment URL: the record's form, or the empty form
 * for a new record (recordId null). */
export function mvcEntityEditUrl(base: string, entity: MvcPanelEntity, recordId: number | null): string {
  return recordId == null
    ? `${base}${entity.createUrl}`
    : `${base}${entity.openUrl.replace("{id}", String(recordId))}`;
}

/** The master panel's deterministic id. */
export function mvcMasterPanelId(key: string): string {
  return `view-mvc-${key}`;
}

/** The edit panel's deterministic id: one record, one panel; one
 * shared "new record" panel per entity. */
export function mvcEditPanelId(key: string, recordId: number | null): string {
  return recordId == null ? `mvc-edit-${key}-new` : `mvc-edit-${key}-${recordId}`;
}

/** A master panel's descriptor. recordKind carries the entity
 * key — it is how the generic body knows which entity it hosts,
 * and it survives a layout save/restore through the engine's
 * sanitizeViewPanels. */
export function mvcEntityMasterDescriptor(entity: MvcPanelEntity): ViewPanelDescriptor {
  return {
    id: mvcMasterPanelId(entity.key),
    kind: "panel",
    title: entity.title,
    panelId: MVC_MASTER_PANEL_KEY,
    recordKind: entity.key,
  };
}

/** An edit panel's descriptor. Only identity rides in it — panel
 * key + entity key + recordId — never content: a restored panel
 * re-fetches its fragment from the MVC app. */
export function mvcEntityEditDescriptor(
  entity: MvcPanelEntity,
  recordId: number | null,
  name?: string,
): ViewPanelDescriptor {
  const descriptor: ViewPanelDescriptor = {
    id: mvcEditPanelId(entity.key, recordId),
    kind: "panel",
    title: recordId == null ? `New ${entity.title}` : (name ?? `${entity.title} #${recordId}`),
    panelId: MVC_EDIT_PANEL_KEY,
    recordKind: entity.key,
  };
  if (recordId != null) descriptor.recordId = recordId;
  return descriptor;
}

/** What a panel-mode form POST's response means: "changed" — the
 * save/delete landed (the HX-Trigger signal names THIS entity's
 * change event) and the body is the updated list fragment;
 * "form" — the response is the edit form again (validation
 * errors ride in it). Decided from the header alone. */
export function panelSaveOutcomeFor(
  entity: MvcPanelEntity,
  headers: { get(name: string): string | null },
): "changed" | "form" {
  const trigger = headers.get("HX-Trigger");
  return trigger != null && trigger.includes(entity.changedEvent) ? "changed" : "form";
}

// ------------------------------------------- related entities

/** The relation an entity declares for a field, or undefined
 * when the field is not a related-entity column. */
export function mvcRelationFor(entity: MvcPanelEntity, field: string): MvcPanelRelation | undefined {
  return entity.relations.find((r) => r.field === field);
}

/** The create URL for a row whose related-entity column (field)
 * is empty: the relation's label names the link; the URL resolves
 * from the RELATED entity's createUrl in the same manifest (or
 * its built-in fallback) — never a hardcoded route. Null when
 * the entity declares no such relation, or the related entity is
 * unknown. */
export function mvcRelationCreateUrl(base: string, entity: MvcPanelEntity, field: string): string | null {
  const relation = mvcRelationFor(entity, field);
  if (!relation) return null;
  const related = mvcEntityFor(relation.entity);
  return related ? `${base}${related.createUrl}` : null;
}

/** The open URL for a row whose related-entity column (field)
 * names a record: the related entity's openUrl with the id
 * filled in. Null under the same conditions as the create URL. */
export function mvcRelationOpenUrl(
  base: string,
  entity: MvcPanelEntity,
  field: string,
  recordId: number,
): string | null {
  const relation = mvcRelationFor(entity, field);
  if (!relation) return null;
  const related = mvcEntityFor(relation.entity);
  return related ? `${base}${related.openUrl.replace("{id}", String(recordId))}` : null;
}

// --------------------------------------- related-entities structure
// The compact related-entities summary a panel renders for an
// entity (the edit form's Related section; the Ask layer reads
// the same shape): ONE entry per declared relation — the field,
// the related entity and its title, the create-link label, and
// the related entity's create/open URL templates. Lean by
// construction: it carries relations only, never the entity's
// field list, so it stays a readable summary at 100+ entities
// and ~100-field tables, and the manifest payload stays small
// (fields live in the agent contract, not the manifest).
// Source-agnostic: derived from the manifest here; a
// schema-generated manifest would produce the identical shape.

export interface RelatedEntitySummary {
  field: string;
  entity: string;
  title: string;
  label: string;
  createUrl: string;
  openUrl: string;
}

export function mvcRelatedStructure(entity: MvcPanelEntity): RelatedEntitySummary[] {
  const out: RelatedEntitySummary[] = [];
  for (const relation of entity.relations) {
    const related = mvcEntityFor(relation.entity);
    if (!related) continue;
    out.push({
      field: relation.field,
      entity: related.key,
      title: related.title,
      label: relation.label,
      createUrl: related.createUrl,
      openUrl: related.openUrl,
    });
  }
  return out;
}

// ------------------------------------------------- changed bus
// The cross-panel signal, one bus per entity (keyed by the
// entity's declared change event): an edit panel saved or
// deleted a record; every open master panel OF THAT ENTITY
// reloads its list. Module-level like the facade's dirty
// registry — panel bodies are Dockview-mounted, so there is no
// prop path between them.

type MvcChangedListener = () => void;

const changedBuses = new Map<string, Set<MvcChangedListener>>();

export function subscribeMvcChanged(entity: MvcPanelEntity, listener: MvcChangedListener): () => void {
  let bus = changedBuses.get(entity.changedEvent);
  if (!bus) {
    bus = new Set();
    changedBuses.set(entity.changedEvent, bus);
  }
  bus.add(listener);
  return () => {
    bus.delete(listener);
  };
}

export function notifyMvcChanged(entity: MvcPanelEntity): void {
  const bus = changedBuses.get(entity.changedEvent);
  if (!bus) return;
  // Set iteration tolerates a listener unsubscribing mid-notify.
  for (const listener of bus) listener();
}

// -------------------------------------------- launcher sections
// The launcher's two sections (Dec 24, 2026): the CERTIFIED
// section is the template's built-in registry (PANEL_REGISTRY),
// unchanged; the DYNAMIC section is one entry per entity the MVC
// project declares — derived from the manifest (mvcEntities:
// the loaded declaration, or the built-in fallbacks when the
// manifest is unreachable), never a hardcoded per-entity list.
// The Contacts POC moved here from the registry: it is an MVC
// panel like the others now.

export interface LauncherSections {
  certified: ViewPanelDescriptor[];
  dynamic: ViewPanelDescriptor[];
}

export function launcherSections(): LauncherSections {
  return {
    certified: PANEL_REGISTRY,
    dynamic: mvcEntities().map(mvcEntityMasterDescriptor),
  };
}

// --------------------------------- launcher related-entities block
// The left panel's related-entities structure (Dec 24, 2026):
// for the ACTIVE panel's entity, one compact entry per declared
// relation — the related entity's title (opens its master panel,
// focus-or-create) and the relation's create label (opens its
// create panel). Entity-level navigation: the per-RECORD state
// (which record is linked, the empty-relation create link for
// THIS record) lives in the edit form's own Related section;
// this block is the hub that gets you to the related entity from
// anywhere. Lean at scale by the same construction as
// mvcRelatedStructure: relations only, a handful of rows, no
// tree, no fields.

export interface LauncherRelatedEntry {
  field: string;
  entity: string;
  title: string;
  label: string;
}

export function launcherRelatedEntries(
  activePanel: ViewPanelDescriptor | undefined,
): LauncherRelatedEntry[] {
  const key = activePanel?.recordKind;
  if (!key) return [];
  const entity = mvcEntityFor(key);
  if (!entity) return [];
  return mvcRelatedStructure(entity).map((s) => ({
    field: s.field,
    entity: s.entity,
    title: s.title,
    label: s.label,
  }));
}
