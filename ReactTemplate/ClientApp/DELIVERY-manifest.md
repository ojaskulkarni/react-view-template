# Delivery — Panel manifest for the MVC Panel Host POC

Dec 24, 2026. The manifest step approved the same day, built on top of the
Contacts POC (see DELIVERY-mvc-panel-host.md). No entity route is hardcoded
in the shell anymore: the MVC app declares its panels, the shell discovers
them. Behavior is unchanged — same panel ids, same X-Panel header, same
HX-Trigger handling; the values the shell uses are the same, now served
instead of compiled in. No commits or pushes — that stays your step.

## What changed (7 files)

MVC side (ReactTemplate, still net10.0):

- **NEW `ReactTemplate/Controllers/PanelsController.cs`** —
  `GET /Panels/Manifest` returns the declaration as JSON:
  `{ version: 1, entities: [ { key: "contacts", title: "Contacts POC",
  masterUrl: "/Contacts?panel=1", resultsUrl: "/Contacts/Results?panel=1",
  openUrl: "/ContactsEdit/Open/{id}?panel=1",
  createUrl: "/ContactsEdit/Create?panel=1", searchParam: "q",
  changedEvent: "contacts:changed" } ] }`. URLs are relative to the MVC
  base; `openUrl` carries the `{id}` placeholder.

Shell side:

- **NEW `src/panels/mvc-manifest.ts`** — the manifest client.
  `loadMvcManifest(base)` fetches `${mvcBaseUrl()}/Panels/Manifest` once
  and caches it (module-level, like the facade's registries); it never
  rejects — a failed fetch resolves null and may be retried by a later
  panel load, so a panel opened after the MVC app comes up still
  discovers the manifest. `parseMvcManifest` is strict (version exactly 1,
  every entity field a non-empty string); anything off reads as "no
  manifest". The module also carries `BUILTIN_CONTACTS_ENTITY` — the
  pre-manifest values, kept as the fallback.
- **`src/panels/mvc-contacts-core.ts`** — the URL builders
  (`mvcMasterUrl`, `mvcResultsUrl`, `mvcEditUrl`) and `panelSaveOutcome`
  now resolve through the manifest's contacts entity when it has loaded,
  and through the built-in entity when it has not. The search parameter
  and the change-event name come from the entity, not from literals.
- **`src/panels/mvc-bodies.tsx`** — both bodies await
  `loadMvcManifest(base)` at the top of their load, before resolving
  their fragment URL (cached after the first fetch, so this costs
  nothing on later loads).
- **`src/panels/openers.ts`** — `openMvcContactEdit` warms the manifest
  load on click, so the edit panel that mounts next resolves through
  the declaration; the descriptor flow stays synchronous, untouched.
- **NEW `tests/mvc-manifest.test.ts`** — 10 tests: strict parsing
  (including that the served document parses to exactly the built-in
  entity), fetch-once caching, the `/Panels/Manifest` URL, failure /
  non-OK / unparseable all reading as "no manifest" with retry,
  fallback URLs identical to the pre-manifest values, resolution
  through a re-declared entity (different routes, search param, and
  change event), and the save outcome reading the declared event.

## How it works, in one pass

1. You click Contacts POC; the master body mounts and awaits
   `loadMvcManifest` — one GET to `http://localhost:5180/Panels/Manifest`.
2. The builders read the cached contacts entity: master, results, open
   (`{id}` substituted), and create URLs, the `q` search parameter, and
   the `contacts:changed` event name all come from the declaration.
3. If the manifest never loads (MVC app down, or an older ReactTemplate
   build without the endpoint), the builders use the built-in entity —
   byte-for-byte the URLs the POC always produced. The POC cannot break
   for want of a manifest; it can only stop being current.

## Adding an entity after this

Server side only:

1. Add the entity's controllers and views in ReactTemplate, following
   the Contacts pair (dual-mode actions: full page standalone, fragment
   under `?panel=1` / `X-Panel: 1`; a panel-mode POST returns the
   updated list fragment plus the entity's `HX-Trigger` event, never a
   bare 302).
2. Add one entry to the manifest in `PanelsController` — key, title,
   the four URLs, the search parameter, the change event.
3. Nothing in the shell changes for the URL layer. (A launcher entry
   and a panel body per entity are still shell code — the manifest
   removes the hardcoded *routes*, which was this step's scope.)

Keep the built-in fallback in `mvc-manifest.ts` in step with the
contacts entry here; the parsing test pins them equal.

## Verification

- `dotnet build` (ReactTemplate, SDK 10): **0 warnings, 0 errors**.
- Live curl against `dotnet run` on http://localhost:5180:
  `GET /Panels/Manifest` → 200 with exactly the JSON above;
  `/Contacts?panel=1`, `/Contacts/Results?panel=1&q=harbor`,
  `/ContactsEdit/Open/1?panel=1`, and `/Agent/Contract` all still 200.
- Tests: **174 pass / 0 fail** (164 POC baseline + 10 new), 1,094
  assertions.
- `npm run build`: succeeds. `oxlint` on `src` + `tests`: 0 warnings,
  0 errors. (A repo-wide `npm run lint` also scans `dist/` output and
  reports warnings from the minified bundles — pre-existing, not from
  this change.)

## Your smoke steps

1. Terminal in `ReactTemplate\`: `dotnet run` → http://localhost:5180.
   Check the manifest itself in a browser or a second terminal:
   `curl http://localhost:5180/Panels/Manifest`.
2. Terminal at the repo root: `npm run dev` → Vite on 5173.
3. Click **Contacts POC** in the left launcher. Search, Open, New,
   save, and delete should behave exactly as in the POC smoke test —
   because the URLs are the same, now fetched from the manifest
   instead of compiled into the shell. (Optional proof: rename a route
   in `PanelsController`, restart the MVC app, reload the shell — the
   panels follow the declaration.)

## Delivery

Written to the PC clone `C:\Users\ojas_\source\repos\react-view-template`
and verified by read-back: the 6 files above plus this note. Skipped, as
before: `package-lock.json` (your Windows copy differs from staging) and
`dist/` (build output). No commits or pushes anywhere.
