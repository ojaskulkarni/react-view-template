// ------------------------------------------------------------ exports
// Downloads (Dec 24, 2026): panels and Ask results export
// SERVER-SIDE — .xlsx for tabular data, .docx for report-style
// content, and .pdf for tables or chart reports. Table-panel
// exports carry every row currently matching the panel filters;
// the entity endpoint remains the full, uncapped entity set.
// The control in the UI is a small download icon with a
// tooltip in the panel toolbar (ExportMenu) — this module is
// just the wire: build the request, fetch the file as a blob
// (cookie auth rides along), and hand it to the browser as a
// download.

import { mvcBaseUrl } from "./mvc-core";
import { libraryLog } from "../store/log";

export type ExportFormat = "xlsx" | "docx" | "pdf";

const EXPORT_CONTENT_TYPES: Record<ExportFormat, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
};

export interface PanelExportReceipt {
  fileName: string;
  rowCount: number;
  columnCount: number;
  chartIncluded?: boolean;
  chartOmissionReason?: string;
}

export interface PanelTableData {
  columns: string[];
  rows: unknown[][];
}

/** Keep the columns and rows actually rendered by a table. Blank
 * headings are action columns (for example, MVC's Open button) and
 * are excluded from the exported data. */
export function displayedTableData(
  headings: readonly string[],
  rows: readonly (readonly unknown[])[],
): PanelTableData {
  const columns = headings
    .map((heading, index) => ({ heading: heading.trim(), index }))
    .filter((column) => column.heading !== "");
  return {
    columns: columns.map((column) => column.heading),
    rows: rows.map((row) => columns.map((column) => row[column.index] ?? "")),
  };
}

/** Snapshot the current results table in an MVC master panel.
 * Its table already reflects the server-side search and has no
 * paging, so the export is the full displayed result set. */
export function readDisplayedTable(root: HTMLElement): PanelTableData | null {
  const table = root.querySelector("table");
  if (!table) return null;
  const headings = Array.from(table.querySelectorAll("thead th"), (cell) => cell.textContent ?? "");
  if (headings.length === 0) return null;
  const rows = Array.from(table.querySelectorAll("tbody tr"), (row) =>
    Array.from(row.querySelectorAll("td"), (cell) => cell.textContent?.trim() ?? ""),
  );
  return displayedTableData(headings, rows);
}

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

async function saveBlob(response: Response, fallbackName: string, format: ExportFormat): Promise<string> {
  if (!response.ok) {
    throw new Error(`Export failed (${response.status}).`);
  }
  const contentType = (response.headers.get("Content-Type") ?? "")
    .split(";", 1)[0]
    .trim()
    .toLowerCase();
  if (response.redirected || contentType !== EXPORT_CONTENT_TYPES[format]) {
    const reason = response.redirected || contentType === "text/html"
      ? "The export endpoint returned a sign-in or non-file page. Sign in again and retry."
      : `The export endpoint did not return a ${format.toUpperCase()} file.`;
    throw new Error(reason);
  }
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^";]+)"?/.exec(disposition);
  const name = match?.[1] ?? fallbackName;
  const blob = await response.blob();
  if (blob.size === 0) {
    throw new Error("The export endpoint returned an empty file.");
  }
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
  return name;
}

/** GET an entity export (full set) and save it. */
export async function downloadEntityExport(
  entityKey: string,
  format: ExportFormat,
  master?: { field: string; value: string } | null,
): Promise<string> {
  const response = await fetch(entityExportUrl(entityKey, format, master), {
    credentials: "include",
  });
  return saveBlob(response, `${entityKey}.${format}`, format);
}

/** POST an arbitrary table (an Ask result) → .xlsx / .docx. */
export async function downloadTableExport(
  title: string,
  columns: readonly string[],
  rows: readonly (readonly unknown[])[],
  format: ExportFormat,
  base: string = mvcBaseUrl(),
): Promise<string> {
  const response = await fetch(`${base}/Export/Table`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, columns, rows, format }),
  });
  return saveBlob(response, `export.${format}`, format);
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
): Promise<string> {
  if (groups.some((group) => group.value < 0)) {
    const chartName = chartType === "pie" ? "Pie chart" : "Chart report";
    throw new Error(`${chartName} exports cannot represent negative values; export the table or choose a non-negative mapping.`);
  }
  const response = await fetch(`${base}/Export/Chart`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, chartType, groups, columns, rows, format }),
  });
  return saveBlob(response, `chart.${format}`, format);
}
