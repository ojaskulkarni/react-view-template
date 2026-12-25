// ------------------------------------------------------------ exports
// Downloads (Dec 24, 2026): panels and Ask results export
// SERVER-SIDE — .xlsx for tabular data, .docx for report-style
// content, .pdf for the chart report (chart + summary + full
// list). Exports always carry the FULL data set (no cap).
// The control in the UI is a small download icon with a
// tooltip in the panel toolbar (ExportMenu) — this module is
// just the wire: build the request, fetch the file as a blob
// (cookie auth rides along), and hand it to the browser as a
// download.

import { mvcBaseUrl } from "./mvc-core";
import { libraryLog } from "../store/log";

export type ExportFormat = "xlsx" | "docx" | "pdf";

/** The entity export URL (the server reads the full set from
 * the data path; master filter rides along when present). */
export function entityExportUrl(
  entityKey: string,
  format: ExportFormat,
  master?: { field: string; value: string } | null,
  base: string = mvcBaseUrl(),
): string {
  const params = new URLSearchParams({ format });
  if (master) {
    params.set("masterField", master.field);
    params.set("masterValue", master.value);
  }
  return `${base}/Export/Entity/${encodeURIComponent(entityKey)}?${params.toString()}`;
}

async function saveBlob(response: Response, fallbackName: string): Promise<void> {
  if (!response.ok) {
    throw new Error(`Export failed (${response.status}).`);
  }
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^";]+)"?/.exec(disposition);
  const name = match?.[1] ?? fallbackName;
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    anchor.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  libraryLog("cache", `Export downloaded: ${name}`);
}

/** GET an entity export (full set) and save it. */
export async function downloadEntityExport(
  entityKey: string,
  format: ExportFormat,
  master?: { field: string; value: string } | null,
): Promise<void> {
  const response = await fetch(entityExportUrl(entityKey, format, master), {
    credentials: "include",
  });
  await saveBlob(response, `${entityKey}.${format}`);
}

/** POST an arbitrary table (an Ask result) → .xlsx / .docx. */
export async function downloadTableExport(
  title: string,
  columns: readonly string[],
  rows: readonly (readonly unknown[])[],
  format: ExportFormat,
  base: string = mvcBaseUrl(),
): Promise<void> {
  const response = await fetch(`${base}/Export/Table`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, columns, rows, format }),
  });
  await saveBlob(response, `export.${format}`);
}

/** POST a chart report: xlsx = report workbook (native chart
 * + summary + data sheet); pdf = the drawn-chart report;
 * docx = summary + list document. */
export async function downloadChartExport(
  title: string,
  chartType: string,
  groups: readonly { label: string; value: number }[],
  columns: readonly string[],
  rows: readonly (readonly unknown[])[],
  format: ExportFormat,
  base: string = mvcBaseUrl(),
): Promise<void> {
  const response = await fetch(`${base}/Export/Chart`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, chartType, groups, columns, rows, format }),
  });
  await saveBlob(response, `chart.${format}`);
}
