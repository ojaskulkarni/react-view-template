// Communication tests (Dec 22, 2026): the messages collection —
// seed shape, send (store-as-sent), the read/unread toggle, and
// the role gates the mail panel applies.

import { describe, expect, test } from "bun:test";
import { LocalSeedSource } from "../src/data/source";
import { isAppData, normalizeAppData, seedData } from "../src/data/app-data";
import { canAccessConsole, canEdit, issueDemoToken, parseClaims } from "../src/auth/claims";

describe("messages collection", () => {
  test("the seed carries mail for both businesses, with unread received mail", async () => {
    const source = new LocalSeedSource();
    const data = await source.load();
    const messages = data.messages ?? [];
    expect(messages.length).toBe(5);
    expect(messages.filter((m) => m.direction === "received").length).toBe(3);
    expect(messages.filter((m) => m.direction === "sent").length).toBe(2);
    expect(messages.filter((m) => m.direction === "received" && !m.read).length).toBe(2);
    expect(messages.some((m) => m.businessId === 1)).toBe(true);
    expect(messages.some((m) => m.businessId === 2)).toBe(true);
    // Every seeded message is tied to a seeded contact.
    expect(messages.every((m) => m.contactId != null)).toBe(true);
  });

  test("send stores the message as sent and already-read; nothing else changes", async () => {
    const source = new LocalSeedSource();
    const before = (await source.load()).messages ?? [];
    const data = await source.sendMessage({
      businessId: 1,
      contactId: 1,
      from: "Alex Morgan",
      to: "Priya Nair",
      subject: "Next steps",
      body: "See step 4.",
    });
    const messages = data.messages ?? [];
    expect(messages.length).toBe(before.length + 1);
    const sent = messages[messages.length - 1]!;
    expect(sent.direction).toBe("sent");
    expect(sent.read).toBe(true);
    expect(sent.businessId).toBe(1);
    expect(sent.contactId).toBe(1);
    expect(sent.subject).toBe("Next steps");
  });

  test("send refuses an unknown business, an empty recipient, and an empty subject", async () => {
    const source = new LocalSeedSource();
    const base = { from: "Alex Morgan", to: "Priya Nair", subject: "Hi", body: "" };
    await expect(source.sendMessage({ ...base, businessId: 999 })).rejects.toThrow(/not sent/);
    await expect(source.sendMessage({ ...base, businessId: 1, to: "  " })).rejects.toThrow(/recipient/);
    await expect(source.sendMessage({ ...base, businessId: 1, subject: " " })).rejects.toThrow(/subject/);
  });

  test("read/unread toggles through saveMessage", async () => {
    const source = new LocalSeedSource();
    const data = await source.load();
    const unread = (data.messages ?? []).find((m) => m.direction === "received" && !m.read)!;
    const afterRead = await source.saveMessage({ ...unread, read: true });
    expect((afterRead.messages ?? []).find((m) => m.id === unread.id)!.read).toBe(true);
    expect((afterRead.messages ?? []).filter((m) => m.direction === "received" && !m.read).length).toBe(1);
    const afterUnread = await source.saveMessage({ ...unread, read: false });
    expect((afterUnread.messages ?? []).find((m) => m.id === unread.id)!.read).toBe(false);
  });

  test("a payload without messages still validates and normalizes to []", () => {
    const raw: Record<string, unknown> = { ...(seedData as unknown as Record<string, unknown>) };
    delete raw.messages;
    expect(isAppData(raw)).toBe(true);
    expect(normalizeAppData(raw as never).messages).toEqual([]);
  });
});

describe("role gates the mail panel applies", () => {
  test("admin composes/sends and marks read; regular reads only; contact has no access", () => {
    const [admin, regular, contact] = seedData.users;
    // canEdit is the panel's one gate for compose/send/mark-read.
    expect(canEdit(parseClaims(issueDemoToken(admin!)))).toBe(true);
    expect(canEdit(parseClaims(issueDemoToken(regular!)))).toBe(false);
    expect(canAccessConsole(parseClaims(issueDemoToken(regular!)))).toBe(true);
    expect(canAccessConsole(parseClaims(issueDemoToken(contact!)))).toBe(false);
  });
});
