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
export const FACT_TYPES = ["reported", "verified", "interpretation", "unresolved"] as const;
export type Fact = { type: (typeof FACT_TYPES)[number]; text: string; evidence: string[]; reportedBy?: string | null; verifiedAgainst?: string | null; occurredDate?: string | null };
/** Issue, action and decision content (one loose shape; the server validates each kind). */
export type OpContent = { title: string; sites: string[]; mentionedSites?: string[]; facts: Fact[]; stateEvidence: string[]; limitations?: string | null; state: string;
  category?: string; description?: string; subjects?: string[]; occurredDate?: string | null; identifiedDate?: string | null; resolvedDate?: string | null; resolution?: string | null;
  reviewFlag?: string | null; assignment?: "assigned" | "proposed"; owner?: string | null; due?: string | null; dueDate?: string | null; completedDate?: string | null; issue?: string | null;
  decision?: string; decidedBy?: string | null; decidedDate?: string | null };
export type RecordBrief = { id: string; kind: string; title: string; status: string; state: string | null };
type RecordBase = {
  id: string; status: "proposed" | "approved" | "rejected" | "applied"; projectId: string; scope: "project" | "site" | null; siteId: string | null; site: string | null;
  blinded: boolean; sites: { id: string; label: string | null }[]; edited: boolean; conversationId?: string; proposedBy: string | null; state: string | null; revision: number;
  evidence: { reference: string; documentName: string; versionId: string; location: string; available: boolean; record?: string | null }[];
  sources: (RecordSource & { recordId?: string })[]; proposedAt: number; decidedAt: number | null; decisionNote: string | null; approvedBy: string | null;
  suggestedScope?: { scope: "project" } | { scope: "site"; siteId: string } | null; suggestedSites?: { selected: string[]; candidates: string[] };
  links?: { issue: RecordBrief | null; related: RecordBrief[]; sources: RecordBrief[] } | null;
  targetId?: string; change?: string | null; baseRevision?: number; similar?: { id: string; title: string; state: string | null; date: string | null }[];
};
export type ContactLogRecord = RecordBase & { kind: "contact_log"; content: ContactLogContent };
export type OpRecord = RecordBase & { kind: "issue" | "action" | "decision"; content: OpContent; target?: { content: OpContent; revision: number; state: string | null; scope: string; site: string | null } };
export type OperationalRecord = ContactLogRecord | OpRecord;
export type Decision = { action: "approve" | "reject"; content?: ContactLogContent | OpContent; scope?: "project" | "site"; siteId?: string; siteIds?: string[]; note?: string; acknowledgePrivateSources?: boolean };
export type RecordFilter = { siteIds: string[]; from?: string; to?: string; methods: string[]; status: "approved" | "proposed" | "rejected"; query?: string;
  kinds?: string[]; states?: string[]; open?: boolean; dueBefore?: string };
export type Revision = { revision: number; content: ContactLogContent | OpContent; decidedBy: string | null; decidedAt: number; change: string | null };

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
  for (const k of f.kinds ?? []) params.append("kind", k);
  for (const x of f.states ?? []) params.append("state", x);
  if (f.open) params.set("open", "1");
  if (f.dueBefore) params.set("dueBefore", f.dueBefore);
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

export function useRecordHistory(recordId: string, enabled: boolean) {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: orgKey(orgId, "record", recordId, "history"), enabled,
    queryFn: () => api<{ revisions: Revision[] }>(orgPath(orgId, `records/${enc(recordId)}/history`)).then((r) => r.revisions)
  });
}
