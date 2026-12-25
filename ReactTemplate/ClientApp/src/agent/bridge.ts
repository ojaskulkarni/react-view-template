// ---------------------------------------------------------- bridge
// The agent bridge: the dispatch half of the agent interface,
// mirroring the React Dashboard Template's Ask bridge. The Ask
// panel there sends the agent's resolved calls to the bridge,
// which dispatches them to the same MVC controller actions the
// UI uses; here the bridge dispatches to the same DataSource
// functions the UI's hooks call (src/data/hooks.ts over
// src/data/source.ts) — saveBusiness, addBusiness, saveWorkflowStep,
// removeAttachment, and the rest. There is no second write path.
//
// The bridge contains no agent intelligence: which operation a
// request maps to, and with which parameters, is decided by the
// agent outside the library, working from the declared contract
// (contract.ts). The bridge validates the call against that
// contract, applies the role gates the panels apply, executes
// through the source layer, and returns a compact summary plus
// the latest full AppData — the same object every mutation in
// this app resolves to, so a caller can drop it into the one
// query cache exactly as hooks.ts does.

import { canAccessConsole, canEdit, type Claims } from "../auth/claims";
import { emptyData, type AppData } from "../data/app-data";
import type { DataSource, SendMessageInput } from "../data/source";
import type { Business, Contact, Message, Period, User, WorkflowStep } from "../domain/types";
import { collectionContract, operationContract, type AgentCollection, type AgentOperation } from "./contract";

/** A selection over one collection, resolved against the loaded
 * AppData the way the Search panel resolves its query (see
 * resolveAgentSelection). `text` is a case-insensitive substring
 * over the collection's text fields; `where` is exact-value
 * matches on declared fields; both together narrow (AND). An
 * empty selection matches every row. */
export interface AgentSelection {
  text?: string;
  where?: Record<string, unknown>;
}

/** One resolved agent call. `id` addresses a single row (modify /
 * delete); `ids` or `selection` address a set (bulk operations);
 * `payload` carries an add's fields or a modify's patch (merged
 * onto the stored row before saving, exactly as a grid edit
 * saves the whole row); `items` carries per-row patches for a
 * bulkModify, keyed by each item's `id`; `file` carries an
 * attachment upload's bytes — the one non-JSON value, because
 * attachment bytes never travel inside AppData. */
export interface AgentCall {
  collection: AgentCollection;
  operation: AgentOperation;
  id?: number;
  ids?: number[];
  selection?: AgentSelection;
  payload?: Record<string, unknown>;
  items?: Record<string, unknown>[];
  file?: File;
}

/** One row a call could not carry out, with the reason — a
 * missing row, an undeclared or read-only field, or the source
 * layer's own refusal (its error message, verbatim). */
export interface AgentRefusal {
  /** The row's id, or null when the refusal is about the call
   * itself rather than one row. */
  id: number | null;
  reason: string;
}

/** The compact summary every call returns (contract.ts
 * resultShape). `ok` is false when anything was refused — a
 * whole-call refusal (see `message`) or any per-item refusal.
 * `data` is the latest full AppData after an executed call, or
 * the empty data object when the call was refused before
 * execution and the source was never touched. */
export interface AgentResult {
  ok: boolean;
  collection: AgentCollection;
  operation: AgentOperation;
  succeeded: number[];
  refused: AgentRefusal[];
  counts: { requested: number; succeeded: number; refused: number };
  data: AppData;
  /** Set only on a whole-call refusal: why nothing executed. */
  message?: string;
}

/** Any row shape in AppData, for the generic row plumbing. Rows
 * are handled as records here and cast back to their domain type
 * at the one dispatch point per collection. */
type Row = Record<string, unknown> & { id: number };

function rowsOf(data: AppData, collection: AgentCollection): Row[] {
  switch (collection) {
    case "businesses":
      return data.businesses as unknown as Row[];
    case "contacts":
      return data.contacts as unknown as Row[];
    case "users":
      return data.users as unknown as Row[];
    case "periods":
      return (data.periods ?? []) as unknown as Row[];
    case "workflowSteps":
      return data.workflowSteps as unknown as Row[];
    case "messages":
      return (data.messages ?? []) as unknown as Row[];
    case "attachments":
      return (data.attachments ?? []) as unknown as Row[];
    case "businessContacts":
      return data.businessContacts as unknown as Row[];
    case "workflowHistory":
      return data.workflowHistory as unknown as Row[];
  }
}

/** The fields a selection's `text` searches, per collection —
 * the Search panel's own fields where the panel has an opinion
 * (businesses and contacts by name; periods by label, status,
 * dates, and the owning business's name), and the natural text
 * fields elsewhere. businessContacts carries no text of its own
 * and is never text-matched. */
function textMatches(data: AppData, collection: AgentCollection, row: Row, q: string): boolean {
  const has = (value: unknown) => typeof value === "string" && value.toLowerCase().includes(q);
  switch (collection) {
    case "businesses":
    case "contacts":
    case "users":
      return has(row.name) || (collection === "users" && has(row.role));
    case "periods": {
      const businessName = data.businesses.find((b) => b.id === row.businessId)?.name;
      return (
        has(row.label) ||
        has(row.status) ||
        has(row.startsOn) ||
        has(row.endsOn) ||
        (typeof businessName === "string" && businessName.toLowerCase().includes(q))
      );
    }
    case "workflowSteps":
      return has(row.name) || has(row.status);
    case "messages":
      return has(row.subject) || has(row.from) || has(row.to);
    case "attachments":
      return has(row.fileName) || has(row.uploadedBy);
    case "workflowHistory":
      return has(row.status) || has(row.note);
    case "businessContacts":
      return false;
  }
}

/** Resolve a selection to row ids against loaded AppData — the
 * bridge's counterpart of the Search panel's client-side filter,
 * and the one place selection semantics live. Exported so an
 * agent (or a test) can preview exactly what a bulk call would
 * target before issuing it. */
export function resolveAgentSelection(data: AppData, collection: AgentCollection, selection: AgentSelection): number[] {
  const q = (selection.text ?? "").trim().toLowerCase();
  const where = Object.entries(selection.where ?? {});
  return rowsOf(data, collection)
    .filter((row) => {
      if (q && !textMatches(data, collection, row, q)) return false;
      return where.every(([field, value]) => row[field] === value);
    })
    .map((row) => row.id)
    .filter((id) => typeof id === "number");
}

function wholeRefusal(call: AgentCall, message: string): AgentResult {
  return {
    ok: false,
    collection: call.collection,
    operation: call.operation,
    succeeded: [],
    refused: [{ id: null, reason: message }],
    counts: { requested: 0, succeeded: 0, refused: 1 },
    data: emptyData,
    message,
  };
}

function result(call: AgentCall, requested: number, succeeded: number[], refused: AgentRefusal[], data: AppData): AgentResult {
  return {
    ok: refused.length === 0,
    collection: call.collection,
    operation: call.operation,
    succeeded,
    refused,
    counts: { requested, succeeded: succeeded.length, refused: refused.length },
    data,
  };
}

function errorReason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Validate a payload against the contract for one operation:
 * every key must be an input field the operation declares.
 * Returns the refusal reason, or null when the payload is clean. */
function payloadViolation(collection: AgentCollection, operation: AgentOperation, payload: Record<string, unknown>): string | null {
  const declared = operationContract(collection, operation);
  if (!declared) return `The contract does not declare ${operation} for ${collection}.`;
  for (const key of Object.keys(payload)) {
    if (!declared.inputFields.includes(key)) {
      return `"${key}" is not an input field of ${collection} ${operation} (declared: ${declared.inputFields.join(", ") || "none"}).`;
    }
  }
  return null;
}

/** Validate a modify patch against the stored row: input-field
 * membership (above) plus the writable rule — a read-only field
 * may ride along only with the value it already carries (a full
 * row save does exactly that); changing it is refused. The
 * payload's `id` is the row's address, not a field: it is exempt
 * from both checks when it names the addressed row, and refused
 * when it names a different one. */
function patchViolation(
  collection: AgentCollection,
  operation: AgentOperation,
  row: Row,
  patch: Record<string, unknown>,
): string | null {
  const { id: payloadId, ...fieldsPatch } = patch;
  if (payloadId !== undefined && payloadId !== row.id) {
    return `The payload's id (${String(payloadId)}) does not match the addressed row (${row.id}).`;
  }
  const membership = payloadViolation(collection, operation, fieldsPatch);
  if (membership) return membership;
  const fields = collectionContract(collection)?.fields ?? [];
  for (const [key, value] of Object.entries(fieldsPatch)) {
    const field = fields.find((f) => f.name === key);
    if (field && !field.writable && value !== row[key]) {
      return `"${key}" is read-only on ${collection} — it is set by the source and cannot be changed.`;
    }
  }
  return null;
}

/** Save one merged row through the collection's own source-layer
 * save — the dispatch point where bridge calls become the exact
 * calls the UI's hooks make. Collections without a save (and
 * read-only collections) never reach here: the contract gate
 * refuses their modify first. */
async function saveRow(source: DataSource, collection: AgentCollection, row: Row): Promise<AppData> {
  switch (collection) {
    case "businesses":
      return source.saveBusiness(row as unknown as Business);
    case "contacts":
      return source.saveContact(row as unknown as Contact);
    case "users":
      return source.saveUser(row as unknown as User);
    case "periods":
      return source.savePeriod(row as unknown as Period);
    case "workflowSteps":
      return source.saveWorkflowStep(row as unknown as WorkflowStep);
    case "messages":
      return source.saveMessage(row as unknown as Message);
    default:
      throw new Error(`The source layer has no save for ${collection}.`);
  }
}

/** Dispatch one resolved agent call. The gates run in the
 * contract's rule order: the call must name a declared
 * collection and a declared operation; the caller's role must
 * allow it (contact: nothing; regular / signed-out: lookup
 * only; admin: everything declared); then the call executes
 * through the source layer, per item, collecting refusals. */
export async function dispatchAgentCall(source: DataSource, claims: Claims | null, call: AgentCall): Promise<AgentResult> {
  // Gate 1 — the contract: unknown collection, undeclared
  // operation, and read-only collections stop here.
  const collection = collectionContract(call.collection);
  if (!collection) return wholeRefusal(call, `Unknown collection "${String(call.collection)}" — the contract declares: businesses, contacts, users, periods, workflowSteps, messages, attachments, businessContacts, workflowHistory.`);
  if (collection.operations.length === 0) {
    return wholeRefusal(call, `${call.collection} is declared for discovery only — it has no agent operations; read its rows from the returned AppData.`);
  }
  if (!operationContract(call.collection, call.operation)) {
    const declared = collection.operations.map((o) => o.operation).join(", ");
    return wholeRefusal(call, `The contract does not declare ${call.operation} for ${call.collection} (declared: ${declared}).`);
  }

  // Gate 2 — the role model, the same questions the panels ask
  // (claims.ts): a contact has no console access at all; only an
  // admin can edit.
  if (!canAccessConsole(claims)) {
    return wholeRefusal(call, `Role "contact" has no console access — agent calls are refused.`);
  }
  if (call.operation !== "lookup" && !canEdit(claims)) {
    const who = claims ? `Role "${claims.role}"` : "The signed-out default viewer";
    return wholeRefusal(call, `${who} is read-only — only an admin can change data through the agent bridge.`);
  }

  switch (call.operation) {
    case "lookup":
      return runLookup(source, call);
    case "add":
      return runAdd(source, claims, call);
    case "modify":
      return runModify(source, call);
    case "delete":
      return runDelete(source, call);
    case "bulkModify":
      return runBulkModify(source, call);
    case "bulkDelete":
      return runBulkDelete(source, call);
  }
}

async function runLookup(source: DataSource, call: AgentCall): Promise<AgentResult> {
  const data = await source.load();
  const ids = resolveAgentSelection(data, call.collection, call.selection ?? {});
  return result(call, ids.length, ids, [], data);
}

async function runAdd(source: DataSource, claims: Claims | null, call: AgentCall): Promise<AgentResult> {
  const payload = call.payload ?? {};
  const violation = payloadViolation(call.collection, "add", payload);
  if (violation) return wholeRefusal(call, violation);

  const name = typeof payload.name === "string" ? payload.name : "";
  // The new row's id is the one the add introduced: diff the
  // collection before and after, the same way a caller spots the
  // new row in the follow-up load.
  const addAndFind = async (add: () => Promise<AppData>): Promise<AgentResult> => {
    const before = await source.load();
    const beforeIds = new Set(rowsOf(before, call.collection).map((r) => r.id));
    try {
      const after = await add();
      const newId = rowsOf(after, call.collection).find((r) => !beforeIds.has(r.id))?.id;
      return result(call, 1, newId != null ? [newId] : [], [], after);
    } catch (error) {
      return result(call, 1, [], [{ id: null, reason: errorReason(error) }], before);
    }
  };

  switch (call.collection) {
    case "businesses":
      return addAndFind(() => source.addBusiness(name));
    case "contacts":
      return addAndFind(() => source.addContact(name));
    case "messages":
      return addAndFind(() => source.sendMessage(payload as unknown as SendMessageInput));
    case "attachments": {
      if (!call.file) return wholeRefusal(call, "Adding an attachment needs the call's `file` — the bytes travel with the call, never inside AppData.");
      const input = {
        businessId: typeof payload.businessId === "number" ? payload.businessId : 0,
        stepNumber: typeof payload.stepNumber === "number" ? payload.stepNumber : 0,
        uploadedBy: typeof payload.uploadedBy === "string" ? payload.uploadedBy : (claims?.name ?? ""),
      };
      return addAndFind(() => source.addAttachment(input, call.file as File));
    }
    default:
      // Unreachable: the contract gate refused add for the other
      // collections. Kept as a guard, not a path.
      return wholeRefusal(call, `The contract does not declare add for ${call.collection}.`);
  }
}

/** Modify one row: merge the patch onto the stored row and save
 * the whole row through the source — a grid edit by another
 * name. Shared by modify (one id) and bulkModify (many). */
async function modifyOne(
  source: DataSource,
  call: AgentCall,
  data: AppData,
  id: number,
  patch: Record<string, unknown>,
): Promise<{ data: AppData; refusal: AgentRefusal | null }> {
  const row = rowsOf(data, call.collection).find((r) => r.id === id);
  if (!row) return { data, refusal: { id, reason: `No ${call.collection} row with id ${id}.` } };
  const violation = patchViolation(call.collection, call.operation, row, patch);
  if (violation) return { data, refusal: { id, reason: violation } };
  try {
    const after = await saveRow(source, call.collection, { ...row, ...patch, id });
    return { data: after, refusal: null };
  } catch (error) {
    return { data, refusal: { id, reason: errorReason(error) } };
  }
}

async function runModify(source: DataSource, call: AgentCall): Promise<AgentResult> {
  if (call.id == null) return wholeRefusal(call, "A modify call needs an `id` — the row to change.");
  const data = await source.load();
  const outcome = await modifyOne(source, call, data, call.id, call.payload ?? {});
  return result(call, 1, outcome.refusal ? [] : [call.id], outcome.refusal ? [outcome.refusal] : [], outcome.data);
}

async function runBulkModify(source: DataSource, call: AgentCall): Promise<AgentResult> {
  // Per-row patches (items) and an id/selection target set are
  // mutually exclusive ways to say what changes.
  if (call.items && (call.ids || call.selection)) {
    return wholeRefusal(call, "A bulkModify call takes either `items` (per-row patches) or `ids`/`selection` plus one shared `payload` patch — not both.");
  }
  let data = await source.load();

  if (call.items) {
    const succeeded: number[] = [];
    const refused: AgentRefusal[] = [];
    for (const item of call.items) {
      const id = typeof item.id === "number" ? item.id : null;
      if (id == null) {
        refused.push({ id: null, reason: "A bulkModify item needs a numeric `id`." });
        continue;
      }
      const outcome = await modifyOne(source, call, data, id, item);
      data = outcome.data;
      if (outcome.refusal) refused.push(outcome.refusal);
      else succeeded.push(id);
    }
    return result(call, call.items.length, succeeded, refused, data);
  }

  const ids = call.ids ?? (call.selection ? resolveAgentSelection(data, call.collection, call.selection) : null);
  if (!ids) return wholeRefusal(call, "A bulkModify call needs `ids`, a `selection`, or `items` — the rows to change.");
  const succeeded: number[] = [];
  const refused: AgentRefusal[] = [];
  for (const id of ids) {
    const outcome = await modifyOne(source, call, data, id, call.payload ?? {});
    data = outcome.data;
    if (outcome.refusal) refused.push(outcome.refusal);
    else succeeded.push(id);
  }
  return result(call, ids.length, succeeded, refused, data);
}

/** Remove one attachment — the source layer's one delete. Shared
 * by delete (one id) and bulkDelete (many). */
async function deleteOne(
  source: DataSource,
  call: AgentCall,
  data: AppData,
  id: number,
): Promise<{ data: AppData; refusal: AgentRefusal | null }> {
  if (!rowsOf(data, call.collection).some((r) => r.id === id)) {
    return { data, refusal: { id, reason: `No ${call.collection} row with id ${id}.` } };
  }
  try {
    const after = await source.removeAttachment(id);
    return { data: after, refusal: null };
  } catch (error) {
    return { data, refusal: { id, reason: errorReason(error) } };
  }
}

async function runDelete(source: DataSource, call: AgentCall): Promise<AgentResult> {
  if (call.id == null) return wholeRefusal(call, "A delete call needs an `id` — the row to remove.");
  const data = await source.load();
  const outcome = await deleteOne(source, call, data, call.id);
  return result(call, 1, outcome.refusal ? [] : [call.id], outcome.refusal ? [outcome.refusal] : [], outcome.data);
}

async function runBulkDelete(source: DataSource, call: AgentCall): Promise<AgentResult> {
  let data = await source.load();
  const ids = call.ids ?? (call.selection ? resolveAgentSelection(data, call.collection, call.selection) : null);
  if (!ids) return wholeRefusal(call, "A bulkDelete call needs `ids` or a `selection` — the rows to remove.");
  const succeeded: number[] = [];
  const refused: AgentRefusal[] = [];
  for (const id of ids) {
    const outcome = await deleteOne(source, call, data, id);
    data = outcome.data;
    if (outcome.refusal) refused.push(outcome.refusal);
    else succeeded.push(id);
  }
  return result(call, ids.length, succeeded, refused, data);
}
