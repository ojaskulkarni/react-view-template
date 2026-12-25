// --------------------------------------------- diagnostics core
// The pure half of the Library Diagnostics panel (Dec 24, 2026):
// summarize the integration state — manifest source + status,
// entities loaded vs the built-in fallbacks, the panel cache's
// shape, and the library log (with an errors-only view) — as
// plain text the panel renders and tests assert on. The React
// body (diagnostics.tsx) is a thin shell over this.
//
// NEW file (Dec 24, 2026). Reintegration inventory:
// DELIVERY-ask-layer.md, "For Copilot reintegration".

import { formatLogText, type LogEntry } from "../store/logSlice";
import type { PanelDataEntry } from "../store/panelDataSlice";
import {
  BUILTIN_ENTITIES,
  type ManifestStatus,
  type MvcPanelEntity,
} from "./mvc-manifest";

export interface DiagnosticsSummary {
  manifestState: ManifestStatus["state"];
  manifestSource: string;
  manifestProblem: string | null;
  /** Entities the shell can offer (manifest's, or fallbacks'). */
  loadedEntities: string[];
  /** Built-in fallback entities NOT among the loaded ones —
   * when a manifest is loaded, these are the ones it replaced;
   * when it is not, this list is empty (fallbacks ARE loaded). */
  fallbackOnlyEntities: string[];
  cacheEntries: number;
  cacheLoading: number;
  cacheErrors: number;
  logEntries: number;
  logErrors: number;
}

export function summarizeDiagnostics(input: {
  status: ManifestStatus;
  entities: readonly MvcPanelEntity[];
  cacheEntries: Readonly<Record<string, PanelDataEntry>>;
  log: readonly LogEntry[];
}): DiagnosticsSummary {
  const entries = Object.values(input.cacheEntries);
  const loaded = input.entities.map((e) => e.key);
  return {
    manifestState: input.status.state,
    manifestSource: input.status.source ?? "(not attempted)",
    manifestProblem: input.status.problem ?? null,
    loadedEntities: loaded,
    fallbackOnlyEntities:
      input.status.state === "loaded"
        ? BUILTIN_ENTITIES.map((e) => e.key).filter((k) => !loaded.includes(k))
        : [],
    cacheEntries: entries.length,
    cacheLoading: entries.filter((e) => e.status === "loading").length,
    cacheErrors: entries.filter((e) => e.status === "error").length,
    logEntries: input.log.length,
    logErrors: input.log.filter((e) => e.kind === "error").length,
  };
}

/** The diagnostics panel's full text rendering: the summary
 * block, then the log (all entries, or errors only when asked).
 * The "renders in diagnostics" tests assert against this text. */
export function renderDiagnosticsText(
  summary: DiagnosticsSummary,
  log: readonly LogEntry[],
  errorsOnly: boolean,
): string {
  const shown = errorsOnly ? log.filter((e) => e.kind === "error") : log;
  const lines = [
    "Library diagnostics",
    `Manifest: ${summary.manifestState} — ${summary.manifestSource}`,
    ...(summary.manifestProblem ? [`Manifest problem: ${summary.manifestProblem}`] : []),
    `Entities loaded (${summary.loadedEntities.length}): ${summary.loadedEntities.join(", ") || "none"}`,
    ...(summary.fallbackOnlyEntities.length > 0
      ? [`Built-in fallbacks not in the manifest: ${summary.fallbackOnlyEntities.join(", ")}`]
      : []),
    `Panel cache: ${summary.cacheEntries} entries, ${summary.cacheLoading} loading, ${summary.cacheErrors} in error`,
    `Library log: ${summary.logEntries} entries, ${summary.logErrors} errors`,
    "",
    errorsOnly ? "Log (errors only):" : "Log:",
    shown.length > 0 ? formatLogText(shown) : "(no entries)",
  ];
  return lines.join("\n");
}
