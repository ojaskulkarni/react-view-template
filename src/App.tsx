// ------------------------------------------------------------ app
// Composition: header band, then the two-part surface — the
// Launcher on the left, the Dockview panel surface filling the
// main area. Providers live in main.tsx (Redux + PersistGate +
// TanStack Query); this component owns only the frame and the two
// pieces of host state the parts share:
//
//   - engineRef: the PanelEngineFacade the surface assigns on
//     ready; the launcher opens/focuses panels through it.
//   - menuOpen: the launcher's layout overlay menu — lifted here
//     so the binding's Escape rule can see that an overlay is
//     open (an open overlay takes Escape first).
//
// Step 4 adds the access gate: a CONTACT has no console access
// (SPEC role model), so a contact sign-in replaces the panel
// surface with a clear no-access state — the launcher stays, so
// signing out / switching users is always one click away.

import { useRef, useState, type ReactElement } from "react";
import type { PanelEngineFacade } from "./panels/engine";
import { Launcher } from "./panels/Launcher";
import { PanelSurface } from "./panels/binding";
import { isContact } from "./auth/claims";
import { selectClaims } from "./store/authSlice";
import { useAppSelector } from "./store/store";

export default function App(): ReactElement {
  const engineRef = useRef<PanelEngineFacade | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const claims = useAppSelector(selectClaims);
  const contactBlocked = isContact(claims);

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>React View Template</h1>
        <p className="sub">List panels over a .NET MVC portal — Dockview surface, Redux-persisted layout, TanStack Query data.</p>
      </header>
      <div className="app-body">
        <Launcher engineRef={engineRef} menuOpen={menuOpen} onMenuOpenChange={setMenuOpen} />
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
          <PanelSurface engineRef={engineRef} overlayOpen={menuOpen} />
        )}
      </div>
    </div>
  );
}
