// ------------------------------------------------------ view panel
// The template's ONE panel content component, registered with the
// engine as `viewPanel` (PANEL_ENGINE.contentComponent). Every
// panel on the surface renders through here; the component
// dispatches on the panel's descriptor — panelId for the hosted
// views, kind for the generic ones — to pick a body.
//
// STEP 3 STATE: the bodies are placeholders — a titled section in
// the responsive system's classes, with live counts from the data
// layer where a count is the honest summary. STEP 4 replaces each
// placeholder with the real POC panel by adding a case to
// BODY_BY_KIND / BODY_BY_PANEL below; the dispatch itself does
// not change.
//
// A panel carries NO title bar of its own (the engine's tab is the
// one header — viewPanelHeaderCount = 1), so bodies start with
// content, never chrome.

import type { ReactElement, ReactNode } from "react";
import type { IDockviewPanelProps } from "dockview-react";
import type { ViewPanelDescriptor } from "./engine";
import { selectPanels } from "../store/layoutSlice";
import { useAppSelector } from "../store/store";
import { useBusinesses, useContacts, usePeriods, useWorkflowSteps } from "../data/hooks";

/** What the binding passes a panel at add time. After a restore
 * from a serialized layout the params ride along; the descriptor
 * in the Redux layout slice is the fallback (and the truth). */
export interface ViewPanelParams {
  descriptor?: ViewPanelDescriptor;
  [key: string]: unknown;
}

// ------------------------------------------------------- placeholder

function PlaceholderBody(props: {
  banner: string;
  blurb: string;
  stats?: { k: string; v: string; s?: string }[];
  children?: ReactNode;
}): ReactElement {
  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">{props.banner}</div>
      <p className="sub" style={{ marginTop: 10 }}>
        {props.blurb}
      </p>
      {props.stats && (
        <div className="stat-grid">
          {props.stats.map((s) => (
            <div className="stat-card" key={s.k}>
              <div className="k">{s.k}</div>
              <div className="v">{s.v}</div>
              {s.s && <div className="s">{s.s}</div>}
            </div>
          ))}
        </div>
      )}
      {props.children}
    </section>
  );
}

function PeriodsPlaceholder(): ReactElement {
  const periods = usePeriods();
  const businesses = useBusinesses();
  const rows = periods.data ?? [];
  const nameOf = (id: number) => businesses.data?.find((b) => b.id === id)?.name ?? `Business #${id}`;
  return (
    <PlaceholderBody
      banner="Review periods"
      blurb="The periods panel lands in step 4: pending and upcoming review periods; clicking a period opens that business's workflow for the period."
      stats={[
        { k: "Pending", v: String(rows.filter((p) => p.status === "pending").length) },
        { k: "Upcoming", v: String(rows.filter((p) => p.status === "upcoming").length) },
        { k: "Businesses", v: String(businesses.data?.length ?? 0) },
      ]}
    >
      <table>
        <thead>
          <tr>
            <th>Period</th>
            <th>Business</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td>{p.label}</td>
              <td>{nameOf(p.businessId)}</td>
              <td>
                <span className={p.status === "pending" ? "badge badge-warn" : "badge badge-ok"}>{p.status}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </PlaceholderBody>
  );
}

function WorkflowPlaceholder(): ReactElement {
  const steps = useWorkflowSteps();
  const businesses = useBusinesses();
  const rows = steps.data ?? [];
  return (
    <PlaceholderBody
      banner="Review workflow"
      blurb="The workflow panel lands in step 4: the seven steps per business, each Draft or Reviewed, with step 1 gated on a calendar schedule."
      stats={[
        { k: "Steps tracked", v: String(rows.length) },
        { k: "Complete", v: String(rows.filter((s) => s.status === "complete").length) },
        { k: "Reviewed", v: String(rows.filter((s) => s.status === "reviewed").length) },
      ]}
    >
      <table>
        <thead>
          <tr>
            <th>Business</th>
            <th className="num">Step</th>
            <th>Step name</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id}>
              <td>{businesses.data?.find((b) => b.id === s.businessId)?.name ?? `#${s.businessId}`}</td>
              <td className="num">{s.stepNumber}</td>
              <td>{s.name}</td>
              <td>
                <span className={s.status === "draft" ? "badge badge-warn" : "badge badge-ok"}>{s.status}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </PlaceholderBody>
  );
}

function ContactsPlaceholder(): ReactElement {
  const contacts = useContacts();
  const rows = contacts.data ?? [];
  return (
    <PlaceholderBody
      banner="Contacts"
      blurb="The contacts panel lands in step 4: the contact list with its in-panel filter, the contacts edit screen, and links that open a business's workflow."
      stats={[{ k: "Contacts", v: String(rows.length) }]}
    >
      <table>
        <thead>
          <tr>
            <th className="num">Id</th>
            <th>Name</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}>
              <td className="num">{c.id}</td>
              <td>{c.name}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </PlaceholderBody>
  );
}

function SearchPlaceholder(): ReactElement {
  return (
    <PlaceholderBody
      banner="Search"
      blurb="The search panel lands in step 4: field-based search per entity (contact name, business name, period status/date) with a results list; clicking a result opens the linked panel."
    />
  );
}

// ---------------------------------------------------------- dispatch
// Step 4 adds cases here. Keys: the hosted views dispatch on
// descriptor.panelId; everything else falls to the kind table.

const BODY_BY_PANEL: Record<string, (d: ViewPanelDescriptor) => ReactElement> = {
  periods: () => <PeriodsPlaceholder />,
  workflow: () => <WorkflowPlaceholder />,
  contacts: () => <ContactsPlaceholder />,
  search: () => <SearchPlaceholder />,
};

const BODY_BY_KIND: Record<string, (d: ViewPanelDescriptor) => ReactElement> = {
  record: (d) => (
    <PlaceholderBody
      banner={d.title}
      blurb={`Record panel for ${d.recordKind ?? "record"}${d.recordId != null ? ` #${d.recordId}` : ""} — the real record view lands with the step-4 panels.`}
    />
  ),
  form: (d) => (
    <PlaceholderBody
      banner={d.title}
      blurb={`Form panel (${d.form?.action ?? ""} ${d.form?.entity ?? ""}) — edit screens land with the step-4 panels.`}
    />
  ),
  settings: (d) => <PlaceholderBody banner={d.title} blurb="Settings panel — placeholder." />,
  query: (d) => (
    <PlaceholderBody
      banner={d.title}
      blurb={`Query panel${d.query ? ` — ${d.query.entity}: "${d.query.text}"` : ""} — the real search view lands in step 4.`}
    />
  ),
  tree: (d) => <PlaceholderBody banner={d.title} blurb="Tree panel — placeholder." />,
  panel: (d) => <PlaceholderBody banner={d.title} blurb="Panel body — placeholder." />,
};

export function ViewPanel(props: IDockviewPanelProps<ViewPanelParams>): ReactElement {
  const panelId = props.api.id;
  const fromStore = useAppSelector((s) => selectPanels(s).find((p) => p.id === panelId));
  const descriptor: ViewPanelDescriptor =
    props.params?.descriptor ??
    fromStore ?? { id: panelId, kind: "panel", title: panelId };
  const byPanel = descriptor.panelId ? BODY_BY_PANEL[descriptor.panelId] : undefined;
  const render = byPanel ?? BODY_BY_KIND[descriptor.kind] ?? BODY_BY_KIND.panel!;
  return <div className="view-panel">{render(descriptor)}</div>;
}
