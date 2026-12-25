// --------------------------------------------------- query client
// The TanStack Query client for the whole app: one instance,
// created once, provided at the root (main.tsx). Defaults are set
// for a data layer that loads ONE object and renders from it:
// a 30s freshness window matches the pattern-(d) watch interval,
// and window-focus refetch is off so a hosted (MVC portal) copy
// does not re-pull on every alt-tab.

import { QueryClient } from "@tanstack/react-query";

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
