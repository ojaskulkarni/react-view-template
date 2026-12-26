// --------------------------------------------------------- facade
// The module-level handle on the panel engine's facade, for panel
// CONTENT. The launcher receives the facade as a prop (App owns
// the ref), but panel bodies are mounted by Dockview — there is
// no prop path into them — so the binding publishes the facade
// here on ready (and re-publishes it on the StrictMode effect
// replay, exactly mirroring the engineRef handling in
// binding.tsx). Bodies import { facadeRef } and open/focus panels
// through it; they never import dockview.
//
// Also here: the unsaved-edit registry. A body with an in-progress
// row edit marks its panel dirty; the binding's ONE close path
// consults the registry before closing a dirty panel and asks
// first (user-friendliness item 4: closing a panel with unsaved
// edits asks before discarding them).

import type { PanelEngineFacade } from "./engine";

export const facadeRef: { current: PanelEngineFacade | null } = { current: null };

const dirtyPanels = new Set<string>();
const dirtyListeners = new Set<() => void>();

function notifyDirtyPanels(): void {
  dirtyListeners.forEach((listener) => listener());
}

/** Mark (or clear) a panel as holding unsaved edits. Bodies call
 * this from an effect keyed on their dirty state. */
export function setPanelDirty(panelId: string, dirty: boolean): void {
  const wasDirty = dirtyPanels.has(panelId);
  if (wasDirty === dirty) return;
  if (dirty) dirtyPanels.add(panelId);
  else dirtyPanels.delete(panelId);
  notifyDirtyPanels();
}

export function isPanelDirty(panelId: string): boolean {
  return dirtyPanels.has(panelId);
}

export function subscribePanelDirty(listener: () => void): () => void {
  dirtyListeners.add(listener);
  return () => dirtyListeners.delete(listener);
}
