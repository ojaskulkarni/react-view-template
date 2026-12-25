// ------------------------------------------- shell visibility
// The shell VISIBILITY layer (Dec 25, 2026, PanelHost 0.5.0):
// which of the shell's five surfaces are SHOWN — Ask, the
// predefined panels, the MVC panels, the direct entity panels,
// and the chart panels. Two control points, one state:
//
//   - STARTUP: the host's "Shell" configuration section
//     (appsettings) sets the INITIAL visibility; the server
//     serves it on the panel manifest document (GET
//     /Panels/Manifest's "shell" member — mvc-manifest.ts
//     caches it) and the launcher seeds it into the layout
//     slice. A category the config does not mention is shown;
//     with no config at all, everything is shown.
//   - RUNTIME: the launcher's layout menu carries one checkbox
//     per category (the Launcher owns the items). A runtime
//     toggle OVERRIDES the startup value, persists with the
//     layout (the layout slice, redux-persist), and from then
//     on the startup seed no longer applies — the same
//     "config until the user changes it" rule STARTUP_CONFIG
//     follows for the layout itself (layoutSlice's
//     visibilityUserSet).
//
// Hide semantics (the Launcher's toggle handler performs them;
// the pure target rules live here): hiding a category removes
// its launcher entries and closes its currently open panels
// through the facade's ONE close path (the dirty guard applies
// exactly as for a manual close). Hiding Ask also removes the
// floating Ask button and makes Ask's open directives no-ops.
// Hiding Direct Entity leaves the Entity Diagram panel itself
// in place — its direct-panel open action is disabled instead.
// Showing a category restores its launcher entries; panels that
// were open are NOT reopened.
//
// NO FLICKER, by construction: a toggle never touches the
// persisted layout envelope or the arrangement — visibility
// lives BESIDE the envelope in the layout slice, and the only
// envelope changes a hide produces are the closes themselves,
// through the normal close path. There is no rebuild, no
// restore, no flash.
//
// This is a VISIBILITY layer only — NOT an authorization
// change: the seeded per-user panel sets (PanelHostAuth) remain
// the authority for what a user may open; visibility only
// decides what the shell shows and offers to open.
//
// The pure rules live here (category classification, section
// filtering, close target sets, config normalization); the
// layout slice holds the state; a module-level MIRROR of the
// current visibility (below) serves the module-level open
// paths (the openers, the schema openers, the Ask executor),
// which have no store handle — the same module-cache idiom as
// user-profile.ts and mvc-manifest.ts. store.ts keeps the
// mirror synced from the slice; tests set it directly.

import { categoryForPanelId } from "../agent/ask-core";
import type { ViewPanelDescriptor } from "./engine";
import type { LauncherSections } from "./mvc-core";

/** The five toggleable shell surfaces. "charts" is its own
 * category even though the chart panels are predefined panels
 * by kind (ask-core's PanelCategory): Ojas's spec gives the
 * two chart panels their own switch, so for VISIBILITY a chart
 * panel answers to the charts toggle alone, not to predefined. */
export type ShellCategory = "ask" | "predefined" | "mvc" | "direct" | "charts";

/** Every category, in the layout menu's display order. */
export const SHELL_CATEGORIES: readonly ShellCategory[] = [
  "ask",
  "predefined",
  "mvc",
  "direct",
  "charts",
];

/** The menu labels for the categories. */
export const SHELL_CATEGORY_LABELS: Record<ShellCategory, string> = {
  ask: "Ask",
  predefined: "Predefined panels",
  mvc: "MVC panels",
  direct: "Direct entity panels",
  charts: "Chart panels",
};

/** The visibility state: one flag per category, true = shown. */
export interface ShellVisibility {
  ask: boolean;
  predefined: boolean;
  mvc: boolean;
  direct: boolean;
  charts: boolean;
}

/** The default: everything shown. Also the state when the host
 * configures nothing (no "Shell" section, no manifest member). */
export const SHELL_VISIBILITY_ALL: ShellVisibility = {
  ask: true,
  predefined: true,
  mvc: true,
  direct: true,
  charts: true,
};

/** Normalize the server's "Shell" configuration shape — the
 * manifest document's "shell" member, whose fields are the
 * appsettings names (ShowAsk, ShowPredefined, ShowMvcPanels,
 * ShowDirectEntity, ShowCharts, served camelCased) — into a
 * ShellVisibility. Lenient by design, like the Ask surface
 * flag's reader: only an explicit boolean false hides; a
 * missing field, a non-boolean value, or a non-object document
 * all read as shown, so a host that configures nothing (or an
 * older manifest without the member) shows everything. */
export function shellVisibilityFromConfig(raw: unknown): ShellVisibility {
  const out: ShellVisibility = { ...SHELL_VISIBILITY_ALL };
  if (!raw || typeof raw !== "object") return out;
  const record = raw as Record<string, unknown>;
  if (record.showAsk === false) out.ask = false;
  if (record.showPredefined === false) out.predefined = false;
  if (record.showMvcPanels === false) out.mvc = false;
  if (record.showDirectEntity === false) out.direct = false;
  if (record.showCharts === false) out.charts = false;
  return out;
}

// ------------------------------------------------- classification

/** The Ask panel's identity (openers.ts's ASK_PANEL_DESCRIPTOR:
 * id "view-ask", panelId "ask"). Literals here — this module
 * cannot import the openers (they import this module); a test
 * pins the two together. */
export const ASK_PANEL_ID = "view-ask";
export const ASK_PANEL_KEY = "ask";

/** The chart panels' panel keys (layoutSlice's PANEL_REGISTRY:
 * the Ledger Chart and the Monthly Expenses chart). */
export const CHART_PANEL_KEYS: readonly string[] = ["ledger-chart", "expense-chart"];
export const CHART_PANEL_IDS: readonly string[] = ["view-ledger-chart", "view-expense-chart"];

/** The ONE visibility category a panel descriptor answers to:
 * the Ask panel → "ask"; a chart panel → "charts" (its own
 * toggle, carved out of predefined); everything else follows
 * ask-core's panel category (predefined / mvc / direct). Every
 * descriptor the shell hosts classifies into exactly one
 * category — record and form panels included (an MVC edit form
 * is "mvc"; a record panel is "predefined"). */
export function shellCategoryOfPanel(
  descriptor: Pick<ViewPanelDescriptor, "id" | "panelId">,
): ShellCategory {
  if (descriptor.id === ASK_PANEL_ID || descriptor.panelId === ASK_PANEL_KEY) return "ask";
  if (
    (descriptor.panelId !== undefined && CHART_PANEL_KEYS.includes(descriptor.panelId)) ||
    CHART_PANEL_IDS.includes(descriptor.id)
  ) {
    return "charts";
  }
  return categoryForPanelId(descriptor.id, descriptor.panelId);
}

/** Whether a category is shown under a visibility state.
 * A missing state or flag reads as shown (Dec 25, 2026) —
 * the same lenient rule shellVisibilityFromConfig applies. */
export function shellCategoryVisible(visibility: ShellVisibility, category: ShellCategory): boolean {
  return visibility?.[category] ?? true;
}

/** Whether a panel is shown (offered / openable) under a
 * visibility state: its one category's flag decides. */
export function panelShownInShell(
  descriptor: Pick<ViewPanelDescriptor, "id" | "panelId">,
  visibility: ShellVisibility,
): boolean {
  return shellCategoryVisible(visibility, shellCategoryOfPanel(descriptor));
}

/** The launcher sections with hidden categories removed: the
 * certified section keeps its shown entries (chart entries
 * answer to the charts toggle, the rest to predefined); the
 * dynamic section is all MVC masters, so it empties whole when
 * MVC is hidden. The Ask panel has no launcher section — its
 * toggle governs the floating button and the panel, not a
 * list. Pure; the input is never mutated. */
export function filterSectionsByVisibility(
  sections: LauncherSections,
  visibility: ShellVisibility,
): LauncherSections {
  return {
    certified: sections.certified.filter((p) => panelShownInShell(p, visibility)),
    dynamic: visibility.mvc ? sections.dynamic : [],
  };
}

/** The launcher's OPEN-PANELS list under a visibility state
 * (Dec 25, 2026, PanelHost 0.6.0): the entries whose panel's
 * category is shown. The sections filter above covers what the
 * launcher OFFERS; this covers what it LISTS as open — a panel
 * can be open while its category is hidden when a saved layout
 * restored it (the "saved layout wins" rule), and a hidden
 * category's panels must not appear in the left list either
 * (hide means hide everywhere). Entries are the engine's
 * open-view entries (panelId + display fields); the descriptor
 * list classifies them. An entry whose descriptor is missing
 * cannot be classified and is KEPT — the lenient rule this
 * module applies everywhere (an unclassifiable entry is not
 * evidence of a hidden category). Pure; inputs never mutated. */
export function filterOpenEntriesByVisibility<T extends { panelId: string }>(
  entries: readonly T[],
  panels: readonly Pick<ViewPanelDescriptor, "id" | "panelId">[],
  visibility: ShellVisibility,
): T[] {
  const byId = new Map(panels.map((p) => [p.id, p]));
  return entries.filter((entry) => {
    const descriptor = byId.get(entry.panelId);
    return descriptor ? panelShownInShell(descriptor, visibility) : true;
  });
}

/** The hide rule's close set: the ids of the OPEN panels that
 * belong to `category`, in open order — the Launcher's toggle
 * handler closes each through the facade's one close path
 * (dirty guard respected). The Ask panel is an ordinary member
 * of its category here: hiding Ask closes it like any panel.
 * Pure; the input is never mutated. */
export function panelIdsToCloseForHiddenCategory(
  openPanels: readonly Pick<ViewPanelDescriptor, "id" | "panelId">[],
  category: ShellCategory,
): string[] {
  return openPanels.filter((p) => shellCategoryOfPanel(p) === category).map((p) => p.id);
}

// -------------------------------------------------------- mirror
// The module-level mirror of the layout slice's visibility, for
// the open paths that have no store handle (the typed openers,
// the schema openers, the Ask executor). store.ts syncs it from
// the slice on every change (and once at startup); before any
// sync — a test that never builds the store, a host that has
// not wired the sync — it reads as everything shown, the
// pre-visibility shell behavior.

let currentVisibility: ShellVisibility = { ...SHELL_VISIBILITY_ALL };

/** The current visibility, as last synced from the layout
 * slice (everything shown until the first sync). */
export function currentShellVisibility(): ShellVisibility {
  return currentVisibility;
}

/** The sync seam (store.ts) and the test hook: set the mirror
 * directly. The slice remains the source of truth — this only
 * mirrors it for the module-level readers. Defensive (Dec 25,
 * 2026): a non-object value (a state that predates the field)
 * reads as the all-shown default, never as a live undefined
 * the readers would throw on. */
export function setCurrentShellVisibility(visibility: ShellVisibility): void {
  currentVisibility =
    visibility && typeof visibility === "object"
      ? { ...SHELL_VISIBILITY_ALL, ...visibility }
      : { ...SHELL_VISIBILITY_ALL };
}
