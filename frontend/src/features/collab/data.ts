// Notes and Project Q&A: server contracts and hooks (lists are paged on the server; every mutation refreshes the organization's lists).
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, orgPath } from "@/lib/api";
import { orgKey } from "@/app/query-client";
import { useOrg } from "@/app/org";

const enc = encodeURIComponent;
export const CATEGORY_LABEL: Record<string, string> = {
  irb: "IRB", contract: "계약", site_visit: "방문·모니터링", enrollment: "등록", edc_query: "EDC·쿼리", safety: "안전성", protocol_training: "계획서·교육",
  payment: "연구비", cra_change: "인력 변경", documents: "문서", investigational_product: "임상시험용 의약품", other: "기타"
};
export const INFO_TYPE_LABEL: Record<string, string> = { reminder: "할 일", site_practical: "기관 실무 정보", reference: "참고 정보", observation: "관찰", discussion_topic: "논의할 주제", idea: "아이디어", other: "기타" };

export interface Note {
  id: string; projectId: string | null; scope: "personal" | "project" | "site"; site: { id: string; label: string | null } | null; title: string; titleSource: string; body: string; summary: string | null;
  categories: string[]; tags: string[]; infoType: string | null; suggestedSites: { id: string; label: string | null }[]; retrieval: "auto" | "never"; pinned: boolean; revision: number;
  userFields: string[]; enrichStatus: string; mine: boolean; owner: string | null; createdAt: number; updatedAt: number;
}
export interface QaSummary {
  id: string; projectId: string; project?: { id: string; name: string | null }; title: string; titleSource: string; question: string; status: string; visibility: string;
  site: { id: string; label: string | null } | null; sites: { id: string; label: string | null }[]; category: string | null; tags: string[]; origin: string; confirmation: string | null;
  authority: string | null; applicability: string | null; supersededBy: string | null; createdBy: string | null; createdAt: number; updatedAt: number;
  me: { role: string; pending: boolean; unread: number } | null;
}
export interface QaPost { id: string; seq: number; kind: string; author: string | null; authorId: string; onBehalf: string | null; channel: string | null; saidDate: string | null; body: string;
  evidence: { documentName: string; location: string; reference: string; versionId: string; available: boolean }[]; conversationId: string | null; at: number }
export interface QaThread { thread: QaSummary & { question: string; questioner: string | null; questionDate: string | null; questionChannel: string | null; confirmedPostId: string | null;
  confirmedBy: string | null; confirmedAt: number | null; publishedBy: string | null; publishedAt: number | null; userFields: string[] }; posts: QaPost[];
  participants: { userId: string; name: string | null; role: string; pending: boolean }[] }

type Page<K extends string, T> = { [k in K]: T[] } & { next: { at: number; id: string } | null };
export function useNotes(f: Record<string, string | string[] | undefined>) {
  const { orgId } = useOrg();
  return useInfiniteQuery({
    queryKey: orgKey(orgId, "notes", f), initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(f)) for (const x of [v].flat()) if (x) q.append(k, x);
      if (pageParam) q.set("cursor", pageParam);
      return api<Page<"notes", Note>>(orgPath(orgId, `notes?${q}`));
    },
    getNextPageParam: (p) => (p.next ? JSON.stringify(p.next) : null),
    refetchInterval: (q) => (q.state.data?.pages.some((p) => p.notes.some((n) => n.enrichStatus === "pending" || n.enrichStatus === "running")) ? 4000 : false)
  });
}
/** Q&A counts by status over every thread the reader may read in the project (overview), not just the first loaded page. */
export function useQaCounts(projectId: string) {
  const { orgId } = useOrg();
  return useQuery({ queryKey: orgKey(orgId, "qa", "summary", projectId), refetchInterval: 30000,
    queryFn: () => api<{ byStatus: Record<string, number>; mine: number }>(orgPath(orgId, `projects/${enc(projectId)}/qa/summary`)) });
}

export function useQaList(f: Record<string, string | string[] | undefined>) {
  const { orgId } = useOrg();
  return useInfiniteQuery({
    queryKey: orgKey(orgId, "qa", f), initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(f)) for (const x of [v].flat()) if (x) q.append(k, x);
      if (pageParam) q.set("cursor", pageParam);
      return api<Page<"threads", QaSummary>>(orgPath(orgId, `qa?${q}`));
    },
    getNextPageParam: (p) => (p.next ? JSON.stringify(p.next) : null)
  });
}
export function useQaThread(id: string | null) {
  const { orgId } = useOrg();
  return useQuery({ queryKey: orgKey(orgId, "qa-thread", id), enabled: !!id, refetchInterval: 15000, queryFn: () => api<QaThread>(orgPath(orgId, `qa/${enc(id!)}`)) });
}
/** Any collaboration mutation (POST path, JSON body); refreshes notes, Q&A and My Work. */
export function useCollab<T = unknown>() {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (x: { path: string; json: unknown }) => api<T>(orgPath(orgId, x.path), { method: "POST", json: x.json }),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: orgKey(orgId, "notes") }), qc.invalidateQueries({ queryKey: orgKey(orgId, "qa") }),
      qc.invalidateQueries({ queryKey: orgKey(orgId, "qa-thread") }), qc.invalidateQueries({ queryKey: orgKey(orgId, "my-work") }),
      qc.invalidateQueries({ queryKey: orgKey(orgId, "monitoring") }), qc.invalidateQueries({ queryKey: orgKey(orgId, "visit") })])
  });
}

export const QA_STATUS: Record<string, { label: string; tone: "neutral" | "info" | "warning" | "danger" | "success" }> = {
  open: { label: "답변 대기", tone: "warning" }, answered: { label: "답변됨", tone: "info" }, confirmed: { label: "확정", tone: "success" },
  published: { label: "게시됨", tone: "success" }, superseded: { label: "대체됨", tone: "neutral" }, closed: { label: "종료", tone: "neutral" }
};

// Monitoring (visits and report deadlines from the project's rules): shared by the Monitoring page and the project overview.
export type Rules = { basis: "working" | "calendar"; reportDraftDays: number | null; reportFinalDays: number | null; followUpLetterDays: number | null; holidays: string[];
  calendar?: { country: string | null; workingDays?: string[] } | null; siteHolidays?: Record<string, string[]> | null;
  source: { documentName: string; versionId: string | null; location: string; quote: string; withheld?: boolean } | null; note: string | null };
export type Deadline = { step: string; due: string; doneOn: string | null; state: string; daysLeft: number | null; coverage?: "complete" | "incomplete"; basis?: { country: string | null; missingYears: number[] } };
export type Visit = { id: string; title: string; state: string | null; visitType: string | null; sites: { id: string; label: string | null }[]; date: string | null; actualDate: string | null;
  plannedDate: string | null; revisedPlannedDate: string | null; phase: string; events: { kind: string; date: string; note: string | null; by: string | null; recordedAgainst?: { due: string; coverage: string } | null }[]; deadlines: Deadline[];
  ownerName: string | null; owner: string | null; links: { purpose: string; n: number }[] };
export const STEP: Record<string, string> = { report_draft: "MVR 초안", report_final: "최종 MVR", followup_letter: "후속 서신" };
export function useMonitoring(projectId: string) {
  const { orgId } = useOrg();
  return useQuery({ queryKey: orgKey(orgId, "monitoring", projectId), queryFn: () => api<{ asOf: string; rules: Rules | null; visits: Visit[] }>(orgPath(orgId, `projects/${enc(projectId)}/monitoring`)) });
}
const DL_TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = { done: "success", done_late: "warning", overdue: "danger", due: "warning", upcoming: "neutral" };
export const tone = (d: Deadline) => (d.coverage === "incomplete" && d.state !== "overdue" ? "warning" : DL_TONE[d.state] ?? "neutral");
/** A provisional deadline (a year without a holiday calendar) is marked once, briefly; the rules panel explains it. */
export const dlLabel = (d: Deadline) => `${STEP[d.step]} ${d.due}${d.doneOn ? ` · ${d.state === "done" ? "완료" : "지연 완료"} ${d.doneOn}` : d.state === "overdue" ? " · 기한 지남" : d.daysLeft !== null ? ` · ${d.daysLeft}일 남음` : ""}${d.coverage === "incomplete" && !d.doneOn ? " · 잠정" : ""}`;
