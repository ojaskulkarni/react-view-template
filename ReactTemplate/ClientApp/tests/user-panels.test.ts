// -------------------------------------------- user panels
// The two-user seeded scenario (Dec 24, 2026, UC-35): the
// library seeds a SUPERVISOR and a REGULAR user (the PayLedger
// login pattern), each with a DEFAULT PANEL SET as data on the
// employee record. The regular user's set is the standard
// defaults — a defined set, shown explicitly here; the
// supervisor's set is the standard defaults PLUS the
// management panels. The regular user has NO supervisor
// actions: no management panels in her sections, and her
// confirmation attempt cannot satisfy the gate (the gate half
// is in tests/ask-gate.test.ts).
//
// The panel sets below mirror PanelHostAuth (server) — the
// /Account/Me payloads the loader tests feed are the server's
// shape.
//
// NEW file (Dec 24, 2026, auth rework). Reintegration
// inventory: DELIVERY-ask-layer.md §22.

import { afterEach, describe, expect, test } from "bun:test";
import { launcherSections } from "../src/panels/mvc-core";
import {
  currentUserProfile,
  filterSectionsByUser,
  launcherSectionsForUser,
  loadCurrentUserProfile,
  managementEntries,
  resetCurrentUserProfile,
  setCurrentUserProfile,
  type UserProfile,
} from "../src/panels/user-profile";
import { DEFAULT_ASK_SETTINGS, evaluateGate } from "../src/agent/ask-core";

const STANDARD_PANELS = [
  "view-periods", "view-workflow", "view-contacts", "view-businesses",
  "view-documents", "view-communication", "view-directory", "view-search",
  "view-mvc-contacts", "view-mvc-businesses", "view-mvc-periods",
  // Phase 3 (Dec 24, 2026): mirrors PanelHostAuth.StandardPanels —
  // the entries + payment-records masters and the Entity Diagram
  // joined the standard set server-side.
  "view-mvc-entries", "view-mvc-paymentRecords", "view-er-diagram",
  // Dec 25, 2026 (Ojas's decision): the two chart panels joined
  // the standard set server-side — mirrors PanelHostAuth.
  "view-ledger-chart", "view-expense-chart",
];
const MANAGEMENT_PANELS = [
  "view-users", "view-compliance", "view-diagnostics", "view-mvc-users",
];

const REGULAR: UserProfile = {
  id: "test-user",
  account: "TEST\\user",
  name: "Test User",
  role: "regular",
  panels: [...STANDARD_PANELS],
};
const SUPERVISOR: UserProfile = {
  id: "test-supervisor",
  account: "TEST\\supervisor",
  name: "Test Supervisor",
  role: "supervisor",
  panels: [...STANDARD_PANELS, ...MANAGEMENT_PANELS],
};

const ids = (list: { id: string }[]) => list.map((p) => p.id);

afterEach(() => resetCurrentUserProfile());

describe("the seeded panel sets (as data)", () => {
  test("the regular user's default set is the explicit standard set — defined, not empty", () => {
    expect(REGULAR.panels).toEqual(STANDARD_PANELS);
    // 16 since Dec 25, 2026: + the two chart panels (Ledger
    // Chart + Monthly Expenses) joined the standard set (was 14
    // since Phase 3 added the entries/payment-records masters +
    // the Entity Diagram; 11 through Phase 2).
    expect(REGULAR.panels.length).toBe(16);
    expect(REGULAR.panels).toContain("view-mvc-contacts");
    expect(REGULAR.panels).toContain("view-search");
  });

  test("the supervisor's set is the standard defaults PLUS the management panels", () => {
    expect(SUPERVISOR.panels).toEqual([...STANDARD_PANELS, ...MANAGEMENT_PANELS]);
    for (const id of MANAGEMENT_PANELS) expect(SUPERVISOR.panels).toContain(id);
    for (const id of MANAGEMENT_PANELS) expect(REGULAR.panels).not.toContain(id);
  });
});

describe("the left panel reflects the signed-in user's set", () => {
  test("regular user: her sections show the standard panels and NO management panels", () => {
    const sections = filterSectionsByUser(launcherSections(), REGULAR);
    const shown = [...ids(sections.certified), ...ids(sections.dynamic)];
    for (const id of MANAGEMENT_PANELS) expect(shown).not.toContain(id);
    expect(ids(sections.dynamic)).toEqual(["view-mvc-contacts", "view-mvc-businesses", "view-mvc-periods", "view-mvc-entries", "view-mvc-paymentRecords"]);
    expect(ids(sections.certified)).toEqual(STANDARD_PANELS.filter((id) => !id.startsWith("view-mvc-")));
  });

  test("supervisor: his sections show the defaults PLUS the management panels", () => {
    const sections = filterSectionsByUser(launcherSections(), SUPERVISOR);
    const shown = [...ids(sections.certified), ...ids(sections.dynamic)];
    for (const id of [...STANDARD_PANELS, ...MANAGEMENT_PANELS]) expect(shown).toContain(id);
    expect(managementEntries(sections, REGULAR, SUPERVISOR)).toEqual(MANAGEMENT_PANELS);
  });

  test("no profile loaded: every panel shows (the pre-auth behavior is unchanged)", () => {
    const sections = filterSectionsByUser(launcherSections(), null);
    expect(sections).toEqual(launcherSections());
  });
});

describe("the profile loader (/Account/Me)", () => {
  const fetcherFor = (profile: UserProfile) =>
    (async () =>
      new Response(JSON.stringify(profile), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch;

  test("supervisor sign-in loads his profile; the launcher sections gain the management panels", async () => {
    const profile = await loadCurrentUserProfile("http://localhost:5180", fetcherFor(SUPERVISOR));
    expect(profile?.role).toBe("supervisor");
    expect(currentUserProfile()?.id).toBe("test-supervisor");
    const shown = [...ids(launcherSectionsForUser().certified), ...ids(launcherSectionsForUser().dynamic)];
    for (const id of MANAGEMENT_PANELS) expect(shown).toContain(id);
  });

  test("regular sign-in loads her profile; the launcher sections show no management panels", async () => {
    const profile = await loadCurrentUserProfile("http://localhost:5180", fetcherFor(REGULAR));
    expect(profile?.role).toBe("regular");
    setCurrentUserProfile(profile);
    const shown = [...ids(launcherSectionsForUser().certified), ...ids(launcherSectionsForUser().dynamic)];
    for (const id of MANAGEMENT_PANELS) expect(shown).not.toContain(id);
    expect(shown).toContain("view-mvc-periods");
  });
});

describe("the regular user's limits", () => {
  test("an update confirmation attempted as the regular user is refused — held by the gate", () => {
    // Even carrying an explicit confirmation, a caller with
    // neither the confirmer role nor entity-level access stays
    // held; only the supervisor (or entity access) satisfies it.
    const held = evaluateGate(DEFAULT_ASK_SETTINGS, REGULAR.role, ["admin"], true);
    expect(held.allowed).toBe(false);
    const ok = evaluateGate(DEFAULT_ASK_SETTINGS, SUPERVISOR.role, ["admin"], true);
    expect(ok.allowed).toBe(true);
  });
});
