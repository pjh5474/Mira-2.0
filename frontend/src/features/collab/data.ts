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
