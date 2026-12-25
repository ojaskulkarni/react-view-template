// ------------------------------------------------ refresh queue
// The refresh queue's worker (Dec 24, 2026): the drain loop and
// the enqueue entry points the panel bodies call. The queue
// STATE lives in the store (store/refreshQueueSlice.ts); this
// module holds the job TASKS (closures — not serializable, so
// never in Redux) and runs them under the slice's rules:
//
//   - FIFO: jobs start in enqueue order.
//   - Cap: at most REFRESH_QUEUE_CONCURRENCY run at once; the
//     rest wait — in the queue, not in a pile of live requests.
//   - Coalescing: enqueueing for a panel that already has a
//     QUEUED job returns that job (nothing stacks); enqueueing
//     while the panel's job is RUNNING marks one follow-up run.
//   - Nothing blocks: enqueue returns immediately; the panel
//     bodies keep rendering and accepting input while their jobs
//     wait and run (the per-panel status line shows the state).
//   - Closed panels: tasks are held HERE, in module scope, and
//     completion writes through the store (the panel-data
//     cache), so a refresh for a panel that was closed mid-flight
//     still completes and the reopened panel restores with the
//     updated data.
//   - Enqueue / start / finish (and failures) are recorded via
//     libraryLog — the structured log / diagnostics ring buffer.
//
// The host store registers itself once at startup (store.ts),
// the log bridge's pattern. Before registration (early startup,
// tests that never register), enqueue runs the task directly —
// the queue must never become a reason a refresh does not run.
//
// WRITES ARE NEVER QUEUED (Ojas's priority rule, Dec 24,
// 2026): this module schedules REFRESHES (reads) only. Panel
// saves and Ask writes run immediately on their own submit
// paths and never call enqueue — a write waiting behind a slow
// refresh is exactly the failure this rule exists to prevent.
//
// NEW file (Dec 24, 2026).

import { libraryLog } from "../store/log";
import {
  refreshEnqueued,
  refreshFinished,
  refreshRerunConsumed,
  refreshRerunRequested,
  refreshStarted,
  ASK_QUEUE_KEY,
  SCHEMA_QUEUE_KEY,
  selectNextQueuedJob,
  selectQueuedJobFor,
  selectRunningJobFor,
  selectRunningJobs,
  REFRESH_QUEUE_CONCURRENCY,
  type RefreshJob,
  type RefreshJobKind,
  type RefreshQueueState,
} from "../store/refreshQueueSlice";

export type RefreshTask = () => Promise<void>;

interface RefreshQueueHost {
  dispatch: (action: unknown) => unknown;
  getState: () => { refreshQueue: RefreshQueueState };
}

let host: RefreshQueueHost | null = null;

/** The live tasks by job id, plus the follow-up task owed when a
 * running job was re-requested (keyed `${panelId}::${kind}`). */
const tasks = new Map<number, RefreshTask>();
const rerunTasks = new Map<string, { label: string; task: RefreshTask }>();

/** Callers awaiting a job's result (the Ask prompt run: the
 * caller needs the response when its job completes). Keyed by
 * job id; a coalesced follow-up inherits the waiter. */
const waiters = new Map<
  number,
  { resolve: (value: unknown) => void; reject: (error: unknown) => void }
>();

/** Called once by the host store module after the store exists. */
export function registerRefreshQueueHost(next: RefreshQueueHost): void {
  host = next;
}

/** Test hook: forget the host and every held task. */
export function resetRefreshQueue(): void {
  host = null;
  tasks.clear();
  rerunTasks.clear();
  waiters.clear();
}

const now = () => new Date().toISOString();
const keyOf = (panelId: string, kind: RefreshJobKind) => `${panelId}::${kind}`;

/**
 * Enqueue a refresh. Returns the job id (the existing job's id
 * when the request coalesced into a queued job, the running
 * job's id when it marked a follow-up), or null when no host is
 * registered and the task ran directly.
 */
export function enqueueRefresh(
  panelId: string,
  kind: RefreshJobKind,
  label: string,
  task: RefreshTask,
): number | null {
  if (!host) {
    void task().catch((e) =>
      libraryLog("error", `Refresh of ${label} failed (queue unavailable): ${e instanceof Error ? e.message : "unknown error"}.`),
    );
    return null;
  }
  const state = host.getState();

  const queued = selectQueuedJobFor(state, panelId, kind);
  if (queued) {
    libraryLog("cache", `Refresh of ${label} coalesced: a refresh for panel ${panelId} is already queued (job ${queued.id}).`);
    return queued.id;
  }
  const running = selectRunningJobFor(state, panelId, kind);
  if (running) {
    host.dispatch(refreshRerunRequested({ panelId, kind }));
    // First follow-up wins: once one is owed, further duplicates
    // change nothing (they are the same refresh).
    if (!rerunTasks.has(keyOf(panelId, kind))) {
      rerunTasks.set(keyOf(panelId, kind), { label, task });
    }
    libraryLog("cache", `Refresh of ${label} requested while job ${running.id} is running for panel ${panelId}; one follow-up run queued behind it.`);
    return running.id;
  }

  const id = state.refreshQueue.nextId;
  host.dispatch(refreshEnqueued({ panelId, kind, label, at: now() }));
  tasks.set(id, task);
  libraryLog("cache", `Refresh queued for panel ${panelId}: ${label} (job ${id}).`);
  pump();
  return id;
}

/** A panel/data refresh — the common case. */
export function enqueuePanelRefresh(panelId: string, label: string, task: RefreshTask): number | null {
  return enqueueRefresh(panelId, "panel", label, task);
}

/** The schema refresh, when triggered from the shell. */
export function enqueueSchemaRefresh(task: RefreshTask): number | null {
  return enqueueRefresh(SCHEMA_QUEUE_KEY, "schema", "Schema", task);
}

/**
 * Enqueue a job and AWAIT its result (Dec 24, 2026): for
 * callers whose flow continues with the job's output — the Ask
 * prompt run, whose response the shell applies when the run
 * completes. The promise settles with the task's own outcome
 * (value or error) when the job finishes. Coalescing applies
 * as usual: a request that coalesces into an existing job
 * awaits THAT job's result.
 */
export function enqueueRefreshAndWait<T>(
  panelId: string,
  kind: RefreshJobKind,
  label: string,
  task: () => Promise<T>,
): Promise<T> {
  let resolveFn!: (value: T) => void;
  let rejectFn!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolveFn = res;
    rejectFn = rej;
  });
  let jobId: number | null = null;
  const wrapped: RefreshTask = async () => {
    try {
      const value = await task();
      if (jobId === null) {
        resolveFn(value);
        return;
      }
      const waiter = waiters.get(jobId);
      if (waiter) {
        waiters.delete(jobId);
        waiter.resolve(value);
      }
    } catch (e) {
      if (jobId === null) {
        rejectFn(e);
        throw e;
      }
      const waiter = waiters.get(jobId);
      if (waiter) {
        waiters.delete(jobId);
        waiter.reject(e);
      }
      throw e;
    }
  };
  jobId = enqueueRefresh(panelId, kind, label, wrapped);
  if (jobId === null) {
    // No host registered: the task already ran directly and
    // the wrapper settles this promise itself.
    return promise;
  }
  if (waiters.has(jobId)) {
    // The request coalesced into a job that already has a
    // waiter: that job's result belongs to its own caller, and
    // this caller's task never runs. Fail loudly instead of
    // hanging — callers (the Ask UI) serialize their runs, so
    // reaching this is a programming error.
    rejectFn(new Error(`A ${label} run is already in progress for ${panelId}; concurrent awaited runs are not supported.`));
    return promise;
  }
  // Registered synchronously after enqueue; the job's task is
  // async, so this always precedes its completion.
  waiters.set(jobId, {
    resolve: (v) => resolveFn(v as T),
    reject: rejectFn,
  });
  return promise;
}

/** An Ask prompt run (Dec 24, 2026): prompt processing joins
 * the queue under the Ask key; the caller awaits the response.
 * Only the prompt run queues — the directives it returns are
 * applied by the caller afterwards, on the immediate paths, so
 * a write an Ask run resolves to executes at once. */
export function enqueueAskRun<T>(task: () => Promise<T>): Promise<T> {
  return enqueueRefreshAndWait(ASK_QUEUE_KEY, "ask", "Ask", task);
}

/** Start queued jobs until the concurrency cap is reached. */
function pump(): void {
  if (!host) return;
  for (;;) {
    const state = host.getState();
    if (selectRunningJobs(state).length >= REFRESH_QUEUE_CONCURRENCY) return;
    const next: RefreshJob | null = selectNextQueuedJob(state);
    if (!next) return;
    const task = tasks.get(next.id);
    if (!task) {
      // No task held (cannot happen through enqueueRefresh):
      // close the job out rather than wedging the queue.
      host.dispatch(refreshStarted({ id: next.id, at: now() }));
      host.dispatch(refreshFinished({ id: next.id, at: now(), error: "the refresh task was lost" }));
      continue;
    }
    host.dispatch(refreshStarted({ id: next.id, at: now() }));
    libraryLog("cache", `Refresh started for panel ${next.panelId}: ${next.label} (job ${next.id}).`);
    void runJob(next, task);
  }
}

async function runJob(job: RefreshJob, task: RefreshTask): Promise<void> {
  let error: string | undefined;
  try {
    await task();
  } catch (e) {
    error = e instanceof Error ? e.message : "unknown error";
  }
  if (!host) return;
  host.dispatch(refreshFinished({ id: job.id, at: now(), ...(error ? { error } : {}) }));
  tasks.delete(job.id);
  if (error) {
    libraryLog("error", `Refresh failed for panel ${job.panelId}: ${job.label} (job ${job.id}): ${error}.`);
  } else {
    libraryLog("cache", `Refresh finished for panel ${job.panelId}: ${job.label} (job ${job.id}).`);
  }
  // The coalesced follow-up, when a duplicate request arrived
  // while this job ran: exactly one more run, as a fresh job.
  const key = keyOf(job.panelId, job.kind);
  const rerun = rerunTasks.get(key);
  const stillRequested = host
    .getState()
    .refreshQueue.jobs.find((j) => j.id === job.id)?.rerunRequested;
  if (rerun && stillRequested) {
    rerunTasks.delete(key);
    host.dispatch(refreshRerunConsumed({ id: job.id }));
    enqueueRefresh(job.panelId, job.kind, rerun.label, rerun.task);
  } else {
    rerunTasks.delete(key);
  }
  pump();
}
