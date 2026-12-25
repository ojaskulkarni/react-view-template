// ------------------------------------------------------- app data
// The single typed object the whole UI renders from (PATTERNS.md
// pattern (d)), plus the local seed. The seed mirrors the rows
// seeded into the Postgres schema `rvt` on Dec 19, 2026, so the
// playground runs standalone with the same sample data the
// database holds.

import type {
  Attachment,
  Business,
  BusinessContact,
  Contact,
  Message,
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
  /** Attachment METADATA rows (see the Attachment type — bytes
   * are never part of AppData). Optional like `periods`, for the
   * same reason: payloads that predate attachments default it
   * to []. */
  attachments?: Attachment[];
  /** Mail messages (the Communication panel's collection).
   * Optional like `periods` and `attachments`: payloads that
   * predate it default it to []. */
  messages?: Message[];
}

export const emptyData: AppData = {
  businesses: [],
  contacts: [],
  users: [],
  businessContacts: [],
  workflowSteps: [],
  workflowHistory: [],
  periods: [],
  attachments: [],
  messages: [],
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

/** Seed mail for the Communication panel: a short, plausible
 * history per business, tied to the seeded contacts. The demo
 * "user" in these threads is Alex Morgan (the admin). */
const seedMessages: Message[] = [
  {
    id: 1,
    businessId: 1,
    contactId: 1,
    direction: "received",
    from: "Priya Nair",
    to: "Alex Morgan",
    subject: "Documents for the cafe review",
    body: "Hi Alex,\n\nI have the business license and the lease ready for the review. I will bring the sales records for the last quarter as well — let me know if you need anything else before our appointment.\n\nThanks,\nPriya",
    read: true,
    at: "2026-12-18T15:24:00.000Z",
  },
  {
    id: 2,
    businessId: 1,
    contactId: 1,
    direction: "sent",
    from: "Alex Morgan",
    to: "Priya Nair",
    subject: "Re: Documents for the cafe review",
    body: "Hi Priya,\n\nThat covers it. You can also upload the documents directly in the portal under step 3 of the Sunny Day Cafe workflow — whichever is easier.\n\nSee you at the appointment,\nAlex",
    read: true,
    at: "2026-12-18T16:02:00.000Z",
  },
  {
    id: 3,
    businessId: 1,
    contactId: 2,
    direction: "received",
    from: "Marcus Reed",
    to: "Alex Morgan",
    subject: "Appointment time confirmed",
    body: "Hi Alex,\n\nConfirming our appointment time works for me. I will have the partnership paperwork signed by then.\n\nMarcus",
    read: false,
    at: "2026-12-21T14:12:00.000Z",
  },
  {
    id: 4,
    businessId: 2,
    contactId: 3,
    direction: "received",
    from: "Elena Brooks",
    to: "Alex Morgan",
    subject: "Question about the review steps",
    body: "Hello Alex,\n\nI am looking at the review steps for Riverside Dental Studio and I have a question about step 2 — do we schedule the review before or after the documents are uploaded?\n\nElena",
    read: false,
    at: "2026-12-22T13:40:00.000Z",
  },
  {
    id: 5,
    businessId: 2,
    contactId: 3,
    direction: "sent",
    from: "Alex Morgan",
    to: "Elena Brooks",
    subject: "Your review is scheduled",
    body: "Hello Elena,\n\nYour review for Riverside Dental Studio is on the calendar. The next step is uploading the documents listed in step 3 of your workflow.\n\nAlex",
    read: true,
    at: "2026-12-19T15:05:00.000Z",
  },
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
  // No seeded attachments: a metadata row without bytes behind
  // the storage adapter would list a file nobody can download.
  // The demo starts empty; uploads add rows (and bytes) live.
  attachments: [],
  messages: seedMessages,
};

/** Validate a fetched payload's shape, then trust the types
 * (pattern (d) rule 1): every top-level array must be present and
 * an array, or the payload is not AppData. `periods` and
 * `attachments` are the optional members — sources that predate
 * them default them to []. */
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
  return {
    ...value,
    periods: Array.isArray(value.periods) ? value.periods : [],
    attachments: Array.isArray(value.attachments) ? value.attachments : [],
    messages: Array.isArray(value.messages) ? value.messages : [],
  };
}

// ------------------------------------------------- directory view
// The Contact Directory panel's derivation, kept pure (here, not
// in the panel) so it is testable and so the directory can never
// drift from the contacts collection it presents: it is a VIEW
// over the same rows, never a second store. A directory entry
// carries only what the schema carries — name, the businesses
// the contact is attached to, and the sign-in user who
// represents them (with that user's role). The contacts schema
// has NO email, phone, or notes fields; the directory shows
// none, deliberately (see DELIVERY-upload.md, open items).

export interface DirectoryEntry {
  contact: Contact;
  businesses: Business[];
  /** The sign-in user representing this contact, if any. */
  user?: User;
}

export function directoryEntries(data: AppData): DirectoryEntry[] {
  return data.contacts
    .map((contact) => ({
      contact,
      businesses: (data.businessContacts ?? [])
        .filter((l) => l.contactId === contact.id)
        .map((l) => data.businesses.find((b) => b.id === l.businessId))
        .filter((b): b is Business => b != null),
      user: data.users.find((u) => u.contactId === contact.id),
    }))
    .sort((a, b) => a.contact.name.localeCompare(b.contact.name));
}

/** Directory search: match the query against the contact's name
 * and their businesses' names (the lookup the directory exists
 * for). An empty query returns every entry. */
export function searchDirectory(entries: DirectoryEntry[], query: string): DirectoryEntry[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return entries;
  return entries.filter(
    (e) =>
      e.contact.name.toLowerCase().includes(needle) ||
      e.businesses.some((b) => b.name.toLowerCase().includes(needle)),
  );
}

// ------------------------------------------------ compliance view
// The Compliance Report's derivation, likewise pure and derived
// entirely from the existing workflow data — the seven steps per
// business ARE the compliance checklist in this POC, so the
// report adds no store of its own.

export interface BusinessCompliance {
  business: Business;
  complete: number;
  reviewed: number;
  draft: number;
  total: number;
  /** Complete steps as a percentage of all steps (0–100). */
  percentComplete: number;
  /** The first step that is not complete — where work resumes.
   * Null when every step is complete. */
  currentStep: WorkflowStep | null;
  /** The newest workflow-history snapshot time for this
   * business, when history exists — the report's "last
   * activity". Null when the data carries none. */
  lastActivityAt: string | null;
}

export function businessCompliance(data: AppData, business: Business): BusinessCompliance {
  const steps = (data.workflowSteps ?? [])
    .filter((s) => s.businessId === business.id)
    .sort((a, b) => a.stepNumber - b.stepNumber);
  const complete = steps.filter((s) => s.status === "complete").length;
  const reviewed = steps.filter((s) => s.status === "reviewed").length;
  const draft = steps.filter((s) => s.status === "draft").length;
  const total = steps.length;
  const historyTimes = (data.workflowHistory ?? [])
    .filter((h) => h.businessId === business.id)
    .map((h) => h.capturedAt)
    .sort();
  return {
    business,
    complete,
    reviewed,
    draft,
    total,
    percentComplete: total ? Math.round((complete / total) * 100) : 0,
    currentStep: steps.find((s) => s.status !== "complete") ?? null,
    lastActivityAt: historyTimes.length > 0 ? historyTimes[historyTimes.length - 1]! : null,
  };
}

export interface ComplianceSummary {
  /** Businesses with every step complete. */
  fullyComplete: number;
  /** Businesses with at least one step past draft and at least
   * one step not complete. */
  inProgress: number;
  /** Businesses with every step still draft. */
  notStarted: number;
  /** Complete steps across all businesses, as a percentage. */
  overallPercent: number;
}

export function complianceSummary(rows: BusinessCompliance[]): ComplianceSummary {
  const completeSteps = rows.reduce((n, r) => n + r.complete, 0);
  const totalSteps = rows.reduce((n, r) => n + r.total, 0);
  return {
    fullyComplete: rows.filter((r) => r.total > 0 && r.complete === r.total).length,
    inProgress: rows.filter((r) => r.complete < r.total && (r.complete > 0 || r.reviewed > 0)).length,
    notStarted: rows.filter((r) => r.total > 0 && r.complete === 0 && r.reviewed === 0).length,
    overallPercent: totalSteps ? Math.round((completeSteps / totalSteps) * 100) : 0,
  };
}
