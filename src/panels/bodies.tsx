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

import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import type {
  Business,
  Contact,
  Period,
  PeriodStatus,
  User,
  UserRole,
  WorkflowStep,
  WorkflowStepStatus,
} from "../domain/types";
import type { ViewPanelDescriptor } from "./engine";
import {
  useAddBusiness,
  useAddContact,
  useAppData,
  useBusinesses,
  useContacts,
  usePeriods,
  useSaveBusiness,
  useSaveContact,
  useSavePeriod,
  useSaveUser,
  useSaveWorkflowStep,
  useUsers,
  useWorkflowSteps,
} from "../data/hooks";
import { canEdit } from "../auth/claims";
import { selectClaims } from "../store/authSlice";
import {
  selectRecentSearches,
  selectWorkflowBusinessId,
  searchRemembered,
  workflowBusinessSelected,
  recentSearchesCleared,
} from "../store/uiSlice";
import { useAppDispatch, useAppSelector } from "../store/store";
import { setPanelDirty } from "./facade";
import { focusPanel, openBusinessRecord, openContactRecord, openWorkflowForBusiness } from "./openers";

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
            {visibleSteps.map((s) =>
              editingId === s.id ? (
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
              ),
            )}
          </tbody>
        </table>
      </ListState>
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
