// MVC Contacts panel tests (Dec 24, 2026): pin the pure core of
// the ReactTemplate POC panels — the fragment URLs, the
// deterministic panel identities and descriptors (one record, one
// edit panel; layout persistence carries identity only), the
// save-outcome rule (the HX-Trigger change signal, never the
// body), the changed bus, and the launcher registration.

import { describe, expect, test } from "bun:test";
import {
  CONTACTS_CHANGED_EVENT,
  MVC_CONTACTS_PANEL_ID,
  mvcContactEditDescriptor,
  mvcContactEditPanelId,
  mvcContactsMasterDescriptor,
  mvcEditUrl,
  mvcMasterUrl,
  mvcResultsUrl,
  notifyContactsChanged,
  panelSaveOutcome,
  subscribeContactsChanged,
} from "../src/panels/mvc-contacts-core";
import { sanitizeViewPanels } from "../src/panels/engine";
import { launcherSections } from "../src/panels/mvc-core";
import { PANEL_REGISTRY, registryPanel } from "../src/store/layoutSlice";

const BASE = "http://localhost:5180";

describe("fragment URLs", () => {
  test("master URL asks for panel mode and carries the query", () => {
    expect(mvcMasterUrl(BASE)).toBe("http://localhost:5180/Contacts?panel=1");
    expect(mvcMasterUrl(BASE, "harbor")).toBe("http://localhost:5180/Contacts?panel=1&q=harbor");
    expect(mvcMasterUrl(BASE, "  ")).toBe("http://localhost:5180/Contacts?panel=1");
    expect(mvcMasterUrl(BASE, "a b&c")).toBe("http://localhost:5180/Contacts?panel=1&q=a%20b%26c");
  });

  test("results URL mirrors the master URL's query rule", () => {
    expect(mvcResultsUrl(BASE)).toBe("http://localhost:5180/Contacts/Results?panel=1");
    expect(mvcResultsUrl(BASE, "lee")).toBe("http://localhost:5180/Contacts/Results?panel=1&q=lee");
  });

  test("edit URL: a record opens, null creates", () => {
    expect(mvcEditUrl(BASE, 5)).toBe("http://localhost:5180/ContactsEdit/Open/5?panel=1");
    expect(mvcEditUrl(BASE, null)).toBe("http://localhost:5180/ContactsEdit/Create?panel=1");
  });
});

describe("panel identity + descriptors", () => {
  test("edit panel ids are deterministic — one record, one panel", () => {
    expect(mvcContactEditPanelId(5)).toBe("mvc-contact-edit-5");
    expect(mvcContactEditPanelId(5)).toBe(mvcContactEditPanelId(5));
    expect(mvcContactEditPanelId(null)).toBe("mvc-contact-edit-new");
    expect(mvcContactEditPanelId(5)).not.toBe(mvcContactEditPanelId(6));
  });

  test("the master descriptor lives in the launcher's DYNAMIC section, not the certified registry", () => {
    const d = mvcContactsMasterDescriptor();
    expect(d.id).toBe(MVC_CONTACTS_PANEL_ID);
    expect(d.panelId).toBe("mvc-contacts");
    expect(d.recordKind).toBe("contacts");
    // The certified registry no longer carries the MVC panels
    // (Dec 24, 2026: the launcher's two sections).
    expect(registryPanel("mvc-contacts")).toBeUndefined();
    expect(PANEL_REGISTRY.some((p) => p.id === MVC_CONTACTS_PANEL_ID)).toBe(false);
    // The dynamic section derives the same panel — same id and
    // title, the generic hosted-view key, the entity in
    // recordKind.
    const dynamic = launcherSections().dynamic.find((p) => p.id === MVC_CONTACTS_PANEL_ID);
    expect(dynamic).toBeDefined();
    expect(dynamic?.title).toBe(d.title);
    expect(dynamic?.recordKind).toBe("contacts");
    expect(dynamic?.panelId).toBe("mvc-master");
  });

  test("an edit descriptor carries identity only — panel key + recordId, no content", () => {
    const d = mvcContactEditDescriptor(7, "Priya Nair");
    expect(d).toEqual({
      id: "mvc-contact-edit-7",
      kind: "panel",
      title: "Priya Nair",
      panelId: "mvc-contact-edit",
      recordKind: "contacts",
      recordId: 7,
    });
    const fresh = mvcContactEditDescriptor(null);
    expect(fresh.id).toBe("mvc-contact-edit-new");
    expect(fresh.title).toBe("New contact");
    expect("recordId" in fresh).toBe(false);
  });

  test("edit descriptors survive a layout save/restore round trip", () => {
    const panels = [mvcContactsMasterDescriptor(), mvcContactEditDescriptor(7, "Priya Nair"), mvcContactEditDescriptor(null)];
    expect(sanitizeViewPanels(JSON.parse(JSON.stringify(panels)))).toEqual(panels);
  });
});

describe("save outcome", () => {
  const headers = (value: string | null) => ({
    get: (name: string) => (name === "HX-Trigger" ? value : null),
  });

  test("the contacts:changed signal means the save landed", () => {
    expect(panelSaveOutcome(headers(CONTACTS_CHANGED_EVENT))).toBe("changed");
    expect(panelSaveOutcome(headers("other:event, contacts:changed"))).toBe("changed");
  });

  test("no signal means the response is the form again (validation)", () => {
    expect(panelSaveOutcome(headers(null))).toBe("form");
    expect(panelSaveOutcome(headers("other:event"))).toBe("form");
  });
});

describe("contacts-changed bus", () => {
  test("notify reaches subscribers; unsubscribe stops it", () => {
    let count = 0;
    const off = subscribeContactsChanged(() => {
      count += 1;
    });
    notifyContactsChanged();
    expect(count).toBe(1);
    off();
    notifyContactsChanged();
    expect(count).toBe(1);
  });

  test("every subscriber is notified", () => {
    const seen: string[] = [];
    const offA = subscribeContactsChanged(() => seen.push("a"));
    const offB = subscribeContactsChanged(() => seen.push("b"));
    notifyContactsChanged();
    expect(seen).toEqual(["a", "b"]);
    offA();
    offB();
  });
});
