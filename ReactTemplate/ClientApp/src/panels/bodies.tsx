// ---------------------------------------------------------- bodies
// The real POC panel bodies (step 4), replacing step 3's
// placeholders. ViewPanel.tsx dispatches here by panelId (hosted
// views) and by kind (record panels). Everything the SPEC's Dec
// 19, 2026 evening list asks for lands in this file:
//
//   - Editable grids (PATTERNS.md (a): edit → in-place fields →
//     save/cancel) for businesses, contacts, periods, users, and
//     the per-business workflow — admin only; a read-only role
//     sees the same panels with NO edit controls at all
//     (user-friendliness item 3: hidden, not disabled).
//   - The workflow shown PER BUSINESS, with a business selector.
//   - Linking: period rows, business names, and contact names
//     open the linked panel/record (openers.ts); links work for
//     every role — read-only blocks editing, not navigation.
//   - Status at a glance ("4 of 7 steps reviewed" + a progress
//     bar + text status labels, never color alone), and loading /
//     empty / error states on every list — never a blank panel
//     (user-friendliness items 1–2).
//   - A visible "Saved" confirmation after each save, and the
//     unsaved-edit guard: while a row edit is open the panel is
//     registered dirty (facade.ts) and the binding's close path
//     asks before discarding it (item 4).
//
// Data flows one way: reads through the hooks in data/hooks.ts,
// writes through its mutation hooks into the DataSource — panels
// never touch the source directly.

import { Fragment, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import type {
  Attachment,
  Business,
  Contact,
  Message,
  Period,
  PeriodStatus,
  User,
  UserRole,
  WorkflowStep,
  WorkflowStepStatus,
} from "../domain/types";
import type { ViewPanelDescriptor } from "./engine";
import {
  useAddAttachment,
  useAddBusiness,
  useAddContact,
  useAppData,
  useAttachments,
  useBusinesses,
  useContacts,
  useDownloadAttachment,
  useMessages,
  usePeriods,
  useRemoveAttachment,
  useSaveBusiness,
  useSaveContact,
  useSaveMessage,
  useSavePeriod,
  useSaveUser,
  useSaveWorkflowStep,
  useSendMessage,
  useUsers,
  useWorkflowSteps,
} from "../data/hooks";
import {
  businessCompliance,
  complianceSummary,
  directoryEntries,
  emptyData,
  searchDirectory,
  WORKFLOW_STEP_NAMES,
} from "../data/app-data";
import { canEdit } from "../auth/claims";
import { selectClaims } from "../store/authSlice";
import {
  communicationBusinessSelected,
  selectCommunicationBusinessId,
  selectRecentSearches,
  selectWorkflowBusinessId,
  searchRemembered,
  workflowBusinessSelected,
  recentSearchesCleared,
} from "../store/uiSlice";
import { useAppDispatch, useAppSelector } from "../store/store";
import { setPanelDirty } from "./facade";
import {
  focusPanel,
  openBusinessRecord,
  openCommunicationForBusiness,
  openContactRecord,
  openWorkflowForBusiness,
} from "./openers";

export interface BodyProps {
  descriptor: ViewPanelDescriptor;
  panelId: string;
}

// ------------------------------------------------------------ shared

/** The one edit gate every body asks: only an admin's claims
 * carry edit rights (claims.ts canEdit). Signed-out and regular
 * are read-only views of the same panels. */
function useCanEdit(): boolean {
  const claims = useAppSelector(selectClaims);
  return canEdit(claims);
}

/** Register this panel as holding unsaved edits while `dirty`
 * holds; the binding's close path consults the registry. */
function useDirtyGuard(panelId: string, dirty: boolean): void {
  useEffect(() => {
    setPanelDirty(panelId, dirty);
    return () => setPanelDirty(panelId, false);
  }, [panelId, dirty]);
}

/** The "Saved" flash (user-friendliness item 4): flash() stamps
 * the time; SavedNote shows the confirmation briefly. */
function useSavedFlash(): { savedAt: number; flash: () => void } {
  const [savedAt, setSavedAt] = useState(0);
  return { savedAt, flash: () => setSavedAt(Date.now()) };
}

function SavedNote({ savedAt }: { savedAt: number }): ReactElement | null {
  const [dismissedAt, setDismissedAt] = useState(0);
  useEffect(() => {
    if (!savedAt) return;
    const t = setTimeout(() => setDismissedAt(savedAt), 2500);
    return () => clearTimeout(t);
  }, [savedAt]);
  return savedAt > 0 && dismissedAt !== savedAt ? (
    <span className="saved-note" role="status">
      Saved ✓
    </span>
  ) : null;
}

/** Loading / error / empty for a list (user-friendliness item 2):
 * a list is never a blank panel. Children render only in the
 * success-with-rows state. */
function ListState(props: {
  isLoading: boolean;
  isError: boolean;
  isEmpty: boolean;
  emptyText: string;
  onRetry: () => void;
  children?: ReactNode;
}): ReactElement {
  if (props.isLoading) {
    return (
      <p className="sub" role="status">
        Loading…
      </p>
    );
  }
  if (props.isError) {
    return (
      <div className="alert alert-danger" role="alert">
        <p>This list could not be loaded.</p>
        <button type="button" className="btn btn-sm btn-outline-danger" onClick={props.onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (props.isEmpty) return <p className="sub">{props.emptyText}</p>;
  return <>{props.children}</>;
}

function FilterBox(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}): ReactElement {
  return (
    <div className="filter-box">
      <label>
        {props.label}{" "}
        <input
          type="search"
          className="form-control form-control-sm"
          value={props.value}
          placeholder="Type to filter"
          onChange={(e) => props.onChange(e.target.value)}
        />
      </label>
    </div>
  );
}

/** A name rendered as a link to its record — a real button, so it
 * is keyboard-reachable and works for every role. */
function NameLink(props: { label: string; onOpen: () => void }): ReactElement {
  return (
    <button type="button" className="link-btn" onClick={props.onOpen}>
      {props.label}
    </button>
  );
}

function StepStatusBadge({ status }: { status: WorkflowStepStatus }): ReactElement {
  const cls =
    status === "complete" ? "badge text-bg-success" : status === "reviewed" ? "badge text-bg-warning" : "badge text-bg-secondary";
  return <span className={cls}>{status}</span>;
}

function PeriodStatusBadge({ status }: { status: PeriodStatus }): ReactElement {
  const cls = status === "complete" ? "badge text-bg-success" : status === "pending" ? "badge text-bg-secondary" : "badge text-bg-warning";
  return <span className={cls}>{status}</span>;
}

/** Status at a glance (user-friendliness item 1): the count as
 * TEXT ("4 of 7 steps reviewed") plus a progress bar — the bar
 * never carries the information alone. "Reviewed" counts every
 * step that has left draft (reviewed or complete). */
export function WorkflowProgress({ steps }: { steps: WorkflowStep[] }): ReactElement {
  const done = steps.filter((s) => s.status !== "draft").length;
  const total = steps.length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <span className="progress-wrap">
      <span
        className="progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-label={`${done} of ${total} steps reviewed`}
        style={{ width: 90 }}
      >
        <span className="progress-bar" style={{ width: `${pct}%` }} />
      </span>
      <span>
        {done} of {total} steps reviewed
      </span>
    </span>
  );
}

// ------------------------------------------------------ date helpers

function friendlyDateTime(iso: string | null | undefined): string {
  if (!iso) return "Not scheduled";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function friendlyDate(dateOnly: string | undefined): string {
  if (!dateOnly) return "—";
  const d = new Date(`${dateOnly}T12:00:00`);
  if (Number.isNaN(d.getTime())) return dateOnly;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** ISO timestamp → the value a datetime-local input wants (local
 * wall time, minute precision). */
function toLocalInputValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInputValue(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "The save did not go through.";
}

// ------------------------------------------------------------ periods

export function PeriodsBody(props: BodyProps): ReactElement {
  const dispatch = useAppDispatch();
  const editable = useCanEdit();
  const periodsQ = usePeriods();
  const businessesQ = useBusinesses();
  const savePeriod = useSavePeriod();
  const { savedAt, flash } = useSavedFlash();
  const [filter, setFilter] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ label: string; status: PeriodStatus; startsOn: string; endsOn: string }>({
    label: "",
    status: "pending",
    startsOn: "",
    endsOn: "",
  });
  useDirtyGuard(props.panelId, editingId != null);

  const businesses = businessesQ.data ?? [];
  const nameOf = (id: number) => businesses.find((b) => b.id === id)?.name ?? `Business #${id}`;
  const needle = filter.trim().toLowerCase();
  const rows = (periodsQ.data ?? []).filter(
    (p) =>
      !needle ||
      p.label.toLowerCase().includes(needle) ||
      p.status.includes(needle) ||
      nameOf(p.businessId).toLowerCase().includes(needle),
  );
  const isLoading = periodsQ.isLoading || businessesQ.isLoading;
  const isError = periodsQ.isError || businessesQ.isError;

  const beginEdit = (p: Period) => {
    setDraft({ label: p.label, status: p.status, startsOn: p.startsOn ?? "", endsOn: p.endsOn ?? "" });
    setSaveError(null);
    setEditingId(p.id);
  };

  const commitEdit = async (p: Period) => {
    try {
      await savePeriod.mutateAsync({
        ...p,
        label: draft.label.trim() || p.label,
        status: draft.status,
        startsOn: draft.startsOn || undefined,
        endsOn: draft.endsOn || undefined,
      });
      setEditingId(null);
      flash();
    } catch (e) {
      setSaveError(errorText(e));
    }
  };

  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">Review periods</div>
      <p className="sub" style={{ marginTop: 10 }}>
        Pending and upcoming review periods. Click a period to open that business&rsquo;s workflow for the period.
        <SavedNote savedAt={savedAt} />
      </p>
      <FilterBox label="Filter periods" value={filter} onChange={setFilter} />
      {saveError && <p className="save-error">{saveError}</p>}
      <ListState
        isLoading={isLoading}
        isError={isError}
        isEmpty={rows.length === 0}
        emptyText={needle ? `No periods match "${filter}".` : "No review periods yet."}
        onRetry={() => {
          void periodsQ.refetch();
          void businessesQ.refetch();
        }}
      >
        <table className="table table-striped table-hover table-sm align-middle">
          <thead>
            <tr>
              <th>Period</th>
              <th>Business</th>
              <th>Status</th>
              <th>Starts</th>
              <th>Ends</th>
              {editable && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) =>
              editingId === p.id ? (
                <tr key={p.id}>
                  <td>
                    <input
                      className="form-control form-control-sm"
                      value={draft.label}
                      onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
                    />
                  </td>
                  <td>{nameOf(p.businessId)}</td>
                  <td>
                    <select
                      className="form-select form-select-sm"
                      value={draft.status}
                      onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value as PeriodStatus }))}
                    >
                      <option value="pending">pending</option>
                      <option value="upcoming">upcoming</option>
                      <option value="complete">complete</option>
                    </select>
                  </td>
                  <td>
                    <input
                      type="date"
                      className="form-control form-control-sm"
                      value={draft.startsOn}
                      onChange={(e) => setDraft((d) => ({ ...d, startsOn: e.target.value }))}
                    />
                  </td>
                  <td>
                    <input
                      type="date"
                      className="form-control form-control-sm"
                      value={draft.endsOn}
                      onChange={(e) => setDraft((d) => ({ ...d, endsOn: e.target.value }))}
                    />
                  </td>
                  <td className="row-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void commitEdit(p)}>
                      Save
                    </button>
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setEditingId(null)}>
                      Cancel
                    </button>
                  </td>
                </tr>
              ) : (
                <tr
                  key={p.id}
                  className="row-clickable"
                  onClick={() => openWorkflowForBusiness(dispatch, p.businessId)}
                  title={`Open the workflow for ${nameOf(p.businessId)}`}
                >
                  <td>{p.label}</td>
                  <td>{nameOf(p.businessId)}</td>
                  <td>
                    <PeriodStatusBadge status={p.status} />
                  </td>
                  <td>{friendlyDate(p.startsOn)}</td>
                  <td>{friendlyDate(p.endsOn)}</td>
                  {editable && (
                    <td className="row-actions">
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          beginEdit(p);
                        }}
                      >
                        Edit
                      </button>
                    </td>
                  )}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </ListState>
    </section>
  );
}

// -------------------------------------------------- step attachments

/** The workflow step that carries file uploads (SPEC: step 3,
 * "Upload the documents"). The attachments collection itself is
 * step-agnostic — the Document Library panel lists every step's
 * files — but this step's row is where uploads happen. */
export const UPLOAD_STEP_NUMBER = 3;

function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size < 0) return "—";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/** The files attached to one step of one business, rendered
 * under the step's row in the workflow table. Reads and writes
 * go through the hooks like every other body: metadata from the
 * one AppData object, bytes through the source's byte channel —
 * so this list and the Document Library panel (the same
 * collection, unfiltered) can never disagree. Admin gets the
 * upload controls (file picker + drag-and-drop) and Remove; a
 * read-only role sees the same list with Download only
 * (user-friendliness item 3: hidden, not disabled). */
function StepAttachments(props: {
  businessId: number;
  stepNumber: number;
  editable: boolean;
  onSaved: () => void;
}): ReactElement {
  const claims = useAppSelector(selectClaims);
  const attachmentsQ = useAttachments(props.businessId, props.stepNumber);
  const addAttachment = useAddAttachment();
  const removeAttachment = useRemoveAttachment();
  const downloadAttachment = useDownloadAttachment();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rows = [...(attachmentsQ.data ?? [])].sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt));

  const uploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      // Sequential on purpose: each mutation resolves to the
      // full AppData and replaces the one cache entry; parallel
      // uploads would race their own snapshots.
      for (const file of list) {
        await addAttachment.mutateAsync({
          input: {
            businessId: props.businessId,
            stepNumber: props.stepNumber,
            uploadedBy: claims?.name ?? "Unknown user",
          },
          file,
        });
      }
      props.onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (a: Attachment) => {
    setError(null);
    try {
      await removeAttachment.mutateAsync(a.id);
      props.onSaved();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const download = async (a: Attachment) => {
    setError(null);
    const ok = await downloadAttachment(a);
    if (!ok) setError(`"${a.fileName}" could not be downloaded — its contents are not available.`);
  };

  return (
    <div
      className={dragOver ? "step-attachments drag-over" : "step-attachments"}
      onDragOver={(e) => {
        if (!props.editable) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        if (!props.editable) return;
        e.preventDefault();
        setDragOver(false);
        void uploadFiles(e.dataTransfer.files);
      }}
    >
      <div className="attachments-head">
        <strong>Documents</strong>
        {props.editable && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="d-none"
              onChange={(e) => {
                if (e.target.files) void uploadFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              {busy ? "Uploading…" : "Upload files"}
            </button>
            <span className="sub">or drop files here</span>
          </>
        )}
      </div>
      {error && <p className="save-error">{error}</p>}
      {rows.length === 0 ? (
        <p className="sub">No documents uploaded yet.</p>
      ) : (
        <table className="table table-sm align-middle attachments-table">
          <thead>
            <tr>
              <th>File</th>
              <th>Size</th>
              <th>Type</th>
              <th>Uploaded by</th>
              <th>Uploaded at</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td>{a.fileName}</td>
                <td>{formatBytes(a.sizeBytes)}</td>
                <td>{a.contentType}</td>
                <td>{a.uploadedBy}</td>
                <td>{friendlyDateTime(a.uploadedAt)}</td>
                <td className="row-actions">
                  <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => void download(a)}>
                    Download
                  </button>
                  {props.editable && (
                    <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => void remove(a)}>
                      Remove
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ----------------------------------------------------------- workflow

export function WorkflowBody(props: BodyProps): ReactElement {
  const dispatch = useAppDispatch();
  const editable = useCanEdit();
  const businessesQ = useBusinesses();
  const selectedId = useAppSelector(selectWorkflowBusinessId);
  const saveStep = useSaveWorkflowStep();
  const { savedAt, flash } = useSavedFlash();
  const [filter, setFilter] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ status: WorkflowStepStatus; scheduledAt: string }>({
    status: "draft",
    scheduledAt: "",
  });
  useDirtyGuard(props.panelId, editingId != null);

  const businesses = businessesQ.data ?? [];
  // The selected business, or the first one until a selection
  // exists (a period click or the selector sets it).
  const businessId =
    selectedId != null && businesses.some((b) => b.id === selectedId) ? selectedId : businesses[0]?.id;
  const stepsQ = useWorkflowSteps(businessId);
  // Every business's steps, for the overview list at the top of
  // the panel (step 5): one bullet per business, click to select.
  const allStepsQ = useWorkflowSteps();
  const stepsForBusiness = (id: number) => (allStepsQ.data ?? []).filter((s) => s.businessId === id);
  const steps = [...(stepsQ.data ?? [])].sort((a, b) => a.stepNumber - b.stepNumber);
  const needle = filter.trim().toLowerCase();
  const visibleSteps = steps.filter((s) => !needle || s.name.toLowerCase().includes(needle));
  const isLoading = businessesQ.isLoading || stepsQ.isLoading;
  const isError = businessesQ.isError || stepsQ.isError;

  const beginEdit = (s: WorkflowStep) => {
    setDraft({ status: s.status, scheduledAt: toLocalInputValue(s.scheduledAt) });
    setSaveError(null);
    setEditingId(s.id);
  };

  const commitEdit = async (s: WorkflowStep) => {
    try {
      await saveStep.mutateAsync({
        ...s,
        status: draft.status,
        scheduledAt: s.needsScheduling ? fromLocalInputValue(draft.scheduledAt) : s.scheduledAt,
      });
      setEditingId(null);
      flash();
    } catch (e) {
      // The data layer enforces the step-1 scheduling rule; its
      // message is the honest one to show.
      setSaveError(errorText(e));
    }
  };

  const approve = async (s: WorkflowStep) => {
    try {
      await saveStep.mutateAsync({ ...s, status: "complete" });
      flash();
    } catch (e) {
      setSaveError(errorText(e));
    }
  };

  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">Review workflow</div>
      <ul className="workflow-overview">
        {businesses.map((b) => (
          <li key={b.id} className={b.id === businessId ? "fw-bold" : undefined}>
            <button
              type="button"
              className="link-btn"
              aria-pressed={b.id === businessId}
              onClick={() => {
                setEditingId(null);
                dispatch(workflowBusinessSelected(b.id));
              }}
            >
              {b.name}
            </button>{" "}
            <WorkflowProgress steps={stepsForBusiness(b.id)} />
          </li>
        ))}
      </ul>
      <div className="workflow-head">
        <label>
          Small business{" "}
          <select
            className="form-select form-select-sm w-auto d-inline-block"
            value={businessId ?? ""}
            onChange={(e) => {
              setEditingId(null);
              dispatch(workflowBusinessSelected(Number(e.target.value)));
            }}
          >
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <WorkflowProgress steps={steps} />
        <span className="spacer" />
        <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => focusPanel("view-periods")}>
          ← Back to Periods
        </button>
        <SavedNote savedAt={savedAt} />
      </div>
      <p className="sub">
        The seven steps for the selected business, each Draft, Reviewed, or Complete. Step 1 needs a scheduled time
        before it can be marked reviewed.
        {editable ? "" : " Read-only: sign in as the admin to edit."}
      </p>
      <FilterBox label="Filter steps" value={filter} onChange={setFilter} />
      {saveError && <p className="save-error">{saveError}</p>}
      <ListState
        isLoading={isLoading}
        isError={isError}
        isEmpty={visibleSteps.length === 0}
        emptyText={needle ? `No steps match "${filter}".` : "No workflow steps for this business yet."}
        onRetry={() => {
          void businessesQ.refetch();
          void stepsQ.refetch();
        }}
      >
        <table className="table table-striped table-hover table-sm align-middle">
          <thead>
            <tr>
              <th className="num">Step</th>
              <th>Step name</th>
              <th>Status</th>
              <th>Scheduled</th>
              {editable && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {visibleSteps.map((s) => (
              <Fragment key={s.id}>
                {editingId === s.id ? (
                <tr key={s.id}>
                  <td className="num">{s.stepNumber}</td>
                  <td>{s.name}</td>
                  <td>
                    <select
                      className="form-select form-select-sm"
                      value={draft.status}
                      onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value as WorkflowStepStatus }))}
                    >
                      <option value="draft">draft</option>
                      <option value="reviewed" disabled={!!s.needsScheduling && !draft.scheduledAt}>
                        reviewed
                      </option>
                      <option value="complete" disabled={!!s.needsScheduling && !draft.scheduledAt}>
                        complete
                      </option>
                    </select>
                    {!!s.needsScheduling && !draft.scheduledAt && (
                      <div className="sub">Schedule this step first — it cannot be reviewed unscheduled.</div>
                    )}
                  </td>
                  <td>
                    {s.needsScheduling ? (
                      <input
                        type="datetime-local"
                        className="form-control form-control-sm"
                        value={draft.scheduledAt}
                        onChange={(e) => setDraft((d) => ({ ...d, scheduledAt: e.target.value }))}
                      />
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="row-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void commitEdit(s)}>
                      Save
                    </button>
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setEditingId(null)}>
                      Cancel
                    </button>
                  </td>
                </tr>
              ) : (
                <tr key={s.id}>
                  <td className="num">{s.stepNumber}</td>
                  <td>{s.name}</td>
                  <td>
                    <StepStatusBadge status={s.status} />
                  </td>
                  <td>{s.needsScheduling ? friendlyDateTime(s.scheduledAt) : "—"}</td>
                  {editable && (
                    <td className="row-actions">
                      <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => beginEdit(s)}>
                        Edit
                      </button>
                      {s.stepNumber === 7 && s.status !== "complete" && (
                        <button type="button" className="btn btn-success btn-sm" onClick={() => void approve(s)}>
                          Approve
                        </button>
                      )}
                    </td>
                  )}
                </tr>
                )}
                {s.stepNumber === UPLOAD_STEP_NUMBER && businessId != null && (
                  <tr className="attachment-row">
                    <td colSpan={editable ? 5 : 4}>
                      <StepAttachments
                        businessId={businessId}
                        stepNumber={s.stepNumber}
                        editable={editable}
                        onSaved={flash}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </ListState>
    </section>
  );
}

// ---------------------------------------------------- document library

/** Every uploaded file across every business — the SAME
 * attachments collection the workflow step-3 list reads, here
 * unfiltered by business, so the two views can never disagree:
 * a file uploaded or removed in either place is the same row
 * in both. In the MVC host the bytes live in the host's shared
 * folder behind its controller (INTEGRATION.md §4.4); this
 * panel only ever sees metadata plus the download channel.
 * Admin can also remove a file from here; a read-only role
 * views and downloads only. */
export function DocumentLibraryBody(): ReactElement {
  const editable = useCanEdit();
  const attachmentsQ = useAttachments();
  const dataQ = useAppData();
  const removeAttachment = useRemoveAttachment();
  const downloadAttachment = useDownloadAttachment();
  const { savedAt, flash } = useSavedFlash();
  const [filter, setFilter] = useState("");
  const [error, setError] = useState<string | null>(null);

  const businesses = dataQ.data?.businesses ?? [];
  const businessOf = (id: number) => businesses.find((b) => b.id === id);
  const stepNameOf = (a: Attachment): string =>
    (dataQ.data?.workflowSteps ?? []).find((s) => s.businessId === a.businessId && s.stepNumber === a.stepNumber)
      ?.name ??
    WORKFLOW_STEP_NAMES[a.stepNumber - 1] ??
    `Step ${a.stepNumber}`;
  const needle = filter.trim().toLowerCase();
  const rows = [...(attachmentsQ.data ?? [])]
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
    .filter(
      (a) =>
        !needle ||
        a.fileName.toLowerCase().includes(needle) ||
        a.contentType.toLowerCase().includes(needle) ||
        a.uploadedBy.toLowerCase().includes(needle) ||
        stepNameOf(a).toLowerCase().includes(needle) ||
        (businessOf(a.businessId)?.name.toLowerCase().includes(needle) ?? false),
    );
  const isLoading = attachmentsQ.isLoading || dataQ.isLoading;
  const isError = attachmentsQ.isError || dataQ.isError;

  const remove = async (a: Attachment) => {
    setError(null);
    try {
      await removeAttachment.mutateAsync(a.id);
      flash();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const download = async (a: Attachment) => {
    setError(null);
    const ok = await downloadAttachment(a);
    if (!ok) setError(`"${a.fileName}" could not be downloaded — its contents are not available.`);
  };

  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">Document library</div>
      <p className="sub" style={{ marginTop: 10 }}>
        Every document uploaded to a business&rsquo;s workflow, across all businesses. A business&rsquo;s name opens
        its record.
        <SavedNote savedAt={savedAt} />
      </p>
      <FilterBox label="Filter documents" value={filter} onChange={setFilter} />
      {error && <p className="save-error">{error}</p>}
      <ListState
        isLoading={isLoading}
        isError={isError}
        isEmpty={rows.length === 0}
        emptyText={needle ? `No documents match "${filter}".` : "No documents uploaded yet."}
        onRetry={() => {
          void attachmentsQ.refetch();
          void dataQ.refetch();
        }}
      >
        <table className="table table-striped table-hover table-sm align-middle">
          <thead>
            <tr>
              <th>File</th>
              <th>Business</th>
              <th>Step</th>
              <th>Size</th>
              <th>Type</th>
              <th>Uploaded by</th>
              <th>Uploaded at</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => {
              const business = businessOf(a.businessId);
              return (
                <tr key={a.id}>
                  <td>{a.fileName}</td>
                  <td>
                    {business ? (
                      <NameLink label={business.name} onOpen={() => openBusinessRecord(business)} />
                    ) : (
                      `Business #${a.businessId}`
                    )}
                  </td>
                  <td>
                    {a.stepNumber} — {stepNameOf(a)}
                  </td>
                  <td>{formatBytes(a.sizeBytes)}</td>
                  <td>{a.contentType}</td>
                  <td>{a.uploadedBy}</td>
                  <td>{friendlyDateTime(a.uploadedAt)}</td>
                  <td className="row-actions">
                    <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => void download(a)}>
                      Download
                    </button>
                    {editable && (
                      <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => void remove(a)}>
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </ListState>
    </section>
  );
}

// ------------------------------------------------------- communication

type MailFolder = "inbox" | "sent";

/** The mail panel: folder column (Inbox / Sent), message list,
 * reading pane — the familiar three parts. Messages live in the
 * one AppData object like everything else; the panel's business
 * filter is ui-slice state so a business record can land the
 * user here already filtered to that business's history.
 * Admin composes and "sends" (the demo stores the message as
 * sent — no real mail leaves the app; the host wires real mail
 * per INTEGRATION.md §4.5) and toggles read/unread; a read-only
 * role reads with no compose/send controls at all. */
export function CommunicationBody(props: BodyProps): ReactElement {
  const dispatch = useAppDispatch();
  const editable = useCanEdit();
  const claims = useAppSelector(selectClaims);
  const messagesQ = useMessages();
  const dataQ = useAppData();
  const sendMessage = useSendMessage();
  const saveMessage = useSaveMessage();
  const businessFilter = useAppSelector(selectCommunicationBusinessId);
  const [folder, setFolder] = useState<MailFolder>("inbox");
  const [filter, setFilter] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [composing, setComposing] = useState(false);
  const [compose, setCompose] = useState({ businessId: 0, contactId: "", to: "", subject: "", body: "" });
  const [error, setError] = useState<string | null>(null);
  useDirtyGuard(props.panelId, composing && (compose.to !== "" || compose.subject !== "" || compose.body !== ""));

  const businesses = dataQ.data?.businesses ?? [];
  const contacts = dataQ.data?.contacts ?? [];
  const links = dataQ.data?.businessContacts ?? [];
  const businessOf = (id: number) => businesses.find((b) => b.id === id);
  const contactOf = (id: number | undefined) => (id == null ? undefined : contacts.find((c) => c.id === id));
  const all = messagesQ.data ?? [];
  const inBusiness = businessFilter == null ? all : all.filter((m) => m.businessId === businessFilter);
  const unreadCount = inBusiness.filter((m) => m.direction === "received" && !m.read).length;
  const needle = filter.trim().toLowerCase();
  const list = inBusiness
    .filter((m) => (folder === "inbox" ? m.direction === "received" : m.direction === "sent"))
    .filter(
      (m) =>
        !needle ||
        m.subject.toLowerCase().includes(needle) ||
        m.from.toLowerCase().includes(needle) ||
        m.to.toLowerCase().includes(needle) ||
        (businessOf(m.businessId)?.name.toLowerCase().includes(needle) ?? false),
    )
    .sort((a, b) => b.at.localeCompare(a.at));
  const selected = all.find((m) => m.id === selectedId) ?? null;
  const composeBusinessId = compose.businessId || businessFilter || businesses[0]?.id || 0;
  const composeContacts = contacts.filter((c) =>
    links.some((l) => l.businessId === composeBusinessId && l.contactId === c.id),
  );

  const openMessage = (m: Message) => {
    setSelectedId(m.id);
    setComposing(false);
    // Opening an unread received message marks it read — an
    // admin action; a read-only role mutates nothing.
    if (editable && m.direction === "received" && !m.read) {
      saveMessage.mutate(
        { ...m, read: true },
        { onError: (e) => setError(errorText(e)) },
      );
    }
  };

  const toggleRead = (m: Message) => {
    saveMessage.mutate(
      { ...m, read: !m.read },
      { onError: (e) => setError(errorText(e)) },
    );
  };

  const startCompose = () => {
    setCompose({ businessId: businessFilter ?? businesses[0]?.id ?? 0, contactId: "", to: "", subject: "", body: "" });
    setError(null);
    setComposing(true);
  };

  const commitSend = async () => {
    try {
      const data = await sendMessage.mutateAsync({
        businessId: composeBusinessId,
        ...(compose.contactId ? { contactId: Number(compose.contactId) } : {}),
        from: claims?.name ?? "Alex Morgan",
        to: compose.to,
        subject: compose.subject,
        body: compose.body,
      });
      setComposing(false);
      setCompose({ businessId: 0, contactId: "", to: "", subject: "", body: "" });
      setFolder("sent");
      const mine = (data.messages ?? [])
        .filter((m) => m.direction === "sent")
        .sort((a, b) => b.id - a.id)[0];
      if (mine) setSelectedId(mine.id);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">Communication</div>
      <div className="mail-toolbar">
        <label>
          Business{" "}
          <select
            className="form-select form-select-sm w-auto d-inline-block"
            value={businessFilter ?? ""}
            onChange={(e) =>
              dispatch(communicationBusinessSelected(e.target.value === "" ? null : Number(e.target.value)))
            }
          >
            <option value="">All businesses</option>
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        {editable && (
          <button type="button" className="btn btn-primary btn-sm" onClick={startCompose}>
            Compose
          </button>
        )}
      </div>
      <FilterBox label="Search mail" value={filter} onChange={setFilter} />
      {error && <p className="save-error">{error}</p>}
      <div className="mail-layout">
        <div className="mail-folders">
          <div className="list-group">
            <button
              type="button"
              className={folder === "inbox" ? "list-group-item list-group-item-action active" : "list-group-item list-group-item-action"}
              onClick={() => setFolder("inbox")}
            >
              Inbox {unreadCount > 0 && <span className="badge text-bg-primary">{unreadCount} unread</span>}
            </button>
            <button
              type="button"
              className={folder === "sent" ? "list-group-item list-group-item-action active" : "list-group-item list-group-item-action"}
              onClick={() => setFolder("sent")}
            >
              Sent
            </button>
          </div>
        </div>
        <div className="mail-list">
          <ListState
            isLoading={messagesQ.isLoading}
            isError={messagesQ.isError}
            isEmpty={list.length === 0}
            emptyText={needle ? `No messages match "${filter}".` : folder === "inbox" ? "No received messages." : "No sent messages."}
            onRetry={() => void messagesQ.refetch()}
          >
            {list.map((m) => (
              <button
                key={m.id}
                type="button"
                className={
                  "mail-item" + (m.id === selectedId ? " on" : "") + (!m.read && m.direction === "received" ? " unread" : "")
                }
                onClick={() => openMessage(m)}
              >
                <span className="mail-item-top">
                  <span>{folder === "inbox" ? m.from : m.to}</span>
                  <span className="sub">{friendlyDateTime(m.at)}</span>
                </span>
                <span className="mail-item-subject">{m.subject}</span>
                <span className="sub">{businessOf(m.businessId)?.name ?? `Business #${m.businessId}`}</span>
              </button>
            ))}
          </ListState>
        </div>
        <div className="mail-reading">
          {composing ? (
            <form
              className="mail-compose"
              onSubmit={(e) => {
                e.preventDefault();
                void commitSend();
              }}
            >
              <h3>New message</h3>
              <label>
                Business{" "}
                <select
                  className="form-select form-select-sm"
                  value={composeBusinessId}
                  onChange={(e) => setCompose((c) => ({ ...c, businessId: Number(e.target.value), contactId: "", to: "" }))}
                >
                  {businesses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Contact{" "}
                <select
                  className="form-select form-select-sm"
                  value={compose.contactId}
                  onChange={(e) => {
                    const c = contactOf(Number(e.target.value));
                    setCompose((prev) => ({ ...prev, contactId: e.target.value, to: c ? c.name : prev.to }));
                  }}
                >
                  <option value="">— pick a contact to fill To —</option>
                  {composeContacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                To{" "}
                <input
                  className="form-control form-control-sm"
                  value={compose.to}
                  onChange={(e) => setCompose((c) => ({ ...c, to: e.target.value }))}
                />
              </label>
              <label>
                Subject{" "}
                <input
                  className="form-control form-control-sm"
                  value={compose.subject}
                  onChange={(e) => setCompose((c) => ({ ...c, subject: e.target.value }))}
                />
              </label>
              <label>
                Body{" "}
                <textarea
                  className="form-control form-control-sm"
                  rows={8}
                  value={compose.body}
                  onChange={(e) => setCompose((c) => ({ ...c, body: e.target.value }))}
                />
              </label>
              <div className="row-actions">
                <button type="submit" className="btn btn-primary btn-sm" disabled={!compose.to.trim() || !compose.subject.trim()}>
                  Send
                </button>
                <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setComposing(false)}>
                  Cancel
                </button>
              </div>
              <p className="sub">Demo only: sending stores the message in Sent — no real mail leaves the app.</p>
            </form>
          ) : selected ? (
            <article className="mail-message">
              <h3>{selected.subject}</h3>
              <p className="sub">
                From{" "}
                {contactOf(selected.contactId) && selected.direction === "received" ? (
                  <NameLink
                    label={selected.from}
                    onOpen={() => openContactRecord(contactOf(selected.contactId)!)}
                  />
                ) : (
                  selected.from
                )}{" "}
                · To{" "}
                {contactOf(selected.contactId) && selected.direction === "sent" ? (
                  <NameLink label={selected.to} onOpen={() => openContactRecord(contactOf(selected.contactId)!)} />
                ) : (
                  selected.to
                )}{" "}
                · {friendlyDateTime(selected.at)}
              </p>
              <p className="sub">
                Business:{" "}
                {businessOf(selected.businessId) ? (
                  <NameLink
                    label={businessOf(selected.businessId)!.name}
                    onOpen={() => openBusinessRecord(businessOf(selected.businessId)!)}
                  />
                ) : (
                  `Business #${selected.businessId}`
                )}
              </p>
              <p className="mail-body">{selected.body}</p>
              {editable && selected.direction === "received" && (
                <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => toggleRead(selected)}>
                  {selected.read ? "Mark unread" : "Mark read"}
                </button>
              )}
            </article>
          ) : (
            <p className="sub">Select a message to read it.</p>
          )}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------- contact directory

/** The directory: a lookup-first VIEW over the existing contacts
 * collection (directoryEntries in app-data.ts) — search by name
 * or by associated business, entries as directory listings.
 * Deliberately NOT a second editor: the entry's name links to
 * the contact record, where an admin edits (the Contacts panel
 * keeps the grid editing). The listing shows only the fields
 * the schema carries — name, businesses, the representing
 * sign-in user and their role; the contacts schema has no
 * email/phone/notes fields, so the directory shows none. */
export function ContactDirectoryBody(): ReactElement {
  const dataQ = useAppData();
  const [filter, setFilter] = useState("");
  const entries = searchDirectory(directoryEntries(dataQ.data ?? emptyData), filter);

  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">Contact directory</div>
      <p className="sub" style={{ marginTop: 10 }}>
        Find a contact by name or by the business they are attached to. A name opens the contact&rsquo;s record.
      </p>
      <FilterBox label="Search the directory" value={filter} onChange={setFilter} />
      <ListState
        isLoading={dataQ.isLoading}
        isError={dataQ.isError}
        isEmpty={entries.length === 0}
        emptyText={filter.trim() ? `No contacts match "${filter}".` : "No contacts yet."}
        onRetry={() => void dataQ.refetch()}
      >
        <div className="directory-list">
          {entries.map((e) => (
            <div key={e.contact.id} className="directory-entry">
              <div className="directory-entry-head">
                <NameLink label={e.contact.name} onOpen={() => openContactRecord(e.contact)} />
                {e.user && (
                  <span className={e.user.role === "admin" ? "badge text-bg-success" : "badge text-bg-warning"}>
                    {e.user.role}
                  </span>
                )}
              </div>
              <div className="sub">
                Businesses:{" "}
                {e.businesses.length > 0
                  ? e.businesses.map((b, i) => (
                      <span key={b.id}>
                        {i > 0 ? ", " : ""}
                        <NameLink label={b.name} onOpen={() => openBusinessRecord(b)} />
                      </span>
                    ))
                  : "—"}
              </div>
              <div className="sub">
                {e.user
                  ? `Sign-in user: ${e.user.name} (${e.user.role}${e.user.role === "contact" ? " — no console access" : ""})`
                  : "No sign-in user represents this contact."}
              </div>
            </div>
          ))}
        </div>
      </ListState>
    </section>
  );
}

// ---------------------------------------------------- compliance report

/** The compliance report: the seven-step workflow per business
 * IS the compliance checklist, so this is a read-only derivation
 * over the existing steps (businessCompliance in app-data.ts) —
 * no new store, no editing controls, for every role that can
 * see it. The current step is where work resumes; clicking it
 * opens that business's workflow. */
export function ComplianceReportBody(): ReactElement {
  const dispatch = useAppDispatch();
  const dataQ = useAppData();
  const [filter, setFilter] = useState("");
  const data = dataQ.data ?? emptyData;
  const allRows = data.businesses.map((b) => businessCompliance(data, b));
  const summary = complianceSummary(allRows);
  const needle = filter.trim().toLowerCase();
  const rows = allRows
    .filter((r) => !needle || r.business.name.toLowerCase().includes(needle))
    .sort((a, b) => a.percentComplete - b.percentComplete || a.business.name.localeCompare(b.business.name));

  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">Compliance report</div>
      <div className="compliance-summary">
        <span>
          <strong>{summary.fullyComplete}</strong> fully complete
        </span>
        <span>
          <strong>{summary.inProgress}</strong> in progress
        </span>
        <span>
          <strong>{summary.notStarted}</strong> not started
        </span>
        <span className="progress-wrap">
          <span
            className="progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={summary.overallPercent}
            aria-label={`Overall completion ${summary.overallPercent} percent`}
            style={{ width: 120 }}
          >
            <span className="progress-bar" style={{ width: `${summary.overallPercent}%` }} />
          </span>
          <span>{summary.overallPercent}% complete overall</span>
        </span>
      </div>
      <FilterBox label="Filter businesses" value={filter} onChange={setFilter} />
      <ListState
        isLoading={dataQ.isLoading}
        isError={dataQ.isError}
        isEmpty={rows.length === 0}
        emptyText={needle ? `No businesses match "${filter}".` : "No businesses yet."}
        onRetry={() => void dataQ.refetch()}
      >
        <table className="table table-striped table-hover table-sm align-middle">
          <thead>
            <tr>
              <th>Business</th>
              <th className="num">Complete</th>
              <th className="num">Reviewed</th>
              <th className="num">Draft</th>
              <th>Progress</th>
              <th>Current step — where work resumes</th>
              <th>Last activity</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.business.id}>
                <td>
                  <NameLink label={r.business.name} onOpen={() => openBusinessRecord(r.business)} />
                </td>
                <td className="num">{r.complete}</td>
                <td className="num">{r.reviewed}</td>
                <td className="num">{r.draft}</td>
                <td>
                  <span className="progress-wrap">
                    <span
                      className="progress"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={r.total}
                      aria-valuenow={r.complete}
                      aria-label={`${r.complete} of ${r.total} steps complete`}
                      style={{ width: 90 }}
                    >
                      <span className="progress-bar" style={{ width: `${r.percentComplete}%` }} />
                    </span>
                    <span>
                      {r.complete} of {r.total} complete ({r.percentComplete}%)
                    </span>
                  </span>
                </td>
                <td>
                  {r.currentStep ? (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => openWorkflowForBusiness(dispatch, r.business.id)}
                      title={`Open the workflow for ${r.business.name}`}
                    >
                      Step {r.currentStep.stepNumber} — {r.currentStep.name}
                    </button>
                  ) : (
                    "All steps complete"
                  )}
                </td>
                <td>{r.lastActivityAt ? friendlyDateTime(r.lastActivityAt) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ListState>
      <p className="sub">
        Read-only report over the workflow data. Steps are not tied to review periods in the data, so the report
        cannot be filtered by period — see the delivery notes.
      </p>
    </section>
  );
}

// ----------------------------------------------------------- contacts

export function ContactsBody(props: BodyProps): ReactElement {
  const editable = useCanEdit();
  const contactsQ = useContacts();
  const dataQ = useAppData();
  const saveContact = useSaveContact();
  const addContact = useAddContact();
  const { savedAt, flash } = useSavedFlash();
  const [filter, setFilter] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftName, setDraftName] = useState("");
  const [newName, setNewName] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  useDirtyGuard(props.panelId, editingId != null);

  const businesses = dataQ.data?.businesses ?? [];
  const links = dataQ.data?.businessContacts ?? [];
  const businessNamesFor = (contactId: number) =>
    links
      .filter((l) => l.contactId === contactId)
      .map((l) => businesses.find((b) => b.id === l.businessId)?.name ?? `Business #${l.businessId}`)
      .join(", ");
  const needle = filter.trim().toLowerCase();
  const rows = (contactsQ.data ?? []).filter((c) => !needle || c.name.toLowerCase().includes(needle));

  const commitEdit = async (c: Contact) => {
    try {
      await saveContact.mutateAsync({ ...c, name: draftName.trim() || c.name });
      setEditingId(null);
      flash();
    } catch (e) {
      setSaveError(errorText(e));
    }
  };

  const commitAdd = async () => {
    try {
      await addContact.mutateAsync(newName);
      setNewName("");
      flash();
    } catch (e) {
      setSaveError(errorText(e));
    }
  };

  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">Contacts</div>
      <p className="sub" style={{ marginTop: 10 }}>
        The people who requested a small-business setup. A contact&rsquo;s name opens their record.
        <SavedNote savedAt={savedAt} />
      </p>
      <FilterBox label="Filter contacts" value={filter} onChange={setFilter} />
      {saveError && <p className="save-error">{saveError}</p>}
      <ListState
        isLoading={contactsQ.isLoading}
        isError={contactsQ.isError}
        isEmpty={rows.length === 0}
        emptyText={needle ? `No contacts match "${filter}".` : "No contacts yet."}
        onRetry={() => void contactsQ.refetch()}
      >
        <table className="table table-striped table-hover table-sm align-middle">
          <thead>
            <tr>
              <th>Name</th>
              <th>Businesses</th>
              {editable && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) =>
              editingId === c.id ? (
                <tr key={c.id}>
                  <td>
                    <input
                      className="form-control form-control-sm"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                    />
                  </td>
                  <td>{businessNamesFor(c.id) || "—"}</td>
                  <td className="row-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void commitEdit(c)}>
                      Save
                    </button>
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setEditingId(null)}>
                      Cancel
                    </button>
                  </td>
                </tr>
              ) : (
                <tr key={c.id}>
                  <td>
                    <NameLink label={c.name} onOpen={() => openContactRecord(c)} />
                  </td>
                  <td>{businessNamesFor(c.id) || "—"}</td>
                  {editable && (
                    <td className="row-actions">
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm"
                        onClick={() => {
                          setDraftName(c.name);
                          setSaveError(null);
                          setEditingId(c.id);
                        }}
                      >
                        Edit
                      </button>
                    </td>
                  )}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </ListState>
      {editable && (
        <form
          className="add-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (newName.trim()) void commitAdd();
          }}
        >
          <label>
            New contact{" "}
            <input
              className="form-control form-control-sm"
              value={newName}
              placeholder="Contact name"
              onChange={(e) => setNewName(e.target.value)}
            />
          </label>
          <button type="submit" className="btn btn-primary btn-sm" disabled={!newName.trim()}>
            Add contact
          </button>
        </form>
      )}
    </section>
  );
}

// ---------------------------------------------------------- businesses

export function BusinessesBody(props: BodyProps): ReactElement {
  const editable = useCanEdit();
  const businessesQ = useBusinesses();
  const stepsQ = useWorkflowSteps();
  const dataQ = useAppData();
  const saveBusiness = useSaveBusiness();
  const addBusiness = useAddBusiness();
  const { savedAt, flash } = useSavedFlash();
  const [filter, setFilter] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftName, setDraftName] = useState("");
  const [newName, setNewName] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  useDirtyGuard(props.panelId, editingId != null);

  const links = dataQ.data?.businessContacts ?? [];
  const contacts = dataQ.data?.contacts ?? [];
  const contactNamesFor = (businessId: number) =>
    links
      .filter((l) => l.businessId === businessId)
      .map((l) => contacts.find((c) => c.id === l.contactId)?.name ?? `Contact #${l.contactId}`)
      .join(", ");
  const needle = filter.trim().toLowerCase();
  const rows = (businessesQ.data ?? []).filter((b) => !needle || b.name.toLowerCase().includes(needle));
  const stepsFor = (businessId: number) => (stepsQ.data ?? []).filter((s) => s.businessId === businessId);

  const commitEdit = async (b: Business) => {
    try {
      await saveBusiness.mutateAsync({ ...b, name: draftName.trim() || b.name });
      setEditingId(null);
      flash();
    } catch (e) {
      setSaveError(errorText(e));
    }
  };

  const commitAdd = async () => {
    try {
      await addBusiness.mutateAsync(newName);
      setNewName("");
      flash();
    } catch (e) {
      setSaveError(errorText(e));
    }
  };

  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">Small businesses</div>
      <p className="sub" style={{ marginTop: 10 }}>
        Every business in the review program, with its workflow progress at a glance. A business&rsquo;s name opens
        its record.
        <SavedNote savedAt={savedAt} />
      </p>
      <FilterBox label="Filter businesses" value={filter} onChange={setFilter} />
      {saveError && <p className="save-error">{saveError}</p>}
      <ListState
        isLoading={businessesQ.isLoading || stepsQ.isLoading}
        isError={businessesQ.isError || stepsQ.isError}
        isEmpty={rows.length === 0}
        emptyText={needle ? `No businesses match "${filter}".` : "No businesses yet."}
        onRetry={() => {
          void businessesQ.refetch();
          void stepsQ.refetch();
        }}
      >
        <table className="table table-striped table-hover table-sm align-middle">
          <thead>
            <tr>
              <th>Business</th>
              <th>Workflow</th>
              <th>Contacts</th>
              {editable && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((b) =>
              editingId === b.id ? (
                <tr key={b.id}>
                  <td>
                    <input
                      className="form-control form-control-sm"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                    />
                  </td>
                  <td>
                    <WorkflowProgress steps={stepsFor(b.id)} />
                  </td>
                  <td>{contactNamesFor(b.id) || "—"}</td>
                  <td className="row-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void commitEdit(b)}>
                      Save
                    </button>
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setEditingId(null)}>
                      Cancel
                    </button>
                  </td>
                </tr>
              ) : (
                <tr key={b.id}>
                  <td>
                    <NameLink label={b.name} onOpen={() => openBusinessRecord(b)} />
                  </td>
                  <td>
                    <WorkflowProgress steps={stepsFor(b.id)} />
                  </td>
                  <td>{contactNamesFor(b.id) || "—"}</td>
                  {editable && (
                    <td className="row-actions">
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm"
                        onClick={() => {
                          setDraftName(b.name);
                          setSaveError(null);
                          setEditingId(b.id);
                        }}
                      >
                        Edit
                      </button>
                    </td>
                  )}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </ListState>
      {editable && (
        <form
          className="add-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (newName.trim()) void commitAdd();
          }}
        >
          <label>
            New small business{" "}
            <input
              className="form-control form-control-sm"
              value={newName}
              placeholder="Business name"
              onChange={(e) => setNewName(e.target.value)}
            />
          </label>
          <button type="submit" className="btn btn-primary btn-sm" disabled={!newName.trim()}>
            Add business
          </button>
        </form>
      )}
    </section>
  );
}

// -------------------------------------------------------------- users

const USER_ROLES: UserRole[] = ["admin", "regular", "contact"];

export function UsersBody(props: BodyProps): ReactElement {
  const editable = useCanEdit();
  const usersQ = useUsers();
  const dataQ = useAppData();
  const saveUser = useSaveUser();
  const { savedAt, flash } = useSavedFlash();
  const [filter, setFilter] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<{ name: string; role: UserRole }>({ name: "", role: "regular" });
  const [saveError, setSaveError] = useState<string | null>(null);
  useDirtyGuard(props.panelId, editingId != null);

  const contacts = dataQ.data?.contacts ?? [];
  const needle = filter.trim().toLowerCase();
  const rows = (usersQ.data ?? []).filter(
    (u) => !needle || u.name.toLowerCase().includes(needle) || u.role.includes(needle),
  );

  const commitEdit = async (u: User) => {
    try {
      await saveUser.mutateAsync({ ...u, name: draft.name.trim() || u.name, role: draft.role });
      setEditingId(null);
      flash();
    } catch (e) {
      setSaveError(errorText(e));
    }
  };

  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">Users</div>
      <p className="sub" style={{ marginTop: 10 }}>
        The sign-in users and their roles. The role on a user&rsquo;s claims token decides what they can edit: admin
        edits and approves, regular is read-only, a contact has no console access.
        <SavedNote savedAt={savedAt} />
      </p>
      <FilterBox label="Filter users" value={filter} onChange={setFilter} />
      {saveError && <p className="save-error">{saveError}</p>}
      <ListState
        isLoading={usersQ.isLoading}
        isError={usersQ.isError}
        isEmpty={rows.length === 0}
        emptyText={needle ? `No users match "${filter}".` : "No users yet."}
        onRetry={() => void usersQ.refetch()}
      >
        <table className="table table-striped table-hover table-sm align-middle">
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>Represents</th>
              {editable && <th>Actions</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((u) =>
              editingId === u.id ? (
                <tr key={u.id}>
                  <td>
                    <input
                      className="form-control form-control-sm"
                      value={draft.name}
                      onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                    />
                  </td>
                  <td>
                    <select
                      className="form-select form-select-sm"
                      value={draft.role}
                      onChange={(e) => setDraft((d) => ({ ...d, role: e.target.value as UserRole }))}
                    >
                      {USER_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {u.contactId != null
                      ? (contacts.find((c) => c.id === u.contactId)?.name ?? `Contact #${u.contactId}`)
                      : "—"}
                  </td>
                  <td className="row-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void commitEdit(u)}>
                      Save
                    </button>
                    <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setEditingId(null)}>
                      Cancel
                    </button>
                  </td>
                </tr>
              ) : (
                <tr key={u.id}>
                  <td>{u.name}</td>
                  <td>
                    <span className={u.role === "admin" ? "badge text-bg-success" : "badge text-bg-warning"}>{u.role}</span>
                  </td>
                  <td>
                    {u.contactId != null
                      ? (contacts.find((c) => c.id === u.contactId)?.name ?? `Contact #${u.contactId}`)
                      : "—"}
                  </td>
                  {editable && (
                    <td className="row-actions">
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm"
                        onClick={() => {
                          setDraft({ name: u.name, role: u.role });
                          setSaveError(null);
                          setEditingId(u.id);
                        }}
                      >
                        Edit
                      </button>
                    </td>
                  )}
                </tr>
              ),
            )}
          </tbody>
        </table>
      </ListState>
    </section>
  );
}

// ------------------------------------------------------------ records

export function RecordBody(props: BodyProps): ReactElement {
  const { descriptor } = props;
  if (descriptor.recordKind === "business" && descriptor.recordId != null) {
    return <BusinessRecordBody businessId={descriptor.recordId} panelId={props.panelId} />;
  }
  if (descriptor.recordKind === "contact" && descriptor.recordId != null) {
    return <ContactRecordBody contactId={descriptor.recordId} panelId={props.panelId} />;
  }
  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">{descriptor.title}</div>
      <p className="sub" style={{ marginTop: 10 }}>
        Record panel.
      </p>
    </section>
  );
}

function BusinessRecordBody(props: { businessId: number; panelId: string }): ReactElement {
  const dispatch = useAppDispatch();
  const editable = useCanEdit();
  const dataQ = useAppData();
  const saveBusiness = useSaveBusiness();
  const { savedAt, flash } = useSavedFlash();
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  useDirtyGuard(props.panelId, editing);

  const data = dataQ.data;
  const business = data?.businesses.find((b) => b.id === props.businessId);
  const steps = (data?.workflowSteps ?? [])
    .filter((s) => s.businessId === props.businessId)
    .sort((a, b) => a.stepNumber - b.stepNumber);
  const contacts = (data?.businessContacts ?? [])
    .filter((l) => l.businessId === props.businessId)
    .map((l) => data?.contacts.find((c) => c.id === l.contactId))
    .filter((c): c is Contact => c != null);
  const periods = (data?.periods ?? []).filter((p) => p.businessId === props.businessId);
  const messages = (data?.messages ?? [])
    .filter((m) => m.businessId === props.businessId)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 5);
  const history = (data?.workflowHistory ?? [])
    .filter((h) => h.businessId === props.businessId)
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt) || b.stepNumber - a.stepNumber);

  if (dataQ.isLoading) {
    return (
      <section className="panel-section view-panel-body">
        <p className="sub" role="status">
          Loading…
        </p>
      </section>
    );
  }
  if (dataQ.isError || !business) {
    return (
      <section className="panel-section view-panel-body">
        <div className="section-banner">Business record</div>
        <p className={dataQ.isError ? "alert alert-danger" : "sub"} style={{ marginTop: 10 }} role={dataQ.isError ? "alert" : undefined}>
          {dataQ.isError ? "This record could not be loaded." : "This business is no longer in the data."}
        </p>
        {dataQ.isError && (
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => void dataQ.refetch()}>
            Retry
          </button>
        )}
      </section>
    );
  }

  const commitName = async () => {
    try {
      await saveBusiness.mutateAsync({ ...business, name: draftName.trim() || business.name });
      setEditing(false);
      flash();
    } catch (e) {
      setSaveError(errorText(e));
    }
  };

  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">{business.name}</div>
      {saveError && <p className="save-error">{saveError}</p>}
      <div className="record-head">
        {editing ? (
          <>
            <input
              className="form-control form-control-sm w-auto"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              aria-label="Business name"
            />
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void commitName()}>
              Save
            </button>
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <strong>{business.name}</strong>
            {editable && (
              <button
                type="button"
                className="btn btn-outline-primary btn-sm"
                onClick={() => {
                  setDraftName(business.name);
                  setSaveError(null);
                  setEditing(true);
                }}
              >
                Edit name
              </button>
            )}
          </>
        )}
        <SavedNote savedAt={savedAt} />
      </div>

      <h3>Workflow</h3>
      <p>
        <WorkflowProgress steps={steps} />{" "}
        <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => openWorkflowForBusiness(dispatch, business.id)}>
          Open workflow
        </button>
      </p>
      <table className="table table-striped table-hover table-sm align-middle">
        <thead>
          <tr>
            <th className="num">Step</th>
            <th>Step name</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {steps.map((s) => (
            <tr key={s.id}>
              <td className="num">{s.stepNumber}</td>
              <td>{s.name}</td>
              <td>
                <StepStatusBadge status={s.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Contacts</h3>
      {contacts.length > 0 ? (
        <ul className="record-list">
          {contacts.map((c) => (
            <li key={c.id}>
              <NameLink label={c.name} onOpen={() => openContactRecord(c)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="sub">No contacts attached to this business.</p>
      )}

      <h3>Review periods</h3>
      {periods.length > 0 ? (
        <ul className="record-list">
          {periods.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="link-btn"
                onClick={() => openWorkflowForBusiness(dispatch, business.id)}
              >
                {p.label}
              </button>{" "}
              <PeriodStatusBadge status={p.status} />{" "}
              <span className="sub">
                {friendlyDate(p.startsOn)} – {friendlyDate(p.endsOn)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sub">No periods for this business.</p>
      )}

      <h3>Communication</h3>
      {messages.length > 0 ? (
        <>
          <ul className="record-list">
            {messages.map((m) => (
              <li key={m.id}>
                <span className="sub">
                  {m.direction === "received" ? "Received" : "Sent"} · {friendlyDateTime(m.at)} ·{" "}
                </span>
                {m.subject}{" "}
                <span className="sub">({m.direction === "received" ? `from ${m.from}` : `to ${m.to}`})</span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            onClick={() => openCommunicationForBusiness(dispatch, business.id)}
          >
            Open communication
          </button>
        </>
      ) : (
        <p className="sub">No messages with this business yet.</p>
      )}

      <details className="record-history">
        <summary>Work history ({history.length} snapshot rows)</summary>
        {history.length > 0 ? (
          <table className="table table-striped table-hover table-sm align-middle">
            <thead>
              <tr>
                <th>Captured</th>
                <th className="num">Step</th>
                <th>Status</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td>{friendlyDateTime(h.capturedAt)}</td>
                  <td className="num">{h.stepNumber}</td>
                  <td>
                    <StepStatusBadge status={h.status} />
                  </td>
                  <td>{h.note ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="sub">No snapshots yet.</p>
        )}
      </details>
    </section>
  );
}

function ContactRecordBody(props: { contactId: number; panelId: string }): ReactElement {
  const editable = useCanEdit();
  const dataQ = useAppData();
  const saveContact = useSaveContact();
  const { savedAt, flash } = useSavedFlash();
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  useDirtyGuard(props.panelId, editing);

  const data = dataQ.data;
  const contact = data?.contacts.find((c) => c.id === props.contactId);
  const businesses = (data?.businessContacts ?? [])
    .filter((l) => l.contactId === props.contactId)
    .map((l) => data?.businesses.find((b) => b.id === l.businessId))
    .filter((b): b is Business => b != null);
  const user = data?.users.find((u) => u.contactId === props.contactId);

  if (dataQ.isLoading) {
    return (
      <section className="panel-section view-panel-body">
        <p className="sub" role="status">
          Loading…
        </p>
      </section>
    );
  }
  if (dataQ.isError || !contact) {
    return (
      <section className="panel-section view-panel-body">
        <div className="section-banner">Contact record</div>
        <p className={dataQ.isError ? "alert alert-danger" : "sub"} style={{ marginTop: 10 }} role={dataQ.isError ? "alert" : undefined}>
          {dataQ.isError ? "This record could not be loaded." : "This contact is no longer in the data."}
        </p>
        {dataQ.isError && (
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => void dataQ.refetch()}>
            Retry
          </button>
        )}
      </section>
    );
  }

  const commitName = async () => {
    try {
      await saveContact.mutateAsync({ ...contact, name: draftName.trim() || contact.name });
      setEditing(false);
      flash();
    } catch (e) {
      setSaveError(errorText(e));
    }
  };

  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">{contact.name}</div>
      {saveError && <p className="save-error">{saveError}</p>}
      <div className="record-head">
        {editing ? (
          <>
            <input
              className="form-control form-control-sm w-auto"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              aria-label="Contact name"
            />
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void commitName()}>
              Save
            </button>
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <strong>{contact.name}</strong>
            {editable && (
              <button
                type="button"
                className="btn btn-outline-primary btn-sm"
                onClick={() => {
                  setDraftName(contact.name);
                  setSaveError(null);
                  setEditing(true);
                }}
              >
                Edit name
              </button>
            )}
          </>
        )}
        <SavedNote savedAt={savedAt} />
      </div>

      <h3>Businesses</h3>
      {businesses.length > 0 ? (
        <ul className="record-list">
          {businesses.map((b) => (
            <li key={b.id}>
              <NameLink label={b.name} onOpen={() => openBusinessRecord(b)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="sub">This contact is not attached to a business.</p>
      )}

      <h3>Sign-in user</h3>
      {user ? (
        <p>
          {user.name} — role <strong>{user.role}</strong>
          {user.role === "contact" ? " (a contact has no console access)" : ""}
        </p>
      ) : (
        <p className="sub">No sign-in user represents this contact.</p>
      )}
    </section>
  );
}

// ------------------------------------------------------------- search

type SearchEntity = "all" | "businesses" | "contacts" | "periods";

interface SearchHit {
  key: string;
  typeLabel: string;
  label: string;
  detail: string;
  open: () => void;
}

export function SearchBody(): ReactElement {
  const dispatch = useAppDispatch();
  const dataQ = useAppData();
  const recents = useAppSelector(selectRecentSearches);
  const [text, setText] = useState("");
  const [entity, setEntity] = useState<SearchEntity>("all");

  const data = dataQ.data;
  const q = text.trim().toLowerCase();
  const searching = q.length > 0;

  const businessHits: SearchHit[] = (data?.businesses ?? [])
    .filter((b) => !searching || b.name.toLowerCase().includes(q))
    .map((b) => ({
      key: `business-${b.id}`,
      typeLabel: "Business",
      label: b.name,
      detail: "Open the business record",
      open: () => openBusinessRecord(b),
    }));
  const contactHits: SearchHit[] = (data?.contacts ?? [])
    .filter((c) => !searching || c.name.toLowerCase().includes(q))
    .map((c) => ({
      key: `contact-${c.id}`,
      typeLabel: "Contact",
      label: c.name,
      detail: "Open the contact record",
      open: () => openContactRecord(c),
    }));
  const periodHits: SearchHit[] = (data?.periods ?? [])
    .filter(
      (p) =>
        !searching ||
        p.label.toLowerCase().includes(q) ||
        p.status.includes(q) ||
        (p.startsOn ?? "").includes(q) ||
        (p.endsOn ?? "").includes(q) ||
        (data?.businesses.find((b) => b.id === p.businessId)?.name.toLowerCase().includes(q) ?? false),
    )
    .map((p) => ({
      key: `period-${p.id}`,
      typeLabel: "Period",
      label: p.label,
      detail: `${data?.businesses.find((b) => b.id === p.businessId)?.name ?? ""} · ${p.status} · opens its workflow`,
      open: () => openWorkflowForBusiness(dispatch, p.businessId),
    }));

  const groups: { entity: Exclude<SearchEntity, "all">; title: string; hits: SearchHit[] }[] = [
    { entity: "businesses", title: "Businesses", hits: businessHits },
    { entity: "contacts", title: "Contacts", hits: contactHits },
    { entity: "periods", title: "Periods", hits: periodHits },
  ];
  const visibleGroups = groups.filter((g) => entity === "all" || g.entity === entity);
  const totalHits = visibleGroups.reduce((n, g) => n + g.hits.length, 0);

  const runHit = (hit: SearchHit) => {
    if (searching) dispatch(searchRemembered(text));
    hit.open();
  };

  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">Search</div>
      <p className="sub" style={{ marginTop: 10 }}>
        The main entry point: search businesses, contacts, and periods — or pick from the lists below. A result
        opens the linked record or workflow.
      </p>
      <form
        className="search-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (searching) dispatch(searchRemembered(text));
        }}
      >
        <input
          type="search"
          className="form-control form-control-sm"
          value={text}
          placeholder="Search by name, period status, or date (2026-12-01)"
          aria-label="Search"
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={!searching}>
          Search
        </button>
      </form>
      <div className="search-entities" role="group" aria-label="Entity">
        {(
          [
            ["all", "All"],
            ["businesses", "Businesses"],
            ["contacts", "Contacts"],
            ["periods", "Periods"],
          ] as [SearchEntity, string][]
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={entity === value ? "btn btn-sm btn-primary on" : "btn btn-sm btn-outline-secondary"}
            aria-pressed={entity === value}
            onClick={() => setEntity(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {dataQ.isLoading ? (
        <p className="sub" role="status">
          Loading…
        </p>
      ) : dataQ.isError ? (
        <div className="alert alert-danger" role="alert">
          <p>Search could not load the data.</p>
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => void dataQ.refetch()}>
            Retry
          </button>
        </div>
      ) : (
        <>
          {!searching && recents.length > 0 && (
            <div className="search-group">
              <h3>
                Recent searches{" "}
                <button type="button" className="link-btn" onClick={() => dispatch(recentSearchesCleared())}>
                  Clear
                </button>
              </h3>
              <ul className="record-list">
                {recents.map((r) => (
                  <li key={r}>
                    <button type="button" className="link-btn" onClick={() => setText(r)}>
                      {r}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!searching && <h3 className="search-defaults-title">Browse — everything, before you type</h3>}
          {searching && totalHits === 0 && <p className="sub">No results for &ldquo;{text}&rdquo;.</p>}
          {visibleGroups.map(
            (g) =>
              g.hits.length > 0 && (
                <div className="search-group" key={g.entity}>
                  <h3>
                    {g.title} ({g.hits.length})
                  </h3>
                  <ul className="record-list">
                    {g.hits.map((hit) => (
                      <li key={hit.key}>
                        <button type="button" className="link-btn" onClick={() => runHit(hit)}>
                          {hit.label}
                        </button>{" "}
                        <span className="sub">{hit.detail}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ),
          )}
        </>
      )}
    </section>
  );
}
