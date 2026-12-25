// ------------------------------------------------------ log slice
// The PanelHost library's structured log (Dec 24, 2026): every
// significant library event lands here as a timestamped entry —
// panel opens/closes, manifest loads (source, entities loaded /
// failed), cache invalidations, Ask dispatches, and ERRORS from
// every failure path (manifest load/parse failure, fragment load
// failure, Ask dispatch error, save validation error, unhandled
// panel-body exceptions via the ViewPanel error boundary).
//
// The diagnostics panel (panels/diagnostics.tsx) reads this
// slice; the log is exportable as plain text (formatLogText) for
// troubleshooting an integration. Kept in Redux, BOUNDED
// (MAX_LOG_ENTRIES ring buffer — the oldest entries drop), and
// deliberately NOT persisted: a reload starts a fresh log, like
// the panel data cache.
//
// NEW file (Dec 24, 2026). Reintegration inventory:
// DELIVERY-ask-layer.md, "For Copilot reintegration" — the log
// is written through libraryLog (store/log.ts); do not add a
// second logging path.

import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

/** The event families the log distinguishes. "error" entries are
 * the failure paths; the diagnostics view can filter to them. */
export type LogKind = "panel" | "manifest" | "cache" | "ask" | "error";

export interface LogEntry {
  /** Monotonic sequence number (stable across ring trims). */
  seq: number;
  /** ISO timestamp of the event. */
  at: string;
  kind: LogKind;
  message: string;
}

/** The ring-buffer bound: at most this many entries are kept. */
export const MAX_LOG_ENTRIES = 500;

export interface LogState {
  entries: LogEntry[];
  nextSeq: number;
}

const initialState: LogState = { entries: [], nextSeq: 1 };

const logSlice = createSlice({
  name: "log",
  initialState,
  reducers: {
    logAppended(
      state,
      action: PayloadAction<{ at: string; kind: LogKind; message: string }>,
    ) {
      state.entries.push({ seq: state.nextSeq, ...action.payload });
      state.nextSeq += 1;
      if (state.entries.length > MAX_LOG_ENTRIES) {
        state.entries.splice(0, state.entries.length - MAX_LOG_ENTRIES);
      }
    },
    logCleared(state) {
      state.entries = [];
    },
  },
});

export const { logAppended, logCleared } = logSlice.actions;
export default logSlice.reducer;

interface LogRootState {
  log: LogState;
}

export const selectLogEntries = (state: LogRootState): LogEntry[] => state.log.entries;
export const selectLogErrors = (state: LogRootState): LogEntry[] =>
  state.log.entries.filter((e) => e.kind === "error");

/** The export format: one line per entry, oldest first —
 * "[<iso>] <kind> <message>". Used by the diagnostics panel's
 * Download / Copy actions and by tests. */
export function formatLogText(entries: readonly LogEntry[]): string {
  return entries.map((e) => `[${e.at}] ${e.kind} ${e.message}`).join("\n");
}
