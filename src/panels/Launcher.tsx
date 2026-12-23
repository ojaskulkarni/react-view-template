// -------------------------------------------------------- launcher
// The left launcher / side view. It is the template's menu — there
// is no separate top menu and NO per-panel settings menu anywhere
// (the spec's minimal-chrome rule). Four blocks:
//
//   1. Sign-in (step 4) — the demo sign-in: pick a seeded demo
//      user and the app issues a local claims token (auth/
//      claims.ts); the signed-in user's name/role shows here,
//      with sign-out. The role drives every edit gate in the
//      panels.
//   2. Panels — every registered panel (PANEL_REGISTRY); clicking
//      one opens it or focuses the existing one, through the
//      facade (the engine's reuse rule — never a duplicate).
//   3. Open panels — the engine-derived list
//      (openViewEntriesFromPanels): record/form panels currently
//      open; clicking an entry focuses that panel.
//   4. Layout — the ONE layout overlay menu, carried on the
//      launcher: Dock (rebuild the open panels fully docked,
//      dropping floating groups), Reset layout (restore the
//      startup config), and the layout mode switch — Tabbed /
//      Docked (step 4; the mode also governs panels opened after
//      startup). On a mobile viewport the Docked item is not
//      rendered at all: the presentation there is always
//      tabbed (layoutSlice's effectiveLayoutMode), so the item
//      would promise a switch the shell cannot show.
//
// Host placement (App.tsx) is derived from the open-panel
// count (layoutSlice's launcherPlacement), at every width: with
// nothing open the launcher is the left column; with anything
// open the host renders this same launcher in an overlay drawer
// behind a floating toggle, and its onNavigate prop then closes
// the drawer after any pick here (a panel, an open-panel entry,
// a layout action). The launcher itself neither knows nor cares
// which placement it is in — it is always the navigation.

import { useEffect, type MutableRefObject, type ReactElement } from "react";
import {
  openViewEntriesFromPanels,
  type PanelEngineFacade,
} from "./engine";
import {
  PANEL_REGISTRY,
  dockAllRequested,
  layoutModeChanged,
  layoutReset,
  selectActivePanelId,
  selectLayoutMode,
  selectPanels,
} from "../store/layoutSlice";
import { selectClaims, signedIn, signedOut } from "../store/authSlice";
import { selectViewportMobile } from "../store/uiSlice";
import { issueDemoToken } from "../auth/claims";
import { useUsers } from "../data/hooks";
import { useAppDispatch, useAppSelector } from "../store/store";

export interface LauncherProps {
  /** The facade handle the surface assigns on ready. */
  engineRef: MutableRefObject<PanelEngineFacade | null>;
  /** The layout overlay menu's open state — lifted to the host so
   * the binding's Escape rule can see an overlay is open. */
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  /** A navigation pick happened (a panel opened/focused, an
   * open-panel entry focused, a layout action chosen). The host
   * passes this when the launcher is in the overlay drawer, to
   * close the drawer after the pick; in the column placement it
   * omits it — the column stays. */
  onNavigate?: () => void;
}

/** The demo sign-in block. DEMO ONLY (claims.ts): the token is
 * minted locally and unsigned; in the MVC portal the host issues
 * the token and this block is replaced by the host's session
 * display. Signed out = the read-only default viewer. */
function AuthBlock(): ReactElement {
  const dispatch = useAppDispatch();
  const claims = useAppSelector(selectClaims);
  const usersQ = useUsers();

  if (claims) {
    return (
      <div className="launcher-auth">
        <h3>Signed in</h3>
        <p className="sub">
          <strong>{claims.name}</strong> — {claims.role}
          {claims.role === "admin"
            ? " (can edit and approve)"
            : claims.role === "regular"
              ? " (read-only)"
              : " (no console access)"}
        </p>
        <button type="button" className="btn btn-sm" onClick={() => dispatch(signedOut())}>
          Sign out
        </button>
      </div>
    );
  }

  const users = usersQ.data ?? [];
  return (
    <div className="launcher-auth">
      <h3>Demo sign-in</h3>
      <p className="sub">
        Pick a demo user — the app issues a local claims token, and the role on it decides what can be edited.
        Signed out, everything is read-only.
      </p>
      {usersQ.isLoading && <p className="sub">Loading users…</p>}
      {users.map((u) => (
        <button key={u.id} type="button" className="btn btn-sm" onClick={() => dispatch(signedIn(issueDemoToken(u)))}>
          {u.name} <span className="sub">({u.role})</span>
        </button>
      ))}
    </div>
  );
}

export function Launcher(props: LauncherProps): ReactElement {
  const dispatch = useAppDispatch();
  const panels = useAppSelector(selectPanels);
  const activePanelId = useAppSelector(selectActivePanelId);
  const layoutMode = useAppSelector(selectLayoutMode);
  const viewportMobile = useAppSelector(selectViewportMobile);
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
    props.onNavigate?.();
  };
  const focus = (panelId: string) => {
    props.engineRef.current?.focusPanel(panelId);
    props.onNavigate?.();
  };

  return (
    <aside className="launcher">
      <AuthBlock />

      <nav className="launcher-panels" aria-label="Panels">
        {PANEL_REGISTRY.map((p) => (
          <button
            key={p.id}
            type="button"
            className={p.id === activePanelId ? "btn btn-sm btn-primary on" : "btn btn-sm btn-outline-secondary"}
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
          className="btn btn-sm"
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
                props.onNavigate?.();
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
                props.onNavigate?.();
              }}
            >
              Reset layout
            </button>
            <div className="launcher-menu-sep" role="separator" />
            <button
              type="button"
              role="menuitem"
              aria-pressed={layoutMode === "tabbed"}
              className={layoutMode === "tabbed" ? "on" : undefined}
              onClick={() => {
                dispatch(layoutModeChanged("tabbed"));
                props.onMenuOpenChange(false);
                props.onNavigate?.();
              }}
            >
              Tabbed layout{layoutMode === "tabbed" ? " ✓" : ""}
            </button>
            {!viewportMobile && (
              <button
                type="button"
                role="menuitem"
                aria-pressed={layoutMode === "docked"}
                className={layoutMode === "docked" ? "on" : undefined}
                onClick={() => {
                  dispatch(layoutModeChanged("docked"));
                  props.onMenuOpenChange(false);
                  props.onNavigate?.();
                }}
              >
                Docked layout{layoutMode === "docked" ? " ✓" : ""}
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
