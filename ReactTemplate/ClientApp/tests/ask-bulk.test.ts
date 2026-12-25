// Ask bulk field-operation tests (Dec 24, 2026): bulk update,
// clear-all, and reset-to-defaults are ONE call over the panel's
// whole field set (UC-07, UC-08) — the design constraint is
// hundreds of fields with no per-field tool calls. The field set
// derives from the rendered form (the field model), never a
// hardcoded schema; survey/radio/select/checkbox entries are set
// by value like any other field.

import { describe, expect, test } from "bun:test";
import {
  applyBulkUpdate,
  clearAllFields,
  resetToDefaults,
  type FormFieldModel,
} from "../src/agent/ask-core";

function manyFields(count: number): FormFieldModel[] {
  return Array.from({ length: count }, (_, i) => ({
    name: `field${i}`,
    label: `Field ${i}`,
    type: "text",
    value: "",
    defaultValue: `default${i}`,
  }));
}

describe("250-field bulk update", () => {
  test("one call sets every named field; unknown fields are reported, not dropped silently", () => {
    const fields = manyFields(250);
    const values: Record<string, string> = {};
    for (let i = 0; i < 250; i++) values[`field${i}`] = `v${i}`;
    values["notAField"] = "x";
    const result = applyBulkUpdate(fields, values);
    expect(result.applied).toHaveLength(250);
    expect(result.unknown).toEqual(["notAField"]);
    expect(result.fields[0].value).toBe("v0");
    expect(result.fields[249].value).toBe("v249");
    // The input model is not mutated (the executor writes the
    // result back to the DOM explicitly).
    expect(fields[0].value).toBe("");
  });

  test("a partial map touches only the named fields", () => {
    const result = applyBulkUpdate(manyFields(10), { field3: "only" });
    expect(result.applied).toEqual(["field3"]);
    expect(result.fields[3].value).toBe("only");
    expect(result.fields[4].value).toBe("");
  });
});

describe("clear-all and reset-defaults", () => {
  test("clear-all empties values and unchecks checkboxes in one call", () => {
    const fields: FormFieldModel[] = [
      { name: "a", label: "A", type: "text", value: "x", defaultValue: "d" },
      { name: "b", label: "B", type: "checkbox", value: "true", defaultValue: "false", checked: true, defaultChecked: false },
    ];
    const cleared = clearAllFields(fields);
    expect(cleared[0].value).toBe("");
    expect(cleared[1].checked).toBe(false);
  });

  test("reset-defaults restores the rendered defaults in one call", () => {
    const fields = manyFields(250).map((f, i) => ({ ...f, value: `edited${i}` }));
    const reset = resetToDefaults(fields);
    expect(reset.every((f, i) => f.value === `default${i}`)).toBe(true);
  });

  test("survey/radio/select/checkbox fields are set by value", () => {
    const fields: FormFieldModel[] = [
      { name: "color", label: "Color", type: "radio", value: "red", defaultValue: "red", options: ["red", "blue"] },
      { name: "size", label: "Size", type: "select", value: "s", defaultValue: "s", options: ["s", "m", "l"] },
      { name: "agree", label: "Agree", type: "checkbox", value: "false", defaultValue: "false", checked: false, defaultChecked: false },
    ];
    const result = applyBulkUpdate(fields, { color: "blue", size: "l", agree: "true" });
    expect(result.fields[0].value).toBe("blue");
    expect(result.fields[1].value).toBe("l");
    expect(result.fields[2].checked).toBe(true);
    const reset = resetToDefaults(result.fields);
    expect(reset[0].value).toBe("red");
    expect(reset[1].value).toBe("s");
    expect(reset[2].checked).toBe(false);
  });
});
