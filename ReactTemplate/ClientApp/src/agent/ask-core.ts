// ------------------------------------------------------ ask core
// The Ask layer's pure logic (Dec 24, 2026) — part of the
// PanelHost library (see LIBRARY.md): no React, no DOM, no store
// imports, so every rule is unit-testable and the file lifts into
// a Dashboard-based host unchanged. The browser executor
// (ask-panels.ts) and the HTTP client (ask-client.ts) build on
// these functions; the server mirrors the gate (ReactTemplate's
// Agent/AskGate.cs) — the two implementations state the same rule
// from the same settings shape.

/** The PanelHost library version (LIBRARY.md carries the
 * boundary and the inclusion/upgrade procedures). */
export const PANELHOST_LIBRARY_VERSION = "0.7.4";

export type AskExportFormat = "xlsx" | "docx" | "pdf";

export interface CurrentPanelExportRequest {
  format: AskExportFormat | null;
  requestedFormat: string | null;
}

/** Recognize explicit exports of the displayed/current panel so
 * Ask can use its live client-side filter and column state. */
export function parseCurrentPanelExportRequest(text: string): CurrentPanelExportRequest | null {
  if (/\b(?:do\s+not|don['’]t|never|no\s+need\s+to|not)\b[^.!?]{0,48}\b(?:export|download|save|generate)\b/i.test(text)) {
    return null;
  }
  if (!/\b(?:export|download|save|generate)\b/i.test(text)) return null;
  if (!/\b(?:this|current|active|displayed|shown)\s+(?:table|list|results?|panel|data)\b/i.test(text)) {
    return null;
  }
  const match = /\b(excel|xlsx|spreadsheet|pdf|word|docx|csv)\b/i.exec(text);
  const requestedFormat = match?.[1]?.toLowerCase() ?? null;
  const format: AskExportFormat | null = requestedFormat === "excel" || requestedFormat === "xlsx" || requestedFormat === "spreadsheet"
    ? "xlsx"
    : requestedFormat === "pdf"
      ? "pdf"
      : requestedFormat === "word" || requestedFormat === "docx"
        ? "docx"
        : null;
  return { format, requestedFormat };
}

export function panelExportReadyText(
  title: string,
  format: AskExportFormat,
  receipt: {
    fileName: string;
    rowCount: number;
    columnCount: number;
    chartIncluded?: boolean;
    chartOmissionReason?: string;
  },
): string {
  const label = format === "xlsx" ? "Excel" : format === "docx" ? "Word" : "PDF";
  const chartNote = receipt.chartIncluded === false
    ? ` The chart visualization was omitted (${receipt.chartOmissionReason ?? "the selected mapping is not supported"}); the file contains the filtered table data.`
    : "";
  return `Export ready: ${title} was generated as ${label} (${receipt.fileName}). It contains ${receipt.rowCount} rows across ${receipt.columnCount} displayed columns — all rows matching the active filters, not a paged subset.${chartNote}`;
}
//
// Contents:
//   - the Ask SETTINGS shape + defaults (the gate is a setting
//     pulled at startup, never a hardcoded policy);
//   - the three PANEL CATEGORIES and which Ask verbs each
//     category supports (toolbar richness follows the category);
//   - panel ADDRESSING: resolve a spoken/typed panel NAME to an
//     open panel or a manifest entity (never a hardcoded list);
//   - the manifest-driven SURFACE (entities + operations Ask
//     knows about — the same declaration the launcher's dynamic
//     section renders);
//   - the FORM FIELD MODEL + bulk operations (one call over the
//     whole field set — forms may have hundreds of fields);
//   - the VALIDATION readout: a fragment's validation spans →
//     structured field -> messages;
//   - the GATE mirror for panel saves.
//
// NEW file (Dec 24, 2026, Ask layer). Reintegration inventory:
// DELIVERY-ask-layer.md, "For Copilot reintegration".

import type { MvcPanelEntity } from "../panels/mvc-manifest";

// ---------------------------------------------------------- settings

/** The Ask gate settings, pulled at startup from the server's
 * discovery response (GET /Agent/Ask) — the same shape the server
 * binds from its Ask configuration section. */
export interface AskSettings {
  requireConfirmationForUpdates: boolean;
  confirmerRole: string;
  saveConfirmationDialog: boolean;
  /** The Ask surface's visibility: "shown" | "deemphasized" |
   * "hidden" (see askSurfaceMode). */
  surface: string;
}

/** The defaults, matching the server's: updates require
 * confirmation; the confirmer is the supervisor role; the save
 * confirmation dialog shows when the gate applies. */
export const DEFAULT_ASK_SETTINGS: AskSettings = {
  requireConfirmationForUpdates: true,
  confirmerRole: "supervisor",
  saveConfirmationDialog: true,
  surface: "shown",
};

/** The Ask VISIBILITY flag (Dec 24, 2026): the Ask surface is
 * designed in from the beginning (retrofitting it after the
 * panels are designed is the known failure), but it sits behind
 * this startup setting — "shown" (present, the default),
 * "deemphasized" (a compact toggle until expanded), or "hidden"
 * (not rendered) — so it can stay quiet until the prompt
 * engineering is finalized. Unknown values read as "shown". */
export type AskSurfaceMode = "shown" | "deemphasized" | "hidden";

export function askSurfaceMode(settings: AskSettings): AskSurfaceMode {
  const value = (settings.surface ?? "").trim().toLowerCase();
  return value === "deemphasized" || value === "hidden" ? value : "shown";
}

// -------------------------------------------------------- categories

/** The three canonical panel categories (Ojas, Dec 24, 2026).
 * Toolbar richness — and therefore the Ask verb surface —
 * follows the category:
 *   - "predefined": built-in / SQL-defined panels (the Dashboard
 *     chart panels): FULL toolbar — edit relationships, filter,
 *     refresh, chart buttons, query editing/design.
 *   - "mvc": manifest/MVC-action form panels (the Contacts-style
 *     forms): SIMPLE toolbar; the form verbs live here.
 *   - "direct": direct entity panels — the referenced entities of
 *     a master entity, driven by the entity-relationship JSON:
 *     master fields then referenced fields, with FILTERS,
 *     refresh and QUERY DESIGN modeled on the chart panels'
 *     toolbar (no form verbs — navigation instead). */
export type PanelCategory = "predefined" | "mvc" | "direct";

/** Every verb the Ask panel tools can name. */
export type PanelVerb =
  | "open"
  | "close"
  | "focus"
  | "scroll"
  | "scrollToTop"
  | "scrollToLeft"
  | "refresh"
  | "openFirstRecord"
  | "highlightField"
  | "changeField"
  | "bulkUpdate"
  | "clearFields"
  | "resetFields"
  | "save"
  | "cancel"
  | "readValidationErrors"
  | "filter"
  | "editQuery"
  | "editRelationships"
  | "openRelated"
  | "createRelated";

const COMMON_VERBS: PanelVerb[] = ["open", "close", "focus", "scroll", "scrollToTop", "scrollToLeft", "refresh"];

const VERBS_BY_CATEGORY: Record<PanelCategory, PanelVerb[]> = {
  predefined: [...COMMON_VERBS, "filter", "editQuery", "editRelationships"],
  mvc: [
    ...COMMON_VERBS,
    "openFirstRecord",
    "highlightField",
    "changeField",
    "bulkUpdate",
    "clearFields",
    "resetFields",
    "save",
    "cancel",
    "readValidationErrors",
  ],
  direct: [...COMMON_VERBS, "filter", "editQuery", "openRelated", "createRelated"],
};

/** Whether a verb is available on a panel of this category. */
export function verbAllowed(category: PanelCategory, verb: PanelVerb): boolean {
  return VERBS_BY_CATEGORY[category].includes(verb);
}

export function verbsForCategory(category: PanelCategory): PanelVerb[] {
  return [...VERBS_BY_CATEGORY[category]];
}

/** The category of a panel from its descriptor identity: MVC
 * bodies are the mvc category; direct entity panels are the
 * direct category — their panel key is "direct-entity" and
 * their ids are "view-direct-<entity>" (direct-entity-core's
 * directEntityPanelId; the bare "direct-" prefix is also
 * accepted for hosts that mint ids that way); everything else
 * the shell hosts is a predefined (built-in) panel. Hosts with
 * more categories extend this one function — addressing and
 * verbs all flow from it. (Dec 24, 2026, ask/layout round: the
 * "view-direct-" / panel-key cases were added when the
 * title-bar tint work found real direct panels classifying as
 * predefined — their ids never carried the bare prefix.) */
export function categoryForPanelId(panelId: string, panelKey?: string): PanelCategory {
  if (panelKey === "direct-entity" || panelId.startsWith("direct-") || panelId.startsWith("view-direct-")) {
    return "direct";
  }
  if (
    panelKey === "mvc-master" ||
    panelKey === "mvc-edit" ||
    panelKey === "mvc-contacts" ||
    panelKey === "mvc-contact-edit" ||
    panelId.startsWith("view-mvc-") ||
    panelId.startsWith("mvc-edit-") ||
    panelId === "view-mvc-contacts" ||
    panelId.startsWith("mvc-contact-edit-")
  ) {
    return "mvc";
  }
  return "predefined";
}

/** The title-bar tint for a panel's category (Dec 24, 2026,
 * Ojas's spec, LIGHT shades): predefined panels keep the
 * standard title bar (no tint class); MVC-based panels get a
 * light blue tint; direct entity panels a light green tint.
 * The binding's tab component applies this class to the tab;
 * shell.css carries the shades. Pure so the mapping is pinned
 * by tests, not by rendering. */
export function tabTintClassForPanel(panelId: string, panelKey?: string): string {
  const category = categoryForPanelId(panelId, panelKey);
  if (category === "mvc") return "tab-tint-mvc";
  if (category === "direct") return "tab-tint-direct";
  return "";
}

// --------------------------------------------------------- addressing

/** A panel Ask can address: an open panel, or a manifest entity
 * (addressable before it is open — opening it is a verb). */
export interface AddressablePanel {
  panelId: string;
  /** The display name a user would say: the panel title or the
   * manifest entity title. */
  name: string;
  category: PanelCategory;
  /** The manifest entity key, for entity-backed panels. */
  entityKey?: string;
  /** Whether the panel is currently open. */
  open: boolean;
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Resolve a panel NAME to an addressable panel: exact panel id,
 * exact title, the entity title/key of a manifest entity, or a
 * unique partial title match — in that order. Resolution runs
 * over the manifest entities + the open panels the caller passes;
 * there is no hardcoded panel list anywhere in Ask. Returns null
 * when nothing (or more than one partial candidate) matches —
 * the caller answers with the Dashboard-style refusal. */
export function resolvePanelName(
  name: string,
  panels: readonly AddressablePanel[],
): AddressablePanel | null {
  const wanted = normalizeName(name);
  if (!wanted) return null;
  const byId = panels.find((p) => p.panelId === name.trim());
  if (byId) return byId;
  const byTitle = panels.find((p) => normalizeName(p.name) === wanted);
  if (byTitle) return byTitle;
  const byEntity = panels.find(
    (p) => p.entityKey === wanted || (p.entityKey && normalizeName(p.entityKey) === wanted),
  );
  if (byEntity) return byEntity;
  const partial = panels.filter((p) => normalizeName(p.name).includes(wanted));
  return partial.length === 1 ? partial[0] : null;
}

/** The Dashboard Ask's refusal style, kept: name what could not
 * be matched and how to see the list. */
export function panelNotFoundText(panels: readonly AddressablePanel[]): string {
  const names = panels.map((p) => p.name).join(", ");
  return `I couldn't match that to a panel title. Open or known panels: ${names}. Ask me "panels" to see the list.`;
}

// ------------------------------------------------------------ surface

/** The Ask surface derived from the manifest entities — the
 * SAME declaration the launcher's dynamic section renders, so a
 * manifest change updates the menu and Ask's world together. */
export interface AskSurface {
  entities: { key: string; title: string }[];
  /** Contract operation names, per entity: search/open/save/delete. */
  operations: string[];
  /** Panel-directive tools (executed by the shell). */
  panelTools: string[];
}

export const ASK_PANEL_TOOLS = [
  "open_create_panel",
  "open_record_panel",
  "open_master_panel",
  "panel_action",
  "panel_bulk_update",
  "panel_clear_fields",
  "panel_reset_fields",
  "panel_read_validation_errors",
] as const;

export function askSurfaceFromEntities(entities: readonly MvcPanelEntity[]): AskSurface {
  return {
    entities: entities.map((e) => ({ key: e.key, title: e.title })),
    operations: entities.flatMap((e) => [
      `${e.key}.search`,
      `${e.key}.open`,
      `${e.key}.save`,
      `${e.key}.delete`,
    ]),
    panelTools: [...ASK_PANEL_TOOLS],
  };
}

// -------------------------------------------------------- field model

/** One field of a rendered form, as the bulk operations see it.
 * The field set derives from the RENDERED FORM (ask-panels reads
 * the live DOM), never from a hardcoded schema — a form with
 * hundreds of fields is one of these arrays, handled in one
 * call. Survey/radio/select/checkbox fields are ordinary entries
 * (set by value / checked); signature pads are the documented
 * manual exception and are not modeled. */
export interface FormFieldModel {
  name: string;
  label: string;
  /** input type / select / textarea. */
  type: string;
  value: string;
  /** The value the form rendered with — resetFields' target. */
  defaultValue: string;
  checked?: boolean;
  defaultChecked?: boolean;
  options?: string[];
}

export interface BulkUpdateResult {
  fields: FormFieldModel[];
  applied: string[];
  unknown: string[];
}

/** Bulk update: ONE call carrying a field->value map over the
 * panel's whole field set. Unknown field names are reported, not
 * silently dropped; known fields are set by value (checkboxes by
 * truthiness). */
export function applyBulkUpdate(
  fields: readonly FormFieldModel[],
  values: Readonly<Record<string, string>>,
): BulkUpdateResult {
  const known = new Set(fields.map((f) => f.name));
  const unknown = Object.keys(values).filter((k) => !known.has(k));
  const applied: string[] = [];
  const next = fields.map((f) => {
    if (!(f.name in values)) return f;
    applied.push(f.name);
    const v = values[f.name];
    if (f.type === "checkbox") {
      return { ...f, checked: v === "true" || v === "on" || v === "1" };
    }
    return { ...f, value: v };
  });
  return { fields: next, applied, unknown };
}

/** Resolve a spoken/typed field reference to the form's actual
 * field NAME (Dec 25, 2026): exact name, then case-insensitive
 * name, then case-insensitive LABEL. Ask directives name fields
 * the way a person (or the contract) does — "phone" — while the
 * rendered form's controls carry the view model's names
 * ("Phone"); the executor remaps through this before writing,
 * so the two vocabularies meet without either side hardcoding
 * the other. Returns null when nothing matches (the caller
 * reports the form's real fields). */
export function resolveFormFieldName(
  fields: readonly FormFieldModel[],
  wanted: string,
): string | null {
  const exact = fields.find((f) => f.name === wanted);
  if (exact) return exact.name;
  const lowered = wanted.trim().toLowerCase();
  if (!lowered) return null;
  const byName = fields.find((f) => f.name.toLowerCase() === lowered);
  if (byName) return byName.name;
  const byLabel = fields.find((f) => f.label.trim().toLowerCase() === lowered);
  return byLabel ? byLabel.name : null;
}

/** Clear every field in one call (checkboxes unchecked). */
export function clearAllFields(fields: readonly FormFieldModel[]): FormFieldModel[] {
  return fields.map((f) =>
    f.type === "checkbox" ? { ...f, checked: false } : { ...f, value: "" },
  );
}

/** Reset every field to its rendered default in one call. */
export function resetToDefaults(fields: readonly FormFieldModel[]): FormFieldModel[] {
  return fields.map((f) => ({
    ...f,
    value: f.defaultValue,
    checked: f.defaultChecked ?? f.checked,
  }));
}

// --------------------------------------------------------- validation

/** Decode the handful of HTML entities Razor emits in validation
 * messages. */
function decodeEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** The hands-free validation readout: a panel-mode save that
 * fails validation returns the form fragment with Razor
 * validation spans (data-valmsg-for="<field>", the message as
 * text when the span carries the error class). Parse them into
 * structured field -> messages data an Ask response (or a voice
 * readout) can carry verbatim. */
export function parseValidationErrors(fragmentHtml: string): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  const spanRe =
    /<span[^>]*data-valmsg-for="([^"]+)"[^>]*>([\s\S]*?)<\/span>/gi;
  let match: RegExpExecArray | null;
  while ((match = spanRe.exec(fragmentHtml)) !== null) {
    const [, field, inner] = match;
    const text = decodeEntities(inner.replace(/<[^>]+>/g, "")).trim();
    if (!text) continue;
    (errors[field] ??= []).push(text);
  }
  return errors;
}

export function hasValidationErrors(errors: Record<string, string[]>): boolean {
  return Object.values(errors).some((list) => list.length > 0);
}

/** The readout as one hearable sentence per field. */
export function validationReadout(errors: Record<string, string[]>): string {
  return Object.entries(errors)
    .map(([field, messages]) => `${field}: ${messages.join("; ")}`)
    .join(". ");
}

// --------------------------------------------------------------- gate

export interface GateDecision {
  allowed: boolean;
  needsDialog: boolean;
  reason: string;
}

/** The settings-driven confirmation gate for Ask-driven updates
 * (panel saves and field writes), mirroring the server's
 * AskGate.Evaluate rule-for-rule from the same settings:
 * gate off → allowed; the confirmer role or entity-level access
 * (the entity is updatable for the caller's role) → allowed
 * (dialog per settings; an explicit confirmation from such a
 * caller skips the dialog); otherwise HELD — including a
 * confirmation attempted by a caller with neither standing
 * (Dec 24, 2026: a regular user's sign-in cannot satisfy the
 * supervisor confirmation gate). The rule is a SETTING, not a
 * hardcoded policy. */
export function evaluateGate(
  settings: AskSettings,
  role: string,
  entityUpdatableBy: readonly string[],
  confirmed: boolean,
): GateDecision {
  if (!settings.requireConfirmationForUpdates) {
    return {
      allowed: true,
      needsDialog: false,
      reason: "The gate is off: updates do not require confirmation.",
    };
  }
  const isConfirmer = role.trim().toLowerCase() === settings.confirmerRole.trim().toLowerCase();
  const hasEntityAccess = entityUpdatableBy.some((r) => r.toLowerCase() === role.trim().toLowerCase());
  if (isConfirmer || hasEntityAccess) {
    if (confirmed) {
      return { allowed: true, needsDialog: false, reason: "Confirmed: the update was explicitly confirmed." };
    }
    return isConfirmer
      ? {
          allowed: true,
          needsDialog: settings.saveConfirmationDialog,
          reason: `The caller has the confirmer role (${settings.confirmerRole}).`,
        }
      : {
          allowed: true,
          needsDialog: settings.saveConfirmationDialog,
      reason: "Entity-level access: this entity is updatable for the caller's role.",
    };
  }
  return {
    allowed: false,
    needsDialog: settings.saveConfirmationDialog,
    reason: `Updates require confirmation by the ${settings.confirmerRole} role or entity-level access; neither applies, so the update is held.`,
  };
}
