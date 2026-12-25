// Ask validation-readout tests (Dec 24, 2026): a panel-mode save
// that fails validation returns the form fragment; the Ask layer
// surfaces its errors as STRUCTURED field -> messages data (the
// hands-free readout, UC-13) so a voice user hears exactly what
// failed, fixes the named field, and re-saves.

import { describe, expect, test } from "bun:test";
import {
  hasValidationErrors,
  parseValidationErrors,
  validationReadout,
} from "../src/agent/ask-core";

// A fragment in the shape the MVC edit views render after a
// refused save: Razor validation spans keyed by field, an empty
// span for a valid field, and a validation summary.
const REFUSED_FRAGMENT = `
<form data-mvc-form method="post" action="/UsersEdit/Save?panel=1">
  <div class="text-danger validation-summary-errors"><ul><li>Role must be admin, regular, or contact.</li></ul></div>
  <div>
    <label for="Name">Name</label>
    <input name="Name" id="Name" value="" />
    <span class="text-danger field-validation-error" data-valmsg-for="Name" data-valmsg-replace="true">The Name field is required.</span>
  </div>
  <div>
    <label for="Role">Role</label>
    <input name="Role" id="Role" value="bogus" />
    <span class="text-danger field-validation-error" data-valmsg-for="Role" data-valmsg-replace="true">Role must be admin, regular, or contact.</span>
  </div>
  <div>
    <label for="ContactId">Represents contact</label>
    <select name="ContactId" id="ContactId"><option value="">— none —</option></select>
    <span class="text-danger field-validation-valid" data-valmsg-for="ContactId" data-valmsg-replace="true"></span>
  </div>
</form>`;

const CLEAN_FRAGMENT = `
<form data-mvc-form method="post" action="/UsersEdit/Save?panel=1">
  <span class="text-danger field-validation-valid" data-valmsg-for="Name" data-valmsg-replace="true"></span>
</form>`;

describe("fragment → structured errors", () => {
  test("the refused fragment parses to field -> messages", () => {
    const errors = parseValidationErrors(REFUSED_FRAGMENT);
    expect(errors).toEqual({
      Name: ["The Name field is required."],
      Role: ["Role must be admin, regular, or contact."],
    });
    expect(hasValidationErrors(errors)).toBe(true);
  });

  test("a clean fragment has no errors (empty spans are not errors)", () => {
    const errors = parseValidationErrors(CLEAN_FRAGMENT);
    expect(errors).toEqual({});
    expect(hasValidationErrors(errors)).toBe(false);
  });

  test("the readout names each field and its message, hearable as-is", () => {
    const errors = parseValidationErrors(REFUSED_FRAGMENT);
    const readout = validationReadout(errors);
    expect(readout).toContain("Name: The Name field is required.");
    expect(readout).toContain("Role: Role must be admin, regular, or contact.");
  });

  test("HTML entities in messages are decoded", () => {
    const fragment = `<span data-valmsg-for="Name">The &quot;Name&quot; field is required &amp; must be &lt; 80 chars.</span>`;
    expect(parseValidationErrors(fragment)).toEqual({
      Name: ['The "Name" field is required & must be < 80 chars.'],
    });
  });
});
