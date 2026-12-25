// --------------------------------------- schema refresh (run)
// The shell-triggered schema refresh (Dec 24, 2026): the task
// the refresh queue runs when the user asks for a schema refresh
// from the Entity Diagram panel. It re-reads the structure from
// the MVC app (GET /Schema/Entities — the EF→JSON pipeline's
// served document), merges it over the current document under
// the SPEC semantics (schema-refresh.ts: structure wins, manual
// overrides preserved and flagged when their target moved), and
// applies the merged document to the schema cache so the
// schema-driven panels read the new structure on their next
// render. The report's summary lines go to the library log (the
// diagnostics ring buffer) — that, plus the panel's status line,
// is how the user sees what changed.
//
// NEW file (Dec 24, 2026).

import { applyEntitySchema, getEntitySchema, parseEntitySchemaWithProblem } from "./entity-schema";
import { getEntityMapping } from "./entity-mapping";
import { mergeSchema } from "./schema-refresh";
import { handleMvcUnauthorized, mvcBaseUrl } from "../panels/mvc-core";
import { libraryLog } from "../store/log";

/** Fetch + merge + apply. Throws on any failure — the queue
 * records the failure on the job and the status line shows it. */
export async function runSchemaRefreshFromServer(
  base: string = mvcBaseUrl(),
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const res = await fetcher(`${base}/Schema/Entities`, {
    headers: { "X-Panel": "1" },
    credentials: "include",
  });
  handleMvcUnauthorized(res.status, base);
  if (!res.ok) throw new Error(`The MVC app answered ${res.status}.`);
  const { doc, problem } = parseEntitySchemaWithProblem(await res.json());
  if (!doc) throw new Error(`the refreshed schema did not parse: ${problem ?? "unknown problem"}`);
  const result = mergeSchema(doc, getEntitySchema(), getEntityMapping());
  applyEntitySchema(result.merged);
  for (const line of result.report.summaryLines) {
    libraryLog("cache", `Schema refresh: ${line}`);
  }
}
