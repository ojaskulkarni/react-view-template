// ---------------------------------------------------------- store
// The Redux Toolkit store. Five slices: layout (persisted with
// redux-persist under a VERSIONED key, "persist:rvt-layout",
// persist version 1 — a future payload shape change bumps the
// version instead of wedging on old state, and the engine's own
// parse functions remain the second line of defense), panelData
// (the session fragment cache + per-panel loading flags —
// Dec 24, 2026; deliberately NOT persisted, see panelDataSlice.ts),
// auth and ui
// (step 4: session state, deliberately NOT persisted — see
// authSlice.ts for the reasoning; the persist whitelist below is
// what enforces it).
//
// PersistGate (main.tsx) holds rendering until rehydration lands,
// so the panel surface mounts once, with the final saved state:
// STARTUP_CONFIG on first launch, the saved envelope after that
// (the startup-config vs saved-state rule — layoutSlice.ts).

import { combineReducers, configureStore } from "@reduxjs/toolkit";
import { useDispatch, useSelector, type TypedUseSelectorHook } from "react-redux";
import {
  FLUSH,
  PAUSE,
  PERSIST,
  PURGE,
  REGISTER,
  REHYDRATE,
  persistReducer,
  persistStore,
  type Persistor,
  type WebStorage,
} from "redux-persist";
import rawStorage from "redux-persist/lib/storage";
import authReducer from "./authSlice";
import layoutReducer from "./layoutSlice";
import { registerLogDispatch } from "./log";
import logReducer from "./logSlice";
import panelDataReducer from "./panelDataSlice";
import refreshQueueReducer from "./refreshQueueSlice";
import uiReducer from "./uiSlice";
import { registerRefreshQueueHost } from "../panels/refresh-queue";
import { setCurrentShellVisibility } from "../panels/shell-visibility";

// CJS/ESM interop: redux-persist/lib/storage is Babel-transpiled CJS
// (`exports.__esModule = true; exports.default = ...`), which Vite 8 /
// Node ESM imports as `{ default: WebStorage }` without unwrapping.
const storage: WebStorage =
  typeof (rawStorage as Partial<WebStorage>).getItem === "function"
    ? rawStorage
    : (rawStorage as unknown as { default: WebStorage }).default;

const rootReducer = combineReducers({
  layout: layoutReducer,
  panelData: panelDataReducer,
  refreshQueue: refreshQueueReducer,
  log: logReducer,
  auth: authReducer,
  ui: uiReducer,
});

const persistConfig = {
  key: "rvt-layout",
  version: 1,
  storage,
  whitelist: ["layout"],
};

const persistedReducer = persistReducer(persistConfig, rootReducer);

export const store = configureStore({
  reducer: persistedReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        // redux-persist's own actions carry non-serializable
        // payloads by design; everything else stays checked.
        ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
      },
    }),
});

export const persistor: Persistor = persistStore(store);

// The library log's write path (store/log.ts): module-level
// library code records events through the store's dispatch.
registerLogDispatch(store.dispatch);

// The refresh queue's worker (panels/refresh-queue.ts) drives
// its jobs through the same store.
registerRefreshQueueHost({
  dispatch: (action) => store.dispatch(action as never),
  getState: () => store.getState(),
});

// The shell-visibility mirror (panels/shell-visibility.ts): the
// module-level open paths (the typed openers, the schema
// openers, the Ask executor) read the current visibility
// through it — they have no store handle. The layout slice is
// the source of truth; this subscription mirrors it into the
// module on every change (reference-compared, so unrelated
// dispatches cost nothing), seeded once here so a rehydrated
// persisted state is mirrored before anything opens.
let mirroredVisibility = store.getState().layout.visibility;
setCurrentShellVisibility(mirroredVisibility);
store.subscribe(() => {
  const next = store.getState().layout.visibility;
  if (next !== mirroredVisibility) {
    mirroredVisibility = next;
    setCurrentShellVisibility(next);
  }
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export const useAppDispatch: () => AppDispatch = useDispatch;
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;
