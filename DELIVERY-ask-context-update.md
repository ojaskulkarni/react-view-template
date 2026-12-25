# DELIVERY — Ask: Int32-overflow fix + open-panel context updates (Dec 25, 2026)

From the user's live use of view.ojas.here on Dec 25, 2026 (two
screenshots): (1) the prompt "Add phone 6145566086 to Elena
Brooks" failed with "The AI provider call failed: Value was
either too large or too small for an Int32.", and (2) "add
phone 6144556 in edit contact" opened a CREATE form for
Contacts POC — Ask ignored the edit context. Plus his spec
from the second screenshot: "opening new panels in ask panel,
should get context of open panels to work and also be able to
open panels on request."

## Item 1 — the Int32 overflow (root cause, fixed)

`StubChatClient.Plan` extracted a record id with the regex
`#?(\d+)` — the FIRST digit run anywhere in the prompt — and
`int.Parse`d it eagerly, for every prompt, before any branch
ran. In "Add phone 6145566086 to Elena Brooks" the first digit
run is the phone number; 6,145,566,086 > Int32.MaxValue, so
`int.Parse` threw OverflowException, which AskService's
provider-call handler surfaced verbatim.

Fix (`ReactTemplate/Agent/StubChatClient.cs`):
- Ids are read ONLY from id positions: `#<digits>`, the digits
  immediately after the matched entity's name ("open user 3"),
  or `id <digits>` — and parsed with `long.TryParse` + an
  Int32 range check. A digit string that does not fit an Int32
  names no record and reads as NO id. Phone numbers and large
  amounts are data, never ids, and never an exception.
- The create verb now requires the entity as its DIRECT
  OBJECT: "add phone … in edit contact" mentions contacts but
  its object is "phone", so it is not a creation (the old rule
  fired open_create_panel on any "add …" with an entity named
  anywhere). "create business" / "add a period" still plan the
  headline create.
- `AgentParams.GetInt` and the stub's assignment parse were
  already TryParse-safe; no change needed there.

## Item 2 — Ask takes the context of open panels and allows updates

**The context.** The shell now sends the open-panel context
with EVERY Ask call (and with the confirmation resubmission):
`AskRequest.Panels` — a list of `AskPanelContext` { panelId,
title, panelKey, entityKey, recordId, active }, built from the
layout descriptors by the new `openPanelInfos` helper
(`src/agent/ask-panels.ts`). Record identity rides the panel
descriptor (recordKind + recordId), the active panel is the
layout envelope's activePanelId. On the executing side,
AskPanel re-reads the context LIVE from the store before every
directive, so an open-then-write sequence sees the panel it
just opened (a submit-time snapshot cannot).

**Resolution (server, new `Agent/AskUpdateResolver.cs`).** A
field-update prompt is resolved deterministically BEFORE the
chat client plans anything:

| Prompt shape | Target |
|---|---|
| `add\|set\|update\|change <field> <value> to\|for\|on <name>` | the named record |
| `add\|set\|… <field> <value> in [the] [edit] <entity> [edit] [panel]` | the record in the active (or only) open edit panel of that entity |
| `add\|set\|… <field> <value>` (bare) | the record in the ACTIVE edit panel |

Name matching runs open panels first (an edit panel whose
title is the record's name), then the entity's records through
the existing dispatcher search (exact display-name match
preferred over substring). The field must be a writable
contract field of the entity (name or label). Outcomes:
- **Exactly one record** → the update plan (below).
- **No match / several matches / no targetable panel** → a
  clarification reply. No directives, no write — and NEVER a
  create form: creation is claimed only by prompts that name
  no known field, on both the resolver and the stub.

**The update flow.** For a resolved update, AskService emits
an `openRecord` directive (focus-or-create the record's edit
panel, titled with the record's name) and runs the standing
gate over the save:
- Caller WITH standing + dialog on (the shipped defaults):
  a `changeField` directive prefills the field in the edit
  panel (the change is VISIBLE, unsaved), and the save is held
  as `pendingConfirmation` for `<entity>.save` — the held
  parameters carry the record's FULL current field set with
  the one field replaced (the dispatcher's save validates the
  whole form; a partial set would blank the other fields).
  Confirming runs it through the existing confirmOperation →
  dispatcher path, and the confirm response adds a `refresh`
  directive for the edit panel when it is open, so the form
  reloads to the saved state.
- Caller WITHOUT standing (e.g. the regular user): the edit
  panel opens, nothing is staged, the write is held outright;
  her own confirmation attempt stays held (the gate's rule,
  unchanged).
- Gate with no dialog required: the save executes immediately
  through the dispatcher and the reply says so.

Two executor fixes ride along (client):
- **Directive execution stops at a gate hold** — previously a
  directive AFTER a held one still ran (a save could execute
  past its held prefill). The held directive + the remainder
  return as a queue; the Ask panel's Confirm resumes the whole
  queue in order.
- **A form verb waits for a just-opened panel's handle**
  (poll, 4s cap) instead of failing "no editable form open" —
  the open-then-write sequence in one response races the
  fragment load otherwise. Field references are remapped to
  the rendered form's field names (`resolveFormFieldName`:
  exact → case-insensitive name → label) before writing, so
  the prompt's "phone" lands in the form's "Phone".

**Panel-opening discipline (the follow-up spec).** Opening
stays a supported Ask verb, context-aware and duplicate-free:
the openers are focus-or-create by deterministic panel id,
the executor checks the open-panel context first, and the
outcome SAYS when the panel was already open ("Businesses is
already open — focused it." / "Focused the already-open edit
panel for Elena Brooks."). Server-side panel ids are mirrored
in `AskPanelIds` (pinned to the client builders in
mvc-core.ts / mvc-contacts-core.ts). A real (non-stub)
provider also receives the open-panel list as a trailer on the
user message — the system prompt already addressed panels by
their open titles; now it can. The stub does not get the
trailer (its grammar reads the bare prompt; the resolver owns
context there).

## REUSE MAP

| Need | Reused | Where |
|---|---|---|
| Record search / full record / the save itself | `AgentDispatcher` search/open/save — the one execution path | `Agent/AgentDispatcher.cs` (unchanged) |
| The confirmation gate + held-write round-trip | `AskGate.Evaluate`, `HeldWrite`, `pendingConfirmation`, the `ConfirmOperation` path (the import path's NeedsDialog rule is the precedent) | `Agent/AskService.cs` |
| Opening/focusing panels | the launcher's own openers (`openMvcEntityEdit`, `openMvcMaster`) — focus-or-create by deterministic id | `src/panels/openers.ts` (unchanged) |
| Writing a field into a rendered form | the field model + `applyBulkUpdate` + `writeFormFields` | `src/agent/ask-panels.ts`, `ask-core.ts` |
| Deterministic scripted planning | the stub's grammar shape (regex + Plan) for the resolver's grammar | `Agent/StubChatClient.cs` |

New code: `Agent/AskUpdateResolver.cs` (resolver + `AskPanelIds`),
the `AskPanelContext` DTO + resolver branch in `AskService.cs`,
`openPanelInfos` / `waitForPanelHandle` / `resolveFormFieldName`
+ the executor changes client-side. Nothing else was forked.

## Verification (all observed this run)

| Gate | Result |
|---|---|
| Server build (`dotnet build -c Release`) | **0 warnings / 0 errors** |
| EfCheck | **120 PASS / 0 FAIL** (98 baseline + 22 new: 6 stub regressions incl. the exact phone prompt, 16 resolver/AskService checks) |
| Client tests | **491 pass / 0 fail** (481 + 10 new in `tests/ask-context-update.test.ts`) |
| Client coverage | **85.37% functions / 87.87% lines** (gate: 82.71 / 86.51) |
| Lint (oxlint, src + tests) | **0 warnings / 0 errors** |
| Client build (`tsc -b && vite build`) | clean (pre-existing chunk-size advisory only) |
| Published-app smoke (Production, scratch PostgreSQL, picker sign-in as test-supervisor) | **19/19 PASS** — below |

Smoke detail: Elena Brooks seeded in the scratch DB (id 1,
phone (555) 010-9999) plus two Sam Lees. (a) "Add phone
6145566086 to Elena Brooks" with her edit panel in the
context → ok, no provider error; directives openRecord +
changeField (panel `mvc-contact-edit-1`, value 6145566086);
NO openCreate; pendingConfirmation = contacts.save with the
full record + new phone; search still showed the old phone;
the confirm round-trip executed contacts.save and returned a
refresh directive for her open panel; search then showed
**6145566086**. (b) "add phone 5551112222 to Nobody Here" →
"couldn't find" clarification, no directives, no held write.
(d) "add phone 5551112222 to Sam Lee" → "more than one"
clarification (Sunny Day Cafe / Kite Systems), no directives.
(c) "show me the contacts" and "create business" → unchanged
behavior (search answers; openCreate directive). Zero
unhandled exceptions in the app log; scratch rows removed
afterwards.

EfCheck highlights: the exact prompt completes in the stub
with no create planned; "open user 3000000000" reads as no id;
"delete contact 9999999999" plans nothing and never throws;
"in edit contact" with her panel open+active resolves to her
record; a regular user's update is held with NO prefill staged
and her confirmation attempt stays held.

Client-test highlights (the follow-up's a/b/c): (a) openRecord
for an already-open record focuses (one open call, action
"focused") and changeField sets Phone in that panel; (b) "open
Businesses" while open → "already open", focused, no
duplicate; (c) "open Businesses" while closed → opens. Plus:
the context shape, postAsk carrying the panels, the field
remap, the handle wait, and the held-queue stop/resume.

## PC delivery (Dec 25, 2026)

Diff-first, byte-verified to
`C:\Users\ojas_\source\repos\react-view-template`:

| File | sha256 (prefix) | Bytes | Status |
|---|---|---|---|
| `ReactTemplate\Agent\StubChatClient.cs` | `24178d327c83` | 13,555 | updated |
| `ReactTemplate\Agent\AskService.cs` | `6828deb432bc` | 34,592 | updated |
| `ReactTemplate\Agent\AskUpdateResolver.cs` | `9cc254b78796` | 17,544 | NEW |
| `ReactTemplate\ClientApp\src\agent\ask-core.ts` | `75f9dd2d1da4` | 17,797 | updated |
| `ReactTemplate\ClientApp\src\agent\ask-panels.ts` | `59ac49adc17a` | 23,611 | updated |
| `ReactTemplate\ClientApp\src\agent\ask-client.ts` | `5e8183bbf346` | 9,598 | updated |
| `ReactTemplate\ClientApp\src\agent\AskPanel.tsx` | `1cda67ce6efd` | 20,780 | updated |
| `ReactTemplate\ClientApp\tests\ask-context-update.test.ts` | `145bbd277999` | 12,967 | NEW |
| `tests-ef\EfCheck\Program.cs` | `c2bab65c37c3` | 37,271 | updated |
| `LIBRARY-CHANGELOG.md` | `b229610d384b` | 7,129 | updated |
| `DELIVERY-ask-context-update.md` | (this note) | — | copied to the clone root |

All 11 files read back from the PC and sha256-compared against
staging: **11/11 byte-identical**.

`ReactTemplate\Controllers\AccountController.cs` was NOT
touched. No commit, no push — Ojas's steps: run locally, walk
the smoke (sign in → open Elena Brooks' edit → ask "add phone
6145566086 to Elena Brooks" → the panel shows the phone, Ask
shows the held save → Confirm → the saved contact carries the
phone), then commit + push when satisfied.

LIBRARY version: 0.3.0 → **0.3.1** (changelog entry added; no
new host requirements).
