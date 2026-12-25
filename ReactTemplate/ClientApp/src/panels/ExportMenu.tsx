// ------------------------------------------------------------ export menu
// The download control (Dec 24, 2026): SUBTLE by direction —
// a small download icon in the panel toolbar with a tooltip,
// never a large button. Clicking opens a compact format list
// (Excel / Word / PDF as applicable for the surface).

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
  onExport: (format: ExportFormat) => Promise<void>;
  tooltip?: string;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const tooltip = props.tooltip ?? "Download";

  async function choose(format: ExportFormat) {
    setOpen(false);
    setBusy(true);
    try {
      await props.onExport(format);
    } catch (e) {
      libraryLog("error", e instanceof Error ? e.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="export-menu">
      <button
        type="button"
        className="export-icon-btn"
        title={tooltip}
        aria-label={tooltip}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen((v) => !v)}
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
      {open && (
        <span className="export-menu-list" role="menu">
          {props.formats.map((format) => (
            <button
              key={format}
              type="button"
              role="menuitem"
              className="export-menu-item"
              onClick={() => void choose(format)}
            >
              {FORMAT_LABELS[format]}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
