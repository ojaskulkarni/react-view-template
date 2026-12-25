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
// Movable drawer (Dec 23, 2026, later): the launcher drawer
// can be dragged by the handle strip at its top and parked
// anywhere on screen. The dragged offset lives in the ui
// slice (launcherDrawerPos, session-only, clamped by the
// reducer so the drawer always stays reachable); closing and
// reopening keeps it, and the placement flip back to the
// column forgets it.

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from "react";
import type { PanelEngineFacade } from "./panels/engine";
import { Launcher } from "./panels/Launcher";
import { PanelSurface } from "./panels/binding";
import { isContact } from "./auth/claims";
import { selectClaims } from "./store/authSlice";
import { MOBILE_BREAKPOINT_PX, selectLauncherPlacement } from "./store/layoutSlice";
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
  const [menuOpen, setMenuOpen] = useState(false);
  const claims = useAppSelector(selectClaims);
  const placement = useAppSelector(selectLauncherPlacement);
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

  const closeDrawer = () => {
    dispatch(launcherDrawerChanged(false));
    setMenuOpen(false);
  };

  // The column returning (the last open panel closed) unmounts
  // the drawer; forget it was open, so the next panel opened
  // starts from the toggle, closed — and forget where it was
  // dragged to, so it comes back at its default spot.
  useEffect(() => {
    if (placement !== "column") return;
    if (drawerOpen) {
      dispatch(launcherDrawerChanged(false));
      setMenuOpen(false);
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
      dispatch(launcherDrawerChanged(false));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, menuOpen, dispatch]);

  return (
    <div className="app-shell">
      {!viewportPortrait && (
        <header className="app-header">
          <h1>React View Template</h1>
          <p className="sub">List panels over a .NET MVC portal — Dockview surface, Redux-persisted layout, TanStack Query data.</p>
        </header>
      )}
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
