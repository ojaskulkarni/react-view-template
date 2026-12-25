// ------------------------------------------ mvc base URL
// The MVC base-URL resolution + fragment-fetch rules (fix,
// Dec 24, 2026). The bug, from the user's screenshot of the
// live view.ojas.here: the Azure workflow builds the shell
// with no VITE_MVC_BASE_URL, and the base defaulted to the
// POC's dev address http://localhost:5180 — the VISITOR's own
// machine — so /Panels/Manifest, /Contacts?panel=1,
// /Account/Me, /Agent/Ask and the /Panels/Events socket were
// all refused, and the Contacts POC panel spun on Loading…
// forever (its error line rendered, but the master body's
// catch never settled the panel-data entry, so the processing
// overlay — driven by the entry's loading flag — never
// cleared).
//
// The rules pinned here:
//   - an explicit VITE_MVC_BASE_URL always wins ("" included:
//     that is the same-origin host's deliberate setting), with
//     trailing slashes trimmed;
//   - unset, the Vite dev server defaults to
//     http://localhost:5180 and a production build defaults
//     to same-origin ("");
//   - a fragment fetch fails — never spins, never injects —
//     on a refused fetch, a non-OK status, an empty body, or
//     a full HTML document (a static host's SPA fallback
//     answering the fragment path with the shell's index.html);
//   - the master's load composition (panelLoadStarted →
//     fetchPanelFragment → panelLoadFailed on a throw, the
//     exact sequence MvcMasterBody runs) leaves the panel's
//     loading flag FALSE and the entry in "error".

import { describe, expect, test } from "bun:test";
import { configureStore } from "@reduxjs/toolkit";
import {
  fetchPanelFragment,
  isPanelFragmentHtml,
  mvcBaseLabel,
  PanelFragmentError,
  resolveMvcBaseUrl,
} from "../src/panels/mvc-core";
import { panelEventsUrl } from "../src/panels/panel-events";
import panelDataReducer, {
  panelCacheKey,
  panelLoadFailed,
  panelLoadStarted,
  selectPanelEntry,
  selectPanelLoading,
} from "../src/store/panelDataSlice";

describe("MVC base URL resolution", () => {
  test("an explicit VITE_MVC_BASE_URL always wins, in dev and production alike", () => {
    expect(resolveMvcBaseUrl({ VITE_MVC_BASE_URL: "https://mvc.example.test", DEV: true })).toBe(
      "https://mvc.example.test",
    );
    expect(resolveMvcBaseUrl({ VITE_MVC_BASE_URL: "https://mvc.example.test", DEV: false })).toBe(
      "https://mvc.example.test",
    );
    expect(resolveMvcBaseUrl({ VITE_MVC_BASE_URL: "http://localhost:5180" })).toBe(
      "http://localhost:5180",
    );
  });

  test("an explicit empty base is the same-origin setting, not 'unset'", () => {
    expect(resolveMvcBaseUrl({ VITE_MVC_BASE_URL: "", DEV: true })).toBe("");
    expect(resolveMvcBaseUrl({ VITE_MVC_BASE_URL: "", DEV: false })).toBe("");
  });

  test("trailing slashes are trimmed from an explicit base", () => {
    expect(resolveMvcBaseUrl({ VITE_MVC_BASE_URL: "http://localhost:5180/" })).toBe(
      "http://localhost:5180",
    );
    expect(resolveMvcBaseUrl({ VITE_MVC_BASE_URL: "https://mvc.example.test///" })).toBe(
      "https://mvc.example.test",
    );
  });

  test("unset: the dev server defaults to the standalone MVC dev address", () => {
    expect(resolveMvcBaseUrl({ DEV: true })).toBe("http://localhost:5180");
    expect(resolveMvcBaseUrl({ VITE_MVC_BASE_URL: undefined, DEV: true })).toBe(
      "http://localhost:5180",
    );
  });

  test("unset: a production build defaults to same-origin, never localhost", () => {
    expect(resolveMvcBaseUrl({ DEV: false })).toBe("");
    expect(resolveMvcBaseUrl({})).toBe("");
    expect(resolveMvcBaseUrl({ VITE_MVC_BASE_URL: undefined, DEV: undefined })).toBe("");
  });

  test("the base label reads a same-origin base as 'this origin'", () => {
    expect(mvcBaseLabel("")).toBe("this origin");
    expect(mvcBaseLabel("http://localhost:5180")).toBe("http://localhost:5180");
  });
});

describe("panel events URL from a same-origin base", () => {
  const httpsPage = { protocol: "https:", host: "view.ojas.here" };
  const httpPage = { protocol: "http:", host: "localhost:5173" };

  test("an https page derives a wss URL on its own host", () => {
    expect(panelEventsUrl("", httpsPage)).toBe("wss://view.ojas.here/Panels/Events");
  });

  test("an http page derives a ws URL on its own host", () => {
    expect(panelEventsUrl("", httpPage)).toBe("ws://localhost:5173/Panels/Events");
  });

  test("a path-relative base rides between the host and the endpoint", () => {
    expect(panelEventsUrl("/mvc", httpsPage)).toBe("wss://view.ojas.here/mvc/Panels/Events");
  });

  test("an absolute base still derives from itself, not the page", () => {
    expect(panelEventsUrl("http://localhost:5180", httpsPage)).toBe(
      "ws://localhost:5180/Panels/Events",
    );
    expect(panelEventsUrl("https://mvc.example.test", httpPage)).toBe(
      "wss://mvc.example.test/Panels/Events",
    );
  });
});

// ------------------------------------------------ fragment fetch

const FRAGMENT = `<form data-mvc-search method="get"><input name="q" /></form><table><tbody><tr><td>Robin Fox</td></tr></tbody></table>`;
const SHELL_INDEX_HTML = `<!doctype html>
<html lang="en">
  <head><title>react-view-template</title></head>
  <body><div id="root"></div><script type="module" src="/assets/index-abc123.js"></script></body>
</html>`;

function fakeResponse(init: { status?: number; body?: string }): Response {
  return {
    ok: (init.status ?? 200) >= 200 && (init.status ?? 200) < 300,
    status: init.status ?? 200,
    text: () => Promise.resolve(init.body ?? ""),
  } as Response;
}

function fetcherReturning(res: Response): typeof fetch {
  return (() => Promise.resolve(res)) as typeof fetch;
}

describe("fragment recognition", () => {
  test("partial markup is a fragment", () => {
    expect(isPanelFragmentHtml(FRAGMENT)).toBe(true);
    expect(isPanelFragmentHtml("  \n<section>list</section>")).toBe(true);
  });

  test("a full HTML document is not a fragment (the static host's SPA fallback)", () => {
    expect(isPanelFragmentHtml(SHELL_INDEX_HTML)).toBe(false);
    expect(isPanelFragmentHtml("<html><body>not found</body></html>")).toBe(false);
  });

  test("an empty or whitespace-only body is not a fragment", () => {
    expect(isPanelFragmentHtml("")).toBe(false);
    expect(isPanelFragmentHtml("   \n ")).toBe(false);
  });
});

describe("fetchPanelFragment", () => {
  test("returns the fragment HTML of an OK response, asking as a panel", async () => {
    let askedUrl = "";
    let askedInit: RequestInit | undefined;
    const fetcher = ((url: string, init?: RequestInit) => {
      askedUrl = url;
      askedInit = init;
      return Promise.resolve(fakeResponse({ body: FRAGMENT }));
    }) as typeof fetch;
    await expect(fetchPanelFragment("/Contacts?panel=1", fetcher)).resolves.toBe(FRAGMENT);
    expect(askedUrl).toBe("/Contacts?panel=1");
    if (!askedInit) throw new Error("the fetcher was never called");
    expect(askedInit.credentials).toBe("include");
    expect((askedInit.headers as Record<string, string>)["X-Panel"]).toBe("1");
  });

  test("a refused fetch (the localhost bug's ERR_CONNECTION_REFUSED) rejects", async () => {
    const refused = (() =>
      Promise.reject(new TypeError("Failed to fetch"))) as unknown as typeof fetch;
    await expect(
      fetchPanelFragment("http://localhost:5180/Contacts?panel=1", refused),
    ).rejects.toThrow("Failed to fetch");
  });

  test("a non-OK status rejects with the status riding along", async () => {
    const failing = fetcherReturning(fakeResponse({ status: 500, body: "boom" }));
    const err = await fetchPanelFragment("/Contacts?panel=1", failing).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PanelFragmentError);
    expect((err as PanelFragmentError).status).toBe(500);
    expect((err as Error).message).toContain("500");
  });

  test("a 404 rejects with status 404 (the edit body's record-is-gone case)", async () => {
    const missing = fetcherReturning(fakeResponse({ status: 404, body: "not found" }));
    const err = await fetchPanelFragment("/ContactsEdit/Open/9?panel=1", missing).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(PanelFragmentError);
    expect((err as PanelFragmentError).status).toBe(404);
  });

  test("a 200 full document (index.html from the static host) is a load failure, not content", async () => {
    const spaFallback = fetcherReturning(fakeResponse({ body: SHELL_INDEX_HTML }));
    const err = await fetchPanelFragment("/Contacts?panel=1", spaFallback).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PanelFragmentError);
    expect((err as Error).message).toContain("not a panel fragment");
  });

  test("a 200 empty body is a load failure", async () => {
    const empty = fetcherReturning(fakeResponse({ body: "" }));
    await expect(fetchPanelFragment("/Contacts?panel=1", empty)).rejects.toBeInstanceOf(
      PanelFragmentError,
    );
  });
});

describe("a failed master load leaves no spinner (the Loading… bug)", () => {
  test("started → fetch throws → failed: loading flag false, entry in error", async () => {
    const store = configureStore({ reducer: { panelData: panelDataReducer } });
    const url = "/Contacts?panel=1";
    const key = panelCacheKey("view-mvc-contacts", url);
    // Exactly MvcMasterBody's composition: the manifest has
    // already resolved the URL; the load starts, the fragment
    // fetch runs, and a throw pairs with panelLoadFailed.
    store.dispatch(panelLoadStarted({ key, url, entityKey: "contacts" }));
    expect(selectPanelLoading(store.getState(), "view-mvc-contacts")).toBe(true);
    const refused = (() =>
      Promise.reject(new TypeError("Failed to fetch"))) as unknown as typeof fetch;
    await expect(fetchPanelFragment(url, refused)).rejects.toThrow("Failed to fetch");
    store.dispatch(panelLoadFailed({ key }));
    expect(selectPanelLoading(store.getState(), "view-mvc-contacts")).toBe(false);
    expect(selectPanelEntry(store.getState(), key)?.status).toBe("error");
  });

  test("the SPA-fallback failure settles the same way", async () => {
    const store = configureStore({ reducer: { panelData: panelDataReducer } });
    const url = "/Contacts?panel=1";
    const key = panelCacheKey("view-mvc-contacts", url);
    store.dispatch(panelLoadStarted({ key, url, entityKey: "contacts" }));
    const spaFallback = fetcherReturning(fakeResponse({ body: SHELL_INDEX_HTML }));
    await expect(fetchPanelFragment(url, spaFallback)).rejects.toBeInstanceOf(PanelFragmentError);
    store.dispatch(panelLoadFailed({ key }));
    expect(selectPanelLoading(store.getState(), "view-mvc-contacts")).toBe(false);
    expect(selectPanelEntry(store.getState(), key)?.status).toBe("error");
  });
});
