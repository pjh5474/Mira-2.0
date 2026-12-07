// Review queues: the existing GET reviews routes only. "mine" = open requests the caller can decide plus every request the caller made
// (server-filtered, open first, at most 200); a project queue = the project's requests the caller may read. Every write (documents/data.ts)
// invalidates the "reviews" keys, so the queues and the navigation count follow decisions, requests and withdrawals.
import { useQueries, useQuery } from "@tanstack/react-query";
import { api, orgPath } from "@/lib/api";
import type { ReviewRequest } from "@/lib/contracts";
import { orgKey } from "@/app/query-client";
import { useOrg } from "@/app/org";

const get = (orgId: string, path: string) => api<{ requests: ReviewRequest[] }>(orgPath(orgId, path)).then((r) => r.requests);

/** The same query as the navigation count (shell.tsx), so both always agree. */
export function useMyReviews() {
  const { orgId } = useOrg();
  return useQuery({ queryKey: orgKey(orgId, "reviews", "mine"), queryFn: () => get(orgId, "reviews") });
}

export function useProjectReviews(projectId: string) {
  const { orgId } = useOrg();
  return useQuery({ queryKey: orgKey(orgId, "reviews", "project", projectId), queryFn: () => get(orgId, `reviews?project=${encodeURIComponent(projectId)}`) });
}

/** Project queues for several projects (home: projects whose review work the caller coordinates). One list request per project. */
export function useProjectsReviews(projectIds: string[]) {
  const { orgId } = useOrg();
  return useQueries({
    queries: projectIds.map((pid) => ({ queryKey: orgKey(orgId, "reviews", "project", pid), queryFn: () => get(orgId, `reviews?project=${encodeURIComponent(pid)}`) }))
  });
}

/** Decisions the server says the caller can make now. */
export const toDecide = (rs: ReviewRequest[]) => rs.filter((q) => q.status === "open" && q.canDecide);

/** The newest request of each version among those given (the version's current formal-review status as far as these records show). */
export function latestPerVersion(rs: ReviewRequest[]) {
  const m = new Map<string, ReviewRequest>();
  for (const q of rs) { const c = m.get(q.versionId); if (!c || q.createdAt > c.createdAt) m.set(q.versionId, q); }
  return m;
}

/** The Document & Review Workspace of the request's exact version, in the request's own project (from the server record). */
export const reviewHref = (q: ReviewRequest) => `/p/${q.projectId}/d/${q.versionId}`;
