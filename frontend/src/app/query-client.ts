// Server state (TanStack Query). Deliberately plain: in memory only (no persistence of clinical content, conversations or drafts), no
// client-side synchronization layer. Query keys start with ["org", orgId, ...] so one organization's data is removed when the user switches
// to another (OrgProvider). A query that fails is shown as failed: pages render `error` before `data`, so data from before an access loss,
// a lock or a deletion is never displayed next to the error (useServerData).
import { QueryClient, type UseQueryResult } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // 4xx are answers, not transient failures: never retried. One retry for network/5xx.
      retry: (count, e) => !(e instanceof ApiError && e.status < 500) && count < 1,
      staleTime: 0,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: true // re-checks access when the user returns to the tab
    },
    mutations: { retry: false }
  }
});

export const orgKey = (orgId: string, ...rest: unknown[]) => ["org", orgId, ...rest] as const;

/** The data a page may show: none once the latest fetch failed (no stale content beside an error). */
export function useServerData<T>(q: UseQueryResult<T>): T | undefined {
  return q.isError ? undefined : q.data;
}
