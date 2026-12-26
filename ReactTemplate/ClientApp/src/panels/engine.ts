// ---------------------------------------------------------- panel engine
// The React View Template's panel engine core, adapted Dec 19, 2026
// from the React Dashboard Template library's Dockview engine core
// (library/src/dockview.ts, library 0.8.6). See ADAPTATION-NOTES.md
// for what was kept, renamed, and removed, and why.
//
// EVERY panel on the surface — list panels, record views, edit
// forms, search panels — is managed by Dockview (MIT, zero runtime
// dependencies of its own), consumed through the `dockview` package.
// There is exactly ONE panel engine and no hand-rolled window
// manager beside it. Dockview is an INTERNAL implementation detail
// of the panel layer:
//
//   - Hosts and integrators keep calling the template's own panel
//     operations (open / focus / close / cascade / serialize /
//     restore — the PanelEngineFacade shape below). No Dockview type
//     appears anywhere in the template's public contract: the facade
//     speaks in panel ids, titles, and plain JSON only, so the
//     engine can be serviced or swapped without a host change.
//   - The deep event handling (pointer / drag, focus, resize,
//     active-panel) is the framework's job. Template behaviors are
//     built on the framework's events — the active panel comes from
//     its active-panel-change event, bring-to-front from its panel
//     identity / focus semantics — never from home-grown listeners.
//   - The renderer is ALWAYS-MOUNTED: hidden / inactive panels never
//     unmount, so a panel's in-progress state survives every switch.
//     This is a deliberate engine configuration, not a default to
//     drift away from (Dockview's default renderer unmounts hidden
//     panels; the integration sets `defaultRenderer: "always"`).
//
// This module is the engine's pure core: the versioned layout
// payload, the panel-identity / reuse rule, the cascade routine over
// floating groups, the panel hierarchy title, and the keyboard rule.
// It imports nothing — the React binding lives in the host UI layer
// that implements the facade over Dockview's API.

/** The pinned engine version. EXACT: bumps land only after the
 * full test suite passes. MIT core only — the commercial
 * dockview-enterprise edition is never a dependency. */
export const DOCKVIEW_VERSION = "8.11.1";
export const DOCKVIEW_PACKAGE = "dockview";

export const PANEL_ENGINE = {
  name: "dockview",
  package: DOCKVIEW_PACKAGE,
  version: DOCKVIEW_VERSION,
  license: "MIT",
  /** The renderer the integration MUST configure: panels stay
   * mounted while hidden, so in-progress state is never lost on
   * a switch. */
  renderer: "always",
  /** The content component name every panel mounts under in the
   * engine — ONE component for the whole template, keyed by
   * panel id. (The dashboard library ran two content components —
   * dashboard panels and form panels; the view template's single
   * panel model needs only this one.) */
  contentComponent: "viewPanel",
} as const;

/** The saved-layout payload version. This template starts its own
 * payload lineage at version 1: the envelope names the engine, the
 * engine's serialized arrangement travels alongside, and the panel
 * descriptors (the content source of truth) ride in the same
 * payload. There are no migrations from the dashboard library's
 * payload versions — a payload of an unknown version resets
 * gracefully, and an unversioned / bare payload reads as
 * "migrated" (the arrangement rebuilds from the panels) — a view
 * never wedges on an old payload. */
export const LAYOUT_PAYLOAD_VERSION = 1;

// ------------------------------------------------------------ facade
// The template's public panel operations. A host UI layer
// implements this over the engine; callers (the panels, the
// launcher, integrators) see only this shape. Panel identity is
// the panel id; a record's panel id is derived by recordPanelId,
// which is what makes the reuse rule (one record, one panel)
// enforceable from every path.

export interface PanelEnginePanel {
  id: string;
  title: string;
}

export interface FloatingGroupGeometry {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PanelEngineFacade {
  /** Open a panel, or focus + refresh the existing one when a panel
   * with this id is already open (never a duplicate). */
  openPanel: (panel: PanelEnginePanel) => { action: "added" | "focused"; panelId: string };
  /** Bring an open panel to the front and make it the active panel. */
  focusPanel: (panelId: string) => boolean;
  /** Close a panel: it leaves the engine's layout; the caller's
   * own record of the panel (visible: false) is the caller's side. */
  closePanel: (panelId: string) => boolean;
  /** Close EVERY open panel: each close goes through closePanel —
   * the same path as a panel's own close control, with the same
   * activity entries and state cleanup — never a bulk removal
   * beside it. Returns the ids that were closed, in open order.
   * The target set is panelIdsForCloseAll. */
  closeAllPanels: () => string[];
  /** Close every open panel EXCEPT keepPanelId, each through
   * closePanel like closeAllPanels. Returns the ids that were
   * closed, in open order. The target set is
   * panelIdsForCloseOthers. */
  closeOtherPanels: (keepPanelId: string) => string[];
  /** Close every open DOCKED panel — every panel whose
   * descriptor is not a floating one — each through closePanel.
   * Floating panels (the Ask panel) are NOT closed: they float
   * over the layout, they are not part of the docked set this
   * clears. Returns the ids that were closed, in open order.
   * The target set is panelIdsForCloseDocked. */
  closeAllDockedPanels: () => string[];
  /** The active panel's id, from the engine's active-panel event. */
  activePanelId: () => string | null;
  /** The most recently active non-floating panel. Floating Ask
   * must not become the placement parent or context target for
   * ordinary panels opened while Ask has focus. */
  lastDockedPanelId?: () => string | null;
  /** Cascade the floating groups: staggered offsets, restored sizes. */
  cascade: () => void;
  /** The engine's arrangement as a versioned envelope (JSON-safe). */
  serialize: () => DockviewLayoutEnvelope;
  /** Restore an arrangement produced by serialize. */
  restore: (envelope: DockviewLayoutEnvelope) => void;
}

// ------------------------------------------------------- view panels
// A view panel: one view — a list, a record, an edit form, a
// search — hosted as a Dockview panel. The template has ONE panel
// model (this descriptor) and ONE content component; where the
// dashboard library split dashboard panels from form panels, the
// view template's panels all carry the fields below and differ
// only by `kind`. A panel is exactly ONE panel with ONE title bar
// (the engine's tab) and ONE set of header controls (the
// framework's header-action slot). Multiple views live as multiple
// panels — as tabs in a group or as separate groups — never as
// nested window chrome.
//
// Panel identity is deterministic (the id builders below), which
// is what makes the reuse rule enforceable from every open path:
// opening a view or record that is already open resolves to the
// same id, so the engine focuses + refreshes the existing panel
// instead of adding a duplicate.

export type ViewPanelKind = "record" | "form" | "settings" | "query" | "tree" | "panel";

export interface ViewPanelDescriptor {
  /** Deterministic panel id — the engine's panel identity. */
  id: string;
  kind: ViewPanelKind;
  title: string;
  /** For record panels: which record the panel shows. */
  recordKind?: string;
  recordId?: number;
  /** For form panels: the declared form (action + entity). */
  form?: { action: "create" | "edit"; entity: string };
  /** For panel-kind panels: the hosted panel's own id. */
  panelId?: string;
  /** For query panels: the search to run on open. */
  query?: { entity: string; text: string; field: string };
  /** For record panels: which sub-view the panel is showing —
   * "layout" (the record's own view, form closed) or "form" (the
   * edit form open). Persisted with the descriptor in the layout
   * envelope, so a panel that was showing its form restores to the
   * form after a reload, not back to the layout. Absent = the
   * panel's landing rule decides, exactly as before this field
   * existed. */
  subView?: "layout" | "form";
  /** Floating panels (Dec 24, 2026): the panel opens as a
   * FLOATING Dockview group over the surface — movable,
   * resizable, maximizable through the framework's floating
   * machinery — regardless of the layout mode, and restores
   * floating from a saved layout. The Ask panel is the first
   * user (the Dashboard Template's floating Ask, ported to a
   * real Dockview panel). Absent/false = the mode's normal
   * placement rules apply. */
  floating?: boolean;
}

/** The panel id for a record's panel — the SAME id recordPanelId
 * produces, so every open path shares one identity space and can
 * never duplicate a panel. */
export function viewPanelIdForRecord(kind: string, id: number): string {
  return recordPanelId(kind, id);
}

/** The panel id for a declared form: one form (entity + action),
 * one panel. */
export function viewPanelIdForForm(entity: string, action: "create" | "edit"): string {
  return `view-${entity}-${action}`;
}

export const VIEW_PANEL_ID_SETTINGS = "view-settings";
export const VIEW_PANEL_ID_QUERY = "view-query";
export const VIEW_PANEL_ID_TREE = "view-tree";

export function viewPanelForRecord(kind: string, id: number, title: string): ViewPanelDescriptor {
  return { id: viewPanelIdForRecord(kind, id), kind: "record", title, recordKind: kind, recordId: id };
}

export function viewPanelForForm(entity: string, action: "create" | "edit", title: string): ViewPanelDescriptor {
  return { id: viewPanelIdForForm(entity, action), kind: "form", title, form: { action, entity } };
}

export function viewPanelForSettings(title = "Settings"): ViewPanelDescriptor {
  return { id: VIEW_PANEL_ID_SETTINGS, kind: "settings", title };
}

export type ViewPanelAction = { action: "focus"; panelId: string } | { action: "add"; panelId: string };

/** Decide what opening a view panel means given the panels
 * currently open (their ids): focus the existing panel, or add a
 * new one. Every open path (launcher, list, breadcrumb, search,
 * the open-panels list) runs through this rule. */
export function viewPanelAction(openPanelIds: readonly string[], descriptor: ViewPanelDescriptor): ViewPanelAction {
  return openPanelIds.includes(descriptor.id) ? { action: "focus", panelId: descriptor.id } : { action: "add", panelId: descriptor.id };
}

/** Where an ADDED panel lands — the binding's placement rule,
 * pure so the tab-view behavior is testable without Dockview:
 * tabbed mode → no position, so the panel stacks as a tab in the
 * ACTIVE group (in the MVC flow, the group of the master panel
 * the user just clicked in); docked mode → its own group right
 * of the active panel; stacked mode → its own group BELOW the
 * active panel (one full-width column — the Dashboard's stacked
 * arrangement); overlay mode → a floating group over the surface
 * (the binding applies the cascade geometry — placement only
 * flags it); single mode → no position either: the mode's
 * one-docked-panel rule (panelIdsToCloseForSingleOpen) has
 * already closed the panel that was open, so the new panel
 * stacks into the emptied group like a tab. Adding with nothing
 * active, or adding the already-active panel itself, carries no
 * position either. Extended Dec 24, 2026 with stacked + overlay;
 * Dec 25, 2026 with single. */
export function panelAddPlacement(
  mode: "tabbed" | "docked" | "stacked" | "overlay" | "single",
  activePanelId: string | null | undefined,
  descriptorId: string,
): {
  position?: { direction: "right" | "below"; referencePanel: string };
  floating?: boolean;
} {
  if (mode === "overlay") return { floating: true };
  if (!activePanelId || activePanelId === descriptorId) return {};
  if (mode === "docked") return { position: { direction: "right", referencePanel: activePanelId } };
  if (mode === "stacked") return { position: { direction: "below", referencePanel: activePanelId } };
  return {};
}

/** Choose the main workspace reference when the active panel is a
 * floating utility such as Ask. Existing docked panels remain the
 * target; the remembered panel wins when it is still present. */
export function resolveDockedPanelReference(
  activePanelId: string | null | undefined,
  panels: readonly { id: string; floating?: boolean }[],
  lastDockedPanelId?: string | null,
): string | null {
  const dockedIds = panels.filter((panel) => !panel.floating).map((panel) => panel.id);
  if (activePanelId && dockedIds.includes(activePanelId)) return activePanelId;
  if (lastDockedPanelId && dockedIds.includes(lastDockedPanelId)) return lastDockedPanelId;
  return dockedIds.at(-1) ?? null;
}

/** De-duplicate a view-panel list by panel id (first wins — the
 * first descriptor is the one already on the desktop). Pure. */
export function dedupeViewPanels(panels: readonly ViewPanelDescriptor[]): ViewPanelDescriptor[] {
  const seen = new Set<string>();
  const out: ViewPanelDescriptor[] = [];
  for (const p of panels) {
    if (!p || typeof p.id !== "string" || !p.id || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
  }
  return out;
}

/** The one title bar rule, stated as data: a view panel renders
 * exactly ONE header — the engine's tab + header-action row. The
 * panel content itself carries no window bar of its own. */
export function viewPanelHeaderCount(_descriptor: ViewPanelDescriptor): 1 {
  return 1;
}

/** Validate + normalize an untrusted view-panel list (from a saved
 * payload): keeps only well-formed descriptors, de-duplicated. */
export function sanitizeViewPanels(raw: unknown): ViewPanelDescriptor[] {
  if (!Array.isArray(raw)) return [];
  const kinds: readonly string[] = ["record", "form", "settings", "query", "tree", "panel"];
  const out: ViewPanelDescriptor[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const d = item as Record<string, unknown>;
    if (typeof d.id !== "string" || !d.id || typeof d.title !== "string" || !kinds.includes(String(d.kind))) continue;
    const desc: ViewPanelDescriptor = { id: d.id, kind: String(d.kind) as ViewPanelKind, title: d.title };
    if (typeof d.recordKind === "string") desc.recordKind = d.recordKind;
    if (typeof d.recordId === "number") desc.recordId = d.recordId;
    if (d.form && typeof d.form === "object") {
      const f = d.form as Record<string, unknown>;
      if ((f.action === "create" || f.action === "edit") && typeof f.entity === "string") desc.form = { action: f.action, entity: f.entity };
    }
    if (typeof d.panelId === "string") desc.panelId = d.panelId;
    if (d.floating === true) desc.floating = true;
    if (d.subView === "layout" || d.subView === "form") desc.subView = d.subView;
    if (d.query && typeof d.query === "object") {
      const q = d.query as Record<string, unknown>;
      if (typeof q.entity === "string") desc.query = { entity: q.entity, text: typeof q.text === "string" ? q.text : "", field: typeof q.field === "string" ? q.field : "" };
    }
    out.push(desc);
  }
  return dedupeViewPanels(out);
}

/** The launcher's "Open panels" list, derived from the view
 * panels: one entry per open record / form panel — clicking an
 * entry focuses that panel (the reuse rule: focus, never a
 * duplicate). Derived from the panel list alone, so the list
 * updates by construction as panels open and close. */
export interface OpenViewPanelEntry {
  panelId: string;
  title: string;
  detail: string;
  active: boolean;
}

export function openViewEntriesFromPanels(panels: readonly ViewPanelDescriptor[], activePanelId: string): OpenViewPanelEntry[] {
  return panels
    .filter((p) => p.kind === "record" || p.kind === "form")
    .map((p) => ({
      panelId: p.id,
      title: p.title,
      detail:
        p.kind === "record" && p.recordKind
          ? `${p.recordKind} record${p.recordId != null ? ` #${p.recordId}` : ""}`
          : p.kind === "form" && p.form
            ? `${p.form.entity} form · ${p.form.action}`
            : "",
      active: p.id === activePanelId,
    }));
}

// ---------------------------------------------------- layout payload

/** The versioned envelope around the engine's serialized layout.
 * `dockview` is the engine's own serialization, treated as opaque
 * JSON by the facade: it is arrangement only (grid + floating
 * groups). `panels` is the content source of truth for the panel
 * descriptors — a missing or stale arrangement is rebuilt from
 * them, never the other way round. */
export interface DockviewLayoutEnvelope {
  version: typeof LAYOUT_PAYLOAD_VERSION;
  engine: "dockview";
  engineVersion: string;
  activePanelId: string;
  dockview: unknown | null;
  /** The view panels open on the desktop: descriptors for the
   * record panels, declared forms, Settings panel, and search
   * views, persisted in the same payload as the arrangement that
   * places them. */
  panels: ViewPanelDescriptor[];
}

export function serializeDockviewLayout(dockview: unknown | null, activePanelId: string, panels: readonly ViewPanelDescriptor[] = []): DockviewLayoutEnvelope {
  return {
    version: LAYOUT_PAYLOAD_VERSION,
    engine: "dockview",
    engineVersion: DOCKVIEW_VERSION,
    activePanelId,
    dockview: dockview ?? null,
    panels: dedupeViewPanels(panels),
  };
}

export interface ParsedDockviewLayout {
  envelope: DockviewLayoutEnvelope;
  /** An unversioned / pre-envelope payload was read: no current
   * arrangement exists yet, so one is built from the panels. */
  migrated: boolean;
  /** The payload was unreadable or of an unknown version: the
   * arrangement resets (empty) instead of wedging the view. */
  reset: boolean;
}

/** Parse a saved engine-layout payload (a stored dockviewLayout
 * string, or an already-parsed value). Never throws. */
export function parseDockviewLayout(raw: string | unknown): ParsedDockviewLayout {
  const empty = serializeDockviewLayout(null, "");
  if (raw == null || raw === "") return { envelope: empty, migrated: false, reset: false };
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return { envelope: empty, migrated: false, reset: true };
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    // A bare array / scalar is a pre-envelope payload shape: migrate.
    return { envelope: empty, migrated: true, reset: false };
  }
  const v = value as { version?: unknown; engine?: unknown; dockview?: unknown; activePanelId?: unknown; panels?: unknown };
  if (v.version === LAYOUT_PAYLOAD_VERSION && v.engine === "dockview") {
    return {
      envelope: {
        version: LAYOUT_PAYLOAD_VERSION,
        engine: "dockview",
        engineVersion: DOCKVIEW_VERSION,
        activePanelId: typeof v.activePanelId === "string" ? v.activePanelId : "",
        dockview: v.dockview ?? null,
        panels: sanitizeViewPanels(v.panels),
      },
      migrated: false,
      reset: false,
    };
  }
  if (v.version == null || v.version === LAYOUT_PAYLOAD_VERSION) {
    // Unversioned payload (or a v1 object without the engine
    // stamp): panels survive (they are stored separately); the
    // arrangement is rebuilt from them.
    return { envelope: empty, migrated: true, reset: false };
  }
  return { envelope: empty, migrated: false, reset: true };
}

/** Parse a saved PANEL-list payload: a bare array (unversioned),
 * or the versioned envelope { v, engine: "dockview", panels }.
 * Returns the panel list plus how it was read, so a caller can
 * tell a migration from a reset. Never throws; unknown shapes read
 * as an empty list + reset. */
export function parsePanelListPayload<T>(raw: string | unknown): { panels: T[]; migrated: boolean; reset: boolean } {
  if (raw == null || raw === "") return { panels: [], migrated: false, reset: false };
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return { panels: [], migrated: false, reset: true };
    }
  }
  if (Array.isArray(value)) return { panels: value as T[], migrated: true, reset: false };
  if (value && typeof value === "object" && Array.isArray((value as { panels?: unknown }).panels)) {
    const v = (value as { v?: unknown }).v;
    if (v === LAYOUT_PAYLOAD_VERSION) return { panels: (value as { panels: T[] }).panels, migrated: false, reset: false };
  }
  return { panels: [], migrated: false, reset: true };
}

export function serializePanelListPayload<T>(panels: T[]): string {
  return JSON.stringify({ v: LAYOUT_PAYLOAD_VERSION, engine: "dockview", panels });
}

// ------------------------------------------------- panel identity
// One record, one panel: every open path (launcher, list, linked
// record, search result, the open-panels list) derives the SAME
// panel id for a record, so opening an already-open record resolves
// to focus + refresh of the existing panel — the engine's panel
// identity / focus semantics do the rest.

export function recordPanelId(kind: string, id: number): string {
  return `record-${kind}-${id}`;
}

export type RecordPanelAction =
  | { action: "focus"; panelId: string }
  | { action: "add"; panelId: string };

/** Decide what opening a record means given the panels currently
 * open (their ids): focus the existing panel, or add a new one. */
export function recordPanelAction(openPanelIds: readonly string[], kind: string, id: number): RecordPanelAction {
  const panelId = recordPanelId(kind, id);
  return openPanelIds.includes(panelId) ? { action: "focus", panelId } : { action: "add", panelId };
}

// ---------------------------------------------------------- cascade
// Cascade is not an engine built-in: it is a positioning routine
// over the floating groups. Each group keeps its restored size
// (width / height are NEVER changed by cascading — restore returns a
// group to exactly the size it had); only its position staggers from
// the origin by the step, wrapping after `wrapAfter` groups so a
// long cascade stays on the desktop.
//
// With a viewport, each cascaded position is additionally CLAMPED
// so the whole group lies inside the visible area: a cascade always
// brings every floating panel fully into view, however far out a
// saved position had drifted (a layout saved on a wider screen, a
// group dragged past the edge). Without a viewport the historical
// slot math applies unchanged.

export interface CascadeOptions {
  originPx: number;
  stepPx: number;
  wrapAfter: number;
  /** The visible area's width, when known: cascaded groups are
   * clamped fully inside it (see the note above). */
  viewportWidth?: number;
  /** The visible area's height, when known. */
  viewportHeight?: number;
}

export const CASCADE_DEFAULTS: CascadeOptions = { originPx: 24, stepPx: 36, wrapAfter: 6 };

export function cascadeFloatingGroups<T extends FloatingGroupGeometry>(groups: readonly T[], options: CascadeOptions = CASCADE_DEFAULTS): T[] {
  return groups.map((g, i) => {
    const slot = i % Math.max(1, options.wrapAfter);
    const placed = { ...g, x: options.originPx + slot * options.stepPx, y: options.originPx + slot * options.stepPx };
    if (options.viewportWidth != null || options.viewportHeight != null) {
      return clampFloatingGeometry(placed, { width: options.viewportWidth ?? 0, height: options.viewportHeight ?? 0 });
    }
    return placed;
  });
}

// ------------------------------------------- floating viewport geometry
// The geometry rules for floating groups against the visible area.
// The engine's own maximize covers GRID groups only — for a
// floating group it is a no-op — so a floating panel's maximize /
// restore is the template's own geometry pair, built on these
// pure rules:
//
//   - maximize: the group fills the whole area exactly
//     (maximizedFloatingGeometry) — its header, and with it the
//     close control, sits at the area's top edge, always reachable.
//   - restore: the group returns to the EXACT geometry it had
//     before maximizing (restoredFloatingGeometry), clamped into
//     view only if the area has shrunk since it was saved.
//   - neither direction ever writes the panel's saved geometry:
//     the pre-maximize geometry is held by the caller for the
//     duration of the maximized state, exactly like the grid
//     engine's maximize keeps its own restore state.

/** A floating group's position + size, without its identity. */
export interface FloatingGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The visible area a floating group lives in. */
export interface FloatingViewport {
  width: number;
  height: number;
}

/** Clamp a floating geometry so the whole group lies inside the
 * viewport: the position moves the minimum amount needed (a group
 * hanging off the right / bottom edge is pulled back; a negative
 * position returns to 0). Sizes are NEVER changed — a group wider
 * or taller than the viewport keeps its size and pins to the
 * origin on that axis (the closest "fully inside" placement there
 * is). A non-positive viewport dimension leaves that axis
 * untouched, so callers without a measured area get the input
 * back unchanged on that axis. Pure. */
export function clampFloatingGeometry<T extends FloatingGeometry>(geometry: T, viewport: FloatingViewport): T {
  const clampAxis = (pos: number, size: number, span: number): number => {
    if (!(span > 0)) return pos;
    return Math.min(Math.max(0, pos), Math.max(0, span - size));
  };
  return {
    ...geometry,
    x: clampAxis(geometry.x, geometry.width, viewport.width),
    y: clampAxis(geometry.y, geometry.height, viewport.height),
  };
}

/** The geometry of a maximized floating group: it fills the whole
 * area — origin 0,0 at the area's full size, so the group's header
 * (and its close control) is at the top of the area, inside the
 * visible area by construction. */
export function maximizedFloatingGeometry(viewport: FloatingViewport): FloatingGeometry {
  return { x: 0, y: 0, width: Math.max(0, viewport.width), height: Math.max(0, viewport.height) };
}

/** The geometry Restore returns a floating group to: the exact
 * position and size it had before maximizing, clamped into the
 * current viewport (a no-op clamp when the area is unchanged, so
 * restore is exact; a real clamp only when the area shrank while
 * the group was maximized). */
export function restoredFloatingGeometry<T extends FloatingGeometry>(saved: T, viewport: FloatingViewport): T {
  return clampFloatingGeometry(saved, viewport);
}

/** The default breathing room (px) fitFloatingGeometry keeps
 * between a fitted floating group and the viewport's edges. */
export const FLOATING_FIT_MARGIN_PX = 12;

/** Fit a floating geometry ENTIRELY inside the viewport (Dec
 * 25, 2026, PanelHost 0.6.0): unlike clampFloatingGeometry —
 * which never changes sizes, so a group wider than the area
 * still overflows — the fit SHRINKS an oversized group to the
 * viewport minus the margin on each side, then places it inside
 * the margin box (a position already inside stays put). This is
 * the placement rule for a floating group the shell opens
 * fresh (the Ask panel, the overlay mode's windows): on a phone
 * the requested 760px-wide window becomes the screen's width
 * less the margins, fully on screen with every control
 * reachable; on a desktop the request is already inside, so
 * the fit is a no-op. A non-positive viewport dimension leaves
 * that axis untouched, the clamp's standing convention, so a
 * caller without a measured area gets the input back unchanged
 * on that axis. Pure. */
export function fitFloatingGeometry<T extends FloatingGeometry>(
  geometry: T,
  viewport: FloatingViewport,
  marginPx: number = FLOATING_FIT_MARGIN_PX,
): T {
  const fitAxis = (pos: number, size: number, span: number): { pos: number; size: number } => {
    if (!(span > 0)) return { pos, size };
    const fittedSize = Math.min(size, Math.max(0, span - marginPx * 2));
    const fittedPos = Math.min(Math.max(marginPx, pos), Math.max(marginPx, span - marginPx - fittedSize));
    return { pos: fittedPos, size: fittedSize };
  };
  const x = fitAxis(geometry.x, geometry.width, viewport.width);
  const y = fitAxis(geometry.y, geometry.height, viewport.height);
  return { ...geometry, x: x.pos, y: y.pos, width: x.size, height: y.size };
}

// ------------------------------------------- desktop-area geometry
// The desktop area: the element the panels live in — the area
// below the app's top bar — MEASURED at runtime (its bounding
// box, e.g. from getBoundingClientRect), never assumed. The rules
// above take a bare width / height and treat the origin as 0,0;
// that is only correct when the desktop area starts at the page
// origin, which a hosted app's chrome (a top bar, a sidebar) makes
// false — geometry computed against the page then places the first
// cascaded panel under the top bar, and a "full" panel starts at
// the page top and ends short of the desktop's bottom by however
// much chrome surrounds it. These rules take the measured area
// itself and work in the SAME (page) coordinate space the box was
// measured in:
//
//   - cascade slots start at the area's own top-left corner plus
//     the origin offset, and clamp fully inside the area box;
//   - maximize fill IS the area box — its top edge is the area's
//     top (below the top bar, header and close control reachable)
//     and its bottom edge is the area's bottom, exactly;
//   - restore returns the exact geometry captured at maximize
//     time, clamped only if the area has since shrunk or moved.
//
// A caller whose engine speaks in area-relative coordinates (the
// engine's floating positions are relative to the desktop element)
// converts at the boundary with desktopSpaceGeometry /
// pageSpaceGeometry, measuring the area fresh at each conversion
// so a moved or scrolled area never skews the round trip.

/** The desktop area's measured bounding box, in page coordinates:
 * the position of the area's top-left corner plus its size. */
export interface DesktopArea {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Clamp a page-space floating geometry so the whole group lies
 * inside the desktop area box: the position moves the minimum
 * amount needed — a group above the area (under the app top bar)
 * is pulled DOWN to the area's top; a group hanging off the right
 * / bottom edge is pulled back to the area's edge. Sizes are NEVER
 * changed — a group wider or taller than the area keeps its size
 * and pins to the area's corner on that axis. A non-positive area
 * dimension leaves that axis untouched. Pure. */
export function clampFloatingGeometryToArea<T extends FloatingGeometry>(geometry: T, area: DesktopArea): T {
  const clampAxis = (pos: number, size: number, start: number, span: number): number => {
    if (!(span > 0)) return pos;
    return Math.min(Math.max(start, pos), Math.max(start, start + span - size));
  };
  return {
    ...geometry,
    x: clampAxis(geometry.x, geometry.width, area.left, area.width),
    y: clampAxis(geometry.y, geometry.height, area.top, area.height),
  };
}

/** Cascade the floating groups within a measured desktop area:
 * positions stagger from the AREA's top-left corner (plus the
 * origin offset) by the step, wrapping as cascadeFloatingGroups
 * does, and every position is clamped so the whole group lies
 * inside the area box — the first panel lands at the top of the
 * desktop area, never above it under the app chrome. Groups and
 * the result are in page coordinates; sizes are never changed.
 * Pure. */
export function cascadeFloatingGroupsInArea<T extends FloatingGroupGeometry>(groups: readonly T[], area: DesktopArea, options: CascadeOptions = CASCADE_DEFAULTS): T[] {
  return groups.map((g, i) => {
    const slot = i % Math.max(1, options.wrapAfter);
    const placed = { ...g, x: area.left + options.originPx + slot * options.stepPx, y: area.top + options.originPx + slot * options.stepPx };
    return clampFloatingGeometryToArea(placed, area);
  });
}

/** The geometry of a maximized floating group against a measured
 * desktop area: the area box itself — the group starts exactly at
 * the area's top-left (below the app top bar, so its header and
 * close control are reachable) and ends exactly at the area's
 * bottom-right, however the surrounding chrome offsets it. */
export function maximizedFloatingGeometryInArea(area: DesktopArea): FloatingGeometry {
  return { x: area.left, y: area.top, width: Math.max(0, area.width), height: Math.max(0, area.height) };
}

/** The geometry Restore returns a floating group to, against a
 * measured desktop area: the exact position and size captured at
 * the moment of maximizing, clamped into the area only if the
 * area has shrunk or moved since (a no-op clamp when the area is
 * unchanged, so restore is exact). Pure. */
export function restoredFloatingGeometryInArea<T extends FloatingGeometry>(saved: T, area: DesktopArea): T {
  return clampFloatingGeometryToArea(saved, area);
}

/** Convert a page-space geometry into desktop-area space (the
 * coordinate space an engine's floating positions use: origin at
 * the area's top-left corner). Size is unchanged. Pure. */
export function desktopSpaceGeometry<T extends FloatingGeometry>(geometry: T, area: DesktopArea): T {
  return { ...geometry, x: geometry.x - area.left, y: geometry.y - area.top };
}

/** Convert a desktop-area-space geometry into page space (the
 * space a measured bounding box uses). Size is unchanged. Pure. */
export function pageSpaceGeometry<T extends FloatingGeometry>(geometry: T, area: DesktopArea): T {
  return { ...geometry, x: geometry.x + area.left, y: geometry.y + area.top };
}

/** The self-correcting maximize step: a maximize attempt requested
 * `requested` (in the engine's own coordinates) and the panel's
 * LIVE overlay then measured `measuredOverlay` in page
 * coordinates — but the target is the desktop `area` box, and on
 * a hosted copy the two can disagree (the element a host measures
 * as "the desktop area" is not always the element the engine
 * positions overlays against: chrome between them shifts the
 * rendered box off the measured one). The correction assumes the
 * engine's mapping is a constant offset + size delta between
 * requested and rendered geometry (true for a positioned overlay
 * in an untransformed layout): shifting the request by the
 * measured error makes the rendered box land exactly on the
 * target. Applied once, from a fresh measurement, it converges by
 * construction — and when the first attempt was already exact,
 * every delta is 0 and the request comes back unchanged. Pure. */
export function correctedFloatingGeometry<T extends FloatingGeometry>(requested: T, measuredOverlay: FloatingGeometry, area: DesktopArea): T {
  return {
    ...requested,
    x: requested.x + (area.left - measuredOverlay.x),
    y: requested.y + (area.top - measuredOverlay.y),
    width: Math.max(0, requested.width + (area.width - measuredOverlay.width)),
    height: Math.max(0, requested.height + (area.height - measuredOverlay.height)),
  };
}

/** The maximize REQUEST for a target desktop-area box, in the
 * engine's own coordinates: the target is the VISIBLE desktop
 * area (the element the user sees as the desktop), while the
 * engine positions overlays against its own shell — and on a
 * hosted copy the shell's box can extend ABOVE the visible area
 * (a maximized panel's top can land above the visible area's top
 * by exactly the shell's overhang, its other edges flush: the fill
 * had targeted the shell box, so a correction compared against
 * the shell saw an exact match and never moved the top edge). The
 * request is therefore the target box converted through the
 * ENGINE area's origin — when the two boxes coincide this is the
 * plain {0, 0, width, height} fill; when the shell sits above
 * the visible area the request starts that far DOWN inside the
 * shell, so the rendered top lands on the visible area's top.
 * Pure. */
export function maximizedRequestGeometry(targetArea: DesktopArea, engineArea: DesktopArea): FloatingGeometry {
  return desktopSpaceGeometry(maximizedFloatingGeometryInArea(targetArea), engineArea);
}

/** Whether a measured overlay box already IS the target area box,
 * every edge within `tolerancePx` — the maximize correction
 * loop's stop condition. The TOP edge is checked exactly like the
 * other three: a panel too high with the other edges flush does
 * NOT match. Pure. */
export function floatingGeometryMatchesArea(measuredOverlay: FloatingGeometry, area: DesktopArea, tolerancePx = 1): boolean {
  return (
    Math.abs(measuredOverlay.x - area.left) <= tolerancePx &&
    Math.abs(measuredOverlay.y - area.top) <= tolerancePx &&
    Math.abs(measuredOverlay.width - area.width) <= tolerancePx &&
    Math.abs(measuredOverlay.height - area.height) <= tolerancePx
  );
}

/** One step of the maximize correction LOOP: null when the live
 * overlay already matches the target area box (stop — nothing
 * moves), otherwise the next request, corrected from the LAST
 * request by the measured error on every edge, top included. The
 * caller re-anchors, re-measures on the next frame, and steps
 * again (bounded): a constant mapping error converges in one
 * step, and a non-linear one (an engine clamp, a title-bar height
 * added to the overlay, a bottom anchor) converges over the
 * following steps instead of leaving the residual on whichever
 * edge a single correction could not move. Pure. */
export function nextMaximizeCorrection<T extends FloatingGeometry>(requested: T, measuredOverlay: FloatingGeometry, targetArea: DesktopArea, tolerancePx = 1): T | null {
  if (floatingGeometryMatchesArea(measuredOverlay, targetArea, tolerancePx)) return null;
  return correctedFloatingGeometry(requested, measuredOverlay, targetArea);
}

// --------------------------------- maximize session + resize
// A floating maximize is a SESSION: the panel's id, the EXACT
// geometry Restore returns it to (captured at the moment of
// maximizing, in desktop-area space), and the desktop area's size
// at capture. A fill computed ONCE from that session's area and
// never re-applied goes stale: closing a sidebar (or resizing the
// window) widens the shell, and the maximized panel keeps its old
// width. The session rules below are what a host drives on
// container resize:
//
//   - `remaximizedRequest` — while the session is live, EVERY
//     container resize re-derives the fill from the CURRENT shell
//     box, so the maximized panel tracks the shell on all four
//     edges (it is `maximizedRequestGeometry` over the fresh
//     boxes: when the shell fills its container, target and
//     engine area are the same box and the request is the plain
//     {0, 0, width, height} fill of the NEW box).
//   - `sessionRestoreGeometry` — Restore is unaffected by any
//     number of resizes: it returns the captured geometry
//     EXACTLY while the area's size is the size at capture, and
//     clamps it into the area only when the area has a DIFFERENT
//     size at restore time (the panel still lands fully inside
//     the desktop it returns to; its size is never changed).
//   - neither direction ever writes the panel's saved geometry:
//     the session is held by the caller for the duration of the
//     maximized state, exactly as before. Pure.

/** One floating-maximize session: which panel is maximized, the
 * exact geometry Restore returns it to (in desktop-area space,
 * captured at maximize time), and the desktop area's size at
 * capture. */
export interface FloatingMaximizeSession {
  panelId: string;
  restore: FloatingGeometry;
  areaWidth: number;
  areaHeight: number;
}

/** Open a maximize session: capture the panel's pre-maximize
 * geometry (desktop-area space) and the area's size at capture. */
export function floatingMaximizeSession(panelId: string, restore: FloatingGeometry, area: FloatingViewport): FloatingMaximizeSession {
  return { panelId, restore: { ...restore }, areaWidth: area.width, areaHeight: area.height };
}

/** The fill request for a live session against the CURRENT
 * boxes: re-derived on every container resize, so a maximized
 * panel tracks the shell box it must fill — a sidebar closing
 * beside it widens the shell and the panel widens with it, on
 * all four edges. Pure. */
export function remaximizedRequest(session: FloatingMaximizeSession, targetArea: DesktopArea, engineArea: DesktopArea): FloatingGeometry {
  void session;
  return maximizedRequestGeometry(targetArea, engineArea);
}

/** Whether the desktop area's size differs from the size the
 * session captured at maximize time — the one condition under
 * which Restore clamps instead of returning the captured
 * geometry unchanged. Pure. */
export function sessionAreaResized(session: FloatingMaximizeSession, area: FloatingViewport): boolean {
  return area.width !== session.areaWidth || area.height !== session.areaHeight;
}

/** The geometry Restore returns the session's panel to, in
 * desktop-area space: the EXACT captured geometry while the area
 * still has its capture size — any resizes in between (each
 * re-applied to the fill by `remaximizedRequest`) leave it
 * untouched — and the captured geometry clamped into the area,
 * via a page-space round trip against the current area, only
 * when the area's size at restore time differs from the capture
 * size. Pure. */
export function sessionRestoreGeometry(session: FloatingMaximizeSession, area: DesktopArea): FloatingGeometry {
  if (!sessionAreaResized(session, area)) return { ...session.restore };
  return desktopSpaceGeometry(restoredFloatingGeometryInArea(pageSpaceGeometry(session.restore, area), area), area);
}

// --------------------------------------------- close all / close others
// The target sets for the bulk closes, as pure functions over the
// open panel ids, in open order. Every entry point — the layout
// menu's "Close all panels", the launcher's "Open panels" Close
// all, a tab's right-click "Close others" / "Close all" — resolves
// its target set here and then closes each id through the facade's
// closePanel, so a bulk close produces exactly the per-panel
// close's activity entries and state cleanup, and the open-panels
// list empties by construction.

/** Close-all's target set: every open panel id, in open order.
 * Returns a fresh array; the input is never mutated. */
export function panelIdsForCloseAll(openPanelIds: readonly string[]): string[] {
  return [...openPanelIds];
}

/** Close-others' target set: every open panel id except the one
 * being kept (the tab the context menu was opened on), in open
 * order. A keep id that is not open keeps nothing — every open
 * panel is a target. Returns a fresh array; the input is never
 * mutated. */
export function panelIdsForCloseOthers(openPanelIds: readonly string[], keepPanelId: string): string[] {
  return openPanelIds.filter((id) => id !== keepPanelId);
}

// --------------------------------- single mode + close docked
// SINGLE mode (Dec 25, 2026): exactly ONE docked panel open at
// a time. The mode's rules are pure functions here, like every
// other layout rule, so the binding and the tests run the same
// code:
//
//   - splitPanelsForSingleMode: the collapse — which panels a
//     single-mode layout keeps (the one docked panel + floating
//     panels) and which it parks (the rest of the docked set,
//     stashed by the layout slice so leaving the mode restores
//     it: a Single detour never destroys the panel set another
//     mode built).
//   - panelIdsToCloseForSingleOpen: the replace rule for an
//     open — in single mode, opening a docked panel first
//     closes every OTHER docked panel (through the facade's
//     one close path, so the dirty guard applies). Floating
//     panels are exempt in both directions: the Ask panel is
//     never closed by a panel switch, and opening it closes
//     nothing.
//   - panelIdsForCloseDocked: Close-all-panels' target set —
//     every docked panel, floating panels (Ask) untouched.

/** Split a panel list for single mode: `kept` is the floating
 * descriptors (exempt from the one-panel rule) plus the ONE
 * docked panel — the active one when it is among the list's
 * docked panels, else the first docked panel — in the input's
 * relative order; `parked` is the docked panels the split set
 * aside, in input order. With `countFloatingAsDocked` (the
 * binding's explicit Dock build, which docks floating
 * descriptors on purpose), floating descriptors take part in
 * the one-panel rule like any other panel. The input is never
 * mutated. */
export function splitPanelsForSingleMode(
  panels: readonly ViewPanelDescriptor[],
  activePanelId: string,
  options?: { countFloatingAsDocked?: boolean },
): { kept: ViewPanelDescriptor[]; parked: ViewPanelDescriptor[] } {
  const exempt = (d: ViewPanelDescriptor): boolean =>
    d.floating === true && options?.countFloatingAsDocked !== true;
  const docked = panels.filter((d) => !exempt(d));
  const chosen = docked.find((d) => d.id === activePanelId) ?? docked[0];
  const kept = panels.filter((d) => exempt(d) || d === chosen);
  const parked = docked.filter((d) => d !== chosen);
  return { kept, parked };
}

/** The replace rule's close set for an open: in single mode,
 * opening `descriptor` first closes every other DOCKED panel
 * currently open (ids in open order). Empty in every other
 * mode, and empty when the descriptor itself floats — a
 * floating panel opens over the docked one and closes nothing.
 * The caller closes each id through the facade's closePanel. */
export function panelIdsToCloseForSingleOpen(
  openPanels: readonly { id: string; floating?: boolean }[],
  descriptor: ViewPanelDescriptor,
  mode: "tabbed" | "docked" | "stacked" | "overlay" | "single",
): string[] {
  if (mode !== "single" || descriptor.floating === true) return [];
  return openPanels.filter((p) => p.floating !== true && p.id !== descriptor.id).map((p) => p.id);
}

/** Close-all-panels' target set: every DOCKED panel id, in
 * open order. Floating panels (the Ask panel) are not the
 * docked layout's to close and never appear here. Returns a
 * fresh array; the input is never mutated. */
export function panelIdsForCloseDocked(openPanels: readonly { id: string; floating?: boolean }[]): string[] {
  return openPanels.filter((p) => p.floating !== true).map((p) => p.id);
}

// --------------------------------------- navigation history
// The Back button's history (Dec 25, 2026): the docked panels
// the user has OPENED, most recent last, as DESCRIPTORS — a
// Back target is usually a panel single mode (or a close) took
// away, so reopening it needs the full descriptor, not just
// the id. The layout slice stores the list (it persists with
// the layout); these are its rules:
//
//   - pushPanelHistory records an opening: a panel already in
//     the history moves to the end (its latest opening is the
//     fact), floating panels never enter, and the list is
//     capped (PANEL_HISTORY_LIMIT) from the front.
//   - panelHistoryBackTarget: where Back goes — the most
//     recent entry that is NOT the current panel (the
//     "previous distinct panel"); null when there is nowhere
//     to go (the button renders disabled).
//   - panelHistoryAfterBack: taking Back trims the history
//     to the target, so the next Back walks one step further
//     back instead of toggling between two panels.

/** The navigation history's cap: enough for a working
 * session's panel hops, small enough to persist with the
 * layout without growing it without bound. */
export const PANEL_HISTORY_LIMIT = 20;

/** Record an opening in the navigation history (see the
 * section note). Returns a fresh array; the input is never
 * mutated. A floating descriptor is not recorded — the result
 * is then a copy of the input. */
export function pushPanelHistory(
  history: readonly ViewPanelDescriptor[],
  descriptor: ViewPanelDescriptor,
  limit: number = PANEL_HISTORY_LIMIT,
): ViewPanelDescriptor[] {
  if (descriptor.floating === true) return [...history];
  const rest = history.filter((d) => d.id !== descriptor.id);
  return [...rest, descriptor].slice(-Math.max(1, limit));
}

/** Where Back goes from `currentPanelId`: the most recent
 * history entry for a DIFFERENT panel, or null when the
 * history holds nothing else (no history, or only the current
 * panel) — the button's disabled state. */
export function panelHistoryBackTarget(
  history: readonly ViewPanelDescriptor[],
  currentPanelId: string,
): ViewPanelDescriptor | null {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i]!.id !== currentPanelId) return history[i]!;
  }
  return null;
}

/** The history after Back to `targetPanelId`: the prefix
 * ending at the target's most recent entry — everything after
 * it goes. A target that is not in the history leaves it
 * unchanged (a copy). */
export function panelHistoryAfterBack(
  history: readonly ViewPanelDescriptor[],
  targetPanelId: string,
): ViewPanelDescriptor[] {
  const index = history.map((d) => d.id).lastIndexOf(targetPanelId);
  return index < 0 ? [...history] : history.slice(0, index + 1);
}

// --------------------------------------------- hierarchy title
// A panel's header can show its hierarchy — entity › record — as
// clickable segments. Dockview titles are flat tab labels, so the
// breadcrumb is the template's own header content, built on the
// panel header: each segment names a level, and clicking a level
// navigates up to / brings forward that level.

export interface HierarchySegment {
  /** "entity" — the level up (the entity's list / panel);
   * "record" — this panel's own record. */
  level: "entity" | "record";
  label: string;
}

export function viewHierarchy(entityLabel: string, recordTitle: string): HierarchySegment[] {
  return [
    { level: "entity", label: entityLabel },
    { level: "record", label: recordTitle },
  ];
}

/** The breadcrumb as it renders in a header: "Entity › Record". */
export function hierarchyTitle(segments: readonly HierarchySegment[]): string {
  return segments.map((s) => s.label).join(" › ");
}

// ------------------------------------------------- front / z-order
// The front rule: a panel that is OPENED — newly added or focused
// through an open path — comes to the FRONT of the floating
// z-order and becomes the active panel; it never opens behind a
// panel that was already there. The z-order is kept as a list of
// panel ids, back to front (the LAST id is the front-most panel):
// opening or focusing a panel moves its id to the end. Restore
// applies the same rule to the saved active panel, so the panel
// that was active when the layout was saved is the front panel
// after a reload. Pure.

export function bringPanelToFront(zOrder: readonly string[], panelId: string): string[] {
  if (!panelId) return [...zOrder];
  return [...zOrder.filter((id) => id !== panelId), panelId];
}

/** The front-most panel in a z-order (the last id), or null when
 * no panel is open. */
export function frontPanelId(zOrder: readonly string[]): string | null {
  return zOrder.length > 0 ? zOrder[zOrder.length - 1]! : null;
}

// --------------------------------------------------------- keyboard
// The keyboard layer rides the engine's focus events: focus order
// is the panels' own order (no roving tabindex), and Escape closes
// the ACTIVE panel. Escape closes it regardless of which field
// inside the panel has focus — focus inside a form input or
// textarea does not swallow it; the only things that take Escape
// first are a host overlay that is open (a menu, a dialog, the
// engine's own context-menu popover, or the host's assistant /
// query overlay — `askOpen`) whose own Escape handling runs
// instead.

export function escapeClosesPanel(args: { overlayOpen: boolean; askOpen: boolean; activePanelId: string | null }): boolean {
  if (args.overlayOpen || args.askOpen) return false;
  return args.activePanelId != null && args.activePanelId !== "";
}

export type PanelSwitchDirection = "next" | "previous";

/** Ctrl+Tab switches panels only outside interactive controls. */
export function panelSwitchShortcutDirection(args: {
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  interactiveTarget: boolean;
}): PanelSwitchDirection | null {
  if (
    args.key !== "Tab" ||
    !args.ctrlKey ||
    args.altKey ||
    args.metaKey ||
    args.interactiveTarget
  ) {
    return null;
  }
  return args.shiftKey ? "previous" : "next";
}

/** Pick the next non-Ask panel in Dockview's open order. Ask is a
 * floating utility and is deliberately excluded from workspace cycling. */
export function nextWorkspacePanelId(
  panelIds: readonly string[],
  activePanelId: string | null,
  direction: PanelSwitchDirection,
): string | null {
  const workspacePanels = panelIds.filter((id) => id !== "view-ask");
  if (workspacePanels.length < 2) return null;
  const activeIndex = workspacePanels.indexOf(activePanelId ?? "");
  const baseIndex = activeIndex < 0
    ? direction === "next" ? -1 : 0
    : activeIndex;
  const offset = direction === "next" ? 1 : -1;
  return workspacePanels[(baseIndex + offset + workspacePanels.length) % workspacePanels.length] ?? null;
}

/** Index to focus for keyboard navigation within the Layout menu.
 * Non-menu keys return null so the browser can handle them. */
export function layoutMenuFocusIndex(key: string, currentIndex: number, itemCount: number): number | null {
  if (itemCount <= 0) return null;
  if (key === "Home") return 0;
  if (key === "End") return itemCount - 1;
  if (key === "ArrowDown") return currentIndex < 0 ? 0 : (currentIndex + 1) % itemCount;
  if (key === "ArrowUp") return currentIndex < 0 ? itemCount - 1 : (currentIndex - 1 + itemCount) % itemCount;
  return null;
}

// ------------------------------------------------- header actions
// The panel header's declared action set, in order. The framework
// provides the chrome (tab, close cross, group maximize/restore);
// the template's own controls render in the framework's
// header-action slot. `own` actions are the template's;
// `framework` actions are driven through the engine's panel API,
// never re-implemented.

export interface PanelHeaderAction {
  action: "back" | "dockLeft" | "dockRight" | "undock" | "editQuery" | "refresh" | "export" | "maximize" | "close";
  label: string;
  providedBy: "library" | "framework";
}

export const PANEL_HEADER_ACTIONS: PanelHeaderAction[] = [
  { action: "back", label: "Back", providedBy: "library" },
  { action: "dockLeft", label: "Dock left", providedBy: "library" },
  { action: "dockRight", label: "Dock right", providedBy: "library" },
  { action: "undock", label: "Undock", providedBy: "library" },
  { action: "editQuery", label: "Edit query", providedBy: "library" },
  { action: "refresh", label: "Refresh", providedBy: "library" },
  { action: "export", label: "Export", providedBy: "library" },
  { action: "maximize", label: "Maximize / restore", providedBy: "framework" },
  { action: "close", label: "Close", providedBy: "framework" },
];

/** Where the header's Back button applies (Dec 25, 2026,
 * 0.7.0 — Ojas's placement rule: "back button will be on
 * panel where applicable, not in layout"). Back is a
 * PANEL-level control: it renders in the header-action slot
 * of a DOCKED panel's group — in EVERY layout mode (tabbed,
 * docked, stacked, overlay, single; the layout mode
 * deliberately does not enter the rule, because the history
 * Back walks is recorded the same way in all of them). The
 * one exclusion is a non-docked location: floating groups
 * (the Ask panel — exempt from the history by construction)
 * and popout windows have no panel-history seat, so they
 * render the framework pair alone. Before 0.7.0 the button
 * was gated to single mode and a second Back sat in the
 * launcher; 0.7.0 leaves exactly one Back, on the panel.
 * Pure: the binding feeds it the active panel's Dockview
 * location type. */
export function panelHeaderBackApplies(locationType: string): boolean {
  return locationType === "grid";
}

export interface PanelHeaderActionAvailability {
  locationType: string;
  isAskPanel: boolean;
  hasDockNeighbor: boolean;
  hasBackTarget: boolean;
  hasQuery: boolean;
  hasRefresh: boolean;
  hasExport: boolean;
}

/** The action row is derived from the active panel body's real
 * registered capabilities; MVC panels do not gain query actions,
 * and Ask remains a separate floating utility. */
export function panelHeaderActionsFor(
  available: PanelHeaderActionAvailability,
): PanelHeaderAction[] {
  return PANEL_HEADER_ACTIONS.filter(({ action }) => {
    if (action === "back") return panelHeaderBackApplies(available.locationType) && available.hasBackTarget;
    if (action === "dockLeft" || action === "dockRight") {
      return !available.isAskPanel && available.hasDockNeighbor;
    }
    if (action === "undock") {
      return !available.isAskPanel && available.locationType === "grid";
    }
    if (action === "editQuery") return available.hasQuery;
    if (action === "refresh") return available.hasRefresh;
    if (action === "export") return available.hasExport;
    return action === "maximize" || action === "close";
  });
}

// ------------------------------------------- hierarchy navigation
// What clicking a hierarchy segment does: the entity level
// navigates UP (the entity opens as its own panel / comes
// forward); the record level brings THIS panel forward (focus,
// never a duplicate).

export type HierarchySegmentAction = "open-entity" | "focus-panel";

export function hierarchySegmentAction(segment: HierarchySegment): HierarchySegmentAction {
  return segment.level === "entity" ? "open-entity" : "focus-panel";
}

// ------------------------------------------------------ focus order
// The panels' focus order is their layout order — visible panels
// only, in the order the layout lists them. The keyboard layer and
// the framework's focus events both ride this order; there is no
// separate tab sequence to maintain.

export function panelFocusOrder(panels: readonly { id: string; visible: boolean }[]): string[] {
  return panels.filter((p) => p.visible).map((p) => p.id);
}

// ------------------------------------------------- docked grid rule
// How the builder places panels in the docked / desktop grid: a
// two-column arrangement filled column-wise. Panel 0 stands alone;
// panel 1 opens the second column (right of panel 0); every later
// panel stacks BELOW the panel two back — in its own column. The
// rule only ever references an earlier panel in the same column,
// so building any number of panels yields exactly two balanced
// columns of top-level groups: no panel ever splits another
// panel's cell sideways, and no group is squeezed into a sliver.

export interface DockedPanelPosition {
  direction: "right" | "below";
  /** Index (into the visible panel list) of the panel to place
   * relative to — always an earlier panel in the same column. */
  referenceIndex: number;
}

export function dockedPanelPosition(index: number): DockedPanelPosition | null {
  if (index <= 0) return null;
  if (index === 1) return { direction: "right", referenceIndex: 0 };
  return { direction: "below", referenceIndex: index - 2 };
}
