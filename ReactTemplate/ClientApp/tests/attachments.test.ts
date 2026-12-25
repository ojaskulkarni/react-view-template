// Attachment tests (Dec 22, 2026): the step-3 upload capability
// and the Document Library that lists the same collection.
// These pin the source-layer contract both views share —
// metadata in AppData, bytes behind the storage adapter — plus
// the validation rules and the role gates the panels apply.

import { describe, expect, test } from "bun:test";
import { LocalSeedSource, MAX_ATTACHMENT_BYTES } from "../src/data/source";
import { isAppData, normalizeAppData, seedData } from "../src/data/app-data";
import { MemoryAttachmentStorage } from "../src/data/storage";
import { canAccessConsole, canEdit, issueDemoToken, parseClaims } from "../src/auth/claims";

function textFile(name: string, text: string, type = "text/plain"): File {
  return new File([text], name, { type });
}

describe("attachments — add, list, download, remove", () => {
  test("an upload stores metadata in AppData and bytes behind the adapter", async () => {
    const source = new LocalSeedSource();
    const data = await source.addAttachment(
      { businessId: 1, stepNumber: 3, uploadedBy: "Alex Morgan" },
      textFile("license.pdf", "fake pdf bytes", "application/pdf"),
    );
    const rows = data.attachments ?? [];
    expect(rows.length).toBe(1);
    const row = rows[0]!;
    expect(row.businessId).toBe(1);
    expect(row.stepNumber).toBe(3);
    expect(row.fileName).toBe("license.pdf");
    expect(row.contentType).toBe("application/pdf");
    expect(row.sizeBytes).toBe(14);
    expect(row.uploadedBy).toBe("Alex Morgan");
    expect(typeof row.uploadedAt).toBe("string");

    const blob = await source.attachmentContent(row.id);
    expect(blob).not.toBeNull();
    expect(await blob!.text()).toBe("fake pdf bytes");
  });

  test("bytes never travel inside AppData", async () => {
    const source = new LocalSeedSource();
    const data = await source.addAttachment(
      { businessId: 1, stepNumber: 3, uploadedBy: "Alex Morgan" },
      textFile("secret.txt", "TOP SECRET CONTENT"),
    );
    expect(JSON.stringify(data)).not.toContain("TOP SECRET CONTENT");
    expect(JSON.stringify(data)).not.toContain("data:");
  });

  test("the Document Library's listing is the same collection, unfiltered", async () => {
    const source = new LocalSeedSource();
    await source.addAttachment({ businessId: 1, stepNumber: 3, uploadedBy: "Alex Morgan" }, textFile("a.txt", "a"));
    const data = await source.addAttachment(
      { businessId: 2, stepNumber: 3, uploadedBy: "Alex Morgan" },
      textFile("b.txt", "b"),
    );
    // The library reads data.attachments whole: both businesses'
    // files are there; the step-3 view is the same rows filtered.
    expect((data.attachments ?? []).length).toBe(2);
    expect((data.attachments ?? []).filter((a) => a.businessId === 1).length).toBe(1);
    expect((data.attachments ?? []).filter((a) => a.businessId === 2).length).toBe(1);

    // A remove through the same mutation is visible to both views.
    const first = (data.attachments ?? [])[0]!;
    const after = await source.removeAttachment(first.id);
    expect((after.attachments ?? []).length).toBe(1);
    expect(await source.attachmentContent(first.id)).toBeNull();
  });

  test("validation: oversize, unknown business, and bad step are refused", async () => {
    const source = new LocalSeedSource();
    const big = new File([new Uint8Array(MAX_ATTACHMENT_BYTES + 1)], "big.bin");
    await expect(
      source.addAttachment({ businessId: 1, stepNumber: 3, uploadedBy: "Alex Morgan" }, big),
    ).rejects.toThrow(/upload limit/);
    await expect(
      source.addAttachment({ businessId: 999, stepNumber: 3, uploadedBy: "Alex Morgan" }, textFile("x.txt", "x")),
    ).rejects.toThrow(/no longer in the data/);
    await expect(
      source.addAttachment({ businessId: 1, stepNumber: 9, uploadedBy: "Alex Morgan" }, textFile("x.txt", "x")),
    ).rejects.toThrow(/not one of the/);
    const data = await source.load();
    expect((data.attachments ?? []).length).toBe(0);
  });

  test("a payload without attachments still validates and normalizes to []", () => {
    const raw: Record<string, unknown> = { ...(seedData as unknown as Record<string, unknown>) };
    delete raw.attachments;
    expect(isAppData(raw)).toBe(true);
    expect(normalizeAppData(raw as never).attachments).toEqual([]);
  });

  test("the memory adapter is a plain id-keyed byte store", async () => {
    const store = new MemoryAttachmentStorage();
    expect(await store.get(1)).toBeNull();
    await store.put(1, new Blob(["bytes"]));
    expect(await (await store.get(1))!.text()).toBe("bytes");
    await store.remove(1);
    expect(await store.get(1)).toBeNull();
    await store.remove(1); // removing a missing id is not an error
  });
});

describe("role gates the attachment views apply", () => {
  const [admin, regular, contact] = seedData.users;

  test("admin edits (upload/remove), regular is read-only, contact has no access", () => {
    const adminClaims = parseClaims(issueDemoToken(admin!));
    const regularClaims = parseClaims(issueDemoToken(regular!));
    const contactClaims = parseClaims(issueDemoToken(contact!));
    expect(canEdit(adminClaims)).toBe(true);
    expect(canEdit(regularClaims)).toBe(false);
    expect(canEdit(contactClaims)).toBe(false);
    expect(canAccessConsole(adminClaims)).toBe(true);
    expect(canAccessConsole(regularClaims)).toBe(true);
    expect(canAccessConsole(contactClaims)).toBe(false);
    // Signed out is the read-only default viewer.
    expect(canAccessConsole(null)).toBe(true);
    expect(canEdit(null)).toBe(false);
  });
});
