// MVC panel manifest tests (Dec 24, 2026): pin the manifest
// client — strict parsing (anything off reads as "no
// manifest"), the fetch-once cache, and the URL builders'
// resolution order: the manifest's contacts entity when it has
// loaded, the built-in fallback when it has not (the MVC app
// down, or an older build without the endpoint). The fallback
// produces exactly the pre-manifest URLs, so the standalone
// POC behaves the same either way.

import { beforeEach, describe, expect, test } from "bun:test";
import {
  mvcEditUrl,
  mvcMasterUrl,
  mvcResultsUrl,
  panelSaveOutcome,
} from "../src/panels/mvc-contacts-core";
import {
  BUILTIN_BUSINESSES_ENTITY,
  BUILTIN_CONTACTS_ENTITY,
  BUILTIN_PERIODS_ENTITY,
  BUILTIN_USERS_ENTITY,
  loadMvcManifest,
  mvcManifest,
  mvcManifestEntity,
  parseMvcManifest,
  resetMvcManifest,
  type MvcPanelManifest,
} from "../src/panels/mvc-manifest";

const BASE = "http://localhost:5180";

/** The document PanelsController serves today (serialized from
 * PanelManifest.cs — the four declared entities, relations
 * included). */
const SERVED: MvcPanelManifest = {
  version: 1,
  entities: [
    {
      key: "contacts",
      title: "Contacts POC",
      masterUrl: "/Contacts?panel=1",
      resultsUrl: "/Contacts/Results?panel=1",
      openUrl: "/ContactsEdit/Open/{id}?panel=1",
      createUrl: "/ContactsEdit/Create?panel=1",
      searchParam: "q",
      changedEvent: "contacts:changed",
      relations: [],
    },
    {
      key: "businesses",
      title: "Businesses",
      masterUrl: "/Businesses?panel=1",
      resultsUrl: "/Businesses/Results?panel=1",
      openUrl: "/BusinessesEdit/Open/{id}?panel=1",
      createUrl: "/BusinessesEdit/Create?panel=1",
      searchParam: "q",
      changedEvent: "businesses:changed",
      relations: [],
    },
    {
      key: "users",
      title: "Users",
      masterUrl: "/Users?panel=1",
      resultsUrl: "/Users/Results?panel=1",
      openUrl: "/UsersEdit/Open/{id}?panel=1",
      createUrl: "/UsersEdit/Create?panel=1",
      searchParam: "q",
      changedEvent: "users:changed",
      relations: [{ field: "contactId", entity: "contacts", label: "+ Add contact" }],
    },
    {
      key: "periods",
      title: "Periods",
      masterUrl: "/Periods?panel=1",
      resultsUrl: "/Periods/Results?panel=1",
      openUrl: "/PeriodsEdit/Open/{id}?panel=1",
      createUrl: "/PeriodsEdit/Create?panel=1",
      searchParam: "q",
      changedEvent: "periods:changed",
      relations: [{ field: "businessId", entity: "businesses", label: "+ Add business" }],
    },
  ],
};

/** A manifest that declares DIFFERENT routes under the contacts
 * key — if the builders produce these URLs, resolution really
 * goes through the manifest. */
const REDECLARED: MvcPanelManifest = {
  version: 1,
  entities: [
    {
      key: "contacts",
      title: "People",
      masterUrl: "/People?panel=1",
      resultsUrl: "/People/Results?panel=1",
      openUrl: "/PeopleEdit/Open/{id}?panel=1",
      createUrl: "/PeopleEdit/Create?panel=1",
      searchParam: "term",
      changedEvent: "people:changed",
      relations: [],
    },
  ],
};

type Fetcher = typeof fetch;

function okFetcher(document: unknown, counter?: { calls: number }): Fetcher {
  return (async () => {
    if (counter) counter.calls += 1;
    return { ok: true, json: async () => document };
  }) as unknown as Fetcher;
}

function failingFetcher(): Fetcher {
  return (async () => {
    throw new Error("connection refused");
  }) as unknown as Fetcher;
}

beforeEach(() => {
  resetMvcManifest();
});

describe("manifest parsing", () => {
  test("the served document parses, entity intact", () => {
    const parsed = parseMvcManifest(JSON.parse(JSON.stringify(SERVED)));
    expect(parsed).toEqual(SERVED);
    expect(parsed?.entities[0]).toEqual(BUILTIN_CONTACTS_ENTITY);
  });

  test("the served document declares all four entities, matching the built-in fallbacks", () => {
    const parsed = parseMvcManifest(JSON.parse(JSON.stringify(SERVED)));
    expect(parsed?.entities.map((e) => e.key)).toEqual(["contacts", "businesses", "users", "periods"]);
    expect(parsed?.entities[1]).toEqual(BUILTIN_BUSINESSES_ENTITY);
    expect(parsed?.entities[2]).toEqual(BUILTIN_USERS_ENTITY);
    expect(parsed?.entities[3]).toEqual(BUILTIN_PERIODS_ENTITY);
  });

  test("relations parse: field, related entity key, link label", () => {
    const parsed = parseMvcManifest(JSON.parse(JSON.stringify(SERVED)));
    expect(parsed?.entities[2].relations).toEqual([
      { field: "contactId", entity: "contacts", label: "+ Add contact" },
    ]);
    expect(parsed?.entities[3].relations).toEqual([
      { field: "businessId", entity: "businesses", label: "+ Add business" },
    ]);
    expect(parsed?.entities[0].relations).toEqual([]);
  });

  test("a document without relations parses with the list normalized to empty", () => {
    const bare = JSON.parse(JSON.stringify(SERVED)) as { entities: Record<string, unknown>[] };
    for (const entity of bare.entities) delete entity.relations;
    const parsed = parseMvcManifest(bare);
    expect(parsed?.entities.map((e) => e.relations)).toEqual([[], [], [], []]);
  });

  test("malformed relations read as no manifest", () => {
    const notAList = JSON.parse(JSON.stringify(SERVED)) as { entities: Record<string, unknown>[] };
    notAList.entities[2].relations = "contactId";
    expect(parseMvcManifest(notAList)).toBeNull();
    const blankLabel = JSON.parse(JSON.stringify(SERVED)) as {
      entities: { relations: Record<string, unknown>[] }[];
    };
    blankLabel.entities[2].relations[0].label = "";
    expect(parseMvcManifest(blankLabel)).toBeNull();
    const missingEntity = JSON.parse(JSON.stringify(SERVED)) as {
      entities: { relations: Record<string, unknown>[] }[];
    };
    delete missingEntity.entities[3].relations[0].entity;
    expect(parseMvcManifest(missingEntity)).toBeNull();
  });

  test("anything off reads as no manifest", () => {
    expect(parseMvcManifest(null)).toBeNull();
    expect(parseMvcManifest("manifest")).toBeNull();
    expect(parseMvcManifest({ version: 2, entities: [] })).toBeNull();
    expect(parseMvcManifest({ version: 1 })).toBeNull();
    expect(parseMvcManifest({ version: 1, entities: "contacts" })).toBeNull();
    expect(parseMvcManifest({ version: 1, entities: [null] })).toBeNull();
    const missing = JSON.parse(JSON.stringify(SERVED)) as { entities: Record<string, unknown>[] };
    delete missing.entities[0].changedEvent;
    expect(parseMvcManifest(missing)).toBeNull();
    const blank = JSON.parse(JSON.stringify(SERVED)) as { entities: Record<string, unknown>[] };
    blank.entities[0].masterUrl = "";
    expect(parseMvcManifest(blank)).toBeNull();
  });
});

describe("manifest loading + cache", () => {
  test("a successful load is cached and served to the entity lookup", async () => {
    const counter = { calls: 0 };
    const loaded = await loadMvcManifest(BASE, okFetcher(SERVED, counter));
    expect(loaded).toEqual(SERVED);
    expect(mvcManifest()).toEqual(SERVED);
    expect(mvcManifestEntity("contacts")).toEqual(BUILTIN_CONTACTS_ENTITY);
    expect(mvcManifestEntity("orders")).toBeUndefined();
    // The second call is the cache, not the network.
    await loadMvcManifest(BASE, okFetcher(SERVED, counter));
    expect(counter.calls).toBe(1);
  });

  test("the load asks the MVC base for /Panels/Manifest", async () => {
    let asked = "";
    let requestOptions: RequestInit | undefined;
    const fetcher = (async (url: string, options?: RequestInit) => {
      asked = url;
      requestOptions = options;
      return { ok: true, json: async () => SERVED };
    }) as unknown as Fetcher;
    await loadMvcManifest(BASE, fetcher);
    expect(asked).toBe("http://localhost:5180/Panels/Manifest");
    expect(requestOptions?.credentials).toBe("include");
  });

  test("a failed load resolves null, caches nothing, and may be retried", async () => {
    await expect(loadMvcManifest(BASE, failingFetcher())).resolves.toBeNull();
    expect(mvcManifest()).toBeNull();
    expect(mvcManifestEntity("contacts")).toBeUndefined();
    const loaded = await loadMvcManifest(BASE, okFetcher(SERVED));
    expect(loaded).toEqual(SERVED);
  });

  test("a non-OK answer and an unparseable document both read as no manifest", async () => {
    const notOk = (async () => ({ ok: false, json: async () => SERVED })) as unknown as Fetcher;
    await expect(loadMvcManifest(BASE, notOk)).resolves.toBeNull();
    resetMvcManifest();
    await expect(loadMvcManifest(BASE, okFetcher({ version: 99 }))).resolves.toBeNull();
    expect(mvcManifest()).toBeNull();
  });
});

describe("URL resolution", () => {
  test("fallback: with no manifest loaded the builders produce the built-in URLs", () => {
    expect(mvcMasterUrl(BASE)).toBe("http://localhost:5180/Contacts?panel=1");
    expect(mvcMasterUrl(BASE, "harbor")).toBe("http://localhost:5180/Contacts?panel=1&q=harbor");
    expect(mvcResultsUrl(BASE, "lee")).toBe("http://localhost:5180/Contacts/Results?panel=1&q=lee");
    expect(mvcEditUrl(BASE, 5)).toBe("http://localhost:5180/ContactsEdit/Open/5?panel=1");
    expect(mvcEditUrl(BASE, null)).toBe("http://localhost:5180/ContactsEdit/Create?panel=1");
  });

  test("fallback: a failed manifest load leaves the built-in URLs in charge", async () => {
    await loadMvcManifest(BASE, failingFetcher());
    expect(mvcMasterUrl(BASE, "harbor")).toBe("http://localhost:5180/Contacts?panel=1&q=harbor");
    expect(mvcEditUrl(BASE, 5)).toBe("http://localhost:5180/ContactsEdit/Open/5?panel=1");
  });

  test("manifest: the builders resolve through the declared entity", async () => {
    await loadMvcManifest(BASE, okFetcher(REDECLARED));
    expect(mvcMasterUrl(BASE)).toBe("http://localhost:5180/People?panel=1");
    expect(mvcMasterUrl(BASE, "fox")).toBe("http://localhost:5180/People?panel=1&term=fox");
    expect(mvcResultsUrl(BASE)).toBe("http://localhost:5180/People/Results?panel=1");
    expect(mvcEditUrl(BASE, 4)).toBe("http://localhost:5180/PeopleEdit/Open/4?panel=1");
    expect(mvcEditUrl(BASE, null)).toBe("http://localhost:5180/PeopleEdit/Create?panel=1");
  });

  test("manifest: the save outcome reads the declared change event", async () => {
    const headers = (value: string | null) => ({
      get: (name: string) => (name === "HX-Trigger" ? value : null),
    });
    // Before the load, the built-in event decides.
    expect(panelSaveOutcome(headers("contacts:changed"))).toBe("changed");
    await loadMvcManifest(BASE, okFetcher(REDECLARED));
    expect(panelSaveOutcome(headers("people:changed"))).toBe("changed");
    expect(panelSaveOutcome(headers("contacts:changed"))).toBe("form");
  });
});
