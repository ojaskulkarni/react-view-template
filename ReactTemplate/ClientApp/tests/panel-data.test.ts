// Panel data cache tests (Dec 24, 2026): the Redux fragment
// cache's serve-from-state semantics (UC-23, UC-24, UC-25).
// Switching panels never refetches — refresh is explicit or
// follows the entity's changed event — and the per-panel
// processing indicator reads the panel's loading flag from the
// store. The cache holds the panel's record limit of records
// (default 1,000).

import { describe, expect, test } from "bun:test";
import { configureStore } from "@reduxjs/toolkit";
import panelDataReducer, {
  panelCacheKey,
  panelEntityInvalidated,
  panelInvalidated,
  panelLoadFailed,
  panelLoadStarted,
  panelLoadSucceeded,
  selectPanelEntry,
  selectPanelLoading,
} from "../src/store/panelDataSlice";

function makeStore() {
  return configureStore({ reducer: { panelData: panelDataReducer } });
}

const USERS_URL = "http://localhost:5180/Users?panel=1&take=1000";
const USERS_KEY = panelCacheKey("view-mvc-users", USERS_URL);

describe("processing indicator follows the panel loading flag (UC-23)", () => {
  test("loading is true during a load and false after success or failure", () => {
    const store = makeStore();
    expect(selectPanelLoading(store.getState(), "view-mvc-users")).toBe(false);
    store.dispatch(panelLoadStarted({ key: USERS_KEY, url: USERS_URL, entityKey: "users" }));
    expect(selectPanelLoading(store.getState(), "view-mvc-users")).toBe(true);
    // Another panel's flag is independent (per-panel indicator).
    expect(selectPanelLoading(store.getState(), "view-mvc-periods")).toBe(false);
    store.dispatch(panelLoadSucceeded({ key: USERS_KEY, html: "<section>users</section>" }));
    expect(selectPanelLoading(store.getState(), "view-mvc-users")).toBe(false);

    store.dispatch(panelLoadStarted({ key: USERS_KEY, url: USERS_URL, entityKey: "users" }));
    store.dispatch(panelLoadFailed({ key: USERS_KEY }));
    expect(selectPanelLoading(store.getState(), "view-mvc-users")).toBe(false);
    expect(selectPanelEntry(store.getState(), USERS_KEY)?.status).toBe("error");
  });
});

describe("cache serves from state and invalidates on the entity change event (UC-24)", () => {
  test("a ready entry is the panel's data until invalidated; switches change nothing", () => {
    const store = makeStore();
    store.dispatch(panelLoadStarted({ key: USERS_KEY, url: USERS_URL, entityKey: "users" }));
    store.dispatch(panelLoadSucceeded({ key: USERS_KEY, html: "<section>v1</section>" }));
    // A panel switch dispatches nothing: the entry stands as-is.
    expect(selectPanelEntry(store.getState(), USERS_KEY)?.html).toBe("<section>v1</section>");
    expect(selectPanelEntry(store.getState(), USERS_KEY)?.status).toBe("ready");

    // Another entity's change does not touch it.
    store.dispatch(panelEntityInvalidated({ entityKey: "businesses" }));
    expect(selectPanelEntry(store.getState(), USERS_KEY)?.html).toBe("<section>v1</section>");

    // THIS entity's changed event drops the entry: the next load
    // is a genuine refetch (never stale data after a change).
    store.dispatch(panelEntityInvalidated({ entityKey: "users" }));
    expect(selectPanelEntry(store.getState(), USERS_KEY)).toBeUndefined();
  });

  test("an explicit per-panel invalidation drops only that panel's entries", () => {
    const store = makeStore();
    const periodsKey = panelCacheKey("view-mvc-periods", "http://x/Periods?panel=1");
    store.dispatch(panelLoadStarted({ key: USERS_KEY, url: USERS_URL, entityKey: "users" }));
    store.dispatch(panelLoadSucceeded({ key: USERS_KEY, html: "u" }));
    store.dispatch(panelLoadStarted({ key: periodsKey, url: "http://x/Periods?panel=1", entityKey: "periods" }));
    store.dispatch(panelLoadSucceeded({ key: periodsKey, html: "p" }));
    store.dispatch(panelInvalidated({ panelId: "view-mvc-users" }));
    expect(selectPanelEntry(store.getState(), USERS_KEY)).toBeUndefined();
    expect(selectPanelEntry(store.getState(), periodsKey)?.html).toBe("p");
  });

  test("different parameters are different entries (the URL is part of the key)", () => {
    const searched = panelCacheKey("view-mvc-users", "http://x/Users?panel=1&q=priya&take=1000");
    expect(searched).not.toBe(USERS_KEY);
    expect(USERS_KEY.startsWith("view-mvc-users::")).toBe(true);
  });
});

describe("no record cap (UC-25, corrected Dec 24, 2026)", () => {
  test("the slice carries no record-limit machinery: panels fetch complete result sets", () => {
    // Ojas's correction removed the 1,000-record default and
    // the per-panel override entirely — the slice has no limit
    // state, and the master/direct request builders send no
    // take parameter (pinned in schema-direct-entity.test.ts).
    const store = makeStore();
    expect(Object.keys(store.getState().panelData)).toEqual(["entries"]);
  });
});
