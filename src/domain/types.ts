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

/** Coerce a database-ish value (string / NULL / number) to a finite
 * number — totals read 0 instead of NaN. (PayLedger habit, kept.) */
export function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}
