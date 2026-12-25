// -------------------------------------------- single panel mode
// Dec 25, 2026: the Single layout mode (one docked panel at a
// time), the Back button's navigation history, and Close all
// panels — tested at the levels this codebase tests layout at:
//
//   - the ENGINE's pure rules (the single-mode split, the
//     replace rule's close set, the close-docked set, the
//     history helpers) — the same functions the binding calls;
//   - the layout SLICE's transitions (entering Single collapses
//     the envelope and parks the displaced set; leaving
//     restores it merged; Reset clears the detour + history);
//   - a FAKE BINDING that implements the facade's open/close
//     flow with those same pure helpers (the pattern
//     ask-layout-modes.test.ts established), so launcher-style
//     opens and Ask directives run against the real rules
//     without Dockview;
//   - the Back composition the panel header's Back button
//     performs (slice selector + trim + facade focus/reopen),
//     driven end to end over the slice and the fake. (The
//     button sat in the launcher until 0.7.0 moved it onto
//     the panel; the composition is unchanged.)

import { afterEach, describe, expect, test } from "bun:test";
import {
  PANEL_HISTORY_LIMIT,
  panelAddPlacement,
  panelHistoryAfterBack,
  panelHistoryBackTarget,
  panelIdsForCloseDocked,
  panelIdsToCloseForSingleOpen,
  pushPanelHistory,
  serializeDockviewLayout,
  splitPanelsForSingleMode,
  viewPanelAction,
  type PanelEngineFacade,
  type ViewPanelDescriptor,
} from "../src/panels/engine";
import { facadeRef } from "../src/panels/facade";
import { ASK_PANEL_DESCRIPTOR } from "../src/panels/openers";
import { executeDirective } from "../src/agent/ask-panels";
import { DEFAULT_ASK_SETTINGS } from "../src/agent/ask-core";
import layoutReducer, {
  STARTUP_CONFIG,
  layoutChanged,
  layoutModeChanged,
  layoutReset,
  panelHistoryNavigated,
  panelHistoryPushed,
  registryPanel,
  selectBackTarget,
  selectLayoutMode,
  selectPanels,
  selectParkedPanels,
  type LayoutMode,
  type LayoutState,
} from "../src/store/layoutSlice";

const entries = STARTUP_CONFIG.panels[0]!; // view-mvc-entries (the Entries list)
const ledger = registryPanel("ledger-chart")!;
const expense = registryPanel("expense-chart")!;
const contacts = registryPanel("contacts")!; // view-contacts
const ask = ASK_PANEL_DESCRIPTOR; // view-ask, floating
const usersMaster: ViewPanelDescriptor = {
  id: "view-mvc-users",
  kind: "panel",
  title: "Users",
  panelId: "mvc-master",
  recordKind: "users",
};

const ids = (panels: readonly ViewPanelDescriptor[]): string[] => panels.map((p) => p.id);

// ---------------------------------------------------------- engine

describe("splitPanelsForSingleMode (the collapse)", () => {
  test("keeps the ACTIVE docked panel and parks the rest, in input order", () => {
    const { kept, parked } = splitPanelsForSingleMode([entries, ledger, expense], entries.id);
    expect(ids(kept)).toEqual(["view-mvc-entries"]);
    expect(ids(parked)).toEqual(["view-ledger-chart", "view-expense-chart"]);

    const other = splitPanelsForSingleMode([entries, ledger, expense], expense.id);
    expect(ids(other.kept)).toEqual(["view-expense-chart"]);
    expect(ids(other.parked)).toEqual(["view-mvc-entries", "view-ledger-chart"]);
  });

  test("floating panels are exempt: kept alongside the one docked panel", () => {
    const { kept, parked } = splitPanelsForSingleMode([entries, ask, ledger], ledger.id);
    expect(ids(kept)).toEqual(["view-ask", "view-ledger-chart"]);
    expect(ids(parked)).toEqual(["view-mvc-entries"]);
  });

  test("an active FLOATING panel keeps the first docked panel (Ask never becomes the one panel)", () => {
    const { kept, parked } = splitPanelsForSingleMode([entries, ask], ask.id);
    expect(ids(kept)).toEqual(["view-mvc-entries", "view-ask"]);
    expect(parked).toEqual([]);
  });

  test("no docked panels: the floating set is kept whole, nothing parks", () => {
    const { kept, parked } = splitPanelsForSingleMode([ask], ask.id);
    expect(ids(kept)).toEqual(["view-ask"]);
    expect(parked).toEqual([]);
  });

  test("countFloatingAsDocked (the explicit Dock build): floating panels join the one-panel rule", () => {
    const { kept, parked } = splitPanelsForSingleMode([entries, ask], entries.id, {
      countFloatingAsDocked: true,
    });
    expect(ids(kept)).toEqual(["view-mvc-entries"]);
    expect(ids(parked)).toEqual(["view-ask"]);
  });
});

describe("the replace rule + Close all target sets", () => {
  const open = [
    { id: entries.id, floating: undefined },
    { id: ask.id, floating: true },
    { id: ledger.id, floating: undefined },
  ];

  test("single mode: opening a docked panel closes every OTHER docked panel — never a floating one", () => {
    expect(panelIdsToCloseForSingleOpen(open, contacts, "single")).toEqual([
      "view-mvc-entries",
      "view-ledger-chart",
    ]);
  });

  test("the rule is empty in every other mode, and for a floating descriptor in single", () => {
    for (const mode of ["tabbed", "docked", "stacked", "overlay"] as const) {
      expect(panelIdsToCloseForSingleOpen(open, contacts, mode)).toEqual([]);
    }
    expect(panelIdsToCloseForSingleOpen(open, ask, "single")).toEqual([]);
    // Opening the panel that is itself the open one closes nothing.
    expect(panelIdsToCloseForSingleOpen([{ id: entries.id }], entries, "single")).toEqual([]);
  });

  test("panelAddPlacement: single stacks like a tab (the replace rule already emptied the group)", () => {
    expect(panelAddPlacement("single", "view-a", "view-b")).toEqual({});
  });

  test("panelIdsForCloseDocked: every docked panel, floating exempt, open order", () => {
    expect(panelIdsForCloseDocked(open)).toEqual(["view-mvc-entries", "view-ledger-chart"]);
    expect(panelIdsForCloseDocked([{ id: ask.id, floating: true }])).toEqual([]);
  });
});

describe("the navigation-history helpers", () => {
  test("push records an opening; a re-opening moves the panel to the end; floating never enters", () => {
    let history = pushPanelHistory([], entries);
    history = pushPanelHistory(history, contacts);
    expect(ids(history)).toEqual(["view-mvc-entries", "view-contacts"]);
    history = pushPanelHistory(history, entries);
    expect(ids(history)).toEqual(["view-contacts", "view-mvc-entries"]);
    expect(ids(pushPanelHistory(history, ask))).toEqual(["view-contacts", "view-mvc-entries"]);
  });

  test("the history is capped from the front", () => {
    let history: ViewPanelDescriptor[] = [];
    for (let i = 0; i < PANEL_HISTORY_LIMIT + 5; i++) {
      history = pushPanelHistory(history, {
        id: `view-p${i}`,
        kind: "panel",
        title: `P${i}`,
      });
    }
    expect(history.length).toBe(PANEL_HISTORY_LIMIT);
    expect(history[0]!.id).toBe("view-p5");
    expect(history[history.length - 1]!.id).toBe(`view-p${PANEL_HISTORY_LIMIT + 4}`);
  });

  test("back target: the most recent entry that is NOT the current panel; null when there is none", () => {
    const history = [entries, contacts, ledger];
    expect(panelHistoryBackTarget(history, ledger.id)?.id).toBe("view-contacts");
    expect(panelHistoryBackTarget(history, contacts.id)?.id).toBe("view-ledger-chart");
    expect(panelHistoryBackTarget([entries], entries.id)).toBeNull();
    expect(panelHistoryBackTarget([], entries.id)).toBeNull();
  });

  test("afterBack trims to the target, so the next Back walks further back", () => {
    const history = [entries, contacts, ledger];
    expect(ids(panelHistoryAfterBack(history, contacts.id))).toEqual([
      "view-mvc-entries",
      "view-contacts",
    ]);
    expect(ids(panelHistoryAfterBack(history, "view-not-there"))).toEqual(ids(history));
  });
});

// ----------------------------------------------------------- slice

describe("entering Single collapses the envelope and parks the set", () => {
  test("first load: the default layout collapses to its primary panel (Entries)", () => {
    const state = layoutReducer(undefined, layoutModeChanged("single"));
    expect(selectLayoutMode({ layout: state })).toBe("single");
    expect(ids(selectPanels({ layout: state }))).toEqual(["view-mvc-entries"]);
    expect(ids(selectParkedPanels({ layout: state }) ?? [])).toEqual([
      "view-ledger-chart",
      "view-expense-chart",
    ]);
    expect(state.envelope.activePanelId).toBe("view-mvc-entries");
    // The arrangement is nulled: it rebuilds from the collapsed
    // panels, so the persisted state is consistent at once.
    expect(state.envelope.dockview).toBeNull();
    expect(state.arrangementRequest?.mode).toBe("rebuild");
  });

  test("several open + Ask floating: collapse keeps the ACTIVE docked panel and Ask", () => {
    let state = layoutReducer(
      undefined,
      layoutChanged(serializeDockviewLayout(null, contacts.id, [entries, contacts, ask])),
    );
    state = layoutReducer(state, layoutModeChanged("single"));
    expect(ids(selectPanels({ layout: state }))).toEqual(["view-contacts", "view-ask"]);
    expect(ids(selectParkedPanels({ layout: state }) ?? [])).toEqual(["view-mvc-entries"]);
    expect(state.envelope.activePanelId).toBe("view-contacts");
  });

  test("switching to the already-active mode is still a no-op", () => {
    const single = layoutReducer(undefined, layoutModeChanged("single"));
    expect(layoutReducer(single, layoutModeChanged("single"))).toBe(single);
  });
});

describe("leaving Single restores the parked set (a detour destroys nothing)", () => {
  test("parked panels return, merged with the detour's opens, parked order first", () => {
    // Startup → Single (entries kept; ledger + expense parked).
    let state = layoutReducer(undefined, layoutModeChanged("single"));
    // In Single the user opens Users (the binding syncs the
    // one-panel envelope; the parked set is untouched).
    state = layoutReducer(
      state,
      layoutChanged(serializeDockviewLayout(null, usersMaster.id, [usersMaster, ask])),
    );
    expect(ids(selectParkedPanels({ layout: state }) ?? [])).toEqual([
      "view-ledger-chart",
      "view-expense-chart",
    ]);
    // Back to Docked: parked set + the detour's opens, deduped.
    state = layoutReducer(state, layoutModeChanged("docked"));
    expect(selectLayoutMode({ layout: state })).toBe("docked");
    expect(ids(selectPanels({ layout: state }))).toEqual([
      "view-ledger-chart",
      "view-expense-chart",
      "view-mvc-users",
      "view-ask",
    ]);
    expect(selectParkedPanels({ layout: state })).toBeNull();
    expect(state.envelope.activePanelId).toBe("view-mvc-users");
    expect(state.envelope.dockview).toBeNull();
  });

  test("reopening a PARKED panel during the detour does not duplicate it on the way back", () => {
    let state = layoutReducer(undefined, layoutModeChanged("single"));
    state = layoutReducer(
      state,
      layoutChanged(serializeDockviewLayout(null, expense.id, [expense])),
    );
    state = layoutReducer(state, layoutModeChanged("tabbed"));
    expect(ids(selectPanels({ layout: state }))).toEqual([
      "view-ledger-chart",
      "view-expense-chart",
    ]);
    expect(state.envelope.activePanelId).toBe("view-expense-chart");
  });

  test("Reset ends the detour: startup config back, parked set dropped, history cleared", () => {
    let state = layoutReducer(undefined, layoutModeChanged("single"));
    state = layoutReducer(state, panelHistoryPushed(contacts));
    state = layoutReducer(state, layoutReset());
    expect(selectLayoutMode({ layout: state })).toBe(STARTUP_CONFIG.layoutMode);
    expect(ids(selectPanels({ layout: state }))).toEqual(ids(STARTUP_CONFIG.panels));
    expect(selectParkedPanels({ layout: state })).toBeNull();
    expect(state.panelHistory).toEqual([]);
  });
});

describe("the slice's navigation history + Back target", () => {
  test("pushes accumulate (floating ignored); the target is the previous distinct panel", () => {
    let state = layoutReducer(undefined, panelHistoryPushed(entries));
    state = layoutReducer(state, panelHistoryPushed(ask));
    state = layoutReducer(state, panelHistoryPushed(contacts));
    expect(ids(state.panelHistory)).toEqual(["view-mvc-entries", "view-contacts"]);
    state = layoutReducer(
      state,
      layoutChanged(serializeDockviewLayout(null, contacts.id, [contacts])),
    );
    expect(selectBackTarget({ layout: state })?.id).toBe("view-mvc-entries");
  });

  test("no history — or only the current panel — means no target (the button is disabled)", () => {
    const fresh = layoutReducer(undefined, { type: "@@init" });
    expect(selectBackTarget({ layout: fresh })).toBeNull();
    let state = layoutReducer(undefined, panelHistoryPushed(entries));
    state = layoutReducer(
      state,
      layoutChanged(serializeDockviewLayout(null, entries.id, [entries])),
    );
    expect(selectBackTarget({ layout: state })).toBeNull();
  });

  test("navigating trims the history to the target", () => {
    let state = layoutReducer(undefined, panelHistoryPushed(entries));
    state = layoutReducer(state, panelHistoryPushed(contacts));
    state = layoutReducer(state, panelHistoryPushed(ledger));
    state = layoutReducer(state, panelHistoryNavigated(contacts.id));
    expect(ids(state.panelHistory)).toEqual(["view-mvc-entries", "view-contacts"]);
  });
});

// ---------------------------------------------------- fake binding
// A facade that implements the binding's open/close flow with
// the SAME pure helpers binding.tsx calls (viewPanelAction for
// focus-or-create, panelIdsToCloseForSingleOpen for the
// replace rule, panelIdsForCloseDocked for Close all) — the
// ask-layout-modes pattern, so the behaviors are asserted
// against the real rules without Dockview.

interface FakeBinding {
  facade: PanelEngineFacade;
  openIds: () => string[];
  activeId: () => string | null;
  closedLog: string[];
  focusedLog: string[];
}

function makeFakeBinding(getMode: () => LayoutMode): FakeBinding {
  const open = new Map<string, ViewPanelDescriptor>();
  const closedLog: string[] = [];
  const focusedLog: string[] = [];
  let active: string | null = null;

  const facade = {
    openPanel: (panel: { id: string; title: string }) => {
      const descriptor = panel as ViewPanelDescriptor;
      const decision = viewPanelAction([...open.keys()], descriptor);
      if (decision.action === "focus") {
        focusedLog.push(descriptor.id);
        active = descriptor.id;
        return { action: "focused" as const, panelId: descriptor.id };
      }
      for (const id of panelIdsToCloseForSingleOpen(
        [...open.values()].map((d) => ({ id: d.id, floating: d.floating })),
        descriptor,
        getMode(),
      )) {
        facade.closePanel(id);
      }
      open.set(descriptor.id, descriptor);
      active = descriptor.id;
      return { action: "added" as const, panelId: descriptor.id };
    },
    focusPanel: (panelId: string) => {
      if (!open.has(panelId)) return false;
      focusedLog.push(panelId);
      active = panelId;
      return true;
    },
    closePanel: (panelId: string) => {
      if (!open.delete(panelId)) return false;
      closedLog.push(panelId);
      if (active === panelId) active = [...open.keys()].pop() ?? null;
      return true;
    },
    closeAllPanels: () => [...open.keys()].filter((id) => facade.closePanel(id)),
    closeOtherPanels: (keepPanelId: string) =>
      [...open.keys()].filter((id) => id !== keepPanelId && facade.closePanel(id)),
    closeAllDockedPanels: () =>
      panelIdsForCloseDocked(
        [...open.values()].map((d) => ({ id: d.id, floating: d.floating })),
      ).filter((id) => facade.closePanel(id)),
    activePanelId: () => active,
    cascade: () => undefined,
    serialize: () => serializeDockviewLayout(null, active ?? "", [...open.values()]),
    restore: () => undefined,
  } as unknown as PanelEngineFacade;

  return { facade, openIds: () => [...open.keys()], activeId: () => active, closedLog, focusedLog };
}

describe("opens through the facade in Single mode (launcher-style)", () => {
  test("an open replaces the open docked panel; Ask is exempt in both directions", () => {
    const fake = makeFakeBinding(() => "single");
    expect(fake.facade.openPanel(entries).action).toBe("added");
    expect(fake.openIds()).toEqual(["view-mvc-entries"]);

    // The replace: Contacts opens, Entries closes first.
    expect(fake.facade.openPanel(contacts).action).toBe("added");
    expect(fake.closedLog).toEqual(["view-mvc-entries"]);
    expect(fake.openIds()).toEqual(["view-contacts"]);

    // Re-opening the open panel focuses it — nothing closes.
    expect(fake.facade.openPanel(contacts).action).toBe("focused");
    expect(fake.closedLog).toEqual(["view-mvc-entries"]);

    // Ask floats: opening it closes nothing…
    expect(fake.facade.openPanel(ask).action).toBe("added");
    expect(fake.openIds()).toEqual(["view-contacts", "view-ask"]);
    // …and a panel switch never closes it.
    expect(fake.facade.openPanel(ledger).action).toBe("added");
    expect(fake.closedLog).toEqual(["view-mvc-entries", "view-contacts"]);
    expect(fake.openIds()).toEqual(["view-ask", "view-ledger-chart"]);
  });

  test("Tabbed regression: opens accumulate, nothing is replaced", () => {
    const fake = makeFakeBinding(() => "tabbed");
    fake.facade.openPanel(entries);
    fake.facade.openPanel(contacts);
    expect(fake.openIds()).toEqual(["view-mvc-entries", "view-contacts"]);
    expect(fake.closedLog).toEqual([]);
  });
});

describe("Ask directives in Single mode", () => {
  afterEach(() => {
    facadeRef.current = null;
  });

  test("an Ask open directive replaces the open panel; a create replaces again", async () => {
    const fake = makeFakeBinding(() => "single");
    fake.facade.openPanel({ id: "view-mvc-contacts", kind: "panel", title: "Contacts POC", panelId: "mvc-master", recordKind: "contacts" } as ViewPanelDescriptor);
    facadeRef.current = fake.facade;

    const ctxFor = (openPanels: { panelId: string; title: string; panelKey: string; entityKey: string }[]) => ({
      openPanels,
      role: "admin",
      updatableBy: { users: ["admin"] },
      settings: DEFAULT_ASK_SETTINGS,
      confirmed: false,
    });

    const opened = await executeDirective(
      { verb: "openMaster", entity: "users" },
      ctxFor([{ panelId: "view-mvc-contacts", title: "Contacts POC", panelKey: "mvc-master", entityKey: "contacts" }]),
    );
    expect(opened.ok).toBe(true);
    // The Users master replaced the Contacts master (single).
    expect(fake.openIds()).toEqual(["view-mvc-users"]);
    expect(fake.closedLog).toEqual(["view-mvc-contacts"]);

    const created = await executeDirective(
      { verb: "openCreate", entity: "users" },
      ctxFor([{ panelId: "view-mvc-users", title: "Users", panelKey: "mvc-master", entityKey: "users" }]),
    );
    expect(created.ok).toBe(true);
    expect(fake.openIds()).toEqual(["mvc-edit-users-new"]);
    expect(fake.closedLog).toEqual(["view-mvc-contacts", "view-mvc-users"]);
  });
});

describe("Close all panels (the facade's closeAllDockedPanels)", () => {
  test("Tabbed: every docked panel closes, the floating Ask panel stays open", () => {
    const fake = makeFakeBinding(() => "tabbed");
    fake.facade.openPanel(entries);
    fake.facade.openPanel(ledger);
    fake.facade.openPanel(ask);
    const closed = fake.facade.closeAllDockedPanels();
    expect(closed).toEqual(["view-mvc-entries", "view-ledger-chart"]);
    expect(fake.openIds()).toEqual(["view-ask"]);
  });

  test("Docked: same rule (the mode does not matter to it)", () => {
    const fake = makeFakeBinding(() => "docked");
    fake.facade.openPanel(entries);
    fake.facade.openPanel(contacts);
    fake.facade.openPanel(ask);
    expect(fake.facade.closeAllDockedPanels()).toEqual(["view-mvc-entries", "view-contacts"]);
    expect(fake.openIds()).toEqual(["view-ask"]);
  });

  test("Single: the one docked panel closes, Ask stays", () => {
    const fake = makeFakeBinding(() => "single");
    fake.facade.openPanel(entries);
    fake.facade.openPanel(ask);
    expect(fake.facade.closeAllDockedPanels()).toEqual(["view-mvc-entries"]);
    expect(fake.openIds()).toEqual(["view-ask"]);
  });
});

// ------------------------------------------------------------- Back
// The composition the panel header's Back button performs,
// driven over the real slice + the fake facade: the binding's
// history push on adds, the selector's target, the trim, then
// the facade focus (still open) or reopen (taken away).

describe("Back", () => {
  test("Single: Back after a switch returns to the prior panel (reopening it, replacing the current)", () => {
    const fake = makeFakeBinding(() => "single");
    let state: LayoutState = layoutReducer(undefined, layoutModeChanged("single"));

    // The binding's side of an open: the facade call, then the
    // history push for an ADD (mirrors binding.tsx).
    const openAndRecord = (descriptor: ViewPanelDescriptor) => {
      const result = fake.facade.openPanel(descriptor);
      if (result.action === "added" && !descriptor.floating) {
        state = layoutReducer(state, panelHistoryPushed(descriptor));
      }
      return result;
    };

    openAndRecord(entries);
    openAndRecord(contacts); // single: entries closed, contacts the one panel
    expect(fake.openIds()).toEqual(["view-contacts"]);
    state = layoutReducer(
      state,
      layoutChanged(serializeDockviewLayout(null, contacts.id, [contacts])),
    );

    // The button's target + the click: trim first, then the
    // facade — the target is closed, so this REOPENS it, and
    // the reopen's own history push dedupes against the trim.
    const target = selectBackTarget({ layout: state });
    expect(target?.id).toBe("view-mvc-entries");
    state = layoutReducer(state, panelHistoryNavigated(target!.id));
    openAndRecord(target!);
    expect(fake.openIds()).toEqual(["view-mvc-entries"]);
    expect(fake.activeId()).toBe("view-mvc-entries");
    expect(ids(state.panelHistory)).toEqual(["view-mvc-entries"]);

    // Nowhere further back: with Entries active, no target.
    state = layoutReducer(
      state,
      layoutChanged(serializeDockviewLayout(null, entries.id, [entries])),
    );
    expect(selectBackTarget({ layout: state })).toBeNull();
  });

  test("Tabbed: Back focuses the previous panel when it is still open, and walks back step by step", () => {
    const fake = makeFakeBinding(() => "tabbed");
    let state: LayoutState = layoutReducer(undefined, { type: "@@init" });
    const openAndRecord = (descriptor: ViewPanelDescriptor) => {
      const result = fake.facade.openPanel(descriptor);
      if (result.action === "added" && !descriptor.floating) {
        state = layoutReducer(state, panelHistoryPushed(descriptor));
      }
      return result;
    };
    const syncActive = (activeId: string, panels: ViewPanelDescriptor[]) => {
      state = layoutReducer(state, layoutChanged(serializeDockviewLayout(null, activeId, panels)));
    };

    openAndRecord(usersMaster);
    openAndRecord(contacts);
    // A tab click focuses Contacts' neighbour — a focus is not
    // an opening, so the history is untouched by it.
    fake.facade.focusPanel(usersMaster.id);
    syncActive(usersMaster.id, [usersMaster, contacts]);

    // Back from Users goes to Contacts: still open → a focus,
    // and the history keeps both entries (the trim ends AT
    // the target).
    let target = selectBackTarget({ layout: state });
    expect(target?.id).toBe("view-contacts");
    state = layoutReducer(state, panelHistoryNavigated(target!.id));
    expect(fake.facade.focusPanel(target!.id)).toBe(true);
    expect(ids(state.panelHistory)).toEqual(["view-mvc-users", "view-contacts"]);
    syncActive(contacts.id, [usersMaster, contacts]);

    // Back again walks to Users; a third Back has no target.
    target = selectBackTarget({ layout: state });
    expect(target?.id).toBe("view-mvc-users");
    state = layoutReducer(state, panelHistoryNavigated(target!.id));
    expect(fake.facade.focusPanel(target!.id)).toBe(true);
    expect(ids(state.panelHistory)).toEqual(["view-mvc-users"]);
    syncActive(usersMaster.id, [usersMaster, contacts]);
    expect(selectBackTarget({ layout: state })).toBeNull();
  });

  test("Back with no history: the selector gives no target (the button renders disabled)", () => {
    const state = layoutReducer(undefined, { type: "@@init" });
    expect(selectBackTarget({ layout: state })).toBeNull();
  });
});
