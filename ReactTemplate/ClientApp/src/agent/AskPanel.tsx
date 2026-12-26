// ------------------------------------------------------ ask panel
// The Ask PANEL (Dec 24, 2026): Ask as a real Dockview panel —
// floating, movable, resizable, maximize/restore through the
// framework's floating machinery, staying open while the user
// works (the React Dashboard Template's floating Ask, ported:
// there a fixed-position window with hand-rolled drag/resize;
// here a genuine panel, so Dockview provides all of it).
//
// It replaces the launcher's docked Ask box (the pre-Dec-24
// arrangement): the shell's floating "Ask" button (App.tsx)
// opens this panel through openers' openAskPanel; the panel is
// NOT in the launcher registry — the button is its one entry
// point, exactly like the Dashboard's button/panel pair.
//
// The conversation logic is the Ask box's, unchanged: a prompt
// POSTs /Agent/Ask (the prompt RUN goes through the refresh
// queue — ask runs are the queue's scope), the response's panel
// directives execute in the session (ask-client + ask-panels),
// a held update (the settings-driven confirmation gate)
// surfaces here with its Confirm button, and a write the run
// resolves to executes immediately on the apply paths — never
// queued. Attachments: PASTE an image or file into the panel
// (the paste handler below, on the whole panel and the input)
// or the Attach picker — an image rides the prompt as image
// content; an .xlsx/.docx is parsed server-side and feeds the
// prompt as text, or imports through the schema mapping when
// an import target is chosen. Voice in/out rides along
// (ask-voice).
//
// The VISIBILITY flag (AskSettings.Surface) still governs: a
// "hidden" surface renders no panel content (and App renders
// no button); "deemphasized" and "shown" both render the full
// panel — the compact-toggle form of deemphasized belonged to
// the launcher's scarce space, and the floating panel is
// already out of the way until opened.
//
// NEW file (Dec 24, 2026) — the component moved here from
// panels/Launcher.tsx's AskBlock; no behavior changed in the
// move beyond the panel plumbing noted above.

import { useEffect, useRef, useState, type ReactElement } from "react";
import type { BodyProps } from "../panels/bodies";
import { PanelStatusLine } from "../panels/mvc-bodies";
import { ExportMenu } from "../panels/ExportMenu";
import { downloadTableExport } from "../panels/export-client";
import { enqueueAskRun } from "../panels/refresh-queue";
import { ASK_QUEUE_KEY } from "../store/refreshQueueSlice";
import { libraryLog } from "../store/log";
import { selectClaims } from "../store/authSlice";
import { selectActivePanelId, selectPanels } from "../store/layoutSlice";
import { store, useAppSelector } from "../store/store";
import {
  applyAskResponse,
  askSettings,
  loadAskDiscovery,
  loadUpdatableBy,
  postAsk,
  type AskResponse,
} from "./ask-client";
import { activeAskContextPanelId } from "../panels/openers";
import {
  askPanelContextInfos,
  executeDirective,
  exportPanelData,
  panelHandle,
  type AskDirective,
} from "./ask-panels";
import {
  askSurfaceMode,
  DEFAULT_ASK_SETTINGS,
  parseCurrentPanelExportRequest,
  panelExportReadyText,
  validationReadout,
} from "./ask-core";
import {
  ASK_AUTO_SUBMIT_DELAY_MS,
  createDictationAutoSubmit,
  dictationSupported,
  speakAnswer,
  startDictation,
  type DictationAutoSubmit,
} from "./ask-voice";
import { AskVoiceControls } from "./AskVoiceControls";

/** The Ask panel's body. The role sent with a prompt is the
 * signed-in user's role (the confirmation gate's input): for a
 * SERVER identity it is the MVC host's own role string
 * ("supervisor" / "regular" — the gate's vocabulary, so a
 * supervisor's confirmations satisfy it and a regular user's
 * stay held); for a demo identity, the claims role; signed
 * out, "regular". */
export function AskPanelBody(props: BodyProps): ReactElement {
  const claims = useAppSelector(selectClaims);
  const panels = useAppSelector(selectPanels);
  const activePanelId = useAppSelector(selectActivePanelId);
  const role =
    claims?.source === "server" ? (claims.serverRole ?? "regular") : (claims?.role ?? "regular");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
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

  /** Paste-to-attach (Dec 24, 2026): pasting an image anywhere
   * in the panel — the prompt input included — attaches it to
   * the next prompt; pasting a document file fills the document
   * slot through the same path as the picker. Plain-text paste
   * is untouched (the handler only claims file items). */
  const onPaste = (e: React.ClipboardEvent) => {
    for (const item of e.clipboardData.items) {
      if (item.kind === "file") {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          attachAnyFile(file);
        }
        return;
      }
    }
  };

  const [pendingServer, setPendingServer] = useState<AskResponse["pendingConfirmation"]>(null);
  // A held panel update AND everything queued behind it (Dec
  // 25, 2026): confirming resumes the whole queue in order.
  const [heldQueue, setHeldQueue] = useState<AskDirective[] | null>(null);
  // The visibility flag's settings arrive with the discovery
  // fetch; this tick re-renders the panel once they land.
  const [, setSettingsLoaded] = useState(false);
  // Voice (ask-voice.ts): the latest response's speakable text
  // (reply + outcome lines + the validation readout), and the
  // dictation session.
  const [lastReply, setLastReply] = useState("");
  const [listening, setListening] = useState(false);
  const [pendingVoiceSubmission, setPendingVoiceSubmission] = useState<string | null>(null);
  const [voiceNote, setVoiceNote] = useState("");
  const dictationRef = useRef<{ stop(): void; cancel(): void } | null>(null);
  const dictationBaseRef = useRef("");
  const dictationTextRef = useRef("");
  const dictationEditedRef = useRef(false);
  const autoSubmitRef = useRef<DictationAutoSubmit | null>(null);
  const submitRef = useRef<(text?: string) => Promise<void>>(async () => undefined);

  useEffect(() => {
    void loadAskDiscovery().then(() => setSettingsLoaded(true));
  }, []);

  // The panel context (Dec 25, 2026): omit Ask itself, preserve
  // the panel that was active just before Ask opened, and include
  // known built-in panels as closed choices. The live variant
  // reads the store directly so a sequence that opens a panel
  // and then writes to it sees the panel it just opened.
  const contextActivePanelId =
    activePanelId === "view-ask"
      ? activeAskContextPanelId() ?? panels.filter((panel) => panel.id !== "view-ask").at(-1)?.id ?? ""
      : activePanelId;
  const openPanels = askPanelContextInfos(panels, activePanelId, contextActivePanelId);
  const liveOpenPanels = () => {
    const currentPanels = selectPanels(store.getState());
    const currentActive = selectActivePanelId(store.getState());
    const contextActive =
      currentActive === "view-ask"
        ? activeAskContextPanelId() ?? currentPanels.filter((panel) => panel.id !== "view-ask").at(-1)?.id ?? ""
        : currentActive;
    return askPanelContextInfos(currentPanels, currentActive, contextActive);
  };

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
    const applied = await applyAskResponse(response, { openPanels: liveOpenPanels, role, updatableBy, confirmed });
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
    setHeldQueue(applied.heldQueue ?? null);
  };

  const toggleMic = () => {
    if (listening) {
      dictationRef.current?.stop();
      dictationRef.current = null;
      setListening(false);
      return;
    }
    dictationBaseRef.current = prompt.trim();
    dictationTextRef.current = "";
    dictationEditedRef.current = false;
    autoSubmitRef.current?.cancel();
    setPendingVoiceSubmission(null);
    setVoiceNote("");
    const session = startDictation({
      onText: (text) => {
        dictationTextRef.current = text;
        if (!dictationEditedRef.current) {
          setPrompt([dictationBaseRef.current, text].filter(Boolean).join(" "));
        }
      },
      onEnd: () => {
        dictationRef.current = null;
        setListening(false);
        const dictated = dictationTextRef.current.trim();
        if (!dictated) return;
        const combined = [dictationBaseRef.current, dictated].filter(Boolean).join(" ");
        if (dictationEditedRef.current) {
          setPrompt((current) => {
            const value = current.trim();
            return value.toLowerCase().includes(dictated.toLowerCase())
              ? value
              : [value, dictated].filter(Boolean).join(" ");
          });
          return;
        }
        setPrompt(combined);
        if (dictationBaseRef.current) return;
        setPendingVoiceSubmission(combined);
        autoSubmitRef.current?.schedule(combined);
      },
      onError: (error) => {
        dictationRef.current = null;
        setListening(false);
        if (error !== "no-speech" && error !== "aborted") {
          setVoiceNote(`Voice input stopped (${error}) — typing still works.`);
        }
      },
    });
    if (session) {
      dictationRef.current = session;
      setListening(true);
    }
  };

  const submit = async (promptOverride?: string) => {
    const text = (promptOverride ?? prompt).trim();
    if (!text || busyRef.current) return;
    autoSubmitRef.current?.cancel();
    setPendingVoiceSubmission(null);
    busyRef.current = true;
    setBusy(true);
    const exportRequest = image || docFile ? null : parseCurrentPanelExportRequest(text);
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
      if (exportRequest) {
        let outcome: string;
        if (!exportRequest.format) {
          outcome = exportRequest.requestedFormat
            ? `Current-panel export does not support ${exportRequest.requestedFormat}. Excel, Word, and PDF are available; no file was generated.`
            : "Please specify Excel, Word, or PDF for the current-panel export. No file was generated.";
        } else {
          const currentPanels = selectPanels(store.getState());
          const currentActive = selectActivePanelId(store.getState());
          const targetId = currentActive === "view-ask"
            ? activeAskContextPanelId() ?? currentPanels.filter((panel) => panel.id !== "view-ask").at(-1)?.id ?? ""
            : currentActive;
          const target = currentPanels.find((panel) => panel.id === targetId);
          const handle = target ? panelHandle(target.id) : undefined;
          if (!targetId || !target || !handle?.exportData || !handle.exportFormats?.includes(exportRequest.format)) {
            outcome = target
              ? `The selected panel "${target.title}" does not support ${exportRequest.format} export or is not ready yet. No file was generated.`
              : "No workspace data panel is selected, so I didn't generate an export.";
          } else {
            try {
              const receipt = await exportPanelData(target.id, exportRequest.format);
              outcome = panelExportReadyText(target.title, exportRequest.format, receipt);
            } catch (e) {
              const message = e instanceof Error ? e.message : "unknown error";
              libraryLog("error", `Ask panel export failed for ${target.title}: ${message}.`);
              outcome = `Export failed: ${message}. No file was generated.`;
            }
          }
        }
        setLog((l) => [...l, { who: "ask", text: outcome }]);
        setLastReply(outcome);
        return;
      }
      // The prompt RUN goes through the refresh queue (Dec 24,
      // 2026): prompt processing can be long, so it queues
      // alongside chart/direct-entity loads. The response is
      // applied AFTER the run completes, on the immediate
      // paths — a write it resolves to executes at once, never
      // queued.
      const response = await enqueueAskRun(() =>
        postAsk({ prompt: text, role, image: attached, file: attachedFile, panels: openPanels }),
      );
      await applyResponse(response, false);
    } catch (e) {
      setLog((l) => [...l, { who: "ask", text: e instanceof Error ? `Ask failed: ${e.message}` : "Ask failed." }]);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  useEffect(() => {
    submitRef.current = submit;
  });

  useEffect(() => {
    const scheduler = createDictationAutoSubmit((text) => {
      void submitRef.current(text);
    }, ASK_AUTO_SUBMIT_DELAY_MS, globalThis, () => !busyRef.current);
    autoSubmitRef.current = scheduler;
    return () => {
      scheduler.cancel();
      dictationRef.current?.cancel();
    };
  }, []);

  const confirmServer = async () => {
    if (!pendingServer || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      // A held IMPORT resubmits the same file confirmed — the
      // server re-parses, re-validates, and only then writes.
      const heldImport = pendingServer.operation === "import" ? lastImportRef.current : null;
      const response = await enqueueAskRun(() =>
        heldImport
          ? postAsk({ prompt: heldImport.prompt, role, confirmed: true, file: heldImport.file, panels: openPanels })
          : postAsk({
              prompt: "Confirmed — run the held update.",
              role,
              confirmed: true,
              confirmOperation: { operation: pendingServer.operation, parameters: pendingServer.parameters },
              panels: openPanels,
            }),
      );
      setPendingServer(null);
      if (heldImport) lastImportRef.current = null;
      await applyResponse(response, true);
    } catch (e) {
      setLog((l) => [...l, { who: "ask", text: e instanceof Error ? `Ask failed: ${e.message}` : "Ask failed." }]);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const confirmDirective = async () => {
    if (!heldQueue || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const updatableBy = await loadUpdatableBy();
      const settings = (await loadAskDiscovery())?.settings ?? DEFAULT_ASK_SETTINGS;
      // Resume the WHOLE queue in order (Dec 25, 2026): the
      // held directive and everything that was queued behind
      // it (a prefill, then its save) run confirmed, one by
      // one; a fresh hold stops the resume again with the
      // remainder still queued.
      const texts: string[] = [];
      let remaining: AskDirective[] | null = null;
      for (let i = 0; i < heldQueue.length; i++) {
        const outcome = await executeDirective(heldQueue[i], {
          openPanels: liveOpenPanels(),
          role,
          updatableBy,
          settings,
          confirmed: true,
        });
        texts.push(outcome.text);
        if (outcome.held) {
          remaining = [outcome.held.directive, ...heldQueue.slice(i + 1)];
          break;
        }
      }
      setLog((l) => [...l, ...texts.map((text) => ({ who: "ask" as const, text }))]);
      setHeldQueue(remaining);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  // The VISIBILITY flag (AskSettings.Surface, pulled at
  // startup): hidden renders no Ask surface at all — the
  // floating button is gone too (App.tsx reads the same flag),
  // so this panel can only be open from a layout saved before
  // the flag changed; render an honest note, not a dead box.
  const surface = askSurfaceMode(askSettings());
  if (surface === "hidden") {
    return (
      <section className="panel-section view-panel-body">
        <div className="section-banner">Ask</div>
        <p className="sub" style={{ marginTop: 10 }}>
          Ask is hidden by the host&rsquo;s Ask settings (Surface: hidden).
        </p>
      </section>
    );
  }

  return (
    <section className="panel-section view-panel-body ask-panel" onPaste={onPaste}>
      <div className="section-banner">Ask</div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          type="text"
          value={prompt}
          onChange={(e) => {
            if (listening || pendingVoiceSubmission !== null) {
              dictationEditedRef.current = true;
              autoSubmitRef.current?.cancel();
              setPendingVoiceSubmission(null);
            }
            setPrompt(e.target.value);
          }}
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
      {voiceNote && <p className="ask-voice-note" role="status">{voiceNote}</p>}
      {pendingVoiceSubmission && (
        <div className="ask-voice-pending" role="status" aria-live="polite">
          <span>
            {busy
              ? "Ask is busy; this request will send when the current action finishes."
              : `Sending in about ${(ASK_AUTO_SUBMIT_DELAY_MS / 1000).toFixed(1)} seconds. Edit the prompt or cancel to stop.`}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-outline-primary"
            disabled={busy}
            onClick={() => {
              autoSubmitRef.current?.cancel();
              setPendingVoiceSubmission(null);
              void submit(pendingVoiceSubmission);
            }}
          >
            Send now
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            onClick={() => {
              autoSubmitRef.current?.cancel();
              dictationEditedRef.current = true;
              setPendingVoiceSubmission(null);
              setPrompt("");
            }}
          >
            Cancel
          </button>
        </div>
      )}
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
      <PanelStatusLine panelId={props.panelId} queueKey={ASK_QUEUE_KEY} />
      {log.length > 0 && (
        <ul className="ask-panel-log">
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
                  <div className="ask-panel-table">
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
        <div className="ask-panel-pending">
          <p className="sub">
            Held: {pendingServer.operation} — {pendingServer.reason}
          </p>
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => void confirmServer()}>
            Confirm update
          </button>
        </div>
      )}
      {heldQueue && (
        <div className="ask-panel-pending">
          <p className="sub">A panel update is held by the confirmation gate.</p>
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => void confirmDirective()}>
            Confirm update
          </button>
        </div>
      )}
    </section>
  );
}
