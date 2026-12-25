// ------------------------------------------------- auth gate
// The access gate's shell side (Dec 24, 2026): sign-in gates
// EVERYTHING in the MVC host — the shell's data calls answer
// 401 when signed out, and the shell routes the user to the
// host's sign-in page instead of showing broken panels. These
// tests cover the routing helpers (mvc-core) and the manifest
// loader's 401 path (status + log + routing).
//
// NEW file (Dec 24, 2026, auth rework). Reintegration inventory:
// DELIVERY-ask-layer.md §22 + "For Copilot reintegration".

import { afterEach, describe, expect, test } from "bun:test";
import {
  handleMvcUnauthorized,
  isUnauthorizedStatus,
  mvcSignInUrl,
  setMvcUnauthorizedHandler,
} from "../src/panels/mvc-core";
import {
  loadMvcManifest,
  mvcManifestStatus,
  resetMvcManifest,
} from "../src/panels/mvc-manifest";
import { configureStore } from "@reduxjs/toolkit";
import logReducer, { selectLogEntries } from "../src/store/logSlice";
import { registerLogDispatch } from "../src/store/log";

afterEach(() => {
  setMvcUnauthorizedHandler(null);
  resetMvcManifest();
});

describe("signed-out routing helpers", () => {
  test("the sign-in URL is the MVC host's login page, with a local returnUrl only", () => {
    expect(mvcSignInUrl("http://localhost:5180")).toBe("http://localhost:5180/Account/Login");
    expect(mvcSignInUrl("http://localhost:5180", "/Contacts")).toBe(
      "http://localhost:5180/Account/Login?returnUrl=%2FContacts",
    );
    // A cross-origin (shell) URL is never carried as a returnUrl.
    expect(mvcSignInUrl("http://localhost:5180", "http://localhost:5173/")).toBe(
      "http://localhost:5180/Account/Login",
    );
  });

  test("only 401 is the gate's refusal", () => {
    expect(isUnauthorizedStatus(401)).toBe(true);
    expect(isUnauthorizedStatus(200)).toBe(false);
    expect(isUnauthorizedStatus(404)).toBe(false);
    expect(isUnauthorizedStatus(500)).toBe(false);
  });

  test("handleMvcUnauthorized routes 401 to sign-in and ignores other statuses", () => {
    const routed: string[] = [];
    setMvcUnauthorizedHandler((url) => routed.push(url));
    expect(handleMvcUnauthorized(401, "http://localhost:5180")).toBe(true);
    expect(routed).toEqual(["http://localhost:5180/Account/Login"]);
    expect(handleMvcUnauthorized(500, "http://localhost:5180")).toBe(false);
    expect(routed.length).toBe(1);
  });
});

describe("manifest load under the gate", () => {
  test("a 401 manifest answer routes to sign-in, names the problem, and logs the error", async () => {
    const store = configureStore({ reducer: { log: logReducer } });
    registerLogDispatch(store.dispatch);
    const routed: string[] = [];
    setMvcUnauthorizedHandler((url) => routed.push(url));

    const fetcher = (async () =>
      new Response("unauthorized", { status: 401 })) as unknown as typeof fetch;
    const manifest = await loadMvcManifest("http://localhost:5180", fetcher);

    expect(manifest).toBeNull();
    expect(routed).toEqual(["http://localhost:5180/Account/Login"]);
    const status = mvcManifestStatus();
    expect(status.state).toBe("fallback");
    expect(status.problem).toContain("not signed in");
    const errors = selectLogEntries(store.getState()).filter((e) => e.kind === "error");
    expect(errors.some((e) => e.message.includes("Manifest load failed"))).toBe(true);
  });
});
