// Sources panel actions: the CRA connects project or Company Knowledge documents to the conversation (Mira still discovers others), and
// opens a connected document (or a newly uploaded one) as a working document: its first version is a copy, reviewed and revised in the
// Document Workspace while the registered original stays unchanged.
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { Upload } from "lucide-react";
import { api, orgPath, uploadFile } from "@/lib/api";
import type { ConversationSource, ConversationView } from "@/lib/contracts";
import { useOrg } from "@/app/org";
import { orgKey } from "@/app/query-client";
import { ErrorMessage } from "@/components/status";
import { Button } from "@/components/ui/button";
import { StartingDocuments } from "./attachments";

const enc = encodeURIComponent;

/** Exclude or include, required reading and template selection for one connected source. Applies to tasks started from now on. */
export function SourceControls({ s, conversationId }: { s: ConversationSource; conversationId: string }) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const set = useMutation({
    mutationFn: (x: { excluded?: boolean; required?: boolean; template?: boolean }) =>
      api(orgPath(orgId, `conversations/${enc(conversationId)}/sources/${enc(s.versionId)}`), { method: "POST", json: x }),
    onSettled: () => qc.invalidateQueries({ queryKey: orgKey(orgId, "conversation", conversationId) })
  });
  const b = (label: string, on: boolean, x: Parameters<typeof set.mutate>[0], title: string) => (
    <button type="button" title={title} aria-pressed={on} disabled={set.isPending} onClick={() => set.mutate(x)}
      className={on ? "rounded-sm bg-secondary px-1.5 py-px font-medium" : "rounded-sm px-1.5 py-px text-primary hover:bg-accent"}>{label}</button>
  );
  return (
    <div className="mt-0.5 flex flex-wrap gap-1 text-xs">
      {s.excluded ? b("다시 포함", false, { excluded: false }, "이 대화의 작업에 다시 사용합니다")
        : <>
          {b(s.required ? "필수 ✓" : "필수로 지정", !!s.required, { required: !s.required }, "Mira가 반드시 읽고, 문서 작성·검토·수정에 항상 전달합니다")}
          {s.role === "template" ? b(s.template ? "선택한 양식 ✓" : "이 양식 사용", !!s.template, { template: !s.template }, "이 대화의 문서는 이 양식을 사용합니다 (다른 양식을 대체)") : null}
          {b("제외", false, { excluded: true }, "이 대화의 이후 작업에서 사용하지 않습니다. 이전 버전의 기록은 바뀌지 않습니다")}
        </>}
      {set.error ? <span className="text-destructive">변경하지 못했습니다</span> : null}
    </div>
  );
}

export function SourceActions({ v }: { v: ConversationView }) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const nav = useNavigate();
  const projectId = v.conversation.projectId;
  const cid = v.conversation.id;
  const connect = useMutation({
    mutationFn: async (ids: string[]) => { for (const versionId of ids) await api(orgPath(orgId, `conversations/${enc(cid)}/sources`), { method: "POST", json: { versionId } }); },
    onSettled: () => qc.invalidateQueries({ queryKey: orgKey(orgId, "conversation", cid) })
  });
  const work = useMutation({
    mutationFn: (versionId: string) => api<{ versionId: string }>(orgPath(orgId, `conversations/${enc(cid)}/documents`), { method: "POST", json: { versionId } }),
    onSuccess: (r) => nav(`/p/${projectId}/d/${r.versionId}?c=${enc(cid)}`),
    onSettled: () => qc.invalidateQueries({ queryKey: orgKey(orgId, "conversation", cid) })
  });
  const register = useMutation({ mutationFn: (f: File) => uploadFile<{ versionId: string }>(orgPath(orgId, `conversations/${enc(cid)}/uploads`), f, { kind: "source" }) });
  const file = useRef<HTMLInputElement>(null);
  const taskFile = useRef<HTMLInputElement>(null);
  const [taskKind, setTaskKind] = useState<"source" | "template">("source");
  const taskUpload = useMutation({
    mutationFn: (f: File) => uploadFile(orgPath(orgId, `conversations/${enc(cid)}/uploads`), f, { kind: taskKind }),
    onSettled: () => qc.invalidateQueries({ queryKey: orgKey(orgId, "conversation", cid) })
  });
  const [pick, setPick] = useState("");
  const upload = (f: File) => register.mutate(f, { onSuccess: (r) => work.mutate(r.versionId) });
  return (
    <div className="space-y-2 pt-1">
      <StartingDocuments projectId={projectId} picked={[]} onChange={(p) => { if (p.length) connect.mutate(p.map((x) => x.versionId)); }} />
      {v.sources.length ? (
        <div className="flex gap-1.5">
          <select aria-label="검토할 연결 자료" className="min-w-0 flex-1 rounded-md border bg-background px-2 py-1 text-xs" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">연결된 문서를 검토·수정용으로 열기…</option>
            {v.sources.map((s) => <option key={s.versionId} value={s.versionId}>{s.title ?? s.name} (v{s.version})</option>)}
          </select>
          <Button size="sm" variant="outline" disabled={!pick || work.isPending} onClick={() => work.mutate(pick)}>열기</Button>
        </div>
      ) : null}
      <input ref={file} type="file" accept=".docx,.pdf,.md,.txt" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
      <Button size="sm" variant="ghost" disabled={register.isPending || work.isPending} onClick={() => file.current?.click()}><Upload />기존 문서 업로드해서 검토</Button>
      <p className="text-xs text-muted-foreground">업로드한 문서는 이 대화에만 연결되고(프로젝트 문서로 등록되지 않음), 검토·수정은 그 사본(v1)에서 시작합니다. 원본은 바뀌지 않습니다.</p>
      <input ref={taskFile} type="file" accept=".docx,.pdf,.md,.txt,.xlsx" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) taskUpload.mutate(f); e.target.value = ""; }} />
      <div className="flex items-center gap-1.5">
        <select aria-label="이 대화 전용 파일의 종류" className="rounded-md border bg-background px-1.5 py-1 text-xs" value={taskKind} onChange={(e) => setTaskKind(e.target.value as "source" | "template")}>
          <option value="source">자료</option><option value="template">양식</option>
        </select>
        <Button size="sm" variant="ghost" disabled={taskUpload.isPending} onClick={() => taskFile.current?.click()}><Upload />이 대화에서만 쓸 파일 추가</Button>
      </div>
      <p className="text-xs text-muted-foreground">이 대화 전용 파일은 프로젝트 문서나 회사 지식에 등록되지 않고 검색 색인에도 들어가지 않습니다.</p>
      {connect.error ?? work.error ?? register.error ?? taskUpload.error ? <ErrorMessage error={connect.error ?? work.error ?? register.error ?? taskUpload.error} /> : null}
    </div>
  );
}
