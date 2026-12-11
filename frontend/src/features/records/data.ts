// Operational Records (Slice 3, first kind: Contact Log): the conversation's proposals and the project's approved records. The server
// decides visibility (owner-only proposals; approved records by project, site and blinding) and every decision.
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, orgPath } from "@/lib/api";
import { orgKey } from "@/app/query-client";
import { useOrg } from "@/app/org";

export const METHODS = ["phone", "email", "meeting", "site_visit", "remote_visit", "message", "other", "unknown"] as const;
export const ITEM_TYPES = ["reported", "verified", "interpretation", "decision", "unresolved", "action"] as const;
export type RecordItem = { type: (typeof ITEM_TYPES)[number]; text: string; evidence: string[]; reportedBy?: string | null; verifiedAgainst?: string | null; occurredDate?: string | null;
  assignment?: "assigned" | "proposed" | null; owner?: string | null; due?: string | null; dueDate?: string | null; followsUp?: number | null; reviewFlag?: "safety" | "deviation" | "consent" | "privacy" | "other" | null };
export const CONTACT_CATEGORIES = ["irb", "contract", "site_visit", "enrollment", "edc_query", "safety", "protocol_training", "payment", "cra_change", "documents", "investigational_product", "other"] as const;
export type ContactLogContent = { method: (typeof METHODS)[number]; contactDate?: string | null; recordedDate?: string | null; subject: string;
  direction?: "outgoing" | "incoming" | "both" | null; categories?: string[]; responsibleCra?: string | null; sites: string[]; mentionedSites?: string[];
  participants: { name: string; role?: string | null; organization?: string | null }[]; items: RecordItem[]; limitations?: string | null };
export type RecordSource = { versionId: string; name: string; visibility: "personal" | "project" | "site" | "company"; site: string | null; blinded: boolean; taskUpload?: boolean };
export const FACT_TYPES = ["reported", "verified", "interpretation", "unresolved"] as const;
export type Fact = { type: (typeof FACT_TYPES)[number]; text: string; evidence: string[]; reportedBy?: string | null; verifiedAgainst?: string | null; occurredDate?: string | null };
/** Issue, action and decision content (one loose shape; the server validates each kind). */
export type OpContent = { title: string; sites: string[]; mentionedSites?: string[]; facts: Fact[]; stateEvidence: string[]; limitations?: string | null; state: string;
  category?: string; description?: string; subjects?: string[]; occurredDate?: string | null; identifiedDate?: string | null; resolvedDate?: string | null; resolution?: string | null;
  reviewFlag?: string | null; assignment?: "assigned" | "proposed"; owner?: string | null; due?: string | null; dueDate?: string | null; completedDate?: string | null; issue?: string | null;
  decision?: string; decidedBy?: string | null; decidedDate?: string | null;
  ownerMember?: string | null; ownerExternal?: boolean; tracks?: { record: string; item: number; digest?: string }[];
  level?: "study" | "site"; visitType?: string | null; plannedDate?: string | null; revisedPlannedDate?: string | null; revisionReason?: string | null; actualDate?: string | null };
export type RecordBrief = { id: string; kind: string; title: string; status: string; state: string | null };
type RecordBase = {
  id: string; status: "proposed" | "approved" | "rejected" | "applied"; projectId: string; scope: "project" | "site" | null; siteId: string | null; site: string | null;
  blinded: boolean; sites: { id: string; label: string | null }[]; edited: boolean; conversationId?: string; proposedBy: string | null; state: string | null; revision: number;
  evidence: { reference: string; documentName: string; versionId: string; location: string; available: boolean; record?: string | null;
    audio?: { versionId: string; start: number; end: number; title: string | null } }[];
  sources: (RecordSource & { recordId?: string })[]; proposedAt: number; decidedAt: number | null; decisionNote: string | null; approvedBy: string | null;
  suggestedScope?: { scope: "project" } | { scope: "site"; siteId: string } | null; suggestedSites?: { selected: string[]; candidates: string[] };
  links?: { issue: RecordBrief | null; related: RecordBrief[]; sources: RecordBrief[]; items?: { item: number; records: RecordBrief[] }[]; openLinked?: number } | null;
  dateIssues?: string[]; asOf?: string;
  ownerName?: string | null; tracked?: { log: RecordBrief; item: number; type: string | null; text: string | null; changed: boolean }[];
  targetId?: string; change?: string | null; baseRevision?: number; similar?: { id: string; title: string; state: string | null; date: string | null }[];
};
export type ContactLogRecord = RecordBase & { kind: "contact_log"; content: ContactLogContent };
export type OpRecord = RecordBase & { kind: "issue" | "action" | "decision" | "milestone"; content: OpContent; target?: { content: OpContent; revision: number; state: string | null; scope: string; site: string | null } };
export type OperationalRecord = ContactLogRecord | OpRecord;
export type Decision = { action: "approve" | "reject"; content?: ContactLogContent | OpContent; scope?: "project" | "site"; siteId?: string; siteIds?: string[]; note?: string; acknowledgePrivateSources?: boolean;
  owner?: OwnerChoice; issue?: string | null; tracks?: { record: string; item: number }[] };
export type OwnerChoice = { member: string | null; external: boolean };
export type RecordFilter = { siteIds: string[]; from?: string; to?: string; methods: string[]; status: "approved" | "proposed" | "rejected"; query?: string;
  kinds?: string[]; states?: string[]; open?: boolean; dueBefore?: string; owner?: string; categories?: string[] };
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
  if (f.owner) params.set("owner", f.owner);
  for (const c of f.categories ?? []) params.append("category", c);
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
    queryFn: () => api<{ excerpt: string | null; location: string; documentName: string; matchesCitation?: boolean; note?: string; limitations?: string; audio?: { versionId: string; start: number; end: number } }>(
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

/** The CRA links, changes or removes an approved record's owner (a new revision; the stated owner wording stays). */
export function useAssignOwner(projectId: string) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...v }: OwnerChoice & { id: string; revision: number }) => api<{ revision: number }>(orgPath(orgId, `records/${enc(id)}/owner`), { method: "POST", json: v }),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: orgKey(orgId, "project", projectId) }), qc.invalidateQueries({ queryKey: orgKey(orgId, "record") })])
  });
}

/** One approved record (a Timeline entry opens the authoritative record). */
export function useRecord(recordId: string, enabled: boolean) {
  const { orgId } = useOrg();
  return useQuery({ queryKey: orgKey(orgId, "record", recordId), enabled, queryFn: () => api<{ record: OperationalRecord }>(orgPath(orgId, `records/${enc(recordId)}`)).then((r) => r.record) });
}

export type TimelineRecordRef = { id: string; kind: string; title: string; state: string | null; revision: number; sites: { id: string; label: string | null }[];
  level: string | null; category: string | null; visitType: string | null; plannedDate: string | null; revisedPlannedDate: string | null; actualDate: string | null;
  due: string | null; dueDate: string | null; method: string | null; assignment: string | null; owner: string | null; ownerMember: string | null; ownerName: string | null; ownerExternal: boolean };
export type TimelineEntry = { date: string; key: string } & ({ type: "record"; dateKind: string; record: TimelineRecordRef }
  | { type: "document"; event: "registered" | "reviewed"; at: number; document: { id: string; title: string; versionId: string; name: string; seq: number; site: string | null } });
export type TimelineFilter = { siteIds: string[]; includeStudy?: boolean; from?: string; to?: string; types: string[]; states: string[]; owner?: string; order: "asc" | "desc" };
export type TimelineSummary = { today: string; sites: { id: string; label: string }[]; counts: { siteId: string | null; kind: string; open: number; overdue: number }[]; milestones: TimelineRecordRef[] };

/** The Timeline: one filtered page at a time (server-side filters and cursor). */
export function useTimeline(projectId: string, f: TimelineFilter, enabled = true) {
  const { orgId } = useOrg();
  const params = new URLSearchParams();
  for (const id of f.siteIds) params.append("siteId", id);
  if (f.includeStudy) params.set("includeStudy", "1");
  if (f.from) params.set("from", f.from);
  if (f.to) params.set("to", f.to);
  for (const t of f.types) params.append("type", t);
  for (const x of f.states) params.append("state", x);
  if (f.owner) params.set("owner", f.owner);
  params.set("order", f.order);
  return useInfiniteQuery({
    queryKey: orgKey(orgId, "project", projectId, "timeline", params.toString()), enabled,
    initialPageParam: "",
    queryFn: ({ pageParam }) => api<{ entries: TimelineEntry[]; next: string | null }>(orgPath(orgId, `projects/${enc(projectId)}/timeline?${params}${pageParam ? `&cursor=${enc(pageParam)}` : ""}`)),
    getNextPageParam: (last) => last.next ?? undefined
  });
}

export function useTimelineSummary(projectId: string, siteIds: string[] = []) {
  const { orgId } = useOrg();
  const params = new URLSearchParams();
  for (const id of siteIds) params.append("siteId", id);
  return useQuery({ queryKey: orgKey(orgId, "project", projectId, "timeline-summary", params.toString()),
    queryFn: () => api<TimelineSummary>(orgPath(orgId, `projects/${enc(projectId)}/timeline/summary?${params}`)) });
}

/** My Actions (GET my-work): my linked open records across projects, unlinked records at my sites, my pending proposals. */
export type MyWorkItem = TimelineRecordRef & { project: { id: string; name: string }; date: string | null; when?: "overdue" | "soon" | "later" | "undated"; conversationId?: string; proposedAt?: number };
export function useMyWork(enabled = true) {
  const { orgId } = useOrg();
  // Refreshed every minute so a question or assignment from a colleague shows without a reload (sidebar badge and My Work).
  return useQuery({ queryKey: orgKey(orgId, "my-work"), enabled, refetchInterval: 60_000, queryFn: () => api<{ asOf: string; mine: MyWorkItem[]; unlinked: MyWorkItem[]; proposals: MyWorkItem[]; truncated: boolean; questions?: import("@/features/collab/data").QaSummary[] }>(orgPath(orgId, "my-work")) });
}
