// Contact Log records: the proposal card in the conversation (the CRA approves, edits or rejects; source visibility is shown before
// approval) and the project's Communications section (approved records the reader may see). Item types stay visibly distinct: reported,
// verified, interpretation, decision, unresolved, action. Approval does not make a reported statement true.
import { useState } from "react";
import { Link, useParams } from "react-router";
import { ChevronRight, Lock, MessageSquareText, Phone, Search } from "lucide-react";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { dateTime } from "@/lib/presentation";
import { PageHeader } from "@/components/page";
import { EmptyState, ErrorMessage, Loading, Notice, StatusBadge, TechnicalDetail } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { useProjectOverview } from "@/features/documents/data";
import { ITEM_TYPES, METHODS, useConversationRecords, useDecideRecord, useProjectRecords, useRecordExcerpt,
  type ContactLogContent, type OperationalRecord, type RecordFilter, type RecordItem } from "./data";

export const METHOD_LABEL: Record<string, string> = { phone: "전화", email: "이메일", meeting: "회의", site_visit: "기관 방문", remote_visit: "원격 방문", message: "메시지", other: "기타", unknown: "방법 미기재" };
const ITEM: Record<RecordItem["type"], { label: string; hint: string; cls: string }> = {
  reported: { label: "전달된 내용", hint: "누군가 말하거나 적은 내용. 확인된 사실이 아닙니다.", cls: "border-l-slate-400" },
  verified: { label: "확인된 사실", hint: "명시된 기록과 대조해 확인한 내용", cls: "border-l-emerald-500" },
  interpretation: { label: "해석", hint: "작성자 또는 Mira의 해석", cls: "border-l-violet-400" },
  decision: { label: "합의·결정", hint: "당사자가 합의하거나 결정한 내용", cls: "border-l-sky-500" },
  unresolved: { label: "미해결", hint: "답이 나지 않은 질문이나 문제", cls: "border-l-amber-500" },
  action: { label: "후속 조치", hint: "담당자와 기한(기재된 경우)", cls: "border-l-rose-500" }
};
const FLAG: Record<string, string> = { safety: "안전성 검토", deviation: "일탈 검토", consent: "동의 검토", privacy: "개인정보 검토", other: "검토 필요" };
const VISIBILITY: Record<string, string> = { personal: "나만 열람(이 대화의 작업 업로드)", project: "프로젝트 구성원", site: "기관 배정 구성원", company: "회사 지식" };

function Evidence({ record, refs }: { record: OperationalRecord; refs: string[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!refs.length) return null;
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
      {refs.map((ref) => {
        const e = record.evidence.find((x) => x.reference === ref);
        return (
          <span key={ref} className="inline-flex flex-col">
            <button type="button" onClick={() => setOpen(open === ref ? null : ref)} title={e ? `${e.documentName} · ${e.location}` : ref}
              className={cn("rounded-sm border px-1 text-[11px] leading-4", e?.available ? "border-primary/30 bg-primary/10 text-primary" : "border-dashed text-muted-foreground")}>
              {e ? e.location : ref}
            </button>
          </span>
        );
      })}
      {open ? <ExcerptBox recordId={record.id} reference={open} /> : null}
    </span>
  );
}

function ExcerptBox({ recordId, reference }: { recordId: string; reference: string }) {
  const q = useRecordExcerpt(recordId, reference, true);
  if (q.isPending) return <span className="block w-full text-xs text-muted-foreground">원문을 다시 읽는 중…</span>;
  if (q.isError) return <span className="block w-full text-xs text-status-warning">{q.error instanceof ApiError && q.error.reason === "inaccessible" ? "이 근거 문서를 볼 권한이 없습니다." : "원문을 가져오지 못했습니다."}</span>;
  const x = q.data;
  return (
    <span className="block w-full space-y-1">
      <span className="block text-xs text-muted-foreground">{x.documentName} · {x.location}</span>
      {x.excerpt ? <blockquote className="max-h-48 overflow-auto rounded-md border-l-2 border-primary/40 bg-muted/50 px-2 py-1 text-xs whitespace-pre-wrap">{x.excerpt}</blockquote>
        : <span className="block text-xs text-muted-foreground">{x.note}</span>}
      {x.excerpt && x.matchesCitation === false ? <span className="block text-xs text-status-warning">다시 읽은 내용이 인용 당시와 다릅니다. 원본을 직접 확인하세요.</span> : null}
    </span>
  );
}

export function RecordBody({ record }: { record: OperationalRecord }) {
  const c = record.content;
  const groups = ITEM_TYPES.map((t) => [t, c.items.filter((i) => i.type === t)] as const).filter(([, items]) => items.length);
  return (
    <div className="space-y-3 text-sm">
      <dl className="grid gap-x-3 gap-y-1 text-xs sm:grid-cols-[7rem_1fr]">
        <dt className="text-muted-foreground">연락 방법</dt><dd>{METHOD_LABEL[c.method] ?? c.method}</dd>
        <dt className="text-muted-foreground">연락 일자</dt><dd>{c.contactDate || <span className="text-muted-foreground">원문에 없음</span>}</dd>
        <dt className="text-muted-foreground">기록 일자</dt><dd>{c.recordedDate || <span className="text-muted-foreground">원문에 없음</span>}</dd>
        <dt className="text-muted-foreground">관련 기관</dt>
        <dd>{record.sites?.length ? record.sites.map((x) => x.label).join(", ") : c.sites.length ? <span>{c.sites.join(", ")} <span className="text-muted-foreground">(원문 표기)</span></span> : "과제 전체(특정 기관 없음)"}</dd>
        <dt className="text-muted-foreground">참여자</dt>
        <dd>{c.participants.length ? c.participants.map((p) => [p.name, p.role, p.organization].filter(Boolean).join(" · ")).join("; ") : <span className="text-muted-foreground">원문에 없음</span>}</dd>
      </dl>
      {groups.map(([type, items]) => (
        <section key={type} className="space-y-1">
          <h4 className="text-xs font-semibold" title={ITEM[type].hint}>{ITEM[type].label} <span className="font-normal text-muted-foreground">{ITEM[type].hint}</span></h4>
          <ul className="space-y-1">
            {items.map((i, n) => (
              <li key={n} className={cn("border-l-2 pl-2", ITEM[type].cls)}>
                <span className="whitespace-pre-wrap">{i.text}</span>
                {i.reportedBy ? <span className="text-xs text-muted-foreground"> — {i.reportedBy}</span> : null}
                {i.occurredDate ? <span className="text-xs text-muted-foreground"> · 발생일 {i.occurredDate}</span> : null}
                {i.verifiedAgainst ? <span className="text-xs text-muted-foreground"> (대조: {i.verifiedAgainst})</span> : null}
                {type === "action" ? <span className="text-xs text-muted-foreground"> · {i.assignment === "proposed" ? "Mira 제안 (합의된 조치 아님)" : i.assignment === "assigned" ? "원문상 배정" : "배정 여부 미지정"} · 담당 {i.owner || "미기재"} · 기한 {i.due || "미기재"}
                  {i.followsUp != null && c.items[i.followsUp] ? <> · 후속 대상: “{c.items[i.followsUp].text.slice(0, 40)}{c.items[i.followsUp].text.length > 40 ? "…" : ""}”</> : null}</span> : null}
                {i.reviewFlag ? <StatusBadge className="ml-1" value={{ label: FLAG[i.reviewFlag] ?? "검토 필요", tone: "warning" }} /> : null}
                <Evidence record={record} refs={i.evidence} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {c.limitations ? <p className="text-xs text-muted-foreground">한계: {c.limitations}</p> : null}
    </div>
  );
}

function Editor({ value, onChange }: { value: ContactLogContent; onChange: (v: ContactLogContent) => void }) {
  const set = (patch: Partial<ContactLogContent>) => onChange({ ...value, ...patch });
  const setItem = (n: number, patch: Partial<RecordItem>) => set({ items: value.items.map((i, k) => (k === n ? { ...i, ...patch } : i)) });
  return (
    <div className="space-y-2 text-sm">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="space-y-0.5 text-xs">연락 방법
          <select className="block w-full rounded-md border bg-background px-2 py-1" value={value.method} onChange={(e) => set({ method: e.target.value as ContactLogContent["method"] })}>
            {METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
          </select>
        </label>
        <label className="space-y-0.5 text-xs">연락 일자<Input value={value.contactDate ?? ""} onChange={(e) => set({ contactDate: e.target.value || null })} /></label>
        <label className="space-y-0.5 text-xs">기록 일자<Input value={value.recordedDate ?? ""} onChange={(e) => set({ recordedDate: e.target.value || null })} /></label>
      </div>
      <label className="block space-y-0.5 text-xs">제목<Input value={value.subject} onChange={(e) => set({ subject: e.target.value })} /></label>
      <ul className="space-y-2">
        {value.items.map((i, n) => (
          <li key={n} className="space-y-1 rounded-md border p-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select className="rounded-md border bg-background px-1 py-0.5" value={i.type} onChange={(e) => setItem(n, { type: e.target.value as RecordItem["type"] })}>
                {ITEM_TYPES.map((t) => <option key={t} value={t}>{ITEM[t].label}</option>)}
              </select>
              {i.type === "action" ? <>
                <select className="rounded-md border bg-background px-1 py-0.5" value={i.assignment ?? ""} onChange={(e) => setItem(n, e.target.value === "proposed" ? { assignment: "proposed", owner: null, due: null } : { assignment: (e.target.value || null) as RecordItem["assignment"] })}>
                  <option value="">배정 여부 선택</option><option value="assigned">원문상 배정</option><option value="proposed">Mira 제안</option>
                </select>
                <Input disabled={i.assignment === "proposed"} className="h-7 w-32" placeholder="담당" value={i.owner ?? ""} onChange={(e) => setItem(n, { owner: e.target.value || null })} />
                <Input disabled={i.assignment === "proposed"} className="h-7 w-32" placeholder="기한" value={i.due ?? ""} onChange={(e) => setItem(n, { due: e.target.value || null })} />
              </> : null}
              <span className="text-muted-foreground">근거 {i.evidence.length}개</span>
              <Button size="xs" variant="ghost" className="ml-auto" onClick={() => set({ items: value.items.filter((_, k) => k !== n).map((x) => (x.followsUp == null ? x : { ...x, followsUp: x.followsUp === n ? null : x.followsUp > n ? x.followsUp - 1 : x.followsUp })) })}>항목 삭제</Button>
            </div>
            <Textarea rows={2} value={i.text} onChange={(e) => setItem(n, { text: e.target.value })} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProposalCard({ record, conversationId, projectId }: { record: OperationalRecord; conversationId: string; projectId: string }) {
  const decide = useDecideRecord(conversationId, projectId);
  const ov = useProjectOverview(projectId);
  const [editing, setEditing] = useState<ContactLogContent | null>(null);
  const [ack, setAck] = useState(false);
  const suggested = record.suggestedScope;
  const [site, setSite] = useState<string>(suggested && suggested.scope === "site" ? suggested.siteId : "");
  const [linked, setLinked] = useState<string[]>(record.suggestedSites?.selected ?? []);
  const [moreSites, setMoreSites] = useState(false);
  const allSites = ov.data?.sites ?? [];
  const candidates = record.suggestedSites?.candidates ?? [];
  const primary = new Set([...(record.suggestedSites?.selected ?? []), ...candidates]);
  const personal = record.sources.filter((s) => s.visibility === "personal");
  const needsChoice = !suggested;
  const approve = () => decide.mutate({ id: record.id, action: "approve", ...(editing ? { content: editing } : {}),
    ...(needsChoice || site ? { scope: site ? "site" : "project", ...(site ? { siteId: site } : {}) } : {}), siteIds: linked, acknowledgePrivateSources: ack });
  return (
    <div className="space-y-3">
      {editing ? <Editor value={editing} onChange={setEditing} /> : <RecordBody record={record} />}
      <section className="space-y-1 rounded-md border bg-muted/30 p-2 text-xs">
        <h4 className="font-semibold">승인하면 프로젝트 공유 기록이 됩니다</h4>
        <p className="text-muted-foreground">승인된 기록은 아래 범위의 구성원이 보고, Mira가 이 프로젝트의 다른 대화에서도 찾아 사용합니다. 대화 내용 자체는 공유되지 않습니다.</p>
        <ul className="space-y-0.5">
          {record.sources.map((s) => (
            <li key={s.versionId} className="flex flex-wrap items-center gap-1">
              {s.visibility === "personal" ? <Lock aria-hidden className="size-3 text-status-warning" /> : null}
              <span className="font-medium">{s.name}</span>
              <span className="text-muted-foreground">· 근거 열람: {VISIBILITY[s.visibility]}{s.site ? ` (${s.site})` : ""}{s.blinded ? " · 눈가림" : ""}</span>
            </li>
          ))}
        </ul>
        <fieldset className="space-y-0.5">
          <legend>관련 기관 <span className="text-muted-foreground">(이 연락이 다루는 기관. 열람 범위는 바꾸지 않습니다)</span></legend>
          <div className="flex max-h-32 flex-wrap gap-x-3 gap-y-0.5 overflow-auto">
            {allSites.filter((s) => moreSites || primary.has(s.id) || linked.includes(s.id)).map((s) => (
              <label key={s.id} className="flex items-center gap-1"><Checkbox checked={linked.includes(s.id)}
                onCheckedChange={(v) => setLinked((l) => (v === true ? [...l, s.id] : l.filter((x) => x !== s.id)))} />{s.site_number} {s.institution_name}
                {candidates.includes(s.id) ? <span className="text-muted-foreground">(언급만 됨 · 선택 사항)</span> : null}</label>
            ))}
            {!moreSites && allSites.some((s) => !primary.has(s.id) && !linked.includes(s.id)) ? <Button size="xs" variant="ghost" onClick={() => setMoreSites(true)}>다른 기관 보기</Button> : null}
          </div>
          {!linked.length ? <p className="text-muted-foreground">선택하지 않으면 과제 전체 연락으로 기록됩니다.</p> : null}
        </fieldset>
        <label className="flex flex-wrap items-center gap-2">열람 범위
          <select className="rounded-md border bg-background px-1 py-0.5" value={site} onChange={(e) => setSite(e.target.value)}>
            {suggested?.scope !== "site" ? <option value="">프로젝트 전체</option> : null}
            {(ov.data?.sites ?? []).filter((s) => suggested?.scope !== "site" || s.id === suggested.siteId).map((s) => <option key={s.id} value={s.id}>{s.site_number} {s.institution_name}</option>)}
          </select>
          {suggested?.scope === "site" ? <span className="text-muted-foreground">근거 문서가 기관 자료라 이 기관으로 제한됩니다.</span> : null}
        </label>
        {personal.length ? (
          <Notice tone="warning" title="다른 구성원은 근거를 열 수 없습니다">
            <p>{personal.map((s) => s.name).join(", ")}은(는) 이 대화의 작업 업로드라 나만 열 수 있습니다. 자동으로 공유되지 않습니다. 근거까지 공유하려면 문서 화면에서 프로젝트 또는 기관 문서로 등록한 뒤 다시 기록을 요청하세요.</p>
            <label className="mt-1 flex items-center gap-2"><Checkbox checked={ack} onCheckedChange={(v) => setAck(v === true)} />근거는 나만 열 수 있다는 것을 확인하고 기록만 공유합니다</label>
          </Notice>
        ) : null}
      </section>
      {decide.isError ? <ErrorMessage error={decide.error} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={decide.isPending || (personal.length > 0 && !ack)} onClick={approve}>{editing ? "수정 내용으로 승인" : "승인"}</Button>
        {editing ? <Button size="sm" variant="outline" onClick={() => setEditing(null)}>편집 취소</Button>
          : <Button size="sm" variant="outline" onClick={() => setEditing(structuredClone(record.content))}>편집</Button>}
        <Button size="sm" variant="ghost" disabled={decide.isPending} onClick={() => decide.mutate({ id: record.id, action: "reject" })}>반려</Button>
      </div>
    </div>
  );
}

/** The conversation's Contact Log proposals and decided records, below the thread. */
export function ConversationRecords({ conversationId, projectId, pending }: { conversationId: string; projectId: string; pending: boolean }) {
  const q = useConversationRecords(conversationId, pending);
  if (q.isError || !q.data?.length) return null;
  return (
    <section aria-label="연락 기록" className="mt-6 space-y-3">
      {q.data.map((r) => (
        <article key={r.id} className="rounded-lg border bg-card p-3">
          <header className="mb-2 flex flex-wrap items-center gap-2">
            <Phone aria-hidden className="size-4 text-muted-foreground" />
            <h3 className="mr-auto text-sm font-semibold">연락 기록 · {r.content.subject}</h3>
            <StatusBadge value={r.status === "proposed" ? { label: "제안 · 승인 전", tone: "info" } : r.status === "approved" ? { label: `승인됨${r.edited ? " · 수정 후" : ""}`, tone: "success" } : { label: "반려", tone: "neutral" }} />
          </header>
          {r.status === "proposed" ? <ProposalCard record={r} conversationId={conversationId} projectId={projectId} /> : <RecordBody record={r} />}
          {r.status === "approved" ? <p className="mt-2 text-xs text-muted-foreground">{dateTime(r.decidedAt)} 승인 · 열람 범위 {r.site ?? "프로젝트 전체"}{r.blinded ? " · 눈가림" : ""} · <Link className="text-primary hover:underline" to={`/p/${projectId}/communications`}>커뮤니케이션에서 보기</Link></p> : null}
        </article>
      ))}
    </section>
  );
}

/** 커뮤니케이션: the project's communication records, project-wide or for selected sites; filters and paging run on the server. */
export function CommunicationsPage() {
  const { projectId = "" } = useParams();
  const ov = useProjectOverview(projectId);
  const [draft, setDraft] = useState<RecordFilter>({ siteIds: [], methods: [], status: "approved" });
  const [applied, setApplied] = useState<RecordFilter>(draft);
  const q = useProjectRecords(projectId, applied);
  const [open, setOpen] = useState<string | null>(null);
  const name = ov.data?.project.name ?? "프로젝트";
  const records = q.data?.pages.flatMap((p) => p.records) ?? [];
  const set = (patch: Partial<RecordFilter>) => setDraft((d) => ({ ...d, ...patch }));
  const sites = ov.data?.sites ?? [];
  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: name, to: `/p/${projectId}/overview` }, { label: "커뮤니케이션" }]} title="커뮤니케이션"
        meta={<span>연락 기록 · 내가 볼 수 있는 범위만 표시</span>} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-4 md:px-6">
          <form className="space-y-2 rounded-md border p-3 text-sm" onSubmit={(e) => { e.preventDefault(); setApplied(draft); setOpen(null); }}>
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="상태" className="h-8 rounded-md border bg-background px-2" value={draft.status} onChange={(e) => set({ status: e.target.value as RecordFilter["status"] })}>
                <option value="approved">승인된 기록</option><option value="proposed">내 승인 대기 제안</option><option value="rejected">내가 반려한 제안</option>
              </select>
              <label className="flex items-center gap-1 text-xs">연락일<Input type="date" className="h-8 w-36" value={draft.from ?? ""} onChange={(e) => set({ from: e.target.value || undefined })} /></label>
              <span className="text-xs">~</span>
              <Input type="date" aria-label="연락일 끝" className="h-8 w-36" value={draft.to ?? ""} onChange={(e) => set({ to: e.target.value || undefined })} />
              <Input className="h-8 w-56" placeholder="참여자, 주제, 조치…" value={draft.query ?? ""} onChange={(e) => set({ query: e.target.value })} />
              <Button size="sm" type="submit"><Search />찾기</Button>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              <span className="text-muted-foreground">방법</span>
              {METHODS.filter((m) => m !== "unknown").map((m) => (
                <label key={m} className="flex items-center gap-1"><Checkbox checked={draft.methods.includes(m)}
                  onCheckedChange={(v) => set({ methods: v === true ? [...draft.methods, m] : draft.methods.filter((x) => x !== m) })} />{METHOD_LABEL[m]}</label>
              ))}
            </div>
            {sites.length ? (
              <details className="text-xs" open={draft.siteIds.length > 0}>
                <summary className="cursor-pointer text-muted-foreground">기관 {draft.siteIds.length ? `${draft.siteIds.length}곳 선택` : "전체"}</summary>
                <div className="mt-1 flex max-h-40 flex-wrap gap-x-3 gap-y-1 overflow-auto">
                  {sites.map((s) => (
                    <label key={s.id} className="flex items-center gap-1"><Checkbox checked={draft.siteIds.includes(s.id)}
                      onCheckedChange={(v) => set({ siteIds: v === true ? [...draft.siteIds, s.id] : draft.siteIds.filter((x) => x !== s.id) })} />{s.site_number} {s.institution_name}</label>
                  ))}
                </div>
              </details>
            ) : null}
          </form>
          <p className="text-xs text-muted-foreground">승인은 기록이 연락 내용을 정확히 담았다는 CRA의 확인입니다. 전달된 내용이 사실임을 뜻하지 않습니다.</p>
          {q.isError ? <ErrorMessage error={q.error} /> : !q.data ? <Loading /> : !records.length
            ? <EmptyState title="조건에 맞는 연락 기록이 없습니다.">대화에서 통화·회의 메모를 주고 연락 기록을 요청하면 Mira가 제안하고, 승인하면 여기에 나타납니다.</EmptyState> : (
            <>
              <ul className="divide-y rounded-md border">
                {records.map((r) => {
                  const actions = r.content.items.filter((i) => i.type === "action").length, unresolved = r.content.items.filter((i) => i.type === "unresolved").length;
                  const flagged = r.content.items.some((i) => i.reviewFlag);
                  return (
                    <li key={r.id}>
                      <button type="button" className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2 text-left hover:bg-accent/50" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                        <ChevronRight aria-hidden className={cn("size-4 self-center text-muted-foreground transition-transform", open === r.id && "rotate-90")} />
                        <span className="text-xs text-muted-foreground">{r.content.contactDate ?? "일자 미기재"}</span>
                        <span className="text-xs">{METHOD_LABEL[r.content.method]}</span>
                        <span className="min-w-0 font-medium break-words">{r.content.subject}</span>
                        <span className="text-xs text-muted-foreground">{r.sites.length ? r.sites.map((x) => x.label).join(", ") : "과제 전체"}</span>
                        {actions ? <StatusBadge value={{ label: `후속 조치 ${actions}`, tone: "info" }} /> : null}
                        {unresolved ? <StatusBadge value={{ label: `미해결 ${unresolved}`, tone: "warning" }} /> : null}
                        {flagged ? <StatusBadge value={{ label: "검토 표시", tone: "warning" }} /> : null}
                      </button>
                      {open === r.id ? (
                        <div className="space-y-2 border-t bg-muted/20 px-4 py-3">
                          <RecordBody record={r} />
                          <p className="text-xs text-muted-foreground">{r.status === "approved" ? `${r.approvedBy} 승인 · ${dateTime(r.decidedAt)} · 열람 범위 ${r.site ?? "프로젝트 전체"}` : `제안 ${dateTime(r.proposedAt)}`}{r.edited ? " · CRA가 수정함" : ""}{r.blinded ? " · 눈가림" : ""}</p>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {q.hasNextPage ? <Button size="sm" variant="outline" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>더 보기</Button> : null}
            </>
          )}
          <TechnicalDetail summary="이 화면에 대해"><p>대화에서 제안되고 CRA가 승인한 연락 기록입니다. 기관 배정과 눈가림 권한에 따라 볼 수 있는 기록만 서버에서 골라 50건씩 가져옵니다. <MessageSquareText aria-hidden className="inline size-3" /></p></TechnicalDetail>
        </div>
      </div>
    </div>
  );
}
