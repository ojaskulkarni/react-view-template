// ------------------------------------------ shell visibility
// Dec 25, 2026 (PanelHost 0.5.0): the shell VISIBILITY layer —
// Ask / predefined / MVC / direct entity / charts shown or
// hidden, at startup (the host's "Shell" config, served on the
// manifest document) and at runtime (the layout menu's
// checkboxes). Tested at the levels this codebase tests at:
//
//   - the pure rules (shell-visibility.ts): config
//     normalization, category classification, launcher-section
//     filtering, the hide rule's close target sets;
//   - the manifest channel: the additive "shell" member is
//     cached by loadMvcManifest, leniently, and only from a
//     manifest that itself validated;
//   - the layout SLICE: the startup seed applies until the
//     first runtime toggle (visibilityUserSet), toggles persist
//     in the slice, and NEITHER the seed nor a toggle touches
//     the envelope or the arrangement (the no-flicker guard);
//   - the toggle COMPOSITION the launcher performs (dispatch +
//     close the category's open panels through a facade),
//     driven over the slice and a recording fake;
//   - the open-path GATES: the typed openers, the schema
//     openers, and the Ask executor all no-op an open of a
//     hidden category (the executor with a plain-words
//     outcome), and Ask's directives all no-op while Ask
//     itself is hidden.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  SHELL_VISIBILITY_ALL,
  currentShellVisibility,
  filterSectionsByVisibility,
  panelIdsToCloseForHiddenCategory,
  setCurrentShellVisibility,
  shellCategoryOfPanel,
  shellVisibilityFromConfig,
  type ShellVisibility,
} from "../src/panels/shell-visibility";
import {
  BUILTIN_CONTACTS_ENTITY,
  loadMvcManifest,
  mvcManifestShell,
  resetMvcManifest,
} from "../src/panels/mvc-manifest";
import { launcherSections } from "../src/panels/mvc-core";
import { facadeRef } from "../src/panels/facade";
import {
  ASK_PANEL_DESCRIPTOR,
  openAskPanel,
  openMvcEntityEdit,
  openMvcMaster,
  openRegisteredPanel,
} from "../src/panels/openers";
import { openDirectEntity, openSchemaEntity } from "../src/schema/schema-openers";
import { entityByKey, getEntitySchema } from "../src/schema/entity-schema";
import { directEntityDescriptor } from "../src/schema/direct-entity-core";
import { executeDirective } from "../src/agent/ask-panels";
import { DEFAULT_ASK_SETTINGS } from "../src/agent/ask-core";
import layoutReducer, {
  STARTUP_CONFIG,
  registryPanel,
  selectPanels,
  selectShellCategoryVisible,
  selectShellVisibility,
  shellVisibilityChanged,
  shellVisibilitySeeded,
  type LayoutState,
} from "../src/store/layoutSlice";
import type { PanelEngineFacade, ViewPanelDescriptor } from "../src/panels/engine";

const ALL: ShellVisibility = { ...SHELL_VISIBILITY_ALL };
const withOff = (patch: Partial<ShellVisibility>): ShellVisibility => ({ ...ALL, ...patch });

const entries = STARTUP_CONFIG.panels[0]!; // view-mvc-entries (MVC master)
const ledger = registryPanel("ledger-chart")!;
const contactsPanel = registryPanel("contacts")!; // view-contacts (predefined)
const ask = ASK_PANEL_DESCRIPTOR; // view-ask (floating)
const doc = getEntitySchema();
const workflowSteps = entityByKey(doc, "workflowSteps")!; // no mvcEntity → direct
const directPanel = directEntityDescriptor(workflowSteps);
const mvcEdit: ViewPanelDescriptor = {
  id: "mvc-edit-users-5",
  kind: "form",
  title: "Edit User",
  panelId: "mvc-edit",
  recordKind: "users",
  recordId: 5,
};
const recordPanel: ViewPanelDescriptor = {
  id: "record-business-3",
  kind: "record",
  title: "Sunny Day Cafe",
  recordKind: "business",
  recordId: 3,
};

const initLayout = (): LayoutState => layoutReducer(undefined, { type: "@@init" });

// ------------------------------------------------- config shape

describe("shellVisibilityFromConfig (the manifest's shell member)", () => {
  test("absent or unusable config shows everything", () => {
    expect(shellVisibilityFromConfig(undefined)).toEqual(ALL);
    expect(shellVisibilityFromConfig(null)).toEqual(ALL);
    expect(shellVisibilityFromConfig("shell")).toEqual(ALL);
    expect(shellVisibilityFromConfig({})).toEqual(ALL);
  });

  test("an explicit false hides exactly its category", () => {
    expect(shellVisibilityFromConfig({ showMvcPanels: false })).toEqual(withOff({ mvc: false }));
    expect(
      shellVisibilityFromConfig({
        showAsk: false,
        showPredefined: false,
        showMvcPanels: false,
        showDirectEntity: false,
        showCharts: false,
      }),
    ).toEqual({ ask: false, predefined: false, mvc: false, direct: false, charts: false });
  });

  test("only a boolean false hides — strings and other values read as shown", () => {
    expect(shellVisibilityFromConfig({ showAsk: "false", showCharts: 0, showMvcPanels: null })).toEqual(ALL);
  });
});

// --------------------------------------------- manifest channel

describe("the manifest channel (loadMvcManifest caches the shell member)", () => {
  beforeEach(() => resetMvcManifest());
  afterEach(() => resetMvcManifest());

  const fetcherFor = (document: unknown) =>
    (async () => ({ ok: true, status: 200, json: async () => document })) as unknown as typeof fetch;

  test("a manifest with a shell member seeds the normalized visibility", async () => {
    const document = {
      version: 1,
      entities: [BUILTIN_CONTACTS_ENTITY],
      shell: { showMvcPanels: false, showCharts: false },
    };
    const loaded = await loadMvcManifest("http://localhost:5180", fetcherFor(document));
    expect(loaded).not.toBeNull();
    expect(mvcManifestShell()).toEqual(withOff({ mvc: false, charts: false }));
  });

  test("a manifest WITHOUT the member reads as all shown (older servers)", async () => {
    const document = { version: 1, entities: [BUILTIN_CONTACTS_ENTITY] };
    await loadMvcManifest("http://localhost:5180", fetcherFor(document));
    expect(mvcManifestShell()).toEqual(ALL);
  });

  test("an incompatible manifest's shell member is NOT trusted", async () => {
    const document = { version: 2, entities: [], shell: { showAsk: false } };
    const loaded = await loadMvcManifest("http://localhost:5180", fetcherFor(document));
    expect(loaded).toBeNull();
    expect(mvcManifestShell()).toBeNull();
  });

  test("a failed fetch leaves no startup config (the shell shows everything)", async () => {
    const failing = (async () => {
      throw new Error("connection refused");
    }) as unknown as typeof fetch;
    await loadMvcManifest("http://localhost:5180", failing);
    expect(mvcManifestShell()).toBeNull();
  });
});

// ------------------------------------------------ classification

describe("shellCategoryOfPanel (one category per panel)", () => {
  test("the Ask panel is its own category (pins the openers' descriptor literals)", () => {
    expect(shellCategoryOfPanel(ask)).toBe("ask");
    expect(ask.id).toBe("view-ask");
    expect(ask.panelId).toBe("ask");
  });

  test("the chart panels answer to Charts, not Predefined", () => {
    expect(shellCategoryOfPanel(ledger)).toBe("charts");
    expect(shellCategoryOfPanel(registryPanel("expense-chart")!)).toBe("charts");
  });

  test("predefined, MVC, and direct panels follow the panel category", () => {
    expect(shellCategoryOfPanel(contactsPanel)).toBe("predefined");
    expect(shellCategoryOfPanel(registryPanel("er-diagram")!)).toBe("predefined");
    expect(shellCategoryOfPanel(recordPanel)).toBe("predefined");
    expect(shellCategoryOfPanel(entries)).toBe("mvc");
    expect(shellCategoryOfPanel(mvcEdit)).toBe("mvc");
    expect(shellCategoryOfPanel(directPanel)).toBe("direct");
  });
});

// ---------------------------------------------- section filtering

describe("filterSectionsByVisibility (the launcher sections)", () => {
  beforeEach(() => resetMvcManifest());
  afterEach(() => resetMvcManifest());

  test("everything shown: the sections pass through whole", () => {
    const sections = launcherSections();
    const filtered = filterSectionsByVisibility(sections, ALL);
    expect(filtered.certified).toHaveLength(sections.certified.length);
    expect(filtered.dynamic).toHaveLength(sections.dynamic.length);
  });

  test("startup config off: a hidden category is absent from the launcher on first load", () => {
    const sections = launcherSections();
    // MVC off → the dynamic section is gone; certified untouched.
    const noMvc = filterSectionsByVisibility(sections, withOff({ mvc: false }));
    expect(noMvc.dynamic).toEqual([]);
    expect(noMvc.certified).toHaveLength(sections.certified.length);
    // Predefined off → the certified section keeps ONLY the charts.
    const noPredefined = filterSectionsByVisibility(sections, withOff({ predefined: false }));
    expect(noPredefined.certified.map((p) => p.id)).toEqual(["view-ledger-chart", "view-expense-chart"]);
    expect(noPredefined.dynamic).toHaveLength(sections.dynamic.length);
    // Charts off → the certified section loses exactly the two charts.
    const noCharts = filterSectionsByVisibility(sections, withOff({ charts: false }));
    expect(noCharts.certified).toHaveLength(sections.certified.length - 2);
    expect(noCharts.certified.some((p) => p.id === "view-ledger-chart")).toBe(false);
    // Ask off → no launcher section changes (Ask has no section).
    const noAsk = filterSectionsByVisibility(sections, withOff({ ask: false }));
    expect(noAsk.certified).toHaveLength(sections.certified.length);
    expect(noAsk.dynamic).toHaveLength(sections.dynamic.length);
  });
});

// ------------------------------------------------------ the slice

describe("the layout slice (seed, toggle, persistence shape)", () => {
  test("initial state: everything shown, not user-set", () => {
    const s = initLayout();
    expect(selectShellVisibility({ layout: s })).toEqual(ALL);
    expect(s.visibilityUserSet).toBe(false);
  });

  test("the startup seed applies while the user has never toggled", () => {
    let s = initLayout();
    s = layoutReducer(s, shellVisibilitySeeded(withOff({ mvc: false })));
    expect(selectShellCategoryVisible({ layout: s }, "mvc")).toBe(false);
    expect(selectShellCategoryVisible({ layout: s }, "ask")).toBe(true);
    // A later seed (a re-read of the config) replaces it whole.
    s = layoutReducer(s, shellVisibilitySeeded(withOff({ charts: false })));
    expect(selectShellCategoryVisible({ layout: s }, "charts")).toBe(false);
    expect(selectShellCategoryVisible({ layout: s }, "mvc")).toBe(true);
    expect(s.visibilityUserSet).toBe(false);
  });

  test("a runtime toggle overrides the startup default and ends the seed's authority", () => {
    let s = initLayout();
    s = layoutReducer(s, shellVisibilitySeeded(withOff({ mvc: false })));
    // The user turns MVC back on at runtime…
    s = layoutReducer(s, shellVisibilityChanged({ category: "mvc", visible: true }));
    expect(selectShellCategoryVisible({ layout: s }, "mvc")).toBe(true);
    expect(s.visibilityUserSet).toBe(true);
    // …and the seed can no longer change ANY category.
    s = layoutReducer(s, shellVisibilitySeeded(withOff({ predefined: false, mvc: false })));
    expect(selectShellCategoryVisible({ layout: s }, "predefined")).toBe(true);
    expect(selectShellCategoryVisible({ layout: s }, "mvc")).toBe(true);
  });

  test("NO FLICKER: neither the seed nor a toggle touches the envelope or the arrangement", () => {
    let s = initLayout();
    const envelope = s.envelope;
    const request = s.arrangementRequest;
    s = layoutReducer(s, shellVisibilitySeeded(withOff({ mvc: false })));
    expect(s.envelope).toBe(envelope);
    expect(s.arrangementRequest).toBe(request);
    s = layoutReducer(s, shellVisibilityChanged({ category: "charts", visible: false }));
    expect(s.envelope).toBe(envelope);
    expect(s.arrangementRequest).toBe(request);
    expect(selectPanels({ layout: s })).toHaveLength(3);
  });
});

// --------------------------------------------------- close targets

describe("panelIdsToCloseForHiddenCategory (the hide rule's close set)", () => {
  const open = [entries, ledger, contactsPanel, ask, directPanel, mvcEdit];

  test("each category names exactly its own open panels, in open order", () => {
    expect(panelIdsToCloseForHiddenCategory(open, "ask")).toEqual(["view-ask"]);
    expect(panelIdsToCloseForHiddenCategory(open, "charts")).toEqual(["view-ledger-chart"]);
    expect(panelIdsToCloseForHiddenCategory(open, "predefined")).toEqual(["view-contacts"]);
    expect(panelIdsToCloseForHiddenCategory(open, "mvc")).toEqual(["view-mvc-entries", "mvc-edit-users-5"]);
    expect(panelIdsToCloseForHiddenCategory(open, "direct")).toEqual([directPanel.id]);
  });

  test("nothing open in the category: an empty set", () => {
    expect(panelIdsToCloseForHiddenCategory([contactsPanel], "charts")).toEqual([]);
    expect(panelIdsToCloseForHiddenCategory([], "mvc")).toEqual([]);
  });
});

// ------------------------------------------- the toggle composition
// The launcher's handler, composed exactly as Launcher.tsx runs
// it: read the current panels, dispatch the toggle, and on a
// hide close the category's targets through the facade. The
// facade here is a recording fake; the dirty guard is the
// facade's own business (the binding's closePanel), which a
// refusal exercises by returning false.

describe("the launcher toggle composition", () => {
  function recordingFacade(refusals: ReadonlySet<string> = new Set()) {
    const closed: string[] = [];
    const facade = {
      closePanel: (panelId: string) => {
        if (refusals.has(panelId)) return false;
        closed.push(panelId);
        return true;
      },
    } as unknown as PanelEngineFacade;
    return { facade, closed };
  }

  test("hiding Charts closes the open chart panel and nothing else; showing reopens nothing", () => {
    const openPanels = [entries, ledger, contactsPanel, ask];
    const { facade, closed } = recordingFacade();
    let s = initLayout();

    // The hide (the handler's exact steps).
    const next = !selectShellVisibility({ layout: s }).charts;
    s = layoutReducer(s, shellVisibilityChanged({ category: "charts", visible: next }));
    if (!next) {
      for (const id of panelIdsToCloseForHiddenCategory(openPanels, "charts")) facade.closePanel(id);
    }
    expect(closed).toEqual(["view-ledger-chart"]);
    expect(selectShellCategoryVisible({ layout: s }, "charts")).toBe(false);

    // The show: no closes, and the closed panel is NOT reopened
    // (the composition has no open step at all).
    const backOn = !selectShellVisibility({ layout: s }).charts;
    s = layoutReducer(s, shellVisibilityChanged({ category: "charts", visible: backOn }));
    expect(backOn).toBe(true);
    expect(closed).toEqual(["view-ledger-chart"]);
  });

  test("hiding Ask closes the floating Ask panel through the same path", () => {
    const openPanels = [entries, ask];
    const { facade, closed } = recordingFacade();
    for (const id of panelIdsToCloseForHiddenCategory(openPanels, "ask")) facade.closePanel(id);
    expect(closed).toEqual(["view-ask"]);
  });

  test("a dirty-guard refusal is respected: the close returns false and the handler moves on", () => {
    const openPanels = [entries, mvcEdit];
    const { facade, closed } = recordingFacade(new Set(["mvc-edit-users-5"]));
    const results = panelIdsToCloseForHiddenCategory(openPanels, "mvc").map((id) => facade.closePanel(id));
    expect(results).toEqual([true, false]);
    expect(closed).toEqual(["view-mvc-entries"]);
  });
});

// ------------------------------------------------------ open gates

describe("the open-path gates (openers, schema openers)", () => {
  const opened: string[] = [];
  const fakeFacade = {
    openPanel: (panel: { id: string }) => {
      opened.push(panel.id);
      return { action: "added" as const, panelId: panel.id };
    },
    focusPanel: () => true,
    closePanel: () => true,
  } as unknown as PanelEngineFacade;

  beforeEach(() => {
    opened.length = 0;
    facadeRef.current = fakeFacade;
    setCurrentShellVisibility(ALL);
  });
  afterEach(() => {
    facadeRef.current = null;
    setCurrentShellVisibility(ALL);
  });

  test("everything shown: every opener opens (the pre-visibility behavior)", () => {
    openMvcMaster("contacts");
    openRegisteredPanel("contacts");
    openRegisteredPanel("ledger-chart");
    openAskPanel();
    openDirectEntity(workflowSteps);
    expect(opened).toEqual([
      "view-mvc-contacts",
      "view-contacts",
      "view-ledger-chart",
      "view-ask",
      directPanel.id,
    ]);
  });

  test("MVC hidden: masters and edit forms no-op; other categories still open", () => {
    setCurrentShellVisibility(withOff({ mvc: false }));
    openMvcMaster("contacts");
    openMvcEntityEdit("users", 5);
    openSchemaEntity(doc, "contacts"); // an MVC-hosted entity → the MVC path
    expect(opened).toEqual([]);
    openRegisteredPanel("contacts");
    openDirectEntity(workflowSteps);
    expect(opened).toEqual(["view-contacts", directPanel.id]);
  });

  test("Direct Entity hidden: the diagram's open action is disabled at the opener", () => {
    setCurrentShellVisibility(withOff({ direct: false }));
    openDirectEntity(workflowSteps);
    openSchemaEntity(doc, "workflowSteps");
    expect(opened).toEqual([]);
    // The diagram panel itself is predefined — it still opens.
    openRegisteredPanel("er-diagram");
    expect(opened).toEqual(["view-er-diagram"]);
  });

  test("Charts hidden: chart panels no-op, other predefined panels still open", () => {
    setCurrentShellVisibility(withOff({ charts: false }));
    openRegisteredPanel("ledger-chart");
    openRegisteredPanel("expense-chart");
    expect(opened).toEqual([]);
    openRegisteredPanel("contacts");
    expect(opened).toEqual(["view-contacts"]);
  });

  test("Ask hidden: the Ask opener no-ops", () => {
    setCurrentShellVisibility(withOff({ ask: false }));
    openAskPanel();
    expect(opened).toEqual([]);
  });

  test("the mirror's default (nothing synced yet) is everything shown", () => {
    // currentShellVisibility reads ALL until a sync sets it —
    // asserted here after an explicit reset to the default.
    setCurrentShellVisibility({ ...SHELL_VISIBILITY_ALL });
    expect(currentShellVisibility()).toEqual(ALL);
  });
});

// ---------------------------------------------------- Ask executor

describe("the Ask executor's visibility gates", () => {
  const opened: string[] = [];
  const focused: string[] = [];
  const fakeFacade = {
    openPanel: (panel: { id: string }) => {
      opened.push(panel.id);
      return { action: "added" as const, panelId: panel.id };
    },
    focusPanel: (panelId: string) => {
      focused.push(panelId);
      return true;
    },
    closePanel: () => true,
  } as unknown as PanelEngineFacade;

  const ctx = (openPanels: { panelId: string; title: string; panelKey?: string; entityKey?: string }[] = []) => ({
    openPanels,
    role: "admin",
    updatableBy: {},
    settings: DEFAULT_ASK_SETTINGS,
    confirmed: false,
  });

  beforeEach(() => {
    opened.length = 0;
    focused.length = 0;
    facadeRef.current = fakeFacade;
    resetMvcManifest();
    setCurrentShellVisibility(ALL);
  });
  afterEach(() => {
    facadeRef.current = null;
    resetMvcManifest();
    setCurrentShellVisibility(ALL);
  });

  test("everything shown: an open directive opens (regression)", async () => {
    const outcome = await executeDirective({ verb: "openMaster", entity: "contacts" }, ctx());
    expect(outcome.ok).toBe(true);
    expect(opened).toEqual(["view-mvc-contacts"]);
  });

  test("MVC hidden: open directives are no-ops with a plain-words outcome", async () => {
    setCurrentShellVisibility(withOff({ mvc: false }));
    const master = await executeDirective({ verb: "openMaster", entity: "contacts" }, ctx());
    expect(master.ok).toBe(false);
    expect(master.text).toContain("hidden");
    const create = await executeDirective({ verb: "openCreate", entity: "users" }, ctx());
    expect(create.ok).toBe(false);
    expect(opened).toEqual([]);
  });

  test("MVC hidden: the open VERB on a not-open entity is a no-op too", async () => {
    setCurrentShellVisibility(withOff({ mvc: false }));
    const outcome = await executeDirective({ verb: "open", panel: "Contacts POC" }, ctx());
    expect(outcome.ok).toBe(false);
    expect(outcome.text).toContain("hidden");
    expect(opened).toEqual([]);
    expect(focused).toEqual([]);
  });

  test("Ask hidden: every directive is a no-op", async () => {
    setCurrentShellVisibility(withOff({ ask: false }));
    const open = await executeDirective({ verb: "openMaster", entity: "contacts" }, ctx());
    expect(open.ok).toBe(false);
    expect(open.text).toContain("Ask is hidden");
    const focus = await executeDirective(
      { verb: "focus", panel: "Contacts POC" },
      ctx([{ panelId: "view-mvc-contacts", title: "Contacts POC", panelKey: "mvc-master", entityKey: "contacts" }]),
    );
    expect(focus.ok).toBe(false);
    expect(opened).toEqual([]);
    expect(focused).toEqual([]);
  });
});
