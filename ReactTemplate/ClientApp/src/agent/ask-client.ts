// ----------------------------------------------------- ask client
// The shell's client for the Ask endpoint (Dec 24, 2026) — part
// of the PanelHost library (see LIBRARY.md). Posts a prompt to
// POST /Agent/Ask, then applies the response in the session:
//
//   - calls: data operations the server already executed through
//     the dispatcher (display only);
//   - directives: panel actions the server recorded — executed
//     HERE through ask-panels (the openers, the facade, the
//     registered panel handles), so an Ask-driven panel opening
//     is the same focus-or-create path a launcher click takes;
//   - pendingConfirmation: a server-side write the gate held —
//     the caller shows it and, on confirm, resubmits with
//     confirmed + confirmOperation;
//   - held panel updates come back from executeDirective the
//     same way (the shell-side gate mirror).
//
// The settings the gate needs are pulled ONCE at startup from
// GET /Agent/Ask (the discovery shape) and refreshed from every
// Ask response's settings snapshot.
//
// NEW file (Dec 24, 2026, Ask layer). Reintegration inventory:
// DELIVERY-ask-layer.md, "For Copilot reintegration".

import { handleMvcUnauthorized, mvcBaseUrl } from "../panels/mvc-core";
import { libraryLog } from "../store/log";
import { DEFAULT_ASK_SETTINGS, type AskSettings } from "./ask-core";
import {
  executeDirective,
  type AskDirective,
  type DirectiveOutcome,
  type OpenPanelInfo,
} from "./ask-panels";

export interface AskCallRecord {
  operation: string;
  write: boolean;
  ok: boolean;
  result?: unknown;
  error?: string;
  details?: unknown;
}

export interface AskResponse {
  ok: boolean;
  configured: boolean;
  reply?: string;
  error?: string;
  calls?: AskCallRecord[];
  directives?: AskDirective[];
  pendingConfirmation?: {
    operation: string;
    parameters: Record<string, unknown>;
    reason: string;
  } | null;
  validationErrors?: Record<string, string[]> | null;
  settings?: AskSettings;
  /** A raw-SELECT result (Dec 24, 2026): the Ask layer ran the
   * pasted SELECT read-only and returns the complete result
   * set (no cap) for the panel to render as a table. */
  table?: { columns: string[]; rows: unknown[][] } | null;
}

export interface AskDiscovery {
  configured: boolean;
  provider: string | null;
  settings: AskSettings;
  entities: { key: string; title: string }[];
  operations: string[];
}

let cachedSettings: AskSettings = DEFAULT_ASK_SETTINGS;
let discoveryDone: Promise<AskDiscovery | null> | null = null;
let updatableByCache: Promise<Record<string, readonly string[]>> | null = null;

/** Entity-level access (entity key → roles that may update it),
 * read once from the agent contract's entities — the gate's
 * entity-level path needs it, and the contract is its home. */
export function loadUpdatableBy(
  base: string = mvcBaseUrl(),
): Promise<Record<string, readonly string[]>> {
  if (!updatableByCache) {
    updatableByCache = (async () => {
      try {
        const res = await fetch(`${base}/Agent/Contract`, { credentials: "include" });
        if (!res.ok) return {};
        const data = (await res.json()) as {
          entities?: { key: string; updatableBy?: string[] }[];
        };
        const out: Record<string, readonly string[]> = {};
        for (const e of data.entities ?? []) out[e.key] = e.updatableBy ?? [];
        return out;
      } catch {
        return {};
      }
    })();
  }
  return updatableByCache;
}

/** The gate settings as last seen (discovery or an Ask
 * response); the defaults until the first fetch lands. */
export function askSettings(): AskSettings {
  return cachedSettings;
}

/** Pull the discovery shape once at startup: configured?,
 * provider, gate settings, and the entity/operation surface.
 * A failed fetch leaves the defaults in place (Ask then answers
 * through the POST path's own error shape). */
export function loadAskDiscovery(base: string = mvcBaseUrl()): Promise<AskDiscovery | null> {
  if (!discoveryDone) {
    discoveryDone = (async () => {
      try {
        const res = await fetch(`${base}/Agent/Ask`, { credentials: "include" });
        if (handleMvcUnauthorized(res.status, base)) return null;
        if (!res.ok) return null;
        const data = (await res.json()) as AskDiscovery;
        if (data.settings) cachedSettings = data.settings;
        return data;
      } catch {
        return null;
      }
    })();
  }
  return discoveryDone;
}

export interface AskSubmit {
  prompt: string;
  role: string;
  confirmed?: boolean;
  confirmOperation?: { operation: string; parameters: Record<string, unknown> } | null;
  /** An image attached to the prompt (paste/attach in the Ask
   * panel, Dec 24, 2026): sent as a data URL; the server
   * attaches it to the prompt message as image content through
   * IChatClient. */
  image?: { dataUrl: string; name?: string } | null;
  /** An Excel (.xlsx) / Word (.docx) file attached to the
   * prompt (Dec 24, 2026): sent as a data URL; the server
   * parses it — the content feeds the prompt as text, or with
   * importEntity set the rows import through the schema
   * mapping + the contract write path. */
  file?: { dataUrl: string; name: string; importEntity?: string } | null;
}

export async function postAsk(
  submit: AskSubmit,
  base: string = mvcBaseUrl(),
): Promise<AskResponse> {
  let data: AskResponse;
  try {
    const res = await fetch(`${base}/Agent/Ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        prompt: submit.prompt,
        role: submit.role,
        confirmed: submit.confirmed ?? false,
        confirmOperation: submit.confirmOperation ?? null,
        image: submit.image ?? null,
        file: submit.file ?? null,
      }),
    });
    if (handleMvcUnauthorized(res.status, base)) {
      throw new Error("Not signed in — the sign-in page is opening.");
    }
    data = (await res.json()) as AskResponse;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    libraryLog("error", `Ask dispatch failed for "${submit.prompt}": ${message}.`);
    throw error;
  }
  if (data.settings) cachedSettings = data.settings;
  libraryLog(
    "ask",
    `Ask "${submit.prompt}" (role ${submit.role}) → ${(data.calls ?? []).length} call(s), ${(data.directives ?? []).length} directive(s)${data.pendingConfirmation ? `, 1 held for confirmation (${data.pendingConfirmation.operation})` : ""}.`,
  );
  if (!data.ok && data.error) {
    libraryLog("error", `Ask answered with an error for "${submit.prompt}": ${data.error}.`);
  }
  return data;
}

export interface AppliedAsk {
  /** Display lines for the Ask transcript. */
  lines: string[];
  outcomes: DirectiveOutcome[];
  /** A panel update the shell-side gate held: resubmit the same
   * directive with confirmed=true to run it. */
  heldDirective?: AskDirective;
  /** A raw-SELECT result table, passed through for rendering. */
  table?: { columns: string[]; rows: unknown[][] } | null;
}

/** Execute a response's directives in order, in the session. */
export async function applyAskResponse(
  response: AskResponse,
  ctx: {
    openPanels: readonly OpenPanelInfo[];
    role: string;
    updatableBy: Readonly<Record<string, readonly string[]>>;
    confirmed?: boolean;
  },
): Promise<AppliedAsk> {
  const lines: string[] = [];
  const outcomes: DirectiveOutcome[] = [];
  let heldDirective: AskDirective | undefined;
  if (response.reply) lines.push(response.reply);
  for (const directive of response.directives ?? []) {
    const outcome = await executeDirective(directive, {
      openPanels: ctx.openPanels,
      role: ctx.role,
      updatableBy: ctx.updatableBy,
      settings: response.settings ?? cachedSettings,
      confirmed: ctx.confirmed ?? false,
    });
    outcomes.push(outcome);
    lines.push(outcome.text);
    if (outcome.held) heldDirective = outcome.held.directive;
  }
  return { lines, outcomes, heldDirective, table: response.table ?? null };
}
