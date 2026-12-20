// ---------------------------------------------------------- hooks
// Query hooks over the DataSource. One query loads the one AppData
// object (pattern (d): fetched once, rendered from); each hook
// below selects its slice from the cached object, so mounting ten
// panels still costs one load. Step 4's panels consume these —
// they never touch the DataSource directly.

import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import type { Business, Contact, Period, User, WorkflowStep } from "../domain/types";
import { emptyData, type AppData } from "./app-data";
import { APP_DATA_QUERY_KEY } from "./queryClient";
import { dataSource } from "./source";

/** The root query: the whole AppData object. */
export function useAppData(): UseQueryResult<AppData> {
  return useQuery({
    queryKey: APP_DATA_QUERY_KEY,
    queryFn: () => dataSource.load(),
  });
}

function useSlice<T>(select: (data: AppData) => T, fallback: T): UseQueryResult<T> {
  const query = useAppData();
  const data = (query.data ? select(query.data) : fallback) as T;
  return { ...query, data } as UseQueryResult<T>;
}

export function useBusinesses(): UseQueryResult<Business[]> {
  return useSlice((d) => d.businesses, emptyData.businesses);
}

export function useContacts(): UseQueryResult<Contact[]> {
  return useSlice((d) => d.contacts, emptyData.contacts);
}

export function useUsers(): UseQueryResult<User[]> {
  return useSlice((d) => d.users, emptyData.users);
}

/** Workflow steps, optionally narrowed to one business. */
export function useWorkflowSteps(businessId?: number): UseQueryResult<WorkflowStep[]> {
  return useSlice(
    (d) => (businessId == null ? d.workflowSteps : d.workflowSteps.filter((s) => s.businessId === businessId)),
    emptyData.workflowSteps,
  );
}

/** Review periods, optionally narrowed to one business. */
export function usePeriods(businessId?: number): UseQueryResult<Period[]> {
  return useSlice(
    (d) => {
      const periods = d.periods ?? [];
      return businessId == null ? periods : periods.filter((p) => p.businessId === businessId);
    },
    emptyData.periods ?? [],
  );
}
