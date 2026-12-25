# Delivery — agent interface: declared contract + bridge (Dec 24, 2026)

The agent-friendly interface, incorporated into the React View
Template by mirroring the React Dashboard Template's design
(declared contract + Ask bridge dispatch). Two new modules
under `src/agent/`, two new test files, no existing file
changed: the UI, the panels, the workflow logic, and the data
contract are exactly as they were. Built and verified in VM
staging against a staging tree first confirmed byte-identical
to the Mac project.

Commit message: `React View Template: agent interface — declared contract and bridge dispatch over the source layer`

## Files changed

| File | Size | What it is |
| --- | --- | --- |
| `src/agent/contract.ts` | 26,242 B (new) | The declared contract (`AGENT_CONTRACT`): all nine AppData collections with field metadata (name, label, type, required, writable, enum values), the operations each collection supports, the standing rules, and a worked example call + result per operation. |
| `src/agent/bridge.ts` | 20,235 B (new) | The bridge: `dispatchAgentCall(source, claims, call)` validates a resolved agent call against the contract and the role gates, then executes it through the existing `DataSource` functions. Also exports `resolveAgentSelection` (the Search panel's resolution, as a pure function). |
| `tests/agent-contract.test.ts` | 5,323 B (new) | 10 tests pinning the contract's shape and its honesty rules. |
| `tests/agent-bridge.test.ts` | 19,113 B (new) | 23 tests pinning bridge behavior end to end against `LocalSeedSource`. |
| `DELIVERY-agent.md` | (new) | This note. |

## How it mirrors the Dashboard pattern

| Dashboard Template | React View Template |
| --- | --- |
| `DashboardContract` — declared entities, relationships, and `ScreenForm` field metadata (Contract.cs / `SCREEN_FORMS` in mvc.ts) | `AGENT_CONTRACT` — declared collections, `AgentField` metadata, declared operations with purposes and examples (contract.ts) |
| `AgentCall(Method, Controller, Action, Parameters)` — the agent's resolved call | `AgentCall { collection, operation, id / ids / selection, payload / items, file }` |
| `IAskBridge.DispatchAsync` — dispatches to the same MVC controller actions the UI uses | `dispatchAgentCall` — dispatches to the same `DataSource` functions the UI's hooks use |
| The agent's intelligence is not in the library; agents live outside it and act only through the contract | Same rule, stated at the top of both modules |

## The contract shape

- **Collections**: businesses, contacts, users, periods,
  workflowSteps, messages, attachments — plus businessContacts
  and workflowHistory declared **for discovery only** (no
  operations; their rows are read from the AppData every result
  returns).
- **Operations**: `lookup`, `add`, `modify`, `delete`,
  `bulkModify`, `bulkDelete` — declared per collection **only
  where the source layer supports them**. The honesty rules,
  pinned by tests:
  - `delete` / `bulkDelete` exist only on **attachments** —
    `removeAttachment` is the data contract's one DELETE
    (INTEGRATION.md §4.2). A delete call on any other
    collection is refused, naming what IS declared.
  - `add` exists only where the source has one (businesses,
    contacts, messages-as-send, attachments). Users, periods,
    and workflow steps have no add — they arrive with a
    business or from the host.
  - `modify` / `bulkModify` exist on every saveable
    collection; attachments have no save, so no modify.
- **Examples are executable truth**: a test runs the declared
  lookup / add / bulkModify examples verbatim against the seed
  and compares succeeded ids, refusal ids, and counts with the
  declared results — the documentation cannot drift from the
  behavior.

## The bridge

A call flows through three gates, in the contract's rule
order:

1. **Contract gate** — unknown collection, undeclared
   operation, or a discovery-only collection: refused
   whole-call, before the source is touched (the result
   carries the empty data object).
2. **Role gate** — the same questions the panels ask
   (claims.ts): a **contact** is refused everything (no
   console access); a **regular** user and the **signed-out**
   default viewer are read-only (lookup only); only an
   **admin** writes.
3. **Execution** — through the source layer only:
   - *lookup*: load, resolve the selection, return the ids
     and the loaded AppData.
   - *add*: `addBusiness` / `addContact` / `sendMessage` /
     `addAttachment` (bytes ride on the call's `file`;
     `uploadedBy` defaults to the caller's claims name, as
     the UI passes it). The new row's id is found by diffing
     the collection before/after — the follow-up-load rule.
   - *modify*: the patch is merged onto the stored row and
     the whole row is saved through the collection's save —
     a grid edit by another name. Payload keys must be
     declared input fields; a read-only field may ride along
     only at its current value (a full-row save does exactly
     that); a payload `id` naming a different row is refused.
   - *delete / bulkDelete*: `removeAttachment` per id.
   - *bulkModify / bulkDelete*: batch-first — one call takes
     `ids`, a `selection`, or (bulkModify) per-row `items`,
     executes per item, and returns the compact summary:
     `succeeded` ids, per-item `refused` with reasons, and
     `counts`. **A refusal never rolls back the rows that
     succeeded.**
   - *Selection resolution* mirrors the Search panel over the
     loaded AppData: `text` is a case-insensitive substring
     over the collection's text fields (periods also match
     status, dates, and the owning business's name, as the
     panel does); `where` is exact-value on declared fields;
     both together narrow (AND); an empty selection matches
     every row.

## Rules enforced in the bridge path (all pinned by tests)

- **Role model**: admin writes; regular read-only; contact
  refused outright; signed-out read-only. A refused write
  leaves the data untouched.
- **Step-1 scheduling rule**: enforced where it already
  lives — the source's `saveWorkflowStep` — so a bridge save
  that clears a step-1 slot while marking it complete is
  refused with the source's own message, in single and bulk
  modify alike (the bulk test's mixed result: step 9 saved,
  step 8 refused, no rollback).
- **Add-business side effects**: a bridge add creates the
  row, its seven draft steps (step 1 `needsScheduling`), and
  its two periods (pending + upcoming) — because the bridge
  calls the same `addBusiness` the UI calls.
- **Attachment validation**: the source's rules (10 MB
  ceiling, known business, step 1–7) refuse through the
  bridge with the source's messages; a removed attachment's
  bytes are gone with its row.

## Verification (VM staging; staging sources byte-identical to the Mac before the build)

| Check | Before | After |
| --- | --- | --- |
| `bun test` | 120 pass / 0 fail (507 assertions) | **153 pass / 0 fail (1028 assertions)** |
| TypeScript (`tsc -b`, the build's first half) | clean | **clean** |
| `vite build` | succeeds | **succeeds** |
| `oxlint src tests` | 0 / 0 | **0 errors / 0 warnings** |

New tests: 33 (10 contract + 23 bridge), +521 assertions.

## Mac smoke checklist

There is no new UI — the agent layer is two library modules.
Smoke is the test suite, on the Mac:

- [ ] `bun test` — 153 pass / 0 fail.
- [ ] `npm run build` — succeeds (tsc clean, bundle emitted).
- [ ] `npm run lint` — no NEW findings in `src/agent/` or the
      two new test files (a repo-wide run also scans
      node_modules; the scoped gate is `npx oxlint src tests` → 0 / 0).
- [ ] Optional, in a scratch page or the console: build a
      `LocalSeedSource`, mint an admin demo token, and run
      `dispatchAgentCall(source, claims, { collection: "businesses", operation: "add", payload: { name: "Harbor Books" } })`
      — the result reports `succeeded: [3]` and the returned
      AppData carries the new business, its seven steps, and
      its two periods.

## Scope notes and open items

- **No UI wiring**: nothing in the app calls the bridge yet —
  as with the Dashboard's Ask bridge, the agent lives outside
  the library and this delivery is the contract + dispatch it
  acts through. Wiring a caller (an Ask-style panel, a host
  endpoint) is a separate, later step.
- **INTEGRATION.md is unchanged.** If the agent interface
  becomes part of the host-facing contract, §2.1's touch-point
  table and a new section belong in a deliberate doc update —
  flagged here rather than folded in silently.
- **Workflow steps were not touched** — the bridge routes
  step saves through the existing source layer only, per the
  standing rule that workflow-step rework is Ojas's own.
