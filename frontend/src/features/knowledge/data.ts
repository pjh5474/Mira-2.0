// Company Knowledge server state: the existing routes only (GET knowledge; PUT knowledge; PUT knowledge/<id>/versions; POST
// knowledge/<id>/retire). Every member reads the library; owners and admins manage it (the response's `manage` flag; the server re-checks
// every write). Versions are immutable and the current version is the latest one registered.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, orgPath, uploadFile } from "@/lib/api";
import type { KnowledgeLibrary } from "@/lib/contracts";
import { orgKey } from "@/app/query-client";
import { useOrg } from "@/app/org";

const enc = encodeURIComponent;

/** One cache entry for the complete library; screens that need a subset (conversation starting context) filter with `select`. */
export const knowledgeQuery = (orgId: string) => ({
  queryKey: orgKey(orgId, "knowledge"), queryFn: () => api<KnowledgeLibrary>(orgPath(orgId, "knowledge"))
});

export function useKnowledge() {
  const { orgId } = useOrg();
  return useQuery(knowledgeQuery(orgId));
}

function useKnowledgeMutation<V>(run: (orgId: string, v: V) => Promise<unknown>) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: V) => run(orgId, v), onSettled: () => qc.invalidateQueries({ queryKey: orgKey(orgId, "knowledge") }) });
}

export interface NewKnowledge { file: File; title: string; kind: string; applicability: string; effectiveFrom: string }
export const useRegisterKnowledge = () => useKnowledgeMutation<NewKnowledge>((orgId, v) =>
  uploadFile<{ documentId: string; versionId: string }>(orgPath(orgId, "knowledge"), v.file,
    { title: v.title.trim() || v.file.name, kind: v.kind, applicability: v.applicability, effectiveFrom: v.effectiveFrom }));

/** A new version; `applicability` only when the manager changed it (the server then updates the document's scope text). */
export interface NewKnowledgeVersion { documentId: string; file: File; effectiveFrom: string; note: string; applicability?: string }
export const useAddKnowledgeVersion = () => useKnowledgeMutation<NewKnowledgeVersion>((orgId, v) =>
  uploadFile<{ versionId: string; seq: number }>(orgPath(orgId, `knowledge/${enc(v.documentId)}/versions`), v.file,
    { effectiveFrom: v.effectiveFrom, note: v.note, ...(v.applicability !== undefined ? { applicability: v.applicability } : {}) }));

/** Retire (stop offering for new work; nothing is deleted) or restore. */
export const useRetireKnowledge = () => useKnowledgeMutation<{ documentId: string; retired: boolean }>((orgId, v) =>
  api(orgPath(orgId, `knowledge/${enc(v.documentId)}/retire`), { method: "POST", json: { retired: v.retired } }));
