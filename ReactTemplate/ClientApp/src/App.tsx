// ------------------------------------------------------------ app
// Composition: header band, then the two-part surface — the
// Launcher on the left, the Dockview panel surface filling the
// main area. Providers live in main.tsx (Redux + PersistGate +
// TanStack Query); this component owns only the frame and the
// pieces of host state the parts share:
//
//   - engineRef: the PanelEngineFacade the surface assigns on
//     ready; the launcher opens/focuses panels through it.
//   - menuOpen: the launcher's layout overlay menu — lifted here
//     so the binding's Escape rule can see that an overlay is
//     open (an open overlay takes Escape first).
//   - the launcher drawer (below): its open state lives in the
//     ui slice (session-only, never persisted).
//
// Step 4 adds the access gate: a CONTACT has no console access
// (SPEC role model), so a contact sign-in replaces the panel
// surface with a clear no-access state — the launcher stays
// reachable, so signing out / switching users is always one
// click away (the column when nothing is open, the drawer
// through the toggle when panels are).
//
// Launcher placement (Dec 23, 2026): the launcher's place is
// DERIVED from the open-panel count (layoutSlice's
// launcherPlacement), at every width. Nothing open → the
// launcher is the left column, exactly as the shell always
// behaved — that is the state where the user needs it to open
// something. One or more panels open → no column is rendered
// and no layout space is reserved for it: a small floating
// "☰ Panels" toggle overlays the surface, and tapping it opens
// the SAME launcher in an overlay drawer above the surface.
// (STARTUP_CONFIG opens three panels, so a fresh launch starts
// behind the toggle.) The drawer closes on a launcher pick (the
// launcher's onNavigate), on a backdrop tap, on the toggle, and
// on Escape — which it takes ahead of the binding's panel close
// by riding the same overlayOpen channel as the layout menu.
// When the last open panel closes, the placement flips back and
// the column returns (an open drawer is forgotten with it).
//
// Single-mode split (Dec 25, 2026, PanelHost 0.6.0): in the
// SINGLE layout mode the placement is the column ALWAYS
// (layoutSlice's launcherPlacementInMode, read through
// selectLauncherPlacementInMode): the launcher list is the
// master half of a master-detail split and the one open panel
// renders to its right in the surface the flex row already
// gives it — no new frame code, the column simply stops
// stepping aside. On a mobile viewport the effective mode is
// tabbed, so the split never presents there: the count rule
// above stands and the launcher opens as the overlay drawer,
// the standard responsive pattern (Material / Fluent do the
// same: permanent drawer on desktop, overlay on mobile).
//
// Mobile shell (Dec 23, 2026): at or under MOBILE_BREAKPOINT_PX
// the presentation mode is tabbed, never the saved docked mode.
// This component owns the measurement: a matchMedia listener
// keeps the ui slice's viewportMobile current (session-only,
// never persisted), and the binding derives the effective
// layout mode from it. The launcher placement above is NOT part
// of the mobile shell — it applies at desktop widths too, and
// the 52px placeholder bar the mobile shell first shipped was
// removed the same day the placement rule landed: the floating
// toggle replaces it.
//
// Portrait (Dec 23, 2026, later): in a portrait viewport
// (height ≥ width — a phone or tablet held upright, a tall
// window) the header band is not rendered at all: vertical
// space is the scarce axis there, and the band's title earns
// nothing. The shell is a flex column, so the unmounted header
// leaves no gap — the body takes the full viewport height.
// Landscape renders the band exactly as before. The
// measurement is a second matchMedia listener beside the
// width one, landing in the ui slice's viewportPortrait
// (session-only, like its sibling).
//
// Floating Ask (Dec 24, 2026, later): Ask is a floating
// Dockview panel (agent/AskPanel.tsx), not a launcher block.
// This component renders its entry point — the floating "Ask"
// button at the surface's lower right, shown while the panel
// is closed (and never for a contact sign-in or a hidden Ask
// surface). Clicking opens/focuses the panel through the
// openers, the Dashboard Template's button/panel pairing.
//
// Movable drawer (Dec 23, 2026, later): the launcher drawer
// can be dragged by the handle strip at its top and parked
// anywhere on screen. The dragged offset lives in the ui
// slice (launcherDrawerPos, session-only, clamped by the
// reducer so the drawer always stays reachable); closing and
// reopening keeps it, and the placement flip back to the
// column forgets it.

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from "react";
import type { PanelEngineFacade } from "./panels/engine";
import { Launcher } from "./panels/Launcher";
import { PanelSurface } from "./panels/binding";
import { ASK_PANEL_DESCRIPTOR, openAskPanel } from "./panels/openers";
import { askSettings, loadAskDiscovery } from "./agent/ask-client";
import { askSurfaceMode, type AskSurfaceMode } from "./agent/ask-core";
import { identityLabel, isContact, issueServerToken } from "./auth/claims";
import { loadCurrentUserProfile } from "./panels/user-profile";
import { selectClaims, signedIn } from "./store/authSlice";
import { MOBILE_BREAKPOINT_PX, selectLauncherPlacementInMode, selectPanels, selectShellVisibility } from "./store/layoutSlice";
import {
  launcherDrawerChanged,
  launcherDrawerMoved,
  launcherDrawerPositionReset,
  selectLauncherDrawerOpen,
  selectLauncherDrawerPos,
  selectViewportPortrait,
  viewportMobileChanged,
  viewportPortraitChanged,
  type LauncherDrawerPosition,
} from "./store/uiSlice";
import { useAppDispatch, useAppSelector } from "./store/store";

export default function App(): ReactElement {
  const dispatch = useAppDispatch();
  const engineRef = useRef<PanelEngineFacade | null>(null);
  const launcherToggleRef = useRef<HTMLButtonElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const claims = useAppSelector(selectClaims);
  // The placement the frame renders (Dec 25, 2026, 0.6.0):
  // the mode-aware rule — in SINGLE mode the launcher stays
  // the left column beside the one open panel (the
  // master-detail split); every other presentation follows the
  // open-panel count, and on a mobile viewport the effective
  // mode is tabbed, so single's split never applies there and
  // the drawer rule stands.
  const placement = useAppSelector(selectLauncherPlacementInMode);
  // The floating Ask button (Dec 24, 2026): shown while the Ask
  // panel is closed (the Dashboard Template's pairing — the
  // button and the panel take turns), and never when the host's
  // Ask settings hide the surface. The settings arrive with the
  // Ask discovery fetch; until it lands the button shows (the
  // default surface is "shown").
  const askPanelOpen = useAppSelector((s) => selectPanels(s).some((p) => p.id === ASK_PANEL_DESCRIPTOR.id));
  // The runtime Ask VISIBILITY toggle (Dec 25, 2026): the
  // layout menu's "Show: Ask" checkbox (the layout slice's
  // visibility state, seeded from the host's Shell config).
  // Hidden ⇒ no button — and the toggle's hide already closed
  // the panel itself (the launcher's close pass), so Ask is
  // simply absent until it is shown again. Independent of the
  // server-side Ask Surface setting below: either one hides
  // the button.
  const askShown = useAppSelector((s) => selectShellVisibility(s).ask);
  const [askSurface, setAskSurface] = useState<AskSurfaceMode>("shown");
  useEffect(() => {
    let live = true;
    void loadAskDiscovery().then(() => {
      if (live) setAskSurface(askSurfaceMode(askSettings()));
    });
    return () => {
      live = false;
    };
  }, []);

  // The SERVER identity (Dec 24, 2026): when the MVC host has
  // authenticated the user (its cookie session), /Account/Me
  // returns that user — install it as the shell's claims, so
  // the header and the launcher show the real signed-in user
  // and every role gate follows the MVC role (supervisor →
  // admin/edit, regular → read-only). The demo sign-in then
  // never renders (authView in claims.ts): it remains only
  // where no MVC user is authenticated — the standalone shell
  // and local/dev — where the profile fetch finds nobody and
  // claims stay null. The profile load is the cached module
  // call the launcher also makes; this effect adds only the
  // claims hand-off.
  useEffect(() => {
    let live = true;
    void loadCurrentUserProfile().then((profile) => {
      if (live && profile) dispatch(signedIn(issueServerToken(profile)));
    });
    return () => {
      live = false;
    };
  }, [dispatch]);
  const drawerOpen = useAppSelector(selectLauncherDrawerOpen);
  const drawerPos = useAppSelector(selectLauncherDrawerPos);
  const viewportPortrait = useAppSelector(selectViewportPortrait);
  const contactBlocked = isContact(claims);

  // The viewport measurements: one matchMedia listener each
  // for the app's life, dispatching only on a crossing (the
  // reducers store the same value harmlessly, but the
  // listeners' change events already fire only then).
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT_PX}px)`);
    const apply = () => dispatch(viewportMobileChanged(query.matches));
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [dispatch]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(orientation: portrait)");
    const apply = () => dispatch(viewportPortraitChanged(query.matches));
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [dispatch]);

  const closeDrawer = useCallback(() => {
    dispatch(launcherDrawerChanged(false));
    setMenuOpen(false);
    requestAnimationFrame(() => launcherToggleRef.current?.focus());
  }, [dispatch]);

  // The column returning (the last open panel closed) unmounts
  // the drawer; forget it was open, so the next panel opened
  // starts from the toggle, closed — and forget where it was
  // dragged to, so it comes back at its default spot.
  useEffect(() => {
    if (placement !== "column") return;
    if (drawerOpen) {
      dispatch(launcherDrawerChanged(false));
      setMenuOpen(false);
      requestAnimationFrame(() => {
        document.querySelector<HTMLButtonElement>(".launcher-layout .dropdown-toggle")?.focus();
      });
    }
    if (drawerPos) dispatch(launcherDrawerPositionReset());
  }, [placement, drawerOpen, drawerPos, dispatch]);

  // ------------------------------------------------ drawer drag
  // The drawer's handle starts a drag: pointer moves on the
  // window dispatch launcherDrawerMoved candidates (the reducer
  // clamps them against the bounds measured at drag start),
  // pointer up ends it. Only the handle carries the handler,
  // so the launcher's own buttons and scrolling never start
  // a drag. The position mirror lets a second drag continue
  // from where the last one parked the drawer.

  const drawerRef = useRef<HTMLDivElement | null>(null);
  const drawerPosRef = useRef<LauncherDrawerPosition | null>(null);
  useEffect(() => {
    drawerPosRef.current = drawerPos;
  }, [drawerPos]);

  const onDrawerHandlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const drawerEl = drawerRef.current;
    if (!drawerEl) return;
    e.preventDefault();
    const base = drawerPosRef.current ?? { x: 0, y: 0 };
    const startX = e.clientX;
    const startY = e.clientY;
    const bounds = {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      drawerWidth: drawerEl.offsetWidth,
      drawerHeight: drawerEl.offsetHeight,
    };
    const onMove = (ev: PointerEvent) => {
      dispatch(
        launcherDrawerMoved({
          x: base.x + (ev.clientX - startX),
          y: base.y + (ev.clientY - startY),
          ...bounds,
        }),
      );
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Escape closes the drawer — but the layout menu inside it
  // outranks it: with the menu open, the launcher's own Escape
  // listener closes the menu and this one stands down. Either
  // way the binding's panel close is held off through
  // overlayOpen below.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (menuOpen) return;
      closeDrawer();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeDrawer, drawerOpen, menuOpen]);

  return (
    <div className="app-shell">
      {!viewportPortrait && (
        <header className="app-header">
          <div>
            <h1>React View Template</h1>
            <p className="sub">List panels over a .NET MVC portal — Dockview surface, Redux-persisted layout, TanStack Query data.</p>
          </div>
          {identityLabel(claims) && (
            <p className="app-identity sub">
              Signed in as <strong>{identityLabel(claims)}</strong>
            </p>
          )}
        </header>
      )}
      <div className="app-body">
        {placement === "column" ? (
          <Launcher engineRef={engineRef} menuOpen={menuOpen} onMenuOpenChange={setMenuOpen} />
        ) : (
          <>
            {!drawerOpen && (
              <>
                <div
                  className="launcher-edge-reveal"
                  aria-hidden="true"
                  onPointerEnter={(event) => {
                    if (event.pointerType === "mouse") dispatch(launcherDrawerChanged(true));
                  }}
                />
                <button
                  ref={launcherToggleRef}
                  type="button"
                  className="launcher-toggle"
                  aria-expanded={drawerOpen}
                  aria-label="Show the panels launcher"
                  onClick={() => dispatch(launcherDrawerChanged(true))}
                >
                  <span aria-hidden="true">☰</span>
                  <span>Panels</span>
                </button>
              </>
            )}
            {drawerOpen && (
              <>
                <div className="launcher-backdrop" onClick={closeDrawer} />
                <div
                  className="launcher-drawer"
                  ref={drawerRef}
                  style={
                    drawerPos
                      ? { transform: `translate(${drawerPos.x}px, ${drawerPos.y}px)` }
                      : undefined
                  }
                >
                  <div
                    className="launcher-drawer-handle"
                    title="Drag to move the launcher"
                    onPointerDown={onDrawerHandlePointerDown}
                  />
                  <Launcher
                    engineRef={engineRef}
                    menuOpen={menuOpen}
                    onMenuOpenChange={setMenuOpen}
                    onNavigate={closeDrawer}
                  />
                </div>
              </>
            )}
          </>
        )}
        {!contactBlocked && !askPanelOpen && askSurface !== "hidden" && askShown && (
          <button
            type="button"
            className="ask-fab"
            aria-label="Open Ask panel"
            onClick={() => openAskPanel()}
          >
            <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path
                d="M2 3.5A1.5 1.5 0 0 1 3.5 2h9A1.5 1.5 0 0 1 14 3.5v6a1.5 1.5 0 0 1-1.5 1.5H7l-3.6 2.7c-.3.2-.8 0-.8-.4V3.5Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
            <span>Ask</span>
          </button>
        )}
        {contactBlocked ? (
          <section className="panel-section no-access">
            <div className="section-banner">No access</div>
            <p style={{ marginTop: 10 }}>
              Signed in as <strong>{claims?.name}</strong> — a contact account. Contacts request a small-business
              setup; they don&rsquo;t use this console. Sign out in the launcher and pick the admin or the
              read-only user to look around.
            </p>
          </section>
        ) : (
          <PanelSurface engineRef={engineRef} overlayOpen={menuOpen || drawerOpen} />
        )}
      </div>
    </div>
  );
}
