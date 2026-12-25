// -------------------------------------------------- diagnostics
// The Library Diagnostics panel (Dec 24, 2026): an adopter opens
// it to see the integration state at a glance — manifest source
// and status, entities loaded vs the built-in fallbacks, the
// panel cache's shape, and the library log (filterable to
// errors only), with Download / Copy export of the log for
// troubleshooting. All state is local (Redux + the manifest
// module) — no server round-trips. The summarizing/rendering is
// the pure diagnostics-core.ts; this body is the thin shell.
//
// NEW file (Dec 24, 2026). Reintegration inventory:
// DELIVERY-ask-layer.md, "For Copilot reintegration".

import { useState, type ReactElement } from "react";
import { useAppDispatch, useAppSelector } from "../store/store";
import { formatLogText, logCleared, selectLogEntries } from "../store/logSlice";
import { mvcEntities, mvcManifestStatus } from "./mvc-manifest";
import { renderDiagnosticsText, summarizeDiagnostics } from "./diagnostics-core";

export function DiagnosticsBody(): ReactElement {
  const dispatch = useAppDispatch();
  const log = useAppSelector(selectLogEntries);
  const cacheEntries = useAppSelector((s) => s.panelData.entries);
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [copied, setCopied] = useState(false);

  const summary = summarizeDiagnostics({
    status: mvcManifestStatus(),
    entities: mvcEntities(),
    cacheEntries,
    log,
  });
  const text = renderDiagnosticsText(summary, log, errorsOnly);
  const fullLogText = formatLogText(log);

  const download = () => {
    const blob = new Blob([fullLogText], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "panelhost-library-log.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const copy = () => {
    void navigator.clipboard?.writeText(fullLogText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">Library diagnostics</div>
      <div style={{ display: "flex", gap: 8, margin: "10px 0", flexWrap: "wrap" }}>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setErrorsOnly((v) => !v)}>
          {errorsOnly ? "Show all log entries" : "Errors only"}
        </button>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={download}>
          Download log
        </button>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={copy}>
          {copied ? "Copied" : "Copy log"}
        </button>
        <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => dispatch(logCleared())}>
          Clear log
        </button>
      </div>
      <pre className="diagnostics-log" style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>
        {text}
      </pre>
    </section>
  );
}
