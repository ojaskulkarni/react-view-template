// --------------------------------------------- panel events
// The server push channel (Dec 24, 2026): the server pushes a
// lightweight change NOTIFICATION ({ entity, event } in the
// manifest's changedEvent vocabulary, no data) over a native
// WebSocket; the shell publishes it on two buses, and each
// panel family reacts in its own way (the Dec 24, 2026 scope
// rules): MVC masters reload IMMEDIATELY (action loads are
// never queued), while direct entity panels enqueue their
// load THROUGH THE REFRESH QUEUE. These tests cover the shell
// half end to end; the live server half (a real write
// producing a real notification on the socket) is verified
// against the running app in DELIVERY-phase3.md.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { combineReducers, configureStore } from "@reduxjs/toolkit";
import logReducer from "../src/store/logSlice";
import panelDataReducer from "../src/store/panelDataSlice";
import refreshQueueReducer, {
  selectPanelStatus,
  selectRunningJobs,
  type RefreshQueueState,
} from "../src/store/refreshQueueSlice";
import { registerLogDispatch } from "../src/store/log";
import { mvcEntityFor, subscribeMvcChanged } from "../src/panels/mvc-core";
import { enqueuePanelRefresh, registerRefreshQueueHost, resetRefreshQueue } from "../src/panels/refresh-queue";
import { handlePanelEventMessage, panelEventsUrl, parsePanelEventMessage, subscribeSchemaChanged } from "../src/panels/panel-events";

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
let unsubscribe: (() => void) | null = null;

const tick = () => new Promise((r) => setTimeout(r, 0));
async function settle(times = 4) {
  for (let i = 0; i < times; i++) await tick();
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
  unsubscribe?.();
  unsubscribe = null;
  resetRefreshQueue();
});

describe("the push message shape", () => {
  test("parses a well-formed notification; rejects everything else", () => {
    expect(parsePanelEventMessage('{"entity":"entries","event":"entries:changed"}')).toEqual({
      entity: "entries",
      event: "entries:changed",
    });
    expect(parsePanelEventMessage("not json")).toBeNull();
    expect(parsePanelEventMessage('{"entity":"entries"}')).toBeNull();
    expect(parsePanelEventMessage('{"event":"entries:changed"}')).toBeNull();
    expect(parsePanelEventMessage(42)).toBeNull();
    expect(parsePanelEventMessage(null)).toBeNull();
  });

  test("the socket URL derives from the MVC base (http→ws)", () => {
    expect(panelEventsUrl("http://localhost:5180")).toBe("ws://localhost:5180/Panels/Events");
    expect(panelEventsUrl("https://example.test")).toBe("wss://example.test/Panels/Events");
  });
});

describe("a server-side write produces a notification; each panel family reacts in its own way", () => {
  test("the entries notification reloads the subscribed MVC master IMMEDIATELY — action loads are not queued", async () => {
    const entries = mvcEntityFor("entries");
    expect(entries).toBeDefined();

    // A master panel's subscription, exactly as MvcMasterBody
    // wires it after the Dec 24, 2026 scope refinement: on the
    // entity's changed signal the master reloads directly —
    // the refresh queue does not cover MVC action loads.
    let refreshRuns = 0;
    unsubscribe = subscribeMvcChanged(entries!, () => {
      refreshRuns++;
    });

    // The server-side write's notification arrives.
    const applied = handlePanelEventMessage('{"entity":"entries","event":"entries:changed"}');
    expect(applied).toBe(true);
    await settle();

    expect(refreshRuns).toBe(1);
    // Nothing entered the queue for this panel: no job, no
    // queue status change.
    expect(selectRunningJobs(store.getState()).length).toBe(0);
    const status = selectPanelStatus(store.getState(), "view-mvc-entries");
    expect(status.phase).toBe("idle");
    expect(status.lastUpdatedAt).toBeUndefined();
    expect(
      store.getState().log.entries.some((e) => e.message.includes("Panel push: entries:changed received")),
    ).toBe(true);
  });

  test("a schema-entity notification drives a QUEUED refresh for the subscribed direct panel", async () => {
    // The direct entity panel's subscription, as
    // DirectEntityBody wires it: on the schema bus signal for
    // its entity, enqueue its load through the refresh queue.
    let loadRuns = 0;
    unsubscribe = subscribeSchemaChanged("account", () => {
      enqueuePanelRefresh("direct-entity", "Account", async () => {
        loadRuns++;
      });
    });

    const applied = handlePanelEventMessage('{"entity":"account","event":"account:changed"}');
    expect(applied).toBe(true);
    await settle();

    expect(loadRuns).toBe(1);
    const status = selectPanelStatus(store.getState(), "direct-entity");
    expect(status.phase).toBe("idle");
    expect(status.lastUpdatedAt).toBeDefined();
  });

  test("a notification for ANOTHER entity does not refresh this panel", async () => {
    const entries = mvcEntityFor("entries")!;
    let refreshRuns = 0;
    unsubscribe = subscribeMvcChanged(entries, () => {
      refreshRuns++;
    });

    expect(handlePanelEventMessage('{"entity":"paymentRecords","event":"paymentRecords:changed"}')).toBe(true);
    await settle();
    expect(refreshRuns).toBe(0);
    expect(selectPanelStatus(store.getState(), "view-mvc-entries").phase).toBe("idle");
  });

  test("malformed, unknown, and mismatched notifications are ignored — nothing refreshes", async () => {
    const entries = mvcEntityFor("entries")!;
    let refreshRuns = 0;
    unsubscribe = subscribeMvcChanged(entries, () => {
      refreshRuns++;
    });

    expect(handlePanelEventMessage("garbage")).toBe(false);
    expect(handlePanelEventMessage('{"entity":"nope","event":"other:changed"}')).toBe(false);
    expect(handlePanelEventMessage('{"entity":"entries","event":"contacts:changed"}')).toBe(false);
    await settle();
    expect(refreshRuns).toBe(0);
  });
});
