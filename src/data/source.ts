// --------------------------------------------------------- source
// The ONLY module that knows where the app data comes from
// (PATTERNS.md pattern (d)). A DataSource hides the origin behind
// one load(); implementations swap without the UI noticing.
//
// SWAP POINT — the .NET MVC portal: when the portal's JSON
// endpoints for this POC exist (businesses / contacts / users /
// workflow steps / periods, reading the same `rvt` schema), set
// VITE_RVT_API to the portal base URL and ApiSource takes over.
// Its fallback is emptyData, NEVER the bundled seed: an
// authenticated API's data must not leak into the public bundle
// path (pattern (d) rule 2). Until then the playground runs on
// LocalSeedSource — the seed is sample data, so bundling it is
// safe by construction.

import { emptyData, isAppData, normalizeAppData, seedData, WORKFLOW_STEP_NAMES, type AppData } from "./app-data";
import type { Business, Contact, Period, User, WorkflowStep } from "../domain/types";

/** The data layer's write side (step 4): every mutation resolves
 * to the FULL updated AppData, so the caller can drop it straight
 * into the one query cache (hooks.ts) and every panel re-renders
 * from the same object it loaded. Implementations validate the
 * workflow's one hard rule here — not just in the UI — so no
 * caller can bypass it: step 1 (needsScheduling) cannot be marked
 * reviewed or complete without a scheduled slot. */
export interface DataSource {
  load(): Promise<AppData>;
  /** Insert or update a business (matched by id). */
  saveBusiness(business: Business): Promise<AppData>;
  /** Add a new small business: the row, its seven workflow steps
   * (all draft), and its two derived review periods. */
  addBusiness(name: string): Promise<AppData>;
  saveContact(contact: Contact): Promise<AppData>;
  addContact(name: string): Promise<AppData>;
  saveUser(user: User): Promise<AppData>;
  savePeriod(period: Period): Promise<AppData>;
  /** Insert or update one workflow step. Throws when the step-1
   * scheduling rule would be violated. */
  saveWorkflowStep(step: WorkflowStep): Promise<AppData>;
}

function cloneData(data: AppData): AppData {
  return JSON.parse(JSON.stringify(data)) as AppData;
}

function assertStepRule(step: WorkflowStep): void {
  if (step.needsScheduling && step.status !== "draft" && !step.scheduledAt) {
    throw new Error(
      `"${step.name}" needs a scheduled time before it can be marked ${step.status}.`,
    );
  }
}

/** Standalone playground source: the in-memory seed, shaped and
 * validated exactly like a fetched payload. Stateful since step
 * 4: it holds the working copy the grids edit, and load() hands
 * out a deep copy so a consumer can never mutate the source's
 * state behind its back. Edits live for the session only — a
 * reload re-seeds, which is the honest POC behavior until the
 * portal endpoints exist. */
export class LocalSeedSource implements DataSource {
  private data: AppData;

  constructor() {
    this.data = isAppData(seedData) ? cloneData(normalizeAppData(seedData)) : cloneData(emptyData);
  }

  async load(): Promise<AppData> {
    return cloneData(this.data);
  }

  private snapshot(): AppData {
    return cloneData(this.data);
  }

  async saveBusiness(business: Business): Promise<AppData> {
    const i = this.data.businesses.findIndex((b) => b.id === business.id);
    if (i >= 0) this.data.businesses[i] = { ...business };
    else this.data.businesses.push({ ...business });
    return this.snapshot();
  }

  async addBusiness(name: string): Promise<AppData> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("A business needs a name.");
    const id = Math.max(0, ...this.data.businesses.map((b) => b.id)) + 1;
    this.data.businesses.push({ id, name: trimmed });
    // The new business gets the full seven-step workflow, all
    // draft — its workflow is individually editable from here.
    let nextStepId = Math.max(0, ...this.data.workflowSteps.map((s) => s.id)) + 1;
    for (let n = 1; n <= WORKFLOW_STEP_NAMES.length; n++) {
      this.data.workflowSteps.push({
        id: nextStepId++,
        businessId: id,
        stepNumber: n,
        name: WORKFLOW_STEP_NAMES[n - 1]!,
        status: "draft",
        scheduledAt: null,
        needsScheduling: n === 1,
      });
    }
    // Derived periods, same shape as the seed's (current pending,
    // next upcoming) until a portal periods endpoint exists.
    let nextPeriodId = Math.max(0, ...(this.data.periods ?? []).map((p) => p.id)) + 1;
    this.data.periods = [
      ...(this.data.periods ?? []),
      { id: nextPeriodId++, businessId: id, label: "December 2026 review", status: "pending", startsOn: "2026-12-01", endsOn: "2026-12-31" },
      { id: nextPeriodId++, businessId: id, label: "January 2027 review", status: "upcoming", startsOn: "2027-01-01", endsOn: "2027-01-31" },
    ];
    return this.snapshot();
  }

  async saveContact(contact: Contact): Promise<AppData> {
    const i = this.data.contacts.findIndex((c) => c.id === contact.id);
    if (i >= 0) this.data.contacts[i] = { ...contact };
    else this.data.contacts.push({ ...contact });
    return this.snapshot();
  }

  async addContact(name: string): Promise<AppData> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("A contact needs a name.");
    const id = Math.max(0, ...this.data.contacts.map((c) => c.id)) + 1;
    this.data.contacts.push({ id, name: trimmed });
    return this.snapshot();
  }

  async saveUser(user: User): Promise<AppData> {
    const i = this.data.users.findIndex((u) => u.id === user.id);
    if (i >= 0) this.data.users[i] = { ...user };
    else this.data.users.push({ ...user });
    return this.snapshot();
  }

  async savePeriod(period: Period): Promise<AppData> {
    const periods = [...(this.data.periods ?? [])];
    const i = periods.findIndex((p) => p.id === period.id);
    if (i >= 0) periods[i] = { ...period };
    else periods.push({ ...period });
    this.data.periods = periods;
    return this.snapshot();
  }

  async saveWorkflowStep(step: WorkflowStep): Promise<AppData> {
    assertStepRule(step);
    const i = this.data.workflowSteps.findIndex((s) => s.id === step.id);
    if (i >= 0) this.data.workflowSteps[i] = { ...step };
    else this.data.workflowSteps.push({ ...step });
    return this.snapshot();
  }
}

/** The portal API source (the swap point above). Fetches the one
 * AppData object from `${baseUrl}/api/rvt/data`; any failure —
 * non-200, network, wrong shape — resolves to emptyData. */
export class ApiSource implements DataSource {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async load(): Promise<AppData> {
    try {
      const res = await fetch(this.baseUrl + "/api/rvt/data", { cache: "no-store" });
      if (!res.ok) return emptyData;
      const data: unknown = await res.json();
      if (!isAppData(data)) return emptyData;
      return normalizeAppData(data);
    } catch {
      return emptyData;
    }
  }

  /** Write-side placeholder contract (step 4): a PUT of the row
   * to `${baseUrl}/api/rvt/<collection>/<id>` (POST to the
   * collection for an add), then a re-load — the portal's answer
   * to "what does the data look like now" is always its own GET.
   * The exact routes are the portal's to confirm, exactly like
   * the load route above; failures surface as a rejected promise
   * so the UI can show its error state instead of pretending a
   * save happened. */
  private async put(collection: string, row: Record<string, unknown>): Promise<AppData> {
    const id = typeof row.id === "number" ? row.id : undefined;
    const isNew = id == null || id <= 0;
    const url = isNew
      ? `${this.baseUrl}/api/rvt/${collection}`
      : `${this.baseUrl}/api/rvt/${collection}/${id}`;
    const res = await fetch(url, {
      method: isNew ? "POST" : "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(row),
    });
    if (!res.ok) throw new Error(`Save failed (${res.status}) — the portal did not accept the change.`);
    return this.load();
  }

  async saveBusiness(business: Business): Promise<AppData> {
    return this.put("businesses", { ...business });
  }

  async addBusiness(name: string): Promise<AppData> {
    return this.put("businesses", { name });
  }

  async saveContact(contact: Contact): Promise<AppData> {
    return this.put("contacts", { ...contact });
  }

  async addContact(name: string): Promise<AppData> {
    return this.put("contacts", { name });
  }

  async saveUser(user: User): Promise<AppData> {
    return this.put("users", { ...user });
  }

  async savePeriod(period: Period): Promise<AppData> {
    return this.put("periods", { ...period });
  }

  async saveWorkflowStep(step: WorkflowStep): Promise<AppData> {
    assertStepRule(step);
    return this.put("workflow-steps", { ...step });
  }
}

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
const apiBase = env?.VITE_RVT_API;

export const dataSource: DataSource = apiBase ? new ApiSource(apiBase) : new LocalSeedSource();

/** Poll the source; call back only when the data actually changed
 * (cheap JSON-stringify diff) — the non-Query fallback for hosts
 * that want the pattern-(d) watcher. Returns the stop function.
 * (The app itself reads through TanStack Query; see hooks.ts.) */
export function watchData(onChange: (d: AppData) => void, intervalMs = 30000): () => void {
  let last = "";
  let stopped = false;
  const tick = async () => {
    const d = await dataSource.load();
    const key = JSON.stringify(d);
    if (!stopped && key !== last) {
      last = key;
      onChange(d);
    }
  };
  void tick();
  const id = setInterval(tick, intervalMs);
  return () => {
    stopped = true;
    clearInterval(id);
  };
}
