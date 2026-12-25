// ------------------------------------------------ panel events
// The shell's end of the server PUSH channel (Dec 24, 2026):
// a native WebSocket to the MVC app's /Panels/Events endpoint
// (ASP.NET Core WebSockets — no SignalR, per Ojas's direction;
// the pattern follows PayLedger's Dec 24 push: notifications
// only, refetch over HTTP).
//
// The server pushes a lightweight change NOTIFICATION —
// { entity, event } in the manifest's changedEvent vocabulary,
// no data payload — whenever a write lands on the server
// (panel form posts and Ask writes alike; both funnel through
// the server's repositories, which notify). The shell answers
// by publishing the change on the buses below: MVC masters
// (manifest bus) reload immediately — action loads are never
// queued — while direct entity panels (schema bus) enqueue
// their load through the REFRESH QUEUE, the queue's scope.
// Panels always refetch over the normal HTTP path; a push
// never carries data.
//
// Resilience: a dropped socket reconnects after a delay
// (single timer; the shell keeps working without push — the
// changed-event path via HX-Trigger still covers the shell's
// own writes). Malformed or unknown notifications are ignored
// and logged, never thrown.
//
// NEW file (Dec 24, 2026).

import { libraryLog } from "../store/log";
import { mvcBaseUrl, mvcEntityFor, notifyMvcChanged } from "./mvc-core";

/** How long to wait before reconnecting a dropped socket. */
export const PANEL_EVENTS_RECONNECT_MS = 5000;

interface PanelEventMessage {
  entity: string;
  event: string;
}

/** Parse one push message. Returns null for anything that is
 * not a well-formed change notification. */
export function parsePanelEventMessage(data: unknown): PanelEventMessage | null {
  if (typeof data !== "string") return null;
  try {
    const parsed = JSON.parse(data) as Partial<PanelEventMessage>;
    if (typeof parsed.entity !== "string" || parsed.entity === "") return null;
    if (typeof parsed.event !== "string" || parsed.event === "") return null;
    return { entity: parsed.entity, event: parsed.event };
  } catch {
    return null;
  }
}

// ------------------------------------------------- schema bus
// Direct entity panels host schema entities that may have no
// manifest entry (account, payPeriod, …): their change signal
// cannot ride the manifest bus, so push notifications ALSO
// publish on this schema-keyed bus. Direct panels subscribe
// with their entity key and answer by enqueueing their load
// through the refresh queue (chart/direct loads are the
// queue's scope — see refreshQueueSlice.ts).

type SchemaChangedListener = () => void;
const schemaBuses = new Map<string, Set<SchemaChangedListener>>();

export function subscribeSchemaChanged(schemaKey: string, listener: SchemaChangedListener): () => void {
  let bus = schemaBuses.get(schemaKey);
  if (!bus) {
    bus = new Set();
    schemaBuses.set(schemaKey, bus);
  }
  bus.add(listener);
  return () => {
    bus.delete(listener);
  };
}

function notifySchemaChanged(schemaKey: string): void {
  const bus = schemaBuses.get(schemaKey);
  if (!bus) return;
  for (const listener of bus) listener();
}

/**
 * Handle one push message. Two publications, matching the two
 * panel families (Dec 24, 2026 scope rules):
 *
 *   - the SCHEMA bus, keyed by the notification's entity name —
 *     direct entity panels subscribed to it enqueue their load
 *     through the refresh queue;
 *   - the MANIFEST changed bus, when the entity resolves in
 *     the manifest and the event is its changedEvent — MVC
 *     masters subscribed to it reload IMMEDIATELY (action loads
 *     are never queued).
 *
 * Returns true when the notification was applied on either
 * path (a manifest match, or the "{key}:changed" convention
 * the server uses for schema-only entities).
 */
export function handlePanelEventMessage(data: unknown): boolean {
  const message = parsePanelEventMessage(data);
  if (!message) {
    libraryLog("error", "Panel push: ignored a malformed change notification.");
    return false;
  }
  notifySchemaChanged(message.entity);
  const schemaApplied = message.event === `${message.entity}:changed`;

  const entity = mvcEntityFor(message.entity);
  if (!entity) {
    if (schemaApplied) {
      libraryLog("cache", `Panel push: ${message.event} received; subscribed direct panels enqueue a refresh.`);
      return true;
    }
    libraryLog("error", `Panel push: ignored a notification for unknown entity "${message.entity}".`);
    return false;
  }
  if (entity.changedEvent !== message.event) {
    libraryLog(
      "error",
      `Panel push: ignored a notification whose event "${message.event}" is not ${entity.key}'s changedEvent "${entity.changedEvent}".`,
    );
    return schemaApplied;
  }
  libraryLog("cache", `Panel push: ${entity.changedEvent} received; subscribed panels react.`);
  notifyMvcChanged(entity);
  return true;
}

// ------------------------------------------------------- socket

let socket: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let stopped = true;

/** The push endpoint for an MVC base URL (http→ws, https→wss).
 * A same-origin (relative) base has no scheme or host of its
 * own, and a WebSocket URL must be absolute — so the scheme
 * (wss on an https page, ws otherwise) and the host come from
 * the page's own location. `loc` is injectable for tests; in
 * the browser it defaults to window.location. */
export function panelEventsUrl(
  base: string = mvcBaseUrl(),
  loc?: { protocol: string; host: string },
): string {
  if (/^https?:\/\//i.test(base)) {
    return `${base.replace(/^http/, "ws")}/Panels/Events`;
  }
  const here = loc ?? (typeof window !== "undefined" ? window.location : undefined);
  if (here) {
    const scheme = here.protocol === "https:" ? "wss:" : "ws:";
    return `${scheme}//${here.host}${base}/Panels/Events`;
  }
  return `${base}/Panels/Events`;
}

/** Open the push channel (idempotent). Called once at shell
 * startup; safe to call again after stopPanelEvents. */
export function startPanelEvents(base: string = mvcBaseUrl()): void {
  if (socket || reconnectTimer) return;
  stopped = false;
  connect(base);
}

function connect(base: string): void {
  let ws: WebSocket;
  try {
    ws = new WebSocket(panelEventsUrl(base));
  } catch (e) {
    libraryLog("error", `Panel push: could not open the socket (${e instanceof Error ? e.message : "unknown error"}); retrying later.`);
    scheduleReconnect(base);
    return;
  }
  socket = ws;
  ws.onmessage = (event) => {
    handlePanelEventMessage(event.data);
  };
  ws.onclose = () => {
    if (socket === ws) socket = null;
    if (!stopped) {
      libraryLog("cache", "Panel push: the socket closed; reconnecting shortly. Panels keep working without push.");
      scheduleReconnect(base);
    }
  };
  ws.onerror = () => {
    // onclose follows and handles the reconnect; nothing to do.
  };
}

function scheduleReconnect(base: string): void {
  if (stopped || reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (!stopped) connect(base);
  }, PANEL_EVENTS_RECONNECT_MS);
}

/** Close the push channel and stop reconnecting (tests, host
 * teardown). */
export function stopPanelEvents(): void {
  stopped = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (socket) {
    try {
      socket.close();
    } catch {
      // Already closed.
    }
    socket = null;
  }
}
