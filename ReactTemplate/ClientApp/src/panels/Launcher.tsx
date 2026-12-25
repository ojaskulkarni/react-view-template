// -------------------------------------------------------- launcher
// The left launcher / side view. It is the template's menu — there
// is no separate top menu and NO per-panel settings menu anywhere
// (the spec's minimal-chrome rule). Four blocks:
//
//   1. Sign-in — three states (auth/claims.ts's authView):
//      the MVC host's authenticated user when the host session
//      exists (read from /Account/Me at startup; the demo
//      sign-in is then hidden), else the demo sign-in: pick a
//      seeded demo user and the app issues a local claims token.
//      The signed-in user's name/role shows here, with
//      sign-out. The role drives every edit gate in the panels.
//   2. Panels — TWO sections (Dec 24, 2026): the CERTIFIED
//      section is the template's built-in registry
//      (PANEL_REGISTRY), unchanged; the DYNAMIC section is one
//      entry per entity the MVC project declares in its panel
//      manifest (mvc-core's launcherSections — the loaded
//      manifest, or the built-in fallback entities when the
//      manifest is unreachable), so an entity the server adds
//      appears here with no shell change. Clicking a certified
//      entry opens it through the facade by {id, title} (the
//      binding resolves the registry descriptor); clicking a
//      dynamic entry goes through openMvcMaster, which passes
//      the FULL descriptor (the dynamic masters are not in the
//      registry). Either way the engine's reuse rule applies —
//      open focuses the existing panel, never a duplicate.
//   3. Open panels — the engine-derived list
//      (openViewEntriesFromPanels): record/form panels currently
//      open; clicking an entry focuses that panel.
//   4. Layout — the ONE layout overlay menu, carried on the
//      launcher: Dock (rebuild the open panels fully docked,
//      dropping floating groups), Reset layout (restore the
//      startup config), and the layout mode switch — Tabbed /
//      Docked / Stacked / Overlay (Dec 24, 2026: stacked and
//      overlay are the Dashboard Template's other modes, ported;
//      the mode also governs panels opened after startup). On a
//      mobile viewport only Tabbed is rendered: the presentation
//      there is always tabbed (layoutSlice's
//      effectiveLayoutMode), so the other items would promise a
//      switch the shell cannot show.
//   Ask is NOT a launcher block anymore (Dec 24, 2026, later):
//   it moved out to a floating Dockview panel (agent/
//   AskPanel.tsx), opened by the shell's floating Ask button —
//   the Dashboard Template's arrangement. Nothing of Ask
//   remains in this file.
//
// Host placement (App.tsx) is derived from the open-panel
// count (layoutSlice's launcherPlacement), at every width: with
// nothing open the launcher is the left column; with anything
// open the host renders this same launcher in an overlay drawer
// behind a floating toggle, and its onNavigate prop then closes
// the drawer after any pick here (a panel, an open-panel entry,
// a layout action). The launcher itself neither knows nor cares
// which placement it is in — it is always the navigation.

import { useEffect, useState, type MutableRefObject, type ReactElement } from "react";
import {
  openViewEntriesFromPanels,
  type PanelEngineFacade,
} from "./engine";
import { launcherRelatedEntries, launcherSections, mvcBaseUrl } from "./mvc-core";
import { getEntitySchema } from "../schema/entity-schema";
import { relatedEntriesForPanelKey } from "../schema/related-entities";
import { openSchemaEntity } from "../schema/schema-openers";
import { loadMvcManifest, manifestStatusMessage, mvcManifestStatus } from "./mvc-manifest";
import { launcherSectionsForUser, loadCurrentUserProfile, signOutOfServer } from "./user-profile";
import { openMvcEntityEdit, openMvcMaster } from "./openers";
import {
  dockAllRequested,
  layoutModeChanged,
  layoutReset,
  selectActivePanelId,
  selectLayoutMode,
  selectPanels,
} from "../store/layoutSlice";
import { selectClaims, signedIn, signedOut } from "../store/authSlice";
import { selectViewportMobile } from "../store/uiSlice";
import { authView, issueDemoToken } from "../auth/claims";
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

/** The sign-in block, in authView's three states (Dec 24,
 * 2026): SERVER — the MVC host authenticated the user; the
 * shell read the identity from /Account/Me at startup (App.tsx)
 * and this block shows THAT user, with a sign-out that ends the
 * host session (POST /Account/Logout — user-profile's
 * signOutOfServer). The demo sign-in does not render in this
 * state. DEMO — a demo user picked in the standalone shell
 * (token minted locally and unsigned, claims.ts). PICKER —
 * nobody signed in and no server identity: the demo sign-in,
 * available only where no MVC user is authenticated (the
 * standalone shell, local/dev). Signed out = the read-only
 * default viewer. */
function AuthBlock(): ReactElement {
  const dispatch = useAppDispatch();
  const claims = useAppSelector(selectClaims);
  const usersQ = useUsers();

  if (authView(claims) === "server" && claims) {
    const onSignOut = async () => {
      await signOutOfServer(mvcBaseUrl());
      dispatch(signedOut());
      window.location.assign(`${mvcBaseUrl()}/Account/Login`);
    };
    return (
      <div className="launcher-auth">
        <h3>Signed in</h3>
        <p className="sub">
          <strong>{claims.name}</strong> — {claims.serverRole ?? claims.role} (MVC sign-in)
          {claims.role === "admin" ? " — can edit and approve" : " — read-only"}
        </p>
        <button type="button" className="btn btn-sm" onClick={() => void onSignOut()}>
          Sign out
        </button>
      </div>
    );
  }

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

  // The two launcher sections. The dynamic section derives from
  // the panel manifest: it starts from the built-in fallback
  // entities (so it renders even with the MVC app down) and
  // re-derives when the manifest load settles.
  const [sections, setSections] = useState(launcherSections);
  useEffect(() => {
    let live = true;
    void loadMvcManifest(mvcBaseUrl()).then(() => {
      if (live) setSections(launcherSectionsForUser());
    });
    // The signed-in user's panel set shapes the sections too:
    // when the profile lands, re-derive through it (a regular
    // user sees the standard defaults; a supervisor also sees
    // the management panels).
    void loadCurrentUserProfile(mvcBaseUrl()).then(() => {
      if (live) setSections(launcherSectionsForUser());
    });
    return () => {
      live = false;
    };
  }, []);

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
  const openDynamic = (entityKey: string | undefined) => {
    if (entityKey) openMvcMaster(entityKey);
    props.onNavigate?.();
  };
  const openRelatedCreate = (entityKey: string) => {
    openMvcEntityEdit(entityKey, null);
    props.onNavigate?.();
  };
  // The related-entities block: the ACTIVE panel's entity's
  // relations (empty for non-MVC panels and relation-less
  // entities — the block then renders nothing).
  const relatedEntries = launcherRelatedEntries(panels.find((p) => p.id === activePanelId));
  // The SCHEMA related-entities group (Dec 24, 2026, Phase 3):
  // the same active panel's entity in the canonical schema —
  // relations in both directions, including entities the MVC
  // manifest does not host (they open as direct entity panels).
  // Pure selection lives in schema/related-entities.ts.
  const activePanel = panels.find((p) => p.id === activePanelId);
  const schemaRelatedEntries = relatedEntriesForPanelKey(
    getEntitySchema(),
    activePanel?.recordKind ?? activePanel?.panelId,
  );
  const openSchemaRelated = (entityKey: string) => {
    openSchemaEntity(getEntitySchema(), entityKey);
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
        {sections.certified.map((p) => (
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

      <div className="launcher-dynamic">
        <h3>MVC panels</h3>
        {manifestStatusMessage(mvcManifestStatus()) && (
          <p className="sub launcher-manifest-note" role="status">
            {manifestStatusMessage(mvcManifestStatus())}
          </p>
        )}
        <nav className="launcher-panels" aria-label="MVC panels">
          {sections.dynamic.map((p) => (
            <button
              key={p.id}
              type="button"
              className={p.id === activePanelId ? "btn btn-sm btn-primary on" : "btn btn-sm btn-outline-secondary"}
              onClick={() => openDynamic(p.recordKind)}
            >
              {p.title}
            </button>
          ))}
        </nav>
      </div>

      {relatedEntries.length > 0 && (
        <div className="launcher-related">
          <h3>Related</h3>
          <ul>
            {relatedEntries.map((entry) => (
              <li key={entry.field}>
                <button type="button" onClick={() => openDynamic(entry.entity)}>
                  <span>{entry.title}</span>
                  <span className="sub">via {entry.field}</span>
                </button>
                <button type="button" className="launcher-related-create" onClick={() => openRelatedCreate(entry.entity)}>
                  {entry.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {schemaRelatedEntries.length > 0 && (
        <div className="launcher-related launcher-schema-related">
          <h3>Schema relations</h3>
          <ul>
            {schemaRelatedEntries.map((entry) => (
              <li key={`${entry.direction}-${entry.entityKey}-${entry.field}`}>
                <button type="button" onClick={() => openSchemaRelated(entry.entityKey)}>
                  <span>{entry.title}</span>
                  <span className="sub">
                    {entry.direction === "outgoing" ? "via" : "referenced by"} {entry.field}
                    {entry.mvcEntity ? "" : " · direct"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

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
            {!viewportMobile && (
              <button
                type="button"
                role="menuitem"
                aria-pressed={layoutMode === "stacked"}
                className={layoutMode === "stacked" ? "on" : undefined}
                onClick={() => {
                  dispatch(layoutModeChanged("stacked"));
                  props.onMenuOpenChange(false);
                  props.onNavigate?.();
                }}
              >
                Stacked layout{layoutMode === "stacked" ? " ✓" : ""}
              </button>
            )}
            {!viewportMobile && (
              <button
                type="button"
                role="menuitem"
                aria-pressed={layoutMode === "overlay"}
                className={layoutMode === "overlay" ? "on" : undefined}
                onClick={() => {
                  dispatch(layoutModeChanged("overlay"));
                  props.onMenuOpenChange(false);
                  props.onNavigate?.();
                }}
              >
                Overlay layout{layoutMode === "overlay" ? " ✓" : ""}
              </button>
            )}
          </div>
        )}
      </div>

    </aside>
  );
}
