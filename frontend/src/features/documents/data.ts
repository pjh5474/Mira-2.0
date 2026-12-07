// Document & Review Workspace server state: the existing Product routes only (versions/<id>/meta, review-text, review-requests, review,
// export; reviews/<id>/decision and withdraw; documents/<id>/share; projects/<id> and its documents). The server decides every
// permission and state transition; the page reflects them. One exact version per page: nothing here resolves a newer or different version.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, apiBlob, orgPath, uploadFile } from "@/lib/api";
import type { ProjectDocument, ProjectOverview, ReviewRequest, ReviewText, VersionMeta } from "@/lib/contracts";
import { orgKey } from "@/app/query-client";
import { useOrg } from "@/app/org";

const enc = encodeURIComponent;

/** Project overview (membership, role and actions, sites). Read-only; no audit or state change. */
export const projectOverviewQuery = (orgId: string, projectId: string) => ({
  queryKey: orgKey(orgId, "project", projectId, "overview"), queryFn: () => api<ProjectOverview>(orgPath(orgId, `projects/${enc(projectId)}`))
});
/** The project's complete document list (permission-filtered by the server; latest version of each). Read-only; no audit or state change. */
export const projectDocumentsQuery = (orgId: string, projectId: string) => ({
  queryKey: orgKey(orgId, "project", projectId, "documents"),
  queryFn: () => api<{ documents: ProjectDocument[] }>(orgPath(orgId, `projects/${enc(projectId)}/documents`)).then((r) => r.documents)
});

export function useProjectOverview(projectId: string) {
  const { orgId } = useOrg();
  return useQuery(projectOverviewQuery(orgId, projectId));
}

/** Used to confirm that a version belongs to the project and to find its document, scope, site and version number. */
export function useProjectDocuments(projectId: string) {
  const { orgId } = useOrg();
  return useQuery(projectDocumentsQuery(orgId, projectId));
}

export function useVersionMeta(versionId: string) {
  const { orgId } = useOrg();
  return useQuery({ queryKey: orgKey(orgId, "version", versionId, "meta"), queryFn: () => api<VersionMeta>(orgPath(orgId, `versions/${enc(versionId)}/meta`)) });
}

/**
 * The draft's extracted text. Each read is an audited review view on the server, so it is read once when the page opens (not again on
 * window focus) and only when the caller's role allows it (draft.review or draft.export); the server re-checks.
 */
export function useReviewText(versionId: string, allowed: boolean) {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: orgKey(orgId, "version", versionId, "review-text"),
    queryFn: () => api<ReviewText>(orgPath(orgId, `versions/${enc(versionId)}/review-text`)),
    enabled: allowed, staleTime: Infinity, refetchOnWindowFocus: false
  });
}

/**
 * OWN-01: the rendered view of a generated draft (the PDF LibreOffice made of these exact bytes at the end of the Writer's run). Each read is
 * the same audited review view as the text, so it is read once per page session, only for a reader the role allows, and kept in memory only.
 */
export function useDraftPreview(versionId: string, allowed: boolean) {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: orgKey(orgId, "version", versionId, "preview"),
    queryFn: () => apiBlob(orgPath(orgId, `versions/${enc(versionId)}/preview`)),
    enabled: allowed, staleTime: Infinity, refetchOnWindowFocus: false
  });
}

export function useVersionReviews(versionId: string) {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: orgKey(orgId, "version", versionId, "review-requests"),
    queryFn: () => api<{ requests: ReviewRequest[] }>(orgPath(orgId, `versions/${enc(versionId)}/review-requests`)).then((r) => r.requests)
  });
}

/** Every write refreshes this version's records and the queues and lists that show them. */
function useVersionMutation<V>(versionId: string, projectId: string, run: (orgId: string, v: V) => Promise<unknown>) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => run(orgId, v),
    onSettled: () => Promise.all([
      qc.invalidateQueries({ queryKey: orgKey(orgId, "version", versionId, "meta") }),
      qc.invalidateQueries({ queryKey: orgKey(orgId, "version", versionId, "review-requests") }),
      qc.invalidateQueries({ queryKey: orgKey(orgId, "project", projectId, "documents") }),
      qc.invalidateQueries({ queryKey: orgKey(orgId, "reviews") }),
      qc.invalidateQueries({ queryKey: orgKey(orgId, "workspace") })
    ])
  });
}

/** 내용 검토 기록: a person's review note on the draft. Not formal approval. */
export const useContentReview = (versionId: string, projectId: string) =>
  useVersionMutation<string>(versionId, projectId, (orgId, note) => api(orgPath(orgId, `versions/${enc(versionId)}/review`), { method: "POST", json: { note } }));

export const useRequestReview = (versionId: string, projectId: string) =>
  useVersionMutation<string>(versionId, projectId, (orgId, scope) => api(orgPath(orgId, `versions/${enc(versionId)}/review-requests`), { method: "POST", json: { scope } }));

export const useDecideReview = (versionId: string, projectId: string) =>
  useVersionMutation<{ requestId: string; decision: "approved" | "changes_requested"; note: string }>(versionId, projectId, (orgId, v) =>
    api(orgPath(orgId, `reviews/${enc(v.requestId)}/decision`), { method: "POST", json: { decision: v.decision, note: v.note } }));

export const useWithdrawReview = (versionId: string, projectId: string) =>
  useVersionMutation<string>(versionId, projectId, (orgId, requestId) => api(orgPath(orgId, `reviews/${enc(requestId)}/withdraw`), { method: "POST" }));

/** Promotion of the author's private draft to the project record (never wider than its sources' scope; the server decides the scope). */
export const useShareDraft = (versionId: string, projectId: string) =>
  useVersionMutation<string>(versionId, projectId, (orgId, documentId) => api(orgPath(orgId, `documents/${enc(documentId)}/share`), { method: "POST" }));

/** The audited DOCX export (draft.export): a plain same-origin download link, as in /app; the server records attempt, issue or denial. */
export const exportHref = (orgId: string, versionId: string) => "/api/app/" + orgPath(orgId, `versions/${enc(versionId)}/export`);

/**
 * Registration of a project document (doc.register): a 자료 or 양식, project-wide or for one site, optionally unblinded-only. The server
 * refuses a place the registrant could not read (unassigned site, unblinded material without unblinded access) and validates the file.
 */
export interface NewProjectDocument { file: File; title: string; kind: "source" | "template"; siteId: string | null; blinded: boolean }
export function useRegisterDocument(projectId: string) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: NewProjectDocument) => uploadFile<{ documentId: string; versionId: string }>(orgPath(orgId, `projects/${enc(projectId)}/documents`), v.file, {
      title: v.title.trim(), kind: v.kind, blinded: v.blinded ? "true" : "false", ...(v.siteId ? { scope: "site", siteId: v.siteId } : { scope: "project" })
    }),
    onSettled: () => qc.invalidateQueries({ queryKey: orgKey(orgId, "project", projectId, "documents") })
  });
}
