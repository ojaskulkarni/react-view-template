// ------------------------------------------------------- app data
// The single typed object the whole UI renders from (PATTERNS.md
// pattern (d)), plus the local seed. The seed mirrors the rows
// seeded into the Postgres schema `rvt` on Dec 19, 2026, so the
// playground runs standalone with the same sample data the
// database holds.

import type {
  Business,
  BusinessContact,
  Contact,
  Period,
  User,
  WorkflowHistoryEntry,
  WorkflowStep,
} from "../domain/types";

export interface AppData {
  businesses: Business[];
  contacts: Contact[];
  users: User[];
  businessContacts: BusinessContact[];
  workflowSteps: WorkflowStep[];
  workflowHistory: WorkflowHistoryEntry[];
  /** Derived by the source (no `rvt` periods table yet — see the
   * Period type); absent in a raw payload, so consumers default
   * it to []. */
  periods?: Period[];
}

export const emptyData: AppData = {
  businesses: [],
  contacts: [],
  users: [],
  businessContacts: [],
  workflowSteps: [],
  workflowHistory: [],
  periods: [],
};

/** The seven workflow steps, in order (SPEC: the review workflow
 * for a small-business setup). */
export const WORKFLOW_STEP_NAMES = [
  "Schedule the appointment",
  "Schedule the review",
  "Upload the documents",
  "Documents read",
  "Documents tracked",
  "Meeting held",
  "Approved",
] as const;

function stepsFor(businessId: number, firstId: number, statuses: WorkflowStep["status"][], scheduled: Record<number, string>): WorkflowStep[] {
  return WORKFLOW_STEP_NAMES.map((name, i) => {
    const stepNumber = i + 1;
    return {
      id: firstId + i,
      businessId,
      stepNumber,
      name,
      status: statuses[i] ?? "draft",
      scheduledAt: scheduled[stepNumber] ?? null,
      needsScheduling: stepNumber === 1,
    };
  });
}

const cafeSteps = stepsFor(
  1,
  1,
  ["reviewed", "reviewed", "complete", "draft", "draft", "draft", "draft"],
  { 1: "2026-12-22T15:00:00.000Z" },
);
const dentalSteps = stepsFor(
  2,
  8,
  ["draft", "draft", "draft", "draft", "draft", "draft", "draft"],
  { 1: "2026-12-23T17:30:00.000Z" },
);
const allSteps = [...cafeSteps, ...dentalSteps];

/** The initial periodic snapshot: every step's seeded status,
 * captured once (the `rvt.workflow_history` seed). */
const initialSnapshot: WorkflowHistoryEntry[] = allSteps.map((s, i) => ({
  id: i + 1,
  businessId: s.businessId,
  stepNumber: s.stepNumber,
  status: s.status,
  capturedAt: "2026-12-19T14:00:00.000Z",
  note: "Initial periodic snapshot",
}));

/** Periods derived from the snapshot cadence: the current review
 * period is pending, the next is upcoming. Replaced by the
 * portal's periods endpoint when it exists. */
const derivedPeriods: Period[] = [
  { id: 1, businessId: 1, label: "December 2026 review", status: "pending", startsOn: "2026-12-01", endsOn: "2026-12-31" },
  { id: 2, businessId: 1, label: "January 2027 review", status: "upcoming", startsOn: "2027-01-01", endsOn: "2027-01-31" },
  { id: 3, businessId: 2, label: "December 2026 review", status: "pending", startsOn: "2026-12-01", endsOn: "2026-12-31" },
  { id: 4, businessId: 2, label: "January 2027 review", status: "upcoming", startsOn: "2027-01-01", endsOn: "2027-01-31" },
];

export const seedData: AppData = {
  businesses: [
    { id: 1, name: "Sunny Day Cafe" },
    { id: 2, name: "Riverside Dental Studio" },
  ],
  contacts: [
    { id: 1, name: "Priya Nair" },
    { id: 2, name: "Marcus Reed" },
    { id: 3, name: "Elena Brooks" },
  ],
  users: [
    { id: 1, name: "Alex Morgan", role: "admin" },
    { id: 2, name: "Sam Lee", role: "regular" },
    { id: 3, name: "Priya Nair", role: "contact", contactId: 1 },
  ],
  businessContacts: [
    { businessId: 1, contactId: 1 },
    { businessId: 2, contactId: 1 },
    { businessId: 1, contactId: 2 },
    { businessId: 2, contactId: 3 },
  ],
  workflowSteps: allSteps,
  workflowHistory: initialSnapshot,
  periods: derivedPeriods,
};

/** Validate a fetched payload's shape, then trust the types
 * (pattern (d) rule 1): every top-level array must be present and
 * an array, or the payload is not AppData. `periods` is the one
 * optional member — sources that predate it default it to []. */
export function isAppData(value: unknown): value is AppData {
  if (!value || typeof value !== "object") return false;
  const d = value as Record<string, unknown>;
  return (
    Array.isArray(d.businesses) &&
    Array.isArray(d.contacts) &&
    Array.isArray(d.users) &&
    Array.isArray(d.businessContacts) &&
    Array.isArray(d.workflowSteps) &&
    Array.isArray(d.workflowHistory)
  );
}

export function normalizeAppData(value: AppData): AppData {
  return { ...value, periods: Array.isArray(value.periods) ? value.periods : [] };
}
