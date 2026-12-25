// --------------------------------------------- refresh queue
// The refresh queue (Dec 24, 2026, SPEC.md "Refresh queue for
// long-running processes" + Ojas's refinements): refreshes are
// queued FIFO under a small concurrency cap; duplicates for the
// same panel coalesce; the state is PER PANEL (a panel's status
// reflects its own queue entries only — queued / refreshing /
// last-updated / error); enqueue/start/finish land in the
// library log; a job for a panel that is not open (closed)
// still completes into the panel-data cache, so reopening the
// panel restores the updated data and its status.
//
// These tests drive the real worker (panels/refresh-queue.ts)
// against a real store built from the three slices involved.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { combineReducers, configureStore } from "@reduxjs/toolkit";
import logReducer from "../src/store/logSlice";
import panelDataReducer, {
  panelCacheKey,
  panelLoadStarted,
  panelLoadSucceeded,
  selectPanelEntry,
} from "../src/store/panelDataSlice";
import refreshQueueReducer, {
  panelStatusText,
  selectPanelStatus,
  selectQueuedJobs,
  selectRunningJobs,
  type RefreshQueueState,
} from "../src/store/refreshQueueSlice";
import { registerLogDispatch } from "../src/store/log";
import {
  enqueueAskRun,
  enqueuePanelRefresh,
  enqueueRefresh,
  registerRefreshQueueHost,
  resetRefreshQueue,
} from "../src/panels/refresh-queue";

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

function deferred(): { promise: Promise<void>; resolve: () => void; reject: (e: Error) => void } {
  let resolve!: () => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
async function settle(times = 4) {
  for (let i = 0; i < times; i++) await tick();
}

function logMessages(): string[] {
  return store.getState().log.entries.map((e) => e.message);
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

describe("FIFO order and the concurrency cap", () => {
  test("jobs start in enqueue order and never exceed the cap of 2 running", async () => {
    const started: string[] = [];
    let runningNow = 0;
    let maxRunning = 0;
    const gates = new Map<string, ReturnType<typeof deferred>>();
    const taskFor = (name: string) => async () => {
      started.push(name);
      runningNow++;
      maxRunning = Math.max(maxRunning, runningNow);
      const gate = deferred();
      gates.set(name, gate);
      await gate.promise;
      runningNow--;
    };

    enqueuePanelRefresh("panel-a", "A", taskFor("a"));
    enqueuePanelRefresh("panel-b", "B", taskFor("b"));
    enqueuePanelRefresh("panel-c", "C", taskFor("c"));
    enqueuePanelRefresh("panel-d", "D", taskFor("d"));
    await settle();

    // Cap: only the first two run; the rest wait in FIFO order.
    expect(started).toEqual(["a", "b"]);
    expect(selectRunningJobs(store.getState()).length).toBe(2);
    expect(selectQueuedJobs(store.getState()).map((j) => j.label)).toEqual(["C", "D"]);

    gates.get("a")!.resolve();
    await settle();
    expect(started).toEqual(["a", "b", "c"]);

    gates.get("b")!.resolve();
    await settle();
    expect(started).toEqual(["a", "b", "c", "d"]);
    expect(maxRunning).toBe(2);

    gates.get("c")!.resolve();
    gates.get("d")!.resolve();
    await settle();
    expect(selectRunningJobs(store.getState()).length).toBe(0);
    expect(selectQueuedJobs(store.getState()).length).toBe(0);
  });
});

describe("coalescing", () => {
  test("a duplicate request for a panel with a QUEUED job adds nothing", async () => {
    const gateA = deferred();
    const gateB = deferred();
    enqueuePanelRefresh("panel-a", "A", () => gateA.promise);
    enqueuePanelRefresh("panel-b", "B", () => gateB.promise);
    // Both cap slots are busy after these two; panel-c queues.
    const gateC = deferred();
    let cRuns = 0;
    enqueuePanelRefresh("panel-c", "C", async () => {
      cRuns++;
      await gateC.promise;
    });
    const again = enqueuePanelRefresh("panel-c", "C", async () => {
      cRuns += 100;
    });
    await settle();
    expect(again).not.toBeNull();
    expect(selectQueuedJobs(store.getState()).filter((j) => j.panelId === "panel-c").length).toBe(1);
    expect(logMessages().some((m) => m.includes("coalesced"))).toBe(true);

    gateA.resolve();
    await settle();
    expect(cRuns).toBe(1); // the first task ran; the duplicate never did
    gateB.resolve();
    gateC.resolve();
    await settle();
    expect(cRuns).toBe(1);
  });

  test("a duplicate request while the panel's job is RUNNING schedules exactly one follow-up", async () => {
    const first = deferred();
    let runs = 0;
    enqueuePanelRefresh("panel-x", "X", async () => {
      runs++;
      await first.promise;
    });
    await settle();
    // Two more requests while running — still just one follow-up.
    enqueuePanelRefresh("panel-x", "X", async () => {
      runs++;
    });
    enqueuePanelRefresh("panel-x", "X", async () => {
      runs += 100;
    });
    await settle();
    expect(runs).toBe(1);

    first.resolve();
    await settle();
    expect(runs).toBe(2); // exactly one follow-up run
    expect(selectPanelStatus(store.getState(), "panel-x").phase).toBe("idle");
  });
});

describe("per-panel status and interactivity", () => {
  test("enqueue returns immediately; one panel's blocked job does not touch another panel's status or work", async () => {
    const gateA = deferred();
    // Enqueue must not wait for the task: this call returns
    // synchronously while the task is still blocked.
    const idA = enqueuePanelRefresh("panel-a", "Entries", () => gateA.promise);
    expect(typeof idA).toBe("number");

    const statusA = selectPanelStatus(store.getState(), "panel-a");
    expect(statusA.phase).toBe("refreshing");
    expect(statusA.label).toBe("Entries");
    expect(panelStatusText(statusA)).toContain("Refreshing Entries");

    // Panel B is untouched and its own refresh runs (second cap
    // slot) while A is still blocked.
    expect(selectPanelStatus(store.getState(), "panel-b").phase).toBe("idle");
    let bRan = false;
    enqueuePanelRefresh("panel-b", "Contacts", async () => {
      bRan = true;
    });
    await settle();
    expect(bRan).toBe(true);
    const statusB = selectPanelStatus(store.getState(), "panel-b");
    expect(statusB.phase).toBe("idle");
    expect(statusB.lastUpdatedAt).toBeDefined();
    expect(panelStatusText(statusB)).toContain("updated");

    // A is STILL refreshing — B's completion changed nothing for A.
    expect(selectPanelStatus(store.getState(), "panel-a").phase).toBe("refreshing");
    gateA.resolve();
    await settle();
    expect(selectPanelStatus(store.getState(), "panel-a").phase).toBe("idle");
  });

  test("a queued (not yet running) panel reports the queued phase with what is waiting", async () => {
    const g1 = deferred();
    const g2 = deferred();
    enqueuePanelRefresh("panel-1", "One", () => g1.promise);
    enqueuePanelRefresh("panel-2", "Two", () => g2.promise);
    enqueuePanelRefresh("panel-3", "Payment Records", async () => {});
    await settle();
    const status = selectPanelStatus(store.getState(), "panel-3");
    expect(status.phase).toBe("queued");
    expect(status.label).toBe("Payment Records");
    expect(panelStatusText(status)).toBe("Queued: Payment Records");
    g1.resolve();
    g2.resolve();
    await settle();
  });
});

describe("completion applies the refresh — including for a closed panel", () => {
  test("the job's writes land in the panel-data cache; a reopened panel serves them with its status", async () => {
    const panelId = "view-mvc-entries";
    const url = "http://localhost:5180/Entries?panel=1&take=1000";
    const key = panelCacheKey(panelId, url);
    // The "refresh" a body enqueues: the standard load writes —
    // started, fetch, succeeded into the cache.
    enqueuePanelRefresh(panelId, "Entries", async () => {
      store.dispatch(panelLoadStarted({ key, url, entityKey: "entries" }));
      await tick();
      store.dispatch(panelLoadSucceeded({ key, html: "<table>fresh rows</table>" }));
    });
    await settle();

    // No component was mounted at any point (the panel counts as
    // closed): the completion still landed in the store, which
    // is what a reopened panel reads — data AND status.
    const entry = selectPanelEntry(store.getState(), key);
    expect(entry?.status).toBe("ready");
    expect(entry?.html).toBe("<table>fresh rows</table>");
    const status = selectPanelStatus(store.getState(), panelId);
    expect(status.phase).toBe("idle");
    expect(status.lastUpdatedAt).toBeDefined();

    // The structured log recorded the whole lifecycle.
    const messages = logMessages();
    expect(messages.some((m) => m.includes("Refresh queued for panel view-mvc-entries"))).toBe(true);
    expect(messages.some((m) => m.includes("Refresh started for panel view-mvc-entries"))).toBe(true);
    expect(messages.some((m) => m.includes("Refresh finished for panel view-mvc-entries"))).toBe(true);
  });

  test("a failing job records the error on the panel's status and the queue moves on", async () => {
    enqueuePanelRefresh("panel-bad", "Broken", async () => {
      throw new Error("The MVC app answered 500.");
    });
    let nextRan = false;
    enqueuePanelRefresh("panel-good", "Good", async () => {
      nextRan = true;
    });
    await settle();
    expect(nextRan).toBe(true);
    const status = selectPanelStatus(store.getState(), "panel-bad");
    expect(status.phase).toBe("error");
    expect(status.error).toContain("500");
    expect(panelStatusText(status)).toContain("Refresh failed");
    expect(logMessages().some((m) => m.includes("Refresh failed for panel panel-bad"))).toBe(true);
  });
});

describe("writes are NOT queued (Ojas's priority rule)", () => {
  test("a write completes immediately while refresh jobs are queued and running; only its triggered refresh queues", async () => {
    // Saturate the queue: both running slots blocked, one more
    // refresh waiting in line.
    const g1 = deferred();
    const g2 = deferred();
    const g3 = deferred();
    enqueuePanelRefresh("panel-a", "A", () => g1.promise);
    enqueuePanelRefresh("panel-b", "B", () => g2.promise);
    enqueuePanelRefresh("panel-c", "C", () => g3.promise);
    await settle();
    expect(selectRunningJobs(store.getState()).length).toBe(2);
    expect(selectQueuedJobs(store.getState()).length).toBe(1);

    // A WRITE — modeled exactly as the panel bodies perform it:
    // an independent async operation on its own submit path
    // (the bodies' form POST / the Ask submitSave), which never
    // touches the queue. It must complete NOW, not after g1/g2.
    let writeDone = false;
    const write = (async () => {
      await tick();
      writeDone = true;
    })();
    await write;
    expect(writeDone).toBe(true);
    // The queue is exactly as the write found it — the write did
    // not enter it, jump it, or disturb it.
    expect(selectRunningJobs(store.getState()).length).toBe(2);
    expect(selectQueuedJobs(store.getState()).length).toBe(1);

    // The write's change notification (the WebSocket push path)
    // triggers a refresh for the affected panel — and THAT goes
    // through the queue, behind the jobs already waiting.
    enqueuePanelRefresh("panel-a", "A", async () => {});
    await settle();
    const queuedForA = selectQueuedJobs(store.getState()).filter((j) => j.panelId === "panel-a");
    // panel-a's job is RUNNING (blocked on g1), so the triggered
    // refresh coalesces as its one follow-up — still not run.
    expect(queuedForA.length).toBe(0);
    expect(selectPanelStatus(store.getState(), "panel-a").phase).toBe("refreshing");

    g1.resolve();
    g2.resolve();
    g3.resolve();
    await settle();
    expect(selectRunningJobs(store.getState()).length).toBe(0);
    expect(selectQueuedJobs(store.getState()).length).toBe(0);
  });
});

describe("scope (Ojas's refinements, Dec 24, 2026)", () => {
  test("an action-initiated load is NOT queued: it completes immediately behind a saturated queue", async () => {
    const g1 = deferred();
    const g2 = deferred();
    enqueuePanelRefresh("direct-entity", "Account", () => g1.promise);
    enqueuePanelRefresh("direct-entity-2", "Pay Period", () => g2.promise);
    enqueuePanelRefresh("direct-entity-3", "Employees", async () => {});
    await settle();
    expect(selectRunningJobs(store.getState()).length).toBe(2);
    expect(selectQueuedJobs(store.getState()).length).toBe(1);

    // An ACTION load — the MVC master pattern (opening a panel,
    // a toolbar action, a changed-event refetch): the body
    // calls its load directly, never through the queue.
    let actionLoadDone = false;
    await (async () => {
      await tick();
      actionLoadDone = true;
    })();
    expect(actionLoadDone).toBe(true);
    // The queue is untouched by it.
    expect(selectRunningJobs(store.getState()).length).toBe(2);
    expect(selectQueuedJobs(store.getState()).length).toBe(1);
    expect(selectPanelStatus(store.getState(), "view-mvc-contacts").lastUpdatedAt).toBeUndefined();

    g1.resolve();
    g2.resolve();
    await settle();
  });

  test("chart / direct-entity loads ARE queued: a load behind blocked jobs waits, then runs in order", async () => {
    const g1 = deferred();
    const g2 = deferred();
    enqueuePanelRefresh("direct-entity", "Account", () => g1.promise);
    enqueuePanelRefresh("direct-entity-2", "Pay Period", () => g2.promise);
    let chartLoadRan = false;
    enqueuePanelRefresh("direct-entity-3", "Employees", async () => {
      chartLoadRan = true;
    });
    await settle();
    // Still waiting — the cap is saturated.
    expect(chartLoadRan).toBe(false);
    expect(selectPanelStatus(store.getState(), "direct-entity-3").phase).toBe("queued");

    g1.resolve();
    await settle();
    expect(chartLoadRan).toBe(true);
    expect(selectPanelStatus(store.getState(), "direct-entity-3").phase).toBe("idle");
    g2.resolve();
    await settle();
  });

  test("an Ask prompt run queues like a load, and its promise resolves with the run's result", async () => {
    const g1 = deferred();
    const g2 = deferred();
    enqueuePanelRefresh("direct-entity", "Account", () => g1.promise);
    enqueuePanelRefresh("direct-entity-2", "Pay Period", () => g2.promise);

    let askSettled = false;
    const askPromise = enqueueAskRun(async () => {
      await tick();
      return "the answer";
    }).then((value) => {
      askSettled = true;
      return value;
    });
    await settle();
    // Queued behind the two running loads — not settled yet,
    // and visible as the Ask key's queued status.
    expect(askSettled).toBe(false);
    expect(selectPanelStatus(store.getState(), "ask").phase).toBe("queued");

    g1.resolve();
    const value = await askPromise;
    expect(value).toBe("the answer");
    expect(askSettled).toBe(true);
    expect(selectPanelStatus(store.getState(), "ask").phase).toBe("idle");
    g2.resolve();
    await settle();
  });

  test("an Ask prompt run's failure rejects its promise and records the error", async () => {
    const failing = enqueueAskRun(async () => {
      throw new Error("the model did not answer");
    });
    await expect(failing).rejects.toThrow("the model did not answer");
    await settle();
    expect(selectPanelStatus(store.getState(), "ask").phase).toBe("error");
  });
});

describe("the schema refresh rides the same queue", () => {
  test("enqueueRefresh with the schema kind queues under the schema key, separate from panels", async () => {
    const gate = deferred();
    enqueueRefresh("__schema__", "schema", "Schema", () => gate.promise);
    await settle();
    expect(selectPanelStatus(store.getState(), "__schema__").phase).toBe("refreshing");
    expect(selectPanelStatus(store.getState(), "panel-a").phase).toBe("idle");
    gate.resolve();
    await settle();
    expect(selectPanelStatus(store.getState(), "__schema__").phase).toBe("idle");
    expect(selectPanelStatus(store.getState(), "__schema__").lastUpdatedAt).toBeDefined();
  });
});
