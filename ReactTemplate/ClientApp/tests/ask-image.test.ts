// --------------------------------------------- ask image input
// The Ask image attachment (Dec 24, 2026): the Ask panel
// accepts an image (paste or attach); the image travels with
// the prompt in the outgoing /Agent/Ask message, and the text
// path is unchanged without one. The server attaches it to the
// prompt message as image content through IChatClient
// (AskImage.ParseDataUrl is pinned server-side in tests-ef).

import { afterEach, describe, expect, test } from "bun:test";
import { postAsk } from "../src/agent/ask-client";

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

describe("ask image: pass-through on the outgoing prompt message", () => {
  test("an attached image rides the request alongside the prompt text", async () => {
    stubFetch();
    const dataUrl = "data:image/png;base64,iVBORw0KGgo=";
    await postAsk({
      prompt: "store this receipt",
      role: "supervisor",
      image: { dataUrl, name: "receipt.png" },
    });
    expect(lastBody?.prompt).toBe("store this receipt");
    expect(lastBody?.image).toEqual({ dataUrl, name: "receipt.png" });
  });

  test("without an image the text path is unchanged (image: null)", async () => {
    stubFetch();
    await postAsk({ prompt: "search contacts", role: "regular" });
    expect(lastBody?.prompt).toBe("search contacts");
    expect(lastBody?.image).toBeNull();
    expect(lastBody?.confirmed).toBe(false);
  });
});
