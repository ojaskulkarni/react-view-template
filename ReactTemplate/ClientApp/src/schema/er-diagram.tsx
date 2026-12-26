// --------------------------------------------------- er diagram
// The Entity Diagram panel (Dec 24, 2026, Phase 3): a
// NEIGHBORHOOD view over the canonical schema — the selected
// entity and its directly related entities as boxes, the
// relations between them as labeled connectors
// (field → referencesEntity). Interactions:
//
//   - search-to-jump: the search box finds an entity by key,
//     title, or table; picking a result makes it the selection;
//   - expand: clicking a collapsed node adds the next ring
//     around it (er-diagram-core's neighborhood rule); clicking
//     the selected node again collapses back to its ring;
//   - open: a node's Open button (or a double-click) opens the
//     entity's panel — the MVC master when the entity is hosted
//     (mvcEntity set), the direct entity panel otherwise
//     (schema-openers' category rule).
//
// The graph math is the pure er-diagram-core.ts; this body is
// the thin shell, following diagnostics.tsx's pattern.
//
// NEW file (Dec 24, 2026).

import { useMemo, useState, type ReactElement } from "react";
import { DirectEntityBody } from "./direct-entity";
import { directEntityPanelId } from "./direct-entity-core";
import { getEntitySchema } from "./entity-schema";
import { buildNeighborhood, searchEntities, type ErNode } from "./er-diagram-core";
import { openSchemaEntity } from "./schema-openers";
import { PanelStatusLine } from "../panels/mvc-bodies";
import { enqueueSchemaRefresh } from "../panels/refresh-queue";
import { runSchemaRefreshFromServer } from "./schema-refresh-run";
import { SCHEMA_QUEUE_KEY } from "../store/refreshQueueSlice";
import { selectShellVisibility } from "../store/layoutSlice";
import { useAppSelector } from "../store/store";

export function ErDiagramBody(): ReactElement {
  const doc = getEntitySchema();
  const [selectedKey, setSelectedKey] = useState<string>(doc.entities[0]?.key ?? "");
  const [expandedKeys, setExpandedKeys] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState("");
  // The shell VISIBILITY state (Dec 25, 2026): a node's Open
  // action is DISABLED while the category it would open is
  // hidden — the direct-panel open for a non-hosted entity
  // while Direct Entity is hidden, the MVC master open for a
  // hosted one while MVC is hidden. The diagram itself stays
  // fully usable (search, expand, relations); the openers
  // no-op a hidden open as the second line (schema-openers /
  // openers), this is the honest surface for it.
  const visibility = useAppSelector(selectShellVisibility);

  const graph = useMemo(
    () => buildNeighborhood(doc, selectedKey, expandedKeys),
    [doc, selectedKey, expandedKeys],
  );
  const matches = useMemo(() => searchEntities(doc, query), [doc, query]);

  const jumpTo = (key: string) => {
    setSelectedKey(key);
    setExpandedKeys(new Set());
    setQuery("");
  };

  const onNodeClick = (node: ErNode) => {
    if (node.key === selectedKey) {
      // Clicking the selection recenters on it alone.
      setExpandedKeys(new Set());
      return;
    }
    if (!node.expanded) {
      setExpandedKeys((prev) => new Set(prev).add(node.key));
    }
    setSelectedKey(node.key);
  };

  return (
    <section className="panel-section view-panel-body">
      <div className="section-banner">Entity diagram</div>
      <div style={{ display: "flex", gap: 8, margin: "10px 0", flexWrap: "wrap" }}>
        <input
          type="search"
          className="form-control form-control-sm"
          style={{ maxWidth: 260 }}
          placeholder="Search entities — key, title, or table"
          aria-label="Search entities"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="form-select form-select-sm w-auto"
          aria-label="Selected entity"
          value={selectedKey}
          onChange={(e) => jumpTo(e.target.value)}
        >
          {doc.entities.map((e) => (
            <option key={e.key} value={e.key}>
              {e.title}
            </option>
          ))}
        </select>
        {/* The schema refresh, triggered from the shell (Dec 24,
            2026): it goes through the REFRESH QUEUE like every
            refresh — this panel's status line (the schema queue
            key's status) shows queued / refreshing / updated /
            failed, and the panel stays usable meanwhile. */}
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          onClick={() => enqueueSchemaRefresh(() => runSchemaRefreshFromServer())}
        >
          Refresh schema
        </button>
      </div>
      <PanelStatusLine panelId="er-diagram" queueKey={SCHEMA_QUEUE_KEY} />
      {query.trim() !== "" && (
        <ul className="er-search-results" style={{ listStyle: "none", paddingLeft: 0 }}>
          {matches.length === 0 && <li className="sub">No entities match “{query}”.</li>}
          {matches.map((e) => (
            <li key={e.key}>
              <button type="button" className="link-btn" onClick={() => jumpTo(e.key)}>
                {e.title}
              </button>{" "}
              <span className="sub">
                {e.key} · {e.schema}.{e.table}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="er-nodes" style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "10px 0" }}>
        {graph.nodes.map((node) => (
          <div
            key={node.key}
            className={node.key === selectedKey ? "er-node er-node-selected" : "er-node"}
            style={{
              border: node.key === selectedKey ? "2px solid #4e79a7" : "1px solid #999",
              borderRadius: 6,
              padding: "6px 10px",
              minWidth: 150,
            }}
          >
            <button
              type="button"
              className="link-btn"
              title={node.expanded ? "Recenter on this entity" : "Expand this entity's neighborhood"}
              onClick={() => onNodeClick(node)}
              onDoubleClick={() => openSchemaEntity(doc, node.key)}
            >
              <strong>{node.title}</strong>
            </button>
            <div className="sub">
              {node.key} · {node.table}
            </div>
            <div className="sub">
              {node.mvcEntity ? `MVC panel: ${node.mvcEntity}` : "Direct entity panel"}
              {node.hasMore ? " · more neighbors…" : ""}
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-primary"
              disabled={node.mvcEntity ? !visibility.mvc : !visibility.direct}
              title={
                node.mvcEntity
                  ? visibility.mvc
                    ? undefined
                    : "MVC panels are hidden in this shell (layout menu → Show: MVC panels)"
                  : visibility.direct
                    ? undefined
                    : "Direct entity panels are hidden in this shell (layout menu → Show: Direct entity panels)"
              }
              onClick={() => openSchemaEntity(doc, node.key)}
            >
              Open panel
            </button>
          </div>
        ))}
      </div>
      <h4 style={{ fontSize: 13 }}>Relations</h4>
      {graph.edges.length === 0 ? (
        <p className="sub">No relations inside this neighborhood.</p>
      ) : (
        <ul style={{ fontSize: 12 }}>
          {graph.edges.map((edge) => (
            <li key={edge.label}>
              <code>{edge.label}</code>
            </li>
          ))}
        </ul>
      )}
      {selectedKey && (
        <div style={{ marginTop: 14 }}>
          <h4 style={{ fontSize: 13 }}>Selected entity data</h4>
          <p className="sub">Schema-backed filters, fields, list and chart for {doc.entities.find((e) => e.key === selectedKey)?.title ?? selectedKey}.</p>
          <DirectEntityBody
            key={selectedKey}
            dataViewOnly
            settingsKey={directEntityPanelId(selectedKey, null)}
            panelId="view-er-diagram"
            descriptor={{ id: `er-diagram-data-${selectedKey}`, kind: "panel", title: `Entity data: ${selectedKey}`, panelId: "direct-entity", recordKind: selectedKey }}
          />
        </div>
      )}
      <p className="sub">
        Click a box to expand its neighborhood; Open panel goes to the entity&rsquo;s panel (its MVC master when
        hosted, the direct entity panel otherwise).
      </p>
    </section>
  );
}
