// ---------------------------------------------------------- hooks
// Query hooks over the DataSource. One query loads the one AppData
// object (pattern (d): fetched once, rendered from); each hook
// below selects its slice from the cached object, so mounting ten
// panels still costs one load. Step 4's panels consume these —
// they never touch the DataSource directly.

import { useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
import type { Attachment, Business, Contact, Message, Period, User, WorkflowStep } from "../domain/types";
import { emptyData, type AppData } from "./app-data";
import { APP_DATA_QUERY_KEY } from "./queryClient";
import { dataSource, type AddAttachmentInput, type SendMessageInput } from "./source";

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

/** Mail messages, optionally narrowed to one business (the
 * Communication panel reads all; a business record reads its
 * own history). */
export function useMessages(businessId?: number): UseQueryResult<Message[]> {
  return useSlice(
    (d) => {
      const rows = d.messages ?? [];
      return businessId == null ? rows : rows.filter((m) => m.businessId === businessId);
    },
    emptyData.messages ?? [],
  );
}

/** Attachment metadata rows, optionally narrowed to one business
 * and/or one workflow step. Metadata only — the bytes move
 * through useDownloadAttachment, never through the query cache. */
export function useAttachments(businessId?: number, stepNumber?: number): UseQueryResult<Attachment[]> {
  return useSlice(
    (d) => {
      const rows = d.attachments ?? [];
      return rows.filter(
        (a) =>
          (businessId == null || a.businessId === businessId) &&
          (stepNumber == null || a.stepNumber === stepNumber),
      );
    },
    emptyData.attachments ?? [],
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

export interface AddAttachmentVariables {
  input: AddAttachmentInput;
  file: File;
}

export function useAddAttachment(): UseMutationResult<AppData, Error, AddAttachmentVariables> {
  return useDataMutation(({ input, file }) => dataSource.addAttachment(input, file));
}

export function useRemoveAttachment(): UseMutationResult<AppData, Error, number> {
  return useDataMutation((id) => dataSource.removeAttachment(id));
}

export function useSendMessage(): UseMutationResult<AppData, Error, SendMessageInput> {
  return useDataMutation((input) => dataSource.sendMessage(input));
}

export function useSaveMessage(): UseMutationResult<AppData, Error, Message> {
  return useDataMutation((m) => dataSource.saveMessage(m));
}

/** Download one attachment's bytes as a browser file download.
 * Not a mutation — nothing in AppData changes — so this is a
 * plain callback hook over the source's byte channel. Resolves
 * false when the source holds no bytes for the row (the panel
 * shows its error note); true once the download has started. */
export function useDownloadAttachment(): (attachment: Attachment) => Promise<boolean> {
  return async (attachment: Attachment): Promise<boolean> => {
    const blob = await dataSource.attachmentContent(attachment.id);
    if (!blob) return false;
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement("a");
      a.href = url;
      a.download = attachment.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      // Revoke on the next tick: revoking synchronously can
      // cancel the download in some browsers.
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }
    return true;
  };
}
