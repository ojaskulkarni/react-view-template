// ---------------------------------------------------------- hooks
// Query hooks over the DataSource. One query loads the one AppData
// object (pattern (d): fetched once, rendered from); each hook
// below selects its slice from the cached object, so mounting ten
// panels still costs one load. Step 4's panels consume these —
// they never touch the DataSource directly.

import { useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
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

// -------------------------------------------------------- mutations
// Step 4's write side. Every DataSource mutation resolves to the
// full updated AppData; onSuccess drops it into the one query
// cache, so every mounted panel re-renders from the new object —
// no refetch, no per-panel state to keep in sync. Panels call
// these hooks; they never touch the DataSource directly (the
// read-side rule, extended to writes).

function useDataMutation<TVariables>(
  mutationFn: (variables: TVariables) => Promise<AppData>,
): UseMutationResult<AppData, Error, TVariables> {
  const queryClient = useQueryClient();
  return useMutation<AppData, Error, TVariables>({
    mutationFn,
    onSuccess: (data) => {
      queryClient.setQueryData(APP_DATA_QUERY_KEY, data);
    },
  });
}

export function useSaveBusiness(): UseMutationResult<AppData, Error, Business> {
  return useDataMutation((b) => dataSource.saveBusiness(b));
}

export function useAddBusiness(): UseMutationResult<AppData, Error, string> {
  return useDataMutation((name) => dataSource.addBusiness(name));
}

export function useSaveContact(): UseMutationResult<AppData, Error, Contact> {
  return useDataMutation((c) => dataSource.saveContact(c));
}

export function useAddContact(): UseMutationResult<AppData, Error, string> {
  return useDataMutation((name) => dataSource.addContact(name));
}

export function useSaveUser(): UseMutationResult<AppData, Error, User> {
  return useDataMutation((u) => dataSource.saveUser(u));
}

export function useSavePeriod(): UseMutationResult<AppData, Error, Period> {
  return useDataMutation((p) => dataSource.savePeriod(p));
}

export function useSaveWorkflowStep(): UseMutationResult<AppData, Error, WorkflowStep> {
  return useDataMutation((s) => dataSource.saveWorkflowStep(s));
}
