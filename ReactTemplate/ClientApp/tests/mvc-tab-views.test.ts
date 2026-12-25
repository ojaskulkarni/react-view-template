// MVC tab-view tests (Dec 24, 2026): pin the TABBED layout mode
// behavior of the MVC panels at the level the repo tests
// everything else — the pure rules the binding composes. The
// binding's openPanel is exactly viewPanelAction (focus-or-add)
// + panelAddPlacement (where an added panel lands), and the edit
// body's save path is exactly panelSaveOutcomeFor +
// notifyMvcChanged + closePanel; Dockview's own tab rendering is
// the framework's job and is not re-tested here (the stance of
// engine.test.ts).
//
// The tabbed rules under test:
//   - an edit opened from a master ADDS with no position, so it
//     stacks as a tab in the active group — the master's group,
//     because the click just made the master active;
//   - re-opening the same record FOCUSES the existing tab
//     (one record, one panel — never a duplicate tab);
//   - a save that lands ("changed") notifies the entity's
//     masters and the edit panel closes, so a later open of the
//     same record adds a FRESH tab instead of focusing a stale
//     one;
//   - docked mode is the contrast: the same open places the edit
//     in its own group right of the master.

import { describe, expect, test } from "bun:test";
import {
  panelAddPlacement,
  sanitizeViewPanels,
  viewPanelAction,
  type ViewPanelDescriptor,
} from "../src/panels/engine";
import {
  mvcEntityEditDescriptor,
  mvcEntityFor,
  mvcEntityMasterDescriptor,
  notifyMvcChanged,
  panelSaveOutcomeFor,
  subscribeMvcChanged,
} from "../src/panels/mvc-core";
import { mvcContactEditDescriptor } from "../src/panels/mvc-contacts-core";
import { BUILTIN_USERS_ENTITY } from "../src/panels/mvc-manifest";

type OpenPlan =
  | { action: "focus"; panelId: string }
  | { action: "add"; panelId: string; position?: { direction: "right"; referencePanel: string } };

/** The binding's openPanel decision, composed from the two pure
 * rules it is built from (binding.tsx). */
function openPlan(
  openIds: readonly string[],
  descriptor: ViewPanelDescriptor,
  mode: "tabbed" | "docked",
  activeId: string | null,
): OpenPlan {
  const decision = viewPanelAction(openIds, descriptor);
  if (decision.action === "focus") return { action: "focus", panelId: decision.panelId };
  return { action: "add", panelId: decision.panelId, ...panelAddPlacement(mode, activeId, descriptor.id) };
}

const usersMaster = mvcEntityMasterDescriptor(BUILTIN_USERS_ENTITY);
const usersEdit3 = mvcEntityEditDescriptor(BUILTIN_USERS_ENTITY, 3, "Priya Nair");
const usersEditNew = mvcEntityEditDescriptor(BUILTIN_USERS_ENTITY, null);

describe("tabbed mode: an edit opens as a tab in the master's group", () => {
  test("the add carries NO position — Dockview stacks it as a tab in the active group", () => {
    expect(panelAddPlacement("tabbed", usersMaster.id, usersEdit3.id)).toEqual({});
    const plan = openPlan([usersMaster.id], usersEdit3, "tabbed", usersMaster.id);
    expect(plan).toEqual({ action: "add", panelId: "mvc-edit-users-3" });
    expect("position" in plan).toBe(false);
  });

  test("the create form stacks the same way", () => {
    const plan = openPlan([usersMaster.id], usersEditNew, "tabbed", usersMaster.id);
    expect(plan).toEqual({ action: "add", panelId: "mvc-edit-users-new" });
  });

  test("a related entity's create panel (the create-link path) stacks as a tab too", () => {
    // The users master's "+ Add contact" link opens the CONTACTS
    // create panel through the same opener; in tabbed mode it is
    // the same add-with-no-position.
    const contactsCreate = mvcContactEditDescriptor(null);
    const plan = openPlan([usersMaster.id], contactsCreate, "tabbed", usersMaster.id);
    expect(plan).toEqual({ action: "add", panelId: "mvc-contact-edit-new" });
  });
});

describe("tabbed mode: re-open focuses the existing tab — never a duplicate", () => {
  test("the same record focuses; a different record adds its own tab", () => {
    const open = [usersMaster.id, usersEdit3.id];
    expect(openPlan(open, usersEdit3, "tabbed", usersEdit3.id)).toEqual({
      action: "focus",
      panelId: "mvc-edit-users-3",
    });
    const usersEdit2 = mvcEntityEditDescriptor(BUILTIN_USERS_ENTITY, 2, "Sam Lee");
    expect(openPlan(open, usersEdit2, "tabbed", usersEdit3.id)).toEqual({
      action: "add",
      panelId: "mvc-edit-users-2",
    });
  });

  test("the shared create tab focuses on a second New", () => {
    const open = [usersMaster.id, usersEditNew.id];
    expect(openPlan(open, usersEditNew, "tabbed", usersMaster.id).action).toBe("focus");
  });

  test("the contacts POC edit behaves identically in tabbed mode", () => {
    const edit = mvcContactEditDescriptor(5, "Taylor Reed");
    expect(openPlan(["view-mvc-contacts"], edit, "tabbed", "view-mvc-contacts")).toEqual({
      action: "add",
      panelId: "mvc-contact-edit-5",
    });
    expect(openPlan(["view-mvc-contacts", edit.id], edit, "tabbed", edit.id).action).toBe("focus");
  });

  test("tabbed descriptors survive a layout save/restore round trip", () => {
    const panels = [usersMaster, usersEdit3, usersEditNew];
    expect(sanitizeViewPanels(JSON.parse(JSON.stringify(panels)))).toEqual(panels);
  });
});

describe("docked mode is the contrast: the edit gets its own group right of the master", () => {
  test("panelAddPlacement places docked adds right of the active panel", () => {
    expect(panelAddPlacement("docked", usersMaster.id, usersEdit3.id)).toEqual({
      position: { direction: "right", referencePanel: "view-mvc-users" },
    });
    const plan = openPlan([usersMaster.id], usersEdit3, "docked", usersMaster.id);
    expect(plan).toEqual({
      action: "add",
      panelId: "mvc-edit-users-3",
      position: { direction: "right", referencePanel: "view-mvc-users" },
    });
  });

  test("no position when nothing is active, or when adding the active panel itself", () => {
    expect(panelAddPlacement("docked", null, usersEdit3.id)).toEqual({});
    expect(panelAddPlacement("docked", usersEdit3.id, usersEdit3.id)).toEqual({});
    expect(panelAddPlacement("tabbed", null, usersEdit3.id)).toEqual({});
  });
});

describe("the tabbed save flow, composed from the edit body's rules", () => {
  test("save closes the edit tab and refreshes the master; a later open adds a fresh tab", () => {
    const users = BUILTIN_USERS_ENTITY;
    let openIds: string[] = [usersMaster.id];

    // Open the edit from the master: a tab is added.
    expect(openPlan(openIds, usersEdit3, "tabbed", usersMaster.id).action).toBe("add");
    openIds = [...openIds, usersEdit3.id];

    // The masters subscribe per entity: the users master hears a
    // users change; a contacts master does not.
    let usersReloads = 0;
    let contactsReloads = 0;
    const offUsers = subscribeMvcChanged(users, () => {
      usersReloads += 1;
    });
    const offContacts = subscribeMvcChanged(mvcEntityFor("contacts")!, () => {
      contactsReloads += 1;
    });

    // The save POST answers with the users change signal: the
    // outcome is "changed", the bus notifies, the body closes
    // its panel.
    const headers = { get: (name: string) => (name === "HX-Trigger" ? "users:changed" : null) };
    expect(panelSaveOutcomeFor(users, headers)).toBe("changed");
    notifyMvcChanged(users);
    expect(usersReloads).toBe(1);
    expect(contactsReloads).toBe(0);
    openIds = openIds.filter((id) => id !== usersEdit3.id);

    // Opening the record again adds a FRESH tab — the closed one
    // is never focused back into existence.
    expect(openPlan(openIds, usersEdit3, "tabbed", usersMaster.id).action).toBe("add");

    offUsers();
    offContacts();
  });

  test("a validation answer keeps the tab open: outcome 'form', no notify, no close", () => {
    const users = BUILTIN_USERS_ENTITY;
    const headers = { get: (_name: string) => null };
    expect(panelSaveOutcomeFor(users, headers)).toBe("form");
    // The body re-renders the returned form in the SAME tab —
    // the panel id stays open and a re-open would focus it.
    const openIds = [usersMaster.id, usersEdit3.id];
    expect(openPlan(openIds, usersEdit3, "tabbed", usersMaster.id).action).toBe("focus");
  });
});
