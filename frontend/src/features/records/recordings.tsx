// Communications > 녹음 (ADR-86 direct workflow). Upload one or more recordings with who may open them (access), which sites they concern
// (association: chosen sites, study level, or Mira's suggestion), an optional title and the contact date. The server stores the
// recording, transcribes it once in the background and, when asked, prepares proposals in a conversation; the user may leave the page.
// Here the user sees processing, failures and retries, fixes titles, dates and sites, confirms access of private recordings, opens the
// transcript review, and reviews the proposals in their conversation. Nothing is approved here.
import { useState } from "react";
import { Link } from "react-router";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AudioLines, MessageSquare, RotateCcw, Search, Upload } from "lucide-react";
import { api, orgPath } from "@/lib/api";
import { orgKey } from "@/app/query-client";
import { useOrg } from "@/app/org";
import { dateTime, fileSize } from "@/lib/presentation";
import { EmptyState, ErrorMessage, Loading, Notice, StatusBadge } from "@/components/status";
import { clock } from "@/components/audio-clip";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const enc = encodeURIComponent;
type Site = { id: string; site_number: string; institution_name: string };
export interface Recording {
  versionId: string; name: string; size: number; title: string; titleSource: "user" | "ai" | "file"; contactDate: string | null; siteMode: "sites" | "study" | "auto";
  sites: { id: string; label: string | null }[]; suggested: { selected: string[]; candidates: string[] } | null; access: "private" | "site" | "project"; accessSite: { id: string; label: string | null } | null;
  status: "uploaded" | "queued" | "transcribing" | "transcribed" | "analyzing" | "failed" | "duplicate"; error: string | null; analyze: boolean; duplicateOf: string | null;
  transcript: { versionId: string; seq: number; reviewed: boolean; durationSec: number | null; speakers: number | null } | null; conversationId: string | null; pendingProposals: number | null;
  originConversationId: string | null; mine: boolean; createdBy: string | null; createdAt: number;
}
const STATUS: Record<Recording["status"], { label: string; tone: "neutral" | "info" | "warning" | "danger" | "success" }> = {
  uploaded: { label: "등록됨 (전사 전)", tone: "neutral" }, queued: { label: "대기 중", tone: "info" }, transcribing: { label: "전사 중", tone: "info" },
  transcribed: { label: "전사됨", tone: "success" }, analyzing: { label: "제안 준비됨·진행", tone: "success" }, failed: { label: "실패", tone: "danger" }, duplicate: { label: "중복 녹음", tone: "warning" }
};
const ACTIVE = new Set(["queued", "transcribing"]);

export function useRecordings(projectId: string, f: { siteIds: string[]; statuses: string[]; query: string }) {
  const { orgId } = useOrg();
  return useInfiniteQuery({
    queryKey: orgKey(orgId, "project", projectId, "recordings", f),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const q = new URLSearchParams();
      for (const s of f.siteIds) q.append("site", s);
      for (const s of f.statuses) q.append("status", s);
      if (f.query.trim()) q.set("q", f.query.trim());
      if (pageParam) q.set("cursor", pageParam);
      return api<{ recordings: Recording[]; next: { at: number; id: string } | null }>(orgPath(orgId, `projects/${enc(projectId)}/recordings?${q}`));
    },
    getNextPageParam: (p) => (p.next ? JSON.stringify(p.next) : null),
    refetchInterval: (q) => (q.state.data?.pages.some((p) => p.recordings.some((r) => ACTIVE.has(r.status))) ? 5000 : false)
  });
}

export function RecordingsPanel({ projectId, sites, presetSite }: { projectId: string; sites: Site[]; presetSite?: string | null }) {
  const [query, setQuery] = useState(""), [applied, setApplied] = useState({ siteIds: presetSite ? [presetSite] : [] as string[], statuses: [] as string[], query: "" });
  const q = useRecordings(projectId, applied);
  const rows = q.data?.pages.flatMap((p) => p.recordings) ?? [];
  const label = (id: string) => { const s = sites.find((x) => x.id === id); return s ? `${s.site_number} ${s.institution_name}` : id; };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
        <UploadRecordings projectId={projectId} sites={sites} presetSite={presetSite ?? null} />
        <form className="ml-auto flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); setApplied((a) => ({ ...a, query })); }}>
          <select aria-label="처리 상태" className="h-8 rounded-md border bg-background px-2 text-xs" value={applied.statuses.join(",")}
            onChange={(e) => setApplied((a) => ({ ...a, statuses: e.target.value ? e.target.value.split(",") : [] }))}>
            <option value="">모든 상태</option><option value="queued,transcribing">처리 중</option><option value="analyzing">제안 검토 대기</option>
            <option value="transcribed,uploaded">전사됨·미분석</option><option value="failed">실패</option>
          </select>
          {sites.length ? (
            <select aria-label="기관" className="h-8 rounded-md border bg-background px-2 text-xs" value={applied.siteIds[0] ?? ""} onChange={(e) => setApplied((a) => ({ ...a, siteIds: e.target.value ? [e.target.value] : [] }))}>
              <option value="">모든 기관</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.site_number} {s.institution_name}</option>)}
            </select>
          ) : null}
          <Input className="h-8 w-48" placeholder="제목 또는 파일 이름" value={query} onChange={(e) => setQuery(e.target.value)} />
          <Button size="sm" type="submit" variant="outline"><Search />찾기</Button>
        </form>
      </div>
      {q.isError ? <ErrorMessage error={q.error} /> : !q.data ? <Loading /> : !rows.length ? (
        <EmptyState title="볼 수 있는 녹음이 없습니다.">통화·회의 녹음을 올리면 Mira가 전사하고, 원하면 연락 기록과 후속 조치 제안을 준비합니다. 합성(가상) 녹음만 사용하세요.</EmptyState>
      ) : (
        <ul className="divide-y rounded-md border">
          {rows.map((r) => <RecordingRow key={r.versionId} r={r} projectId={projectId} sites={sites} label={label} />)}
        </ul>
      )}
      {q.hasNextPage ? <Button size="sm" variant="outline" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>더 보기</Button> : null}
    </div>
  );
}

function RecordingRow({ r, projectId, sites, label }: { r: Recording; projectId: string; sites: Site[]; label: (id: string) => string }) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: orgKey(orgId, "project", projectId, "recordings") });
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(r.title), [date, setDate] = useState(r.contactDate ?? ""), [picked, setPicked] = useState<string[]>(r.sites.map((s) => s.id));
  const [mode, setMode] = useState<Recording["siteMode"]>(r.siteMode);
  const save = useMutation({ mutationFn: () => api(orgPath(orgId, `recordings/${enc(r.versionId)}`), { method: "POST", json: { title, contactDate: date || null, siteMode: mode, siteIds: mode === "sites" ? picked : [] } }),
    onSuccess: () => { setEditing(false); void refresh(); } });
  const retry = useMutation({ mutationFn: (m: "process" | "analyze") => api(orgPath(orgId, `recordings/${enc(r.versionId)}/retry`), { method: "POST", json: { mode: m } }), onSuccess: () => void refresh() });
  const [accessSite, setAccessSite] = useState(r.sites.length === 1 ? r.sites[0]!.id : "");
  const confirm = useMutation({ mutationFn: (scope: "site" | "project") => api(orgPath(orgId, `recordings/${enc(r.versionId)}/access`), { method: "POST", json: { scope, siteId: accessSite || null } }), onSuccess: () => void refresh() });
  const accessLabel = r.access === "private" ? (r.originConversationId ? "나만 (대화 첨부)" : "나만 (공유 범위 확정 전)") : r.access === "site" ? `기관 ${r.accessSite?.label ?? ""}` : "프로젝트 전체";
  const suggestion = r.suggested && (r.suggested.selected.length || r.suggested.candidates.length) ? r.suggested : null;
  const error = save.error ?? retry.error ?? confirm.error;
  return (
    <li className="space-y-1.5 px-3 py-2.5 text-sm" data-recording={r.versionId}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <AudioLines aria-hidden className="size-4 self-center text-muted-foreground" />
        {r.transcript ? <Link className="font-medium hover:underline" to={`/p/${projectId}/transcripts/${r.transcript.versionId}`}>{r.title}</Link> : <span className="font-medium">{r.title}</span>}
        {r.titleSource === "ai" ? <span className="text-xs text-muted-foreground">(Mira 제안 제목)</span> : null}
        <StatusBadge value={STATUS[r.status]} />
        {r.transcript ? <StatusBadge value={r.transcript.reviewed ? { label: "전사 검토됨", tone: "success" } : { label: "전사 검토 전", tone: "warning" }} /> : null}
        <span className="text-xs text-muted-foreground">연락일 {r.contactDate ?? "미입력"} · {r.transcript?.durationSec != null ? clock(r.transcript.durationSec) : fileSize(r.size)} · {accessLabel}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        관련 기관: {r.siteMode === "study" ? "과제 수준" : r.sites.length ? r.sites.map((s) => s.label ?? s.id).join(", ") : "미정"}
        {suggestion ? ` · Mira 제안: 핵심 ${suggestion.selected.map(label).join(", ") || "없음"}${suggestion.candidates.length ? `, 언급 ${suggestion.candidates.map(label).join(", ")}` : ""}` : ""}
        {" · "}{r.name} · {r.createdBy ?? "구성원"} {dateTime(r.createdAt)}
      </p>
      {r.error ? <p className="text-xs text-destructive">{r.error}</p> : null}
      {r.status === "duplicate" ? <p className="text-xs text-status-warning">같은 녹음 파일이 이미 등록되어 있어 다시 전사하지 않았습니다. 기존 녹음을 사용하세요.</p> : null}
      <div className="flex flex-wrap gap-1.5">
        {r.conversationId ? <Button size="xs" variant="outline" nativeButton={false} render={<Link to={`/p/${projectId}/conversations/${r.conversationId}`} />}>
          <MessageSquare />제안 검토·대화 계속{r.pendingProposals ? ` (${r.pendingProposals})` : ""}</Button> : null}
        {r.originConversationId ? <Button size="xs" variant="ghost" nativeButton={false} render={<Link to={`/p/${projectId}/conversations/${r.originConversationId}`} />}>첨부한 대화</Button> : null}
        {r.mine && r.transcript && !ACTIVE.has(r.status) ? <Button size="xs" variant="outline" disabled={retry.isPending} onClick={() => retry.mutate("analyze")}>{r.conversationId ? "제안 다시 준비" : "연락 기록 제안 준비"}</Button> : null}
        {r.mine && (r.status === "failed" || (r.status === "uploaded" && !r.transcript)) ? <Button size="xs" variant="outline" disabled={retry.isPending} onClick={() => retry.mutate("process")}><RotateCcw />{r.status === "failed" ? "다시 시도" : "전사"}</Button> : null}
        <Button size="xs" variant="ghost" onClick={() => setEditing((v) => !v)}>제목·날짜·기관 수정</Button>
      </div>
      {editing ? (
        <div className="space-y-2 rounded-md border bg-muted/20 p-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Input className="h-8 w-72" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} aria-label="녹음 제목" />
            <label className="flex items-center gap-1">연락일<Input type="date" className="h-8 w-36" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          </div>
          <SiteChoice sites={sites} mode={mode} setMode={setMode} picked={picked} setPicked={setPicked} suggested={suggestion?.selected ?? []} />
          <div className="flex gap-2"><Button size="xs" onClick={() => save.mutate()} disabled={save.isPending || !title.trim()}>저장</Button><Button size="xs" variant="ghost" onClick={() => setEditing(false)}>취소</Button></div>
          <p className="text-muted-foreground">제목·날짜·기관 수정은 전사나 모델 호출을 다시 하지 않으며, 근거와 전사본 버전은 그대로입니다. 관련 기관은 열람 권한을 바꾸지 않습니다.</p>
        </div>
      ) : null}
      {r.mine && r.access === "private" && r.transcript ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">공유 범위 확정 (녹음과 전사본을 볼 수 있는 사람):</span>
          <select aria-label="공유할 기관" className="h-7 rounded-md border bg-background px-1.5" value={accessSite} onChange={(e) => setAccessSite(e.target.value)}>
            <option value="">기관 선택…</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.site_number} {s.institution_name}</option>)}
          </select>
          <Button size="xs" variant="outline" disabled={!accessSite || confirm.isPending} onClick={() => confirm.mutate("site")}>이 기관만</Button>
          <Button size="xs" variant="outline" disabled={confirm.isPending} onClick={() => confirm.mutate("project")}>프로젝트 전체</Button>
        </div>
      ) : null}
      {error ? <ErrorMessage error={error} /> : null}
    </li>
  );
}

function SiteChoice({ sites, mode, setMode, picked, setPicked, suggested = [] }: { sites: Site[]; mode: Recording["siteMode"]; setMode: (m: Recording["siteMode"]) => void;
  picked: string[]; setPicked: (p: string[]) => void; suggested?: string[] }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1" role="group" aria-label="관련 기관">
        {([["sites", "기관 선택"], ["study", "과제 수준"], ["auto", "Mira가 판단"]] as const).map(([m, l]) => (
          <Button key={m} type="button" size="xs" variant={mode === m ? "secondary" : "ghost"} aria-pressed={mode === m} onClick={() => setMode(m)}>{l}</Button>
        ))}
      </div>
      {mode === "sites" ? (
        <div className="flex max-h-32 flex-wrap gap-x-3 gap-y-1 overflow-auto">
          {sites.map((s) => (
            <label key={s.id} className="flex items-center gap-1"><Checkbox checked={picked.includes(s.id)} onCheckedChange={(v) => setPicked(v === true ? [...picked, s.id] : picked.filter((x) => x !== s.id))} />
              {s.site_number} {s.institution_name}{suggested.includes(s.id) ? <span className="text-primary"> (Mira 제안)</span> : null}</label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function UploadRecordings({ projectId, sites, presetSite }: { projectId: string; sites: Site[]; presetSite: string | null }) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState(""), [date, setDate] = useState("");
  const [mode, setMode] = useState<Recording["siteMode"]>(presetSite ? "sites" : "auto");
  const [picked, setPicked] = useState<string[]>(presetSite ? [presetSite] : []);
  const [access, setAccess] = useState<"site" | "project" | "private">(presetSite ? "site" : "private");
  const [analyze, setAnalyze] = useState(true);
  const [terms, setTerms] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const accessSite = access === "site" ? (picked.length === 1 ? picked[0]! : null) : null;
  const run = useMutation({
    mutationFn: async () => {
      const out = [];
      for (const f of files) {
        const q = new URLSearchParams({ name: f.name, siteMode: mode, access, analyze: String(analyze) });
        if (files.length === 1 && title.trim()) q.set("title", title.trim());
        if (date) q.set("contactDate", date);
        if (accessSite) q.set("accessSite", accessSite);
        if (mode === "sites") for (const s of picked) q.append("site", s);
        for (const t of terms.split(/[\n,]/).map((x) => x.trim()).filter(Boolean)) q.append("keyterm", t);
        out.push(await api<{ status: string }>(orgPath(orgId, `projects/${enc(projectId)}/recordings?${q}`), { method: "PUT", body: f }));
      }
      return out;
    },
    onSuccess: (out) => {
      setDone(`${out.length}개 녹음을 올렸습니다. 전사${analyze ? "와 제안 준비" : ""}는 화면을 떠나도 계속됩니다.${out.some((o) => o.status === "duplicate") ? " 이미 등록된 같은 녹음은 다시 전사하지 않습니다." : ""}`);
      setOpen(false); setFiles([]); setTitle("");
      void qc.invalidateQueries({ queryKey: orgKey(orgId, "project", projectId, "recordings") });
    }
  });
  const problem = !files.length ? "녹음 파일을 고르세요." : files.some((f) => !/\.(mp3|m4a|wav|ogg|webm|flac)$/i.test(f.name)) ? "MP3, M4A, WAV, OGG, WEBM, FLAC 녹음만 올릴 수 있습니다."
    : files.some((f) => f.size > 25 * 1024 * 1024) ? "전사할 녹음은 25 MB 이하여야 합니다." : access === "site" && !accessSite ? "'이 기관만'은 관련 기관을 하나만 고른 경우에 쓸 수 있습니다." : null;
  return (
    <>
      {done ? <Notice tone="success">{done}</Notice> : null}
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) run.reset(); }}>
        <DialogTrigger render={<Button size="sm" />}><Upload />녹음 올리기</DialogTrigger>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>통화·회의 녹음 올리기</DialogTitle>
            <DialogDescription>원본 녹음은 그대로 보관되고, 전사본은 버전으로 저장됩니다. 기록은 자동 승인되지 않습니다.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <Input type="file" multiple accept=".mp3,.m4a,.wav,.ogg,.webm,.flac" onChange={(e) => setFiles([...(e.target.files ?? [])])} aria-label="녹음 파일" />
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="space-y-1"><span className="font-medium">제목 <span className="font-normal text-muted-foreground">(선택{files.length > 1 ? ", 한 개일 때만" : ""})</span></span>
                <Input value={title} maxLength={120} disabled={files.length > 1} onChange={(e) => setTitle(e.target.value)} placeholder="비우면 Mira가 내용으로 제안" /></label>
              <label className="space-y-1"><span className="font-medium">실제 연락일</span><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
            </div>
            <div className="space-y-1"><span className="font-medium">관련 기관</span>
              <SiteChoice sites={sites} mode={mode} setMode={(m) => { setMode(m); if (m !== "sites" && access === "site") setAccess("private"); }} picked={picked} setPicked={setPicked} /></div>
            <div className="space-y-1"><span className="font-medium">볼 수 있는 사람</span>
              <div className="flex flex-wrap gap-1" role="group" aria-label="볼 수 있는 사람">
                <Button type="button" size="xs" variant={access === "site" ? "secondary" : "ghost"} aria-pressed={access === "site"} disabled={mode !== "sites" || picked.length !== 1} onClick={() => setAccess("site")}>이 기관만</Button>
                <Button type="button" size="xs" variant={access === "project" ? "secondary" : "ghost"} aria-pressed={access === "project"} onClick={() => setAccess("project")}>프로젝트 전체</Button>
                <Button type="button" size="xs" variant={access === "private" ? "secondary" : "ghost"} aria-pressed={access === "private"} onClick={() => setAccess("private")}>나만 (확인 후 공유)</Button>
              </div>
              <p className="text-xs text-muted-foreground">관련 기관과 별개입니다. 기관이 정해지지 않았거나 Mira가 판단하는 경우, 확인할 때까지 나만 보도록 두세요.</p></div>
            <label className="flex items-start gap-2"><Checkbox className="mt-0.5" checked={analyze} onCheckedChange={(v) => setAnalyze(!!v)} />
              <span>전사 후 연락 기록·이슈·조치 제안 준비 <span className="text-muted-foreground">(새 대화에서 Mira가 제안하고, 승인은 직접 합니다)</span></span></label>
            <label className="space-y-1 block"><span className="font-medium">용어 <span className="font-normal text-muted-foreground">(선택, 쉼표로 구분)</span></span>
              <Input value={terms} onChange={(e) => setTerms(e.target.value)} placeholder="KST-204, SIV, eCRF, SAE" /></label>
            <Notice tone="warning">합성(가상) 녹음만 사용하세요. 실제 통화·회의 녹음은 별도 승인이 필요합니다. 녹음 1분당 약 $0.0017이 파일럿 예산에서 차감됩니다.</Notice>
            {run.isError ? <ErrorMessage error={run.error} /> : null}
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
            <Button onClick={() => run.mutate()} disabled={!!problem || run.isPending} title={problem ?? undefined}>{run.isPending ? "올리는 중…" : `올리기${files.length > 1 ? ` (${files.length})` : ""}`}</Button>
          </DialogFooter>
          {problem && files.length ? <p className="text-xs text-destructive">{problem}</p> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
