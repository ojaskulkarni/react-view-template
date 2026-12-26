// ----------------------------------------------------------- main
// Entry: providers + styles, then the app. Order matters twice
// over — PersistGate holds the first render until the persisted
// layout has rehydrated (so the panel surface mounts once, with
// the saved state, honoring the startup-config vs saved-state
// rule), and the stylesheets load base-first — Bootstrap, then
// dockview, then the template's own — so the template wins ties.
//
// Styles: Bootstrap 5 is the base layer (step 5); dockview's
// theme CSS comes from the `dockview-react` package;
// responsive.css is the template's responsive system
// (transplanted from PayLedger); shell.css is the app frame.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { PersistGate } from "redux-persist/integration/react";
import { QueryClientProvider } from "@tanstack/react-query";
import "bootstrap/dist/css/bootstrap.min.css";
// Bootstrap 5's JS bundle (Dec 25, 2026, PanelHost 0.6.0):
// the shell's menus are Bootstrap dropdowns (the launcher's
// Layout menu, the panels' ExportMenu) whose open state
// Bootstrap owns through its data API (data-bs-toggle). The
// bundle (Popper included) is imported for that behavior
// only — no other Bootstrap JS components are wired up.
import "bootstrap/dist/js/bootstrap.bundle.min.js";
import "dockview-react/dist/styles/dockview.css";
import "./styles/responsive.css";
import "./styles/shell.css";
import "./styles/mvc-contacts.css";
import App from "./App";
import { persistor, store } from "./store/store";
import { queryClient } from "./data/queryClient";
import { startPanelEvents } from "./panels/panel-events";

// The server push channel (Dec 24, 2026): change notifications
// arrive over a native WebSocket and route into the changed
// bus → refresh queue path (panels/panel-events.ts). Started
// once, here; it reconnects on its own and never blocks the
// shell when the MVC app is unreachable.
startPanelEvents();

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("main.tsx: no #root element in index.html");

createRoot(rootEl).render(
  <StrictMode>
    <Provider store={store}>
      <PersistGate
        loading={
          <div className="app-startup-loading" role="status" aria-live="polite">
            <span className="app-startup-spinner" aria-hidden="true" />
            <span>Loading saved workspace…</span>
          </div>
        }
        persistor={persistor}
      >
        <QueryClientProvider client={queryClient}>
          <App />
        </QueryClientProvider>
      </PersistGate>
    </Provider>
  </StrictMode>,
);
