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
//   - drawerOpen: the mobile launcher drawer (below).
//
// Step 4 adds the access gate: a CONTACT has no console access
// (SPEC role model), so a contact sign-in replaces the panel
// surface with a clear no-access state — the launcher stays, so
// signing out / switching users is always one click away.
//
// Mobile shell (Dec 23, 2026): at or under MOBILE_BREAKPOINT_PX
// the launcher column would eat a phone's width, so the host
// swaps it for a slim placeholder bar (a "☰ Panels" toggle) and
// renders the SAME launcher in an overlay drawer above the
// surface; the surface gets the full width. This component owns
// the measurement: a matchMedia listener keeps the ui slice's
// viewportMobile current (session-only, never persisted), and
// the binding derives the effective layout mode from it —
// tabbed on mobile, the saved mode on desktop. The drawer
// closes on a launcher pick (the launcher's onNavigate), on a
// backdrop tap, on the placeholder toggle, and on Escape —
// which it takes ahead of the binding's panel close by riding
// the same overlayOpen channel as the layout menu.

import { useEffect, useRef, useState, type ReactElement } from "react";
import type { PanelEngineFacade } from "./panels/engine";
import { Launcher } from "./panels/Launcher";
import { PanelSurface } from "./panels/binding";
import { isContact } from "./auth/claims";
import { selectClaims } from "./store/authSlice";
import { MOBILE_BREAKPOINT_PX } from "./store/layoutSlice";
import { selectViewportMobile, viewportMobileChanged } from "./store/uiSlice";
import { useAppDispatch, useAppSelector } from "./store/store";

export default function App(): ReactElement {
  const dispatch = useAppDispatch();
  const engineRef = useRef<PanelEngineFacade | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const claims = useAppSelector(selectClaims);
  const viewportMobile = useAppSelector(selectViewportMobile);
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

  // Widening back to desktop unmounts the drawer; forget it was
  // open, so narrowing again starts from the placeholder, closed.
  useEffect(() => {
    if (!viewportMobile) setDrawerOpen(false);
  }, [viewportMobile]);

  const closeDrawer = () => {
    setDrawerOpen(false);
    setMenuOpen(false);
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
      setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, menuOpen]);

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>React View Template</h1>
        <p className="sub">List panels over a .NET MVC portal — Dockview surface, Redux-persisted layout, TanStack Query data.</p>
      </header>
      <div className="app-body">
        {viewportMobile ? (
          <>
            <div className="launcher-placeholder">
              <button
                type="button"
                aria-expanded={drawerOpen}
                aria-label={drawerOpen ? "Hide the panels launcher" : "Show the panels launcher"}
                onClick={() => (drawerOpen ? closeDrawer() : setDrawerOpen(true))}
              >
                <span aria-hidden="true">☰</span>
                <span>Panels</span>
              </button>
            </div>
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
        ) : (
          <Launcher engineRef={engineRef} menuOpen={menuOpen} onMenuOpenChange={setMenuOpen} />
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
