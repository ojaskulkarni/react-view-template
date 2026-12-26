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
import autoMergeLevel2 from "redux-persist/lib/stateReconciler/autoMergeLevel2";
import type { PersistConfig } from "redux-persist";
import authReducer from "./authSlice";
import layoutReducer from "./layoutSlice";
import { registerLogDispatch } from "./log";
import logReducer from "./logSlice";
import panelDataReducer from "./panelDataSlice";
import refreshQueueReducer from "./refreshQueueSlice";
import uiReducer from "./uiSlice";
import { registerRefreshQueueHost } from "../panels/refresh-queue";
import { setCurrentShellVisibility } from "../panels/shell-visibility";

// CJS/ESM interop: redux-persist's Babel-transpiled storage and
// autoMergeLevel2 subpaths can arrive in Vite 8 as
// `{ default: export }` namespaces instead of the exported value.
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

/** The root state shape, from the combined reducer (defined
 * here, ahead of the store, so the persist config below can
 * name it without a circular reference through the store). */
export type RootState = ReturnType<typeof rootReducer>;

type StateReconciler = Exclude<
  NonNullable<PersistConfig<RootState>["stateReconciler"]>,
  false
>;

function isStateReconciler(value: unknown): value is StateReconciler {
  return typeof value === "function";
}

/** redux-persist's CJS subpath can arrive through Vite as a
 * `{ default: function }` namespace instead of the function. */
export function resolvePersistStateReconciler(value: unknown): StateReconciler {
  if (isStateReconciler(value)) return value;
  if (typeof value === "object" && value !== null && "default" in value && isStateReconciler(value.default)) {
    return value.default;
  }
  throw new Error("redux-persist autoMergeLevel2 did not resolve to a callable reconciler.");
}

const stateReconciler = resolvePersistStateReconciler(autoMergeLevel2);

const persistConfig: PersistConfig<RootState> = {
  key: "rvt-layout",
  version: 1,
  storage,
  whitelist: ["layout"],
  // autoMergeLevel2, NOT redux-persist's default level 1
  // (Dec 25, 2026 fix): level 1 hard-replaces the whole layout
  // slice with the persisted object, so a payload saved by an
  // older build — written before a slice field existed — comes
  // back with that field undefined, and the first reader of the
  // new field crashes the shell on load (the visibility round's
  // blank page: payloads from before Dec 25, 2026 have no
  // `visibility`, and selectShellCategoryVisible read
  // `visibility[category]` on undefined). Level 2 merges one
  // level deeper, so fields the payload predates fall back to
  // the slice's initial state. New layout fields are therefore
  // safe to add without a persist version bump, as long as
  // their initial values are the right defaults for old users.
  stateReconciler,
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

export type AppDispatch = typeof store.dispatch;

export const useAppDispatch: () => AppDispatch = useDispatch;
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;
