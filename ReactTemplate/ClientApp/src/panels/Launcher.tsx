// -------------------------------------------------------- launcher
// The left launcher / side view. It is the template's menu — there
// is no separate top menu and NO per-panel settings menu anywhere
// (the spec's minimal-chrome rule). Four blocks:
//
//   1. Sign-in (step 4) — the demo sign-in: pick a seeded demo
//      user and the app issues a local claims token (auth/
//      claims.ts); the signed-in user's name/role shows here,
//      with sign-out. The role drives every edit gate in the
//      panels.
//   2. Panels — TWO sections (Dec 24, 2026): the CERTIFIED
//      section is the template's built-in registry
//      (PANEL_REGISTRY), unchanged; the DYNAMIC section is one
//      entry per entity the MVC project declares in its panel
//      manifest (mvc-core's launcherSections — the loaded
//      manifest, or the built-in fallback entities when the
//      manifest is unreachable), so an entity the server adds
//      appears here with no shell change. Clicking a certified
//      entry opens it through the facade by {id, title} (the
//      binding resolves the registry descriptor); clicking a
//      dynamic entry goes through openMvcMaster, which passes
//      the FULL descriptor (the dynamic masters are not in the
//      registry). Either way the engine's reuse rule applies —
//      open focuses the existing panel, never a duplicate.
//   3. Open panels — the engine-derived list
//      (openViewEntriesFromPanels): record/form panels currently
//      open; clicking an entry focuses that panel.
//   4. Layout — the ONE layout overlay menu, carried on the
//      launcher: Dock (rebuild the open panels fully docked,
//      dropping floating groups), Reset layout (restore the
//      startup config), and the layout mode switch — Tabbed /
//      Docked / Stacked / Overlay (Dec 24, 2026: stacked and
//      overlay are the Dashboard Template's other modes, ported;
//      the mode also governs panels opened after startup). On a
//      mobile viewport only Tabbed is rendered: the presentation
//      there is always tabbed (layoutSlice's
//      effectiveLayoutMode), so the other items would promise a
//      switch the shell cannot show.
//   5. Ask (Dec 24, 2026) — the Ask box: an English prompt to
//      POST /Agent/Ask; the response's panel directives execute
//      in the session (agent/ask-client.ts + ask-panels.ts), and
//      a held update (the settings-driven gate) surfaces here
//      with its Confirm button.
//
// Host placement (App.tsx) is derived from the open-panel
// count (layoutSlice's launcherPlacement), at every width: with
// nothing open the launcher is the left column; with anything
// open the host renders this same launcher in an overlay drawer
// behind a floating toggle, and its onNavigate prop then closes
// the drawer after any pick here (a panel, an open-panel entry,
// a layout action). The launcher itself neither knows nor cares
// which placement it is in — it is always the navigation.

import { useEffect, useRef, useState, type MutableRefObject, type ReactElement } from "react";
import {
  openViewEntriesFromPanels,
  type PanelEngineFacade,
} from "./engine";
import { launcherRelatedEntries, launcherSections, mvcBaseUrl } from "./mvc-core";
import { getEntitySchema } from "../schema/entity-schema";
import { relatedEntriesForPanelKey } from "../schema/related-entities";
import { openSchemaEntity } from "../schema/schema-openers";
import { loadMvcManifest, manifestStatusMessage, mvcManifestStatus } from "./mvc-manifest";
import { launcherSectionsForUser, loadCurrentUserProfile } from "./user-profile";
import { openMvcEntityEdit, openMvcMaster } from "./openers";
import {
  applyAskResponse,
  askSettings,
  loadAskDiscovery,
  loadUpdatableBy,
  postAsk,
  type AskResponse,
} from "../agent/ask-client";
import { executeDirective, type AskDirective } from "../agent/ask-panels";
import { askSurfaceMode, DEFAULT_ASK_SETTINGS, validationReadout } from "../agent/ask-core";
import { dictationSupported, speakAnswer, startDictation } from "../agent/ask-voice";
import { AskVoiceControls } from "../agent/AskVoiceControls";
import { enqueueAskRun } from "./refresh-queue";
import { PanelStatusLine } from "./mvc-bodies";
import { ExportMenu } from "./ExportMenu";
import { downloadTableExport } from "./export-client";
import { ASK_QUEUE_KEY } from "../store/refreshQueueSlice";
import {
  dockAllRequested,
  layoutModeChanged,
  layoutReset,
  selectActivePanelId,
  selectLayoutMode,
  selectPanels,
} from "../store/layoutSlice";
import { selectClaims, signedIn, signedOut } from "../store/authSlice";
import { selectViewportMobile } from "../store/uiSlice";
import { issueDemoToken } from "../auth/claims";
import { useUsers } from "../data/hooks";
import { useAppDispatch, useAppSelector } from "../store/store";

export interface LauncherProps {
  /** The facade handle the surface assigns on ready. */
  engineRef: MutableRefObject<PanelEngineFacade | null>;
  /** The layout overlay menu's open state — lifted to the host so
   * the binding's Escape rule can see an overlay is open. */
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  /** A navigation pick happened (a panel opened/focused, an
   * open-panel entry focused, a layout action chosen). The host
   * passes this when the launcher is in the overlay drawer, to
   * close the drawer after the pick; in the column placement it
   * omits it — the column stays. */
  onNavigate?: () => void;
}

/** The demo sign-in block. DEMO ONLY (claims.ts): the token is
 * minted locally and unsigned; in the MVC portal the host issues
 * the token and this block is replaced by the host's session
 * display. Signed out = the read-only default viewer. */
function AuthBlock(): ReactElement {
  const dispatch = useAppDispatch();
  const claims = useAppSelector(selectClaims);
  const usersQ = useUsers();

  if (claims) {
    return (
      <div className="launcher-auth">
        <h3>Signed in</h3>
        <p className="sub">
          <strong>{claims.name}</strong> — {claims.role}
          {claims.role === "admin"
            ? " (can edit and approve)"
            : claims.role === "regular"
              ? " (read-only)"
              : " (no console access)"}
        </p>
        <button type="button" className="btn btn-sm" onClick={() => dispatch(signedOut())}>
          Sign out
        </button>
      </div>
    );
  }

  const users = usersQ.data ?? [];
  return (
    <div className="launcher-auth">
      <h3>Demo sign-in</h3>
      <p className="sub">
        Pick a demo user — the app issues a local claims token, and the role on it decides what can be edited.
        Signed out, everything is read-only.
      </p>
      {usersQ.isLoading && <p className="sub">Loading users…</p>}
      {users.map((u) => (
        <button key={u.id} type="button" className="btn btn-sm" onClick={() => dispatch(signedIn(issueDemoToken(u)))}>
          {u.name} <span className="sub">({u.role})</span>
        </button>
      ))}
    </div>
  );
}

/** The Ask box (Dec 24, 2026): a minimal prompt surface in the
 * launcher. It posts to /Agent/Ask and applies the response in
 * the session (ask-client): server calls are reported, panel
 * directives execute through the same openers the launcher's
 * clicks use, and a held update — server-side or panel-side —
 * surfaces with a Confirm button that resubmits it confirmed.
 * The role sent is the signed-in claims role (the gate's input);
 * signed out, it is "regular". */
function AskBlock(props: { panels: { id: string; title: string; panelId?: string; recordKind?: string }[] }): ReactElement {
  const claims = useAppSelector(selectClaims);
  const role = claims?.role ?? "regular";
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<
    { who: "user" | "ask"; text: string; table?: { columns: string[]; rows: unknown[][] } | null }[]
  >([]);
  // An image attached to the next prompt (Dec 24, 2026): paste
  // or attach; it travels with the prompt as image content.
  const [image, setImage] = useState<{ dataUrl: string; name?: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  // An Excel/Word file attached to the next prompt (Dec 24,
  // 2026): parsed server-side; the content feeds the prompt as
  // text, or — with an import target chosen — the rows import
  // through the schema mapping + write path. The entity list
  // for the import select comes from the Ask discovery.
  const [docFile, setDocFile] = useState<{ dataUrl: string; name: string } | null>(null);
  const [importEntity, setImportEntity] = useState("");
  const [askEntities, setAskEntities] = useState<{ key: string; title: string }[]>([]);
  const lastImportRef = useRef<{
    prompt: string;
    file: { dataUrl: string; name: string; importEntity?: string };
  } | null>(null);

  useEffect(() => {
    void loadAskDiscovery().then((d) => {
      if (d) setAskEntities(d.entities);
    });
  }, []);

  const attachImageFile = (file: File) => {
    if (!file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImage({ dataUrl: reader.result, name: file.name });
      }
    };
    reader.readAsDataURL(file);
  };

  /** One attach path for images AND documents: the file kind
   * decides which attachment slot it fills. */
  const attachAnyFile = (file: File) => {
    if (file.type.startsWith("image/")) {
      attachImageFile(file);
      return;
    }
    if (/\.(xlsx|docx)$/i.test(file.name)) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setDocFile({ dataUrl: reader.result, name: file.name });
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    for (const item of e.clipboardData.items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          attachImageFile(file);
        }
        return;
      }
    }
  };

  const [pendingServer, setPendingServer] = useState<AskResponse["pendingConfirmation"]>(null);
  const [heldDirective, setHeldDirective] = useState<AskDirective | null>(null);
  // The visibility flag's settings arrive with the discovery
  // fetch; this tick re-renders the block once they land.
  const [, setSettingsLoaded] = useState(false);
  // Deemphasized mode: the block starts as a compact toggle.
  const [expanded, setExpanded] = useState(false);
  // Voice (ask-voice.ts): the latest response's speakable text
  // (reply + outcome lines + the validation readout), and the
  // dictation session.
  const [lastReply, setLastReply] = useState("");
  const [listening, setListening] = useState(false);
  const dictationRef = useRef<{ stop(): void } | null>(null);

  useEffect(() => {
    void loadAskDiscovery().then(() => setSettingsLoaded(true));
  }, []);

  const openPanels = props.panels.map((p) => ({
    panelId: p.id,
    title: p.title,
    panelKey: p.panelId,
    entityKey: p.recordKind,
  }));

  const applyResponse = async (response: AskResponse, confirmed: boolean) => {
    if (!response.configured) {
      const text = response.error ?? "AI provider not configured.";
      setLog((l) => [...l, { who: "ask", text }]);
      setLastReply(text);
      return;
    }
    if (response.error) {
      setLog((l) => [...l, { who: "ask", text: response.error! }]);
      setLastReply(response.error);
      return;
    }
    const updatableBy = await loadUpdatableBy();
    const applied = await applyAskResponse(response, { openPanels, role, updatableBy, confirmed });
    const lines = [...applied.lines];
    // The hands-free readout: a save's validation errors ride
    // the response as structured data; they join the log AND
    // the speakable reply, field by field.
    if (response.validationErrors && Object.keys(response.validationErrors).length > 0) {
      lines.push(validationReadout(response.validationErrors));
    }
    setLog((l) => [...l, ...lines.map((text) => ({ who: "ask" as const, text }))]);
    // A raw-SELECT result (Dec 24, 2026): the complete result
    // set renders as a table under the reply line (the wrapper
    // scrolls — rendering detail only; the data is not cut).
    if (applied.table) {
      setLog((l) => [...l, { who: "ask" as const, text: "", table: applied.table }]);
    }
    setLastReply(lines.join("\n"));
    setPendingServer(response.pendingConfirmation ?? null);
    setHeldDirective(applied.heldDirective ?? null);
  };

  const toggleMic = () => {
    if (listening) {
      dictationRef.current?.stop();
      dictationRef.current = null;
      setListening(false);
      return;
    }
    const session = startDictation({
      onText: (text) => setPrompt((p) => (p.trim() ? `${p.trim()} ${text}` : text)),
      onEnd: () => {
        dictationRef.current = null;
        setListening(false);
      },
      onError: () => {
        dictationRef.current = null;
        setListening(false);
      },
    });
    if (session) {
      dictationRef.current = session;
      setListening(true);
    }
  };

  const submit = async () => {
    const text = prompt.trim();
    if (!text || busy) return;
    setBusy(true);
    const attachNote = [
      image ? `image attached: ${image.name ?? "pasted image"}` : null,
      docFile ? `file attached: ${docFile.name}` : null,
    ]
      .filter(Boolean)
      .join("; ");
    setLog((l) => [...l, { who: "user", text: attachNote ? `${text} (${attachNote})` : text }]);
    setPrompt("");
    const attached = image;
    setImage(null);
    const attachedFile = docFile
      ? {
          dataUrl: docFile.dataUrl,
          name: docFile.name,
          importEntity: importEntity || undefined,
        }
      : null;
    setDocFile(null);
    // A held import resubmits THIS file confirmed (below), so
    // keep it until the run resolves.
    lastImportRef.current = attachedFile?.importEntity
      ? { prompt: text, file: attachedFile }
      : null;
    try {
      // The prompt RUN goes through the refresh queue (Dec 24,
      // 2026): prompt processing can be long, so it queues
      // alongside chart/direct-entity loads. The response is
      // applied AFTER the run completes, on the immediate
      // paths — a write it resolves to executes at once, never
      // queued.
      const response = await enqueueAskRun(() =>
        postAsk({ prompt: text, role, image: attached, file: attachedFile }),
      );
      await applyResponse(response, false);
    } catch (e) {
      setLog((l) => [...l, { who: "ask", text: e instanceof Error ? `Ask failed: ${e.message}` : "Ask failed." }]);
    } finally {
      setBusy(false);
    }
  };

  const confirmServer = async () => {
    if (!pendingServer || busy) return;
    setBusy(true);
    try {
      // A held IMPORT resubmits the same file confirmed — the
      // server re-parses, re-validates, and only then writes.
      const heldImport = pendingServer.operation === "import" ? lastImportRef.current : null;
      const response = await enqueueAskRun(() =>
        heldImport
          ? postAsk({ prompt: heldImport.prompt, role, confirmed: true, file: heldImport.file })
          : postAsk({
              prompt: "Confirmed — run the held update.",
              role,
              confirmed: true,
              confirmOperation: { operation: pendingServer.operation, parameters: pendingServer.parameters },
            }),
      );
      setPendingServer(null);
      if (heldImport) lastImportRef.current = null;
      await applyResponse(response, true);
    } catch (e) {
      setLog((l) => [...l, { who: "ask", text: e instanceof Error ? `Ask failed: ${e.message}` : "Ask failed." }]);
    } finally {
      setBusy(false);
    }
  };

  const confirmDirective = async () => {
    if (!heldDirective || busy) return;
    setBusy(true);
    try {
      const updatableBy = await loadUpdatableBy();
      const outcome = await executeDirective(heldDirective, {
        openPanels,
        role,
        updatableBy,
        settings: (await loadAskDiscovery())?.settings ?? DEFAULT_ASK_SETTINGS,
        confirmed: true,
      });
      setLog((l) => [...l, { who: "ask", text: outcome.text }]);
      setHeldDirective(null);
    } finally {
      setBusy(false);
    }
  };

  // The VISIBILITY flag (AskSettings.Surface, pulled at
  // startup): hidden renders nothing; deemphasized renders a
  // compact toggle until expanded; shown renders the block.
  const surface = askSurfaceMode(askSettings());
  if (surface === "hidden") return <></>;
  if (surface === "deemphasized" && !expanded) {
    return (
      <div className="launcher-ask launcher-ask-compact">
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setExpanded(true)}>
          Ask ▾
        </button>
      </div>
    );
  }

  return (
    <div className="launcher-ask">
      <h3>Ask</h3>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onPaste={onPaste}
          placeholder="Ask — e.g. “create business”"
          aria-label="Ask a question or give a command"
        />
        <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !prompt.trim()}>
          Ask
        </button>
        {/* Attach (Dec 24, 2026): the file picker twin of
            pasting — an image rides the next prompt as image
            content; an .xlsx/.docx is parsed server-side and
            feeds the prompt as text (or imports). */}
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          onClick={() => fileInputRef.current?.click()}
          aria-label="Attach an image or a document"
          title="Attach an image or a document"
        >
          Attach
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.xlsx,.docx"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) attachAnyFile(file);
            e.target.value = "";
          }}
        />
        <AskVoiceControls
          micSupported={dictationSupported()}
          listening={listening}
          onToggleMic={toggleMic}
          onSpeak={() => speakAnswer(lastReply)}
          speakDisabled={!lastReply}
        />
      </form>
      {image && (
        <p className="sub">
          Image attached: {image.name ?? "pasted image"}{" "}
          <button type="button" className="link-btn" onClick={() => setImage(null)}>
            Remove
          </button>
        </p>
      )}
      {docFile && (
        <p className="sub">
          File attached: {docFile.name}{" "}
          {/\.xlsx$/i.test(docFile.name) && (
            <>
              <label>
                Import into{" "}
                <select
                  className="form-select form-select-sm d-inline-block w-auto"
                  aria-label="Import rows into entity"
                  value={importEntity}
                  onChange={(e) => setImportEntity(e.target.value)}
                >
                  <option value="">— just read it —</option>
                  {askEntities.map((e) => (
                    <option key={e.key} value={e.key}>
                      {e.title}
                    </option>
                  ))}
                </select>
              </label>{" "}
            </>
          )}
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setDocFile(null);
              setImportEntity("");
            }}
          >
            Remove
          </button>
        </p>
      )}
      {/* The Ask prompt run's queue status (Dec 24, 2026): the
          run queues under the Ask key; this line shows
          queued / refreshing / updated for it. */}
      <PanelStatusLine panelId="launcher-ask" queueKey={ASK_QUEUE_KEY} />
      {log.length > 0 && (
        <ul className="launcher-ask-log">
          {log.slice(-6).map((entry, i) => (
            <li key={i} className={entry.who === "user" ? "ask-user" : "ask-reply"}>
              {entry.text}
              {entry.table && (
                <>
                  {/* The subtle download icon for the result
                      table (Dec 24, 2026): full set, server-side
                      .xlsx / .docx. */}
                  <ExportMenu
                    formats={["xlsx", "docx"]}
                    tooltip="Download this result"
                    onExport={async (format) => {
                      await downloadTableExport(
                        "Ask result",
                        entry.table!.columns,
                        entry.table!.rows,
                        format,
                      );
                    }}
                  />
                <div className="launcher-ask-table">
                  <table className="table table-sm table-striped">
                    <thead>
                      <tr>
                        {entry.table.columns.map((c, ci) => (
                          <th key={ci}>{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {entry.table.rows.map((row, ri) => (
                        <tr key={ri}>
                          {row.map((value, ci) => (
                            <td key={ci}>{value === null || value === undefined ? "" : String(value)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {pendingServer && (
        <div className="launcher-ask-pending">
          <p className="sub">
            Held: {pendingServer.operation} — {pendingServer.reason}
          </p>
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => void confirmServer()}>
            Confirm update
          </button>
        </div>
      )}
      {heldDirective && (
        <div className="launcher-ask-pending">
          <p className="sub">A panel update is held by the confirmation gate.</p>
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => void confirmDirective()}>
            Confirm update
          </button>
        </div>
      )}
    </div>
  );
}

export function Launcher(props: LauncherProps): ReactElement {
  const dispatch = useAppDispatch();
  const panels = useAppSelector(selectPanels);
  const activePanelId = useAppSelector(selectActivePanelId);
  const layoutMode = useAppSelector(selectLayoutMode);
  const viewportMobile = useAppSelector(selectViewportMobile);
  const openEntries = openViewEntriesFromPanels(panels, activePanelId);
  const { menuOpen, onMenuOpenChange } = props;

  // The two launcher sections. The dynamic section derives from
  // the panel manifest: it starts from the built-in fallback
  // entities (so it renders even with the MVC app down) and
  // re-derives when the manifest load settles.
  const [sections, setSections] = useState(launcherSections);
  useEffect(() => {
    let live = true;
    void loadMvcManifest(mvcBaseUrl()).then(() => {
      if (live) setSections(launcherSectionsForUser());
    });
    // The signed-in user's panel set shapes the sections too:
    // when the profile lands, re-derive through it (a regular
    // user sees the standard defaults; a supervisor also sees
    // the management panels).
    void loadCurrentUserProfile(mvcBaseUrl()).then(() => {
      if (live) setSections(launcherSectionsForUser());
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onMenuOpenChange(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen, onMenuOpenChange]);

  const openOrFocus = (panel: { id: string; title: string }) => {
    props.engineRef.current?.openPanel({ id: panel.id, title: panel.title });
    props.onNavigate?.();
  };
  const openDynamic = (entityKey: string | undefined) => {
    if (entityKey) openMvcMaster(entityKey);
    props.onNavigate?.();
  };
  const openRelatedCreate = (entityKey: string) => {
    openMvcEntityEdit(entityKey, null);
    props.onNavigate?.();
  };
  // The related-entities block: the ACTIVE panel's entity's
  // relations (empty for non-MVC panels and relation-less
  // entities — the block then renders nothing).
  const relatedEntries = launcherRelatedEntries(panels.find((p) => p.id === activePanelId));
  // The SCHEMA related-entities group (Dec 24, 2026, Phase 3):
  // the same active panel's entity in the canonical schema —
  // relations in both directions, including entities the MVC
  // manifest does not host (they open as direct entity panels).
  // Pure selection lives in schema/related-entities.ts.
  const activePanel = panels.find((p) => p.id === activePanelId);
  const schemaRelatedEntries = relatedEntriesForPanelKey(
    getEntitySchema(),
    activePanel?.recordKind ?? activePanel?.panelId,
  );
  const openSchemaRelated = (entityKey: string) => {
    openSchemaEntity(getEntitySchema(), entityKey);
    props.onNavigate?.();
  };
  const focus = (panelId: string) => {
    props.engineRef.current?.focusPanel(panelId);
    props.onNavigate?.();
  };

  return (
    <aside className="launcher">
      <AuthBlock />

      <nav className="launcher-panels" aria-label="Panels">
        {sections.certified.map((p) => (
          <button
            key={p.id}
            type="button"
            className={p.id === activePanelId ? "btn btn-sm btn-primary on" : "btn btn-sm btn-outline-secondary"}
            onClick={() => openOrFocus(p)}
          >
            {p.title}
          </button>
        ))}
      </nav>

      <div className="launcher-dynamic">
        <h3>MVC panels</h3>
        {manifestStatusMessage(mvcManifestStatus()) && (
          <p className="sub launcher-manifest-note" role="status">
            {manifestStatusMessage(mvcManifestStatus())}
          </p>
        )}
        <nav className="launcher-panels" aria-label="MVC panels">
          {sections.dynamic.map((p) => (
            <button
              key={p.id}
              type="button"
              className={p.id === activePanelId ? "btn btn-sm btn-primary on" : "btn btn-sm btn-outline-secondary"}
              onClick={() => openDynamic(p.recordKind)}
            >
              {p.title}
            </button>
          ))}
        </nav>
      </div>

      {relatedEntries.length > 0 && (
        <div className="launcher-related">
          <h3>Related</h3>
          <ul>
            {relatedEntries.map((entry) => (
              <li key={entry.field}>
                <button type="button" onClick={() => openDynamic(entry.entity)}>
                  <span>{entry.title}</span>
                  <span className="sub">via {entry.field}</span>
                </button>
                <button type="button" className="launcher-related-create" onClick={() => openRelatedCreate(entry.entity)}>
                  {entry.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {schemaRelatedEntries.length > 0 && (
        <div className="launcher-related launcher-schema-related">
          <h3>Schema relations</h3>
          <ul>
            {schemaRelatedEntries.map((entry) => (
              <li key={`${entry.direction}-${entry.entityKey}-${entry.field}`}>
                <button type="button" onClick={() => openSchemaRelated(entry.entityKey)}>
                  <span>{entry.title}</span>
                  <span className="sub">
                    {entry.direction === "outgoing" ? "via" : "referenced by"} {entry.field}
                    {entry.mvcEntity ? "" : " · direct"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {openEntries.length > 0 && (
        <div className="launcher-open">
          <h3>Open panels</h3>
          <ul>
            {openEntries.map((e) => (
              <li key={e.panelId}>
                <button
                  type="button"
                  className={e.active ? "on" : undefined}
                  onClick={() => focus(e.panelId)}
                >
                  <span>{e.title}</span>
                  {e.detail && <span className="sub">{e.detail}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="launcher-layout">
        <button
          type="button"
          className="btn btn-sm"
          aria-expanded={props.menuOpen}
          onClick={() => props.onMenuOpenChange(!props.menuOpen)}
        >
          Layout ▾
        </button>
        {props.menuOpen && (
          <div className="launcher-menu" role="menu">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                dispatch(dockAllRequested());
                props.onMenuOpenChange(false);
                props.onNavigate?.();
              }}
            >
              Dock
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                dispatch(layoutReset());
                props.onMenuOpenChange(false);
                props.onNavigate?.();
              }}
            >
              Reset layout
            </button>
            <div className="launcher-menu-sep" role="separator" />
            <button
              type="button"
              role="menuitem"
              aria-pressed={layoutMode === "tabbed"}
              className={layoutMode === "tabbed" ? "on" : undefined}
              onClick={() => {
                dispatch(layoutModeChanged("tabbed"));
                props.onMenuOpenChange(false);
                props.onNavigate?.();
              }}
            >
              Tabbed layout{layoutMode === "tabbed" ? " ✓" : ""}
            </button>
            {!viewportMobile && (
              <button
                type="button"
                role="menuitem"
                aria-pressed={layoutMode === "docked"}
                className={layoutMode === "docked" ? "on" : undefined}
                onClick={() => {
                  dispatch(layoutModeChanged("docked"));
                  props.onMenuOpenChange(false);
                  props.onNavigate?.();
                }}
              >
                Docked layout{layoutMode === "docked" ? " ✓" : ""}
              </button>
            )}
            {!viewportMobile && (
              <button
                type="button"
                role="menuitem"
                aria-pressed={layoutMode === "stacked"}
                className={layoutMode === "stacked" ? "on" : undefined}
                onClick={() => {
                  dispatch(layoutModeChanged("stacked"));
                  props.onMenuOpenChange(false);
                  props.onNavigate?.();
                }}
              >
                Stacked layout{layoutMode === "stacked" ? " ✓" : ""}
              </button>
            )}
            {!viewportMobile && (
              <button
                type="button"
                role="menuitem"
                aria-pressed={layoutMode === "overlay"}
                className={layoutMode === "overlay" ? "on" : undefined}
                onClick={() => {
                  dispatch(layoutModeChanged("overlay"));
                  props.onMenuOpenChange(false);
                  props.onNavigate?.();
                }}
              >
                Overlay layout{layoutMode === "overlay" ? " ✓" : ""}
              </button>
            )}
          </div>
        )}
      </div>

      <AskBlock panels={panels} />
    </aside>
  );
}
