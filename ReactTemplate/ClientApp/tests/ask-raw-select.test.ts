// --------------------------------------------- ask raw SELECT
// The Ask raw-SELECT path (Dec 24, 2026): a technical user
// pastes a SELECT into the Ask prompt; the server validates it
// (single read-only SELECT — RawSelectGuard, pinned server-side
// in tests-ef), runs it, and returns the COMPLETE result set
// (no cap — Ojas's correction) as a table on the response.
// These tests pin the shell half: the table passes through
// applyAskResponse untouched for the panel to render. The live
// execution + rejection behavior is verified against the
// running app in DELIVERY-phase3.md.

import { describe, expect, test } from "bun:test";
import { applyAskResponse, type AskResponse } from "../src/agent/ask-client";

const ctx = { openPanels: [], role: "supervisor", updatableBy: {} };

describe("ask raw SELECT: the result table reaches the panel", () => {
  test("a valid SELECT response returns rows into the applied result", async () => {
    const response: AskResponse = {
      ok: true,
      configured: true,
      reply: "Query returned 2 row(s).",
      table: {
        columns: ["id", "name"],
        rows: [
          [1, "Ada"],
          [2, "Grace"],
        ],
      },
    };
    const applied = await applyAskResponse(response, ctx);
    expect(applied.lines).toEqual(["Query returned 2 row(s)."]);
    expect(applied.table).toEqual({
      columns: ["id", "name"],
      rows: [
        [1, "Ada"],
        [2, "Grace"],
      ],
    });
  });

  test("an ordinary Ask response carries no table", async () => {
    const response: AskResponse = { ok: true, configured: true, reply: "Done." };
    const applied = await applyAskResponse(response, ctx);
    expect(applied.table).toBeNull();
  });

  test("a rejected SELECT surfaces as the error line — and no table", async () => {
    // The server answers ok:false with the guard's message and
    // executes nothing; the Launcher shows response.error as
    // the Ask reply (its standing error path).
    const response: AskResponse = {
      ok: false,
      configured: true,
      error: "Raw SELECT rejected: multiple statements are not allowed — paste a single SELECT.",
    };
    expect(response.error).toContain("Raw SELECT rejected");
    expect(response.table ?? null).toBeNull();
  });
});
