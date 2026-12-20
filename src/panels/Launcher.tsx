// -------------------------------------------------------- launcher
// The left launcher / side view. It is the template's menu — there
// is no separate top menu and NO per-panel settings menu anywhere
// (the spec's minimal-chrome rule). Three blocks:
//
//   1. Panels — every registered panel (PANEL_REGISTRY); clicking
//      one opens it or focuses the existing one, through the
//      facade (the engine's reuse rule — never a duplicate).
//   2. Open panels — the engine-derived list
//      (openViewEntriesFromPanels): record/form panels currently
//      open; clicking an entry focuses that panel.
//   3. Layout — the ONE layout overlay menu, carried on the
//      launcher: Dock (rebuild the open panels fully docked,
//      dropping floating groups) and Reset layout (restore the
//      startup config). Both are arrangement requests to the
//      binding via the layout slice.
//
// Full screen, the launcher is the only thing showing (shell.css
// collapses the surface under it on narrow screens is a host
// choice; the launcher itself is always the navigation).

import { useEffect, type MutableRefObject, type ReactElement } from "react";
import {
  openViewEntriesFromPanels,
  type PanelEngineFacade,
} from "./engine";
import {
  PANEL_REGISTRY,
  dockAllRequested,
  layoutReset,
  selectActivePanelId,
  selectPanels,
} from "../store/layoutSlice";
import { useAppDispatch, useAppSelector } from "../store/store";

export interface LauncherProps {
  /** The facade handle the surface assigns on ready. */
  engineRef: MutableRefObject<PanelEngineFacade | null>;
  /** The layout overlay menu's open state — lifted to the host so
   * the binding's Escape rule can see an overlay is open. */
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
}

export function Launcher(props: LauncherProps): ReactElement {
  const dispatch = useAppDispatch();
  const panels = useAppSelector(selectPanels);
  const activePanelId = useAppSelector(selectActivePanelId);
  const openEntries = openViewEntriesFromPanels(panels, activePanelId);
  const { menuOpen, onMenuOpenChange } = props;

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onMenuOpenChange(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen, onMenuOpenChange]);

  const openOrFocus = (panel: { id: string; title: string }) => {
    props.engineRef.current?.openPanel({ id: panel.id, title: panel.title });
  };
  const focus = (panelId: string) => {
    props.engineRef.current?.focusPanel(panelId);
  };

  return (
    <aside className="launcher">
      <nav className="launcher-panels" aria-label="Panels">
        {PANEL_REGISTRY.map((p) => (
          <button
            key={p.id}
            type="button"
            className={p.id === activePanelId ? "on" : undefined}
            onClick={() => openOrFocus(p)}
          >
            {p.title}
          </button>
        ))}
      </nav>

      {openEntries.length > 0 && (
        <div className="launcher-open">
          <h3>Open panels</h3>
          <ul>
            {openEntries.map((e) => (
              <li key={e.panelId}>
                <button
                  type="button"
                  className={e.active ? "on" : undefined}
                  onClick={() => focus(e.panelId)}
                >
                  <span>{e.title}</span>
                  {e.detail && <span className="sub">{e.detail}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="launcher-layout">
        <button
          type="button"
          aria-expanded={props.menuOpen}
          onClick={() => props.onMenuOpenChange(!props.menuOpen)}
        >
          Layout ▾
        </button>
        {props.menuOpen && (
          <div className="launcher-menu" role="menu">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                dispatch(dockAllRequested());
                props.onMenuOpenChange(false);
              }}
            >
              Dock
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                dispatch(layoutReset());
                props.onMenuOpenChange(false);
              }}
            >
              Reset layout
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
