// -------------------------------------------------------- contract
// The declared contract for the agent interface — the React View
// Template's mirror of the React Dashboard Template's declared
// contract + Ask bridge (Contract.cs / AskBridge.cs / SCREEN_FORMS
// in that library). The design rule is the same:
//
//   The library ships the contract and the bridge; the agent's
//   intelligence is NOT in this library. An external agent learns
//   everything it may do from this declaration — the collections,
//   their fields, and the operations each collection supports —
//   and acts only through it. The bridge (bridge.ts) dispatches
//   the agent's resolved calls to the SAME source-layer functions
//   the UI itself uses (src/data/source.ts); there is no
//   agent-only path to the data.
//
// What the source layer cannot do, the contract does not declare:
// the DataSource has no delete for businesses, contacts, users,
// periods, workflow steps, or messages (INTEGRATION.md §4.2 — the
// attachment remove is the contract's one DELETE), and no add for
// users, periods, or workflow steps. Those operations are absent
// here, and the bridge refuses them with the reason, rather than
// inventing a back door around the source layer.
//
// Every operation carries a one-line purpose and a minimal example
// call + result, so an external agent needs no documentation
// beyond this module (prompt-engineered: the declaration IS the
// documentation).

/** The operations an agent call can name. `lookup` is read-only;
 * the rest are writes and are admin-only (see AGENT_RULES). */
export type AgentOperation = "lookup" | "add" | "modify" | "delete" | "bulkModify" | "bulkDelete";

/** Every collection in AppData, as the contract names them. */
export type AgentCollection =
  | "businesses"
  | "contacts"
  | "users"
  | "periods"
  | "workflowSteps"
  | "messages"
  | "attachments"
  | "businessContacts"
  | "workflowHistory";

/** A field's declared shape. `type` is the wire type an agent
 * supplies; `values` lists the allowed values when `type` is
 * "enum". `writable` says whether a modify payload may change
 * the field (ids and source-set fields are never writable). */
export interface AgentField {
  name: string;
  label: string;
  type: "number" | "string" | "boolean" | "enum" | "date" | "timestamp" | "file";
  required: boolean;
  writable: boolean;
  values?: readonly string[];
}

/** One declared operation on one collection: what it is for, the
 * payload fields a call may carry, and a worked example. */
export interface AgentOperationContract {
  operation: AgentOperation;
  /** One line: what this operation does, in the caller's terms. */
  purpose: string;
  /** The fields the call's `payload` may carry for this
   * operation (empty for lookup/delete, which address rows by
   * id or selection instead). */
  inputFields: readonly string[];
  example: {
    call: Record<string, unknown>;
    result: Record<string, unknown>;
  };
}

/** One collection's declaration: its fields and the operations
 * the source layer supports on it. An empty `operations` list
 * means the collection is declared for discovery only — its rows
 * are read from the AppData the bridge returns, never written
 * through the bridge. */
export interface AgentCollectionContract {
  collection: AgentCollection;
  label: string;
  description: string;
  fields: readonly AgentField[];
  operations: readonly AgentOperationContract[];
}

/** The whole declaration, served to an agent as-is. */
export interface AgentContract {
  version: 1;
  /** The call shape every operation uses (bridge.ts AgentCall). */
  callShape: string;
  /** The result shape every call returns (bridge.ts AgentResult). */
  resultShape: string;
  rules: readonly string[];
  collections: readonly AgentCollectionContract[];
}

/** The standing rules of the interface, in the order the bridge
 * applies them. Declared here so an agent can predict a refusal
 * before it makes the call. */
export const AGENT_RULES: readonly string[] = [
  "Roles: only an admin may write. A regular user and the signed-out default viewer are read-only (lookup only); a contact has no console access and every agent call is refused.",
  "Writes go through the same source-layer functions the UI uses, with the same validation — a save the UI would refuse, the bridge refuses, with the source's own reason.",
  "Step-1 scheduling rule: a workflow step with needsScheduling true cannot be marked reviewed or complete unless scheduledAt is set.",
  "Batch calls are per-item: each targeted row succeeds or is refused with its own reason; a refusal never rolls back the rows that succeeded.",
  "A selection resolves against the loaded AppData the way the Search panel resolves: text matches case-insensitively as a substring of the collection's text fields; `where` matches declared fields by exact value; both together narrow (AND). An empty selection matches every row.",
  "Adding a business is a compound create: the business row, its seven workflow steps (all draft, step 1 needsScheduling), and its two review periods (current pending, next upcoming).",
  "A call refused before execution (unknown collection, undeclared operation, role refusal, malformed call) never touches the source; its result carries the empty data object. A call that executed carries the latest full AppData — the same object the UI renders from.",
];

const idField: AgentField = { name: "id", label: "Id", type: "number", required: true, writable: false };
const nameField: AgentField = { name: "name", label: "Name", type: "string", required: true, writable: true };

const LOOKUP_EXAMPLE = {
  call: { collection: "businesses", operation: "lookup", selection: { text: "cafe" } },
  result: { ok: true, succeeded: [1], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
};

export const AGENT_CONTRACT: AgentContract = {
  version: 1,
  callShape:
    "{ collection, operation, id?, ids?, selection?: { text?, where? }, payload?, items?, file? } — one resolved call; the agent decides which operation and with what, the bridge only dispatches.",
  resultShape:
    "{ ok, collection, operation, succeeded: number[], refused: { id, reason }[], counts: { requested, succeeded, refused }, data: AppData, message? } — plus the latest full AppData, exactly as the UI's mutations return it.",
  rules: AGENT_RULES,
  collections: [
    {
      collection: "businesses",
      label: "Businesses",
      description:
        "The small businesses under review. Adding one is a compound create (rule 6). The source layer has no delete for businesses, so none is declared.",
      fields: [idField, nameField],
      operations: [
        { operation: "lookup", purpose: "Find businesses by name text or exact field values.", inputFields: [], example: LOOKUP_EXAMPLE },
        {
          operation: "add",
          purpose: "Add a business by name; its seven workflow steps and two review periods are created with it.",
          inputFields: ["name"],
          example: {
            call: { collection: "businesses", operation: "add", payload: { name: "Harbor Books" } },
            result: { ok: true, succeeded: [3], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
        {
          operation: "modify",
          purpose: "Rename a business (the full row or a patch is merged onto the stored row, then saved).",
          inputFields: ["name"],
          example: {
            call: { collection: "businesses", operation: "modify", id: 1, payload: { name: "Sunny Day Café" } },
            result: { ok: true, succeeded: [1], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
        {
          operation: "bulkModify",
          purpose: "Apply one patch to many businesses in one call, addressed by ids or a selection.",
          inputFields: ["name"],
          example: {
            call: { collection: "businesses", operation: "bulkModify", ids: [1, 2], payload: { name: "Renamed" } },
            result: { ok: true, succeeded: [1, 2], refused: [], counts: { requested: 2, succeeded: 2, refused: 0 } },
          },
        },
      ],
    },
    {
      collection: "contacts",
      label: "Contacts",
      description:
        "The people attached to businesses. The contacts schema carries a name only — no email or phone fields exist. The source layer has no delete for contacts, so none is declared.",
      fields: [idField, nameField],
      operations: [
        {
          operation: "lookup",
          purpose: "Find contacts by name text or exact field values.",
          inputFields: [],
          example: {
            call: { collection: "contacts", operation: "lookup", selection: { text: "nair" } },
            result: { ok: true, succeeded: [1], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
        {
          operation: "add",
          purpose: "Add a contact by name (the row only — attach it to a business through the host's data, not the bridge).",
          inputFields: ["name"],
          example: {
            call: { collection: "contacts", operation: "add", payload: { name: "Jordan Ellis" } },
            result: { ok: true, succeeded: [4], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
        {
          operation: "modify",
          purpose: "Rename a contact.",
          inputFields: ["name"],
          example: {
            call: { collection: "contacts", operation: "modify", id: 2, payload: { name: "Marcus Reed Jr." } },
            result: { ok: true, succeeded: [2], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
        {
          operation: "bulkModify",
          purpose: "Apply one patch to many contacts in one call, addressed by ids or a selection.",
          inputFields: ["name"],
          example: {
            call: { collection: "contacts", operation: "bulkModify", selection: { text: "re" }, payload: { name: "Renamed" } },
            result: { ok: true, succeeded: [2], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
      ],
    },
    {
      collection: "users",
      label: "Users",
      description:
        "The sign-in users and their roles. Users are provisioned by the host, not added here — the source layer has no add or delete for users, so only modify is declared.",
      fields: [
        idField,
        nameField,
        { name: "role", label: "Role", type: "enum", required: true, writable: true, values: ["admin", "regular", "contact"] },
        { name: "contactId", label: "Represents contact", type: "number", required: false, writable: true },
      ],
      operations: [
        {
          operation: "lookup",
          purpose: "Find users by name or role text, or by exact field values.",
          inputFields: [],
          example: {
            call: { collection: "users", operation: "lookup", selection: { where: { role: "regular" } } },
            result: { ok: true, succeeded: [2], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
        {
          operation: "modify",
          purpose: "Change a user's name, role, or represented contact.",
          inputFields: ["name", "role", "contactId"],
          example: {
            call: { collection: "users", operation: "modify", id: 2, payload: { role: "admin" } },
            result: { ok: true, succeeded: [2], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
        {
          operation: "bulkModify",
          purpose: "Apply one patch (e.g. a role change) to many users in one call.",
          inputFields: ["name", "role", "contactId"],
          example: {
            call: { collection: "users", operation: "bulkModify", ids: [2], payload: { role: "admin" } },
            result: { ok: true, succeeded: [2], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
      ],
    },
    {
      collection: "periods",
      label: "Periods",
      description:
        "Review periods per business. Periods arrive with a business (add-business) or from the host; the source layer has no add or delete for periods, so only modify is declared.",
      fields: [
        idField,
        { name: "businessId", label: "Business", type: "number", required: true, writable: true },
        { name: "label", label: "Label", type: "string", required: true, writable: true },
        { name: "status", label: "Status", type: "enum", required: true, writable: true, values: ["pending", "upcoming", "complete"] },
        { name: "startsOn", label: "Starts on", type: "date", required: false, writable: true },
        { name: "endsOn", label: "Ends on", type: "date", required: false, writable: true },
      ],
      operations: [
        {
          operation: "lookup",
          purpose: "Find periods the way the Search panel does: label, status, dates, or the owning business's name.",
          inputFields: [],
          example: {
            call: { collection: "periods", operation: "lookup", selection: { text: "pending" } },
            result: { ok: true, succeeded: [1, 3], refused: [], counts: { requested: 2, succeeded: 2, refused: 0 } },
          },
        },
        {
          operation: "modify",
          purpose: "Change a period's label, status, or dates.",
          inputFields: ["businessId", "label", "status", "startsOn", "endsOn"],
          example: {
            call: { collection: "periods", operation: "modify", id: 1, payload: { status: "complete" } },
            result: { ok: true, succeeded: [1], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
        {
          operation: "bulkModify",
          purpose: "Apply one patch (e.g. close out a status) to many periods in one call.",
          inputFields: ["businessId", "label", "status", "startsOn", "endsOn"],
          example: {
            call: { collection: "periods", operation: "bulkModify", selection: { where: { status: "pending" } }, payload: { status: "complete" } },
            result: { ok: true, succeeded: [1, 3], refused: [], counts: { requested: 2, succeeded: 2, refused: 0 } },
          },
        },
      ],
    },
    {
      collection: "workflowSteps",
      label: "Workflow steps",
      description:
        "The seven review steps each business carries. Steps are created with their business; the source layer has no add or delete for steps, so only modify is declared. The step-1 scheduling rule (rule 3) is enforced by the source on every save.",
      fields: [
        idField,
        { name: "businessId", label: "Business", type: "number", required: true, writable: true },
        { name: "stepNumber", label: "Step number", type: "number", required: true, writable: true },
        { name: "name", label: "Step name", type: "string", required: true, writable: true },
        { name: "status", label: "Status", type: "enum", required: true, writable: true, values: ["draft", "reviewed", "complete"] },
        { name: "scheduledAt", label: "Scheduled at", type: "timestamp", required: false, writable: true },
        { name: "needsScheduling", label: "Needs scheduling", type: "boolean", required: false, writable: true },
      ],
      operations: [
        {
          operation: "lookup",
          purpose: "Find steps by name or status text, or by exact field values (e.g. one business's steps).",
          inputFields: [],
          example: {
            call: { collection: "workflowSteps", operation: "lookup", selection: { where: { businessId: 1, status: "draft" } } },
            result: { ok: true, succeeded: [4, 5, 6, 7], refused: [], counts: { requested: 4, succeeded: 4, refused: 0 } },
          },
        },
        {
          operation: "modify",
          purpose: "Change one step's status or schedule. Marking a needsScheduling step reviewed/complete without scheduledAt is refused by the source.",
          inputFields: ["businessId", "stepNumber", "name", "status", "scheduledAt", "needsScheduling"],
          example: {
            call: { collection: "workflowSteps", operation: "modify", id: 4, payload: { status: "reviewed" } },
            result: { ok: true, succeeded: [4], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
        {
          operation: "bulkModify",
          purpose: "Apply one patch to many steps in one call; each step is saved (and rule-checked) individually, refusals are per-item.",
          inputFields: ["businessId", "stepNumber", "name", "status", "scheduledAt", "needsScheduling"],
          example: {
            call: { collection: "workflowSteps", operation: "bulkModify", selection: { where: { businessId: 2 } }, payload: { scheduledAt: null, status: "reviewed" } },
            result: {
              ok: false,
              succeeded: [9, 10, 11, 12, 13, 14],
              refused: [{ id: 8, reason: "\"Schedule the appointment\" needs a scheduled time before it can be marked reviewed." }],
              counts: { requested: 7, succeeded: 6, refused: 1 },
            },
          },
        },
      ],
    },
    {
      collection: "messages",
      label: "Messages",
      description:
        "The Communication panel's mail-shaped history. Adding a message SENDS it (the source stores it as sent; in a host integration the host's mail endpoint sends it — INTEGRATION.md §4.5). Read/unread rides on modify, like the UI's toggle. The source layer has no delete for messages, so none is declared.",
      fields: [
        idField,
        { name: "businessId", label: "Business", type: "number", required: true, writable: true },
        { name: "contactId", label: "With contact", type: "number", required: false, writable: true },
        { name: "direction", label: "Direction", type: "enum", required: true, writable: true, values: ["received", "sent"] },
        { name: "from", label: "From", type: "string", required: true, writable: true },
        { name: "to", label: "To", type: "string", required: true, writable: true },
        { name: "subject", label: "Subject", type: "string", required: true, writable: true },
        { name: "body", label: "Body", type: "string", required: true, writable: true },
        { name: "read", label: "Read", type: "boolean", required: true, writable: true },
        { name: "at", label: "At", type: "timestamp", required: true, writable: true },
      ],
      operations: [
        {
          operation: "lookup",
          purpose: "Find messages by subject, sender, or recipient text, or by exact field values.",
          inputFields: [],
          example: {
            call: { collection: "messages", operation: "lookup", selection: { where: { read: false } } },
            result: { ok: true, succeeded: [3, 4], refused: [], counts: { requested: 2, succeeded: 2, refused: 0 } },
          },
        },
        {
          operation: "add",
          purpose: "Compose and send a message for a business; direction, read, id, and timestamp are set by the source.",
          inputFields: ["businessId", "contactId", "from", "to", "subject", "body"],
          example: {
            call: {
              collection: "messages",
              operation: "add",
              payload: { businessId: 1, contactId: 1, from: "Alex Morgan", to: "Priya Nair", subject: "Review scheduled", body: "Your review is on the calendar." },
            },
            result: { ok: true, succeeded: [6], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
        {
          operation: "modify",
          purpose: "Save a message row — the read/unread toggle is a modify of the `read` field.",
          inputFields: ["businessId", "contactId", "direction", "from", "to", "subject", "body", "read", "at"],
          example: {
            call: { collection: "messages", operation: "modify", id: 3, payload: { read: true } },
            result: { ok: true, succeeded: [3], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
        {
          operation: "bulkModify",
          purpose: "Apply one patch (e.g. mark read) to many messages in one call.",
          inputFields: ["businessId", "contactId", "direction", "from", "to", "subject", "body", "read", "at"],
          example: {
            call: { collection: "messages", operation: "bulkModify", selection: { where: { read: false } }, payload: { read: true } },
            result: { ok: true, succeeded: [3, 4], refused: [], counts: { requested: 2, succeeded: 2, refused: 0 } },
          },
        },
      ],
    },
    {
      collection: "attachments",
      label: "Attachments (Document Library)",
      description:
        "Files attached to workflow steps; the Document Library panel is this same collection unfiltered. AppData carries metadata only — the bytes move with the add call's `file` and never appear in any result. This is the one collection the source layer can delete.",
      fields: [
        idField,
        { name: "businessId", label: "Business", type: "number", required: true, writable: false },
        { name: "stepNumber", label: "Workflow step", type: "number", required: true, writable: false },
        { name: "fileName", label: "File name", type: "string", required: true, writable: false },
        { name: "contentType", label: "Content type", type: "string", required: true, writable: false },
        { name: "sizeBytes", label: "Size (bytes)", type: "number", required: true, writable: false },
        { name: "uploadedBy", label: "Uploaded by", type: "string", required: true, writable: false },
        { name: "uploadedAt", label: "Uploaded at", type: "timestamp", required: true, writable: false },
      ],
      operations: [
        {
          operation: "lookup",
          purpose: "Find attachments by file name or uploader text, or by exact field values.",
          inputFields: [],
          example: {
            call: { collection: "attachments", operation: "lookup", selection: { where: { businessId: 1 } } },
            result: { ok: true, succeeded: [1], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
        {
          operation: "add",
          purpose: "Upload a file to one workflow step of one business: payload carries the target, the call's `file` carries the bytes. Over 10 MB is refused.",
          inputFields: ["businessId", "stepNumber", "uploadedBy"],
          example: {
            call: { collection: "attachments", operation: "add", payload: { businessId: 1, stepNumber: 3, uploadedBy: "Alex Morgan" }, file: "<File: license.pdf>" },
            result: { ok: true, succeeded: [1], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
        {
          operation: "delete",
          purpose: "Remove one attachment: its metadata row and its stored bytes, together.",
          inputFields: [],
          example: {
            call: { collection: "attachments", operation: "delete", id: 1 },
            result: { ok: true, succeeded: [1], refused: [], counts: { requested: 1, succeeded: 1, refused: 0 } },
          },
        },
        {
          operation: "bulkDelete",
          purpose: "Remove many attachments in one call, addressed by ids or a selection; unknown ids are refused per-item, the rest are removed.",
          inputFields: [],
          example: {
            call: { collection: "attachments", operation: "bulkDelete", ids: [1, 2, 999] },
            result: {
              ok: false,
              succeeded: [1, 2],
              refused: [{ id: 999, reason: "No attachments row with id 999." }],
              counts: { requested: 3, succeeded: 2, refused: 1 },
            },
          },
        },
      ],
    },
    {
      collection: "businessContacts",
      label: "Business–contact links",
      description:
        "Join rows: which contacts are attached to which business. Declared for discovery only — links are host data; read them from the returned AppData. No agent operations.",
      fields: [
        { name: "businessId", label: "Business", type: "number", required: true, writable: false },
        { name: "contactId", label: "Contact", type: "number", required: true, writable: false },
      ],
      operations: [],
    },
    {
      collection: "workflowHistory",
      label: "Workflow history",
      description:
        "Periodic snapshots of step statuses (the Compliance Report's source). Declared for discovery only — history is written by the host's snapshot process; read it from the returned AppData. No agent operations.",
      fields: [
        idField,
        { name: "businessId", label: "Business", type: "number", required: true, writable: false },
        { name: "stepNumber", label: "Step number", type: "number", required: true, writable: false },
        { name: "status", label: "Status", type: "enum", required: true, writable: false, values: ["draft", "reviewed", "complete"] },
        { name: "capturedAt", label: "Captured at", type: "timestamp", required: true, writable: false },
        { name: "note", label: "Note", type: "string", required: false, writable: false },
      ],
      operations: [],
    },
  ],
};

/** The declaration for one collection, or undefined when the
 * name is not part of the contract. */
export function collectionContract(collection: string): AgentCollectionContract | undefined {
  return AGENT_CONTRACT.collections.find((c) => c.collection === collection);
}

/** The declaration for one operation on one collection, or
 * undefined when the contract does not declare it — the bridge
 * refuses undeclared operations rather than guessing. */
export function operationContract(collection: string, operation: string): AgentOperationContract | undefined {
  return collectionContract(collection)?.operations.find((o) => o.operation === operation);
}
