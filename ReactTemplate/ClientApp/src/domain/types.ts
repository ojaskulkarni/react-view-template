// ------------------------------------------------------------ domain
// The POC's typed model: facts only; every total and status roll-up
// is derived by the views. Shapes mirror the seeded Postgres schema
// `rvt` in the PayLedger database (businesses, contacts, users,
// business_contacts, workflow_steps, workflow_history) so the local
// seed below and the future .NET MVC portal endpoints agree field
// for field. Pattern: PATTERNS.md (d) — one typed data object,
// fetched once, rendered from.

export interface Business {
  id: number;
  name: string;
}

export interface Contact {
  id: number;
  name: string;
}

/** The template's three roles (SPEC role model): an admin runs and
 * approves the workflow, a regular user monitors it read-only, and
 * a contact is the person who requested the business setup — a
 * contact has NO app access; the user row exists so a contact can
 * be linked to the person who acts for them. */
export type UserRole = "admin" | "regular" | "contact";

export interface User {
  id: number;
  name: string;
  role: UserRole;
  /** For role "contact": the contacts row this user represents. */
  contactId?: number;
}

/** Join row: which contacts are attached to which business. */
export interface BusinessContact {
  businessId: number;
  contactId: number;
}

export type WorkflowStepStatus = "draft" | "reviewed" | "complete";

/** One step of the seven-step small-business review workflow, for
 * one business. Step 1 ("Schedule the appointment") carries
 * `needsScheduling`: it cannot be marked reviewed until a calendar
 * slot exists (`scheduledAt`). */
export interface WorkflowStep {
  id: number;
  businessId: number;
  stepNumber: number;
  name: string;
  status: WorkflowStepStatus;
  /** ISO timestamp of the scheduled slot, when one exists. */
  scheduledAt?: string | null;
  needsScheduling?: boolean;
}

/** A review period for one business. The seeded `rvt` schema has no
 * periods table yet — periods are the periodic snapshots of the
 * workflow (see WorkflowHistoryEntry) grouped under a label — so
 * the local source derives them; the type is the contract the
 * portal's periods endpoint will fill when it exists. */
export type PeriodStatus = "pending" | "upcoming" | "complete";

export interface Period {
  id: number;
  businessId: number;
  label: string;
  status: PeriodStatus;
  startsOn?: string;
  endsOn?: string;
}

/** One file attached to one workflow step of one business
 * (step 3, "Upload the documents", is the step the UI attaches
 * files to). METADATA ONLY: the file's bytes never travel in
 * AppData — they live behind the AttachmentStorage adapter in
 * src/data/storage.ts, keyed by this row's id, so the data
 * object (and anything that serializes it) stays small no
 * matter how large the uploaded files are. */
export interface Attachment {
  id: number;
  businessId: number;
  /** The workflow step the file is attached to (1..7). */
  stepNumber: number;
  fileName: string;
  /** MIME type reported by the browser at upload time. */
  contentType: string;
  sizeBytes: number;
  /** Display name from the uploader's claims. */
  uploadedBy: string;
  /** ISO timestamp of the upload. */
  uploadedAt: string;
}

/** One row of a periodic workflow snapshot: the state of one step
 * of one business at capture time. Work history is tracked per
 * business periodically, beyond the current status table. */
export interface WorkflowHistoryEntry {
  id: number;
  businessId: number;
  stepNumber: number;
  status: WorkflowStepStatus;
  /** ISO timestamp the snapshot was captured. */
  capturedAt: string;
  note?: string;
}

/** Mail direction: "received" lands in the Inbox, "sent" in
 * Sent. Read/unread applies to received mail (a sent message is
 * stored already-read). */
export type MessageDirection = "received" | "sent";

/** One mail message in a business's communication history. The
 * library only ever stores and renders messages — in a host
 * integration the HOST sends and ingests real mail
 * (INTEGRATION.md §4.5); the demo's "send" stores the message
 * as sent and nothing leaves the app. */
export interface Message {
  id: number;
  businessId: number;
  /** The contact the message is with, when it is one of the
   * business's contacts. */
  contactId?: number;
  direction: MessageDirection;
  from: string;
  to: string;
  subject: string;
  body: string;
  read: boolean;
  /** ISO timestamp: when a received message arrived, or when a
   * sent message was sent. */
  at: string;
}

/** Coerce a database-ish value (string / NULL / number) to a finite
 * number — totals read 0 instead of NaN. (PayLedger habit, kept.) */
export function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}
