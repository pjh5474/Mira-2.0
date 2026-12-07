// Conversation server state: the existing Product routes only. Polling only while a turn or a Writer run is pending; asks carry one
// idempotency key per submission (reused when the same text is retried); nothing is stored in the browser.
import { useRef } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, idempotencyKey, orgPath } from "@/lib/api";
import type { ConversationSummary, ConversationView, KnowledgeLibrary, ProjectDocument } from "@/lib/contracts";
import { knowledgeQuery } from "@/features/knowledge/data";
import { productionPending, titleFromRequest, turnPending } from "@/lib/presentation";
import { orgKey } from "@/app/query-client";
import { useOrg } from "@/app/org";

export const POLL_MS = 5000;
export const isPending = (v?: ConversationView) => !!v && (v.turns.some((t) => turnPending(t.state)) || v.proposals.some(productionPending));

const enc = encodeURIComponent;

export function useProjectConversations(projectId: string | undefined) {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: orgKey(orgId, "project", projectId, "conversations"),
    queryFn: () => api<{ conversations: ConversationSummary[] }>(orgPath(orgId, `projects/${enc(projectId!)}/conversations`)).then((r) => r.conversations),
    enabled: !!projectId
  });
}

/** 내 대화: the complete lists of every member project (one list request per project; never a conversation detail request). */
export function useAllConversations(projectIds: string[]) {
  const { orgId } = useOrg();
  return useQueries({
    queries: projectIds.map((pid) => ({
      queryKey: orgKey(orgId, "project", pid, "conversations"),
      queryFn: () => api<{ conversations: ConversationSummary[] }>(orgPath(orgId, `projects/${enc(pid)}/conversations`)).then((r) => r.conversations)
    }))
  });
}

export function useConversation(conversationId: string) {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: orgKey(orgId, "conversation", conversationId),
    queryFn: () => api<ConversationView>(orgPath(orgId, `conversations/${enc(conversationId)}`)),
    refetchInterval: (q) => (isPending(q.state.data) ? POLL_MS : false)
  });
}

/** One submission of the composer. The same text retried after a failure keeps its key; edited text is a new submission. */
export function useSubmission(initial: { text: string; key: string } | null = null) {
  const current = useRef<{ text: string; key: string } | null>(initial);
  return {
    next(text: string) {
      if (!current.current || current.current.text !== text) current.current = { text, key: idempotencyKey() };
      return current.current;
    },
    clear() { current.current = null; }
  };
}

export function useAsk(conversationId: string) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: { text: string; key: string }) => api(orgPath(orgId, `conversations/${enc(conversationId)}/ask`), { method: "POST", json: s }),
    onSettled: () => qc.invalidateQueries({ queryKey: orgKey(orgId, "conversation", conversationId) })
  });
}

/**
 * A request that could not be sent right after its conversation was created (for example while Mira is unavailable) is handed to the
 * conversation page in memory, so the user's text and the error are not lost. Never written to browser storage.
 */
const handoff = new Map<string, { text: string; key: string; error: unknown }>();
export const peekHandoff = (conversationId: string) => handoff.get(conversationId);
export const clearHandoff = (conversationId: string) => { handoff.delete(conversationId); };

/** Start = create the conversation (title from the request, no model call; optional starting documents) and send the first request. */
export function useStartConversation() {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { projectId: string; text: string; key: string; versionIds: string[] }) => {
      const r = await api<{ conversationId: string }>(orgPath(orgId, `projects/${enc(x.projectId)}/conversations`), { method: "POST", json: { title: titleFromRequest(x.text), versionIds: x.versionIds } });
      try { await api(orgPath(orgId, `conversations/${enc(r.conversationId)}/ask`), { method: "POST", json: { text: x.text, key: x.key } }); }
      catch (error) { handoff.set(r.conversationId, { text: x.text, key: x.key, error }); }
      return r.conversationId;
    },
    onSettled: (_d, _e, x) => Promise.all([
      qc.invalidateQueries({ queryKey: orgKey(orgId, "project", x.projectId, "conversations") }),
      qc.invalidateQueries({ queryKey: orgKey(orgId, "workspace") })
    ])
  });
}

export function useStartProduction(conversationId: string) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (x: { proposalId: string; sha256: string; confirmPaid: boolean; contractSha256: string; retryFrom?: string }) =>
      api(orgPath(orgId, `conversations/${enc(conversationId)}/production/${enc(x.proposalId)}`), { method: "POST",
        json: { sha256: x.sha256, reviewed: true, confirmPaid: x.confirmPaid, contractSha256: x.contractSha256, ...(x.retryFrom ? { retryFrom: x.retryFrom } : {}) } }),
    onSettled: () => qc.invalidateQueries({ queryKey: orgKey(orgId, "conversation", conversationId) })
  });
}

export function useAbortProduction(conversationId: string) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (runId: string) => api(orgPath(orgId, `conversations/${enc(conversationId)}/runs/${enc(runId)}/abort`), { method: "POST" }),
    onSettled: () => qc.invalidateQueries({ queryKey: orgKey(orgId, "conversation", conversationId) })
  });
}

export function useDeleteConversation(conversationId: string, projectId: string | undefined) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api(orgPath(orgId, `conversations/${enc(conversationId)}`), { method: "DELETE" }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: orgKey(orgId, "conversation", conversationId) });
      return Promise.all([qc.invalidateQueries({ queryKey: orgKey(orgId, "project", projectId, "conversations") }), qc.invalidateQueries({ queryKey: orgKey(orgId, "workspace") })]);
    }
  });
}

/** Optional starting context: the same lists the existing page offers (project documents except drafts; current Company Knowledge). */
export function useStartingDocuments(projectId: string | undefined, enabled: boolean) {
  const { orgId } = useOrg();
  const docs = useQuery({
    // Same cache entry as the complete document list (documents/data.ts), so drafts are filtered on read, never in the cached data.
    queryKey: orgKey(orgId, "project", projectId, "documents"), enabled: enabled && !!projectId,
    queryFn: () => api<{ documents: ProjectDocument[] }>(orgPath(orgId, `projects/${enc(projectId!)}/documents`)).then((r) => r.documents),
    select: (documents: ProjectDocument[]) => documents.filter((d) => d.kind !== "draft")
  });
  // The library's one cache entry (knowledge/data.ts); only current, non-retired documents are offered for new work.
  const knowledge = useQuery({ ...knowledgeQuery(orgId), enabled,
    select: (r: KnowledgeLibrary) => r.documents.filter((d) => !d.retired && d.versions.length) });
  return { docs, knowledge };
}

export const isLocked = (e: unknown) => e instanceof ApiError && e.status === 409;
