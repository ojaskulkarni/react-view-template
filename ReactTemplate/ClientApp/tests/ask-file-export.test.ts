// --------------------------------------- ask files + exports
// The Ask Excel/Word attachment (Dec 24, 2026): the file
// rides the outgoing /Agent/Ask message as { dataUrl, name,
// importEntity }; the server parses it (pinned server-side in
// tests-ef). Exports: the entity export URL builder carries
// the format + the master filter.

import { afterEach, describe, expect, test } from "bun:test";
import { postAsk } from "../src/agent/ask-client";
import { entityExportUrl } from "../src/panels/export-client";

const realFetch = globalThis.fetch;
let lastBody: Record<string, unknown> | null = null;

function stubFetch() {
  lastBody = null;
  globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
    lastBody = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    return new Response(
      JSON.stringify({ ok: true, configured: true, reply: "ok", calls: [], directives: [] }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("ask file: pass-through on the outgoing prompt message", () => {
  test("an attached spreadsheet with an import target rides the request", async () => {
    stubFetch();
    await postAsk({
      prompt: "import these accounts",
      role: "supervisor",
      file: { dataUrl: "data:application/octet-stream;base64,UEsDBA==", name: "accounts.xlsx", importEntity: "account" },
    });
    // "account" is not a contract entity — the client passes
    // the chosen key through untouched; the server validates.
    expect(lastBody?.file).toEqual({
      dataUrl: "data:application/octet-stream;base64,UEsDBA==",
      name: "accounts.xlsx",
      importEntity: "account",
    });
    expect(lastBody?.prompt).toBe("import these accounts");
  });

  test("without a file the field is null and the text path is unchanged", async () => {
    stubFetch();
    await postAsk({ prompt: "search contacts", role: "regular" });
    expect(lastBody?.file).toBeNull();
  });
});

describe("export: entity URL builder", () => {
  test("carries the format and the master filter", () => {
    const url = entityExportUrl("entry", "xlsx", { field: "period_id", value: "7" }, "http://localhost:5180");
    expect(url).toBe(
      "http://localhost:5180/Export/Entity/entry?format=xlsx&masterField=period_id&masterValue=7",
    );
  });

  test("without a master the URL is the plain full-set export", () => {
    expect(entityExportUrl("contacts", "docx", null, "http://localhost:5180")).toBe(
      "http://localhost:5180/Export/Entity/contacts?format=docx",
    );
  });
});
