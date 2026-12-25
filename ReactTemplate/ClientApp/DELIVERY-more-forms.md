# DELIVERY — More MVC forms + two-section launcher + related-entity create links (Dec 24, 2026)

The Contacts POC pattern is now general: three more entities from the template's own
data model have full MVC form pairs (master + edit), the panel manifest declares all
four entities, the shell hosts every one of them through the same generic machinery,
the launcher is split into a certified section and a manifest-driven dynamic section,
and genuine related-entity columns render a create link when empty.

**Target framework: .NET 8 (`net8.0`) throughout.** ReactTemplate was retargeted
from net10.0 to net8.0 on Dec 24, 2026 at Ojas's direction (the library will be
used in .NET 8-based code): one line in `ReactTemplate/ReactTemplate.csproj`
(`<TargetFramework>net8.0</TargetFramework>`); the project had no package
references to adjust. After the retarget the build is clean (0 warnings /
0 errors) and the curl verifications were re-run end to end on net8.0 (manifest,
master/results/open fragments, related create links, panel-mode save with
`HX-Trigger`, agent contract + dispatch) — all pass.

## Entities used — all pre-existing in the template's data model

| Entity | Evidence it already existed | Seed records (from the template) |
|---|---|---|
| Businesses | `Business {id, name}` in `src/domain/types.ts`; `saveBusiness`/`addBusiness` in `src/data/source.ts`; seeded in `src/data/app-data.ts` | (1, "Sunny Day Cafe"), (2, "Riverside Dental Studio") |
| Users | `AppUser {id, name, role, contactId?}` in `src/domain/types.ts`; `saveUser` in `src/data/source.ts`; agent contract "users" lookup in `src/agent/contract.ts` | (1, Alex Morgan, admin), (2, Sam Lee, regular), (3, Priya Nair, contact) |
| Periods | `Period {id, businessId, label, status, startsOn?, endsOn?}` in `src/domain/types.ts`; `savePeriod`; contract "periods" lookup | 4 records: Dec 2026 + Jan 2027 reviews for both businesses |

The MVC repositories seed exactly those records. One mapping note: Priya's user
record carries `ContactId = 3` — in the MVC app's own ContactRepository seed, id 3 is
Priya Nair — so the domain relation (a contact-role user represents a contact) holds
in the MVC universe too.

### Considered but not used

| Candidate | Why not |
|---|---|
| Domain Contacts | Already the POC — not redone. |
| Messages | "Add" is send semantics; the data source/contract has no delete — not a symmetric list+record CRUD shape. |
| Attachments | Seed is deliberately empty; bytes live behind a storage adapter (file-upload semantics), not a plain record form. |
| BusinessContacts | Join rows with no id of their own — no Open-by-id. |
| WorkflowHistory | Read-only host-written snapshots; no operations exist. |
| WorkflowSteps | Qualifies shape-wise, but it is a per-business child collection carrying the step-1 scheduling rule; businesses/users/periods are the clean list+record entities. |

## Related-entity create links — the FOUND path (no entity was invented)

The update allowed creating a demonstration entity only if no genuine relation
existed. Two genuine ones do, so none was created:

- **Users → Contacts**: `User.ContactId` is the domain's optional foreign key to a
  contact. It is empty for 2 of the 3 seeded users, so the users results list renders
  **"+ Add contact"** out of the box (href = the contacts `createUrl` from the
  manifest; panel mode adds `data-open-create="contacts"` so the shell opens the
  contacts create panel, focus-or-create; standalone it is a plain href).
- **Periods → Businesses**: `Period.BusinessId` is a foreign key, always populated in
  the seed; the Business cell renders **"+ Add business"** when the referenced
  business no longer exists (verified by deleting business 2 — periods 3 and 4 then
  show the link).

Wiring: the manifest entity shape gained an optional `relations` list
(`{field, entity, label}`). The URL is never in the relation — it resolves from the
related entity's `createUrl` in the same manifest (server: `PanelManifest.cs` is the
single declaration the controller serves AND the views read; shell:
`mvcRelationCreateUrl` in `mvc-core.ts`). Contacts' **Company field is free text**,
not a foreign key — no relation was faked for it; contacts declares no relations.

## Related-entities structure inside the form (added Dec 24, 2026)

Each edit form for an entity WITH relations renders a **Related** section under the
form (users, periods; businesses and contacts have no relations and render none).
For every relation the manifest declares for the entity, the section shows the
relation's label, the linked record's name when the relation is set — with an
**Open** link (`data-open-related="<entity>" data-open-related-id="<id>"` in panel
mode → the shell opens the related record's edit panel through the same
focus-or-create opener; a plain href standalone) — or the **create link** when the
relation is empty (same rule as the results list). The edit body in `mvc-bodies.tsx`
delegates both attributes.

**Scale design (the real target is 100+ entities, ~100-field tables):** the
structure is a lean per-relation summary — relation field, related entity + title,
linked record's name, open/create URLs — one entry per relation, never a field
dump. Fields never enter the manifest (they live in the agent contract), so the
manifest payload stays small (verified: all four entities with relations serialize
under 2.5 KB) and the panel output stays a readable summary with drill-down through
the Open links. The shape is **source-agnostic**: it is derived from the
manifest/MVC declaration here; a schema-generated manifest would produce the
identical structure (`mvcRelatedStructure` in `mvc-core.ts` is the shell-side
derivation; the server mirrors it in the edit view models). A wide-entity test
(~100 contract fields, 2 relations) pins that the structure contains relations
only and stays under 600 bytes serialized.

## Related-entities structure on the LEFT panel (added Dec 24, 2026)

The structure also lives on the left panel. Under the dynamic section, the
launcher shows a **Related** block for the ACTIVE panel's entity (derived by
`launcherRelatedEntries` in `mvc-core.ts` from the same manifest relation
metadata): one compact row per relation — the related entity's title with a
"via <field>" caption (opens the related entity's master panel, focus-or-create)
and the relation's create label as a button (opens the related entity's create
panel, focus-or-create). Switching the active panel switches the block; entities
without relations (and certified panels) show no block.

**Design call — both presentations are kept, because they do different jobs:**
the left-panel block is the entity-level navigation hub (get to the related
entity from anywhere, no record context needed), while the edit form's Related
section is per-record (this record's linked name, or the create link when THIS
record's relation is empty). The left block deliberately does not try to show
per-record state — the launcher has no record context — and the form section
does not try to be a navigation hub. Both derive from the one manifest relation
declaration, so they can never disagree about what the relations ARE. The block
fits the two-section launcher as a third, conditional block under the dynamic
section (the certified and dynamic sections are untouched), and it stays lean at
scale by the same construction: a flat list of relations, no tree, no fields.

## Existing wiring preserved

Nothing in this build touches the existing panels' view/data-source mappings,
chart configurations, or lookup setups: the shell's data layer (`src/data/`,
`src/agent/`), the certified panels' bodies, and the search/lookup behavior are
unchanged. The only pre-existing files modified are the ones listed under "Files
changed", each for the stated reason; the full test suite (including the
pre-existing 174 tests) stays green as the regression evidence.

## Two-section launcher

- **Certified**: `PANEL_REGISTRY` as before, minus the Contacts POC entry (10 panels).
- **Dynamic** ("MVC panels"): one entry per manifest entity, derived by
  `launcherSections()` in `src/panels/mvc-core.ts` — the loaded manifest when it
  loads, the four built-in fallback entities when it is unreachable. Clicking a
  dynamic entry calls `openMvcMaster(key)`, which passes the FULL descriptor (the
  dynamic masters are not in the registry). No per-entity launcher entries are
  hardcoded anywhere.

## How the shell generalized (no per-entity forks)

- New `src/panels/mvc-core.ts`: the POC's contacts logic parameterized by entity —
  URL builders, panel ids/descriptors (entity key rides in `recordKind`), the
  save-outcome rule per entity, a changed bus keyed by each entity's `changedEvent`
  (a users save never refreshes a contacts master), relation create-URL resolution,
  and `launcherSections()`.
- `mvc-contacts-core.ts` is now a thin wrapper pinning that machinery to contacts,
  keeping the POC's historical panel ids (`mvc-contact-edit-*`, `view-mvc-contacts`)
  so POC-era saved layouts still restore. Contacts descriptors gained
  `recordKind: "contacts"`.
- `mvc-bodies.tsx`: one `MvcMasterBody`/`MvcEditBody` for every entity (the entity
  comes from the descriptor); the master delegates `data-open-edit` / `data-open-new`
  / `data-open-create="<key>"` clicks; search reads the entity's declared
  `searchParam`. The contacts body exports remain as registrations for the POC keys.
  Delete-confirm and gone-record texts are now record-neutral ("Delete this
  record?" / "This record no longer exists…").
- `engine.ts` gained `panelAddPlacement` (the binding's placement rule, extracted
  pure so tab views are testable); `binding.tsx` calls it — behavior unchanged.
- `ViewPanel.tsx` dispatches the new `mvc-master` / `mvc-edit` keys alongside the
  POC keys.

## Files changed

**ReactTemplate — new (37):** `Support/PanelManifest.cs`; `Models/{Business,User,Period}.cs`;
`Services/{IBusinessRepository,BusinessRepository,IUserRepository,UserRepository,IPeriodRepository,PeriodRepository}.cs`;
`ViewModels/{BusinessFormViewModel,BusinessesIndexViewModel,UserFormViewModel,UsersIndexViewModel,PeriodFormViewModel,PeriodsIndexViewModel}.cs`;
`Controllers/{BusinessesController,BusinessesEditController,UsersController,UsersEditController,PeriodsController,PeriodsEditController}.cs`;
`Views/{Businesses,Users,Periods}/{Index,_Master,_Results}.cshtml`;
`Views/{BusinessesEdit,UsersEdit,PeriodsEdit}/{Edit,_EditForm}.cshtml`.

**ReactTemplate — changed (6):** `Controllers/PanelsController.cs` (serves the
manifest from the `PanelManifest` declaration, relations included),
`Support/PanelRequest.cs` (per-entity change-event constants), `Program.cs`
(repository registrations), `Views/Shared/_Layout.cshtml` (nav), `wwwroot/css/site.css`
(shared `mvc-*` fragment classes), `ReactTemplate.csproj` (**retargeted
net10.0 → net8.0**, Dec 24, 2026).

**Shell — new (3):** `src/panels/mvc-core.ts`, `tests/mvc-entities.test.ts`,
`tests/mvc-tab-views.test.ts`.

**Shell — changed (13):** `src/panels/mvc-manifest.ts` (relations, built-in entities
for all four, `mvcEntities()`/`mvcFallbackEntity()`), `src/panels/mvc-contacts-core.ts`
(wrapper), `src/panels/mvc-bodies.tsx` (generic bodies), `src/panels/openers.ts`
(`openMvcMaster`, `openMvcEntityEdit`; `openMvcContactEdit` delegates),
`src/panels/engine.ts` (`panelAddPlacement`), `src/panels/binding.tsx` (uses it),
`src/panels/Launcher.tsx` (two sections), `src/panels/ViewPanel.tsx` (dispatch),
`src/store/layoutSlice.ts` (Contacts POC left the certified registry),
`src/styles/mvc-contacts.css` + `src/styles/shell.css` (fragment/launcher styles),
`tests/mvc-contacts.test.ts`, `tests/mvc-manifest.test.ts`.

**Deliberate test change:** `tests/mvc-contacts.test.ts` previously pinned "the
master descriptor is the registry descriptor". The two-section launcher removes the
Contacts POC from the certified registry by design, so that test now pins the new
truth: the descriptor is absent from `PANEL_REGISTRY` and present in the dynamic
section. The edit-descriptor test gained the `recordKind` field.

## Verification (all run Dec 24, 2026, staging tree)

| Check | Result |
|---|---|
| `bun test` | **214 pass / 0 fail**, 1,304 assertions (baseline 174 → +40 across the manifest/entities/tab-view/structure/launcher-related tests) |
| `npm run build` | succeeds (tsc + vite) |
| `npx oxlint src tests` | 0 warnings, 0 errors |
| `dotnet build` (ReactTemplate, **net8.0** after retarget) | succeeded, 0 warnings, 0 errors |
| Curl vs `dotnet run` on :5180 | see below |

Curl evidence: manifest serves 4 entities with relations on users/periods; per
entity — master fragment, results fragment, search filter, open fragment, create
fragment all correct; panel-mode Save returns 200 + `HX-Trigger: <entity>:changed`
with the updated list fragment (businesses/users/periods each); panel-mode Delete
likewise and the record is gone; users results show `+ Add contact`
(`data-open-create="contacts"`, href `/ContactsEdit/Create?panel=1`) for the two
contact-less users and the contact's NAME for Priya; after deleting business 2,
periods results show `+ Add business` twice; standalone `/Users` renders the create
link as a plain href (`/ContactsEdit/Create`, no panel suffix); standalone
Businesses/Users/Periods pages return 200; Contacts fragments/search/standalone
unchanged (regression check). Related-structure evidence: `GET
/UsersEdit/Open/3?panel=1` renders the Related section with
`data-open-related="contacts" data-open-related-id="3"`; user 1 (no contact) shows
the `+ Add contact` create link in the section; `GET /PeriodsEdit/Open/1?panel=1`
shows the business Open link; standalone renders plain hrefs; the businesses edit
form (no relations) renders no Related section.

Tab-view tests pin the binding's composed rules: tabbed mode adds an edit with no
position (a tab in the master's group), re-open focuses, save closes the tab and
refreshes only that entity's master, and a later open adds a fresh tab; docked mode
places the edit right of the master.

## Adopting this into an existing codebase (step by step)

Everything layers on additively; no existing file needs restructuring. To add the
whole feature set (manifest-driven form pairs + dynamic launcher section + related
links/structure) to an existing copy of this tree — or to another shell with the
same Dockview/facade shape — in order:

1. **Server: declare the manifest.** Add `Support/PanelManifest.cs` (the entity
   declaration: key, title, the four URLs, searchParam, changedEvent, relations)
   and `Support/PanelRequest.cs` (panel-mode detection + the HX-Trigger constant).
   Add `Controllers/PanelsController.cs` serving `GET /Panels/Manifest` from the
   declaration. Nothing existing changes yet.
2. **Server: one form pair per entity.** For each entity, copy the Contacts pair's
   shape: `Models/<Entity>.cs`, `Services/I<Entity>Repository.cs` +
   `<Entity>Repository.cs` (in-memory, seeded from your records),
   `ViewModels/<Entity>FormViewModel.cs` + `<Entity>IndexViewModel.cs`,
   `Controllers/<Entity>Controller.cs` + `<Entity>EditController.cs` (dual-mode:
   standalone PRG; panel mode returns fragments + `HX-Trigger`, never a bare 302),
   `Views/<Entity>/{Index,_Master,_Results}.cshtml` and
   `Views/<Entity>Edit/{Edit,_EditForm}.cshtml`. Register the repository in
   `Program.cs` (one `AddSingleton` line per entity) and add the entity to
   `PanelManifest.cs`. For a related-entity column, add the relation to the
   declaration, resolve the linked names in the master controller, and carry the
   relation's label + resolved create/open URLs on the index/edit view models (the
   users/periods files are the worked examples, including the edit form's Related
   section).
3. **Shell: manifest client.** Add `src/panels/mvc-manifest.ts` (strict parser,
   fetch-once cache, built-in fallback entities mirroring the server declaration).
4. **Shell: generic core + bodies.** Add `src/panels/mvc-core.ts` (per-entity URL
   builders, descriptors with the entity key in `recordKind`, per-entity changed
   bus, relation URL resolution, the related-structure derivation,
   `launcherSections()`) and generalize the panel bodies to `MvcMasterBody` /
   `MvcEditBody` (entity from the descriptor; click delegation for
   `data-open-edit` / `data-open-new` / `data-open-create` / `data-open-related`).
   Register the `mvc-master` / `mvc-edit` keys in `ViewPanel.tsx`. (Contacts keeps
   its historical keys through the thin `mvc-contacts-core.ts` wrapper — only
   needed where POC-era saved layouts must restore.)
5. **Shell: openers + launcher.** Add `openMvcMaster` / `openMvcEntityEdit` to
   `openers.ts` (full descriptors, manifest warm-up). In the launcher, render the
   certified registry as before and add the dynamic section from
   `launcherSections().dynamic`; remove any MVC entries from the certified
   registry. Extract the binding's placement rule as `panelAddPlacement` if you
   want the tab-view tests to pin it (optional, behavior-neutral).
6. **Styles.** Add the `mvc-*` fragment rules to the MVC app's `site.css` and the
   `.mvc-fragment`-scoped copy to the shell's fragment stylesheet; keep the two in
   step.
7. **Verify.** `dotnet build` (0 errors) → run the MVC app → curl the manifest,
   each entity's fragments, a panel save/delete per entity, and a relation create
   link → shell `bun test` + `npm run build` → open the shell and smoke the
   dynamic section in both layout modes.

## Your smoke steps

1. In `ReactTemplate`: `dotnet run` (listens on http://localhost:5180). Check
   http://localhost:5180/Panels/Manifest — four entities, relations on users/periods.
   Standalone pages: /Businesses, /Users, /Periods (the Users page shows
   "+ Add contact" links; the Periods edit form has business/status selects and
   date fields).
2. At the repo root: `npm run dev` (shell on http://localhost:5173). The launcher
   now has two sections: the certified panels, then "MVC panels" with Contacts POC,
   Businesses, Users, Periods.
3. Open **Users** from MVC panels → Open Priya's row (edit panel pops; her
   Represents-contact select shows Priya Nair) → in the list, Alex's and Sam's rows
   show **+ Add contact** — click it: the Contacts create panel opens. Save in any
   edit panel: the panel closes and only that entity's master refreshes.
4. Switch Layout → Tabbed layout and repeat an Open: the edit stacks as a tab in
   the master's group; opening the same record again focuses the tab.
5. Commit and push when you're satisfied (nothing was committed for you;
   `package-lock.json` untouched, no `dist/` delivered).
