// ---------------------------------------------------------- store
// The Redux Toolkit store. Three slices: layout (persisted with
// redux-persist under a VERSIONED key, "persist:rvt-layout",
// persist version 1 — a future payload shape change bumps the
// version instead of wedging on old state, and the engine's own
// parse functions remain the second line of defense), auth and ui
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
import uiReducer from "./uiSlice";

// CJS/ESM interop: redux-persist/lib/storage is Babel-transpiled CJS
// (`exports.__esModule = true; exports.default = ...`), which Vite 8 /
// Node ESM imports as `{ default: WebStorage }` without unwrapping.
const storage: WebStorage =
  typeof (rawStorage as Partial<WebStorage>).getItem === "function"
    ? rawStorage
    : (rawStorage as unknown as { default: WebStorage }).default;

const rootReducer = combineReducers({
  layout: layoutReducer,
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

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export const useAppDispatch: () => AppDispatch = useDispatch;
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;
