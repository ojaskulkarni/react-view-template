// Agent bridge tests (Dec 24, 2026): the bridge dispatches an
// external agent's resolved calls to the SAME source-layer
// functions the UI uses, under the contract's rules — admin-only
// writes, the step-1 scheduling rule, per-item batch refusals,
// and add-business's compound create. Everything runs against
// LocalSeedSource, the reference implementation of the source
// contract, with demo claims for the three seeded roles.

import { describe, expect, test } from "bun:test";
import { dispatchAgentCall, resolveAgentSelection, type AgentCall } from "../src/agent/bridge";
import { AGENT_CONTRACT } from "../src/agent/contract";
import { issueDemoToken, parseClaims, type Claims } from "../src/auth/claims";
import { seedData } from "../src/data/app-data";
import { LocalSeedSource } from "../src/data/source";

const [adminUser, regularUser, contactUser] = seedData.users;
const admin: Claims | null = parseClaims(issueDemoToken(adminUser!));
const regular: Claims | null = parseClaims(issueDemoToken(regularUser!));
const contact: Claims | null = parseClaims(issueDemoToken(contactUser!));

function textFile(name: string, text: string): File {
  return new File([text], name, { type: "text/plain" });
}

describe("lookup and selection resolution", () => {
  test("text selection resolves the way the Search panel resolves", async () => {
    const source = new LocalSeedSource();
    const cafes = await dispatchAgentCall(source, admin, { collection: "businesses", operation: "lookup", selection: { text: "cafe" } });
    expect(cafes.ok).toBe(true);
    expect(cafes.succeeded).toEqual([1]);
    expect(cafes.data.businesses.length).toBe(2);

    const pending = await dispatchAgentCall(source, admin, { collection: "periods", operation: "lookup", selection: { text: "pending" } });
    expect(pending.succeeded).toEqual([1, 3]);

    const byBusinessName = await dispatchAgentCall(source, admin, { collection: "periods", operation: "lookup", selection: { text: "dental" } });
    expect(byBusinessName.succeeded).toEqual([3, 4]);
  });

  test("where selection is exact-value on declared fields; empty selection matches all", async () => {
    const source = new LocalSeedSource();
    const data = await source.load();
    expect(resolveAgentSelection(data, "workflowSteps", { where: { businessId: 1, status: "draft" } })).toEqual([4, 5, 6, 7]);
    expect(resolveAgentSelection(data, "contacts", {})).toEqual([1, 2, 3]);
    expect(resolveAgentSelection(data, "messages", { where: { read: false } })).toEqual([3, 4]);
    // text AND where narrow together ("documents" is a substring
    // of steps 3, 4, and 5 — the resolver is the panel's filter,
    // not an exact-name match)
    expect(resolveAgentSelection(data, "workflowSteps", { text: "documents", where: { businessId: 2 } })).toEqual([10, 11, 12]);
    expect(resolveAgentSelection(data, "workflowSteps", { text: "upload the documents", where: { businessId: 2 } })).toEqual([10]);
  });
});

describe("add through the bridge", () => {
  test("add business is the compound create: row + seven steps + two periods", async () => {
    const source = new LocalSeedSource();
    const res = await dispatchAgentCall(source, admin, { collection: "businesses", operation: "add", payload: { name: "Harbor Books" } });
    expect(res.ok).toBe(true);
    expect(res.succeeded).toEqual([3]);
    expect(res.data.businesses.map((b) => b.id)).toEqual([1, 2, 3]);

    const steps = res.data.workflowSteps.filter((s) => s.businessId === 3);
    expect(steps.length).toBe(7);
    expect(steps.every((s) => s.status === "draft")).toBe(true);
    expect(steps.find((s) => s.stepNumber === 1)?.needsScheduling).toBe(true);

    const periods = (res.data.periods ?? []).filter((p) => p.businessId === 3);
    expect(periods.map((p) => p.status)).toEqual(["pending", "upcoming"]);
  });

  test("add contact and add message (send) land as single new rows", async () => {
    const source = new LocalSeedSource();
    const contact = await dispatchAgentCall(source, admin, { collection: "contacts", operation: "add", payload: { name: "Jordan Ellis" } });
    expect(contact.succeeded).toEqual([4]);
    expect(contact.data.contacts.length).toBe(4);

    const message = await dispatchAgentCall(source, admin, {
      collection: "messages",
      operation: "add",
      payload: { businessId: 1, contactId: 1, from: "Alex Morgan", to: "Priya Nair", subject: "Review scheduled", body: "On the calendar." },
    });
    expect(message.succeeded).toEqual([6]);
    const sent = message.data.messages?.find((m) => m.id === 6);
    expect(sent?.direction).toBe("sent");
    expect(sent?.read).toBe(true);
  });

  test("a source refusal on add comes back per-item, with the source's reason", async () => {
    const source = new LocalSeedSource();
    const res = await dispatchAgentCall(source, admin, { collection: "businesses", operation: "add", payload: { name: "   " } });
    expect(res.ok).toBe(false);
    expect(res.succeeded).toEqual([]);
    expect(res.refused).toEqual([{ id: null, reason: "A business needs a name." }]);
    expect(res.data.businesses.length).toBe(2);
  });

  test("an undeclared payload field on add is refused before the source is touched", async () => {
    const source = new LocalSeedSource();
    const res = await dispatchAgentCall(source, admin, { collection: "contacts", operation: "add", payload: { name: "X", email: "x@example.com" } });
    expect(res.ok).toBe(false);
    expect(res.message).toContain('"email" is not an input field');
    expect((await source.load()).contacts.length).toBe(3);
  });
});

describe("modify through the bridge", () => {
  test("rename a contact, close a period, toggle a message read — the UI's saves", async () => {
    const source = new LocalSeedSource();
    const renamed = await dispatchAgentCall(source, admin, { collection: "contacts", operation: "modify", id: 2, payload: { name: "Marcus Reed Jr." } });
    expect(renamed.ok).toBe(true);
    expect(renamed.data.contacts.find((c) => c.id === 2)?.name).toBe("Marcus Reed Jr.");

    const closed = await dispatchAgentCall(source, admin, { collection: "periods", operation: "modify", id: 1, payload: { status: "complete" } });
    expect(closed.data.periods?.find((p) => p.id === 1)?.status).toBe("complete");

    const read = await dispatchAgentCall(source, admin, { collection: "messages", operation: "modify", id: 3, payload: { read: true } });
    expect(read.data.messages?.find((m) => m.id === 3)?.read).toBe(true);
  });

  test("a full-row payload (the grid save shape) is accepted, id included by value", async () => {
    const source = new LocalSeedSource();
    const row = (await source.load()).businesses[0]!;
    const res = await dispatchAgentCall(source, admin, {
      collection: "businesses",
      operation: "modify",
      id: row.id,
      payload: { ...row, name: "Sunny Day Café" },
    });
    expect(res.ok).toBe(true);
    expect(res.data.businesses[0]?.name).toBe("Sunny Day Café");
  });

  test("unknown id is a per-item refusal; undeclared field is refused with the declared list", async () => {
    const source = new LocalSeedSource();
    const missing = await dispatchAgentCall(source, admin, { collection: "contacts", operation: "modify", id: 999, payload: { name: "X" } });
    expect(missing.ok).toBe(false);
    expect(missing.refused).toEqual([{ id: 999, reason: "No contacts row with id 999." }]);

    const badField = await dispatchAgentCall(source, admin, { collection: "contacts", operation: "modify", id: 1, payload: { email: "x@example.com" } });
    expect(badField.refused[0]?.reason).toContain('"email" is not an input field of contacts modify');
  });

  test("the step-1 scheduling rule is enforced by the source, through the bridge", async () => {
    const source = new LocalSeedSource();
    // Dental step 1 (id 8) HAS a slot: marking it reviewed is fine.
    const fine = await dispatchAgentCall(source, admin, { collection: "workflowSteps", operation: "modify", id: 8, payload: { status: "reviewed" } });
    expect(fine.ok).toBe(true);

    // Clearing the slot while marking it complete violates the rule.
    const violating = await dispatchAgentCall(source, admin, {
      collection: "workflowSteps",
      operation: "modify",
      id: 8,
      payload: { scheduledAt: null, status: "complete" },
    });
    expect(violating.ok).toBe(false);
    expect(violating.refused[0]?.reason).toContain("needs a scheduled time before it can be marked complete");
    // The refused save did not land: the step is still reviewed with its slot.
    const step = violating.data.workflowSteps.find((s) => s.id === 8);
    expect(step?.status).toBe("reviewed");
    expect(step?.scheduledAt).toBe("2026-12-23T17:30:00.000Z");
  });
});

describe("batch operations", () => {
  test("bulkModify by ids: mixed results — one refusal does not roll back the other", async () => {
    const source = new LocalSeedSource();
    const res = await dispatchAgentCall(source, admin, {
      collection: "workflowSteps",
      operation: "bulkModify",
      ids: [8, 9],
      payload: { scheduledAt: null, status: "reviewed" },
    });
    expect(res.ok).toBe(false);
    expect(res.succeeded).toEqual([9]);
    expect(res.refused.length).toBe(1);
    expect(res.refused[0]?.id).toBe(8);
    expect(res.refused[0]?.reason).toContain("needs a scheduled time");
    expect(res.counts).toEqual({ requested: 2, succeeded: 1, refused: 1 });
    expect(res.data.workflowSteps.find((s) => s.id === 9)?.status).toBe("reviewed");
    expect(res.data.workflowSteps.find((s) => s.id === 8)?.status).toBe("draft");
  });

  test("bulkModify by selection: close out every pending period in one call", async () => {
    const source = new LocalSeedSource();
    const res = await dispatchAgentCall(source, admin, {
      collection: "periods",
      operation: "bulkModify",
      selection: { where: { status: "pending" } },
      payload: { status: "complete" },
    });
    expect(res.ok).toBe(true);
    expect(res.succeeded).toEqual([1, 3]);
    expect(res.data.periods?.every((p) => p.status !== "pending")).toBe(true);
  });

  test("bulkModify by items: per-row patches, mixed found and missing", async () => {
    const source = new LocalSeedSource();
    const res = await dispatchAgentCall(source, admin, {
      collection: "messages",
      operation: "bulkModify",
      items: [
        { id: 3, read: true },
        { id: 999, read: true },
      ],
    });
    expect(res.succeeded).toEqual([3]);
    expect(res.refused).toEqual([{ id: 999, reason: "No messages row with id 999." }]);
    expect(res.counts).toEqual({ requested: 2, succeeded: 1, refused: 1 });
  });
});

describe("attachments through the bridge", () => {
  test("add (bytes with the call), delete, and bulkDelete with a mixed id list", async () => {
    const source = new LocalSeedSource();
    const up1 = await dispatchAgentCall(source, admin, {
      collection: "attachments",
      operation: "add",
      payload: { businessId: 1, stepNumber: 3 },
      file: textFile("license.pdf", "pdf bytes"),
    });
    expect(up1.succeeded).toEqual([1]);
    // uploadedBy defaulted from the caller's claims, as the UI passes it.
    expect(up1.data.attachments?.[0]?.uploadedBy).toBe("Alex Morgan");

    const up2 = await dispatchAgentCall(source, admin, {
      collection: "attachments",
      operation: "add",
      payload: { businessId: 1, stepNumber: 3, uploadedBy: "Alex Morgan" },
      file: textFile("lease.pdf", "lease bytes"),
    });
    expect(up2.succeeded).toEqual([2]);

    const bulk = await dispatchAgentCall(source, admin, { collection: "attachments", operation: "bulkDelete", ids: [1, 999] });
    expect(bulk.ok).toBe(false);
    expect(bulk.succeeded).toEqual([1]);
    expect(bulk.refused).toEqual([{ id: 999, reason: "No attachments row with id 999." }]);
    expect(bulk.counts).toEqual({ requested: 2, succeeded: 1, refused: 1 });
    expect(bulk.data.attachments?.map((a) => a.id)).toEqual([2]);
    expect(await source.attachmentContent(1)).toBeNull();

    const single = await dispatchAgentCall(source, admin, { collection: "attachments", operation: "delete", id: 2 });
    expect(single.ok).toBe(true);
    expect(single.data.attachments).toEqual([]);
  });

  test("add without a file is refused before execution", async () => {
    const source = new LocalSeedSource();
    const res = await dispatchAgentCall(source, admin, { collection: "attachments", operation: "add", payload: { businessId: 1, stepNumber: 3 } });
    expect(res.ok).toBe(false);
    expect(res.message).toContain("`file`");
    expect((await source.load()).attachments).toEqual([]);
  });
});

describe("role gates", () => {
  test("regular is read-only: lookup works, every write is refused whole-call", async () => {
    const source = new LocalSeedSource();
    const look = await dispatchAgentCall(source, regular, { collection: "businesses", operation: "lookup", selection: {} });
    expect(look.ok).toBe(true);
    expect(look.succeeded).toEqual([1, 2]);

    const write = await dispatchAgentCall(source, regular, { collection: "contacts", operation: "modify", id: 1, payload: { name: "X" } });
    expect(write.ok).toBe(false);
    expect(write.message).toContain('Role "regular" is read-only');
    expect((await source.load()).contacts[0]?.name).toBe("Priya Nair");
  });

  test("contact has no access: even a lookup is refused", async () => {
    const source = new LocalSeedSource();
    const look = await dispatchAgentCall(source, contact, { collection: "businesses", operation: "lookup", selection: {} });
    expect(look.ok).toBe(false);
    expect(look.message).toContain('Role "contact" has no console access');
    const add = await dispatchAgentCall(source, contact, { collection: "contacts", operation: "add", payload: { name: "X" } });
    expect(add.ok).toBe(false);
  });

  test("signed out is the read-only default viewer: lookup works, writes are refused", async () => {
    const source = new LocalSeedSource();
    const look = await dispatchAgentCall(source, null, { collection: "contacts", operation: "lookup", selection: { text: "nair" } });
    expect(look.ok).toBe(true);
    expect(look.succeeded).toEqual([1]);
    const write = await dispatchAgentCall(source, null, { collection: "contacts", operation: "add", payload: { name: "X" } });
    expect(write.ok).toBe(false);
    expect(write.message).toContain("signed-out default viewer is read-only");
  });
});

describe("contract gates", () => {
  test("undeclared operations are refused with what IS declared", async () => {
    const source = new LocalSeedSource();
    const del = await dispatchAgentCall(source, admin, { collection: "contacts", operation: "delete", id: 1 });
    expect(del.ok).toBe(false);
    expect(del.message).toContain("does not declare delete for contacts");
    expect(del.message).toContain("lookup, add, modify, bulkModify");

    const addUser = await dispatchAgentCall(source, admin, { collection: "users", operation: "add", payload: { name: "X" } });
    expect(addUser.message).toContain("does not declare add for users");

    const bulk = await dispatchAgentCall(source, admin, { collection: "businesses", operation: "bulkDelete", ids: [1] });
    expect(bulk.message).toContain("does not declare bulkDelete for businesses");
    expect((await source.load()).businesses.length).toBe(2);
  });

  test("discovery-only and unknown collections are refused before the source is touched", async () => {
    const source = new LocalSeedSource();
    const history = await dispatchAgentCall(source, admin, { collection: "workflowHistory", operation: "lookup", selection: {} });
    expect(history.ok).toBe(false);
    expect(history.message).toContain("discovery only");
    expect(history.data.businesses).toEqual([]);

    const unknown = await dispatchAgentCall(source, admin, { collection: "nope", operation: "lookup" } as unknown as AgentCall);
    expect(unknown.ok).toBe(false);
    expect(unknown.message).toContain('Unknown collection "nope"');
  });

  test("malformed calls are refused whole-call: modify without id, bulk without a target", async () => {
    const source = new LocalSeedSource();
    const noId = await dispatchAgentCall(source, admin, { collection: "contacts", operation: "modify", payload: { name: "X" } });
    expect(noId.message).toContain("needs an `id`");
    const noTarget = await dispatchAgentCall(source, admin, { collection: "periods", operation: "bulkModify", payload: { status: "complete" } });
    expect(noTarget.message).toContain("needs `ids`, a `selection`, or `items`");
  });
});

describe("the contract's worked examples are true", () => {
  test("lookup and bulkModify examples run verbatim against the seed", async () => {
    // Each example runs against a FRESH seed source, like an
    // agent meeting the demo data for the first time.
    const runExample = async (collection: string, operation: string) => {
      const declared = AGENT_CONTRACT.collections.find((c) => c.collection === collection)?.operations.find((o) => o.operation === operation);
      expect(declared).toBeDefined();
      const source = new LocalSeedSource();
      const res = await dispatchAgentCall(source, admin, declared!.example.call as unknown as AgentCall);
      const expected = declared!.example.result as { succeeded: number[]; refused: { id: number | null; reason: string }[]; counts: unknown };
      expect(res.succeeded).toEqual(expected.succeeded);
      expect(res.refused.map((r) => r.id)).toEqual(expected.refused.map((r) => r.id));
      expect(res.counts).toEqual(expected.counts);
    };

    await runExample("businesses", "lookup");
    await runExample("businesses", "add");
    await runExample("contacts", "lookup");
    await runExample("contacts", "add");
    await runExample("users", "lookup");
    await runExample("periods", "lookup");
    await runExample("periods", "bulkModify");
    await runExample("workflowSteps", "lookup");
    await runExample("workflowSteps", "bulkModify");
    await runExample("messages", "lookup");
    await runExample("messages", "add");
  });

  test("the attachments bulkDelete example is true once its rows exist", async () => {
    const source = new LocalSeedSource();
    await dispatchAgentCall(source, admin, { collection: "attachments", operation: "add", payload: { businessId: 1, stepNumber: 3 }, file: textFile("a.txt", "a") });
    await dispatchAgentCall(source, admin, { collection: "attachments", operation: "add", payload: { businessId: 1, stepNumber: 3 }, file: textFile("b.txt", "b") });
    const declared = AGENT_CONTRACT.collections.find((c) => c.collection === "attachments")?.operations.find((o) => o.operation === "bulkDelete");
    const res = await dispatchAgentCall(source, admin, declared!.example.call as unknown as AgentCall);
    expect(res.succeeded).toEqual([1, 2]);
    expect(res.refused).toEqual([{ id: 999, reason: "No attachments row with id 999." }]);
    expect(res.counts).toEqual({ requested: 3, succeeded: 2, refused: 1 });
  });
});
