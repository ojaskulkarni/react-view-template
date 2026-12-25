# Use Cases — Ask & Panel Control (React View Template)

A reusable template plus the worked use cases for the Ask layer and the
panel tools. Written Dec 24–26, 2026 for use from Monday on: copy the
blank template, fill it in, and give the case an ID; each case names the
test(s) that cover it, and DELIVERY-ask-layer.md carries the mapping.

---

## Blank template (copy this block for a new case)

### UC-NN — <short title>

- **Scenario:** <who is doing what, and why — one or two sentences>
- **Panel category:** <predefined | mvc-based | direct entity — the
  canonical taxonomy; toolbar richness and the Ask verb surface
  follow the category. Cases that span categories say so.>
- **Preconditions:** <what must be true before the first step: signed-in
  role, panels open, settings in force, provider configured/stubbed>
- **Prompt / steps:**
  1. <the exact English prompt, or the step the user takes>
  2. <follow-up prompt or step, if any>
- **Expected panel behavior:** <what happens in the Dockview layout —
  which panel opens/focuses/closes, where (tab vs docked), what the
  form shows>
- **Expected Ask response:** <the reply text shape, the tool calls /
  directives returned, anything held for confirmation, structured data
  (e.g. validation errors)>
- **Pass criteria:** <the observable checks that make this case pass —
  written so a test can assert them>
- **Covered by:** <test file + test name(s), or "curl-verified" with the
  command>

---

## Filled use cases

### UC-01 — Create a record from English: the entity's create form opens in a panel (headline flow)

- **Scenario:** A hands-free user wants to add a business without
  touching the mouse: they say what they want, and the Businesses
  create form appears in a panel, ready to fill.
- **Preconditions:** ReactTemplate running on :5180; the shell open;
  Ask provider = the scripted stub (or a configured model); the
  manifest declares businesses.
- **Prompt / steps:**
  1. "Create a new business."
- **Expected panel behavior:** The Businesses create panel opens via
  the same focus-or-create opener the launcher's dynamic section uses
  (panel id `mvc-edit-businesses-new`); if it is already open it is
  focused, never duplicated. In tabbed mode it stacks as a tab in the
  active group; in docked mode it opens right of the active panel.
- **Expected Ask response:** One panel directive
  `{verb: "openCreate", entity: "businesses"}` plus a short reply
  ("Opening the new-business form…"). No data write happens — creating
  the FORM is not saving a record.
- **Pass criteria:** The Ask response contains exactly one openCreate
  directive for businesses; the shell's plan for that directive
  resolves to the create descriptor `mvc-edit-businesses-new`; a
  second identical prompt focuses the same panel (no duplicate id).
- **Covered by:** tests/ask-panels.test.ts ("openCreate resolves to
  the entity's create descriptor"); curl-verified against the stub
  (DELIVERY-ask-layer.md).

### UC-02 — Search an entity through the contract

- **Scenario:** The user asks what exists instead of opening a list:
  "Find users named Lee."
- **Preconditions:** As UC-01.
- **Prompt / steps:**
  1. "Search users for Lee."
- **Expected panel behavior:** None — a read; no panel opens.
- **Expected Ask response:** The `users.search` tool is dispatched
  through the agent contract's dispatch path; the reply summarizes the
  result (count + names). The call is recorded in the response's
  `calls` list with `write: false`, `ok: true`.
- **Pass criteria:** Response calls contain users.search with the
  query parameter; the result matches the repository's search (Sam
  Lee); no confirmation is requested for a read.
- **Covered by:** curl-verified against the stub + tests/ask-contract.test.ts
  (tool surface carries users.search as a read).

### UC-03 — Open an existing record's edit panel by prompt

- **Scenario:** "Open Priya Nair's user record" — the user wants the
  record's edit form in a panel.
- **Preconditions:** As UC-01; the users master data contains Priya
  Nair (id 3).
- **Prompt / steps:**
  1. "Open the user Priya Nair."
- **Expected panel behavior:** The users edit panel for record 3 opens
  focus-or-create (`mvc-edit-users-3`); re-asking focuses it.
- **Expected Ask response:** A search/open through the contract to
  resolve the record, then one directive
  `{verb: "openRecord", entity: "users", id: 3}`.
- **Pass criteria:** The directive resolves to descriptor
  `mvc-edit-users-3`; opening twice yields focus the second time.
- **Covered by:** tests/ask-panels.test.ts ("openRecord resolves…",
  "re-open focuses").

### UC-04 — Scroll a panel by name (scroll / scroll-to-top / scroll-to-left)

- **Scenario:** A long form is open; the user says "Scroll the Users
  panel down", then "Scroll the Users panel to the top", then "Scroll
  the Periods panel to the left."
- **Preconditions:** The named panels are open (a master or edit panel
  whose entity title / panel id matches the name).
- **Prompt / steps:**
  1. "Scroll the Users panel down."
  2. "Scroll the Users panel to the top."
  3. "Scroll the Periods panel to the left."
- **Expected panel behavior:** The addressed panel's scroll container
  moves (down by a page / to top / to the left edge). No other panel
  moves.
- **Expected Ask response:** One directive per prompt:
  `{verb: "scroll", panel: "Users", amount: "page"}`,
  `{verb: "scrollToTop", panel: "Users"}`,
  `{verb: "scrollToLeft", panel: "Periods"}`.
- **Pass criteria:** Name resolution matches by entity title, entity
  key, or panel id, case-insensitively; an unmatched name yields the
  refusal "I couldn't match that to a panel…" and no directive is
  executed.
- **Covered by:** tests/ask-panels.test.ts (name resolution + scroll
  verbs).

### UC-05 — Highlight a field by name

- **Scenario:** The user is filling the user form by voice and asks
  "Highlight the Role field in the Users panel" to see where they are.
- **Preconditions:** The users edit panel is open.
- **Prompt / steps:**
  1. "Highlight the Role field in the Users panel."
- **Expected panel behavior:** The Role control in that panel is
  focused and visually highlighted (outline class); no value changes;
  the panel is NOT marked dirty.
- **Expected Ask response:** `{verb: "highlightField", panel: "Users",
  field: "Role"}`; the executor reports the field found.
- **Pass criteria:** Field resolution is by field name or label,
  case-insensitive; an unknown field reports "no field named …" and
  changes nothing.
- **Covered by:** tests/ask-panels.test.ts (highlight planning +
  field resolution).

### UC-06 — Change one field

- **Scenario:** "Set the Role to contact in the Users panel."
- **Preconditions:** The users edit panel is open; Ask update gate in
  force (see UC-09/UC-10 for when a change is held).
- **Prompt / steps:**
  1. "Set the Role to contact in the Users panel."
- **Expected panel behavior:** The Role control takes the new value;
  the panel is marked dirty (unsaved-changes guard armed); nothing is
  saved yet.
- **Expected Ask response:** `{verb: "changeField", panel: "Users",
  field: "Role", value: "contact"}`; subject to the update gate.
- **Pass criteria:** The field model after execution shows the new
  value and dirty = true; a change to a non-existent field is refused
  with the field list.
- **Covered by:** tests/ask-panels.test.ts (changeField) +
  tests/ask-gate.test.ts (gate applied to changes).

### UC-07 — Bulk update on a many-field form: ONE call

- **Scenario:** A form with ~250 fields (an intake form) must take a
  whole set of values at once: "In the Intake panel, set firstName to
  Ada, city to Columbus, … " — the user dictates many values in one
  breath and expects one operation, not 250 round trips.
- **Preconditions:** A panel is open whose form model carries ~250
  fields (the test uses a generated 250-field form); the field set is
  derived from the rendered form, not a hardcoded schema.
- **Prompt / steps:**
  1. "Update the Intake panel: firstName Ada, lastName Rao, city
     Columbus, zip 43220, …" (the stub/model emits one bulk call with
     a field→value map).
- **Expected panel behavior:** Every named field takes its value in
  one application; the panel is marked dirty once.
- **Expected Ask response:** ONE directive
  `{verb: "bulkUpdate", panel: "Intake", fields: {…}}`; the result
  reports applied count and any unknown field names (refused
  individually, the rest still apply).
- **Pass criteria:** Exactly one bulk operation is planned/executed
  for the whole map; after execution all named fields hold the new
  values; unknown names are reported, not silently dropped; the field
  set used is the form's own (a field added to the form is settable
  with no code change).
- **Covered by:** tests/ask-bulk.test.ts (250-field bulk update,
  unknown-field reporting, form-derived field set).

### UC-08 — Clear all fields / reset to defaults

- **Scenario:** "Clear all fields in the Users panel" — then, on
  another form, "Reset the Periods panel to defaults."
- **Preconditions:** The named edit panels are open with values
  present.
- **Prompt / steps:**
  1. "Clear all fields in the Users panel."
  2. "Reset the Periods panel to defaults."
- **Expected panel behavior:** Clear: every editable field becomes
  empty (selects to their empty option). Reset: every field returns
  to the value the form was loaded with (its defaults). Both mark the
  panel dirty; neither saves.
- **Expected Ask response:** `{verb: "clearFields", …}` /
  `{verb: "resetFields", …}`; subject to the update gate.
- **Pass criteria:** After clear, all field values are empty; after
  reset, all values equal the load-time defaults (including fields
  the user had changed); the operations are single calls over the
  whole field set.
- **Covered by:** tests/ask-bulk.test.ts (clear-all, reset-defaults
  on the many-field form too).

### UC-09 — Save is HELD under the default confirmation setting

- **Scenario:** A regular user (not the confirmer role; the entity is
  not updatable for their role) says "Save the Users panel." The
  shipped default setting is "updates require confirmation."
- **Preconditions:** Settings: `RequireConfirmationForUpdates = true`
  (default), `ConfirmerRole = "supervisor"` (default),
  `SaveConfirmationDialog = true` (default); signed in as a regular
  user; the users edit panel is open and dirty.
- **Prompt / steps:**
  1. "Save the Users panel."
- **Expected panel behavior:** NOTHING is saved. The Ask surface shows
  the confirmation dialog (the setting enables it) naming the pending
  save; the panel stays open and dirty.
- **Expected Ask response:** The save is reported as held:
  `pendingConfirmation` names the save (panel + operation); the reply
  says confirmation is required.
- **Pass criteria:** The gate decision for (default settings, regular
  role, entity not updatable for regular) is "hold"; no save executes
  before confirmation; the dialog's presence follows the
  SaveConfirmationDialog setting.
- **Covered by:** tests/ask-gate.test.ts (default hold) +
  curl-verified for the server-side write gate.

### UC-10 — Save proceeds: confirmer role, entity-level access, and confirming the dialog

- **Scenario:** Three ways a held update proceeds: (a) the signed-in
  user IS the confirmer role (supervisor); (b) the entity is updatable
  for the user's role (entity-level access — e.g. an admin, where the
  contract declares the entity updatable by admin); (c) the user
  confirms the dialog from UC-09.
- **Preconditions:** As UC-09, varying the role / the confirmation.
- **Prompt / steps:**
  1. (a) As supervisor: "Save the Users panel."
  2. (b) As admin: "Save the Users panel."
  3. (c) As regular: "Save the Users panel." → confirm the dialog.
- **Expected panel behavior:** In all three, the save executes: the
  panel-mode POST runs; on success the edit panel closes and the
  master refreshes (the standard changed flow); on validation failure
  see UC-13.
- **Expected Ask response:** The save directive executes (no hold), or
  the held save executes on confirmation and the response reports it
  done.
- **Pass criteria:** Gate matrix: supervisor → proceed; role in the
  entity's updatable list → proceed; held + confirmation → proceed;
  held without confirmation → still held (UC-09). With
  `RequireConfirmationForUpdates = false`, every role proceeds.
- **Covered by:** tests/ask-gate.test.ts (the full matrix).

### UC-11 — Cancel a panel's edits

- **Scenario:** "Cancel the Users panel" — abandon the edits.
- **Preconditions:** The users edit panel is open (dirty or not).
- **Prompt / steps:**
  1. "Cancel the Users panel."
- **Expected panel behavior:** The form reloads from the server (the
  record's stored values / the blank create form), discarding edits;
  the dirty flag clears; the panel stays open.
- **Expected Ask response:** `{verb: "cancel", panel: "Users"}`.
- **Pass criteria:** After cancel, field values equal the loaded
  record's values; dirty = false; no save was posted.
- **Covered by:** tests/ask-panels.test.ts (cancel planning).

### UC-12 — Close a panel by prompt; unsaved changes are never silently discarded

- **Scenario:** "Close the Users panel" — first with no edits (closes
  at once), then with unsaved edits (the close is gated).
- **Preconditions:** The users edit panel open; settings as UC-09.
- **Prompt / steps:**
  1. "Close the Users panel." (clean) → closes.
  2. Make an edit, then "Close the Users panel." (dirty)
- **Expected panel behavior:** Clean: the panel closes (the facade's
  close path). Dirty: the close does NOT happen silently — the
  configured confirmation is requested first (the same unsaved-changes
  guard the shell's own close button funnels through); on
  confirmation the panel closes and the edits are discarded; without
  it the panel stays.
- **Expected Ask response:** Clean: `{verb: "close", panel: "Users"}`
  executed. Dirty: the close is reported held for confirmation.
- **Pass criteria:** Plan for close on a dirty panel =
  "confirm-required"; on a clean panel = "close"; the executor uses
  the facade close (the guard's single funnel), never a direct DOM
  removal.
- **Covered by:** tests/ask-panels.test.ts (close planning, dirty
  guard).

### UC-13 — Hands-free validation readout: hear the errors, fix by voice, re-save

- **Scenario:** The user saves a contact with an invalid email. They
  cannot see the screen well; Ask must SAY exactly which fields
  failed.
- **Preconditions:** The contacts edit panel is open; a save is
  attempted with Email = "not-an-email" (and Name empty).
- **Prompt / steps:**
  1. "Save the Contacts panel."
  2. (Ask reads the errors) "Set Email to priya.nair@example.com and
     Name to Priya Nair."
  3. "Save the Contacts panel."
- **Expected panel behavior:** First save: the panel-mode POST returns
  the form fragment with validation errors; the panel stays open,
  still dirty, errors visible. After the fix, the second save
  succeeds: panel closes, master refreshes.
- **Expected Ask response:** The save result carries STRUCTURED errors:
  `validationErrors: {"Email": ["The Email field is not a valid
  e-mail address."], "Name": ["The Name field is required."]}` — and a
  `readValidationErrors` panel tool returns the same map for the
  panel's current form at any time.
- **Pass criteria:** Parsing the returned fragment yields exactly the
  field→messages map (no HTML in the values); after changeField fixes,
  the map no longer lists those fields; the re-save's outcome is
  "changed".
- **Covered by:** tests/ask-validation.test.ts (fragment → structured
  errors; fix-and-resave flow) + curl-verified (invalid panel-mode
  save through the real MVC app).

### UC-14 — A new manifest entity appears in Ask with NO shell change

- **Scenario:** The MVC project adds an "orders" entity to its
  manifest (server-side act only). The user asks Ask to create one.
- **Preconditions:** The served manifest declares orders (the test
  loads a manifest with orders added); the shell code is untouched.
- **Prompt / steps:**
  1. "Create a new order."
- **Expected panel behavior:** The orders create panel opens
  (descriptor derived from the manifest entity, as UC-01).
- **Expected Ask response:** The tool surface — built from the
  manifest + contract — includes orders.search/open/save/delete and
  the openCreate directive resolves for orders.
- **Pass criteria:** The derived tool surface contains the orders
  operations with correct write flags; the launcher dynamic section
  and Ask's surface list the same entity set (one source of truth).
- **Covered by:** tests/ask-contract.test.ts (manifest-driven surface;
  added entity lights up) — adapted from the Dashboard contract
  test "a table added to the host's contract lights up…".

### UC-15 — Manifest unreachable: Ask works from the built-in fallbacks

- **Scenario:** The MVC app is down when the shell loads; the user
  still asks Ask to open a create form.
- **Preconditions:** Manifest fetch fails; no manifest cached.
- **Prompt / steps:**
  1. "Create a new user."
- **Expected panel behavior:** The users create panel opens from the
  built-in fallback entity, exactly as the launcher's dynamic section
  shows the fallback entities.
- **Expected Ask response:** The tool surface equals the fallback
  entities' surface (contacts, businesses, users, periods).
- **Pass criteria:** Surface derivation with no manifest loaded =
  the four built-in entities; nothing throws.
- **Covered by:** tests/ask-contract.test.ts (fallback surface).

### UC-16 — Tab-view behavior for Ask-opened panels

- **Scenario:** In TABBED layout mode, the user creates and edits by
  voice across two records.
- **Preconditions:** Layout mode = tabbed; the users master is the
  active panel.
- **Prompt / steps:**
  1. "Open the user Sam Lee." → the edit stacks as a TAB in the
     master's group.
  2. "Open the user Sam Lee." again → the existing tab is FOCUSED.
  3. "Save the Users panel." (gate satisfied) → the tab CLOSES and
     the master (same group) refreshes.
- **Expected panel behavior:** Exactly the Phase-1 tab rules, driven
  through Ask directives: add-with-no-position, focus-or-create,
  save-closes-and-refreshes.
- **Expected Ask response:** Directives as UC-03/UC-10; the plans
  compose the same viewPanelAction + panelAddPlacement rules.
- **Pass criteria:** The composed plan for step 1 is add/no-position;
  step 2 is focus; after the save-close, a third open adds a fresh
  tab.
- **Covered by:** tests/mvc-tab-views.test.ts (Phase 1) +
  tests/ask-panels.test.ts (directive → descriptor identity matches
  the tab tests' panels).

### UC-17 — The related-entities structure inside the form

- **Scenario:** Editing Priya's user record, the user asks "What is
  this user related to?" — and then "Add a contact for Alex" from
  Alex's user form, whose relation is empty.
- **Preconditions:** Phase-1 related-entities structure in place
  (users → contacts relation declared).
- **Prompt / steps:**
  1. Open Priya's user edit panel: the Related section lists
     "Represents contact: Priya Nair — Open".
  2. Open Alex's user edit panel: the Related section shows
     "+ Add contact".
  3. Follow the create link.
- **Expected panel behavior:** Step 3 opens the contacts create panel
  focus-or-create (`mvc-contact-edit-new`). The structure shown is
  the lean per-relation summary (relation, linked name, links) — at
  ~100-field scale it stays the same size (UC in Phase-1 tests).
- **Expected Ask response:** The structure is readable by the Ask
  layer in the same shape (`mvcRelatedStructure`): field, related
  entity, label, create/open URL templates.
- **Pass criteria:** The edit fragment for user 3 contains
  `data-open-related="contacts"`; for user 1 the create link; the
  shell structure derivation returns one entry for users.
- **Covered by:** tests/mvc-entities.test.ts (related-entities
  structure; wide-entity lean test) + curl-verified fragments
  (Phase 1).

### UC-18 — No AI provider configured: a clear answer, nothing breaks

- **Scenario:** A fresh checkout with no `Ai:*` configuration: the
  user opens Ask and asks anything.
- **Preconditions:** No Ai:Provider/Endpoint/Model configured; the
  app otherwise fully working.
- **Prompt / steps:**
  1. "Create a new business."
- **Expected panel behavior:** None.
- **Expected Ask response:** HTTP 200 with
  `{ok: false, configured: false, error: "AI provider not
  configured…"}` naming the settings to fill in — never a 500, never
  a stack trace. The rest of the app (manifest, panels, dispatch) is
  unaffected.
- **Pass criteria:** The endpoint answers the not-configured shape;
  /Panels/Manifest and /Agent/Dispatch still answer normally.
- **Covered by:** curl-verified (DELIVERY-ask-layer.md).

### UC-19 — Refresh a panel by name; open/close master panels by prompt

- **Scenario:** "Refresh the Periods panel" after data changed
  elsewhere; "Open the Businesses panel"; "Close the Businesses
  panel."
- **Preconditions:** The periods master is open; businesses master
  not open (then open).
- **Prompt / steps:**
  1. "Refresh the Periods panel."
  2. "Open the Businesses panel."
  3. "Close the Businesses panel."
- **Expected panel behavior:** Refresh reloads the master's fragment
  (same as the changed-bus reload). Open goes through openMvcMaster
  (the dynamic-section opener). Close removes the master panel.
- **Expected Ask response:** `{verb: "refresh", …}`,
  `{verb: "openMaster", entity: "businesses"}`, `{verb: "close", …}`.
- **Pass criteria:** Refresh plans to the master's reload; openMaster
  resolves to descriptor `view-mvc-businesses`; close of a master
  (never dirty) needs no confirmation.
- **Covered by:** tests/ask-panels.test.ts (refresh/openMaster/close
  planning).

### UC-20 — The related-entities structure on the LEFT panel

- **Scenario:** The user is working in the Users panel and wants to
  get to the related Contacts without hunting through menus: the
  left panel shows the active entity's relations as a compact
  structure.
- **Preconditions:** The Users master (or a users edit panel) is the
  ACTIVE panel; the manifest declares the users → contacts relation.
- **Prompt / steps:**
  1. Open the Users panel from the dynamic section — the left panel
     gains a "Related" block: "Contacts POC — via contactId" with a
     "+ Add contact" action beside it.
  2. Click the Contacts POC entry → the contacts master panel opens
     focus-or-create.
  3. Click "+ Add contact" → the contacts create panel opens
     focus-or-create.
  4. Switch the active panel to Businesses (no relations) → the
     Related block disappears.
- **Expected panel behavior:** The block follows the ACTIVE panel's
  entity; entries open through the same openers as the dynamic
  section; the block is a flat list (relations only — no tree, no
  fields), so it stays one short block at 100+ entity scale. The
  in-panel Related section (UC-17) remains: it carries the
  per-RECORD state (this record's linked name / empty-relation
  create link), while the left block is the entity-level hub.
- **Expected Ask response:** n/a (direct manipulation surface; Ask
  reads the same derivation — UC-17).
- **Pass criteria:** `launcherRelatedEntries` for an active users
  descriptor = one contacts entry; for periods = one businesses
  entry; for businesses/contacts/certified panels/no active panel =
  empty; the Open target is the related master descriptor and the
  create target the related create panel id.
- **Covered by:** tests/mvc-entities.test.ts ("launcher
  related-entities block").

### UC-21 — Direct entity panel: a master entity's referenced entities, linked by the master key

- **Scenario:** A business user opens a business and wants its
  compliance periods — not all periods, the ones belonging to THAT
  business — and wants to add one without leaving the flow.
- **Panel category:** direct entity.
- **Preconditions:** The entity-relationship JSON declares periods
  → businesses (via businessId); the Businesses master is open; a
  master record (Sunny Day Cafe, id 1) is selected.
- **Prompt / steps:**
  1. Open the Direct entity panel for the selected business (from
     the master panel, or by Ask: "show the related entities for
     Sunny Day Cafe").
  2. The panel shows the referenced entities from the JSON —
     Periods — with the master's default fields, then the
     referenced fields.
  3. Click Periods → the Periods panel opens populated LINKED BY
     THE MASTER KEY (filtered to businessId = 1).
  4. Add a period there → its Business is pre-set to the master
     record; Modify an existing period within the same link.
- **Expected panel behavior:** The direct panel's toolbar follows
  the chart-panel pattern (filters + refresh + query design —
  reused chart-panel toolbar components), NOT the MVC simple
  toolbar and NOT the predefined query panel beyond query design
  over master + referenced fields. Add/Modify operate inside the
  master-key link.
- **Expected Ask response:** Directives resolve the referenced
  entity through the JSON relations; verbs available are the
  direct category's (filter/editQuery/openRelated/createRelated +
  the common verbs).
- **Pass criteria:** The direct structure for businesses lists
  periods as a referenced entity with its relation field; opening
  it produces the periods master descriptor with the master-key
  filter applied; a create from that context carries the master
  key; the direct category's verb set excludes the form verbs
  (save/bulkUpdate) and includes filter + editQuery.
- **Covered by:** tests/ask-panels.test.ts ("direct entity panel
  structure and master-key link"); the Phase 3 delivery
  (DELIVERY-schema-forms.md) carries the panel's own tests.

### UC-22 — Predefined panel: full toolbar verbs, and form verbs refused

- **Scenario:** A user asks Ask to refresh a built-in chart panel
  and to edit its query — then tries a form verb on it.
- **Panel category:** predefined.
- **Preconditions:** A predefined (certified) panel is open — e.g.
  the Compliance Report panel.
- **Prompt / steps:**
  1. "Refresh the Compliance Report panel."
  2. "Edit the query on the Compliance Report panel."
  3. "Set the Name field on the Compliance Report panel."
- **Expected panel behavior:** Refresh runs; the query design
  surface (the Dashboard Template's existing query-design
  implementation, reused) opens for the panel; the form verb is
  refused with the category's verb list — predefined panels have
  the FULL toolbar (edit relationships, filter, refresh, chart
  buttons, query editing) and no form fields.
- **Expected Ask response:** Steps 1–2 succeed as directives;
  step 3 answers that "changeField" is not available on a
  predefined panel and lists its verbs.
- **Pass criteria:** verbAllowed("predefined", "editQuery") and
  ("predefined", "filter") are true; ("predefined", "changeField")
  and ("predefined", "save") are false; the executor's refusal
  names the category and its verbs.
- **Covered by:** tests/ask-panels.test.ts ("panel categories gate
  the verb surface").

### UC-23 — Processing indicator: shown on genuine loads, never on cached switches

- **Scenario:** A user opens a panel, switches away and back, then
  refreshes it — and always knows when data is actually loading.
- **Panel category:** all three.
- **Preconditions:** The shell open; the MVC app running.
- **Prompt / steps:**
  1. Open the Users master (first time).
  2. Switch to another panel and back to Users.
  3. Refresh the Users panel (toolbar or "refresh the Users panel").
- **Expected panel behavior:** Step 1: the per-panel processing
  overlay shows on top of the panel while the fragment loads and
  clears when it lands. Step 2: NO indicator and NO fetch — the
  panel is served from the Redux state as-is. Step 3: the
  indicator shows again during the explicit refresh.
- **Expected Ask response:** n/a for steps 1–2; step 3's directive
  outcome reports the refresh.
- **Pass criteria:** The panel's Redux loading flag is true after
  panelLoadStarted and false after panelLoadSucceeded/Failed;
  selectPanelLoading reflects it per panel; a ready cache entry
  makes the body serve state without dispatching a load; the
  overlay component renders exactly when the flag is set.
- **Covered by:** tests/panel-data.test.ts ("processing indicator
  follows the panel loading flag").

### UC-24 — Cache serve-from-state: switch-back is free; change invalidates

- **Scenario:** A user works across two masters, edits a record,
  and returns — navigation must be instant from state, and saved
  data must never be served stale.
- **Panel category:** mvc-based (the cache mechanism is shared).
- **Preconditions:** Users and Businesses masters both loaded once.
- **Prompt / steps:**
  1. Switch Businesses → Users → Businesses (no refresh).
  2. Save a change to a business in its edit panel.
  3. Look at the Businesses master.
- **Expected panel behavior:** Step 1 performs NO fetches (entries
  served from the Redux cache). Step 2's change event invalidates
  the businesses entries; step 3 refetches (indicator shows) and
  the list includes the change.
- **Expected Ask response:** n/a (direct manipulation); an Ask
  "refresh" is the explicit-refresh path of UC-23.
- **Pass criteria:** Cache entries survive panel switches
  untouched; panelEntityInvalidated drops exactly that entity's
  entries; after invalidation the next load fetches; record
  counts and HTML served match the cache entry byte for byte.
- **Covered by:** tests/panel-data.test.ts ("cache serves from
  state and invalidates on the entity change event").

### UC-25 — No record cap (superseded Dec 24, 2026)

- **Scenario:** A master panel over a large table shows the
  FULL result set. (This use case originally specified a
  1,000-record default with a per-panel override; Ojas's
  Dec 24, 2026 correction removed the cap everywhere — no
  truncation of result sets. Rendering may page/stream as an
  implementation detail; the data itself is not cut off.)
- **Panel category:** mvc-based (list/master panels).
- **Preconditions:** The MVC app running.
- **Prompt / steps:**
  1. Open the Contacts master.
  2. Ask the server for the same list with take=1.
- **Expected panel behavior:** The master's request carries
  NO take parameter; the panel-data slice holds no limit
  machinery at all. Server-side, PanelRequest.RecordLimit
  honors an explicit positive take and otherwise returns
  everything (int.MaxValue).
- **Expected Ask response:** n/a.
- **Pass criteria:** panelData state keys are exactly the
  entries map (no limit state); curl: /Contacts/Results with
  take=1 returns exactly 1 row, without take returns ALL
  rows (verified at 1,000 seeded entries — the full set).
- **Covered by:** tests/panel-data.test.ts ("no record-limit
  machinery remains in the slice"); live-verified
  (DELIVERY-phase3.md).

### UC-26 — Layout modes: stacked and overlay, focus-or-create everywhere

- **Scenario:** A user switches the layout to the Dashboard's
  stacked mode, then to overlay (floating windows), opening
  panels in each — menus stay minimal (the one Layout menu).
- **Panel category:** all three (layout is category-agnostic).
- **Preconditions:** The shell open; layout menu available.
- **Prompt / steps:**
  1. Layout menu → Stacked layout; open two panels.
  2. Click the first panel's launcher entry again.
  3. Layout menu → Overlay layout; open a panel; click its entry
     again.
  4. Layout menu → Reset layout; then reload the page.
- **Expected panel behavior:** Stacked: each panel in its own
  group below the previous (one full-width column). Re-clicking
  focuses the existing panel — never a duplicate — in EVERY mode.
  Overlay: the new panel floats over the surface. Reset restores
  the default Dockview layout (the startup config, mode
  included); a plain reload restores the LAST SAVED layout
  (Save/Load are the persisted envelope: every change saves, a
  reload loads).
- **Expected Ask response:** n/a (direct manipulation; Ask opens
  go through the same openers and inherit the mode).
- **Pass criteria:** panelAddPlacement: stacked → position below
  the active panel; overlay → floating; tabbed/docked unchanged;
  layoutModeChanged accepts stacked/overlay and persists;
  layoutReset returns the startup mode; a saved envelope's
  panels (not the startup config's) are what a reload restores;
  viewPanelAction focuses an existing panel id in every mode.
- **Covered by:** tests/layout-modes.test.ts.

### UC-27 — Left-panel click-to-open in every section and mode

- **Scenario:** A user clicks entries across the launcher —
  certified, dynamic, related — in each layout mode.
- **Panel category:** all three.
- **Preconditions:** The shell open; the manifest loaded (or the
  fallback in force).
- **Prompt / steps:**
  1. Click a certified entry (Periods).
  2. Click a dynamic entry (Users).
  3. With Users active, click the Related block's Contacts entry,
     then its "+ Add contact" create entry.
  4. Repeat 1–2 in tabbed, stacked, and overlay modes, clicking
     the same entries twice.
- **Expected panel behavior:** Every click opens or focuses the
  right panel (focus-or-create — the second click never
  duplicates), in every mode; the Related entries open the
  related master / create panels.
- **Expected Ask response:** n/a (this is the click surface Ask's
  open directives share — the same openers).
- **Pass criteria:** Each section's click handler resolves to the
  same descriptor/opener the tests assert for the Ask path
  (certified → registry descriptor; dynamic → manifest master
  descriptor; related → related master/create descriptors);
  openViewEntriesFromPanels/viewPanelAction focus on re-click.
- **Covered by:** tests/layout-modes.test.ts ("click-to-open
  resolves per section"); tests/mvc-entities.test.ts (dynamic +
  related descriptors).

## UC-28 — Manifest compatibility check degrades visibly, never silently

- **Panel category:** mvc (the manifest drives the category)
- **Scenario:** The shell starts against an MVC app whose manifest is
  unreachable, malformed, or a version the shell does not support.
- **Preconditions:** One of: the MVC app is down; the manifest document
  is malformed; the manifest declares version 99.
- **Prompt / steps:**
  1. Load the shell (the launcher fetches the manifest at startup).
- **Expected panel behavior:** The dynamic section shows the built-in
  fallback entities; a notice line under "MVC panels" states the
  degradation in plain words (including the unsupported version);
  panels keep working against the fallbacks.
- **Expected Ask response:** n/a (Ask's surface derives from the same
  entities the shell can offer).
- **Pass criteria:** The manifest status reads fallback (unreachable /
  parse) or incompatible (version), the status message names the
  problem, and an error entry lands in the library log.
- **Covered by:** tests/library-log.test.ts ("incompatible manifest
  version degrades", "parse problems are named", must-pass manifest
  failure test).

## UC-29 — Every failure lands in the library log; diagnostics renders it

- **Panel category:** all (platform)
- **Scenario:** Something fails — a manifest fetch, a fragment load,
  an Ask dispatch, a save's validation, an unhandled panel error —
  and the adopter needs to see what happened, when, and in context.
- **Preconditions:** The library log is wired (the host store
  registers its dispatch at startup); the Diagnostics panel is in
  the certified section.
- **Prompt / steps:**
  1. Induce a failure (stop the MVC app; reload a panel).
  2. Open the Library Diagnostics panel.
  3. Toggle "Errors only"; export the log (Download / Copy).
- **Expected panel behavior:** The failing panel shows the standard
  retry-able error state (never blank); the Diagnostics panel shows
  the manifest status, entities loaded vs fallbacks, cache shape,
  and the log with the failure as a timestamped error entry; the
  errors-only view isolates it; the export carries the same text.
- **Expected Ask response:** A failed Ask directive answers in plain
  words ("That didn't work (verb): …") and the failure is logged.
- **Pass criteria:** The induced error entry exists in the log with
  kind "error" and renders in the diagnostics text (both views);
  panel opens/closes, manifest loads, cache invalidations, and Ask
  dispatches also appear as their own kinds; the log stays bounded
  (500-entry ring).
- **Covered by:** tests/library-log.test.ts (log slice, ring bound,
  bridge, MUST-PASS induced manifest failure → log → diagnostics
  render, Ask error surface).

## UC-30 — Ask visibility flag (startup setting)

- **Panel category:** all (the Ask surface itself)
- **Scenario:** The Ask surface is designed in from the beginning,
  but a host wants it quiet until the prompt engineering is final.
- **Preconditions:** `Ask:Surface` in the host's configuration.
- **Prompt / steps:** Start the shell with Surface = shown /
  deemphasized / hidden in turn.
- **Expected panel behavior:** shown → the Ask block renders;
  deemphasized → a compact "Ask ▾" toggle that expands;
  hidden → nothing renders. Unknown values read as shown.
- **Expected Ask response:** n/a (visibility only; the endpoint is
  unaffected).
- **Pass criteria:** The mode resolver maps each setting value to
  its mode; the default is shown.
- **Covered by:** tests/ask-voice.test.tsx ("Ask visibility flag").

## UC-31 — Voice controls on the Ask panel (mic + speaker)

- **Panel category:** all (the Ask surface itself)
- **Scenario:** A hands-free user dictates a prompt and hears the
  answer — including a save's validation readout — spoken back.
- **Preconditions:** A browser with the Web Speech APIs (mic +
  speaker), or without recognition (mic degrades).
- **Prompt / steps:**
  1. Click the microphone; say "create business"; the transcript
     lands in the Ask input; submit.
  2. Click the speaker; the latest response is read aloud.
  3. In a browser without speech recognition, the mic renders
     disabled with the reason as its tooltip.
- **Expected panel behavior:** Both controls render on the Ask
  panel (aria-labels "Dictate prompt" / "Speak answer"); interim
  dictation results do not touch the input; speaking cancels any
  current speech first (the Dashboard panel's tested behavior).
- **Expected Ask response:** n/a (the controls wrap the Ask flow).
- **Pass criteria:** Mocked synthesis receives exactly the latest
  response text (cancel first); mocked recognition delivers final
  transcripts only; unsupported mic renders disabled + tooltip.
- **Covered by:** tests/ask-voice.test.tsx (speaker, microphone,
  controls render).

## UC-32 — Ask-driven operations in every layout mode

- **Panel category:** mvc (+ the shell's layout system)
- **Scenario:** Ask opens panels, creates into panels, runs verbs
  by name, and closes panels by prompt — while the layout mode is
  tabbed, docked, stacked, and overlay in turn; then the layout
  is reset with Ask-opened panels present; an Ask-driven load
  shows the processing indicator.
- **Preconditions:** The four layout modes available; the Users
  master + a panel handle registered.
- **Prompt / steps:** Per mode: "open users" → "create user" →
  "open users" again → "scroll the Users panel to the top" →
  "refresh the Users panel" → "close the Users panel". Then:
  Layout → Reset layout. Then: "refresh the Users panel" and
  watch the indicator.
- **Expected panel behavior:** Opens follow the mode's placement
  (tab in tabbed; right in docked; below in stacked; floating in
  overlay); the second open focuses (no duplicate) in every mode;
  verbs run against the named panel; close goes through the one
  close path; Reset restores the startup config and mode; the
  indicator shows for the refresh's duration and clears after.
- **Expected Ask response:** Each step answers with its outcome
  line; nothing is mode-specific in the wording.
- **Pass criteria:** Per-mode placement assertions on the
  recorded opens; focus-not-duplicate; reset restores
  STARTUP_CONFIG; the panel's Redux loading flag is true
  mid-refresh and false after.
- **Covered by:** tests/ask-layout-modes.test.ts (6 tests: 4
  per-mode, reset, indicator) — reported as its own group in
  DELIVERY-ask-layer.md.

### UC-33 — Access gate: a signed-out user gets access to nothing

- **Panel category:** mvc (the whole MVC host surface)
- **Scenario:** With no sign-in, the manifest, a panel fragment,
  the agent contract/dispatch, and the Ask endpoint are all
  refused; the shell routes the user to the sign-in page instead
  of showing broken panels.
- **Preconditions:** The MVC host runs with `Auth:Mode` = cookie
  (the default); no auth cookie in the browser.
- **Prompt / steps:** Open the shell → it fetches the manifest →
  open any MVC panel → post an Ask prompt. Server-side, the same
  surfaces are requested with curl and no cookie.
- **Expected panel behavior:** The manifest answers 401; the
  shell's 401 handling routes the browser to `/Account/Login`;
  no panel renders fragment content.
- **Expected Ask response:** None — the Ask POST answers 401 and
  the shell surfaces the sign-in routing, not an Ask error.
- **Pass criteria:** curl: manifest, fragment, contract,
  dispatch, and Ask all 401 unauthenticated; a page request
  redirects (302) to the sign-in page. Shell: the sign-in URL
  builder + 401 handler route exactly once per refusal, and a
  401 manifest load names "not signed in" in the manifest status
  and writes an error entry to the library log.
- **Covered by:** tests/auth-gate.test.ts (routing helpers +
  manifest-401 path) and the delivery note's curl record
  (DELIVERY-ask-layer.md §22).

### UC-34 — Seeded-user sign-in: the cookie, the employee table, and the gate role

- **Panel category:** mvc
- **Scenario:** One of the library's seeded users signs in
  through the standard cookie mechanism; roles are read from
  the employee table after sign-in (`GET /Account/Me`); the
  signed-in role feeds the Ask confirmation gate; sign-out
  restores the gate.
- **Preconditions:** Fresh server start (the library startup
  call has seeded the users — the host seeded nothing).
- **Prompt / steps:** GET `/Account/Login` → pick a seeded user
  → submit → the auth cookie is issued → fetch the manifest and
  a fragment (200) → GET `/Account/Me` → Ask a gated save with
  the request role set to the OTHER role → sign out → fetch
  the manifest again.
- **Expected panel behavior:** Panels load normally while
  signed in; after sign-out the next data call is refused and
  the shell routes to sign-in (UC-33).
- **Expected Ask response:** The signed-in role wins over the
  request's role in both directions: signed in as the
  supervisor, a gated save PROCEEDS; signed in as the regular
  user, it is HELD — even when the request claims "supervisor".
- **Pass criteria:** Login POST → 302 + `.AspNetCore.Cookies`
  cookie; manifest/fragment/contract/Ask all 200 with the
  cookie; `/Account/Me` returns the signed-in employee (name,
  role, panel set); after logout the manifest answers 401
  again; `/Account/Me` unauthenticated answers 401.
- **Covered by:** the delivery note's curl record
  (DELIVERY-ask-layer.md §22) — server behavior verified
  end-to-end against `dotnet run`; the shell-side halves are
  UC-33's tests.

### UC-35 — Two seeded users: panel sets and the regular user's limits

- **Panel category:** mvc (+ the shell's launcher)
- **Scenario:** The library seeds TWO users mirroring the
  PayLedger logins: a supervisor (modeled on the owner) and a
  regular user (modeled on his sister). Each carries a DEFAULT
  PANEL SET as data on the employee record: the regular user's
  is the standard defaults (a defined set of 11 launcher
  entries — certified workflow panels + the Contacts /
  Businesses / Periods MVC masters); the supervisor's is the
  standard defaults PLUS the management panels (Users
  certified + Users MVC master, Compliance Report, Library
  Diagnostics — 15 entries). After sign-in the shell's left
  panel reflects the signed-in user's set.
- **Preconditions:** Seeded directory (library startup);
  `/Account/Me` reachable with each user's cookie.
- **Prompt / steps:** Sign in as the regular user → read
  `/Account/Me` → open the shell → inspect the launcher
  sections. Sign out, sign in as the supervisor → same. As the
  regular user, Ask a gated save, then attempt to confirm it
  as the regular user.
- **Expected panel behavior:** The regular user's launcher
  shows the standard panels and NO management panels (no
  Users, no Compliance, no Diagnostics entries in either
  section); the supervisor's launcher shows the defaults plus
  all four management entries.
- **Expected Ask response:** The regular user's gated save is
  HELD; her confirmation attempt stays HELD with the gate's
  reason and nothing is written. The supervisor's
  confirmation executes the write.
- **Pass criteria:** `/Account/Me` panel lists match the
  seeded sets exactly; the section filter shows/hides the
  management entries per user; the confirm-as-regular response
  carries `pendingConfirmation` with the gate reason and a
  follow-up search shows no record was created; the
  confirm-as-supervisor response executes the save.
- **Covered by:** tests/user-panels.test.ts (panel sets as
  data, section filtering per user, the profile loader) +
  tests/ask-gate.test.ts and tests/ask-panels.test.ts (the
  regular user's held confirmation) + the delivery note's curl
  record (DELIVERY-ask-layer.md §22).

### Notes — manual exceptions and covered field types

- **Signature panels** are a documented MANUAL exception: a signature
  cannot be dictated or bulk-filled; the panel tools refuse signature
  fields by name ("that field needs a hand signature") and the user
  completes them in person. No test automates a signature.
- **Survey / radio / select / checkbox field types** are covered by
  the ordinary field operations: changeField and bulkUpdate set them
  by value (the option's value, as the form posts it), clearFields
  empties them, resetFields restores their loaded defaults (UC-07,
  UC-08 pass criteria apply per field type).
