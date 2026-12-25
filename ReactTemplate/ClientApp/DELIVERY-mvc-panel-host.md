# Delivery — MVC panel host: ReactTemplate Contacts POC (Dec 24, 2026)

The MVC Panel Host POC, built to `~/workspace/mvc-panel-host/SPEC.md`
and delivered into the existing React View Template tree — the
staging tree here, and the PC clone at
`C:\Users\ojas_\source\repos\react-view-template` (see "PC delivery"
below). Nothing was committed or pushed anywhere; committing is
Ojas's step, as always.

Commit message (suggested): `React View Template: MVC panel host — ReactTemplate Contacts POC (MVC two-form app, Dockview fragment panels, agent contract)`

## What was built

Three phases, one service layer underneath all of them:

1. **ReactTemplate** — a new ASP.NET Core MVC project (net10.0)
   inside the RVT tree at `ReactTemplate/`, implementing the
   Contacts two-form layout: a master (search/lookup + list +
   New) and an edit form (open / create / save / delete), over an
   in-memory repository. No database.
2. **Dockview hosting in the shell** — the same two forms as
   server-rendered fragments inside Dockview panels: a "Contacts
   POC" entry in the left launcher opens the master panel; Open /
   New open the edit form in a separate Dockview panel beside it.
   Dockview is the only docking library involved — the template's
   existing engine, nothing new introduced.
3. **AgentController** — a declared JSON agent contract + dispatch
   endpoint on the MVC app, in the Dec 24, 2026 contract style,
   executing through the same repository the controllers use.

## Design points confirmed during the build (Ojas's directions)

- The work updates the **existing** React View Template repo — the
  ReactTemplate project lives inside that tree; no new solution or
  repo was created.
- Master form: an **Open button on each row**, a **New button
  above the list**. New opens an **empty** edit form (basic contact
  information); Open loads the existing record. From the edit form
  the user can save a brand-new contact, edit the opened one, or
  delete it.
- In the shell, the edit form opens in a **separate Dockview
  panel** — never a modal, never a page load, never a replacement
  of the master panel. Opening a record whose edit panel is
  already open **focuses it** instead of opening a duplicate
  (deterministic panel ids + the facade's focus-or-create rule).
- Research alignment (dockable-UI report, Dec 24, 2026): fragment
  injection is the hosting mechanism; a panel-mode POST **never
  returns a bare 302**; layout persistence stores panel
  identity/params only, never HTML; fragments carry **no scripts**
  — the shell owns scripting. Where the research cites
  `$.validator.unobtrusive.parse(el)` / `htmx.process(el)`, this
  stack's equivalent is the bodies' event delegation on the panel
  container (bound once, works for any injected fragment) plus
  authoritative server-side validation — the POC's fragments use
  no client-side validation library, so there is nothing to
  re-parse.

## Phase 1 — the MVC app (`ReactTemplate/`)

```
ReactTemplate/
  ReactTemplate.csproj            net10.0, no external packages
  Program.cs                      MVC + singleton repository + dev CORS (below)
  Properties/launchSettings.json  http://localhost:5173
  Models/Contact.cs               Id, Name, Email, Phone, Company
  ViewModels/ContactFormViewModel.cs   the edit form + validation
  ViewModels/ContactsIndexViewModel.cs the master (query + results)
  Services/IContactRepository.cs  Search / GetById / Add / Update / Delete
  Services/ContactRepository.cs   in-memory, lock-guarded, 6 seeded contacts
  Support/PanelRequest.cs         panel-mode detection + the change signal names
  Controllers/ContactsController.cs      the master
  Controllers/ContactsEditController.cs  the edit form
  Controllers/HomeController.cs          / → Contacts
  Controllers/AgentController.cs         Phase 3 (below)
  Views/Contacts/Index.cshtml            standalone master (layout + _Master)
  Views/Contacts/_Master.cshtml          the master fragment (source of truth)
  Views/Contacts/_Results.cshtml         the list alone
  Views/ContactsEdit/Edit.cshtml         standalone edit page (layout + _EditForm)
  Views/ContactsEdit/_EditForm.cshtml    the edit fragment (one form + delete form)
  Views/Shared/_Layout.cshtml, _ViewStart, _ViewImports
  wwwroot/css/site.css
```

| Controller | Action | Standalone | Panel mode (`?panel=1` or `X-Panel: 1`) |
| --- | --- | --- | --- |
| Contacts | `Index(q)` | full page | `_Master` fragment |
| Contacts | `Results(q)` | list partial | list partial (what save/delete return) |
| ContactsEdit | `Open(id)` | full page | `_EditForm` fragment; missing record → **404** |
| ContactsEdit | `Create()` | full page | empty `_EditForm` fragment |
| ContactsEdit | `Save(model)` POST, antiforgery | invalid → page with errors; valid → **302** to the master (PRG) | invalid → form fragment with errors; valid → **updated list fragment + `HX-Trigger: contacts:changed`** |
| ContactsEdit | `Delete(id)` POST, antiforgery | **302** to the master | updated list fragment + `HX-Trigger: contacts:changed` |

The seeded contacts: Alex Morgan and Taylor Reed (Harbor Books),
Sam Lee and Casey Kim (Northwind Studio), Priya Nair (Kite
Systems), Jordan Blake (Bluefin Labs).

**Panel mode, precisely:** one action serves both modes
(`PanelRequest.IsPanel`). The panel-mode POST result is the
research's pattern: never a bare redirect (a fetch would follow
it silently and lose the outcome) — success returns the updated
`_Results` fragment plus the `HX-Trigger: contacts:changed`
change signal; failure returns the form fragment with the
validation errors in it. The antiforgery token rides in the form
itself (form Tag Helper), exactly as a standalone post carries it.

**Dev CORS:** `Program.cs` adds a `ReactShell` policy for the
Vite dev origins (`http://localhost:5180`, `127.0.0.1:5180`) with
credentials allowed and `HX-Trigger` exposed — the shell fetches
fragments cross-origin, and the antiforgery cookie set by a
fragment GET must flow back on the form POST. This is a POC/dev
setting: a production host serves shell and MVC app from one
origin and needs no policy.

## Phase 2 — Dockview hosting (React side)

| File | What it is |
| --- | --- |
| `src/panels/mvc-contacts-core.ts` (new) | The pure core: fragment URL builders, panel ids/descriptors, the save-outcome rule, the contacts-changed bus. |
| `src/panels/mvc-bodies.tsx` (new) | `MvcContactsMasterBody` + `MvcContactEditBody` — the fragment hosts. |
| `src/store/layoutSlice.ts` (changed) | One registry line: `{ id: "view-mvc-contacts", kind: "panel", title: "Contacts POC", panelId: "mvc-contacts" }` — this is what puts the POC in the **left launcher**, beside the existing entries. |
| `src/panels/ViewPanel.tsx` (changed) | Two dispatch entries: `mvc-contacts` → master body, `mvc-contact-edit` → edit body. |
| `src/panels/openers.ts` (changed) | `openMvcContactEdit(contactId, name?)` — the typed opener, through the facade like every other opener. |
| `src/styles/mvc-contacts.css` (new) | The fragment styles, scoped under `.mvc-fragment` (a copy of the MVC `site.css` fragment rules — keep the two in step). |
| `src/main.tsx` (changed) | Imports `mvc-contacts.css` with the other style sheets. |
| `tests/mvc-contacts.test.ts` (new) | 11 tests over the core (below). |

How it flows:

- The launcher's **Contacts POC** button opens the master panel.
  The master body fetches `GET /Contacts?panel=1` (header
  `X-Panel: 1`, credentials included) and injects the fragment.
- **Search** submits are intercepted and re-fetch the master
  fragment with the query — the page never navigates.
- **Open** (each row) and **New** (above the list) are intercepted
  and routed to `openMvcContactEdit`, which opens the edit panel
  through the facade — the template's only panel-opening path.
  In docked mode the binding places the new panel **right of the
  active panel** (the click just made the master active, so the
  edit panel lands beside the master); in tabbed mode it stacks
  as a tab in the same group. Panel ids are deterministic
  (`mvc-contact-edit-<id>`, `mvc-contact-edit-new` for the shared
  new-contact panel), so re-opening a record **focuses** its
  existing edit panel — focus-or-create, never a duplicate.
- **Edit panel submits** are intercepted: the form's own
  `FormData` (antiforgery token included) is posted by fetch to
  the form's action resolved against the MVC base URL — never the
  shell's origin. A `contacts:changed` outcome notifies the
  master through the bus (every open master panel reloads its
  list, keeping its current lookup text) and closes the edit
  panel; a form outcome re-renders the returned fragment
  (validation errors). Delete asks for confirmation first.
  Typing marks the panel dirty, so the binding's standard
  unsaved-edit guard covers these panels too.
- **Persistence:** descriptors carry identity only (panel key +
  recordId). A restored panel re-fetches its fragment; a restored
  edit panel whose contact was deleted reads the action's 404
  and shows "This contact no longer exists" in the panel.
- The MVC base URL is `VITE_MVC_BASE_URL` when set, else
  `http://localhost:5173`. If the MVC app is down, the master
  panel shows the error and a Retry button — never a blank panel.

## Phase 3 — the agent contract (`AgentController`)

- `GET /Agent/Contract` — the declared contract: the contact
  entity's fields (name, label, type, required, writable), the
  dispatch shape, the four operations with parameters and a
  worked example each, the write flags, and the standing rules.
- `POST /Agent/Dispatch` — one call
  `{ "operation": "...", "parameters": { ... } }`, answered with
  `{ ok, operation, result }` or `{ ok: false, operation, error }`
  (validation refusals carry the field errors in `details`).

| Operation | Write | What it does |
| --- | --- | --- |
| `contacts.search` | no | Lookup over the repository; blank q returns all, name order. |
| `contacts.open` | no | One contact as the edit form shows it; no id → the blank new-contact shape (`isNew: true`). |
| `contacts.save` | **yes** | Add (no id / id 0) or modify; the edit form's own validation via the same view model. Returns the saved record. |
| `contacts.delete` | **yes** | Delete by id; a missing id is refused. |

Every operation executes through `IContactRepository` — the same
service the two MVC controllers use. There is no second
implementation. Unknown operations are refused whole-call, naming
the declared ones; a refused call changes nothing.

**The agent split (documented next step, not built):** this
controller covers the server-side operations. *Opening a panel*
from an agent — "open Priya Nair's edit form" as a UI act — is a
**browser-side tool**: it needs a live agent-to-UI session in the
AG-UI pattern (the research report's §5/§6), where a frontend
tool's handler calls the shell's own opener
(`openMvcContactEdit`) in the user's browser. A headless agent
with only this contract can search/open/save/delete data; it
cannot move the user's panels. Wiring an AG-UI session to the
shell is the follow-up step when an agent host is chosen.

## Verification (all run in VM staging, Dec 24, 2026)

| Check | Result |
| --- | --- |
| `dotnet build` (ReactTemplate, .NET SDK 10.0.404) | **succeeded, 0 warnings, 0 errors** (before and after Phase 3) |
| Standalone master page (`GET /Contacts`) | full page with layout, all 6 seeded contacts, New above the list |
| Search (`?q=harbor`) | exactly Alex Morgan + Taylor Reed |
| Panel master fragment (`?panel=1`) | no layout markup; `data-open-edit` on all 6 rows + `data-open-new` |
| Edit form, record 3, both modes | layout standalone, none in panel; Priya Nair's values + antiforgery token present |
| Panel-mode Save (new contact, cookie jar + token + `X-Panel: 1`) | **200**, `HX-Trigger: contacts:changed`, body = updated list fragment containing the new contact; contact then found in the master list |
| Panel-mode Save, invalid data | form fragment with "The Name field is required", no layout |
| Panel-mode Delete | `HX-Trigger: contacts:changed`; record absent from the returned list |
| Standalone Save | **302** to `/Contacts` (classic PRG kept) |
| `Open` of a missing record (panel mode) | **404** |
| `bun test` | **164 pass / 0 fail, 1056 assertions** (baseline 153 / 1028; +11 new tests in `tests/mvc-contacts.test.ts`: URL builders, panel ids, descriptors, registry entry, layout round-trip, save-outcome rule, bus) |
| `npm run build` (`tsc -b && vite build`) | **succeeds** |
| `npx oxlint src tests` | **0 warnings / 0 errors** |
| Agent contract (`GET /Agent/Contract`) | 4 operations; `contacts.save` / `contacts.delete` marked `write: true`, reads `write: false`; entity fields listed |
| Agent dispatch | search "harbor" → 2 contacts; open id 3 → Priya Nair; open blank → `isNew: true`; save → created id 7; follow-up search finds it; delete → `deleted: 7`; search again → 0; unknown operation refused naming the declared operations; invalid save refused with per-field errors |

Not run: a live browser smoke of the shell against the MVC app
(the panels' logic is unit-tested and the fragment endpoints are
curl-verified; the click-through is Ojas's smoke step below).

## PC delivery (Dec 24, 2026)

Delivered into `C:\Users\ojas_\source\repos\react-view-template`
(the GitHub clone) with `files.write` (byte-for-byte `vm_path`
copies), **32 files**, each verified by reading it back
(`size_bytes` + line count + content head matched the source;
the four changed files also spot-checked at the added lines):

- **ReactTemplate/** — all 23 project files (csproj, Program.cs,
  appsettings, launchSettings, Models, ViewModels, Services,
  Support, all 4 controllers, all 8 views, site.css).
  `bin/` and `obj/` were **not** delivered.
- **New React files** — `src/panels/mvc-contacts-core.ts`,
  `src/panels/mvc-bodies.tsx`, `src/styles/mvc-contacts.css`,
  `tests/mvc-contacts.test.ts`.
- **Changed React files** — `src/store/layoutSlice.ts`,
  `src/panels/ViewPanel.tsx`, `src/panels/openers.ts`,
  `src/main.tsx`. Before overwriting, each PC file was proven
  identical to the staging base (the clone's files are the
  staging files with CRLF line endings — size arithmetic matched
  exactly on every file), and the updated versions were written
  **with CRLF endings** so the working-tree diff shows only the
  added lines.
- This note, at the repo root.

**Skipped / conflicts:**

- `package-lock.json` — the PC copy (63,788 B) differs from
  staging (61,897 B): it carries his Windows build's change
  (commit ccf7854). This work does not touch it; **left exactly
  as it was**.
- `dist/` — build output; the PC clone has its own from his
  Windows build. Not delivered; `npm run build` regenerates it.
- No other PC file differed from the staging base in any file
  this work created or changed.

Nothing was committed or pushed — in the PC clone or anywhere
else.

## Run it (Ojas's steps)

1. Start the MVC app: in `ReactTemplate/`, `dotnet run` — it
   serves http://localhost:5173. (Needs a .NET 10 SDK: the
   MacBook Pro has 10.0.103; the Windows PC's newest SDK is
   9.0.321 as of Dec 24, 2026 — install 10 there or run this
   piece on the Mac.)
2. Start the shell: in the repo root, `npm run dev` (Vite,
   http://localhost:5180 — the origin the MVC app's dev CORS
   policy allows).
3. In the launcher (left panel), click **Contacts POC**. Search,
   Open a row, New, save, delete — the master list refreshes on
   every save.
4. Optional: `curl http://localhost:5173/Agent/Contract` for the
   agent surface.

## Open items / limits

- In-memory data: the repository resets on every MVC app
  restart; an EF Core implementation drops in behind
  `IContactRepository` without touching any driver.
- The POC endpoints have no authentication — a dev surface, like
  the templates' demo claims. The agent contract's write flags
  mark where a host's confirmation belongs.
- Panel-mode is detected by `?panel=1` / `X-Panel: 1`; the
  shell sends both.
- The two style sheets (MVC `site.css`, shell
  `mvc-contacts.css`) each carry the fragment rules — a fragment
  markup change updates both.
