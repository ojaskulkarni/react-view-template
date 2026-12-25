// --------------------------------------------- mvc contacts core
// The Contacts-pinned face of the generic MVC panel machinery
// (mvc-core.ts). The POC (Dec 24, 2026) built this logic for
// contacts alone; the multi-entity build generalized it into
// mvc-core, parameterized by the manifest entity. What remains
// here is contacts' historical identity — the panel ids and
// hosted-view keys the POC shipped with (a saved layout from the
// POC era restores against these) — plus thin wrappers that pin
// the generic builders to the contacts entity, so existing
// callers and tests keep their shape.
//
// The design, in one paragraph: the ReactTemplate MVC app serves
// the SAME two forms two ways — full pages standalone, and
// layout-free fragments in panel mode (?panel=1 / X-Panel: 1).
// The master panel hosts the master fragment; its Open / New
// controls open the edit fragment in a NEW Dockview panel beside
// it (never a modal, never a page load, never a replacement of
// the master). Panel identity is deterministic — one record, one
// edit panel — so opening a record whose edit panel is already
// open focuses it instead of duplicating it (the engine's reuse
// rule, via the facade). A panel-mode save never answers with a
// redirect: success returns the updated list fragment plus the
// HX-Trigger change signal, which the edit body turns into a bus
// notification; the master body reloads its fragment on the bus.
// Layout persistence stores only descriptors (panel key +
// recordKind + recordId) — never HTML; a restored panel
// re-fetches its fragment, and a restored edit panel whose record
// was since deleted reads the action's 404 as "no longer exists".
//
// The fragment URLs are NOT hardcoded (Dec 24, 2026): the MVC
// app declares its panels in a manifest (GET /Panels/Manifest —
// mvc-manifest.ts), and the builders resolve through the
// manifest's contacts entity when it has loaded, falling back to
// the built-in entity when it has not (the MVC app down, or an
// older build without the endpoint). The values a builder
// produces are the same either way — the manifest is the same
// declaration, served.

import type { ViewPanelDescriptor } from "./engine";
import {
  mvcBaseUrl,
  mvcEntityEditUrl,
  mvcEntityFor,
  mvcEntityMasterUrl,
  mvcEntityResultsUrl,
  notifyMvcChanged,
  panelSaveOutcomeFor,
  subscribeMvcChanged,
} from "./mvc-core";
import { BUILTIN_CONTACTS_ENTITY, type MvcPanelEntity } from "./mvc-manifest";

/** The master panel's deterministic id (the dynamic launcher
 * entry's — it matches mvc-core's mvcMasterPanelId("contacts")). */
export const MVC_CONTACTS_PANEL_ID = "view-mvc-contacts";
/** The master panel's hosted-view key (ViewPanel dispatches on
 * it) — the POC's key, kept so POC-era saved layouts restore. */
export const MVC_CONTACTS_PANEL_KEY = "mvc-contacts";
/** The edit panel's hosted-view key — the POC's key, likewise. */
export const MVC_CONTACT_EDIT_PANEL_KEY = "mvc-contact-edit";
/** The change event the MVC app signals on a panel-mode save or
 * delete (the HX-Trigger header's value) — the built-in value;
 * panelSaveOutcome reads the live one from the manifest entity
 * when it has loaded (see contactsEntity below). */
export const CONTACTS_CHANGED_EVENT = BUILTIN_CONTACTS_ENTITY.changedEvent;

export { mvcBaseUrl };

/** The contacts entity the builders resolve through: the
 * manifest's declaration when it has loaded, the built-in
 * fallback otherwise (mvc-manifest.ts). */
function contactsEntity(): MvcPanelEntity {
  return mvcEntityFor(BUILTIN_CONTACTS_ENTITY.key) ?? BUILTIN_CONTACTS_ENTITY;
}

/** The master fragment URL: search form + New + list, no layout. */
export function mvcMasterUrl(base: string, query?: string): string {
  return mvcEntityMasterUrl(base, contactsEntity(), query);
}

/** The results-list fragment URL (the master panel's list region,
 * when a caller wants just the list). */
export function mvcResultsUrl(base: string, query?: string): string {
  return mvcEntityResultsUrl(base, contactsEntity(), query);
}

/** The edit fragment URL: the record's form, or the empty form
 * for a new contact (contactId null). */
export function mvcEditUrl(base: string, contactId: number | null): string {
  return mvcEntityEditUrl(base, contactsEntity(), contactId);
}

/** The edit panel's deterministic id: one record, one panel; one
 * shared "new contact" panel (the engine's one-form-one-panel
 * rule for the create case). The POC's id shape, kept. */
export function mvcContactEditPanelId(contactId: number | null): string {
  return contactId == null ? "mvc-contact-edit-new" : `mvc-contact-edit-${contactId}`;
}

/** The master panel's descriptor — the object the launcher's
 * DYNAMIC section derives for the contacts entity (mvc-core's
 * mvcEntityMasterDescriptor) apart from the hosted-view key: this
 * one carries the POC's "mvc-contacts" key so a POC-era layout
 * and a fresh open render through the same body registration. */
export function mvcContactsMasterDescriptor(): ViewPanelDescriptor {
  return {
    id: MVC_CONTACTS_PANEL_ID,
    kind: "panel",
    title: "Contacts POC",
    panelId: MVC_CONTACTS_PANEL_KEY,
    recordKind: "contacts",
  };
}

/** An edit panel's descriptor. Only identity rides in it — panel
 * key + recordId — never content: a restored panel re-fetches its
 * fragment from the MVC app (see the header note). */
export function mvcContactEditDescriptor(contactId: number | null, name?: string): ViewPanelDescriptor {
  const descriptor: ViewPanelDescriptor = {
    id: mvcContactEditPanelId(contactId),
    kind: "panel",
    title: contactId == null ? "New contact" : (name ?? `Contact #${contactId}`),
    panelId: MVC_CONTACT_EDIT_PANEL_KEY,
    recordKind: "contacts",
  };
  if (contactId != null) descriptor.recordId = contactId;
  return descriptor;
}

/** What a panel-mode form POST's response means for contacts:
 * "changed" — the save/delete landed (the HX-Trigger signal says
 * so) and the body is the updated list fragment; "form" — the
 * response is the edit form again (validation errors ride in
 * it). The generic rule, pinned to the contacts entity. */
export function panelSaveOutcome(headers: { get(name: string): string | null }): "changed" | "form" {
  return panelSaveOutcomeFor(contactsEntity(), headers);
}

// ------------------------------------------------- changed bus
// The contacts bus is the generic per-entity bus (mvc-core)
// pinned to the contacts entity: an edit panel saved or deleted
// a contact; every open contacts master panel reloads its list.

export function subscribeContactsChanged(listener: () => void): () => void {
  return subscribeMvcChanged(contactsEntity(), listener);
}

export function notifyContactsChanged(): void {
  notifyMvcChanged(contactsEntity());
}
