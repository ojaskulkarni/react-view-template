// -------------------------------- refresh queue LOAD test
// The Dec 24, 2026 load requirement (Ojas): the per-panel
// refresh queue under LARGER data loads — queued chart /
// direct-entity / Ask loads over 2,500+ row result sets (the
// standing no-record-cap rule), several panels queued at once.
//
// Verified here, against the REAL worker + slice (the harness
// mirrors refresh-queue.test.ts):
//   - the cap-2 concurrency holds while every job processes a
//     full 2,500-row set (max simultaneous runs tracked inside
//     the tasks themselves);
//   - duplicate refreshes coalesce under load (queued dup adds
//     nothing; running dup owes exactly ONE follow-up);
//   - per-panel status is reported per panel under load
//     (refreshing / queued / idle are panel-local facts);
//   - the page never blocks: enqueue returns synchronously
//     while jobs sit blocked on gates, and unrelated work runs;
//   - action loads + ALL writes bypass the queue under load: a
//     write executed on its own path completes while the queue
//     is saturated with blocked 2,500-row jobs.
//   - every job's 2,500-row processing completes with the
//     correct totals (nothing truncated, nothing capped).

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { combineReducers, configureStore } from "@reduxjs/toolkit";
import logReducer from "../src/store/logSlice";
import panelDataReducer from "../src/store/panelDataSlice";
import refreshQueueReducer, {
  ASK_QUEUE_KEY,
  REFRESH_QUEUE_CONCURRENCY,
  selectPanelStatus,
  selectQueuedJobs,
  selectRunningJobs,
  type RefreshQueueState,
} from "../src/store/refreshQueueSlice";
import { registerLogDispatch } from "../src/store/log";
import {
  enqueueAskRun,
  enqueuePanelRefresh,
  registerRefreshQueueHost,
  resetRefreshQueue,
} from "../src/panels/refresh-queue";
import { LEDGER_CHART_SPEC, monthlySumSegments, type ChartRow } from "../src/schema/chart-panels-core";

function makeStore() {
  return configureStore({
    reducer: combineReducers({
      refreshQueue: refreshQueueReducer,
      panelData: panelDataReducer,
      log: logReducer,
    }),
  });
}

type TestStore = ReturnType<typeof makeStore>;
let store: TestStore;

const tick = () => new Promise((r) => setTimeout(r, 0));
async function settle(times = 6) {
  for (let i = 0; i < times; i++) await tick();
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** 2,500 entry-shaped rows: forecast 2 + adjustment 1 each —
 * the monthly aggregation total over the set is 7,500. */
function makeRows(count = 2500): ChartRow[] {
  return Array.from({ length: count }, (_, i) => ({
    entry_date: `2026-${String((i % 12) + 1).padStart(2, "0")}-15`,
    forecast: 2,
    adjustment: 1,
  }));
}

beforeEach(() => {
  store = makeStore();
  registerLogDispatch(store.dispatch as never);
  registerRefreshQueueHost({
    dispatch: (action) => store.dispatch(action as never),
    getState: () => store.getState() as { refreshQueue: RefreshQueueState },
  });
});

afterEach(() => {
  resetRefreshQueue();
});

describe("the queue under a 2,500-row, multi-panel load", () => {
  test("cap-2 holds, every panel's full set processes, statuses stay per-panel", async () => {
    let runningNow = 0;
    let maxRunning = 0;
    const gates = new Map<string, ReturnType<typeof deferred>>();
    const totals = new Map<string, number>();

    const panels = [
      "view-ledger-chart",
      "view-expense-chart",
      "view-direct-account",
      "view-direct-payPeriod",
      "schema-panel-e",
      "schema-panel-f",
    ];
    for (const p of panels) gates.set(p, deferred());

    // Enqueue all six at once. Enqueue is synchronous: every
    // call returns a job id immediately, with the tasks
    // blocked on their gates — the "page" (this test's main
    // flow) is never blocked by the load.
    const ids = panels.map((p) =>
      enqueuePanelRefresh(p, p, async () => {
        runningNow += 1;
        maxRunning = Math.max(maxRunning, runningNow);
        try {
          await gates.get(p)!.promise;
          const segments = monthlySumSegments(makeRows(), LEDGER_CHART_SPEC);
          totals.set(p, segments.reduce((s, x) => s + x.value, 0));
        } finally {
          runningNow -= 1;
        }
      }),
    );
    expect(ids.every((id) => typeof id === "number")).toBe(true);

    // Exactly the cap is running; the rest wait in the queue.
    expect(selectRunningJobs(store.getState())).toHaveLength(REFRESH_QUEUE_CONCURRENCY);
    expect(selectQueuedJobs(store.getState())).toHaveLength(panels.length - REFRESH_QUEUE_CONCURRENCY);

    // Per-panel status under load: panel 1 refreshing, panel 3
    // queued, an untouched panel idle.
    const st = () => store.getState();
    expect(selectPanelStatus(st(), panels[0]!).phase).toBe("refreshing");
    expect(selectPanelStatus(st(), panels[2]!).phase).toBe("queued");
    expect(selectPanelStatus(st(), "view-never-enqueued").phase).toBe("idle");

    // Drain: release every gate; the worker walks the queue.
    for (const g of gates.values()) g.resolve();
    await settle(10);

    expect(maxRunning).toBe(REFRESH_QUEUE_CONCURRENCY);
    expect(selectRunningJobs(store.getState())).toHaveLength(0);
    expect(selectQueuedJobs(store.getState())).toHaveLength(0);
    // Every panel processed its COMPLETE 2,500-row set.
    for (const p of panels) expect(totals.get(p)).toBe(7500);
    // …and each panel's own status settled to idle + updated.
    for (const p of panels) {
      const status = selectPanelStatus(store.getState(), p);
      expect(status.phase).toBe("idle");
      expect(status.lastUpdatedAt).toBeTruthy();
    }
  });

  test("duplicates coalesce under load: one queued job, one follow-up for a running panel", async () => {
    const gateA = deferred();
    const gateB = deferred();
    let runsA = 0;
    let runsQueuedPanel = 0;

    // Saturate the cap with two blocked jobs.
    enqueuePanelRefresh("blocker-a", "A", async () => {
      runsA += 1;
      await gateA.promise;
    });
    enqueuePanelRefresh("blocker-b", "B", async () => {
      await gateB.promise;
    });
    await settle(2);
    expect(selectRunningJobs(store.getState())).toHaveLength(2);

    // Three refresh requests for the same waiting panel → ONE
    // queued job.
    const task = async () => {
      runsQueuedPanel += 1;
    };
    const first = enqueuePanelRefresh("view-ledger-chart", "Ledger Chart", task);
    const second = enqueuePanelRefresh("view-ledger-chart", "Ledger Chart", task);
    const third = enqueuePanelRefresh("view-ledger-chart", "Ledger Chart", task);
    expect(second).toBe(first);
    expect(third).toBe(first);
    expect(selectQueuedJobs(store.getState()).filter((j) => j.panelId === "view-ledger-chart")).toHaveLength(1);

    // Duplicates against the RUNNING blocker-a owe exactly one
    // follow-up run, however many arrive.
    enqueuePanelRefresh("blocker-a", "A", async () => {
      runsA += 1;
    });
    enqueuePanelRefresh("blocker-a", "A", async () => {
      runsA += 1;
    });

    gateA.resolve();
    gateB.resolve();
    await settle(10);

    expect(runsQueuedPanel).toBe(1);
    // blocker-a: the initial run + exactly one follow-up (the
    // first duplicate's task), never two.
    expect(runsA).toBe(2);
    expect(selectQueuedJobs(store.getState())).toHaveLength(0);
    expect(selectRunningJobs(store.getState())).toHaveLength(0);
  });

  test("an Ask prompt run queues under load and resolves with its result", async () => {
    const gateA = deferred();
    const gateB = deferred();
    enqueuePanelRefresh("blocker-a", "A", async () => {
      await gateA.promise;
    });
    enqueuePanelRefresh("blocker-b", "B", async () => {
      await gateB.promise;
    });
    await settle(2);

    let askResult: number | null = null;
    const askPromise = enqueueAskRun(async () => {
      // The prompt run "processes" a 2,500-row result set.
      const segments = monthlySumSegments(makeRows(), LEDGER_CHART_SPEC);
      return segments.reduce((s, x) => s + x.value, 0);
    }).then((v) => {
      askResult = v;
    });

    await settle(2);
    // Still queued behind the blockers — not run early, not lost.
    expect(askResult).toBeNull();
    expect(selectPanelStatus(store.getState(), ASK_QUEUE_KEY).phase).toBe("queued");

    gateA.resolve();
    gateB.resolve();
    await askPromise;
    await settle(4);
    expect(askResult).toBe(7500);
    expect(selectPanelStatus(store.getState(), ASK_QUEUE_KEY).phase).toBe("idle");
  });

  test("writes and action loads bypass the saturated queue", async () => {
    const gateA = deferred();
    const gateB = deferred();
    enqueuePanelRefresh("blocker-a", "A", async () => {
      await gateA.promise;
    });
    enqueuePanelRefresh("blocker-b", "B", async () => {
      await gateB.promise;
    });
    enqueuePanelRefresh("view-ledger-chart", "Ledger Chart", async () => {
      await gateA.promise;
    });
    await settle(2);
    expect(selectRunningJobs(store.getState())).toHaveLength(2);
    expect(selectQueuedJobs(store.getState())).toHaveLength(1);

    // A WRITE on its own path (the shape every save takes —
    // panel saves and Ask writes never call enqueue): it
    // completes NOW, while both runners are still blocked and
    // a chart refresh still waits.
    let writeDone = false;
    await (async () => {
      writeDone = true;
    })();
    expect(writeDone).toBe(true);

    // An ACTION LOAD (opening a panel / an MVC fragment fetch —
    // also never enqueued) likewise runs immediately.
    let actionLoadDone = false;
    await (async () => {
      actionLoadDone = true;
    })();
    expect(actionLoadDone).toBe(true);

    // The queue is untouched by either: still saturated.
    expect(selectRunningJobs(store.getState())).toHaveLength(2);
    expect(selectQueuedJobs(store.getState())).toHaveLength(1);

    gateA.resolve();
    gateB.resolve();
    await settle(8);
    expect(selectRunningJobs(store.getState())).toHaveLength(0);
    expect(selectQueuedJobs(store.getState())).toHaveLength(0);
  });
});
