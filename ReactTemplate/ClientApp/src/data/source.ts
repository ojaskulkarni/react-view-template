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
import { MemoryAttachmentStorage, type AttachmentStorage } from "./storage";
import type { Attachment, Business, Contact, Message, Period, User, WorkflowStep } from "../domain/types";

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
  /** Attach a file to one workflow step of one business: store
   * the bytes behind the storage adapter, then add the metadata
   * row. Resolves to the full updated AppData, like every
   * mutation. Throws when the file fails validation (see
   * assertAttachmentFile). */
  addAttachment(input: AddAttachmentInput, file: File): Promise<AppData>;
  /** Remove one attachment: its metadata row and its bytes. */
  removeAttachment(id: number): Promise<AppData>;
  /** Read one attachment's bytes back for download. NOT a
   * mutation — resolves to the stored Blob, or null when no
   * bytes are held for the id. Bytes never travel inside
   * AppData; this side channel is the only way they move. */
  attachmentContent(id: number): Promise<Blob | null>;
  /** "Send" a message: store it as a sent message in the
   * business's history. In the demo nothing leaves the app; in
   * a host integration this is the call the host's mail
   * endpoint backs (INTEGRATION.md §4.5). */
  sendMessage(input: SendMessageInput): Promise<AppData>;
  /** Insert or update one message (matched by id) — the
   * read/unread toggle rides on this. */
  saveMessage(message: Message): Promise<AppData>;
}

/** What a compose/send supplies; direction, read, the id, and
 * the timestamp are set by the source, not the composer. */
export interface SendMessageInput {
  businessId: number;
  contactId?: number;
  from: string;
  to: string;
  subject: string;
  body: string;
}

/** What an upload call supplies besides the file itself; the
 * remaining Attachment fields (name, type, size, timestamp, id)
 * are read from the file and the clock at upload time. */
export interface AddAttachmentInput {
  businessId: number;
  stepNumber: number;
  /** Display name from the uploader's claims. */
  uploadedBy: string;
}

/** The demo upload ceiling: 10 MB per file. It keeps an
 * in-memory demo honest (a stray huge file cannot wedge the
 * tab) and gives the portal contract a client-side refusal to
 * mirror server-side (INTEGRATION.md §4.2). */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

function assertAttachmentFile(file: File): void {
  if (!file || !file.name) throw new Error("Choose a file to upload.");
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(
      `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB — the upload limit is ${MAX_ATTACHMENT_BYTES / (1024 * 1024)} MB per file.`,
    );
  }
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
  private readonly storage: AttachmentStorage;

  /** The storage adapter is injectable so a host embedding the
   * local source can back attachment bytes its own way; the
   * demo default is the in-memory store (storage.ts). */
  constructor(storage: AttachmentStorage = new MemoryAttachmentStorage()) {
    this.storage = storage;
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

  async addAttachment(input: AddAttachmentInput, file: File): Promise<AppData> {
    assertAttachmentFile(file);
    if (!this.data.businesses.some((b) => b.id === input.businessId)) {
      throw new Error("That business is no longer in the data — the file was not uploaded.");
    }
    if (input.stepNumber < 1 || input.stepNumber > WORKFLOW_STEP_NAMES.length) {
      throw new Error(`Step ${input.stepNumber} is not one of the ${WORKFLOW_STEP_NAMES.length} workflow steps.`);
    }
    const attachments = this.data.attachments ?? [];
    const id = Math.max(0, ...attachments.map((a) => a.id)) + 1;
    // Bytes first, row second: a listed attachment must always
    // have its bytes behind the adapter.
    await this.storage.put(id, file);
    const row: Attachment = {
      id,
      businessId: input.businessId,
      stepNumber: input.stepNumber,
      fileName: file.name,
      contentType: file.type || "application/octet-stream",
      sizeBytes: file.size,
      uploadedBy: input.uploadedBy,
      uploadedAt: new Date().toISOString(),
    };
    this.data.attachments = [...attachments, row];
    return this.snapshot();
  }

  async removeAttachment(id: number): Promise<AppData> {
    this.data.attachments = (this.data.attachments ?? []).filter((a) => a.id !== id);
    await this.storage.remove(id);
    return this.snapshot();
  }

  async attachmentContent(id: number): Promise<Blob | null> {
    return this.storage.get(id);
  }

  async sendMessage(input: SendMessageInput): Promise<AppData> {
    if (!this.data.businesses.some((b) => b.id === input.businessId)) {
      throw new Error("That business is no longer in the data — the message was not sent.");
    }
    if (!input.to.trim()) throw new Error("A message needs a recipient.");
    if (!input.subject.trim()) throw new Error("A message needs a subject.");
    const messages = this.data.messages ?? [];
    const id = Math.max(0, ...messages.map((m) => m.id)) + 1;
    const row: Message = {
      id,
      businessId: input.businessId,
      ...(input.contactId != null ? { contactId: input.contactId } : {}),
      direction: "sent",
      from: input.from,
      to: input.to.trim(),
      subject: input.subject.trim(),
      body: input.body,
      read: true,
      at: new Date().toISOString(),
    };
    this.data.messages = [...messages, row];
    return this.snapshot();
  }

  async saveMessage(message: Message): Promise<AppData> {
    const messages = [...(this.data.messages ?? [])];
    const i = messages.findIndex((m) => m.id === message.id);
    if (i >= 0) messages[i] = { ...message };
    else messages.push({ ...message });
    this.data.messages = messages;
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

  /** Attachments against the portal (INTEGRATION.md §4.2): the
   * add is ONE multipart POST — the file part plus the metadata
   * fields — because the bytes and the row are created together
   * and the server assigns the id; the client then re-loads, as
   * with every mutation. The remove is the contract's one
   * DELETE. Bytes come back only from the content route, never
   * inside AppData. */
  async addAttachment(input: AddAttachmentInput, file: File): Promise<AppData> {
    assertAttachmentFile(file);
    const form = new FormData();
    form.append("businessId", String(input.businessId));
    form.append("stepNumber", String(input.stepNumber));
    form.append("uploadedBy", input.uploadedBy);
    form.append("file", file);
    const res = await fetch(`${this.baseUrl}/api/rvt/attachments`, { method: "POST", body: form });
    if (!res.ok) throw new Error(`Upload failed (${res.status}) — the portal did not accept the file.`);
    return this.load();
  }

  async removeAttachment(id: number): Promise<AppData> {
    const res = await fetch(`${this.baseUrl}/api/rvt/attachments/${id}`, { method: "DELETE" });
    if (!res.ok) throw new Error(`Remove failed (${res.status}) — the portal did not remove the file.`);
    return this.load();
  }

  async attachmentContent(id: number): Promise<Blob | null> {
    try {
      const res = await fetch(`${this.baseUrl}/api/rvt/attachments/${id}/content`, { cache: "no-store" });
      return res.ok ? await res.blob() : null;
    } catch {
      return null;
    }
  }

  /** Sending against the portal: a POST of the compose fields to
   * the messages collection; the host's endpoint is what
   * actually sends the mail (its SMTP configuration, its
   * credentials — INTEGRATION.md §4.5) and stores the sent row
   * the follow-up GET returns. */
  async sendMessage(input: SendMessageInput): Promise<AppData> {
    return this.put("messages", { ...input });
  }

  async saveMessage(message: Message): Promise<AppData> {
    return this.put("messages", { ...message });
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
