// ------------------------------------------------------ log bridge
// The write path for the library log (Dec 24, 2026): library code
// outside React components (the manifest loader, the panel
// bodies' async paths, the Ask client/executor, the binding)
// records events through libraryLog; the host store registers
// its dispatch once at startup (store.ts). Before registration
// (early startup, unit tests that never register), entries are
// dropped silently — logging must never break the library.
//
// NEW file (Dec 24, 2026). Reintegration inventory:
// DELIVERY-ask-layer.md, "For Copilot reintegration".

import { logAppended, type LogKind } from "./logSlice";

type LogDispatch = (action: ReturnType<typeof logAppended>) => unknown;

let dispatchRef: LogDispatch | null = null;

/** Called once by the host store module after the store exists. */
export function registerLogDispatch(dispatch: LogDispatch): void {
  dispatchRef = dispatch;
}

/** Append one timestamped entry to the library log. */
export function libraryLog(kind: LogKind, message: string): void {
  if (!dispatchRef) return;
  try {
    dispatchRef(logAppended({ at: new Date().toISOString(), kind, message }));
  } catch {
    // A logging failure must never take the library down.
  }
}
