// Project Documents (Stage B D1 project section 문서; D9 step 5): the project's documents as the server lists them for the caller
// (permission-filtered; the latest version of each), with registration for members who hold doc.register. A draft opens in the Document &
// Review Workspace at its exact version; a registered document downloads through the content route (integrity-verified; audited only when the document is blinded, as blinded.read). Nothing here infers version
// relationships, classifications, effective dates or applicability: the list shows what the API records.
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { Download, FilePlus2, Lock, Search } from "lucide-react";
import type { ProjectDocument, ProjectOverview } from "@/lib/contracts";
import { contentHref } from "@/lib/api";
import { ROLE, TERMS, dateTime, documentKind, documentScope, fileSize, shortDate } from "@/lib/presentation";
import { useOrg } from "@/app/org";
import { useCurrentData } from "@/app/query-client";
import { PageHeader, type Crumb } from "@/components/page";
import { EmptyState, ErrorMessage, Loading, Notice, StatusBadge } from "@/components/status";
import { FileField, fileProblem } from "@/components/file-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useProjectDocuments, useProjectOverview, useRegisterDocument } from "./data";
import { TranscribeButton } from "./transcript";

type Kind = "all" | "source" | "template" | "draft";
const KINDS: [Kind, string][] = [["all", "전체"], ["source", "자료"], ["template", "양식"], ["draft", "초안"]];

const siteLabel = (o: ProjectOverview, id?: string | null) => {
  const s = id ? o.sites.find((x) => x.id === id) : undefined;
  return s ? `${s.site_number} ${s.institution_name}` : null;
};
/** The scope key a filter compares: project, user (private draft) or site:<id>. */
const scopeKey = (d: ProjectDocument) => d.scope === "site" ? `site:${d.site_id}` : d.scope ?? "project";

export function ProjectDocumentsPage() {
  const { projectId = "" } = useParams();
  const overview = useProjectOverview(projectId);
  const documents = useProjectDocuments(projectId);
  const [kind, setKind] = useState<Kind>("all");
  const [scope, setScope] = useState("all");
  const [query, setQuery] = useState("");
  const [registered, setRegistered] = useState<string | null>(null);

  const o = overview.isError ? undefined : overview.data;
  const docs = useCurrentData(documents); // SD-01: confirmed since this page opened
  const actions = o?.me.actions ?? [];
  const crumbs: Crumb[] = [
    { label: o?.project.name ?? "프로젝트", to: o ? `/p/${projectId}/overview` : undefined },
    { label: "문서" }
  ];
  // Scope filter options from the records present (no empty choices).
  const scopes = useMemo(() => {
    if (!docs || !o) return [];
    const keys = [...new Set(docs.map(scopeKey))];
    const label = (k: string) => k === "project" ? "프로젝트 전체" : k === "user" ? "비공개 초안 (나만)" : `기관 ${siteLabel(o, k.slice(5)) ?? ""}`.trim();
    return keys.sort().map((k) => [k, label(k)] as const);
  }, [docs, o]);
  const shown = (docs ?? []).filter((d) => (kind === "all" || d.kind === kind) && (scope === "all" || scopeKey(d) === scope)
    && (!query.trim() || `${d.title} ${d.version.name ?? ""}`.toLowerCase().includes(query.trim().toLowerCase())));
  const count = (k: Kind) => (docs ?? []).filter((d) => k === "all" || d.kind === k).length;

  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={crumbs} title="문서"
        meta={o ? <>
          {o.project.protocol ? <span>{o.project.protocol}</span> : null}
          <span>내 역할 {ROLE[o.me.role] ?? o.me.role}</span>
          {o.project.blinded ? <StatusBadge value={{ label: `${TERMS.blinded} 프로젝트`, tone: "neutral" }} /> : null}
        </> : null}
        actions={o && actions.includes("doc.register") ? <RegisterDocument overview={o} onDone={setRegistered} /> : null} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-4 md:px-6">
          {overview.isError || documents.isError ? <ErrorMessage error={overview.error ?? documents.error} /> : !o || !docs ? <Loading what="문서를 불러오는 중" /> : (
            <>
              {registered ? <Notice tone="success" title="문서를 등록했습니다.">{registered}</Notice> : null}
              <p className="text-xs text-muted-foreground">
                내가 볼 수 있는 문서만 표시됩니다 (배정 기관, {TERMS.unblinded} 권한, 비공개 초안에 따라 다름). 각 문서의 최신 버전이 표시되며, 초안은 검토 화면에서 그 버전 그대로 열립니다.
              </p>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="문서 필터">
                <div className="flex flex-wrap gap-1" role="group" aria-label="종류">
                  {KINDS.map(([k, label]) => (
                    <Button key={k} size="sm" variant={kind === k ? "secondary" : "ghost"} aria-pressed={kind === k} onClick={() => setKind(k)}>
                      {label} <span className="text-muted-foreground">{count(k)}</span>
                    </Button>
                  ))}
                </div>
                {scopes.length > 1 ? (
                  <Select value={scope} onValueChange={(v) => setScope(String(v ?? "all"))}>
                    <SelectTrigger size="sm" className="w-auto min-w-40" aria-label="공유 범위">
                      <SelectValue>{(v: string) => v === "all" ? "모든 공유 범위" : scopes.find(([k]) => k === v)?.[1] ?? v}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">모든 공유 범위</SelectItem>
                      {scopes.map(([k, label]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                ) : null}
                <div className="relative ml-auto w-full sm:w-64">
                  <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="제목 또는 파일 이름" aria-label="문서 검색" className="h-8 pl-8" />
                </div>
              </div>
              {!docs.length ? (
                <EmptyState title="볼 수 있는 문서가 없습니다.">
                  {actions.includes("doc.register") ? "문서 등록으로 프로젝트 자료나 양식을 추가하세요." : "등록된 문서가 없거나, 내 권한으로 볼 수 있는 문서가 없습니다."}
                </EmptyState>
              ) : !shown.length ? <EmptyState title="조건에 맞는 문서가 없습니다.">필터나 검색어를 바꿔 보세요.</EmptyState> : (
                <DocumentTable docs={shown} overview={o} projectId={projectId} canRegister={actions.includes("doc.register")} />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DocumentTable({ docs, overview, projectId, canRegister }: { docs: ProjectDocument[]; overview: ProjectOverview; projectId: string; canRegister: boolean }) {
  const { orgId } = useOrg();
  return (
    <table className="w-full table-fixed text-left">
      <caption className="sr-only">프로젝트 문서</caption>
      <thead className="hidden text-xs text-muted-foreground md:table-header-group"><tr className="border-b">
        <th className="h-row pr-3 font-normal">제목</th>
        <th className="hidden h-row w-16 pr-3 font-normal md:table-cell">종류</th>
        <th className="hidden h-row w-48 pr-3 font-normal md:table-cell">공유 범위</th>
        <th className="hidden h-row w-56 pr-3 font-normal lg:table-cell">파일 · 버전</th>
        <th className="hidden h-row w-24 pr-3 font-normal md:table-cell">등록</th>
        <th className="h-row w-24 font-normal"><span className="sr-only">동작</span></th>
      </tr></thead>
      <tbody>{docs.map((d) => {
        const draft = d.kind === "draft";
        const open = d.transcript ? `/p/${projectId}/transcripts/${d.version.id}` : `/p/${projectId}/d/${d.version.id}`;
        const scope = documentScope(d.scope, siteLabel(overview, d.site_id));
        return (
          <tr key={d.id} className="border-b align-top hover:bg-accent/60" data-document={d.id}>
            <td className="py-2 pr-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {draft || d.transcript ? <Link className="min-w-0 font-medium break-words hover:underline" to={open}>{d.title}</Link>
                  : <span className="min-w-0 font-medium break-words">{d.title}</span>}
                {d.audio ? <StatusBadge value={{ label: "녹음", tone: "neutral", detail: "전사본으로 대화와 기록에 사용합니다." }} /> : null}
                {d.transcript ? <StatusBadge value={d.transcript.reviewed ? { label: "전사본 · 검토됨", tone: "success" } : { label: "전사본 · 검토 전", tone: "warning" }} /> : null}
                {d.blinded ? <StatusBadge icon="lock" value={{ label: `${TERMS.unblinded} 전용`, tone: "warning", detail: `${TERMS.unblinded} 권한이 있는 구성원만 볼 수 있습니다.` }} /> : null}
              </div>
              {/* Below md the metadata columns fold into one line under the title. */}
              <p className="mt-0.5 text-xs text-muted-foreground md:hidden">{documentKind(d.kind)} · {scope.label} · v{d.version.seq ?? 1}{d.created_at ? ` · ${shortDate(d.created_at)}` : ""}</p>
              <p className="mt-0.5 hidden truncate text-xs text-muted-foreground md:block lg:hidden" title={d.version.name}>{d.version.name} · v{d.version.seq ?? 1}</p>
            </td>
            <td className="hidden py-2 pr-3 md:table-cell">{documentKind(d.kind)}</td>
            <td className="hidden py-2 pr-3 md:table-cell"><span className="flex items-center gap-1">{d.scope === "user" ? <Lock aria-hidden className="size-3.5 shrink-0" /> : null}{scope.label}</span></td>
            <td className="hidden py-2 pr-3 lg:table-cell">
              <p className="truncate" title={d.version.name}>{d.version.name}</p>
              <p className="text-xs text-muted-foreground" title={d.version.sha256 ? `SHA-256 ${d.version.sha256}` : undefined}>
                v{d.version.seq ?? 1}{d.version.size !== undefined ? ` · ${fileSize(d.version.size)}` : ""}{d.version.sha256 ? <> · <span className="font-mono">{d.version.sha256.slice(0, 12)}</span></> : null}
              </p>
            </td>
            <td className="hidden py-2 pr-3 text-muted-foreground md:table-cell" title={dateTime(d.created_at)}>{shortDate(d.created_at)}</td>
            <td className="py-1.5 text-right whitespace-nowrap">
              {d.audio && canRegister && d.scope !== "user" ? <span className="mr-1"><TranscribeButton doc={d} projectId={projectId} /></span> : null}
              {d.transcript ? <Button size="sm" variant="outline" nativeButton={false} render={<Link to={open} />}>검토</Button>
                : draft ? <Button size="sm" variant="outline" nativeButton={false} render={<Link to={open} />}>검토 화면</Button>
                : <Button size="sm" variant="ghost" nativeButton={false} render={<a href={contentHref(orgId, d.version.id)} download />} aria-label={`${d.title} 내려받기`}><Download />내려받기</Button>}
            </td>
          </tr>
        );
      })}</tbody>
    </table>
  );
}

/** 문서 등록 (doc.register): the same fields and rules as the existing page. */
function RegisterDocument({ overview, onDone }: { overview: ProjectOverview; onDone: (summary: string) => void }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<"source" | "template">("source");
  const [site, setSite] = useState("project");
  const [blinded, setBlinded] = useState(false);
  const [tried, setTried] = useState(false);
  const register = useRegisterDocument(overview.project.id);
  const reset = () => { setFile(null); setTitle(""); setKind("source"); setSite("project"); setBlinded(false); setTried(false); register.reset(); };
  const siteName = (v: string) => v === "project" ? "프로젝트 전체" : siteLabel(overview, v) ?? v;
  const submit = () => {
    setTried(true);
    if (fileProblem(file, true)) return;
    register.mutate({ file: file!, title, kind, siteId: site === "project" ? null : site, blinded }, {
      onSuccess: () => {
        onDone(`${title.trim() || file!.name} · ${kind === "template" ? "양식" : "자료"} · ${siteName(site)}${blinded ? ` · ${TERMS.unblinded} 전용` : ""} · v1`);
        setOpen(false); reset();
      }
    });
  };
  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger render={<Button size="sm" />}><FilePlus2 />문서 등록</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>문서 등록</DialogTitle>
          <DialogDescription>프로젝트 자료나 양식을 등록합니다. 등록한 파일은 버전 1로 기록되며, 공유 범위 안의 구성원이 볼 수 있습니다.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><label htmlFor="doc-file" className="text-sm font-medium">파일</label>
            <FileField id="doc-file" file={file} onChange={setFile} showProblem={tried} audio /></div>
          <div className="space-y-1"><label htmlFor="doc-title" className="text-sm font-medium">제목 <span className="font-normal text-muted-foreground">(선택, 비우면 파일 이름)</span></label>
            <Input id="doc-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder={file?.name ?? "예: Monitoring Plan v2"} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><span id="doc-kind" className="text-sm font-medium">종류</span>
              <Select value={kind} onValueChange={(v) => setKind(v === "template" ? "template" : "source")}>
                <SelectTrigger className="w-full" aria-labelledby="doc-kind"><SelectValue>{(v: string) => v === "template" ? "양식" : "자료"}</SelectValue></SelectTrigger>
                <SelectContent><SelectItem value="source">자료</SelectItem><SelectItem value="template">양식</SelectItem></SelectContent>
              </Select></div>
            <div className="space-y-1"><span id="doc-scope" className="text-sm font-medium">공유 범위</span>
              <Select value={site} onValueChange={(v) => setSite(String(v ?? "project"))}>
                <SelectTrigger className="w-full" aria-labelledby="doc-scope"><SelectValue>{(v: string) => siteName(v)}</SelectValue></SelectTrigger>
                <SelectContent>
                  <SelectItem value="project">프로젝트 전체</SelectItem>
                  {overview.sites.map((s) => <SelectItem key={s.id} value={s.id}>기관 {s.site_number} {s.institution_name}</SelectItem>)}
                </SelectContent>
              </Select></div>
          </div>
          {overview.project.blinded ? (
            <label className="flex items-start gap-2 text-sm">
              <Checkbox className="mt-0.5" checked={blinded} onCheckedChange={(v) => setBlinded(!!v)} />
              <span>{TERMS.unblinded} 자료 <span className="text-muted-foreground">— {TERMS.unblinded} 권한이 있는 구성원만 볼 수 있습니다.</span></span>
            </label>
          ) : null}
          <p className="text-xs text-muted-foreground">
            내가 볼 수 없는 범위(배정되지 않은 기관{overview.project.blinded ? `, ${TERMS.unblinded} 권한 없이 ${TERMS.unblinded} 자료` : ""})에는 등록할 수 없습니다. 실제 임상 자료는 허용되지 않습니다.
          </p>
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
