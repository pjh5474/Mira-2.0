// Optional starting documents (ADR-70; D2: secondary to agent discovery). The same choices the existing page offers: project documents
// (not drafts) and the current version of each Company Knowledge document. Mira finds and opens what a task needs without them.
import { useState } from "react";
import { Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, ErrorMessage, Loading } from "@/components/status";
import { KNOWLEDGE_KIND, documentKind } from "@/lib/presentation";
import { useStartingDocuments } from "./data";

export interface Picked { versionId: string; title: string }

export function StartingDocuments({ projectId, picked, onChange }: { projectId: string | undefined; picked: Picked[]; onChange: (p: Picked[]) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Picked[]>(picked);
  const { docs, knowledge } = useStartingDocuments(projectId, open);
  const has = (id: string) => draft.some((p) => p.versionId === id);
  const toggle = (p: Picked) => setDraft((d) => (d.some((x) => x.versionId === p.versionId) ? d.filter((x) => x.versionId !== p.versionId) : [...d, p]));
  const row = (p: Picked, kind: string) => (
    <label key={p.versionId} className="flex min-h-row items-center gap-2.5 rounded-md px-2 hover:bg-accent">
      <Checkbox checked={has(p.versionId)} onCheckedChange={() => toggle(p)} />
      <span className="min-w-0 flex-1 truncate">{p.title}</span>
      <span className="shrink-0 text-xs text-muted-foreground">{kind}</span>
    </label>
  );
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button type="button" variant="ghost" size="sm" disabled={!projectId} onClick={() => { setDraft(picked); setOpen(true); }}>
        <Paperclip />자료 연결 (선택)
      </Button>
      {picked.map((p) => (
        <span key={p.versionId} className="inline-flex max-w-56 items-center gap-1 rounded-sm border bg-muted px-1.5 py-px text-xs">
          <span className="truncate">{p.title}</span>
          <button type="button" className="rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" aria-label={`${p.title} 연결 취소`}
            onClick={() => onChange(picked.filter((x) => x.versionId !== p.versionId))}><X className="size-3" /></button>
        </span>
      ))}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>먼저 살펴볼 자료 (선택)</DialogTitle>
            <DialogDescription>선택하지 않아도 Mira가 이 프로젝트의 문서와 회사 지식에서 필요한 자료를 찾아 엽니다. 선택한 자료는 시작 맥락이며, 문서 작성에 반드시 쓰이지는 않습니다.</DialogDescription>
          </DialogHeader>
          <div className="max-h-[50vh] space-y-3 overflow-y-auto">
            <section>
              <h3 className="px-2 pb-1 text-xs font-medium text-muted-foreground">프로젝트 문서</h3>
              {docs.isError ? <ErrorMessage error={docs.error} /> : !docs.data ? <Loading /> : docs.data.length
                ? docs.data.map((d) => row({ versionId: d.version.id, title: d.title }, documentKind(d.kind))) : <EmptyState title="등록된 문서가 없습니다." />}
            </section>
            <section>
              <h3 className="px-2 pb-1 text-xs font-medium text-muted-foreground">회사 지식 (현재 버전)</h3>
              {knowledge.isError ? <ErrorMessage error={knowledge.error} /> : !knowledge.data ? <Loading /> : knowledge.data.length
                ? knowledge.data.map((d) => row({ versionId: d.versions[0]!.id, title: d.title }, `${KNOWLEDGE_KIND[d.kind] ?? d.kind} · v${d.versions[0]!.seq}`))
                : <EmptyState title="사용 중인 회사 지식이 없습니다." />}
            </section>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>취소</Button>
            <Button onClick={() => { onChange(draft); setOpen(false); }}>{draft.length ? `${draft.length}개 연결` : "선택 없이 계속"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
