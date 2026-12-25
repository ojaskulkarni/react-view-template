// --------------------------------- no runtime API reference
// Phase 3 (Dec 24, 2026): the PanelHost library is a standalone
// downloadable library — it must carry NO runtime reference to
// any hosted application API. This test walks the shipped tree
// (ClientApp/src plus the whole ReactTemplate project) over
// *.ts / *.tsx / *.cs / *.cshtml files — skipping bin, obj,
// node_modules, and dist — and fails if any file contains a
// PayLedger API URL or API host string. The word "PayLedger"
// in a provenance COMMENT is documentation, not an API
// reference; the test targets URLs and the API host only.
//
// The forbidden host string is assembled at runtime so this
// test file does not itself contain it.

import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const API_HOST = ["api", "payledger"].join(".");
const HOSTED_URL = /https?:\/\/[^"'\s]*ojas\.here/;
const EXTENSIONS = new Set([".ts", ".tsx", ".cs", ".cshtml"]);
const SKIP_DIRS = new Set(["bin", "obj", "node_modules", "dist"]);

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, out);
    else if (EXTENSIONS.has(extname(entry))) out.push(path);
  }
}

function violationsIn(root: string): string[] {
  const files: string[] = [];
  walk(root, files);
  const violations: string[] = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    if (HOSTED_URL.test(text) || text.includes(API_HOST)) violations.push(file);
  }
  return violations;
}

describe("no runtime PayLedger API reference in the shipped tree", () => {
  const clientSrc = fileURLToPath(new URL("../src/", import.meta.url));
  const reactTemplate = fileURLToPath(new URL("../../", import.meta.url));

  test("ClientApp/src carries no hosted API URL or API host", () => {
    expect(violationsIn(clientSrc)).toEqual([]);
  });

  test("the ReactTemplate project carries no hosted API URL or API host", () => {
    expect(violationsIn(reactTemplate)).toEqual([]);
  });
});
