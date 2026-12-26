// --------------------------------------------------- query client
// The TanStack Query client for the whole app: one instance,
// created once, provided at the root (main.tsx). Defaults are set
// for a data layer that loads ONE object and renders from it:
// a 30s freshness window matches the pattern-(d) watch interval,
// and window-focus refetch is off so a hosted (MVC portal) copy
// does not re-pull on every alt-tab.

import { hashKey, QueryClient, type QueryKey } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
    },
  },
});

/** The one query key for the one data object. Every slice hook in
 * hooks.ts reads under this key, so the source loads once and the
 * slices are selections over the cached object. */
export const APP_DATA_QUERY_KEY = ["rvt", "app-data"] as const;

interface ActiveSchemaRowsFetch {
  initial: Promise<unknown>;
  forced: Promise<unknown> | null;
  result: Promise<unknown>;
}

const activeSchemaRowsFetches = new WeakMap<QueryClient, Map<string, ActiveSchemaRowsFetch>>();

/** Fetch the same schema entity at most once when multiple panels
 * open it together. Each consumer still owns its refresh queue and
 * refresh state. A forced refresh waits for an active request, then
 * fetches fresh rows; concurrent consumers receive the refreshed set. */
export async function fetchSharedSchemaRows<T>(
  client: QueryClient,
  queryKey: QueryKey,
  queryFn: () => Promise<T>,
  force = false,
): Promise<T> {
  let requests = activeSchemaRowsFetches.get(client);
  if (!requests) {
    requests = new Map();
    activeSchemaRowsFetches.set(client, requests);
  }
  const hash = hashKey(queryKey);
  const active = requests.get(hash);
  if (active) {
    if (force && !active.forced) {
      active.forced = refreshAfter(active.initial, client, queryKey, queryFn);
    }
    return active.result as Promise<T>;
  }

  const alreadyFetching = client.getQueryState(queryKey)?.fetchStatus === "fetching";
  const initial = force && !alreadyFetching
    ? fetchFresh(client, queryKey, queryFn)
    : fetchQuery(client, queryKey, queryFn, alreadyFetching ? 0 : 30_000);
  const request: ActiveSchemaRowsFetch = {
    initial,
    forced: force
      ? alreadyFetching
        ? refreshAfter(initial, client, queryKey, queryFn)
        : initial
      : null,
    result: Promise.resolve(undefined),
  };
  requests.set(hash, request);
  request.result = (async () => {
    try {
      const rows = await request.initial;
      return request.forced ? await request.forced : rows;
    } catch (error) {
      if (request.forced && request.forced !== request.initial) {
        return await request.forced;
      }
      throw error;
    } finally {
      if (requests?.get(hash) === request) {
        requests.delete(hash);
        if (requests.size === 0) activeSchemaRowsFetches.delete(client);
      }
    }
  })();
  return request.result as Promise<T>;
}

function fetchQuery<T>(
  client: QueryClient,
  queryKey: QueryKey,
  queryFn: () => Promise<T>,
  staleTime: number,
): Promise<T> {
  return client.fetchQuery({ queryKey, queryFn, staleTime, retry: false });
}

function fetchFresh<T>(client: QueryClient, queryKey: QueryKey, queryFn: () => Promise<T>): Promise<T> {
  return client.invalidateQueries({ queryKey, exact: true, refetchType: "none" })
    .then(() => fetchQuery(client, queryKey, queryFn, 0));
}

function refreshAfter<T>(
  previous: Promise<unknown>,
  client: QueryClient,
  queryKey: QueryKey,
  queryFn: () => Promise<T>,
): Promise<T> {
  return previous.then(
    () => fetchFresh(client, queryKey, queryFn),
    () => fetchFresh(client, queryKey, queryFn),
  );
}

/** Keep the local rows in each open panel synchronized when another
 * consumer updates their shared entity query. */
export function subscribeSharedSchemaRows<T>(
  client: QueryClient,
  queryKey: QueryKey,
  onRows: (rows: T) => void,
): () => void {
  const hash = hashKey(queryKey);
  return client.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.query.queryHash !== hash || event.action.type !== "success") return;
    const rows: unknown = event.query.state.data;
    if (rows !== undefined) onRows(rows as T);
  });
}
