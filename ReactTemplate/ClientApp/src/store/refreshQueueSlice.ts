// ------------------------------------------------ refresh queue
// The refresh queue (Dec 24, 2026, directed by Ojas the same
// evening): long-running refreshes are QUEUED, never run
// free-form. Refresh requests — panel/data refreshes, and the
// schema refresh when triggered from the shell — enter this
// queue; a worker (panels/refresh-queue.ts) drains it FIFO with
// a small concurrency cap, so simultaneous refreshes or one slow
// refresh cannot pile up or freeze anything.
//
// The rules (SPEC.md, "Refresh queue for long-running
// processes", plus Ojas's refinements the same evening):
//
//   - SCOPE (Ojas's refinement, Dec 24, 2026): the queue covers
//     CHART-panel and DIRECT-ENTITY panel loads and refreshes
//     (manual or push-triggered), the schema refresh, and ASK
//     PROMPT RUNS (prompt processing can be long). It does NOT
//     cover action loads — opening a panel, toolbar actions,
//     and direct MVC panel loads execute immediately, unqueued
//     — and it never covers writes (below).
//   - FIFO order; the worker never exceeds
//     REFRESH_QUEUE_CONCURRENCY running jobs.
//   - Duplicates COALESCE: a second request for a panel that
//     already has a queued job adds nothing; a request that
//     arrives while that panel's job is RUNNING marks one
//     follow-up run (rerunRequested) instead of stacking.
//   - The state is PER PANEL, never whole-page: each panel shows
//     its own status on itself (queued / refreshing / idle /
//     last-updated / error) from selectPanelStatus below; the
//     shell and every other panel stay fully interactive, and
//     nothing here ever blocks the page.
//   - Closing a panel does NOT cancel its jobs: the queue, the
//     worker and the panel-data cache all live in the store /
//     module scope, not in component state, so a queued or
//     running refresh completes for a closed panel, and the
//     reopened panel restores with the updated data and this
//     status (the standing close/reopen-restore rule; no undo).
//   - Enqueue / start / finish are recorded in the library log
//     (the worker logs through libraryLog — the diagnostics ring
//     buffer).
//   - WRITES ARE NEVER QUEUED (Ojas's priority rule, Dec 24,
//     2026): the queue is for refreshes (reads) only. Panel
//     saves and Ask writes execute immediately on their own
//     paths, bypassing this queue entirely — a write never
//     waits behind a refresh job. A completed write fires the
//     server's WebSocket change notification, and the refreshes
//     that notification triggers come back through this queue
//     as usual. Every enqueue site passes a load (a read);
//     there is deliberately no enqueue API shaped for a write.
//
// NEW file (Dec 24, 2026). Deliberately NOT persisted, like the
// panel-data cache: a reload starts a fresh queue.

import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

/** How many refresh jobs may run at once. Small on purpose: the
 * point is that refreshes cannot pile onto the MVC app (or the
 * browser) all at once. */
export const REFRESH_QUEUE_CONCURRENCY = 2;

/** The queue key the schema refresh runs under (it is not a
 * panel); the Entity Diagram panel displays this key's status. */
export const SCHEMA_QUEUE_KEY = "__schema__";

/** The queue key Ask prompt runs execute under (Dec 24, 2026):
 * prompt processing can be long, so it joins the queue; the
 * Ask block displays this key's status. Writes an Ask run
 * resolves to still execute immediately once dispatched — only
 * the prompt run queues. */
export const ASK_QUEUE_KEY = "ask";

/** Finished jobs kept in state for the status display (the last
 * completion per panel is what "last updated" reads). */
export const MAX_FINISHED_JOBS_KEPT = 50;

export type RefreshJobKind = "panel" | "schema" | "ask";
export type RefreshJobStatus = "queued" | "running" | "done";

export interface RefreshJob {
  id: number;
  /** The panel the refresh belongs to (SCHEMA_QUEUE_KEY for the
   * schema refresh). Queue state is tracked per this key. */
  panelId: string;
  kind: RefreshJobKind;
  /** What is refreshing, in words ("Entries", "Contacts",
   * "Schema") — the panel status line shows it. */
  label: string;
  status: RefreshJobStatus;
  enqueuedAt: string;
  startedAt?: string;
  finishedAt?: string;
  /** Set when the job's task threw; the panel status shows it. */
  error?: string;
  /** A duplicate request arrived while this job was running:
   * exactly one follow-up run is owed when it finishes. */
  rerunRequested?: boolean;
}

export interface RefreshQueueState {
  /** Every job not yet trimmed: queued + running + recent done,
   * in enqueue order (the FIFO order). */
  jobs: RefreshJob[];
  nextId: number;
}

const initialState: RefreshQueueState = { jobs: [], nextId: 1 };

const refreshQueueSlice = createSlice({
  name: "refreshQueue",
  initialState,
  reducers: {
    refreshEnqueued(
      state,
      action: PayloadAction<{ panelId: string; kind: RefreshJobKind; label: string; at: string }>,
    ) {
      state.jobs.push({
        id: state.nextId++,
        panelId: action.payload.panelId,
        kind: action.payload.kind,
        label: action.payload.label,
        status: "queued",
        enqueuedAt: action.payload.at,
      });
    },
    refreshStarted(state, action: PayloadAction<{ id: number; at: string }>) {
      const job = state.jobs.find((j) => j.id === action.payload.id);
      if (job && job.status === "queued") {
        job.status = "running";
        job.startedAt = action.payload.at;
      }
    },
    refreshFinished(
      state,
      action: PayloadAction<{ id: number; at: string; error?: string }>,
    ) {
      const job = state.jobs.find((j) => j.id === action.payload.id);
      if (job && job.status === "running") {
        job.status = "done";
        job.finishedAt = action.payload.at;
        if (action.payload.error) job.error = action.payload.error;
      }
      // Bound the history: keep every active job plus the most
      // recent finished ones (status displays read the newest
      // finished job per panel, which trimming preserves).
      const finished = state.jobs.filter((j) => j.status === "done");
      if (finished.length > MAX_FINISHED_JOBS_KEPT) {
        const drop = new Set(
          finished.slice(0, finished.length - MAX_FINISHED_JOBS_KEPT).map((j) => j.id),
        );
        state.jobs = state.jobs.filter((j) => !drop.has(j.id));
      }
    },
    /** A duplicate request for a RUNNING job: owe one follow-up. */
    refreshRerunRequested(state, action: PayloadAction<{ panelId: string; kind: RefreshJobKind }>) {
      const job = state.jobs.find(
        (j) => j.panelId === action.payload.panelId && j.kind === action.payload.kind && j.status === "running",
      );
      if (job) job.rerunRequested = true;
    },
    refreshRerunConsumed(state, action: PayloadAction<{ id: number }>) {
      const job = state.jobs.find((j) => j.id === action.payload.id);
      if (job) job.rerunRequested = false;
    },
  },
});

export const {
  refreshEnqueued,
  refreshStarted,
  refreshFinished,
  refreshRerunRequested,
  refreshRerunConsumed,
} = refreshQueueSlice.actions;
export default refreshQueueSlice.reducer;

// ------------------------------------------------------------ selectors

interface RefreshQueueRootState {
  refreshQueue: RefreshQueueState;
}

export function selectQueuedJobs(state: RefreshQueueRootState): RefreshJob[] {
  return state.refreshQueue.jobs.filter((j) => j.status === "queued");
}

export function selectRunningJobs(state: RefreshQueueRootState): RefreshJob[] {
  return state.refreshQueue.jobs.filter((j) => j.status === "running");
}

/** The next job the worker should start (FIFO head), or null. */
export function selectNextQueuedJob(state: RefreshQueueRootState): RefreshJob | null {
  return state.refreshQueue.jobs.find((j) => j.status === "queued") ?? null;
}

export function selectQueuedJobFor(
  state: RefreshQueueRootState,
  panelId: string,
  kind: RefreshJobKind,
): RefreshJob | undefined {
  return state.refreshQueue.jobs.find(
    (j) => j.panelId === panelId && j.kind === kind && j.status === "queued",
  );
}

export function selectRunningJobFor(
  state: RefreshQueueRootState,
  panelId: string,
  kind: RefreshJobKind,
): RefreshJob | undefined {
  return state.refreshQueue.jobs.find(
    (j) => j.panelId === panelId && j.kind === kind && j.status === "running",
  );
}

// ------------------------------------------------- per-panel status
// What one panel displays on itself (Ojas's refinement): the
// phase, WHAT is refreshing / waiting, and when it last
// completed — all read off this panel's queue entries only.

export type PanelRefreshPhase = "idle" | "queued" | "refreshing" | "error";

export interface PanelRefreshStatus {
  phase: PanelRefreshPhase;
  /** The running (or first waiting) job's label — what is
   * refreshing / waiting, in words. */
  label?: string;
  /** How many jobs for this panel are still waiting (behind the
   * running one, or in line). */
  waiting: number;
  /** When this panel's most recent refresh completed (ISO). */
  lastUpdatedAt?: string;
  /** The most recent failure's message, when the last completed
   * job for this panel failed and nothing is active since. */
  error?: string;
}

export function selectPanelStatus(
  state: RefreshQueueRootState,
  panelId: string,
): PanelRefreshStatus {
  const mine = state.refreshQueue.jobs.filter((j) => j.panelId === panelId);
  const running = mine.find((j) => j.status === "running");
  const queued = mine.filter((j) => j.status === "queued");
  const finished = mine.filter((j) => j.status === "done");
  const last = finished[finished.length - 1];
  if (running) {
    return {
      phase: "refreshing",
      label: running.label,
      waiting: queued.length,
      lastUpdatedAt: last?.finishedAt,
    };
  }
  if (queued.length > 0) {
    return {
      phase: "queued",
      label: queued[0].label,
      waiting: queued.length - 1,
      lastUpdatedAt: last?.finishedAt,
    };
  }
  if (last?.error) {
    return { phase: "error", label: last.label, waiting: 0, lastUpdatedAt: last.finishedAt, error: last.error };
  }
  return { phase: "idle", waiting: 0, lastUpdatedAt: last?.finishedAt };
}

/** The status line's text, at a glance. Pure so the wording is
 * pinned by tests, not by rendering. */
export function panelStatusText(status: PanelRefreshStatus): string {
  const updated = status.lastUpdatedAt
    ? new Date(status.lastUpdatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })
    : null;
  switch (status.phase) {
    case "refreshing":
      return status.waiting > 0
        ? `Refreshing ${status.label ?? "panel"}… (${status.waiting} more queued)`
        : `Refreshing ${status.label ?? "panel"}…`;
    case "queued":
      return status.waiting > 0
        ? `Queued: ${status.label ?? "refresh"} (+${status.waiting} more)`
        : `Queued: ${status.label ?? "refresh"}`;
    case "error":
      return `Refresh failed: ${status.error ?? "unknown error"}`;
    default:
      return updated ? `Idle · updated ${updated}` : "Idle";
  }
}
