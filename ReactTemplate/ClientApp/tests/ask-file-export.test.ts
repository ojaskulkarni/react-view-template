// --------------------------------------- ask files + exports
// The Ask Excel/Word attachment (Dec 24, 2026): the file
// rides the outgoing /Agent/Ask message as { dataUrl, name,
// importEntity }; the server parses it (pinned server-side in
// tests-ef). Exports: the entity export URL builder carries
// the format + the master filter.

import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { postAsk } from "../src/agent/ask-client";
import { downloadChartExport, downloadTableExport, entityExportUrl } from "../src/panels/export-client";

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

describe("export: current table data", () => {
  test("the format menu renders export failures as an alert", () => {
    const component = readFileSync(new URL("../src/panels/ExportMenu.tsx", import.meta.url), "utf8");
    expect(component).toContain("Export failed: ${message}");
    expect(component).toContain('role="alert"');
  });

  test("POSTs the displayed columns and all filtered rows, then saves the generated file", async () => {
    const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
    const anchor = {
      href: "",
      download: "",
      clicked: false,
      click() {
        this.clicked = true;
      },
    };
    let requestUrl = "";
    let requestBody: Record<string, unknown> | null = null;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requestUrl = String(input);
      requestBody = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : null;
      return new Response("generated file", {
        status: 200,
        headers: {
          "Content-Disposition": 'attachment; filename="users-filtered.xlsx"',
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
      });
    }) as typeof fetch;
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: { createElement: () => anchor },
    });
    try {
      const fileName = await downloadTableExport(
        "Users",
        ["Name", "Role"],
        [["Alex Morgan", "admin"], ["Priya Nair", "regular"]],
        "xlsx",
        "http://localhost:5180",
      );
      expect(requestUrl).toBe("http://localhost:5180/Export/Table");
      expect(requestBody).toEqual({
        title: "Users",
        columns: ["Name", "Role"],
        rows: [["Alex Morgan", "admin"], ["Priya Nair", "regular"]],
        format: "xlsx",
      });
      expect(fileName).toBe("users-filtered.xlsx");
      expect(anchor.download).toBe("users-filtered.xlsx");
      expect(anchor.clicked).toBe(true);
    } finally {
      if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
      else Reflect.deleteProperty(globalThis, "document");
    }
  });

  test("a server failure rejects instead of returning a success-shaped result", async () => {
    globalThis.fetch = (async () => new Response("unavailable", { status: 503 })) as typeof fetch;
    await expect(downloadTableExport("Users", ["Name"], [], "pdf", "http://localhost:5180"))
      .rejects.toThrow("Export failed (503).");
  });

  test("a successful HTML login response is rejected instead of saved as an export", async () => {
    globalThis.fetch = (async () => new Response("<html>Sign in</html>", {
      status: 200,
      headers: { "Content-Type": "text/html" },
    })) as typeof fetch;
    await expect(downloadTableExport("Users", ["Name"], [], "xlsx", "http://localhost:5180"))
      .rejects.toThrow("The export endpoint returned a sign-in or non-file page. Sign in again and retry.");
  });

  test("an empty response is not reported as a generated file", async () => {
    globalThis.fetch = (async () => new Response(new Uint8Array(), {
      status: 200,
      headers: { "Content-Type": "application/pdf" },
    })) as typeof fetch;
    await expect(downloadTableExport("Users", ["Name"], [], "pdf", "http://localhost:5180"))
      .rejects.toThrow("The export endpoint returned an empty file.");
  });

  test("pie chart export refuses negative groups before sending a report request", async () => {
    let requested = false;
    globalThis.fetch = (async () => {
      requested = true;
      return new Response("", { status: 200 });
    }) as typeof fetch;
    await expect(downloadChartExport(
      "Entries",
      "pie",
      [{ label: "Income", value: 10 }, { label: "Expense", value: -2 }],
      ["id"],
      [],
      "pdf",
      "http://localhost:5180",
    )).rejects.toThrow("Pie chart exports cannot represent negative values");
    expect(requested).toBe(false);
  });
});
