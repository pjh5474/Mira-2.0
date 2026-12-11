// 노트: lightweight personal, project and site notes. Write and save at once; Mira organizes them afterwards (title, summary, categories,
// tags, kind, related site) without changing who can see them. Every suggestion is editable and edits are kept.
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { Pin, Search, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { dateTime } from "@/lib/presentation";
import { PageHeader } from "@/components/page";
import { EmptyState, ErrorMessage, Loading, StatusBadge } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useProjectOverview } from "@/features/documents/data";
import { CATEGORY_LABEL, INFO_TYPE_LABEL, useCollab, useNotes, type Note } from "./data";

type Site = { id: string; site_number: string; institution_name: string };

export function NotesPage() {
  const { projectId = "" } = useParams();
  const [params] = useSearchParams();
  const presetSite = params.get("site");
  const ov = useProjectOverview(projectId);
  const sites = (ov.data?.sites ?? []) as Site[];
  const [query, setQuery] = useState(""), [applied, setApplied] = useState({ q: "", scope: "", category: "" });
  const q = useNotes({ project: projectId, q: applied.q, scope: applied.scope, category: applied.category, site: presetSite ?? undefined });
  const notes = q.data?.pages.flatMap((p) => p.notes) ?? [];
  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: ov.data?.project.name ?? "프로젝트", to: `/p/${projectId}/overview` }, { label: "노트" }]} title="노트"
        meta={<span>개인·프로젝트·기관 노트 · 저장하면 Mira가 제목과 분류를 붙입니다(언제든 수정 가능)</span>} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl space-y-4 px-4 py-4 md:px-6">
          <Capture projectId={projectId} sites={sites} presetSite={presetSite} />
          <form className="flex flex-wrap items-center gap-2 text-sm" onSubmit={(e) => { e.preventDefault(); setApplied((a) => ({ ...a, q: query })); }}>
            <select aria-label="범위" className="h-8 rounded-md border bg-background px-2 text-xs" value={applied.scope} onChange={(e) => setApplied((a) => ({ ...a, scope: e.target.value }))}>
              <option value="">모든 노트</option><option value="personal">내 개인 노트</option><option value="project">프로젝트 노트</option><option value="site">기관 노트</option>
            </select>
            <select aria-label="분류" className="h-8 rounded-md border bg-background px-2 text-xs" value={applied.category} onChange={(e) => setApplied((a) => ({ ...a, category: e.target.value }))}>
              <option value="">모든 분류</option>{Object.entries(CATEGORY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <Input className="h-8 w-56" placeholder="내용, 제목, 태그" value={query} onChange={(e) => setQuery(e.target.value)} />
            <Button size="sm" type="submit" variant="outline"><Search />찾기</Button>
          </form>
          {q.isError ? <ErrorMessage error={q.error} /> : !q.data ? <Loading /> : !notes.length ? <EmptyState title="노트가 없습니다.">떠오른 내용을 위 칸에 바로 적어 두세요. 분류는 Mira가 합니다.</EmptyState> : (
            <ul className="space-y-2">{notes.map((n) => <NoteCard key={n.id} n={n} projectId={projectId} />)}</ul>
          )}
          {q.hasNextPage ? <Button size="sm" variant="outline" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>더 보기</Button> : null}
        </div>
      </div>
    </div>
  );
}

function Capture({ projectId, sites, presetSite }: { projectId: string; sites: Site[]; presetSite: string | null }) {
  const [body, setBody] = useState(""), [title, setTitle] = useState("");
  const [scope, setScope] = useState<"personal" | "project" | "site">(presetSite ? "site" : "personal");
  const [siteId, setSiteId] = useState(presetSite ?? "");
  const save = useCollab();
  const submit = () => save.mutate({ path: "notes", json: { projectId, scope, siteId: scope === "site" ? siteId : null, title: title || null, body } }, { onSuccess: () => { setBody(""); setTitle(""); } });
  return (
    <div className="space-y-2 rounded-md border p-3">
      <Textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="메모를 적으세요. 예: 한빛병원 약국은 IP 확인을 오후 2시 이후에만 받음."
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && body.trim()) submit(); }} aria-label="노트 내용" />
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <div className="flex gap-1" role="group" aria-label="볼 수 있는 사람">
          {([["personal", "나만"], ["project", "프로젝트"], ["site", "기관"]] as const).map(([k, l]) => (
            <Button key={k} type="button" size="xs" variant={scope === k ? "secondary" : "ghost"} aria-pressed={scope === k} onClick={() => setScope(k)}>{l}</Button>
          ))}
        </div>
        {scope === "site" ? (
          <select aria-label="기관" className="h-7 rounded-md border bg-background px-1.5" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
            <option value="">기관 선택…</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.site_number} {s.institution_name}</option>)}
          </select>
        ) : null}
        <Input className="h-7 w-56 text-xs" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="제목 (선택, 비우면 Mira가 붙임)" />
        <Button size="sm" className="ml-auto" disabled={!body.trim() || save.isPending || (scope === "site" && !siteId)} onClick={submit}>저장</Button>
      </div>
      {save.isError ? <ErrorMessage error={save.error} /> : null}
    </div>
  );
}

function NoteCard({ n, projectId }: { n: Note; projectId: string }) {
  const navigate = useNavigate();
  const m = useCollab<{ conversationId?: string }>();
  const [edit, setEdit] = useState(false);
  const [title, setTitle] = useState(n.title), [body, setBody] = useState(n.body), [cats, setCats] = useState(n.categories), [tags, setTags] = useState(n.tags.join(", "));
  const patch = (json: unknown) => m.mutate({ path: `notes/${n.id}`, json });
  const scopeLabel = n.scope === "personal" ? "나만" : n.scope === "site" ? `기관 ${n.site?.label ?? ""}` : "프로젝트";
  // A title taken from the note's first line (no auto-organization) is not repeated in the body.
  const [first, ...more] = n.body.split("\n");
  const shown = first?.trim() === n.title.trim() ? more.join("\n").trim() : n.body;
  return (
    <li className={cn("space-y-1.5 rounded-md border p-3 text-sm", n.pinned && "border-primary/40")}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <button type="button" onClick={() => patch({ pinned: !n.pinned })} aria-label={n.pinned ? "고정 해제" : "고정"} className={cn("self-center", n.pinned ? "text-primary" : "text-muted-foreground")}><Pin className="size-3.5" /></button>
        <span className="font-medium">{n.title}</span>
        {n.titleSource === "ai" ? <Sparkles aria-label="Mira가 붙인 제목" className="size-3 text-muted-foreground" /> : null}
        <StatusBadge value={{ label: scopeLabel, tone: n.scope === "personal" ? "neutral" : "info" }} />
        {n.categories.map((c) => <span key={c} className="rounded bg-muted px-1.5 text-xs">{CATEGORY_LABEL[c] ?? c}</span>)}
        {n.infoType ? <span className="text-xs text-muted-foreground">{INFO_TYPE_LABEL[n.infoType] ?? n.infoType}</span> : null}
        {n.enrichStatus === "pending" || n.enrichStatus === "running" ? <span className="text-xs text-muted-foreground">정리 중…</span> : null}
        {n.enrichStatus === "interrupted" || n.enrichStatus === "failed" ? <button type="button" className="text-xs text-muted-foreground underline" disabled={m.isPending} onClick={() => m.mutate({ path: `notes/${n.id}/organize`, json: {} })}>자동 정리 다시 시도</button> : null}
        <span className="ml-auto text-xs text-muted-foreground">{n.owner ?? ""} · {dateTime(n.updatedAt)}{n.revision > 1 ? ` · 수정 ${n.revision - 1}회` : ""}</span>
      </div>
      {n.summary && n.summary !== n.body ? <p className="text-xs text-muted-foreground">{n.summary}</p> : null}
      {!edit ? (shown ? <p className="whitespace-pre-wrap">{shown}</p> : null) : (
        <div className="space-y-1.5">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} aria-label="제목" className="h-8" />
          <Textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} aria-label="내용" />
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {Object.entries(CATEGORY_LABEL).map(([k, l]) => (
              <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={cats.includes(k)} onChange={(e) => setCats(e.target.checked ? [...cats, k] : cats.filter((c) => c !== k))} />{l}</label>
            ))}
          </div>
          <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="태그 (쉼표로 구분)" className="h-8 text-xs" aria-label="태그" />
          <div className="flex gap-2"><Button size="xs" onClick={() => { patch({ title, body, categories: cats, tags: tags.split(",").map((t) => t.trim()).filter(Boolean) }); setEdit(false); }}>저장</Button>
            <Button size="xs" variant="ghost" onClick={() => setEdit(false)}>취소</Button></div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {n.tags.map((t) => <span key={t} className="text-muted-foreground">#{t}</span>)}
        {n.suggestedSites.length && n.scope !== "site" ? <span className="text-muted-foreground">관련 기관(Mira): {n.suggestedSites.map((s) => s.label).join(", ")}</span> : null}
        <span className="ml-auto flex gap-1">
          <Button size="xs" variant="ghost" onClick={() => setEdit((v) => !v)}>수정</Button>
          {n.projectId ? <Button size="xs" variant="ghost" disabled={m.isPending} onClick={() => m.mutate({ path: `notes/${n.id}/propose`, json: {} }, { onSuccess: (r) => r.conversationId && navigate(`/p/${projectId}/conversations/${r.conversationId}`) })}>기록 제안</Button> : null}
          {n.mine ? <Button size="xs" variant="ghost" onClick={() => patch({ retrieval: n.retrieval === "never" ? "auto" : "never" })}>{n.retrieval === "never" ? "Mira 사용 허용" : "Mira가 쓰지 않게"}</Button> : null}
          {n.mine ? <Button size="xs" variant="ghost" onClick={() => { if (confirm("이 노트를 삭제할까요?")) patch({ deleted: true }); }}>삭제</Button> : null}
        </span>
      </div>
      {m.isError ? <ErrorMessage error={m.error} /> : null}
    </li>
  );
}
