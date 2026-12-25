// Contact Directory tests (Dec 22, 2026): the directory is a
// derived VIEW over the existing contacts collection — these
// pin the derivation (entries, associations, representing user)
// and the search behavior (by name, by business), plus the
// schema-gap rule: the contacts schema carries no email field
// and the directory must not invent one.

import { describe, expect, test } from "bun:test";
import { directoryEntries, searchDirectory, seedData } from "../src/data/app-data";
import { canAccessConsole, canEdit, issueDemoToken, parseClaims } from "../src/auth/claims";

describe("directory derivation", () => {
  const entries = directoryEntries(seedData);

  test("one entry per contact, sorted by name", () => {
    expect(entries.length).toBe(3);
    expect(entries.map((e) => e.contact.name)).toEqual(["Elena Brooks", "Marcus Reed", "Priya Nair"]);
  });

  test("entries carry the business associations from the join rows", () => {
    const priya = entries.find((e) => e.contact.name === "Priya Nair")!;
    expect(priya.businesses.map((b) => b.name).sort()).toEqual(["Riverside Dental Studio", "Sunny Day Cafe"]);
    const marcus = entries.find((e) => e.contact.name === "Marcus Reed")!;
    expect(marcus.businesses.map((b) => b.name)).toEqual(["Sunny Day Cafe"]);
  });

  test("the representing sign-in user rides along, with their role", () => {
    const priya = entries.find((e) => e.contact.name === "Priya Nair")!;
    expect(priya.user?.name).toBe("Priya Nair");
    expect(priya.user?.role).toBe("contact");
    const elena = entries.find((e) => e.contact.name === "Elena Brooks")!;
    expect(elena.user).toBeUndefined();
  });

  test("entries expose only the fields the schema carries — no invented email", () => {
    for (const e of entries) {
      expect(Object.keys(e.contact).sort()).toEqual(["id", "name"]);
      expect("email" in e.contact).toBe(false);
    }
  });
});

describe("directory search", () => {
  const entries = directoryEntries(seedData);

  test("empty query returns every entry", () => {
    expect(searchDirectory(entries, "").length).toBe(3);
    expect(searchDirectory(entries, "   ").length).toBe(3);
  });

  test("search by contact name, case-insensitive", () => {
    const hits = searchDirectory(entries, "marcus");
    expect(hits.length).toBe(1);
    expect(hits[0]!.contact.name).toBe("Marcus Reed");
  });

  test("search by associated business finds every contact of that business", () => {
    const hits = searchDirectory(entries, "dental");
    expect(hits.map((e) => e.contact.name)).toEqual(["Elena Brooks", "Priya Nair"]);
    const cafe = searchDirectory(entries, "Sunny Day");
    expect(cafe.map((e) => e.contact.name)).toEqual(["Marcus Reed", "Priya Nair"]);
  });

  test("no match returns an empty list", () => {
    expect(searchDirectory(entries, "zzzz")).toEqual([]);
  });
});

describe("role gates the directory applies", () => {
  test("admin and regular can browse; editing lives on the record (admin only); contact has no access", () => {
    const [admin, regular, contact] = seedData.users;
    expect(canAccessConsole(parseClaims(issueDemoToken(admin!)))).toBe(true);
    expect(canAccessConsole(parseClaims(issueDemoToken(regular!)))).toBe(true);
    expect(canEdit(parseClaims(issueDemoToken(regular!)))).toBe(false);
    expect(canAccessConsole(parseClaims(issueDemoToken(contact!)))).toBe(false);
  });
});
