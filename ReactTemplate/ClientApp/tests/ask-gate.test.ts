// Ask confirmation-gate tests (Dec 24, 2026): the gate is a
// SETTING pulled at startup, not a hardcoded policy (UC-09,
// UC-10). The shell mirror (ask-core.evaluateGate) must state
// the same rule as the server's AskGate: default hold; the
// confirmer (supervisor) role proceeds; entity-level access
// proceeds; an explicit confirmation proceeds ONLY from a
// caller with confirmer standing — a regular user's
// confirmation attempt stays held (UC-35, Dec 24, 2026); the
// gate off proceeds; the save-dialog flag follows the settings.

import { describe, expect, test } from "bun:test";
import { DEFAULT_ASK_SETTINGS, evaluateGate, type AskSettings } from "../src/agent/ask-core";

const settings: AskSettings = { ...DEFAULT_ASK_SETTINGS };
const ADMIN_ONLY = ["admin"];

describe("the full matrix", () => {
  test("default hold: a regular caller with no entity access is held (UC-09)", () => {
    const d = evaluateGate(settings, "regular", ADMIN_ONLY, false);
    expect(d.allowed).toBe(false);
    expect(d.reason).toContain("held");
  });

  test("supervisor confirmation: the confirmer role proceeds (UC-10)", () => {
    const d = evaluateGate(settings, "supervisor", ADMIN_ONLY, false);
    expect(d.allowed).toBe(true);
    expect(d.reason).toContain("confirmer role");
  });

  test("entity-level access: a role the entity lists proceeds (UC-10)", () => {
    const d = evaluateGate(settings, "admin", ADMIN_ONLY, false);
    expect(d.allowed).toBe(true);
    expect(d.reason).toContain("Entity-level access");
  });

  test("an explicit confirmation from the confirmer role proceeds, dialog skipped (UC-10)", () => {
    const d = evaluateGate(settings, "supervisor", ADMIN_ONLY, true);
    expect(d.allowed).toBe(true);
    expect(d.needsDialog).toBe(false);
  });

  test("a regular user's confirmation attempt stays HELD — her sign-in cannot satisfy the supervisor gate (UC-35)", () => {
    const d = evaluateGate(settings, "regular", ADMIN_ONLY, true);
    expect(d.allowed).toBe(false);
    expect(d.reason).toContain("held");
  });

  test("gate off: updates proceed without confirmation (UC-10)", () => {
    const off: AskSettings = { ...settings, requireConfirmationForUpdates: false };
    const d = evaluateGate(off, "regular", ADMIN_ONLY, false);
    expect(d.allowed).toBe(true);
    expect(d.needsDialog).toBe(false);
  });

  test("the save confirmation dialog follows the settings", () => {
    const withDialog = evaluateGate(settings, "supervisor", ADMIN_ONLY, false);
    expect(withDialog.needsDialog).toBe(true);
    const noDialog: AskSettings = { ...settings, saveConfirmationDialog: false };
    const d = evaluateGate(noDialog, "supervisor", ADMIN_ONLY, false);
    expect(d.allowed).toBe(true);
    expect(d.needsDialog).toBe(false);
  });

  test("a custom confirmer role is honored (the rule is data, not code)", () => {
    const custom: AskSettings = { ...settings, confirmerRole: "manager" };
    expect(evaluateGate(custom, "supervisor", [], false).allowed).toBe(false);
    expect(evaluateGate(custom, "manager", [], false).allowed).toBe(true);
  });

  test("the defaults are the shipped defaults", () => {
    expect(DEFAULT_ASK_SETTINGS.requireConfirmationForUpdates).toBe(true);
    expect(DEFAULT_ASK_SETTINGS.confirmerRole).toBe("supervisor");
    expect(DEFAULT_ASK_SETTINGS.saveConfirmationDialog).toBe(true);
  });
});
