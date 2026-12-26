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
//      startup config), Close all panels (every DOCKED panel
//      through the facade's closeAllDockedPanels — the floating
//      Ask panel is not the docked layout's to close), the
//      layout mode switch — Tabbed / Docked / Stacked / Overlay
//      (Dec 24, 2026: stacked and overlay are the Dashboard
//      Template's other modes, ported) and Single (Dec 25,
//      2026: one docked panel at a time — an open replaces the
//      panel that was open; the mode also governs panels opened
//      after startup) — and, below a second separator, the
//      VISIBILITY checkboxes (Dec 25, 2026, PanelHost 0.5.0):
//      one per shell surface (Ask / Predefined / MVC / Direct
//      entity / Charts), toggling the layout slice's visibility
//      state. A checkbox is NOT a navigation pick — the menu
//      stays open across flips, and a hide closes the
//      category's open panels through the facade's one close
//      path (shell-visibility.ts carries the rules). The
//      sections above render through the same visibility
//      filter, and the manifest load below seeds the state
//      from the host's startup "Shell" configuration until the
//      user's first toggle. The menu uses Bootstrap 5 dropup
//      styling with React as the single owner of its open state;
//      the launcher's lists (Related / Schema relations / Open
//      panels) are Bootstrap list groups — the shell's menus
//      and lists are Bootstrap 5 markup throughout. (A Back
//      button sat above this menu from 0.4.0 to 0.6.0; 0.7.0
//      removed it — Back is a panel-level control now, in the
//      panel header's actions in every mode, per Ojas's
//      placement rule: "on panel where applicable, not in
//      layout." The history it walks is unchanged.) On a
//      mobile viewport only
//      Tabbed is rendered among the modes: the presentation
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

import { useCallback, useEffect, useRef, useState, type MutableRefObject, type ReactElement } from "react";
import {
  layoutMenuFocusIndex,
  openViewEntriesFromPanels,
  type PanelEngineFacade,
} from "./engine";
import { launcherRelatedEntries, launcherSections, mvcBaseUrl } from "./mvc-core";
import { getEntitySchema } from "../schema/entity-schema";
import { relatedEntriesForPanelKey } from "../schema/related-entities";
import { openSchemaEntity } from "../schema/schema-openers";
import { loadMvcManifest, manifestStatusMessage, mvcManifestShell, mvcManifestStatus } from "./mvc-manifest";
import {
  SHELL_CATEGORIES,
  SHELL_CATEGORY_LABELS,
  filterOpenEntriesByVisibility,
  filterSectionsByVisibility,
  panelIdsToCloseForHiddenCategory,
  type ShellCategory,
} from "./shell-visibility";
import { launcherSectionsForUser, loadCurrentUserProfile, signOutOfServer } from "./user-profile";
import { openMvcEntityEdit, openMvcMaster } from "./openers";
import {
  dockAllRequested,
  layoutModeChanged,
  layoutReset,
  selectActivePanelId,
  selectLayoutMode,
  selectPanels,
  selectShellVisibility,
  shellVisibilityChanged,
  shellVisibilitySeeded,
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
  /** A panel or open-panel entry was opened/focused. The host
   * passes this when the launcher is in the overlay drawer, to
   * close the drawer after navigation. Layout actions keep the
   * drawer open so focus can return to the Layout button. */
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
  const visibility = useAppSelector(selectShellVisibility);
  const openEntries = openViewEntriesFromPanels(panels, activePanelId);
  // The open-panels list as SHOWN (Dec 25, 2026, PanelHost
  // 0.6.0): the visibility filter reaches the LIST too, not
  // only the sections it offers — a panel restored from a
  // saved layout can be open while its category is hidden (the
  // "saved layout wins" rule), and a hidden category's panels
  // do not appear in the left panel's list view either. Hide
  // means hide everywhere.
  const visibleOpenEntries = filterOpenEntriesByVisibility(openEntries, panels, visibility);
  const { menuOpen, onMenuOpenChange } = props;
  const layoutDropdownRef = useRef<HTMLDivElement | null>(null);
  const layoutButtonRef = useRef<HTMLButtonElement | null>(null);
  const layoutMenuRef = useRef<HTMLUListElement | null>(null);
  const layoutMenuFocusEdgeRef = useRef<"first" | "last">("first");
  const restoreLayoutFocusRef = useRef(false);
  const [menuMaxHeight, setMenuMaxHeight] = useState<number | null>(null);

  // The two launcher sections. The dynamic section derives from
  // the panel manifest: it starts from the built-in fallback
  // entities (so it renders even with the MVC app down) and
  // re-derives when the manifest load settles.
  const [sections, setSections] = useState(launcherSections);
  useEffect(() => {
    let live = true;
    void loadMvcManifest(mvcBaseUrl()).then(() => {
      if (!live) return;
      setSections(launcherSectionsForUser());
      // The STARTUP shell visibility (Dec 25, 2026): the
      // manifest document's "shell" member — the host's "Shell"
      // configuration — seeds the layout slice's visibility.
      // The seed applies only until the user's first runtime
      // toggle (the slice enforces it); a manifest that never
      // loaded seeds nothing and everything stays shown.
      const shell = mvcManifestShell();
      if (shell) dispatch(shellVisibilitySeeded(shell));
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
  }, [dispatch]);

  const layoutMenuItems = useCallback(
    () =>
      Array.from(
        layoutMenuRef.current?.querySelectorAll<HTMLButtonElement>("[role='menuitem'], [role='menuitemcheckbox']") ?? [],
      ).filter((item) => !item.disabled),
    [],
  );
  const openLayoutMenu = useCallback((edge: "first" | "last") => {
    layoutMenuFocusEdgeRef.current = edge;
    restoreLayoutFocusRef.current = false;
    onMenuOpenChange(true);
  }, [onMenuOpenChange]);
  const closeLayoutMenu = useCallback((restoreFocus: boolean) => {
    restoreLayoutFocusRef.current = restoreFocus;
    onMenuOpenChange(false);
  }, [onMenuOpenChange]);

  useEffect(() => {
    if (!menuOpen) {
      if (restoreLayoutFocusRef.current) {
        restoreLayoutFocusRef.current = false;
        requestAnimationFrame(() => layoutButtonRef.current?.focus());
      }
      return;
    }
    const frame = requestAnimationFrame(() => {
      const items = layoutMenuItems();
      const target = layoutMenuFocusEdgeRef.current === "last" ? items.at(-1) : items[0];
      target?.focus();
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      closeLayoutMenu(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [closeLayoutMenu, layoutMenuItems, menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const updateAvailableHeight = () => {
      const top = layoutButtonRef.current?.getBoundingClientRect().top ?? 0;
      setMenuMaxHeight(Math.max(0, Math.min(360, window.innerHeight * 0.6, window.innerHeight - 16, top - 8)));
    };
    updateAvailableHeight();
    window.addEventListener("resize", updateAvailableHeight);
    return () => window.removeEventListener("resize", updateAvailableHeight);
  }, [menuOpen]);

  // The Layout menu uses Bootstrap's dropup styling but React
  // owns its state. Outside presses close it; checkbox clicks
  // stay open, while Escape and layout picks restore focus.
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !layoutDropdownRef.current?.contains(event.target)) {
        closeLayoutMenu(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [closeLayoutMenu, menuOpen]);

  // The sections as SHOWN (Dec 25, 2026): the user-profile
  // filter shaped `sections`; the shell VISIBILITY filter
  // (shell-visibility.ts) removes the hidden categories'
  // entries on top of it. The two filters are independent
  // layers — the profile set says what this user MAY open
  // (PanelHostAuth's authority), visibility says what the
  // shell currently shows.
  const visibleSections = filterSectionsByVisibility(sections, visibility);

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
  // Pure selection lives in schema/related-entities.ts. The
  // VISIBILITY filter (Dec 25, 2026) drops the entries whose
  // open target's category is hidden — an MVC entry while MVC
  // is hidden, a direct entry while Direct Entity is hidden —
  // so the block never offers an open the shell has turned off
  // (the openers no-op those opens as the second line).
  const activePanel = panels.find((p) => p.id === activePanelId);
  const schemaRelatedEntries = relatedEntriesForPanelKey(
    getEntitySchema(),
    activePanel?.recordKind ?? activePanel?.panelId,
  ).filter((entry) => (entry.mvcEntity ? visibility.mvc : visibility.direct));
  const openSchemaRelated = (entityKey: string) => {
    openSchemaEntity(getEntitySchema(), entityKey);
    props.onNavigate?.();
  };
  const focus = (panelId: string) => {
    props.engineRef.current?.focusPanel(panelId);
    props.onNavigate?.();
  };
  // A visibility toggle (Dec 25, 2026 — the layout menu's
  // checkboxes): flip the category's flag in the layout slice
  // (which also marks the state user-set, so the startup seed
  // stops applying), and on a HIDE close the category's open
  // panels through the facade's one close path — the pure rule
  // in shell-visibility.ts names the targets, the dirty guard
  // applies exactly as for a manual close. Deliberately NOT a
  // navigation pick: the menu STAYS OPEN (toggling is a
  // multi-flip act) and onNavigate is not called, and nothing
  // here touches the envelope or the arrangement — a toggle
  // never rebuilds the layout (the no-flicker rule). A show
  // restores the launcher entries only; closed panels are not
  // reopened.
  const toggleCategory = (category: ShellCategory) => {
    const next = !visibility[category];
    dispatch(shellVisibilityChanged({ category, visible: next }));
    if (!next) {
      const facade = props.engineRef.current;
      if (facade) {
        for (const id of panelIdsToCloseForHiddenCategory(panels, category)) {
          facade.closePanel(id);
        }
      }
    }
  };

  return (
    <aside className="launcher">
      <AuthBlock />

      <nav className="launcher-panels" aria-label="Panels">
        {visibleSections.certified.map((p) => (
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

      {visibility.mvc && (
        <div className="launcher-dynamic">
          <h3>MVC panels</h3>
          {manifestStatusMessage(mvcManifestStatus()) && (
            <p className="sub launcher-manifest-note" role="status">
              {manifestStatusMessage(mvcManifestStatus())}
            </p>
          )}
          <nav className="launcher-panels" aria-label="MVC panels">
            {visibleSections.dynamic.map((p) => (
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
      )}

      {/* The related blocks and the open-panels list are
          Bootstrap list groups (Dec 25, 2026, PanelHost 0.6.0 —
          the shell's menus and lists are Bootstrap 5 markup;
          shell.css keeps only the block headings). The MVC
          Related block answers to the MVC visibility toggle
          like every MVC surface: its entries open MVC masters
          and create forms, so while MVC is hidden the block
          does not render (0.6.0 — before this round the block
          rendered unfiltered). The schema-relations entries
          were already filtered per entry above. */}
      {visibility.mvc && relatedEntries.length > 0 && (
        <div className="launcher-related">
          <h3>Related</h3>
          <div className="list-group">
            {relatedEntries.map((entry) => (
              <div key={entry.field} className="list-group-item d-flex gap-2 align-items-stretch py-2 px-2">
                <button
                  type="button"
                  className="btn btn-sm flex-grow-1 text-start d-flex flex-column gap-0"
                  onClick={() => openDynamic(entry.entity)}
                >
                  <span>{entry.title}</span>
                  <span className="sub">via {entry.field}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => openRelatedCreate(entry.entity)}
                >
                  {entry.label}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {schemaRelatedEntries.length > 0 && (
        <div className="launcher-related launcher-schema-related">
          <h3>Schema relations</h3>
          <div className="list-group">
            {schemaRelatedEntries.map((entry) => (
              <button
                key={`${entry.direction}-${entry.entityKey}-${entry.field}`}
                type="button"
                className="list-group-item list-group-item-action d-flex flex-column gap-0 py-2"
                onClick={() => openSchemaRelated(entry.entityKey)}
              >
                <span>{entry.title}</span>
                <span className="sub">
                  {entry.direction === "outgoing" ? "via" : "referenced by"} {entry.field}
                  {entry.mvcEntity ? "" : " · direct"}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {visibleOpenEntries.length > 0 && (
        <div className="launcher-open">
          <h3>Open panels</h3>
          <div className="list-group">
            {visibleOpenEntries.map((e) => (
              <button
                key={e.panelId}
                type="button"
                className={`list-group-item list-group-item-action d-flex flex-column gap-0 py-2${e.active ? " active" : ""}`}
                onClick={() => focus(e.panelId)}
              >
                <span>{e.title}</span>
                {e.detail && <span className="sub">{e.detail}</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="launcher-layout">
        {/* The Layout dropup is controlled by React. Keeping one
            owner for open/close state avoids Bootstrap's event
            handlers racing the shell state when users click it. */}
        <div className="dropdown dropup" ref={layoutDropdownRef}>
          <button
            ref={layoutButtonRef}
            type="button"
            className="btn btn-sm dropdown-toggle w-100"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls="rvt-layout-menu"
            onClick={() => menuOpen ? closeLayoutMenu(true) : openLayoutMenu("first")}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                openLayoutMenu(event.key === "ArrowDown" ? "first" : "last");
              }
            }}
          >
            Layout
          </button>
          <ul
            ref={layoutMenuRef}
            id="rvt-layout-menu"
            className={`launcher-layout-menu w-100${menuOpen ? " show" : ""}`}
            data-bs-popper="static"
            role="menu"
            style={menuOpen && menuMaxHeight !== null ? { maxHeight: `${menuMaxHeight}px` } : undefined}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                closeLayoutMenu(true);
                return;
              }
              const items = layoutMenuItems();
              const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
              const nextIndex = layoutMenuFocusIndex(event.key, currentIndex, items.length);
              if (nextIndex !== null) {
                event.preventDefault();
                event.stopPropagation();
                items[nextIndex]?.focus();
              }
            }}
          >
            <li>
              <button
                type="button"
                className="dropdown-item"
                role="menuitem"
                onClick={() => {
                  dispatch(dockAllRequested());
                  closeLayoutMenu(true);
                }}
              >
                Dock
              </button>
            </li>
            <li>
              <button
                type="button"
                className="dropdown-item"
                role="menuitem"
                onClick={() => {
                  dispatch(layoutReset());
                  closeLayoutMenu(true);
                }}
              >
                Reset layout
              </button>
            </li>
            <li>
              <button
                type="button"
                className="dropdown-item"
                role="menuitem"
                onClick={() => {
                  props.engineRef.current?.closeAllDockedPanels();
                  closeLayoutMenu(true);
                }}
              >
                Close all panels
              </button>
            </li>
            <li>
              <hr className="dropdown-divider" />
            </li>
            <li>
              <button
                type="button"
                className={`dropdown-item${layoutMode === "tabbed" ? " active" : ""}`}
                role="menuitem"
                aria-pressed={layoutMode === "tabbed"}
                onClick={() => {
                  dispatch(layoutModeChanged("tabbed"));
                  closeLayoutMenu(true);
                }}
              >
                Tabbed layout{layoutMode === "tabbed" ? " ✓" : ""}
              </button>
            </li>
            {!viewportMobile && (
              <li>
                <button
                  type="button"
                  className={`dropdown-item${layoutMode === "docked" ? " active" : ""}`}
                  role="menuitem"
                  aria-pressed={layoutMode === "docked"}
                  onClick={() => {
                    dispatch(layoutModeChanged("docked"));
                    closeLayoutMenu(true);
                  }}
                >
                  Docked layout{layoutMode === "docked" ? " ✓" : ""}
                </button>
              </li>
            )}
            {!viewportMobile && (
              <li>
                <button
                  type="button"
                  className={`dropdown-item${layoutMode === "stacked" ? " active" : ""}`}
                  role="menuitem"
                  aria-pressed={layoutMode === "stacked"}
                  onClick={() => {
                    dispatch(layoutModeChanged("stacked"));
                    closeLayoutMenu(true);
                  }}
                >
                  Stacked layout{layoutMode === "stacked" ? " ✓" : ""}
                </button>
              </li>
            )}
            {!viewportMobile && (
              <li>
                <button
                  type="button"
                  className={`dropdown-item${layoutMode === "overlay" ? " active" : ""}`}
                  role="menuitem"
                  aria-pressed={layoutMode === "overlay"}
                  onClick={() => {
                    dispatch(layoutModeChanged("overlay"));
                    closeLayoutMenu(true);
                  }}
                >
                  Overlay layout{layoutMode === "overlay" ? " ✓" : ""}
                </button>
              </li>
            )}
            {!viewportMobile && (
              <li>
                <button
                  type="button"
                  className={`dropdown-item${layoutMode === "single" ? " active" : ""}`}
                  role="menuitem"
                  aria-pressed={layoutMode === "single"}
                  onClick={() => {
                    dispatch(layoutModeChanged("single"));
                    closeLayoutMenu(true);
                  }}
                >
                  Single layout{layoutMode === "single" ? " ✓" : ""}
                </button>
              </li>
            )}
            <li>
              <hr className="dropdown-divider" />
            </li>
            {/* The visibility checkboxes (Dec 25, 2026): one per
                shell surface — Ask, predefined, MVC, direct
                entity, charts. Unlike every other item here, a
                checkbox does NOT close the menu and is NOT a
                navigation pick: toggling several categories in
                a row is the normal use (the dropdown's
                auto-close="outside" is what keeps it open), and
                the layout must not flicker while it happens
                (toggleCategory — no envelope or arrangement
                change rides along; a hide's closes go through
                the facade's normal close path). */}
            {SHELL_CATEGORIES.map((category) => (
              <li key={category}>
                <button
                  type="button"
                  className="dropdown-item"
                  role="menuitemcheckbox"
                  aria-checked={visibility[category]}
                  onClick={() => toggleCategory(category)}
                >
                  Show: {SHELL_CATEGORY_LABELS[category]}
                  {visibility[category] ? " ✓" : ""}
                </button>
              </li>
            ))}
            <li role="presentation" className="launcher-keyboard-help">
              Ctrl+Tab / Ctrl+Shift+Tab switches panels.
            </li>
          </ul>
        </div>
      </div>

    </aside>
  );
}
