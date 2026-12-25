// Library log + manifest compatibility + diagnostics tests
// (Dec 24, 2026). The must-pass item: an induced failure (a
// manifest fetch that throws) lands a timestamped ERROR entry
// in the library log, and that entry renders in the diagnostics
// text (errors-only view). Also: the ring buffer bound, the
// log's write bridge, the incompatible-version degradation, the
// diagnostics summary, and an Ask directive whose panel method
// throws — plain-words outcome + logged error, never a throw
// into the Ask box.

import { beforeEach, describe, expect, test } from "bun:test";
import logReducer, {
  formatLogText,
  logAppended,
  logCleared,
  MAX_LOG_ENTRIES,
  selectLogEntries,
  type LogState,
} from "../src/store/logSlice";
import { libraryLog } from "../src/store/log";
import { store } from "../src/store/store";
import {
  loadMvcManifest,
  manifestStatusMessage,
  mvcManifestStatus,
  parseMvcManifestWithProblem,
  resetMvcManifest,
} from "../src/panels/mvc-manifest";
import { renderDiagnosticsText, summarizeDiagnostics } from "../src/panels/diagnostics-core";
import { executeDirective, registerPanelHandle } from "../src/agent/ask-panels";
import { DEFAULT_ASK_SETTINGS } from "../src/agent/ask-core";
import { facadeRef } from "../src/panels/facade";
import type { PanelEngineFacade } from "../src/panels/engine";

const at = "2026-12-24T12:00:00.000Z";

describe("log slice", () => {
  test("appends timestamped entries in order", () => {
    let state: LogState = { entries: [], nextSeq: 1 };
    state = logReducer(state, logAppended({ at, kind: "panel", message: "Opened panel x." }));
    state = logReducer(state, logAppended({ at, kind: "error", message: "Boom." }));
    expect(state.entries.map((e) => e.kind)).toEqual(["panel", "error"]);
    expect(state.entries[0]!.seq).toBe(1);
    expect(state.entries[1]!.seq).toBe(2);
    expect(formatLogText(state.entries)).toContain(`[${at}] error Boom.`);
  });

  test("the ring buffer is bounded — oldest entries drop", () => {
    let state: LogState = { entries: [], nextSeq: 1 };
    for (let i = 0; i < MAX_LOG_ENTRIES + 25; i++) {
      state = logReducer(state, logAppended({ at, kind: "panel", message: `entry ${i}` }));
    }
    expect(state.entries.length).toBe(MAX_LOG_ENTRIES);
    expect(state.entries[0]!.message).toBe("entry 25");
    expect(state.entries[state.entries.length - 1]!.message).toBe(`entry ${MAX_LOG_ENTRIES + 24}`);
  });
});

describe("libraryLog bridge + manifest compatibility", () => {
  beforeEach(() => {
    store.dispatch(logCleared());
    resetMvcManifest();
  });

  test("libraryLog writes into the store the host registered", () => {
    libraryLog("panel", "Opened panel log-test-panel.");
    const entries = selectLogEntries(store.getState());
    const hit = entries.find((e) => e.message.includes("log-test-panel"));
    expect(hit).toBeDefined();
    expect(hit!.kind).toBe("panel");
    expect(() => new Date(hit!.at).toISOString()).not.toThrow();
  });

  test("MUST-PASS: a failing manifest fetch lands an error entry that diagnostics renders", async () => {
    const failing = (async () => {
      throw new Error("connection refused (induced)");
    }) as unknown as typeof fetch;
    const loaded = await loadMvcManifest("http://mvc.invalid", failing);
    expect(loaded).toBeNull();
    expect(mvcManifestStatus().state).toBe("fallback");
    expect(manifestStatusMessage(mvcManifestStatus())).toContain("could not be loaded");

    const entries = selectLogEntries(store.getState());
    const errorEntry = entries.find((e) => e.kind === "error" && e.message.includes("Manifest load failed"));
    expect(errorEntry).toBeDefined();
    expect(errorEntry!.message).toContain("connection refused (induced)");

    const summary = summarizeDiagnostics({
      status: mvcManifestStatus(),
      entities: [],
      cacheEntries: {},
      log: entries,
    });
    const errorsOnlyText = renderDiagnosticsText(summary, entries, true);
    expect(errorsOnlyText).toContain("Manifest load failed");
    expect(errorsOnlyText).toContain("errors only");
    // The all-entries view shows it too, and the summary counts it.
    expect(renderDiagnosticsText(summary, entries, false)).toContain("Manifest load failed");
    expect(summary.logErrors).toBeGreaterThanOrEqual(1);
    expect(summary.manifestState).toBe("fallback");
  });

  test("an incompatible manifest version degrades with a named problem, not silence", async () => {
    const future = (async () =>
      new Response(JSON.stringify({ version: 99, entities: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch;
    const loaded = await loadMvcManifest("http://mvc.invalid", future);
    expect(loaded).toBeNull();
    expect(mvcManifestStatus().state).toBe("incompatible");
    expect(manifestStatusMessage(mvcManifestStatus())).toContain("version 99");
    const entries = selectLogEntries(store.getState());
    expect(entries.some((e) => e.kind === "error" && e.message.includes("Manifest incompatible"))).toBe(true);
  });

  test("a good manifest logs its source and entity list", async () => {
    const good = (async () =>
      new Response(
        JSON.stringify({
          version: 1,
          entities: [
            {
              key: "widgets",
              title: "Widgets",
              masterUrl: "/Widgets?panel=1",
              resultsUrl: "/Widgets/Results?panel=1",
              openUrl: "/WidgetsEdit/Open/{id}?panel=1",
              createUrl: "/WidgetsEdit/Create?panel=1",
              searchParam: "q",
              changedEvent: "widgets:changed",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )) as unknown as typeof fetch;
    const loaded = await loadMvcManifest("http://mvc.invalid", good);
    expect(loaded?.entities.map((e) => e.key)).toEqual(["widgets"]);
    expect(mvcManifestStatus().state).toBe("loaded");
    expect(manifestStatusMessage(mvcManifestStatus())).toBeNull();
    const entries = selectLogEntries(store.getState());
    expect(entries.some((e) => e.kind === "manifest" && e.message.includes("widgets"))).toBe(true);
    const summary = summarizeDiagnostics({
      status: mvcManifestStatus(),
      entities: loaded!.entities,
      cacheEntries: {},
      log: entries,
    });
    expect(summary.loadedEntities).toEqual(["widgets"]);
    expect(summary.fallbackOnlyEntities).toEqual([
      "contacts",
      "businesses",
      "users",
      "periods",
      "entries",
      "paymentRecords",
    ]);
  });

  test("parse problems are named (version, field, relations)", () => {
    expect(parseMvcManifestWithProblem({ version: 2, entities: [] }).problem).toContain("version 2");
    expect(parseMvcManifestWithProblem({ version: 1, entities: [{ key: "x" }] }).problem).toContain(
      'field "title"',
    );
    expect(parseMvcManifestWithProblem("nope").problem).toContain("not an object");
  });
});

describe("diagnostics summary", () => {
  test("cache shape and log counts summarize", () => {
    const summary = summarizeDiagnostics({
      status: { state: "loaded", source: "http://x/Panels/Manifest", version: 1 },
      entities: [],
      cacheEntries: {
        a: { status: "ready", html: "x", url: "/a", entityKey: "contacts" },
        b: { status: "loading", html: "", url: "/b", entityKey: "users" },
        c: { status: "error", html: "", url: "/c", entityKey: "users" },
      },
      log: [
        { seq: 1, at, kind: "panel", message: "Opened." },
        { seq: 2, at, kind: "error", message: "Failed." },
      ],
    });
    expect(summary.cacheEntries).toBe(3);
    expect(summary.cacheLoading).toBe(1);
    expect(summary.cacheErrors).toBe(1);
    expect(summary.logErrors).toBe(1);
    const text = renderDiagnosticsText(summary, [], true);
    expect(text).toContain("(no entries)");
  });
});

describe("Ask error surface", () => {
  test("a panel method that throws becomes a plain-words outcome + a logged error", async () => {
    facadeRef.current = {
      openPanel: () => ({ action: "added", panelId: "x" }),
      focusPanel: () => true,
      closePanel: () => true,
      closeAllPanels: () => [],
      closeOtherPanels: () => [],
      activePanelId: () => "view-mvc-users",
      cascade: () => undefined,
      serialize: () => ({}) as never,
      restore: () => undefined,
    } as unknown as PanelEngineFacade;
    const unregister = registerPanelHandle("view-mvc-users", {
      root: () => null,
      refresh: () => {
        throw new Error("refresh exploded (induced)");
      },
    });
    try {
      const outcome = await executeDirective(
        { verb: "refresh", panel: "Users" },
        {
          openPanels: [{ panelId: "view-mvc-users", title: "Users", panelKey: "mvc-master", entityKey: "users" }],
          role: "admin",
          updatableBy: {},
          settings: DEFAULT_ASK_SETTINGS,
          confirmed: false,
        },
      );
      expect(outcome.ok).toBe(false);
      expect(outcome.text).toContain("That didn't work");
      expect(outcome.text).toContain("refresh exploded (induced)");
      const entries = selectLogEntries(store.getState());
      expect(entries.some((e) => e.kind === "error" && e.message.includes("Ask directive refresh failed"))).toBe(
        true,
      );
    } finally {
      unregister();
      facadeRef.current = null;
    }
  });
});
