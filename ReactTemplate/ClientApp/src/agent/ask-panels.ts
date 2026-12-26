// ---------------------------------------------------- ask panels
// The browser executor for Ask panel directives (Dec 24, 2026) —
// part of the PanelHost library (see LIBRARY.md). The server Ask
// endpoint cannot move browser panels, so it returns DIRECTIVES;
// this module executes them in the session:
//
//   - Panel BODIES register a handle for their panel id: MVC
//     bodies expose form/save/refresh operations, while schema
//     chart and direct-entity bodies expose query/refresh/export.
//   - Everything else — opening, focusing, closing, scrolling —
//     goes through the facade and the openers, the same paths the
//     launcher's clicks take (focus-or-create, the dirty guard on
//     close, tabbed/docked/stacked/overlay placement alike).
//   - Addressing is ask-core's resolvePanelName over the manifest
//     entities, registered built-ins, and currently open panels; verbs are checked
//     against the panel's CATEGORY before anything runs.
//   - Field writes (change / bulk / clear / reset) read and write
//     the RENDERED form through the field model (ask-core): the
//     field set is the form's own controls, however many there
//     are — never a hardcoded schema.
//
// NEW file (Dec 24, 2026, Ask layer). Reintegration inventory:
// DELIVERY-ask-layer.md, "For Copilot reintegration".

import { libraryLog } from "../store/log";
import { facadeRef } from "../panels/facade";
import type { ExportFormat, PanelExportReceipt } from "../panels/export-client";
import { mvcEntities, type MvcPanelEntity } from "../panels/mvc-manifest";
import { mvcEditPanelId, mvcMasterPanelId } from "../panels/mvc-core";
import { mvcContactEditPanelId } from "../panels/mvc-contacts-core";
import { PANEL_REGISTRY } from "../store/layoutSlice";
import { openMvcEntityEdit, openMvcMaster, openRegisteredPanel } from "../panels/openers";
import {
  currentShellVisibility,
  shellCategoryVisible,
  SHELL_CATEGORY_LABELS,
  type ShellCategory,
} from "../panels/shell-visibility";
import {
  applyBulkUpdate,
  categoryForPanelId,
  clearAllFields,
  evaluateGate,
  parseValidationErrors,
  resetToDefaults,
  resolveFormFieldName,
  resolvePanelName,
  validationReadout,
  verbAllowed,
  verbsForCategory,
  type AddressablePanel,
  type FormFieldModel,
  type PanelVerb,
} from "./ask-core";

// ------------------------------------------------------------- handles

/** What a panel body registers so Ask and the Dockview header can
 * act on that body's live state and supported operations. */
export interface PanelHandle {
  root: () => HTMLElement | null;
  /** The rendered form's fields (edit panels). */
  getFields?: () => FormFieldModel[];
  /** Submit the panel's save form through the body's own submit
   * path; resolves with the validation errors when the save was
   * refused, or null when it went through. */
  submitSave?: () => Promise<Record<string, string[]> | null>;
  /** Reload the panel's fragment (explicit refresh). */
  refresh?: () => void | Promise<void>;
  /** Open the schema-backed query editor for this panel. */
  openQuery?: () => void;
  /** Formats this panel can export from its currently displayed data. */
  exportFormats?: readonly ExportFormat[];
  /** Generate a file from the panel's current filters and columns. */
  exportData?: (format: ExportFormat) => Promise<PanelExportReceipt>;
  /** Open the first record currently rendered by an MVC master. */
  openFirstRecord?: () => string | null;
}

const handles = new Map<string, PanelHandle>();
const handleListeners = new Set<() => void>();

function notifyPanelHandles(): void {
  handleListeners.forEach((listener) => listener());
}

export function registerPanelHandle(panelId: string, handle: PanelHandle): () => void {
  handles.set(panelId, handle);
  notifyPanelHandles();
  return () => {
    if (handles.get(panelId) === handle) {
      handles.delete(panelId);
      notifyPanelHandles();
    }
  };
}

export function panelHandle(panelId: string): PanelHandle | undefined {
  return handles.get(panelId);
}

/** Subscription used by Dockview header actions, which render in a
 * portal and need to notice when a panel body registers its actions. */
export function subscribePanelHandles(listener: () => void): () => void {
  handleListeners.add(listener);
  return () => handleListeners.delete(listener);
}

export async function exportPanelData(
  panelId: string,
  format: ExportFormat,
): Promise<PanelExportReceipt> {
  const handle = panelHandle(panelId);
  if (!handle?.exportData || !handle.exportFormats?.includes(format)) {
    throw new Error(`Panel "${panelId}" does not support ${format} export.`);
  }
  return handle.exportData(format);
}

export async function invokePanelToolbarAction(
  panelId: string,
  action: "editQuery" | "refresh" | "export",
  format: ExportFormat = "xlsx",
): Promise<boolean> {
  const handle = panelHandle(panelId);
  if (!handle) return false;
  if (action === "editQuery") {
    if (!handle.openQuery) return false;
    handle.openQuery();
    return true;
  }
  if (action === "refresh") {
    if (!handle.refresh) return false;
    await handle.refresh();
    return true;
  }
  if (!handle.exportData || !handle.exportFormats?.includes(format)) return false;
  await exportPanelData(panelId, format);
  return true;
}

/** Wait for a panel's handle to register (Dec 25, 2026): a
 * directive sequence that OPENS an edit panel and then writes
 * to it in the same Ask response races the body's fragment
 * load — the handle registers when the form mounts, a beat
 * after the facade adds the panel. Poll briefly for it; a
 * handle that already exists returns at once (the common
 * case, and every pre-registered test handle). */
export async function waitForPanelHandle(
  panelId: string,
  timeoutMs = 4000,
): Promise<PanelHandle | undefined> {
  const existing = panelHandle(panelId);
  if (existing) return existing;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 75));
    const handle = panelHandle(panelId);
    if (handle) return handle;
  }
  return undefined;
}

// -------------------------------------------------------- field access

/** Read the rendered form's fields into the field model: every
 * named control of the (first) form under root, with the value
 * it currently shows and the value it rendered with (the
 * fragment HTML carries the rendered defaults in the DOM). */
export function readFormFields(root: HTMLElement): FormFieldModel[] {
  const form = root.querySelector("form");
  if (!form) return [];
  const fields: FormFieldModel[] = [];
  const controls = form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
    "input[name], select[name], textarea[name]",
  );
  controls.forEach((el) => {
    const name = el.getAttribute("name");
    if (!name || name === "__RequestVerificationToken") return;
    const label =
      form.querySelector(`label[for="${el.id}"]`)?.textContent?.trim() ?? name;
    if (el instanceof HTMLSelectElement) {
      fields.push({
        name,
        label,
        type: "select",
        value: el.value,
        defaultValue: el.value,
        options: Array.from(el.options).map((o) => o.value),
      });
    } else if (el instanceof HTMLTextAreaElement) {
      fields.push({ name, label, type: "textarea", value: el.value, defaultValue: el.defaultValue });
    } else if (el.type === "checkbox") {
      fields.push({
        name,
        label,
        type: "checkbox",
        value: el.checked ? "true" : "false",
        defaultValue: el.defaultChecked ? "true" : "false",
        checked: el.checked,
        defaultChecked: el.defaultChecked,
      });
    } else if (el.type === "radio") {
      // One model entry per radio GROUP: the checked value.
      const existing = fields.find((f) => f.name === name);
      if (!existing) {
        fields.push({
          name,
          label,
          type: "radio",
          value: el.checked ? el.value : "",
          defaultValue: el.defaultChecked ? el.value : "",
          options: [el.value],
        });
      } else {
        existing.options?.push(el.value);
        if (el.checked) existing.value = el.value;
        if (el.defaultChecked) existing.defaultValue = el.value;
      }
    } else if (el.type !== "hidden" && el.type !== "submit" && el.type !== "button") {
      fields.push({ name, label, type: el.type || "text", value: el.value, defaultValue: el.defaultValue });
    }
  });
  return fields;
}

/** Write a field model back into the rendered form, firing the
 * input/change events the bodies listen for (dirty tracking). */
export function writeFormFields(root: HTMLElement, fields: readonly FormFieldModel[]): void {
  const form = root.querySelector("form");
  if (!form) return;
  for (const field of fields) {
    if (field.type === "radio") {
      form
        .querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(field.name)}"]`)
        .forEach((radio) => {
          const shouldCheck = radio.value === field.value;
          if (radio.checked !== shouldCheck) {
            radio.checked = shouldCheck;
            radio.dispatchEvent(new Event("change", { bubbles: true }));
          }
        });
      continue;
    }
    const el = form.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      `[name="${CSS.escape(field.name)}"]`,
    );
    if (!el) continue;
    if (field.type === "checkbox" && el instanceof HTMLInputElement) {
      el.checked = field.checked ?? false;
    } else {
      el.value = field.value;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

/** Highlight a field: scroll it into view, focus it, and flash
 * the highlight class the shell styles. */
export function highlightField(root: HTMLElement, fieldName: string): boolean {
  const el = root.querySelector<HTMLElement>(`[name="${CSS.escape(fieldName)}"]`);
  if (!el) return false;
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  if (el instanceof HTMLElement && typeof el.focus === "function") el.focus({ preventScroll: true });
  const wrap = el.closest("div, td, li") ?? el;
  wrap.classList.add("ask-highlight");
  setTimeout(() => wrap.classList.remove("ask-highlight"), 2400);
  return true;
}

/** The panel's scroll container: the fragment wrapper the bodies
 * render (overflow lives in the shell CSS on these classes). */
export function scrollPanel(root: HTMLElement, verb: "scroll" | "scrollToTop" | "scrollToLeft"): void {
  const target = root;
  if (verb === "scrollToTop") target.scrollTo({ top: 0, behavior: "smooth" });
  else if (verb === "scrollToLeft") target.scrollTo({ left: 0, behavior: "smooth" });
  else target.scrollBy({ top: Math.max(200, target.clientHeight * 0.8), behavior: "smooth" });
}

// ----------------------------------------------------------- addressing

export interface OpenPanelInfo {
  panelId: string;
  title: string;
  panelKey?: string;
  entityKey?: string;
  /** The record an edit panel holds (Dec 25, 2026) — the
   * descriptor's recordId; null for master/predefined panels
   * and for a create panel. Part of the open-panel context the
   * shell sends the Ask layer with every prompt. */
  recordId?: number | null;
  /** Whether this is the layout's active panel (Dec 25,
   * 2026) — a bare field update ("add phone …") targets the
   * record in the ACTIVE edit panel. */
  active?: boolean;
  /** Whether this descriptor is open in Dockview. Omitted is
   * treated as true for existing callers and older payloads. */
  open?: boolean;
}

/** The structural shape of a layout panel descriptor, for
 * building the context without importing the engine here. */
export interface PanelDescriptorLike {
  id: string;
  title: string;
  panelId?: string;
  recordKind?: string;
  recordId?: number;
}

/** Build the open-panel context from the layout's descriptors
 * (Dec 25, 2026): identity only — panel id, title, panel key,
 * entity key, the record an edit panel holds, and which panel
 * is active. This is what AskPanel sends the server with each
 * prompt AND what the executor dedupes against: the single
 * source of truth for "already open". Ask itself is excluded so
 * its floating window cannot become the target context. */
export function openPanelInfos(
  descriptors: readonly PanelDescriptorLike[],
  activePanelId: string,
  contextActivePanelId = activePanelId,
): OpenPanelInfo[] {
  return descriptors.filter((p) => p.id !== "view-ask").map((p) => ({
    panelId: p.id,
    title: p.title,
    panelKey: p.panelId,
    entityKey: p.recordKind,
    recordId: p.recordId ?? null,
    active: p.id === contextActivePanelId,
    open: true,
  }));
}

/** Ask also needs names for closed built-in panels so a request
 * like "open Ledger Chart" can target the real chart panel. The
 * closed entries are explicitly marked; they never masquerade as
 * open context for update resolution. */
export function askPanelContextInfos(
  descriptors: readonly PanelDescriptorLike[],
  activePanelId: string,
  contextActivePanelId = activePanelId,
): OpenPanelInfo[] {
  const open = openPanelInfos(descriptors, activePanelId, contextActivePanelId);
  const openIds = new Set(open.map((panel) => panel.panelId));
  return [
    ...open,
    ...PANEL_REGISTRY.filter((panel) => !openIds.has(panel.id)).map((panel) => ({
      panelId: panel.id,
      title: panel.title,
      panelKey: panel.panelId,
      entityKey: panel.recordKind,
      recordId: panel.recordId ?? null,
      active: false,
      open: false,
    })),
  ];
}

/** The addressable set: the manifest entities (master + the
 * entity itself, openable on demand) PLUS the currently open
 * panels. Built fresh per call from the manifest and the live
 * layout — never a stored list. */
export function addressablePanels(openPanels: readonly OpenPanelInfo[]): AddressablePanel[] {
  const out: AddressablePanel[] = [];
  const openIds = new Set(openPanels.filter((p) => p.open !== false).map((p) => p.panelId));
  for (const entity of mvcEntities()) {
    out.push({
      panelId: mvcMasterPanelId(entity.key),
      name: entity.title,
      category: "mvc",
      entityKey: entity.key,
      open: openIds.has(mvcMasterPanelId(entity.key)),
    });
  }
  for (const p of openPanels) {
    if (out.some((a) => a.panelId === p.panelId)) continue;
    out.push({
      panelId: p.panelId,
      name: p.title,
      category: categoryForPanelId(p.panelId, p.panelKey),
      entityKey: p.entityKey,
      open: p.open !== false,
    });
  }
  for (const descriptor of PANEL_REGISTRY) {
    if (out.some((p) => p.panelId === descriptor.id)) continue;
    out.push({
      panelId: descriptor.id,
      name: descriptor.title,
      category: categoryForPanelId(descriptor.id, descriptor.panelId),
      entityKey: descriptor.recordKind,
      open: openIds.has(descriptor.id),
    });
  }
  return out;
}

// ------------------------------------------------------------ execution

export interface DirectiveOutcome {
  ok: boolean;
  text: string;
  /** Validation errors a save surfaced (the hands-free readout). */
  validationErrors?: Record<string, string[]>;
  /** A held update awaiting confirmation: the caller re-runs
   * executeDirective with confirmed=true after the user agrees. */
  held?: { directive: AskDirective; reason: string };
}

export interface AskDirective {
  verb: string;
  entity?: string;
  id?: number;
  /** The record's display name (Dec 25, 2026): an openRecord
   * directive carries it so a freshly opened edit panel is
   * titled with the record's name, the way a list-opened edit
   * is — and so outcomes can name the record, not just its id. */
  name?: string;
  panel?: string;
  field?: string;
  value?: string;
  fields?: Record<string, string>;
}

export interface DirectiveContext {
  openPanels: readonly OpenPanelInfo[];
  role: string;
  /** Entity key -> roles that may update it (entity-level
   * access), from the contract surface. */
  updatableBy: Readonly<Record<string, readonly string[]>>;
  settings: import("./ask-core").AskSettings;
  confirmed: boolean;
}

function entityTitle(entity: MvcPanelEntity | undefined, key: string): string {
  return entity?.title ?? key;
}

/** Execute one Ask directive in the browser session. Pure
 * orchestration over ask-core + the facade/openers/handles; the
 * caller (ask-client) feeds it the live open-panel list. */
/** Execute one directive. The wrapper is the Ask layer's error
 * surface (Dec 24, 2026): an unexpected failure inside a verb
 * comes back as a plain-words outcome and an error entry in the
 * library log — never a thrown exception into the Ask box. */
export async function executeDirective(
  directive: AskDirective,
  ctx: DirectiveContext,
): Promise<DirectiveOutcome> {
  try {
    return await executeDirectiveInner(directive, ctx);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    libraryLog("error", `Ask directive ${directive.verb} failed: ${message}.`);
    return { ok: false, text: `That didn't work (${directive.verb}): ${message}` };
  }
}

async function executeDirectiveInner(
  directive: AskDirective,
  ctx: DirectiveContext,
): Promise<DirectiveOutcome> {
  const facade = facadeRef.current;
  const entities = mvcEntities();
  const entityByKey = (key?: string) => entities.find((e) => e.key === key);

  // The VISIBILITY gates (Dec 25, 2026, shell-visibility.ts):
  // a directive that would open a panel of a currently hidden
  // category is a NO-OP with a plain-words outcome — the
  // openers refuse the open as well, but the outcome must say
  // what happened rather than report an open that never
  // landed. And while Ask itself is hidden its panel is
  // closed, so a directive that still arrives (a held queue
  // resuming after the toggle, a host driving the executor
  // directly) does nothing at all.
  const visibility = currentShellVisibility();
  if (!shellCategoryVisible(visibility, "ask")) {
    return {
      ok: false,
      text: "Ask is hidden in this shell right now (layout menu → Show: Ask), so I didn't run that.",
    };
  }
  const hiddenCategoryOutcome = (category: ShellCategory): DirectiveOutcome => ({
    ok: false,
    text: `${SHELL_CATEGORY_LABELS[category]} are hidden in this shell right now (layout menu → Show: ${SHELL_CATEGORY_LABELS[category]}), so I didn't open anything.`,
  });

  // ---- creation / opening directives (the headline flow first)
  if (directive.verb === "openCreate" || directive.verb === "openRecord" || directive.verb === "openMaster") {
    // Every creation/opening directive targets an MVC entity
    // panel (a master or an edit form) — the MVC category's
    // visibility governs them all.
    if (!shellCategoryVisible(visibility, "mvc")) return hiddenCategoryOutcome("mvc");
    const entity = entityByKey(directive.entity);
    if (!entity) {
      return {
        ok: false,
        text: `I couldn't match that to an entity. Entities: ${entities.map((e) => e.title).join(", ")}.`,
      };
    }
    // Panel-opening discipline (Dec 25, 2026): opening is a
    // supported Ask verb, but it is context-aware and
    // duplicate-free — the open-panel context says what is
    // already open, the openers are focus-or-create by
    // deterministic id, and the outcome SAYS when the panel
    // was already there (a focus, not a spawn).
    const openIds = new Set(ctx.openPanels.map((p) => p.panelId));
    if (directive.verb === "openCreate") {
      const createId = entity.key === "contacts" ? mvcContactEditPanelId(null) : mvcEditPanelId(entity.key, null);
      const already = openIds.has(createId);
      openMvcEntityEdit(entity.key, null);
      return {
        ok: true,
        text: already
          ? `The create form for ${entityTitle(entity, entity.key)} is already open — focused it.`
          : `Opened the create form for ${entityTitle(entity, entity.key)} in a panel.`,
      };
    }
    if (directive.verb === "openRecord") {
      const editId = entity.key === "contacts"
        ? mvcContactEditPanelId(directive.id ?? null)
        : mvcEditPanelId(entity.key, directive.id ?? null);
      const already = openIds.has(editId);
      openMvcEntityEdit(entity.key, directive.id ?? null, directive.name);
      return {
        ok: true,
        text: already
          ? `Focused the already-open edit panel for ${directive.name ?? `${entityTitle(entity, entity.key)} ${directive.id ?? ""}`.trim()}.`
          : `Opened ${entityTitle(entity, entity.key)} ${directive.id ?? ""} in a panel.`.trim(),
      };
    }
    const masterId = mvcMasterPanelId(entity.key);
    const masterAlready = openIds.has(masterId);
    openMvcMaster(entity.key);
    return {
      ok: true,
      text: masterAlready
        ? `${entityTitle(entity, entity.key)} is already open — focused it.`
        : `Opened the ${entityTitle(entity, entity.key)} panel.`,
    };
  }

  // ---- panel verbs by name. (The server's panel_action tool
  // records its verb argument INTO the directive's verb field,
  // so a directive's verb IS the panel verb here.)
  const panelName = directive.panel ?? "";
  const addressable = addressablePanels(ctx.openPanels);
  const target = resolvePanelName(panelName, addressable);
  if (!target) {
    const names = addressable.map((p) => p.name).join(", ");
    return { ok: false, text: `I couldn't match that to a panel title. Open or known panels: ${names}. Ask me "panels" to see the list.` };
  }
  const actionVerb = directive.verb as PanelVerb;

  if (!verbAllowed(target.category, actionVerb)) {
    return {
      ok: false,
      text: `"${actionVerb}" is not available on ${target.name} — it is a ${target.category} panel. Its verbs: ${verbsForCategory(target.category).join(", ")}.`,
    };
  }

  // The confirmation gate for Ask-driven UPDATES (field writes
  // and saves): held without confirmation unless the gate is
  // off, the caller confirmed, the caller holds the confirmer
  // role, or the entity is updatable for the caller's role.
  const UPDATE_VERBS: PanelVerb[] = ["changeField", "bulkUpdate", "clearFields", "resetFields", "save"];
  if (UPDATE_VERBS.includes(actionVerb)) {
    const decision = evaluateGate(
      ctx.settings,
      ctx.role,
      target.entityKey ? (ctx.updatableBy[target.entityKey] ?? []) : [],
      ctx.confirmed,
    );
    if (!decision.allowed) {
      return { ok: false, text: decision.reason, held: { directive, reason: decision.reason } };
    }
  }

  // A form verb against a panel that is OPEN but whose body
  // has not mounted yet — the open-then-write sequence in one
  // Ask response (Dec 25, 2026) — waits for the handle to
  // register instead of failing "no editable form open".
  const FORM_VERBS: PanelVerb[] = [
    "highlightField", "changeField", "bulkUpdate", "clearFields", "resetFields", "save", "readValidationErrors",
  ];
  const handle = FORM_VERBS.includes(actionVerb) && target.open
    ? await waitForPanelHandle(target.panelId)
    : panelHandle(target.panelId);

  switch (actionVerb) {
    case "open": {
      // Opening a not-yet-open panel by name goes to its MVC
      // master — refused while MVC is hidden (the panel is
      // already closed then, so this is the not-open path
      // only; an open target just focuses, below).
      if (target.entityKey && !target.open && !shellCategoryVisible(visibility, "mvc")) {
        return hiddenCategoryOutcome("mvc");
      }
      if (target.entityKey && !target.open) openMvcMaster(target.entityKey);
      else if (!target.open) openRegisteredPanel(target.panelId);
      else facade?.focusPanel(target.panelId);
      return { ok: true, text: `Opened ${target.name}.` };
    }
    case "focus": {
      facade?.focusPanel(target.panelId);
      return { ok: true, text: `Focused ${target.name}.` };
    }
    case "close": {
      // Through the facade's ONE close path — a dirty panel asks
      // first (the configured unsaved-changes confirmation).
      const closed = facade?.closePanel(target.panelId) ?? false;
      return { ok: closed, text: closed ? `Closed ${target.name}.` : `${target.name} was not closed.` };
    }
    case "scroll":
    case "scrollToTop":
    case "scrollToLeft": {
      facade?.focusPanel(target.panelId);
      const root = handle?.root();
      if (root) scrollPanel(root, actionVerb);
      return { ok: true, text: `Scrolled ${target.name}${actionVerb === "scrollToTop" ? " to the top" : actionVerb === "scrollToLeft" ? " to the left" : ""}.` };
    }
    case "openFirstRecord": {
      if (!handle?.openFirstRecord) return { ok: false, text: `${target.name} does not provide a first-record action.` };
      const recordName = handle.openFirstRecord();
      return recordName
        ? { ok: true, text: `Opened the first displayed record, ${recordName}, from ${target.name}.` }
        : { ok: false, text: `${target.name} has no displayed records to open.` };
    }
    case "refresh": {
      if (!handle?.refresh) return { ok: false, text: `${target.name} does not provide a refresh action.` };
      await handle.refresh();
      return { ok: true, text: `Refreshed ${target.name}.` };
    }
    case "highlightField": {
      const root = handle?.root();
      const field = directive.field ?? "";
      if (!root || !highlightField(root, field)) {
        return { ok: false, text: `I couldn't find a field named "${field}" on ${target.name}.` };
      }
      return { ok: true, text: `Highlighted ${field} on ${target.name}.` };
    }
    case "changeField":
    case "bulkUpdate":
    case "clearFields":
    case "resetFields": {
      const root = handle?.root();
      if (!root || !handle?.getFields) {
        return { ok: false, text: `${target.name} has no editable form open.` };
      }
      const current = handle.getFields();
      if (actionVerb === "changeField") {
        // The directive names the field the way a person (or
        // the contract) does; the form's controls carry the
        // view model's names — remap before writing (Dec 25,
        // 2026: "phone" in the prompt, "Phone" on the form).
        const matched = resolveFormFieldName(current, directive.field ?? "");
        if (!matched) {
          return { ok: false, text: `I couldn't match "${directive.field}" to a field on ${target.name}. Fields: ${current.map((f) => f.name).join(", ")}.` };
        }
        const result = applyBulkUpdate(current, { [matched]: directive.value ?? "" });
        writeFormFields(root, result.fields);
        return { ok: true, text: `Set ${matched} on ${target.name}.` };
      }
      if (actionVerb === "bulkUpdate") {
        const remapped: Record<string, string> = {};
        const unknown: string[] = [];
        for (const [key, value] of Object.entries(directive.fields ?? {})) {
          const matched = resolveFormFieldName(current, key);
          if (matched) remapped[matched] = value;
          else unknown.push(key);
        }
        const result = applyBulkUpdate(current, remapped);
        writeFormFields(root, result.fields);
        return {
          ok: true,
          text: `Updated ${result.applied.length} field(s) on ${target.name} in one call${unknown.length > 0 ? `; unknown field(s) skipped: ${unknown.join(", ")}` : ""}.`,
        };
      }
      const next = actionVerb === "clearFields" ? clearAllFields(current) : resetToDefaults(current);
      writeFormFields(root, next);
      return { ok: true, text: `${actionVerb === "clearFields" ? "Cleared" : "Reset"} all fields on ${target.name}.` };
    }
    case "save": {
      if (!handle?.submitSave) return { ok: false, text: `${target.name} has no form to save.` };
      const errors = await handle.submitSave();
      if (errors && Object.keys(errors).length > 0) {
        return { ok: false, text: `The save was refused: ${validationReadout(errors)}`, validationErrors: errors };
      }
      return { ok: true, text: `Saved ${target.name}.` };
    }
    case "cancel": {
      const closed = facade?.closePanel(target.panelId) ?? false;
      return { ok: closed, text: closed ? `Cancelled ${target.name}.` : `${target.name} was not closed.` };
    }
    case "readValidationErrors": {
      const root = handle?.root();
      if (!root) return { ok: false, text: `${target.name} is not open.` };
      const errors = parseValidationErrors(root.innerHTML);
      return {
        ok: true,
        text: Object.keys(errors).length > 0 ? validationReadout(errors) : `${target.name} has no validation errors.`,
        validationErrors: errors,
      };
    }
    case "filter":
    case "editQuery":
    case "editRelationships":
    case "openRelated":
    case "createRelated": {
      // Category-valid toolbar/navigation verbs whose surface is
      // the panel's OWN chrome (the predefined panels' full
      // toolbar; the direct panels' chart-pattern toolbar): Ask
      // brings the panel forward and names the surface — the
      // panel itself performs the verb.
      facade?.focusPanel(target.panelId);
      return {
        ok: true,
        text: `${target.name} is focused — its ${actionVerb} surface is on the panel's own toolbar.`,
      };
    }
    default:
      return { ok: false, text: `"${actionVerb}" is not a panel verb I can run here.` };
  }
}
