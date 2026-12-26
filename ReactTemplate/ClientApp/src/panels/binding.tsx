// -------------------------------------------------------- binding
// The React binding: a DockviewReact host that implements the
// engine's PanelEngineFacade over the dockview 8.11.1 api. This is
// the ONLY module that imports dockview — the engine core stays
// import-free, and every other component talks to the facade
// (open / focus / close / serialize / restore), never to Dockview.
//
// The obligations this file discharges (ADAPTATION-NOTES.md,
// "What the facade still expects a React binding layer to
// provide"), each marked inline where it lands:
//
//   1. DockviewReact with defaultRenderer "always" and ONE content
//      component, registered under PANEL_ENGINE.contentComponent
//      ("viewPanel").
//   2. Add-or-focus on open, decided by the engine's
//      viewPanelAction / recordPanelAction — never a duplicate.
//   3. ONE close path: every close (header button, Escape, bulk
//      closes) goes through facade.closePanel → panel.api.close();
//      bulk closes iterate it over the engine's target sets.
//   4. The active panel comes from the framework's
//      active-panel-change event, never from home-grown listeners.
//   5. serialize / restore wrap api.toJSON() / api.fromJSON() in
//      the engine envelope (serializeDockviewLayout /
//      parseDockviewLayout).
//   6. Header chrome renders capability-aware panel actions in
//      Dockview's header slot. Dock / undock use the framework API;
//      query, refresh, and export use the active body's registered
//      callbacks. The compact overflow keeps mobile headers usable.
//      Back applies to docked panels; Ask remains a separate floating
//      utility with no workspace actions or panel-history Back.
//   7. Desktop-area geometry is MEASURED (the surface element's
//      bounding box, re-measured on resize); a ResizeObserver
//      drives remaximizedRequest while a floating-maximize
//      session is live.
//   8. The Escape rule is the engine's escapeClosesPanel, with
//      `askOpen` left as a host prop (PanelSurfaceProps.askOpen)
//      and `overlayOpen` fed by the host (the launcher menu).
//   9. Persistence is the host's job: this component dispatches
//      every serialized change to the Redux layout slice
//      (redux-persist does the storing); rehydration arrives as
//      the envelope prop on mount.
//
// Floating maximize follows the dashboard library's proven v7
// binding shape, re-derived here in miniature: capture the panel's
// LIVE overlay geometry at maximize time into a session, fill the
// measured area via maximizedRequestGeometry, self-correct with
// nextMaximizeCorrection (bounded), re-apply on resize via
// remaximizedRequest, restore exactly via sessionRestoreGeometry.
// Geometry is applied with api.addFloatingGroup — the framework's
// own call for placing a floating group.

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MutableRefObject,
  type ReactElement,
} from "react";
import {
  DockviewDefaultTab,
  DockviewReact,
  themeLight,
  type DockviewApi,
  type DockviewReadyEvent,
  type IDockviewHeaderActionsProps,
  type IDockviewPanel,
  type IDockviewPanelHeaderProps,
  type SerializedDockview,
} from "dockview-react";
import { createPortal } from "react-dom";
import {
  PANEL_ENGINE,
  bringPanelToFront,
  cascadeFloatingGroupsInArea,
  desktopSpaceGeometry,
  dockedPanelPosition,
  escapeClosesPanel,
  fitFloatingGeometry,
  floatingMaximizeSession,
  maximizedRequestGeometry,
  nextMaximizeCorrection,
  panelIdsForCloseAll,
  panelAddPlacement,
  resolveDockedPanelReference,
  panelIdsForCloseDocked,
  panelIdsForCloseOthers,
  panelHeaderActionsFor,
  panelSwitchShortcutDirection,
  nextWorkspacePanelId,
  panelIdsToCloseForSingleOpen,
  parseDockviewLayout,
  remaximizedRequest,
  restoredFloatingGeometry,
  serializeDockviewLayout,
  sessionRestoreGeometry,
  splitPanelsForSingleMode,
  viewPanelAction,
  type DesktopArea,
  type DockviewLayoutEnvelope,
  type FloatingGeometry,
  type FloatingMaximizeSession,
  type PanelEngineFacade,
  type PanelHeaderAction,
  type ViewPanelDescriptor,
} from "./engine";
import { ViewPanel, type ViewPanelParams } from "./ViewPanel";
import {
  facadeRef as sharedFacadeRef,
  isPanelDirty,
  setPanelDirty,
  subscribePanelDirty,
} from "./facade";
import {
  PANEL_REGISTRY,
  layoutChanged,
  panelHistoryNavigated,
  panelHistoryPushed,
  selectArrangementRequest,
  selectBackTarget,
  selectEffectiveLayoutMode,
  selectEnvelope,
  selectLayoutMode,
  selectPanels,
  type LayoutMode,
} from "../store/layoutSlice";
import { libraryLog } from "../store/log";
import { store, useAppDispatch, useAppSelector } from "../store/store";
import { tabTintClassForPanel } from "../agent/ask-core";
import {
  invokePanelToolbarAction,
  panelHandle,
  subscribePanelHandles,
} from "../agent/ask-panels";

// ------------------------------------------------------------ runtime
// The live binding's shared state, reached by the header-action
// component (which Dockview renders through its own portal, outside
// this component's closure). One panel surface per app, so one
// runtime; PanelSurface installs it on ready and clears it on
// unmount.

interface BindingRuntime {
  facade: PanelEngineFacade;
  /** Toggle maximize for a panel: framework maximize for grid
   * groups, the engine geometry pair for floating groups. */
  toggleMaximize: (panelId: string) => void;
  isMaximized: (panelId: string) => boolean;
  canDockPanel: (panelId: string) => boolean;
  dockPanel: (panelId: string, position: "left" | "right") => boolean;
  undockPanel: (panelId: string) => boolean;
  /** Subscribe to floating-maximize session changes (the header
   * button's label depends on them). Returns the unsubscribe. */
  subscribeMaximize: (listener: () => void) => () => void;
}

let runtime: BindingRuntime | null = null;

// ------------------------------------------------------- header chrome
// PANEL_HEADER_ACTIONS' framework pair, rendered in the framework's
// right header-action slot. Maximize/close are driven through the
// framework via the facade — never re-implemented here.

function PanelHeaderActions(props: IDockviewHeaderActionsProps): ReactElement {
  const [, setTick] = useState(0);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const actionsRootRef = useRef<HTMLDivElement | null>(null);
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);
  const moreButtonRef = useRef<HTMLButtonElement | null>(null);
  const [menuPosition, setMenuPosition] = useState({ top: 8, left: 8, maxHeight: 320 });
  const force = () => setTick((t) => t + 1);
  // Re-render when this group's active panel changes, when a grid
  // group maximizes/un-maximizes, and when a floating-maximize
  // session opens or closes.
  useEffect(() => {
    const disposables: { dispose?: () => void }[] = [];
    try {
      disposables.push(props.group.api.onDidActivePanelChange(() => {
        setActionsOpen(false);
        setActionError(null);
        force();
      }));
    } catch {
      /* event unavailable — the button state refreshes on clicks */
    }
    const api = props.containerApi as unknown as {
      onDidMaximizedGroupChange?: (cb: () => void) => { dispose?: () => void };
    };
    try {
      if (api.onDidMaximizedGroupChange) disposables.push(api.onDidMaximizedGroupChange(() => force()));
    } catch {
      /* optional event — see BINDING-NOTES */
    }
    const unsub = runtime?.subscribeMaximize(force) ?? (() => undefined);
    return () => {
      unsub();
      for (const d of disposables) {
        try {
          d.dispose?.();
        } catch {
          /* already disposed */
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.group, props.containerApi]);

  const activePanel: IDockviewPanel | undefined = props.group.activePanel;
  const panelId = activePanel?.id;
  const rt = runtime;
  const handle = useSyncExternalStore(
    subscribePanelHandles,
    () => panelId ? panelHandle(panelId) ?? null : null,
    () => null,
  );
  const panelDirty = useSyncExternalStore(
    subscribePanelDirty,
    () => panelId ? isPanelDirty(panelId) : false,
    () => false,
  );
  const maximized = panelId && rt ? rt.isMaximized(panelId) : false;
  const backTargetId = useSyncExternalStore(
    (cb) => store.subscribe(cb),
    () => selectBackTarget(store.getState())?.id ?? "",
  );
  const backTarget = backTargetId ? selectBackTarget(store.getState()) : null;
  const locationType = activePanel?.api.location.type ?? "";
  const isAskPanel = panelId === "view-ask";
  const hasDockNeighbor = Boolean(panelId && rt?.canDockPanel(panelId));
  const actions = panelHeaderActionsFor({
    locationType,
    isAskPanel,
    hasDockNeighbor,
    hasBackTarget: Boolean(backTargetId),
    hasQuery: Boolean(handle?.openQuery),
    hasRefresh: Boolean(handle?.refresh),
    hasExport: Boolean(handle?.exportData && handle.exportFormats?.includes("xlsx")),
  });
  const menuActions = actions.filter(
    (action) => action.action !== "back" && action.action !== "maximize" && action.action !== "close",
  );
  const title = activePanel?.title ?? "panel";
  const goBack = () => {
    if (!rt) return;
    // Read the target fresh at click time, then the history
    // composition (unchanged since 0.4.0): trim the history
    // to the target FIRST, focus it when it is still open,
    // reopen it from its stored descriptor when a single-mode
    // switch or a close took it away (the reopen follows the
    // mode's replace rule, like any open).
    const state = store.getState();
    const target = selectBackTarget(state);
    if (!target) return;
    store.dispatch(panelHistoryNavigated(target.id));
    if (selectPanels(state).some((p) => p.id === target.id)) rt.facade.focusPanel(target.id);
    else rt.facade.openPanel(target);
    force();
  };

  useEffect(() => {
    if (!actionsOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !actionsRootRef.current?.contains(event.target) &&
        !actionsMenuRef.current?.contains(event.target)
      ) {
        setActionsOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [actionsOpen]);

  useEffect(() => {
    if (!actionsOpen) return;
    const frame = requestAnimationFrame(() => {
      actionsMenuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    });
    const closeForViewportChange = () => setActionsOpen(false);
    window.addEventListener("resize", closeForViewportChange);
    window.addEventListener("scroll", closeForViewportChange, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", closeForViewportChange);
      window.removeEventListener("scroll", closeForViewportChange, true);
    };
  }, [actionsOpen, panelId]);

  const toggleActionsMenu = () => {
    if (actionsOpen) {
      setActionsOpen(false);
      return;
    }
    const rect = moreButtonRef.current?.getBoundingClientRect();
    if (rect) {
      const menuWidth = 210;
      const maxHeight = Math.max(0, Math.min(360, window.innerHeight - 16));
      const estimatedHeight = Math.min(maxHeight, menuActions.length * 34 + 8);
      const below = rect.bottom + 4;
      const top = below + estimatedHeight <= window.innerHeight - 8
        ? below
        : Math.max(8, rect.top - estimatedHeight - 4);
      const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
      setMenuPosition({ top, left, maxHeight });
    }
    setActionsOpen(true);
  };

  const actionGlyph = (action: PanelHeaderAction["action"]): string => {
    switch (action) {
      case "dockLeft": return "←";
      case "dockRight": return "→";
      case "undock": return "↗";
      case "editQuery": return "⌕";
      case "refresh": return "↻";
      case "export": return "↓";
      default: return "";
    }
  };

  const runPanelAction = async (action: PanelHeaderAction["action"]) => {
    if (!panelId || !rt) return;
    setBusyAction(action);
    setActionError(null);
    try {
      let performed: boolean;
      if (action === "dockLeft" || action === "dockRight") {
        performed = rt.dockPanel(panelId, action === "dockLeft" ? "left" : "right");
      } else if (action === "undock") {
        performed = rt.undockPanel(panelId);
      } else if (action === "editQuery" || action === "refresh" || action === "export") {
        if (action === "refresh" && isPanelDirty(panelId)) {
          throw new Error("Save or cancel the unsaved edit before refreshing.");
        }
        performed = await invokePanelToolbarAction(panelId, action, "xlsx");
      } else {
        performed = false;
      }
      if (!performed) throw new Error("This action is no longer available for the selected panel.");
    } catch (e) {
      const message = e instanceof Error ? e.message : "unknown error";
      libraryLog("error", `Panel ${action} failed for ${panelId}: ${message}.`);
      setActionError(`${action} failed: ${message}`);
    } finally {
      setBusyAction(null);
      setActionsOpen(false);
      requestAnimationFrame(() => moreButtonRef.current?.focus());
    }
  };

  return (
    <div className="rvt-header-actions" ref={actionsRootRef}>
      {actions.some((action) => action.action === "back") && (
        <button
          type="button"
          className="rvt-header-back"
          title={backTarget ? `Back to ${backTarget.title}` : "No panel to go back to"}
          aria-label="Back to the previous panel"
          disabled={!backTargetId || !rt}
          onClick={goBack}
        >
          ←
        </button>
      )}
      {menuActions.length > 0 && (
        <div className="rvt-header-menu">
          <button
            ref={moreButtonRef}
            type="button"
            aria-label={`More actions for ${title}`}
            title={`More actions for ${title}`}
            aria-expanded={actionsOpen}
            aria-controls={`rvt-panel-actions-${panelId}`}
            onClick={toggleActionsMenu}
          >
            ⋯
          </button>
          {actionsOpen && typeof document !== "undefined" && createPortal(
            <div
              ref={actionsMenuRef}
              id={`rvt-panel-actions-${panelId}`}
              className="rvt-header-menu-items"
              role="group"
              aria-label={`Actions for ${title}`}
              style={{ top: menuPosition.top, left: menuPosition.left, maxHeight: `${menuPosition.maxHeight}px` }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  setActionsOpen(false);
                  requestAnimationFrame(() => moreButtonRef.current?.focus());
                }
              }}
            >
              {menuActions.map((action) => {
                const dirtyRefresh = action.action === "refresh" && panelDirty;
                const actionTitle = dirtyRefresh
                  ? "Save or cancel the unsaved edit before refreshing"
                  : action.action === "export"
                    ? "Export all rows matching the active filters to Excel"
                    : action.label;
                return (
                  <button
                    key={action.action}
                    type="button"
                    title={actionTitle}
                    aria-label={`${action.label} ${title}`}
                    disabled={!panelId || !rt || busyAction !== null || dirtyRefresh}
                    onClick={() => void runPanelAction(action.action)}
                  >
                    <span aria-hidden="true">{actionGlyph(action.action)}</span>
                    <span>{action.action === "export" ? "Export to Excel" : action.label}</span>
                  </button>
                );
              })}
            </div>,
            document.body,
          )}
        </div>
      )}
      {actionError && <span className="rvt-header-error" role="alert" title={actionError}>{actionError}</span>}
      <button
        type="button"
        title={maximized ? `Restore ${title}` : `Maximize ${title}`}
        aria-label={maximized ? `Restore ${title}` : `Maximize ${title}`}
        disabled={!panelId || !rt}
        onClick={() => {
          if (panelId && rt) rt.toggleMaximize(panelId);
          force();
        }}
      >
        {maximized ? "❐" : "▢"}
      </button>
      <button
        type="button"
        title={`Close ${title}`}
        aria-label={`Close ${title}`}
        disabled={!panelId || !rt}
        onClick={() => {
          if (panelId && rt) rt.facade.closePanel(panelId);
        }}
      >
        ✕
      </button>
    </div>
  );
}

const PANEL_COMPONENTS = {
  [PANEL_ENGINE.contentComponent]: ViewPanel,
};

// ------------------------------------------------------------ tab tint
// The tab component (Dec 24, 2026): the framework's default tab,
// wrapped so the tab can carry the panel-category TINT (Ojas's
// title-bar coloring, LIGHT shades): predefined panels keep the
// standard title bar; MVC-based panels tint light blue; direct
// entity panels tint light green (ask-core's
// tabTintClassForPanel; shell.css carries the shades). The
// descriptor lookup reads the store singleton through
// useSyncExternalStore — Dockview renders tabs through its own
// portal machinery, and the store is the one channel that
// reaches it regardless of the React tree's shape.

function PanelTab(props: IDockviewPanelHeaderProps): ReactElement {
  const tint = useSyncExternalStore(
    (cb) => store.subscribe(cb),
    () => {
      const descriptor = selectPanels(store.getState()).find((p) => p.id === props.api.id);
      return tabTintClassForPanel(props.api.id, descriptor?.panelId);
    },
  );
  return (
    <div className={tint ? `rvt-tab-tint ${tint}` : "rvt-tab-tint"}>
      <DockviewDefaultTab {...props} />
    </div>
  );
}

// ------------------------------------------------------------ surface

export interface PanelSurfaceProps {
  /** The host's handle on the facade: assigned on ready, cleared
   * on unmount. The launcher (and step-4 panels) open and focus
   * panels through it. */
  engineRef: MutableRefObject<PanelEngineFacade | null>;
  /** A host overlay (the launcher's layout menu, a dialog) is
   * open: it takes Escape first (escapeClosesPanel). */
  overlayOpen?: boolean;
  /** The host's assistant/query overlay slot in the Escape rule —
   * left as a prop for the host to fill, exactly as the engine
   * keeps it a slot. */
  askOpen?: boolean;
}

export function PanelSurface(props: PanelSurfaceProps): ReactElement {
  const dispatch = useAppDispatch();
  const envelope = useAppSelector(selectEnvelope);
  const panels = useAppSelector(selectPanels);
  const arrangementRequest = useAppSelector(selectArrangementRequest);
  // The binding builds and opens panels in the EFFECTIVE mode
  // (tabbed on a mobile viewport, the saved mode otherwise —
  // layoutSlice's effectiveLayoutMode); the saved mode is
  // subscribed alongside it only for the built-mode bookkeeping
  // below (a restored arrangement stands as built in the saved
  // mode). layoutModeRef mirrors the effective mode.
  const layoutMode = useAppSelector(selectEffectiveLayoutMode);
  const savedLayoutMode = useAppSelector(selectLayoutMode);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<DockviewApi | null>(null);
  const facadeRef = useRef<PanelEngineFacade | null>(null);
  const runtimeRef = useRef<BindingRuntime | null>(null);
  const descriptorsRef = useRef<Map<string, ViewPanelDescriptor>>(new Map());
  const activeRef = useRef<string | null>(null);
  const lastDockedPanelRef = useRef<string | null>(null);
  const zOrderRef = useRef<string[]>([]);
  const lastDispatchedRef = useRef<string>("");
  const sessionRef = useRef<FloatingMaximizeSession | null>(null);
  const maxAppliedSizeRef = useRef<{ width: number; height: number } | null>(null);
  const maxListenersRef = useRef<Set<() => void>>(new Set());
  const overlayOpenRef = useRef<boolean>(props.overlayOpen ?? false);
  const askOpenRef = useRef<boolean>(props.askOpen ?? false);
  const envelopeRef = useRef<DockviewLayoutEnvelope>(envelope);
  const layoutModeRef = useRef<LayoutMode>(layoutMode);
  const savedModeRef = useRef<LayoutMode>(savedLayoutMode);
  /** The mode the live arrangement was last built (or restored)
   * in. The effective-mode rebuild below compares against it:
   * a crossing rebuilds only when the arrangement on screen is
   * not already in the effective mode. Null until the first
   * build/restore lands. */
  const builtModeRef = useRef<LayoutMode | null>(null);
  /** True only while buildFromPanels runs for the layout menu's
   * explicit DOCK request: that one build docks even floating
   * descriptors (dropping floating groups is the action's whole
   * point). Every other build — restore, reset, mode rebuild —
   * keeps floating descriptors floating. */
  const dockBuildRef = useRef<boolean>(false);
  const engineHolderRef = useRef<MutableRefObject<PanelEngineFacade | null>>(props.engineRef);

  useLayoutEffect(() => {
    envelopeRef.current = envelope;
    layoutModeRef.current = layoutMode;
    savedModeRef.current = savedLayoutMode;
    overlayOpenRef.current = props.overlayOpen ?? false;
    askOpenRef.current = props.askOpen ?? false;
    engineHolderRef.current = props.engineRef;
  });

  // ------------------------------------------------------ geometry
  // The desktop area is THIS surface's element, measured fresh at
  // every use — never cached across a resize or a scroll.

  const measureArea = (): DesktopArea | null => {
    const el = containerRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0) || !(r.height > 0)) return null;
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  };

  /** A panel's LIVE floating geometry in page coordinates: the
   * bounding box of the floating overlay element the framework
   * actually rendered. Measured, never reconstructed. */
  const liveFloatingGeometry = (panelId: string): FloatingGeometry | null => {
    try {
      const p = apiRef.current?.getPanel(panelId);
      const groupEl = (p?.group as unknown as { element?: HTMLElement } | undefined)?.element;
      const overlayEl = groupEl?.closest(".dv-resize-container");
      if (!overlayEl) return null;
      const r = overlayEl.getBoundingClientRect();
      if (!(r.width > 0) || !(r.height > 0)) return null;
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    } catch {
      return null;
    }
  };

  /** Fallback geometry read: the serialized arrangement's floating
   * group entry for this panel (desktop space already). */
  const serializedFloatingGeometry = (panelId: string): FloatingGeometry | null => {
    const api = apiRef.current;
    if (!api) return null;
    try {
      const json = api.toJSON() as unknown as {
        floatingGroups?: { data?: { views?: string[] }; position?: Record<string, number | undefined> }[];
      };
      const fg = (json.floatingGroups ?? []).find((f) => f.data?.views?.includes(panelId));
      if (!fg?.position) return null;
      const pos = fg.position;
      const width = pos.width ?? 0;
      const height = pos.height ?? 0;
      return {
        x: typeof pos.left === "number" ? pos.left : Math.max(0, api.width - (pos.right ?? 0) - width),
        y: typeof pos.top === "number" ? pos.top : Math.max(0, api.height - (pos.bottom ?? 0) - height),
        width,
        height,
      };
    } catch {
      return null;
    }
  };

  const notifyMaximize = () => {
    for (const l of maxListenersRef.current) l();
  };

  /** Keep the newly active panel's tab visible in its group's
   * tab strip: the strip scrolls horizontally (shell.css's
   * many-tab rules), and activating a panel — a launcher pick,
   * a close shifting focus — should never leave its tab
   * off-screen. The tab element is the framework's own DOM
   * (.dv-active-tab inside the group's element), measured
   * live, never reconstructed; deferred a frame so the
   * framework's active class has landed before we look. */
  const scrollActiveTabIntoView = (panel: IDockviewPanel) => {
    try {
      const groupEl = (panel.group as unknown as { element?: HTMLElement } | undefined)?.element;
      if (!groupEl) return;
      requestAnimationFrame(() => {
        try {
          groupEl
            .querySelector(".dv-tab.dv-active-tab")
            ?.scrollIntoView({ block: "nearest", inline: "nearest" });
        } catch {
          /* best-effort: the tab strip keeps its scroll position */
        }
      });
    } catch {
      /* best-effort: the tab strip keeps its scroll position */
    }
  };

  // ------------------------------------------- floating maximize
  // The framework cannot maximize a floating group, so the fill is
  // the engine's geometry pair, applied through the framework's
  // own addFloatingGroup. One session at a time.

  const restoreFloatingMaximize = () => {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    maxAppliedSizeRef.current = null;
    const api = apiRef.current;
    const p = api?.getPanel(session.panelId);
    if (api && p && p.api.location.type === "floating") {
      const area = measureArea();
      const back = area
        ? sessionRestoreGeometry(session, area)
        : restoredFloatingGeometry({ id: session.panelId, ...session.restore }, { width: api.width, height: api.height });
      try {
        api.addFloatingGroup(p.group, { x: back.x, y: back.y, width: back.width, height: back.height });
      } catch {
        /* best-effort: the panel keeps its current geometry */
      }
    }
    notifyMaximize();
  };

  const runMaximizeCorrection = (panelId: string, initialRequest: FloatingGeometry) => {
    let requested = initialRequest;
    let steps = 0;
    const step = () => {
      if (sessionRef.current?.panelId !== panelId) return;
      const target = measureArea();
      const live = liveFloatingGeometry(panelId);
      const api = apiRef.current;
      const p = api?.getPanel(panelId);
      if (!target || !live || !api || !p || p.api.location.type !== "floating") return;
      const next = nextMaximizeCorrection(requested, live, target);
      if (!next) return;
      requested = next;
      try {
        api.addFloatingGroup(p.group, { x: next.x, y: next.y, width: next.width, height: next.height });
      } catch {
        return;
      }
      steps += 1;
      if (steps < 4) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const applyFloatingMaximize = (panelId: string) => {
    const api = apiRef.current;
    const p = api?.getPanel(panelId);
    if (!api || !p || p.api.location.type !== "floating") return;
    if (sessionRef.current && sessionRef.current.panelId !== panelId) restoreFloatingMaximize();
    if (sessionRef.current?.panelId === panelId) return;
    const area = measureArea();
    const live = area ? liveFloatingGeometry(panelId) : null;
    const captured =
      live && area
        ? desktopSpaceGeometry(live, area)
        : (serializedFloatingGeometry(panelId) ?? { x: 24, y: 24, width: 640, height: 420 });
    sessionRef.current = floatingMaximizeSession(panelId, captured, area ?? { width: api.width, height: api.height });
    const full = area ? maximizedRequestGeometry(area, area) : { x: 0, y: 0, width: api.width, height: api.height };
    try {
      api.addFloatingGroup(p.group, { x: full.x, y: full.y, width: full.width, height: full.height });
    } catch {
      sessionRef.current = null;
      return;
    }
    maxAppliedSizeRef.current = area ? { width: area.width, height: area.height } : { width: api.width, height: api.height };
    notifyMaximize();
    if (area) runMaximizeCorrection(panelId, full);
  };

  /** Resize re-application: while a session is live, every
   * container resize re-derives the fill from the CURRENT area
   * (remaximizedRequest). The 1px guard keeps a sub-pixel layout
   * wobble from chasing its own resize events. */
  const reapplyFloatingMaximize = () => {
    const session = sessionRef.current;
    if (!session) return;
    const api = apiRef.current;
    const p = api?.getPanel(session.panelId);
    if (!api || !p || p.api.location.type !== "floating") return;
    const area = measureArea();
    if (!area) return;
    const applied = maxAppliedSizeRef.current;
    if (applied && Math.abs(applied.width - area.width) <= 1 && Math.abs(applied.height - area.height) <= 1) return;
    maxAppliedSizeRef.current = { width: area.width, height: area.height };
    const request = remaximizedRequest(session, area, area);
    try {
      api.addFloatingGroup(p.group, { x: request.x, y: request.y, width: request.width, height: request.height });
    } catch {
      return;
    }
    runMaximizeCorrection(session.panelId, request);
  };
  const reapplyRef = useRef(reapplyFloatingMaximize);
  useLayoutEffect(() => {
    reapplyRef.current = reapplyFloatingMaximize;
  });

  // -------------------------------------------------------- facade

  const descriptorFor = (panel: { id: string; title: string }): ViewPanelDescriptor => {
    const known =
      descriptorsRef.current.get(panel.id) ??
      envelopeRef.current.panels.find((d) => d.id === panel.id) ??
      PANEL_REGISTRY.find((d) => d.id === panel.id);
    if (known) return known;
    return { id: panel.id, kind: "panel", title: panel.title };
  };

  /** Whether a live engine panel is a FLOATING one (the Ask
   * panel): the descriptor lookup's answer, for callers holding
   * a framework panel (whose title may be absent) rather than
   * a descriptor. The single-mode replace rule and Close all
   * panels key their exemptions on this. */
  const floatingOf = (panel: { id: string; title?: string }): boolean =>
    descriptorFor({ id: panel.id, title: panel.title ?? panel.id }).floating === true;

  const syncLayout = () => {
    const facade = facadeRef.current;
    if (!facade) return;
    const next = facade.serialize();
    const key = JSON.stringify(next);
    if (key === lastDispatchedRef.current) return;
    lastDispatchedRef.current = key;
    dispatch(layoutChanged(next));
  };

  const buildFacade = (api: DockviewApi): PanelEngineFacade => {
    const openPanel: PanelEngineFacade["openPanel"] = (panel) => {
      // A caller may pass a FULL descriptor (step 4's typed open
      // helpers do — record panels carry recordKind/recordId);
      // the facade's declared parameter is the minimal {id, title}
      // shape, so detect the full shape structurally and honor
      // it. Plain {id, title} calls (the launcher) resolve
      // through descriptorFor exactly as before.
      const asDescriptor = panel as ViewPanelDescriptor;
      const descriptor =
        typeof asDescriptor.kind === "string" && typeof asDescriptor.title === "string"
          ? asDescriptor
          : descriptorFor(panel);
      descriptorsRef.current.set(descriptor.id, descriptor);
      const decision = viewPanelAction(
        api.panels.map((p) => p.id),
        descriptor,
      );
      if (decision.action === "focus") {
        api.getPanel(descriptor.id)?.api.setActive();
        zOrderRef.current = bringPanelToFront(zOrderRef.current, descriptor.id);
        syncLayout();
        libraryLog("panel", `Focused panel ${descriptor.id} ("${descriptor.title}").`);
        return { action: "focused", panelId: descriptor.id };
      }
      // SINGLE mode (Dec 25, 2026): one docked panel at a time —
      // before the new panel is added, every other DOCKED panel
      // closes through the ONE close path below (closePanel: the
      // dirty guard, the maximize-session cleanup, and the
      // per-panel activity entries all apply exactly as for a
      // manual close). The engine's pure rule names the targets:
      // empty outside single mode, and empty for a floating
      // descriptor — the Ask panel opens over the docked panel
      // and closes nothing, and nothing closes it. A close the
      // dirty guard REFUSES aborts the open: the panel that
      // stayed becomes active and the open reports as a focus
      // of it — the user's unsaved edits outrank the switch.
      for (const id of panelIdsToCloseForSingleOpen(
        api.panels.map((p) => ({ id: p.id, floating: floatingOf(p) })),
        descriptor,
        layoutModeRef.current,
      )) {
        if (!closePanel(id)) {
          api.getPanel(id)?.api.setActive();
          zOrderRef.current = bringPanelToFront(zOrderRef.current, id);
          syncLayout();
          libraryLog("panel", `Opening ${descriptor.id} in single mode held: ${id} stayed open.`);
          return { action: "focused", panelId: id };
        }
      }
      // The layout mode governs panels opened after startup too
      // (SPEC): tabbed → no position, so the panel stacks as a
      // tab in the active group; docked → its own docked group,
      // right of the currently active panel; stacked → its own
      // group below it (one full-width column); overlay → its own
      // group, floated over the surface with a cascade offset
      // (the Dashboard's workspace-window arrangement, Dec 24,
      // 2026). Focus-or-create was already decided above — an
      // existing panel never reaches this code.
      const activeId = api.activePanel?.id ?? null;
      const panelRefs = api.panels.map((p) => ({ id: p.id, floating: floatingOf(p) }));
      const dockedReferenceId = resolveDockedPanelReference(
        activeId,
        panelRefs,
        lastDockedPanelRef.current,
      );
      if (dockedReferenceId) lastDockedPanelRef.current = dockedReferenceId;
      const activeIsFloating = activeId ? floatingOf({ id: activeId }) : false;
      const placementReferenceId = activeIsFloating
        ? dockedReferenceId
        : activeId ?? dockedReferenceId;
      // Ask is a floating utility window. When it has focus, make
      // an ordinary panel open against the last docked workspace
      // panel so Dockview never adds that panel as an Ask tab.
      if (!descriptor.floating && activeIsFloating && dockedReferenceId) {
        api.getPanel(dockedReferenceId)?.api.setActive();
      }
      // A FLOATING descriptor (the Ask panel) floats in EVERY
      // layout mode — the mode's placement rules do not apply
      // to it (Dec 24, 2026).
      const placement = descriptor.floating
        ? { floating: true as const }
        : panelAddPlacement(layoutModeRef.current, placementReferenceId, descriptor.id);
      api.addPanel({
        id: descriptor.id,
        component: PANEL_ENGINE.contentComponent,
        title: descriptor.title,
        params: { descriptor } satisfies ViewPanelParams,
        ...(placement.position
          ? { position: placement.position }
          : placement.floating && placementReferenceId && placementReferenceId !== descriptor.id
            ? { position: { direction: "right" as const, referencePanel: placementReferenceId } }
            : {}),
      });
      if (placement.floating) floatPanelGroup(api, descriptor.id);
      zOrderRef.current = bringPanelToFront(zOrderRef.current, descriptor.id);
      syncLayout();
      libraryLog("panel", `Opened panel ${descriptor.id} ("${descriptor.title}").`);
      // Navigation history (Dec 25, 2026): an OPENED docked
      // panel is a Back stop — the panel header's Back button
      // walks the layout slice's panelHistory back to it.
      // Only adds land here (a focus never reaches this code),
      // and floating panels are not navigation stops (the
      // slice's helper enforces that too).
      if (!descriptor.floating) dispatch(panelHistoryPushed(descriptor));
      return { action: "added", panelId: descriptor.id };
    };

    const closePanel: PanelEngineFacade["closePanel"] = (panelId) => {
      const p = api.getPanel(panelId);
      if (!p) return false;
      // Unsaved-edit guard (user-friendliness item 4): a panel
      // whose body registered an in-progress edit asks before
      // this close discards it. Every facade close path — header
      // button, Escape, bulk closes — funnels through here, so
      // the guard lives exactly once. (The framework's own tab
      // ✕ calls panel.api.close() directly and cannot be vetoed
      // through this path; see BINDING-NOTES step 4.)
      if (isPanelDirty(panelId)) {
        const discard =
          typeof window !== "undefined" && typeof window.confirm === "function"
            ? window.confirm("This panel has unsaved edits. Close it and discard them?")
            : true;
        if (!discard) return false;
        setPanelDirty(panelId, false);
      }
      if (sessionRef.current?.panelId === panelId) {
        sessionRef.current = null;
        maxAppliedSizeRef.current = null;
        notifyMaximize();
      }
      p.api.close();
      descriptorsRef.current.delete(panelId);
      zOrderRef.current = zOrderRef.current.filter((id) => id !== panelId);
      syncLayout();
      libraryLog("panel", `Closed panel ${panelId}.`);
      return true;
    };

    const facade: PanelEngineFacade = {
      openPanel,
      focusPanel: (panelId) => {
        const p = api.getPanel(panelId);
        if (!p) return false;
        p.api.setActive();
        zOrderRef.current = bringPanelToFront(zOrderRef.current, panelId);
        return true;
      },
      closePanel,
      closeAllPanels: () => {
        const targets = panelIdsForCloseAll(api.panels.map((p) => p.id));
        return targets.filter((id) => closePanel(id));
      },
      closeOtherPanels: (keepPanelId) => {
        const targets = panelIdsForCloseOthers(
          api.panels.map((p) => p.id),
          keepPanelId,
        );
        return targets.filter((id) => closePanel(id));
      },
      closeAllDockedPanels: () => {
        // The layout menu's Close all panels (Dec 25, 2026):
        // every DOCKED panel through the one close path;
        // floating panels (the Ask panel) are exempt — the
        // engine's target set decides from the descriptors.
        const targets = panelIdsForCloseDocked(
          api.panels.map((p) => ({ id: p.id, floating: floatingOf(p) })),
        );
        return targets.filter((id) => closePanel(id));
      },
      activePanelId: () => activeRef.current ?? api.activePanel?.id ?? null,
      lastDockedPanelId: () => {
        const panels = api.panels.map((p) => ({ id: p.id, floating: floatingOf(p) }));
        return resolveDockedPanelReference(null, panels, lastDockedPanelRef.current);
      },
      cascade: () => {
        const area = measureArea();
        if (!area) return;
        const floating = api.groups.filter((g) => g.api.location.type === "floating");
        const geometries = floating
          .map((g) => {
            const panelId = g.activePanel?.id;
            if (!panelId) return null;
            const live = liveFloatingGeometry(panelId);
            const geo = live ?? serializedFloatingGeometry(panelId);
            if (!geo) return null;
            // cascade works in page space; serialized geometry is
            // already desktop space, so lift it to page space first.
            const page = live ? geo : { ...geo, x: geo.x + area.left, y: geo.y + area.top };
            return { id: g.id, x: page.x, y: page.y, width: page.width, height: page.height };
          })
          .filter((g): g is NonNullable<typeof g> => g != null);
        const placed = cascadeFloatingGroupsInArea(geometries, area);
        for (const g of placed) {
          const group = api.groups.find((x) => x.id === g.id);
          if (!group) continue;
          const desktop = desktopSpaceGeometry(g, area);
          try {
            api.addFloatingGroup(group, { x: desktop.x, y: desktop.y, width: desktop.width, height: desktop.height });
          } catch {
            /* best-effort per group */
          }
        }
        syncLayout();
      },
      serialize: () =>
        serializeDockviewLayout(
          api.toJSON(),
          activeRef.current ?? api.activePanel?.id ?? "",
          api.panels
            .map((p) => descriptorsRef.current.get(p.id) ?? envelopeRef.current.panels.find((d) => d.id === p.id))
            .filter((d): d is ViewPanelDescriptor => d != null),
        ),
      restore: (env) => restoreEnvelope(env),
    };
    return facade;
  };

  /** Float one panel's group over the surface with a cascade
   * offset (overlay mode): the panel must be alone in its group
   * — callers add it in its own group first. Best-effort: a
   * framework refusal leaves the panel docked.
   *
   * MOBILE FIT (Dec 25, 2026, PanelHost 0.6.0): the requested
   * geometry is FIT into the measured surface area (the
   * engine's fitFloatingGeometry) before it is applied — the
   * fixed 760×500 request fits a desktop untouched, but on a
   * phone-width surface it would hang off the right edge with
   * its controls unreachable; the fit shrinks it to the area
   * less a margin, fully on screen. This is the one placement
   * every fresh float goes through (the Ask panel's open, the
   * overlay mode's windows, every build's floating
   * descriptors), so the fit covers them all. An unmeasured
   * area (no container yet) applies the request unchanged. */
  const floatPanelGroup = (api: DockviewApi, panelId: string, slot?: number) => {
    const p = api.getPanel(panelId);
    if (!p) return;
    const floatingCount =
      slot ?? api.groups.filter((g) => g.api.location.type === "floating").length;
    const offset = 28 + (floatingCount % 6) * 30;
    const area = measureArea();
    // Ask is a compact work companion, opened in the lower-right
    // corner over the workspace. Dockview still lets users move,
    // resize, and maximize it; other overlay windows keep the
    // established cascade geometry.
    const requested = panelId === "view-ask" && area
      ? { x: area.width - 492, y: area.height - 352, width: 480, height: 340 }
      : { x: offset, y: offset, width: 760, height: 500 };
    const geometry = area
      ? fitFloatingGeometry(requested, { width: area.width, height: area.height })
      : requested;
    try {
      api.addFloatingGroup(p.group, geometry);
    } catch {
      /* best-effort: the panel stays where it was added */
    }
  };

  /** Build the arrangement from a descriptor list, in the
   * current layout mode: docked → the engine's two-column rule
   * (dockedPanelPosition) — panel 0 alone, panel 1 right of it,
   * every later panel below the one two back; tabbed → no
   * positions at all, so every panel stacks as a tab in the one
   * group; stacked → every panel in its own group below the
   * previous (one full-width column); overlay → the first panel
   * stays as the grid anchor, every later panel gets its own
   * group and floats over the surface (cascade offsets). */
  const buildFromPanels = (api: DockviewApi, list: readonly ViewPanelDescriptor[]) => {
    api.clear();
    // SINGLE mode (Dec 25, 2026): a build in single mode can
    // only ever produce the ONE docked panel (plus floating
    // panels) — whatever list a restore, a reset, or a mode
    // rebuild hands in collapses through the engine's split,
    // the same collapse the mode switch applied to the
    // envelope. The slice's collapse is the primary mechanism;
    // this is the second line of defense, so no build path can
    // put two docked panels on the surface in single mode. The
    // explicit Dock build counts floating descriptors as
    // docked (it docks them on purpose), so for that one build
    // the Ask panel takes part in the one-panel rule too.
    const built =
      layoutModeRef.current === "single"
        ? splitPanelsForSingleMode(list, envelopeRef.current.activePanelId, {
            countFloatingAsDocked: dockBuildRef.current,
          }).kept
        : list;
    descriptorsRef.current = new Map(built.map((d) => [d.id, d]));
    built.forEach((descriptor, index) => {
      if (descriptor.floating && !dockBuildRef.current) {
        // Floating descriptors (the Ask panel) float on every
        // build — restore, reset, mode rebuild — except the
        // explicit Dock build (dockBuildRef).
        api.addPanel({
          id: descriptor.id,
          component: PANEL_ENGINE.contentComponent,
          title: descriptor.title,
          params: { descriptor } satisfies ViewPanelParams,
        });
        floatPanelGroup(api, descriptor.id, index);
        return;
      }
      if (layoutModeRef.current === "stacked" && index > 0) {
        api.addPanel({
          id: descriptor.id,
          component: PANEL_ENGINE.contentComponent,
          title: descriptor.title,
          params: { descriptor } satisfies ViewPanelParams,
          position: { direction: "below", referencePanel: built[index - 1].id },
        });
        return;
      }
      if (layoutModeRef.current === "overlay" && index > 0) {
        api.addPanel({
          id: descriptor.id,
          component: PANEL_ENGINE.contentComponent,
          title: descriptor.title,
          params: { descriptor } satisfies ViewPanelParams,
          position: { direction: "right", referencePanel: built[index - 1].id },
        });
        floatPanelGroup(api, descriptor.id, index - 1);
        return;
      }
      const pos = layoutModeRef.current === "docked" ? dockedPanelPosition(index) : null;
      const reference = pos ? built[pos.referenceIndex] : undefined;
      api.addPanel({
        id: descriptor.id,
        component: PANEL_ENGINE.contentComponent,
        title: descriptor.title,
        params: { descriptor } satisfies ViewPanelParams,
        ...(pos && reference
          ? { position: { direction: pos.direction, referencePanel: reference.id } }
          : {}),
      });
    });
    const active = envelopeRef.current.activePanelId;
    if (active && built.some((d) => d.id === active)) api.getPanel(active)?.api.setActive();
    lastDockedPanelRef.current = resolveDockedPanelReference(
      active,
      built.map((d) => ({ id: d.id, floating: d.floating === true })),
      null,
    );
    zOrderRef.current = built.map((d) => d.id);
    builtModeRef.current = layoutModeRef.current;
  };

  const restoreEnvelope = (env: DockviewLayoutEnvelope) => {
    const api = apiRef.current;
    if (!api) return;
    const parsed = parseDockviewLayout(JSON.stringify(env));
    const target = parsed.envelope;
    descriptorsRef.current = new Map(target.panels.map((d) => [d.id, d]));
    // SINGLE mode (Dec 25, 2026) never restores a saved
    // arrangement as-is: the envelope a single-mode session
    // saves already holds just the one docked panel, but a
    // payload written any other way (an older version, a hand
    // edit) must not put two docked panels back on the surface
    // — the build below rebuilds from the descriptors and
    // collapses like every single-mode build.
    if (target.dockview != null && !parsed.reset && layoutModeRef.current !== "single") {
      try {
        api.fromJSON(target.dockview as SerializedDockview);
        zOrderRef.current = bringPanelToFront(
          target.panels.map((d) => d.id),
          target.activePanelId,
        );
        activeRef.current = target.activePanelId || null;
        lastDockedPanelRef.current = resolveDockedPanelReference(
          target.activePanelId,
          target.panels.map((d) => ({ id: d.id, floating: d.floating === true })),
          null,
        );
        // A restored arrangement stands as built in the SAVED
        // mode (the mode its layout was saved under); if the
        // effective mode differs — the app loaded at mobile
        // width — ensureEffectiveMode rebuilds it right after
        // the restore (see onReady).
        builtModeRef.current = savedModeRef.current;
        syncLayout();
        return;
      } catch {
        /* an arrangement the framework rejects rebuilds from the
           panels — the descriptors are the content truth */
      }
    }
    buildFromPanels(api, target.panels);
    syncLayout();
  };

  // ------------------------------------- effective-mode rebuilds
  // When the EFFECTIVE mode changes — the viewport crossing the
  // mobile breakpoint in either direction — rebuild the current
  // panels in the new mode. A saved-mode change from the
  // launcher's layout menu travels as an arrangementRequest
  // instead: its rebuild lands first (the effect below is
  // declared after that one) and updates builtModeRef through
  // buildFromPanels, so this path then no-ops — the two paths
  // share buildFromPanels and never double-build. The saved
  // mode itself is never touched here: crossing back restores
  // it exactly.

  const ensureEffectiveMode = () => {
    const api = apiRef.current;
    if (!api || builtModeRef.current == null) return;
    if (builtModeRef.current === layoutModeRef.current) return;
    buildFromPanels(api, envelopeRef.current.panels);
    syncLayout();
  };
  const ensureModeRef = useRef(ensureEffectiveMode);
  useLayoutEffect(() => {
    ensureModeRef.current = ensureEffectiveMode;
  });

  // --------------------------------------------------------- ready

  const onReady = (event: DockviewReadyEvent) => {
    const api = event.api;
    apiRef.current = api;
    const facade = buildFacade(api);
    facadeRef.current = facade;
    engineHolderRef.current.current = facade;
    // Panel content reaches the same facade through facade.ts
    // (bodies are Dockview-mounted; there is no prop path in).
    sharedFacadeRef.current = facade;

    const rt: BindingRuntime = {
      facade,
      canDockPanel: (panelId) =>
        panelId !== "view-ask" && api.panels.some(
          (panel) => panel.id !== panelId && panel.id !== "view-ask" && panel.api.location.type === "grid",
        ),
      dockPanel: (panelId, position) => {
        if (panelId === "view-ask") return false;
        const panel = api.getPanel(panelId);
        if (!panel) return false;
        const targets = api.panels.filter(
          (candidate) => candidate.id !== panelId && candidate.id !== "view-ask" && candidate.api.location.type === "grid",
        );
        const neighbor =
          targets.find((candidate) => candidate.group.id !== panel.group.id) ??
          targets[0];
        if (!neighbor) return false;
        panel.api.moveTo({ group: neighbor.group, position });
        syncLayout();
        return true;
      },
      undockPanel: (panelId) => {
        if (panelId === "view-ask") return false;
        const panel = api.getPanel(panelId);
        if (!panel || panel.api.location.type !== "grid") return false;
        const area = measureArea();
        const width = area?.width ?? api.width;
        const height = area?.height ?? api.height;
        const floatingCount = api.groups.filter((group) => group.api.location.type === "floating").length;
        const offset = 28 + (floatingCount % 6) * 30;
        const requested = { x: offset, y: offset, width: 760, height: 500 };
        const geometry = fitFloatingGeometry(requested, { width, height });
        api.addFloatingGroup(panel, geometry);
        syncLayout();
        return api.getPanel(panelId)?.api.location.type === "floating";
      },
      toggleMaximize: (panelId) => {
        const p = api.getPanel(panelId);
        if (!p) return;
        const location = p.api.location.type;
        if (location === "grid") {
          if (p.group.api.isMaximized()) p.group.api.exitMaximized();
          else p.group.api.maximize();
        } else if (location === "floating") {
          if (sessionRef.current?.panelId === panelId) restoreFloatingMaximize();
          else applyFloatingMaximize(panelId);
        }
        syncLayout();
      },
      isMaximized: (panelId) => {
        const p = api.getPanel(panelId);
        if (!p) return false;
        if (p.api.location.type === "grid") return p.group.api.isMaximized();
        if (p.api.location.type === "floating") return sessionRef.current?.panelId === panelId;
        return false;
      },
      subscribeMaximize: (listener) => {
        maxListenersRef.current.add(listener);
        return () => {
          maxListenersRef.current.delete(listener);
        };
      },
    };
    runtimeRef.current = rt;
    runtime = rt;

    // Obligation 4: the active panel from the framework's event.
    api.onDidActivePanelChange((e) => {
      activeRef.current = e.panel?.id ?? null;
      if (e.panel) {
        if (!floatingOf(e.panel)) lastDockedPanelRef.current = e.panel.id;
        zOrderRef.current = bringPanelToFront(zOrderRef.current, e.panel.id);
        scrollActiveTabIntoView(e.panel);
      }
      syncLayout();
    });
    api.onDidRemovePanel((panel) => {
      descriptorsRef.current.delete(panel.id);
      setPanelDirty(panel.id, false);
      zOrderRef.current = zOrderRef.current.filter((id) => id !== panel.id);
      if (sessionRef.current?.panelId === panel.id) {
        sessionRef.current = null;
        maxAppliedSizeRef.current = null;
        notifyMaximize();
      }
    });
    // Every layout change re-serializes into the store (the
    // event is the framework's coalesced aggregation).
    api.onDidLayoutChange(() => syncLayout());

    // Initial restore: the persisted envelope (PersistGate has
    // already rehydrated it), or the startup config it carries.
    restoreEnvelope(envelopeRef.current);
    // Loaded at mobile width with a saved docked arrangement?
    // The restore stands as built in the saved mode, so this
    // rebuilds the same panels tabbed — the effective mode from
    // the first paint on.
    ensureModeRef.current();
  };

  // ------------------------------------------- arrangement requests
  // Reset layout / Dock, dispatched from the launcher: rebuild the
  // arrangement from the envelope's panels, fully docked.

  const lastRequestIdRef = useRef(arrangementRequest?.id ?? 0);
  useEffect(() => {
    if (!arrangementRequest || arrangementRequest.id === lastRequestIdRef.current) return;
    lastRequestIdRef.current = arrangementRequest.id;
    const api = apiRef.current;
    if (!api) return;
    sessionRef.current = null;
    maxAppliedSizeRef.current = null;
    dockBuildRef.current = arrangementRequest.mode === "docked";
    buildFromPanels(api, envelopeRef.current.panels);
    dockBuildRef.current = false;
    syncLayout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrangementRequest]);

  // The viewport crossed the mobile breakpoint (or the saved
  // mode changed): if the live arrangement is not in the
  // effective mode, rebuild it in it. Declared AFTER the
  // arrangement-request effect so a menu-driven mode change —
  // which arrives as both a request and an effective-mode
  // change — is built once, by the request.
  useEffect(() => {
    ensureModeRef.current();
  }, [layoutMode]);

  // ------------------------------------------------------ observers

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => reapplyRef.current());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Obligation 8: Escape closes the ACTIVE panel, through the one
  // close path — unless a host overlay (or the ask slot) is open.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      const interactiveTarget = target instanceof Element && Boolean(target.closest(
        "input, textarea, select, button, a[href], [contenteditable]:not([contenteditable='false']), [role='textbox'], [role='combobox'], [role='button'], [role='menuitem'], [role='menuitemcheckbox'], [role='checkbox'], [role='radio'], [role='tab']",
      ));
      const direction = panelSwitchShortcutDirection({
        key: e.key,
        ctrlKey: e.ctrlKey,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
        interactiveTarget,
      });
      if (direction) {
        const api = apiRef.current;
        const targetId = api
          ? nextWorkspacePanelId(api.panels.map((panel) => panel.id), api.activePanel?.id ?? null, direction)
          : null;
        if (api && targetId) {
          e.preventDefault();
          api.getPanel(targetId)?.api.setActive();
          return;
        }
      }
      if (e.key !== "Escape") return;
      const facade = facadeRef.current;
      if (!facade) return;
      const active = facade.activePanelId();
      if (
        escapeClosesPanel({
          overlayOpen: overlayOpenRef.current,
          askOpen: askOpenRef.current,
          activePanelId: active,
        }) &&
        active
      ) {
        facade.closePanel(active);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Dockview 8's useKeptInstance preserves the Dockview instance across
  // React 19 StrictMode's simulated unmount/remount without re-firing
  // onReady, so re-install the facade and runtime handles on effect replay.
  useEffect(() => {
    const engineRef = props.engineRef;
    if (facadeRef.current) engineRef.current = facadeRef.current;
    if (facadeRef.current) sharedFacadeRef.current = facadeRef.current;
    if (runtimeRef.current) runtime = runtimeRef.current;
    return () => {
      if (engineRef.current === facadeRef.current) engineRef.current = null;
      if (sharedFacadeRef.current === facadeRef.current) sharedFacadeRef.current = null;
      if (runtime === runtimeRef.current) runtime = null;
    };
  }, [props.engineRef]);

  // `panels` is subscribed so a rehydrated store re-renders the
  // surface before onReady restores from the same envelope.
  void panels;

  return (
    <div
      className="panel-surface"
      ref={containerRef}
      role="region"
      aria-label="Panel workspace. Ctrl+Tab switches panels; Ctrl+Shift+Tab switches backward."
      aria-keyshortcuts="Control+Tab Control+Shift+Tab"
      tabIndex={0}
    >
      <DockviewReact
        theme={themeLight}
        components={PANEL_COMPONENTS}
        defaultTabComponent={PanelTab}
        rightHeaderActionsComponent={PanelHeaderActions}
        onReady={onReady}
        defaultRenderer="always"
      />
    </div>
  );
}
