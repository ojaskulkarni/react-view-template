// ----------------------------------------------------------- main
// Entry: providers + styles, then the app. Order matters twice
// over — PersistGate holds the first render until the persisted
// layout has rehydrated (so the panel surface mounts once, with
// the saved state, honoring the startup-config vs saved-state
// rule), and dockview's stylesheet loads before the template's
// own so the template wins ties.
//
// Styles: dockview's theme CSS comes from the `dockview` package
// itself; responsive.css is the template's responsive system
// (transplanted from PayLedger); shell.css is the app frame.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { PersistGate } from "redux-persist/integration/react";
import { QueryClientProvider } from "@tanstack/react-query";
import "dockview-react/dist/styles/dockview.css";
import "./styles/responsive.css";
import "./styles/shell.css";
import App from "./App";
import { persistor, store } from "./store/store";
import { queryClient } from "./data/queryClient";

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("main.tsx: no #root element in index.html");

createRoot(rootEl).render(
  <StrictMode>
    <Provider store={store}>
      <PersistGate loading={null} persistor={persistor}>
        <QueryClientProvider client={queryClient}>
          <App />
        </QueryClientProvider>
      </PersistGate>
    </Provider>
  </StrictMode>,
);
