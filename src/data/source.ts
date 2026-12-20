// --------------------------------------------------------- source
// The ONLY module that knows where the app data comes from
// (PATTERNS.md pattern (d)). A DataSource hides the origin behind
// one load(); implementations swap without the UI noticing.
//
// SWAP POINT — the .NET MVC portal: when the portal's JSON
// endpoints for this POC exist (businesses / contacts / users /
// workflow steps / periods, reading the same `rvt` schema), set
// VITE_RVT_API to the portal base URL and ApiSource takes over.
// Its fallback is emptyData, NEVER the bundled seed: an
// authenticated API's data must not leak into the public bundle
// path (pattern (d) rule 2). Until then the playground runs on
// LocalSeedSource — the seed is sample data, so bundling it is
// safe by construction.

import { emptyData, isAppData, normalizeAppData, seedData, type AppData } from "./app-data";

export interface DataSource {
  load(): Promise<AppData>;
}

/** Standalone playground source: the in-memory seed, shaped and
 * validated exactly like a fetched payload. */
export class LocalSeedSource implements DataSource {
  async load(): Promise<AppData> {
    return isAppData(seedData) ? normalizeAppData(seedData) : emptyData;
  }
}

/** The portal API source (the swap point above). Fetches the one
 * AppData object from `${baseUrl}/api/rvt/data`; any failure —
 * non-200, network, wrong shape — resolves to emptyData. */
export class ApiSource implements DataSource {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async load(): Promise<AppData> {
    try {
      const res = await fetch(this.baseUrl + "/api/rvt/data", { cache: "no-store" });
      if (!res.ok) return emptyData;
      const data: unknown = await res.json();
      if (!isAppData(data)) return emptyData;
      return normalizeAppData(data);
    } catch {
      return emptyData;
    }
  }
}

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
const apiBase = env?.VITE_RVT_API;

export const dataSource: DataSource = apiBase ? new ApiSource(apiBase) : new LocalSeedSource();

/** Poll the source; call back only when the data actually changed
 * (cheap JSON-stringify diff) — the non-Query fallback for hosts
 * that want the pattern-(d) watcher. Returns the stop function.
 * (The app itself reads through TanStack Query; see hooks.ts.) */
export function watchData(onChange: (d: AppData) => void, intervalMs = 30000): () => void {
  let last = "";
  let stopped = false;
  const tick = async () => {
    const d = await dataSource.load();
    const key = JSON.stringify(d);
    if (!stopped && key !== last) {
      last = key;
      onChange(d);
    }
  };
  void tick();
  const id = setInterval(tick, intervalMs);
  return () => {
    stopped = true;
    clearInterval(id);
  };
}
