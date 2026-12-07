// 회사 지식 (Company Knowledge; D9 step 5): the organization's SOPs, working files and company templates. Every member reads the library
// and downloads any version; owners and admins (the server's `manage` flag) register documents and new versions and retire or restore
// them. The current version is the latest registered one: registering a version is how a manager makes a new version current. Versions are
// immutable, and a version already pinned in a conversation stays that exact version. Retirement keeps everything (it is not deletion);
// a retired document is only no longer offered for new work.
import { useState } from "react";
import { useSearchParams } from "react-router";
import { Download, FilePlus2, History, Search } from "lucide-react";
import type { KnowledgeDocument } from "@/lib/contracts";
import { contentHref } from "@/lib/api";
import { KNOWLEDGE_KIND, dateTime, effectiveDate, fileSize, knowledgeStatus, shortDate } from "@/lib/presentation";
import { cn } from "@/lib/utils";
import { useOrg } from "@/app/org";
import { PageHeader } from "@/components/page";
import { EmptyState, ErrorMessage, Loading, Notice, StatusBadge } from "@/components/status";
import { Confirm } from "@/components/confirm";
import { FileField, fileProblem } from "@/components/file-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useAddKnowledgeVersion, useKnowledge, useRegisterKnowledge, useRetireKnowledge } from "./data";

type Kind = "all" | keyof typeof KNOWLEDGE_KIND;
type Status = "active" | "retired" | "all";
const KINDS = Object.entries(KNOWLEDGE_KIND) as [Exclude<Kind, "all">, string][];
const STATUS: [Status, string][] = [["active", "사용 중"], ["retired", "폐기됨"], ["all", "전체"]];
const kindLabel = (k: string) => KNOWLEDGE_KIND[k] ?? k;

export function KnowledgePage() {
  const q = useKnowledge();
  const [search, setSearch] = useSearchParams();
  const [kind, setKind] = useState<Kind>("all");
  const [status, setStatus] = useState<Status>("active");
  const [query, setQuery] = useState("");
  const lib = q.isError ? undefined : q.data;
  const docs = lib?.documents ?? [];
  const selected = docs.find((d) => d.id === search.get("doc"));
  const select = (id: string | null) => setSearch(id ? { doc: id } : {}, { replace: !id });

  const byStatus = (d: KnowledgeDocument) => status === "all" || (status === "retired") === !!d.retired;
  const shown = docs.filter((d) => byStatus(d) && (kind === "all" || d.kind === kind)
    && (!query.trim() || `${d.title} ${d.applicability ?? ""}`.toLowerCase().includes(query.trim().toLowerCase())));
  const kindCount = (k: Kind) => docs.filter((d) => byStatus(d) && (k === "all" || d.kind === k)).length;
  const retiredCount = docs.filter((d) => d.retired).length;

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="회사 지식" meta={<span>조직의 SOP, 작업 파일, 회사 양식 · 모든 구성원이 볼 수 있습니다</span>}
        actions={lib?.manage ? <RegisterKnowledge onDone={(id) => select(id)} /> : null} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-4 md:px-6">
          {q.isError ? <ErrorMessage error={q.error} /> : !lib ? <Loading what="회사 지식을 불러오는 중" /> : (
            <>
              <p className="text-xs text-muted-foreground">
                대화를 시작할 때 각 문서의 현행 버전(가장 최근에 등록된 버전)을 골라 Mira에 제공할 수 있습니다. 이미 대화에 연결된 버전은 새 버전이 등록되거나 문서가 폐기되어도 바뀌지 않습니다. 합성(가상) 자료만 사용하세요.
              </p>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="회사 지식 필터">
                <div className="flex flex-wrap gap-1" role="group" aria-label="종류">
                  {([["all", "전체"], ...KINDS] as [Kind, string][]).map(([k, label]) => (
                    <Button key={k} size="sm" variant={kind === k ? "secondary" : "ghost"} aria-pressed={kind === k} onClick={() => setKind(k)}>
                      {label} <span className="text-muted-foreground">{kindCount(k)}</span>
                    </Button>
                  ))}
                </div>
                <Select value={status} onValueChange={(v) => setStatus((v as Status) ?? "active")}>
                  <SelectTrigger size="sm" className="w-auto min-w-32" aria-label="상태">
                    <SelectValue>{(v: string) => STATUS.find(([k]) => k === v)?.[1] ?? v}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>{STATUS.map(([k, label]) => <SelectItem key={k} value={k}>{label}{k === "retired" ? ` (${retiredCount})` : ""}</SelectItem>)}</SelectContent>
                </Select>
                <div className="relative ml-auto w-full sm:w-64">
                  <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="제목 또는 적용 범위" aria-label="회사 지식 검색" className="h-8 pl-8" />
                </div>
              </div>
              {!docs.length ? (
                <EmptyState title="아직 등록된 회사 지식이 없습니다.">{lib.manage ? "회사 지식 등록으로 SOP, 작업 파일, 회사 양식을 추가하세요." : "조직 관리자(Owner, Admin)가 등록하면 이곳에 표시됩니다."}</EmptyState>
              ) : !shown.length ? (
                <EmptyState title="조건에 맞는 문서가 없습니다.">
                  {status === "active" && retiredCount ? `폐기된 문서 ${retiredCount}건은 상태 필터에서 볼 수 있습니다.` : "필터나 검색어를 바꿔 보세요."}
                </EmptyState>
              ) : <KnowledgeTable docs={shown} onOpen={select} />}
            </>
          )}
        </div>
      </div>
      <Sheet open={!!selected} onOpenChange={(v) => { if (!v) select(null); }}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
          {selected && lib ? <KnowledgeDetail d={selected} manage={lib.manage} /> : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function KnowledgeTable({ docs, onOpen }: { docs: KnowledgeDocument[]; onOpen: (id: string) => void }) {
  return (
    <table className="w-full table-fixed text-left">
      <caption className="sr-only">회사 지식</caption>
      <thead className="hidden text-xs text-muted-foreground md:table-header-group"><tr className="border-b">
        <th className="h-row pr-3 font-normal">제목</th>
        <th className="hidden h-row w-24 pr-3 font-normal md:table-cell">종류</th>
        <th className="hidden h-row w-28 pr-3 font-normal md:table-cell">현행 버전</th>
        <th className="hidden h-row w-28 pr-3 font-normal md:table-cell">시행일</th>
        <th className="hidden h-row pr-3 font-normal lg:table-cell">적용 범위</th>
        <th className="h-row w-24 font-normal">상태</th>
      </tr></thead>
      <tbody>{docs.map((d) => {
        const cur = d.versions[0];
        return (
          <tr key={d.id} className={cn("border-b align-top hover:bg-accent/60", d.retired && "text-muted-foreground")} data-knowledge={d.id}>
            <td className="py-2 pr-3">
              <button type="button" onClick={() => onOpen(d.id)} className="rounded-sm text-left font-medium break-words text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                {d.title}
              </button>
              <p className="mt-0.5 text-xs text-muted-foreground md:hidden">
                {kindLabel(d.kind)}{cur ? ` · 현행 v${cur.seq}` : ""}{cur?.effectiveFrom ? ` · 시행 ${effectiveDate(cur.effectiveFrom)}` : ""}
              </p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground lg:hidden" title={d.applicability}>{d.applicability || "적용 범위 기재 없음"}</p>
            </td>
            <td className="hidden py-2 pr-3 md:table-cell">{kindLabel(d.kind)}</td>
            <td className="hidden py-2 pr-3 md:table-cell">{cur ? <>v{cur.seq}{d.versions.length > 1 ? <span className="text-xs text-muted-foreground"> / 전체 {d.versions.length}개</span> : null}</> : "—"}</td>
            <td className="hidden py-2 pr-3 md:table-cell">{cur?.effectiveFrom ? effectiveDate(cur.effectiveFrom) : <span className="text-muted-foreground">기재 없음</span>}</td>
            <td className="hidden py-2 pr-3 lg:table-cell"><p className="line-clamp-2" title={d.applicability}>{d.applicability || <span className="text-muted-foreground">기재 없음</span>}</p></td>
            <td className="py-2"><StatusBadge value={knowledgeStatus(d.retired)} /></td>
          </tr>
        );
      })}</tbody>
    </table>
  );
}

/** One document: its applicability, version history (current version marked) and, for managers, versioning and retirement. */
function KnowledgeDetail({ d, manage }: { d: KnowledgeDocument; manage: boolean }) {
  const { orgId } = useOrg();
  const retire = useRetireKnowledge();
  const cur = d.versions[0];
  return (
    <div className="flex min-h-full flex-col">
      <div className="space-y-2 border-b px-5 py-4 pr-12">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge value={{ label: kindLabel(d.kind), tone: "neutral" }} />
          <StatusBadge value={knowledgeStatus(d.retired)} />
        </div>
        <SheetTitle className="text-lg leading-tight break-words">{d.title}</SheetTitle>
        <SheetDescription>{cur ? `${d.retired ? "마지막" : "현행"} v${cur.seq}${cur.effectiveFrom ? ` · 시행 ${effectiveDate(cur.effectiveFrom)}` : ""} · 버전 ${d.versions.length}개` : "버전 없음"}</SheetDescription>
      </div>
      <div className="space-y-5 px-5 py-4">
        <section aria-label="적용 범위" className="space-y-1">
          <h2 className="text-sm font-semibold">적용 범위</h2>
          {d.applicability ? <p className="whitespace-pre-wrap">{d.applicability}</p> : <p className="text-muted-foreground">적용 범위가 기재되지 않았습니다.</p>}
        </section>
        {d.retired ? (
          <Notice tone="neutral" title="폐기된 문서입니다 (삭제되지 않음).">
            <p>새 대화에서 선택할 수 없습니다. 이미 대화에 연결된 버전과 모든 버전 기록은 그대로 남아 있으며 내려받을 수 있습니다.{manage ? " 다시 사용으로 바꾸면 현행 버전을 다시 선택할 수 있습니다." : ""}</p>
          </Notice>
        ) : null}
        <section aria-label="버전 기록" className="space-y-2">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold"><History aria-hidden className="size-4" />버전 기록</h2>
          <p className="text-xs text-muted-foreground">현행 버전은 가장 최근에 등록된 버전입니다. 등록된 버전은 바뀌지 않으며, 새 버전이 등록되어도 이전 버전과 그 버전을 연결한 대화는 그대로 유지됩니다.</p>
          <ol className="divide-y rounded-md border">
            {d.versions.map((v) => (
              <li key={v.id} className={cn("space-y-1 px-3 py-2.5", v === cur && !d.retired && "bg-status-success-subtle/40")} data-version={v.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">v{v.seq}</span>
                  {v === cur ? <StatusBadge value={{ label: d.retired ? "마지막 버전" : "현행", tone: d.retired ? "neutral" : "success" }} />
                    : <StatusBadge value={{ label: "이전 버전", tone: "neutral" }} />}
                  <span className="text-xs text-muted-foreground">시행일 {v.effectiveFrom ? effectiveDate(v.effectiveFrom) : "기재 없음"} · 등록 <span title={dateTime(v.createdAt)}>{shortDate(v.createdAt)}</span></span>
                  <Button size="sm" variant="ghost" className="ml-auto" nativeButton={false} render={<a href={contentHref(orgId, v.id)} download />} aria-label={`v${v.seq} ${v.name ?? ""} 내려받기`}>
                    <Download />내려받기
                  </Button>
                </div>
                {v.note ? <p className="text-sm whitespace-pre-wrap"><span className="text-xs text-muted-foreground">변경 내용 </span>{v.note}</p> : null}
                <p className="truncate text-xs text-muted-foreground" title={v.sha256 ? `SHA-256 ${v.sha256}` : undefined}>
                  {v.name}{v.size !== undefined ? ` · ${fileSize(v.size)}` : ""}{v.sha256 ? <> · <span className="font-mono">{v.sha256.slice(0, 12)}</span></> : null}
                </p>
              </li>
            ))}
          </ol>
        </section>
        {manage ? (
          <section aria-label="관리" className="space-y-3 border-t pt-4">
            <h2 className="text-sm font-semibold">관리</h2>
            {d.retired ? (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">새 버전은 다시 사용으로 바꾼 뒤 등록할 수 있습니다.</p>
                <Button size="sm" variant="outline" disabled={retire.isPending} onClick={() => retire.mutate({ documentId: d.id, retired: false })}>다시 사용</Button>
              </div>
            ) : (
              <>
                <NewVersion d={d} />
                <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                  <Confirm trigger="폐기" title="이 문서를 폐기할까요?" confirm="폐기" destructive disabled={retire.isPending}
                    description="폐기는 삭제가 아닙니다. 모든 버전과 기록은 남고, 이미 대화에 연결된 버전도 그대로 열람됩니다. 새 대화에서만 선택할 수 없게 되며, 언제든 다시 사용으로 되돌릴 수 있습니다."
                    onConfirm={() => retire.mutate({ documentId: d.id, retired: true })} />
                  <span className="text-xs text-muted-foreground">새 작업에서 더 이상 쓰지 않을 문서를 폐기합니다.</span>
                </div>
              </>
            )}
            {retire.isError ? <ErrorMessage error={retire.error} /> : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}

/** 새 버전 등록: becomes the current version once registered. Applicability is sent only when the manager changes it. */
function NewVersion({ d }: { d: KnowledgeDocument }) {
  const add = useAddKnowledgeVersion();
  const [file, setFile] = useState<File | null>(null);
  const [effective, setEffective] = useState("");
  const [note, setNote] = useState("");
  const [applicability, setApplicability] = useState(d.applicability ?? "");
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  const next = (d.versions[0]?.seq ?? 0) + 1;
  const submit = () => {
    setTried(true);
    if (fileProblem(file)) return;
    const changed = applicability !== (d.applicability ?? "");
    add.mutate({ documentId: d.id, file: file!, effectiveFrom: effective, note, ...(changed ? { applicability } : {}) }, {
      onSuccess: (r) => { setDone((r as { seq?: number }).seq ?? next); setFile(null); setEffective(""); setNote(""); setTried(false); }
    });
  };
  return (
    <div className="space-y-2 rounded-md border bg-muted/30 px-3 py-3">
      <p className="font-medium">새 버전 등록 <span className="text-xs font-normal text-muted-foreground">— 등록한 버전(v{next})이 현행 버전이 됩니다</span></p>
      {done ? <Notice tone="success">새 버전(v{done})을 등록했습니다. 이제 현행 버전입니다.</Notice> : null}
      {/* The key resets the file input after a successful registration. */}
      <FileField key={done ?? 0} id={`kv-file-${d.id}`} file={file} onChange={(f) => { setFile(f); setDone(null); }} showProblem={tried} />
      <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
        <div className="space-y-1"><label htmlFor={`kv-eff-${d.id}`} className="text-xs text-muted-foreground">시행일 (선택)</label>
          <Input id={`kv-eff-${d.id}`} type="date" value={effective} onChange={(e) => setEffective(e.target.value)} /></div>
        <div className="space-y-1"><label htmlFor={`kv-note-${d.id}`} className="text-xs text-muted-foreground">변경 내용 (선택)</label>
          <Input id={`kv-note-${d.id}`} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="무엇이 바뀌었는지" /></div>
      </div>
      <div className="space-y-1"><label htmlFor={`kv-app-${d.id}`} className="text-xs text-muted-foreground">문서의 적용 범위 (바꿀 때만 수정)</label>
        <Textarea id={`kv-app-${d.id}`} rows={2} value={applicability} maxLength={1000} onChange={(e) => setApplicability(e.target.value)} aria-describedby={`kv-app-help-${d.id}`} />
        <p id={`kv-app-help-${d.id}`} className="text-xs text-muted-foreground">적용 범위는 버전별이 아니라 문서 하나에 하나만 기록됩니다. 바꾸면 이 문서의 모든 버전에 대해 표시되는 적용 범위가 바뀝니다.</p></div>
      {add.isError ? <ErrorMessage error={add.error} /> : null}
      <Button size="sm" onClick={submit} disabled={add.isPending}>{add.isPending ? "등록 중…" : "새 버전 등록"}</Button>
    </div>
  );
}

/** 회사 지식 등록: a new document with its first version (managers only; the server re-checks). */
function RegisterKnowledge({ onDone }: { onDone: (documentId: string) => void }) {
  const register = useRegisterKnowledge();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<string>("sop");
  const [applicability, setApplicability] = useState("");
  const [effective, setEffective] = useState("");
  const [tried, setTried] = useState(false);
  const reset = () => { setFile(null); setTitle(""); setKind("sop"); setApplicability(""); setEffective(""); setTried(false); register.reset(); };
  const submit = () => {
    setTried(true);
    if (fileProblem(file)) return;
    register.mutate({ file: file!, title, kind, applicability, effectiveFrom: effective }, {
      onSuccess: (r) => { setOpen(false); reset(); onDone((r as { documentId: string }).documentId); }
    });
  };
  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger render={<Button size="sm" />}><FilePlus2 />회사 지식 등록</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>회사 지식 등록</DialogTitle>
          <DialogDescription>SOP, 작업 파일 또는 회사 양식을 버전 1로 등록합니다. 조직의 모든 구성원이 볼 수 있습니다.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><label htmlFor="kn-file" className="text-sm font-medium">파일</label>
            <FileField id="kn-file" file={file} onChange={setFile} showProblem={tried} /></div>
          <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
            <div className="space-y-1"><label htmlFor="kn-title" className="text-sm font-medium">제목 <span className="font-normal text-muted-foreground">(비우면 파일 이름)</span></label>
              <Input id="kn-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder={file?.name ?? "예: SOP-MON-02 Visit report"} /></div>
            <div className="space-y-1"><span id="kn-kind" className="text-sm font-medium">종류</span>
              <Select value={kind} onValueChange={(v) => setKind(String(v ?? "sop"))}>
                <SelectTrigger className="w-full" aria-labelledby="kn-kind"><SelectValue>{(v: string) => kindLabel(v)}</SelectValue></SelectTrigger>
                <SelectContent>{KINDS.map(([k, label]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}</SelectContent>
              </Select></div>
          </div>
          <div className="space-y-1"><label htmlFor="kn-app" className="text-sm font-medium">적용 범위 <span className="font-normal text-muted-foreground">(선택)</span></label>
            <Textarea id="kn-app" rows={2} value={applicability} maxLength={1000} onChange={(e) => setApplicability(e.target.value)} placeholder="예: 모든 현장·원격 모니터링 방문" /></div>
          <div className="space-y-1 sm:w-48"><label htmlFor="kn-eff" className="text-sm font-medium">시행일 <span className="font-normal text-muted-foreground">(선택)</span></label>
            <Input id="kn-eff" type="date" value={effective} onChange={(e) => setEffective(e.target.value)} /></div>
          {register.isError ? <ErrorMessage error={register.error} /> : null}
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <Button onClick={submit} disabled={register.isPending}>{register.isPending ? "등록 중…" : "등록"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

