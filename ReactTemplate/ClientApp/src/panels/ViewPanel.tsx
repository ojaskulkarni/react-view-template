// ------------------------------------------------------ view panel
// The template's ONE panel content component, registered with the
// engine as `viewPanel` (PANEL_ENGINE.contentComponent). Every
// panel on the surface renders through here; the component
// dispatches on the panel's descriptor — panelId for the hosted
// views, kind for the generic ones — to pick a body.
//
// STEP 4: the hosted views and the record panels are the real POC
// bodies (panels/bodies.tsx): editable grids, the per-business
// workflow, record views, the reworked search. The remaining
// kinds (form / settings / query / tree) keep honest placeholders
// until their steps land; the dispatch itself does not change
// when they do.
//
// A panel carries NO title bar of its own (the engine's tab is the
// one header — viewPanelHeaderCount = 1), so bodies start with
// content, never chrome.

import { Component, type ReactElement, type ReactNode } from "react";
import type { IDockviewPanelProps } from "dockview-react";
import type { ViewPanelDescriptor } from "./engine";
import { selectPanels } from "../store/layoutSlice";
import { libraryLog } from "../store/log";
import { useAppSelector } from "../store/store";
import {
  BusinessesBody,
  CommunicationBody,
  ComplianceReportBody,
  ContactDirectoryBody,
  ContactsBody,
  DocumentLibraryBody,
  PeriodsBody,
  RecordBody,
  SearchBody,
  UsersBody,
  WorkflowBody,
  type BodyProps,
} from "./bodies";
import { MvcContactEditBody, MvcContactsMasterBody, MvcEditBody, MvcMasterBody, PanelErrorState } from "./mvc-bodies";
import { DiagnosticsBody } from "./diagnostics";
import { ErDiagramBody } from "../schema/er-diagram";
import { DirectEntityBody } from "../schema/direct-entity";
import { SchemaChartBody } from "../schema/chart-panels";
import { AskPanelBody } from "../agent/AskPanel";

/** What the binding passes a panel at add time. After a restore
 * from a serialized layout the params ride along; the descriptor
 * in the Redux layout slice is the fallback (and the truth). */
export interface ViewPanelParams {
  descriptor?: ViewPanelDescriptor;
  [key: string]: unknown;
}

// ------------------------------------------------------- placeholder
// For the kinds whose real bodies have not landed yet.

function PlaceholderBody(props: {
  banner: string;
  blurb: string;
  children?: ReactNode;
}): ReactElement {
  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">{props.banner}</div>
      <p className="sub" style={{ marginTop: 10 }}>
        {props.blurb}
      </p>
      {props.children}
    </section>
  );
}

// ---------------------------------------------------------- dispatch
// Keys: the hosted views dispatch on descriptor.panelId; record
// panels on kind; everything else falls to the kind table.

type BodyRenderer = (props: BodyProps) => ReactElement;

const BODY_BY_PANEL: Record<string, BodyRenderer> = {
  periods: (p) => <PeriodsBody {...p} />,
  workflow: (p) => <WorkflowBody {...p} />,
  contacts: (p) => <ContactsBody {...p} />,
  businesses: (p) => <BusinessesBody {...p} />,
  users: (p) => <UsersBody {...p} />,
  documents: () => <DocumentLibraryBody />,
  communication: (p) => <CommunicationBody {...p} />,
  directory: () => <ContactDirectoryBody />,
  compliance: () => <ComplianceReportBody />,
  search: () => <SearchBody />,
  "mvc-contacts": (p) => <MvcContactsMasterBody {...p} />,
  "mvc-contact-edit": (p) => <MvcContactEditBody {...p} />,
  "mvc-master": (p) => <MvcMasterBody {...p} />,
  "mvc-edit": (p) => <MvcEditBody {...p} />,
  diagnostics: () => <DiagnosticsBody />,
  "er-diagram": () => <ErDiagramBody />,
  "direct-entity": (p) => <DirectEntityBody {...p} />,
  // The schema chart panels (Dec 24, 2026): the Ledger Chart
  // and the Monthly Expenses chart of the default layout.
  "ledger-chart": (p) => <SchemaChartBody {...p} />,
  "expense-chart": (p) => <SchemaChartBody {...p} />,
  // The floating Ask panel (Dec 24, 2026).
  ask: (p) => <AskPanelBody {...p} />,
};

const BODY_BY_KIND: Record<string, BodyRenderer> = {
  record: (p) => <RecordBody {...p} />,
  form: (p) => (
    <PlaceholderBody
      banner={p.descriptor.title}
      blurb={`Form panel (${p.descriptor.form?.action ?? ""} ${p.descriptor.form?.entity ?? ""}) — dedicated form panels land after the POC grids; records edit in place.`}
    />
  ),
  settings: (p) => <PlaceholderBody banner={p.descriptor.title} blurb="Settings panel — placeholder." />,
  query: (p) => (
    <PlaceholderBody
      banner={p.descriptor.title}
      blurb={`Query panel${p.descriptor.query ? ` — ${p.descriptor.query.entity}: "${p.descriptor.query.text}"` : ""} — saved queries land after the POC.`}
    />
  ),
  tree: (p) => <PlaceholderBody banner={p.descriptor.title} blurb="Tree panel — placeholder." />,
  panel: (p) => <PlaceholderBody banner={p.descriptor.title} blurb="Panel body — placeholder." />,
};

/** The panel layer's top-level error handler (Dec 24, 2026):
 * an unhandled exception inside a panel body is LOGGED (library
 * log, kind "error", with the panel's context) and the panel
 * shows the standard retry-able error state instead of failing
 * silently or blanking. Retry remounts the body. */
class PanelErrorBoundary extends Component<
  { panelId: string; children: ReactNode },
  { failed: string | null; attempt: number }
> {
  state: { failed: string | null; attempt: number } = { failed: null, attempt: 0 };

  static getDerivedStateFromError(error: Error): { failed: string } {
    return { failed: error.message || "unknown error" };
  }

  componentDidCatch(error: Error): void {
    libraryLog("error", `Unhandled error in panel ${this.props.panelId}: ${error.message || "unknown error"}.`);
  }

  render(): ReactNode {
    if (this.state.failed) {
      return (
        <section className="panel-section view-panel-body">
          <PanelErrorState
            message={`This panel hit an unexpected error (${this.state.failed}). The failure was recorded in the library log (Diagnostics panel).`}
            onRetry={() => this.setState((s) => ({ failed: null, attempt: s.attempt + 1 }))}
          />
        </section>
      );
    }
    return <div key={this.state.attempt}>{this.props.children}</div>;
  }
}

export function ViewPanel(props: IDockviewPanelProps<ViewPanelParams>): ReactElement {
  const panelId = props.api.id;
  const fromStore = useAppSelector((s) => selectPanels(s).find((p) => p.id === panelId));
  const descriptor: ViewPanelDescriptor =
    props.params?.descriptor ??
    fromStore ?? { id: panelId, kind: "panel", title: panelId };
  const byPanel = descriptor.panelId ? BODY_BY_PANEL[descriptor.panelId] : undefined;
  const render = byPanel ?? BODY_BY_KIND[descriptor.kind] ?? BODY_BY_KIND.panel!;
  return (
    <div className="view-panel">
      <PanelErrorBoundary panelId={panelId}>{render({ descriptor, panelId })}</PanelErrorBoundary>
    </div>
  );
}
