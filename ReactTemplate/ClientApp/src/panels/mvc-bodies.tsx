// ----------------------------------------------- mvc bodies
// The two Dockview bodies that host the ReactTemplate MVC app's
// forms as server-rendered fragments, generic over the manifest
// entity (Dec 24, 2026 — the Contacts POC bodies, generalized):
//
//   - MvcMasterBody — a master panel for ANY declared entity:
//     fetches the master fragment (search + New + list) and
//     injects it. Its search submits and its Open / New controls
//     are intercepted — Open and New open the edit fragment in a
//     NEW Dockview panel beside the master (openers.ts → the
//     facade; in docked mode the binding places it right of the
//     active panel, which the click just made the master; in
//     tabbed mode it stacks as a tab in the master's group;
//     focus-or-create, never a duplicate). A results cell for a
//     RELATED entity that is empty renders a create link
//     (data-open-create="<entity key>") — intercepted here too:
//     it opens the related entity's create panel the same way.
//     Nothing here navigates the browser page.
//   - MvcEditBody — one record's edit panel (or the shared
//     new-record panel) for any entity: fetches the edit
//     fragment; form posts are intercepted and fetched with the
//     antiforgery token the form itself carries, so a submit
//     never navigates either. A "changed" outcome (the
//     HX-Trigger signal naming the entity's change event)
//     notifies that entity's masters through the bus and closes
//     this panel; a "form" outcome re-renders the returned
//     fragment (validation errors). A 404 means the record is
//     gone (a restored panel for a since-deleted record) and the
//     panel says so.
//
// Which entity a body hosts rides in its descriptor's recordKind
// (mvc-core's descriptors carry it; it survives layout restore).
// POC-era descriptors have no recordKind — their historical panel
// keys ("mvc-contacts" / "mvc-contact-edit") still name contacts,
// and the contacts bodies below are those keys' registrations.
//
// Fragments contain no scripts by design — the shell owns all
// scripting, and these bodies bind everything through delegation
// on the container, so injected content needs no re-binding.
// Form actions are resolved against the MVC base URL, never the
// shell's origin (a relative action in injected HTML would
// otherwise resolve against the page that hosts it).
//
// The fragment URLs themselves come from the MVC app's panel
// manifest (mvc-manifest.ts): each body's load awaits the
// once-only manifest fetch before resolving its URL, so the
// routes are the server's declaration, with the built-in entity
// as the fallback when the manifest cannot be fetched.
//
// EXTENDED Dec 24, 2026 (Ask layer + panel data cache):
//   - Fragment loads go through the REDUX panel-data cache
//     (store/panelDataSlice.ts): a ready entry is served from
//     state with no fetch (switching panels never refetches);
//     the entity's changed event invalidates its entries, and
//     the master body then refetches. The per-panel PROCESSING
//     overlay renders from the slice's loading flag.
//   - Both bodies register an Ask PANEL HANDLE (agent/
//     ask-panels.ts) so the Ask layer can scroll, read/write
//     fields (bulk included), save, and read validation errors
//     on the live panel.
// This file is EXISTING/EXTENDED — the POC bodies' fragment
// contract (delegation, antiforgery, HX-Trigger outcomes) is
// unchanged.
//
// FIXED Dec 24, 2026 (the view.ojas.here Loading… bug): loads
// run through mvc-core's fetchPanelFragment (a non-fragment
// body — a static host's index.html fallback — is a failure,
// not content), and the master body's catch now settles its
// panel-data entry with panelLoadFailed: previously a failed
// load left the entry in "loading", so the processing overlay
// spun forever on top of the rendered error state.
//
// MERGED Dec 24, 2026 (GitHub Copilot's PC-clone changes,
// ported onto the spinner fix above): fragment HTML is
// sanitized with DOMPurify before injection (sanitizeFragment
// below — scripts, event handlers, and style tags/attributes
// never reach the DOM), and the edit body's submit guards the
// form action's origin: the action resolves against the MVC
// base (or the shell's own origin when the base is the
// same-origin default) and the submit refuses to post anywhere
// else.

import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { shallowEqual } from "react-redux";
import DOMPurify from "dompurify";
import type { BodyProps } from "./bodies";
import { facadeRef, setPanelDirty } from "./facade";
import { openMvcEntityEdit } from "./openers";
import {
  fetchPanelFragment,
  handleMvcUnauthorized,
  isPanelFragmentHtml,
  mvcBaseLabel,
  mvcBaseUrl,
  mvcEntityEditUrl,
  mvcEntityFor,
  mvcEntityMasterUrl,
  notifyMvcChanged,
  PanelFragmentError,
  panelSaveOutcomeFor,
  subscribeMvcChanged,
} from "./mvc-core";
import { loadMvcManifest, type MvcPanelEntity } from "./mvc-manifest";
import { store, useAppDispatch, useAppSelector } from "../store/store";
import {
  panelCacheKey,
  panelEntityInvalidated,
  panelLoadFailed,
  panelLoadStarted,
  panelLoadSucceeded,
  selectPanelEntry,
  selectPanelLoading,
} from "../store/panelDataSlice";
import { parseValidationErrors } from "../agent/ask-core";
import { readFormFields, registerPanelHandle } from "../agent/ask-panels";
import {
  downloadTableExport,
  readDisplayedTable,
  type ExportFormat,
  type PanelExportReceipt,
} from "./export-client";
import { libraryLog } from "../store/log";
import { panelStatusText, selectPanelStatus } from "../store/refreshQueueSlice";

const PANEL_HEADERS = { "X-Panel": "1" } as const;

/** Sanitize a server fragment before it is injected (Copilot,
 * Dec 24, 2026): the HTML profile only, with style tags and
 * style attributes forbidden on top of DOMPurify's defaults
 * (which already strip scripts and event-handler attributes).
 * Fragments are first-party server markup, but they render
 * record data — this keeps a hostile or malformed record from
 * turning a panel into script. */
function sanitizeFragment(html: string): string {
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["style"],
    FORBID_ATTR: ["style"],
  });
}

// Fragment loads go through mvc-core's fetchPanelFragment: it
// routes a 401 to sign-in, refuses non-OK statuses, and
// refuses a body that is not a fragment (a static host's SPA
// fallback answering the fragment path with the shell's own
// index.html) — every failure reaches the bodies' catch, which
// settles the panel's loading flag and shows the error state.

/** The per-panel PROCESSING indicator (Dec 24, 2026): an overlay
 * on top of the panel, shown while the panel's Redux loading
 * flag is set — on genuine loads only (initial open, explicit
 * refresh, post-change refetch). A cached switch-back sets no
 * flag and shows nothing: navigation is served from state. */
export function PanelProcessingOverlay(props: { panelId: string }): ReactElement | null {
  const loading = useAppSelector((s) => selectPanelLoading(s, props.panelId));
  if (!loading) return null;
  return (
    <div className="panel-processing" role="status" aria-live="polite">
      <span className="panel-processing-spinner" aria-hidden="true" />
      <span>Loading…</span>
    </div>
  );
}

/** The panel's own STATUS LINE (Dec 24, 2026, Ojas's refinement):
 * a panel in the refresh queue's scope (direct entity / chart
 * panels; the Ask block and the Entity Diagram's schema status
 * via `queueKey`) displays its refresh status on itself — idle,
 * queued, refreshing, last-updated time, or the last error —
 * driven entirely by the queue's per-key state (what is
 * refreshing for it, what is waiting, when it last completed).
 * Per panel, at a glance; the shell shows nothing global.
 * `queueKey` overrides which queue key to read (the schema
 * refresh runs under SCHEMA_QUEUE_KEY, Ask runs under
 * ASK_QUEUE_KEY). */
export function PanelStatusLine(props: { panelId: string; queueKey?: string }): ReactElement {
  const status = useAppSelector(
    (s) => selectPanelStatus(s, props.queueKey ?? props.panelId),
    shallowEqual,
  );
  return (
    <div className={`panel-status-line panel-status-${status.phase}`} role="status">
      {panelStatusText(status)}
    </div>
  );
}

/** The entity key a body hosts: the descriptor's recordKind
 * (every descriptor the current shell mints carries it); POC-era
 * descriptors name contacts through their historical panel keys. */
function entityKeyOf(props: BodyProps): string | undefined {
  if (props.descriptor.recordKind) return props.descriptor.recordKind;
  if (props.descriptor.panelId === "mvc-contacts" || props.descriptor.panelId === "mvc-contact-edit") {
    return "contacts";
  }
  return undefined;
}

/** The library's STANDARD ERROR SURFACE (Dec 24, 2026): a failed
 * load shows this retry-able state inside the panel — never a
 * blank panel. Both MVC bodies use it; the ViewPanel error
 * boundary renders the same shape for unhandled exceptions. */
export function PanelErrorState(props: { message: string; onRetry: () => void }): ReactElement {
  return (
    <div>
      <p className="sub">{props.message}</p>
      <button type="button" className="btn btn-sm btn-outline-secondary" onClick={props.onRetry}>
        Retry
      </button>
    </div>
  );
}

// --------------------------------------------------------- master

export function MvcMasterBody(props: BodyProps): ReactElement {
  const entityKey = entityKeyOf(props);
  const base = mvcBaseUrl();
  const dispatch = useAppDispatch();
  const [html, setHtml] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [entity, setEntity] = useState<MvcPanelEntity | undefined>(() =>
    entityKey ? mvcEntityFor(entityKey) : undefined,
  );
  const queryRef = useRef("");
  const cacheKeyRef = useRef("");
  const entityRef = useRef(entity);
  const rootRef = useRef<HTMLElement | null>(null);

  const load = useCallback(
    async (query: string) => {
      queryRef.current = query;
      setError(null);
      let key: string | null = null;
      try {
        // Discover the panel manifest first (fetched once, then
        // cached; a failed fetch leaves the built-in fallback in
        // charge — mvc-manifest.ts), so the URL below resolves
        // through the MVC app's own declaration.
        await loadMvcManifest(base);
        const resolved = entityKey ? mvcEntityFor(entityKey) : undefined;
        if (!resolved) throw new Error(`the manifest declares no "${entityKey ?? "?"}" entity`);
        entityRef.current = resolved;
        setEntity(resolved);
        // No record cap (Dec 24, 2026 correction): the master
        // fetches the complete result set — no take parameter.
        const url = mvcEntityMasterUrl(base, resolved, query);
        key = panelCacheKey(props.panelId, url);
        cacheKeyRef.current = key;
        // Serve from state: a ready cache entry IS the panel's
        // data — no fetch, no loading flag, no indicator.
        const cached = selectPanelEntry(store.getState(), key);
        if (cached?.status === "ready") {
          setHtml(cached.html);
          setStatus("ready");
          return;
        }
        dispatch(panelLoadStarted({ key, url, entityKey: resolved.key }));
        const text = await fetchPanelFragment(url);
        dispatch(panelLoadSucceeded({ key, html: text }));
        setHtml(text);
        setStatus("ready");
      } catch (e) {
        // The load is over either way: settle the started entry,
        // or the processing overlay (which reads the entry's
        // loading flag) spins forever on top of the error state
        // — the Dec 24, 2026 view.ojas.here bug, where the error
        // line rendered and Loading… never cleared.
        if (key) dispatch(panelLoadFailed({ key }));
        const message = e instanceof Error ? e.message : "unknown error";
        libraryLog("error", `Fragment load failed for panel ${props.panelId} (${entityRef.current?.title ?? "panel"} master): ${message}.`);
        setStatus("error");
        setError(
          e instanceof Error
            ? `Could not load the ${entityRef.current?.title ?? "panel"} form (${e.message}). Is the ReactTemplate MVC app running at ${mvcBaseLabel(base)}?`
            : "Could not load the form.",
        );
      }
    },
    [base, entityKey, dispatch, props.panelId],
  );

  useEffect(() => {
    void load("");
  }, [load]);

  // A save or delete in any of THIS entity's edit panels
  // refreshes this list, with the lookup text the user last
  // searched for kept. The refresh invalidates the entity's
  // cache entries first (panelDataSlice), so the load below is a
  // genuine refetch — never stale data after a change. Other
  // entities' changes do not reach it (the bus is per entity —
  // mvc-core).
  useEffect(() => {
    if (!entity) return;
    return subscribeMvcChanged(entity, () => {
      dispatch(panelEntityInvalidated({ entityKey: entity.key }));
      libraryLog("cache", `Cache invalidated for entity "${entity.key}" (changed event); its open panels refetch.`);
      // This refetch loads IMMEDIATELY, unqueued (Dec 24, 2026,
      // Ojas's scope refinement): the refresh queue covers only
      // chart-panel and direct-entity loads. This master's loads
      // are action loads — opens, changed-event refetches, Ask
      // actions — and action loads are never queued.
      void load(queryRef.current);
    });
  }, [entity, load, dispatch]);

  // The Ask panel handle: refresh through the same load path —
  // immediately (Ask actions are action loads, never queued).
  useEffect(() => {
    return registerPanelHandle(props.panelId, {
      root: () => rootRef.current,
      refresh: () => load(queryRef.current),
      exportFormats: ["xlsx", "docx", "pdf"],
      exportData: async (format: ExportFormat): Promise<PanelExportReceipt> => {
        if (
          status !== "ready" ||
          (cacheKeyRef.current !== "" && selectPanelLoading(store.getState(), cacheKeyRef.current))
        ) {
          throw new Error("The current results are not fully loaded yet.");
        }
        const displayed = rootRef.current ? readDisplayedTable(rootRef.current) : null;
        if (!displayed) throw new Error("There is no loaded results table to export.");
        const fileName = await downloadTableExport(
          entityRef.current?.title ?? "MVC results",
          displayed.columns,
          displayed.rows,
          format,
        );
        return {
          fileName,
          rowCount: displayed.rows.length,
          columnCount: displayed.columns.length,
        };
      },
      openFirstRecord: () => {
        const first = rootRef.current?.querySelector<HTMLElement>("[data-open-edit]");
        if (!first || !entityKey) return null;
        const id = Number(first.dataset.openEdit);
        if (!Number.isFinite(id)) return null;
        const name = first.closest("tr")?.querySelector("td")?.textContent?.trim() ?? undefined;
        openMvcEntityEdit(entityKey, id, name);
        return name ?? `${entityKey} ${id}`;
      },
    });
  }, [props.panelId, load, status]);

  const onSubmit = (e: React.FormEvent<HTMLDivElement>) => {
    const form = (e.target as HTMLElement).closest<HTMLFormElement>("form[data-mvc-search]");
    if (!form) return;
    e.preventDefault();
    const param = entityRef.current?.searchParam ?? "q";
    const q = new FormData(form).get(param);
    void load(typeof q === "string" ? q : "");
  };

  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    // A related entity's create link (an empty related-entity
    // cell): opens the RELATED entity's create panel.
    const openCreate = el.closest<HTMLElement>("[data-open-create]");
    if (openCreate?.dataset.openCreate) {
      e.preventDefault();
      openMvcEntityEdit(openCreate.dataset.openCreate, null);
      return;
    }
    const openEdit = el.closest<HTMLElement>("[data-open-edit]");
    const openNew = el.closest<HTMLElement>("[data-open-new]");
    if (openEdit) {
      e.preventDefault();
      if (!entityKey) return;
      const id = Number(openEdit.dataset.openEdit);
      const row = openEdit.closest("tr");
      const name = row?.querySelector("td")?.textContent?.trim() ?? undefined;
      if (Number.isFinite(id)) openMvcEntityEdit(entityKey, id, name);
      return;
    }
    if (openNew) {
      e.preventDefault();
      if (entityKey) openMvcEntityEdit(entityKey, null);
      return;
    }
    // Any other link inside the fragment would navigate the whole
    // page — the panel contract is that nothing here does.
    const anchor = el.closest("a");
    if (anchor) e.preventDefault();
  };

  return (
    <section className="panel-section view-panel-body" ref={rootRef}>
      <PanelProcessingOverlay panelId={props.panelId} />
      {status === "loading" && <p className="sub">Loading {entity?.title ?? "panel"}…</p>}
      {status === "error" && (
        <PanelErrorState message={error ?? "Could not load the form."} onRetry={() => void load(queryRef.current)} />
      )}
      {status !== "error" && (
        <div className="mvc-fragment" onClick={onClick} onSubmit={onSubmit} dangerouslySetInnerHTML={{ __html: sanitizeFragment(html) }} />
      )}
    </section>
  );
}

/** The POC's master body registration ("mvc-contacts") — the
 * generic master body; the descriptor names the entity. */
export function MvcContactsMasterBody(props: BodyProps): ReactElement {
  return <MvcMasterBody {...props} />;
}

// ----------------------------------------------------------- edit

export function MvcEditBody(props: BodyProps): ReactElement {
  const entityKey = entityKeyOf(props);
  const base = mvcBaseUrl();
  const dispatch = useAppDispatch();
  const recordId = props.descriptor.recordId ?? null;
  const [html, setHtml] = useState("");
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "gone">("loading");
  const [error, setError] = useState<string | null>(null);
  const entityRef = useRef<MvcPanelEntity | undefined>(entityKey ? mvcEntityFor(entityKey) : undefined);
  const rootRef = useRef<HTMLElement | null>(null);
  /** The cache key of the fragment this panel currently shows. */
  const cacheKeyRef = useRef<string>("");
  /** Resolves an Ask-driven submitSave with the save's outcome:
   * null when it went through, the structured validation errors
   * when the form came back refused (the hands-free readout). */
  const saveResolverRef = useRef<((errors: Record<string, string[]> | null) => void) | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      // Same manifest discovery as the master body — cached
      // after the first fetch, fallback when unreachable.
      await loadMvcManifest(base);
      const entity = entityKey ? mvcEntityFor(entityKey) : undefined;
      if (!entity) throw new Error(`the manifest declares no "${entityKey ?? "?"}" entity`);
      entityRef.current = entity;
      const url = mvcEntityEditUrl(base, entity, recordId);
      const key = panelCacheKey(props.panelId, url);
      cacheKeyRef.current = key;
      // Serve from state when this exact form was loaded before
      // (a restored or revisited panel) — no fetch, no flag.
      const cached = selectPanelEntry(store.getState(), key);
      if (cached?.status === "ready") {
        setHtml(cached.html);
        setStatus("ready");
        return;
      }
      dispatch(panelLoadStarted({ key, url, entityKey: entity.key }));
      const text = await fetchPanelFragment(url);
      dispatch(panelLoadSucceeded({ key, html: text }));
      setHtml(text);
      setStatus("ready");
    } catch (e) {
      if (cacheKeyRef.current) dispatch(panelLoadFailed({ key: cacheKeyRef.current }));
      // A 404 means the record is gone (a restored panel for a
      // since-deleted record) — its own state, not an error.
      if (e instanceof PanelFragmentError && e.status === 404) {
        libraryLog("error", `Fragment load failed for panel ${props.panelId}: record ${recordId} no longer exists (404).`);
        setStatus("gone");
        return;
      }
      libraryLog("error", `Fragment load failed for panel ${props.panelId} (edit form): ${e instanceof Error ? e.message : "unknown error"}.`);
      setStatus("error");
      setError(e instanceof Error ? e.message : "Could not load the edit form.");
    }
  }, [base, entityKey, recordId, dispatch, props.panelId]);

  useEffect(() => {
    void load();
  }, [load]);

  // The Ask panel handle: the live form's fields, a save through
  // this body's own submit path, and refresh. Registered for the
  // panel's lifetime; ask-panels resolves verbs against it.
  useEffect(() => {
    return registerPanelHandle(props.panelId, {
      root: () => rootRef.current,
      getFields: () => (rootRef.current ? readFormFields(rootRef.current) : []),
      refresh: () => load(),
      submitSave: () =>
        new Promise<Record<string, string[]> | null>((resolve) => {
          const form = rootRef.current?.querySelector<HTMLFormElement>("form[data-mvc-form]");
          if (!form) {
            resolve({ Save: ["The live MVC form is not available."] });
            return;
          }
          saveResolverRef.current = resolve;
          form.requestSubmit();
        }),
    });
  }, [props.panelId, load]);

  // The unsaved-edit guard, as the other bodies register it: any
  // typing marks the panel dirty; the binding's close path asks
  // before discarding. Cleared on save and on unmount.
  useEffect(() => {
    const panelId = props.panelId;
    return () => setPanelDirty(panelId, false);
  }, [props.panelId]);

  const onInput = () => setPanelDirty(props.panelId, true);

  // The Related section's navigation: Open a linked record
  // (data-open-related) or create one (data-open-create) — both
  // open the related entity's panel through the same opener the
  // masters use, focus-or-create. Any other link inside the
  // fragment would navigate the whole page — nothing here does.
  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    const related = el.closest<HTMLElement>("[data-open-related]");
    if (related?.dataset.openRelated) {
      e.preventDefault();
      const id = Number(related.dataset.openRelatedId);
      if (Number.isFinite(id)) openMvcEntityEdit(related.dataset.openRelated, id);
      return;
    }
    const create = el.closest<HTMLElement>("[data-open-create]");
    if (create?.dataset.openCreate) {
      e.preventDefault();
      openMvcEntityEdit(create.dataset.openCreate, null);
      return;
    }
    const anchor = el.closest("a");
    if (anchor) e.preventDefault();
  };

  const onSubmit = async (e: React.FormEvent<HTMLDivElement>) => {
    const form = (e.target as HTMLElement).closest<HTMLFormElement>("form[data-mvc-form]");
    if (!form) return;
    e.preventDefault();
    const actionAttr = form.getAttribute("action") ?? "";
    const isDelete = actionAttr.includes("/Delete");
    if (isDelete && typeof window !== "undefined" && typeof window.confirm === "function") {
      if (!window.confirm("Delete this record?")) return;
    }
    try {
      // The save is a genuine load: the processing indicator
      // rides the panel's loading flag while it is in flight.
      const key = cacheKeyRef.current;
      // The form action must stay on the MVC app origin
      // (Copilot, Dec 24, 2026): resolve it against the MVC
      // base — or, when the base is the same-origin default
      // (""), against the shell's own origin — and refuse the
      // submit if the resolved URL points anywhere else.
      const appBase = base || window.location.origin;
      const actionUrl = new URL(actionAttr, `${appBase.replace(/\/+$/, "")}/`);
      if (actionUrl.origin !== new URL(appBase).origin) {
        throw new Error("The form action must stay on the MVC app origin.");
      }
      if (key && entityRef.current) {
        dispatch(panelLoadStarted({ key, url: actionAttr, entityKey: entityRef.current.key }));
      }
      const res = await fetch(actionUrl.toString(), {
        method: "POST",
        headers: PANEL_HEADERS,
        credentials: "include",
        body: new FormData(form),
      });
      if (handleMvcUnauthorized(res.status, base)) return;
      const entity = entityRef.current;
      if (entity && panelSaveOutcomeFor(entity, res.headers) === "changed") {
        setPanelDirty(props.panelId, false);
        saveResolverRef.current?.(null);
        saveResolverRef.current = null;
        // The entity's data changed: invalidate its cache
        // entries (masters refetch on the change signal below).
        dispatch(panelEntityInvalidated({ entityKey: entity.key }));
        notifyMvcChanged(entity);
        facadeRef.current?.closePanel(props.panelId);
        return;
      }
      // The form again — validation errors ride in the fragment.
      // The returned fragment becomes the panel's cached state,
      // and an Ask-driven save hears the errors structured. A
      // body that is not a fragment (a static host's fallback
      // page) is a failed save, never injected content.
      const text = await res.text();
      if (!isPanelFragmentHtml(text)) {
        throw new PanelFragmentError(
          "the answer was a full page, not a panel fragment (no MVC app is serving panel fragments at this address)",
        );
      }
      if (key) dispatch(panelLoadSucceeded({ key, html: text }));
      setHtml(text);
      setStatus("ready");
      const validationErrors = parseValidationErrors(text);
      if (Object.keys(validationErrors).length > 0) {
        libraryLog(
          "error",
          `Save validation failed on panel ${props.panelId}: ${Object.entries(validationErrors)
            .map(([field, messages]) => `${field}: ${messages.join(" ")}`)
            .join("; ")}`,
        );
      }
      saveResolverRef.current?.(validationErrors);
      saveResolverRef.current = null;
    } catch (err) {
      if (cacheKeyRef.current) dispatch(panelLoadFailed({ key: cacheKeyRef.current }));
      libraryLog("error", `Save failed on panel ${props.panelId}: ${err instanceof Error ? err.message : "unknown error"}.`);
      saveResolverRef.current?.(null);
      saveResolverRef.current = null;
      setStatus("error");
      setError(err instanceof Error ? err.message : "The save did not reach the MVC app.");
    }
  };

  return (
    <section className="panel-section view-panel-body" ref={rootRef}>
      <PanelProcessingOverlay panelId={props.panelId} />
      {status === "loading" && <p className="sub">Loading the edit form…</p>}
      {status === "gone" && (
        <p className="sub">This record no longer exists — it was deleted after this panel was opened. You can close the panel.</p>
      )}
      {status === "error" && (
        <PanelErrorState
          message={`Could not load or save the edit form${error ? ` (${error})` : ""}. Is the ReactTemplate MVC app running at ${mvcBaseLabel(base)}?`}
          onRetry={() => void load()}
        />
      )}
      {status === "ready" && (
        <div className="mvc-fragment" onSubmit={(e) => void onSubmit(e)} onInput={onInput} onClick={onClick} dangerouslySetInnerHTML={{ __html: sanitizeFragment(html) }} />
      )}
    </section>
  );
}

/** The POC's edit body registration ("mvc-contact-edit") — the
 * generic edit body; the descriptor names the entity. */
export function MvcContactEditBody(props: BodyProps): ReactElement {
  return <MvcEditBody {...props} />;
}
