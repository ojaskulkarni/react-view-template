// -------------------------------------------------------- openers
// The typed open helpers (BINDING-NOTES step 3 left these for
// step 4): every cross-panel navigation in the app goes through
// one of these, so a record always opens under the engine's
// deterministic id (viewPanelIdForRecord — one record, one panel,
// never a duplicate) with a FULL descriptor the binding registers
// (recordKind / recordId ride along and survive a layout restore
// through the engine's sanitizeViewPanels).
//
// Redux-first rule: when an opener also selects something (the
// workflow's business), the selection is dispatched BEFORE the
// panel opens/focuses, so the body never renders a frame against
// the previous selection.

import { viewPanelIdForRecord, type ViewPanelDescriptor } from "./engine";
import { mvcBaseUrl, mvcContactEditDescriptor } from "./mvc-contacts-core";
import {
  mvcEntityEditDescriptor,
  mvcEntityFor,
  mvcEntityMasterDescriptor,
} from "./mvc-core";
import { loadMvcManifest } from "./mvc-manifest";
import { facadeRef } from "./facade";
import {
  currentShellVisibility,
  panelShownInShell,
  shellCategoryOfPanel,
  SHELL_CATEGORY_LABELS,
} from "./shell-visibility";
import { libraryLog } from "../store/log";
import { PANEL_REGISTRY, registryPanel } from "../store/layoutSlice";
import { communicationBusinessSelected, workflowBusinessSelected } from "../store/uiSlice";
import type { AppDispatch } from "../store/store";

function open(descriptor: ViewPanelDescriptor): void {
  // The VISIBILITY gate (Dec 25, 2026): every typed opener
  // funnels through here, so an open of a panel whose shell
  // category is currently hidden (the layout menu's toggles /
  // the host's Shell config) is a no-op — a hidden category's
  // panels cannot be opened until the category is shown again.
  // The mirror in shell-visibility.ts carries the current
  // state to this module-level path (everything shown until
  // the store's first sync — the pre-visibility behavior).
  if (!panelShownInShell(descriptor, currentShellVisibility())) {
    libraryLog(
      "panel",
      `Open of panel ${descriptor.id} ("${descriptor.title}") skipped: ${SHELL_CATEGORY_LABELS[shellCategoryOfPanel(descriptor)]} are hidden in this shell.`,
    );
    return;
  }
  facadeRef.current?.openPanel(descriptor);
}

/** Open (or focus) one of the registered hosted panels. */
export function openRegisteredPanel(panelId: string): void {
  const descriptor = registryPanel(panelId) ?? PANEL_REGISTRY.find((p) => p.id === panelId);
  if (descriptor) open(descriptor);
}

/** The Ask panel's descriptor (Dec 24, 2026): a FLOATING panel
 * — it opens over the surface as a movable, resizable Dockview
 * floating group (the binding floats `floating` descriptors in
 * every layout mode) and stays open while the user works. The
 * Ask panel is deliberately NOT in PANEL_REGISTRY: it has no
 * launcher entry — the shell's floating Ask button (App.tsx)
 * is its one entry point, the Dashboard Template's
 * button/panel pairing. */
export const ASK_PANEL_DESCRIPTOR: ViewPanelDescriptor = {
  id: "view-ask",
  kind: "panel",
  title: "Ask",
  panelId: "ask",
  floating: true,
};

let askContextPanelId: string | null = null;

/** The panel that was active immediately before Ask opened. Ask is
 * a floating window, so its own activation must not replace the
 * user's working panel as the target for contextual requests. */
export function activeAskContextPanelId(): string | null {
  return facadeRef.current?.lastDockedPanelId?.() ?? askContextPanelId;
}

/** Open (or focus) the floating Ask panel — the floating Ask
 * button's action. Focus-or-create by the deterministic id:
 * clicking the button with Ask already open focuses it. */
export function openAskPanel(): void {
  const active = facadeRef.current?.activePanelId?.();
  askContextPanelId = facadeRef.current?.lastDockedPanelId?.() ??
    (active && active !== ASK_PANEL_DESCRIPTOR.id ? active : askContextPanelId);
  open(ASK_PANEL_DESCRIPTOR);
}

/** A business name is a link to the business's record: name,
 * workflow progress, contacts, periods, history — editable in
 * place for an admin. */
export function openBusinessRecord(business: { id: number; name: string }): void {
  open({
    id: viewPanelIdForRecord("business", business.id),
    kind: "record",
    title: business.name,
    recordKind: "business",
    recordId: business.id,
  });
}

/** A contact name is a link to the contact's record. */
export function openContactRecord(contact: { id: number; name: string }): void {
  open({
    id: viewPanelIdForRecord("contact", contact.id),
    kind: "record",
    title: contact.name,
    recordKind: "contact",
    recordId: contact.id,
  });
}

/** Show one business's workflow: select the business, then open
 * (or focus) the workflow panel. Used by period rows, business
 * records, businesses rows, and search results alike — the way
 * back is the Periods panel, one launcher click or the workflow
 * panel's own Back button away. */
export function openWorkflowForBusiness(dispatch: AppDispatch, businessId: number): void {
  dispatch(workflowBusinessSelected(businessId));
  openRegisteredPanel("workflow");
}

/** Show one business's communication history: set the
 * Communication panel's business filter, then open (or focus)
 * the panel. Same Redux-first rule as the workflow opener. */
export function openCommunicationForBusiness(dispatch: AppDispatch, businessId: number): void {
  dispatch(communicationBusinessSelected(businessId));
  openRegisteredPanel("communication");
}

/** Open (or focus) the MVC Contacts edit form for one record —
 * or the empty form for a new contact (contactId null). The edit
 * form is its OWN Dockview panel beside the master (never a
 * modal, never a page load, never a replacement of the master);
 * its deterministic id (mvc-contacts-core) makes a second open of
 * the same record focus the panel that is already there. */
export function openMvcContactEdit(contactId: number | null, name?: string): void {
  openMvcEntityEdit("contacts", contactId, name);
}

/** Open (or focus) an MVC entity's MASTER panel — the launcher's
 * dynamic section calls this with the manifest entity's key. The
 * descriptor is the full dynamic one (mvc-core): the master is
 * not in the certified registry, so a bare {id, title} open could
 * not resolve it. */
export function openMvcMaster(entityKey: string): void {
  // Warm the panel manifest (fetched once, then cached) so the
  // master body that mounts next resolves its fragment URL
  // through the MVC app's declaration; the body awaits the same
  // load, and the built-in fallback covers a failed fetch.
  void loadMvcManifest(mvcBaseUrl());
  const entity = mvcEntityFor(entityKey);
  if (entity) open(mvcEntityMasterDescriptor(entity));
}

/** Open (or focus) an MVC entity's edit form for one record — or
 * the empty form for a new record (recordId null) — in its OWN
 * Dockview panel beside the master, focus-or-create by its
 * deterministic id. Also the related-entity create path: a
 * master's data-open-create link names the RELATED entity's key,
 * and this opens that entity's create panel. Contacts keeps its
 * POC-era panel ids (mvc-contacts-core); every other entity uses
 * the generic ids (mvc-core). */
export function openMvcEntityEdit(entityKey: string, recordId: number | null, name?: string): void {
  // Warm the panel manifest (fetched once, then cached) so the
  // edit body that mounts next resolves its fragment URL
  // through the MVC app's declaration; the body awaits the same
  // load, and the built-in fallback covers a failed fetch.
  void loadMvcManifest(mvcBaseUrl());
  if (entityKey === "contacts") {
    open(mvcContactEditDescriptor(recordId, name));
    return;
  }
  const entity = mvcEntityFor(entityKey);
  if (entity) open(mvcEntityEditDescriptor(entity, recordId, name));
}

/** Bring an already-open panel forward (the "way back"). */
export function focusPanel(panelId: string): void {
  facadeRef.current?.focusPanel(panelId);
}
