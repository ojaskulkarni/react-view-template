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

import { useEffect, useRef, useState, type ReactElement } from "react";
import type { PanelEngineFacade } from "./panels/engine";
import { Launcher } from "./panels/Launcher";
import { PanelSurface } from "./panels/binding";
import { isContact } from "./auth/claims";
import { selectClaims } from "./store/authSlice";
import { MOBILE_BREAKPOINT_PX, selectLauncherPlacement } from "./store/layoutSlice";
import {
  launcherDrawerChanged,
  selectLauncherDrawerOpen,
  viewportMobileChanged,
} from "./store/uiSlice";
import { useAppDispatch, useAppSelector } from "./store/store";

export default function App(): ReactElement {
  const dispatch = useAppDispatch();
  const engineRef = useRef<PanelEngineFacade | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const claims = useAppSelector(selectClaims);
  const placement = useAppSelector(selectLauncherPlacement);
  const drawerOpen = useAppSelector(selectLauncherDrawerOpen);
  const contactBlocked = isContact(claims);

  // The viewport measurement: one matchMedia listener for the
  // app's life, dispatching only on a crossing (the reducer
  // stores the same value harmlessly, but the listener's change
  // event already fires only then).
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT_PX}px)`);
    const apply = () => dispatch(viewportMobileChanged(query.matches));
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [dispatch]);

  const closeDrawer = () => {
    dispatch(launcherDrawerChanged(false));
    setMenuOpen(false);
  };

  // The column returning (the last open panel closed) unmounts
  // the drawer; forget it was open, so the next panel opened
  // starts from the toggle, closed.
  useEffect(() => {
    if (placement === "column" && drawerOpen) {
      dispatch(launcherDrawerChanged(false));
      setMenuOpen(false);
    }
  }, [placement, drawerOpen, dispatch]);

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
      dispatch(launcherDrawerChanged(false));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, menuOpen, dispatch]);

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>React View Template</h1>
        <p className="sub">List panels over a .NET MVC portal — Dockview surface, Redux-persisted layout, TanStack Query data.</p>
      </header>
      <div className="app-body">
        {placement === "column" ? (
          <Launcher engineRef={engineRef} menuOpen={menuOpen} onMenuOpenChange={setMenuOpen} />
        ) : (
          <>
            {!drawerOpen && (
              <button
                type="button"
                className="launcher-toggle"
                aria-expanded={drawerOpen}
                aria-label="Show the panels launcher"
                onClick={() => dispatch(launcherDrawerChanged(true))}
              >
                <span aria-hidden="true">☰</span>
                <span>Panels</span>
              </button>
            )}
            {drawerOpen && (
              <>
                <div className="launcher-backdrop" onClick={closeDrawer} />
                <div className="launcher-drawer">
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
