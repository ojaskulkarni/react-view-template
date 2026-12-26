// ------------------------------------------------------------ export menu
// The download control (Dec 24, 2026): SUBTLE by direction —
// a small download icon in the panel toolbar with a tooltip,
// never a large button. Clicking opens a compact format list
// (Excel / Word / PDF as applicable for the surface).
//
// The list is a Bootstrap 5 dropdown (Dec 25, 2026, PanelHost
// 0.6.0 — the shell's menus are Bootstrap markup): Bootstrap's
// JS bundle (main.tsx) owns the open state through
// data-bs-toggle="dropdown" — outside click and Escape close
// it, and a format pick closes it as part of Bootstrap's
// default auto-close. This component tracks busy state and
// renders export failures inline.

import { useState, type ReactElement } from "react";
import type { ExportFormat } from "./export-client";
import { libraryLog } from "../store/log";

const FORMAT_LABELS: Record<ExportFormat, string> = {
  xlsx: "Excel (.xlsx)",
  docx: "Word (.docx)",
  pdf: "PDF (.pdf)",
};

export function ExportMenu(props: {
  formats: readonly ExportFormat[];
  onExport: (format: ExportFormat) => Promise<unknown>;
  tooltip?: string;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tooltip = props.tooltip ?? "Download";

  async function choose(format: ExportFormat) {
    setBusy(true);
    setError(null);
    try {
      await props.onExport(format);
    } catch (e) {
      const message = e instanceof Error ? e.message : "unknown error";
      libraryLog("error", `Export failed: ${message}.`);
      setError(`Export failed: ${message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="export-menu dropdown">
      <button
        type="button"
        className="export-icon-btn"
        title={tooltip}
        aria-label={tooltip}
        aria-haspopup="menu"
        aria-busy={busy}
        data-bs-toggle="dropdown"
        disabled={busy}
      >
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path
            d="M8 1v8.2M4.8 6.4 8 9.6l3.2-3.2M2.5 12.5v1.6c0 .5.4.9.9.9h9.2c.5 0 .9-.4.9-.9v-1.6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <span className="dropdown-menu dropdown-menu-end" role="menu">
        {props.formats.map((format) => (
          <button
            key={format}
            type="button"
            role="menuitem"
            className="dropdown-item"
            onClick={() => void choose(format)}
          >
            {FORMAT_LABELS[format]}
          </button>
        ))}
      </span>
      {error && <span className="export-error" role="alert" aria-live="assertive">{error}</span>}
    </span>
  );
}
