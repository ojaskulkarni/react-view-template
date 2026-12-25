// ---------------------------------------------------- ask panels
// The browser executor for Ask panel directives (Dec 24, 2026) —
// part of the PanelHost library (see LIBRARY.md). The server Ask
// endpoint cannot move browser panels, so it returns DIRECTIVES;
// this module executes them in the session:
//
//   - Panel BODIES register a handle for their panel id (the MVC
//     bodies do, in mvc-bodies.tsx): the live root element plus
//     the operations only the body can perform (submit the form,
//     reload the fragment, read the rendered fields).
//   - Everything else — opening, focusing, closing, scrolling —
//     goes through the facade and the openers, the same paths the
//     launcher's clicks take (focus-or-create, the dirty guard on
//     close, tabbed/docked/stacked/overlay placement alike).
//   - Addressing is ask-core's resolvePanelName over the manifest
//     entities + the currently open panels; verbs are checked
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
import { mvcEntities, type MvcPanelEntity } from "../panels/mvc-manifest";
import { mvcMasterPanelId } from "../panels/mvc-core";
import { openMvcEntityEdit, openMvcMaster } from "../panels/openers";
import {
  applyBulkUpdate,
  categoryForPanelId,
  clearAllFields,
  evaluateGate,
  parseValidationErrors,
  resetToDefaults,
  resolvePanelName,
  validationReadout,
  verbAllowed,
  verbsForCategory,
  type AddressablePanel,
  type FormFieldModel,
  type PanelVerb,
} from "./ask-core";

// ------------------------------------------------------------- handles

/** What a panel body registers so Ask can act on the live panel.
 * Only the MVC edit/master bodies register in this build;
 * predefined panels answer the common verbs through the facade
 * and their own chrome. */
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
}

const handles = new Map<string, PanelHandle>();

export function registerPanelHandle(panelId: string, handle: PanelHandle): () => void {
  handles.set(panelId, handle);
  return () => {
    if (handles.get(panelId) === handle) handles.delete(panelId);
  };
}

export function panelHandle(panelId: string): PanelHandle | undefined {
  return handles.get(panelId);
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
}

/** The addressable set: the manifest entities (master + the
 * entity itself, openable on demand) PLUS the currently open
 * panels. Built fresh per call from the manifest and the live
 * layout — never a stored list. */
export function addressablePanels(openPanels: readonly OpenPanelInfo[]): AddressablePanel[] {
  const out: AddressablePanel[] = [];
  const openIds = new Set(openPanels.map((p) => p.panelId));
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
      open: true,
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

  // ---- creation / opening directives (the headline flow first)
  if (directive.verb === "openCreate" || directive.verb === "openRecord" || directive.verb === "openMaster") {
    const entity = entityByKey(directive.entity);
    if (!entity) {
      return {
        ok: false,
        text: `I couldn't match that to an entity. Entities: ${entities.map((e) => e.title).join(", ")}.`,
      };
    }
    if (directive.verb === "openCreate") {
      openMvcEntityEdit(entity.key, null);
      return { ok: true, text: `Opened the create form for ${entityTitle(entity, entity.key)} in a panel.` };
    }
    if (directive.verb === "openRecord") {
      openMvcEntityEdit(entity.key, directive.id ?? null);
      return { ok: true, text: `Opened ${entityTitle(entity, entity.key)} ${directive.id ?? ""} in a panel.`.trim() };
    }
    openMvcMaster(entity.key);
    return { ok: true, text: `Opened the ${entityTitle(entity, entity.key)} panel.` };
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

  const handle = panelHandle(target.panelId);

  switch (actionVerb) {
    case "open": {
      if (target.entityKey && !target.open) openMvcMaster(target.entityKey);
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
    case "refresh": {
      if (handle?.refresh) await handle.refresh();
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
        const result = applyBulkUpdate(current, { [directive.field ?? ""]: directive.value ?? "" });
        if (result.unknown.length > 0) {
          return { ok: false, text: `I couldn't match "${directive.field}" to a field on ${target.name}. Fields: ${current.map((f) => f.name).join(", ")}.` };
        }
        writeFormFields(root, result.fields);
        return { ok: true, text: `Set ${directive.field} on ${target.name}.` };
      }
      if (actionVerb === "bulkUpdate") {
        const result = applyBulkUpdate(current, directive.fields ?? {});
        writeFormFields(root, result.fields);
        return {
          ok: true,
          text: `Updated ${result.applied.length} field(s) on ${target.name} in one call${result.unknown.length > 0 ? `; unknown field(s) skipped: ${result.unknown.join(", ")}` : ""}.`,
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
