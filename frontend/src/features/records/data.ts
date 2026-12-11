// Operational Records (Slice 3, first kind: Contact Log): the conversation's proposals and the project's approved records. The server
// decides visibility (owner-only proposals; approved records by project, site and blinding) and every decision.
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, orgPath } from "@/lib/api";
import { orgKey } from "@/app/query-client";
import { useOrg } from "@/app/org";

export const METHODS = ["phone", "email", "meeting", "site_visit", "remote_visit", "message", "other", "unknown"] as const;
export const ITEM_TYPES = ["reported", "verified", "interpretation", "decision", "unresolved", "action"] as const;
export type RecordItem = { type: (typeof ITEM_TYPES)[number]; text: string; evidence: string[]; reportedBy?: string | null; verifiedAgainst?: string | null; occurredDate?: string | null;
  assignment?: "assigned" | "proposed" | null; owner?: string | null; due?: string | null; followsUp?: number | null; reviewFlag?: "safety" | "deviation" | "consent" | "privacy" | "other" | null };
export type ContactLogContent = { method: (typeof METHODS)[number]; contactDate?: string | null; recordedDate?: string | null; subject: string; sites: string[]; mentionedSites?: string[];
  participants: { name: string; role?: string | null; organization?: string | null }[]; items: RecordItem[]; limitations?: string | null };
export type RecordSource = { versionId: string; name: string; visibility: "personal" | "project" | "site" | "company"; site: string | null; blinded: boolean; taskUpload?: boolean };
export type OperationalRecord = {
  id: string; kind: "contact_log"; status: "proposed" | "approved" | "rejected"; projectId: string; scope: "project" | "site" | null; siteId: string | null; site: string | null;
  blinded: boolean; sites: { id: string; label: string | null }[]; content: ContactLogContent; edited: boolean; conversationId?: string; proposedBy: string | null;
  evidence: { reference: string; documentName: string; versionId: string; location: string; available: boolean }[];
  sources: RecordSource[]; proposedAt: number; decidedAt: number | null; decisionNote: string | null; approvedBy: string | null;
  suggestedScope?: { scope: "project" } | { scope: "site"; siteId: string } | null; suggestedSites?: { selected: string[]; candidates: string[] };
};
export type Decision = { action: "approve" | "reject"; content?: ContactLogContent; scope?: "project" | "site"; siteId?: string; siteIds?: string[]; note?: string; acknowledgePrivateSources?: boolean };
export type RecordFilter = { siteIds: string[]; from?: string; to?: string; methods: string[]; status: "approved" | "proposed" | "rejected"; query?: string };

const enc = encodeURIComponent;

export function useConversationRecords(conversationId: string, poll: boolean) {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: orgKey(orgId, "conversation", conversationId, "records"),
    queryFn: () => api<{ records: OperationalRecord[] }>(orgPath(orgId, `conversations/${enc(conversationId)}/records`)).then((r) => r.records),
    refetchInterval: poll ? 5000 : false
  });
}

/** One filtered page at a time (server-side filters and cursor); "더 보기" fetches the next page only. */
export function useProjectRecords(projectId: string, f: RecordFilter) {
  const { orgId } = useOrg();
  const params = new URLSearchParams();
  for (const id of f.siteIds) params.append("siteId", id);
  for (const m of f.methods) params.append("method", m);
  if (f.from) params.set("from", f.from);
  if (f.to) params.set("to", f.to);
  if (f.query) params.set("q", f.query);
  params.set("status", f.status);
  return useInfiniteQuery({
    queryKey: orgKey(orgId, "project", projectId, "records", params.toString()),
    initialPageParam: "",
    queryFn: ({ pageParam }) => api<{ records: OperationalRecord[]; next: string | null }>(orgPath(orgId, `projects/${enc(projectId)}/records?${params}${pageParam ? `&cursor=${enc(pageParam)}` : ""}`)),
    getNextPageParam: (last) => last.next ?? undefined
  });
}

export function useDecideRecord(conversationId: string, projectId: string) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...d }: Decision & { id: string }) => api<{ status: string }>(orgPath(orgId, `records/${enc(id)}/decision`), { method: "POST", json: d }),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: orgKey(orgId, "conversation", conversationId, "records") }),
      qc.invalidateQueries({ queryKey: orgKey(orgId, "project", projectId, "records") })])
  });
}

export function useRecordExcerpt(recordId: string, reference: string, enabled: boolean) {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: ["record-evidence", orgId, recordId, reference], enabled, staleTime: Infinity, retry: false,
    queryFn: () => api<{ excerpt: string | null; location: string; documentName: string; matchesCitation?: boolean; note?: string; limitations?: string }>(
      orgPath(orgId, `records/${enc(recordId)}/evidence/${enc(reference)}`))
  });
}
