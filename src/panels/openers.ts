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
import { facadeRef } from "./facade";
import { registryPanel } from "../store/layoutSlice";
import { communicationBusinessSelected, workflowBusinessSelected } from "../store/uiSlice";
import type { AppDispatch } from "../store/store";

function open(descriptor: ViewPanelDescriptor): void {
  facadeRef.current?.openPanel(descriptor);
}

/** Open (or focus) one of the registered hosted panels. */
export function openRegisteredPanel(panelId: string): void {
  const descriptor = registryPanel(panelId);
  if (descriptor) open(descriptor);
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

/** Bring an already-open panel forward (the "way back"). */
export function focusPanel(panelId: string): void {
  facadeRef.current?.focusPanel(panelId);
}
