// Monitoring: the project's visits (site-level SIV/MV/COV milestones) with report deadlines from the project's own rules, and one visit's
// workspace: its site's open work, communications, Q&A, notes, recordings and earlier visits, the documents made for it, and the steps
// (prepare, after the visit, MVR, follow-up letter) as Mira conversations. Approvals stay where they are (records, Document Workspace).
import { useProjectDocuments } from "@/features/documents/data";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, FileText, MessageSquare, Mic, NotebookPen, Sparkles } from "lucide-react";
import { api, orgPath } from "@/lib/api";
import { orgKey } from "@/app/query-client";
import { useOrg } from "@/app/org";
import { dateTime } from "@/lib/presentation";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page";
import { EmptyState, ErrorMessage, Loading, Notice, StatusBadge } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useProjectOverview } from "@/features/documents/data";
import { useCollab } from "./data";

const enc = encodeURIComponent;
type Rules = { basis: "working" | "calendar"; reportDraftDays: number | null; reportFinalDays: number | null; followUpLetterDays: number | null; holidays: string[];
  calendar?: { country: string | null; workingDays?: string[] } | null; siteHolidays?: Record<string, string[]> | null;
  source: { documentName: string; versionId: string | null; location: string; quote: string; withheld?: boolean } | null; note: string | null };
type Deadline = { step: string; due: string; doneOn: string | null; state: string; daysLeft: number | null; coverage?: "complete" | "incomplete"; basis?: { country: string | null; missingYears: number[] } };
type Visit = { id: string; title: string; state: string | null; visitType: string | null; sites: { id: string; label: string | null }[]; date: string | null; actualDate: string | null;
  plannedDate: string | null; revisedPlannedDate: string | null; phase: string; events: { kind: string; date: string; note: string | null; by: string | null; recordedAgainst?: { due: string; coverage: string } | null }[]; deadlines: Deadline[];
  ownerName: string | null; owner: string | null; links: { purpose: string; n: number }[] };
const STEP: Record<string, string> = { report_draft: "MVR 초안", report_final: "최종 MVR", followup_letter: "후속 서신" };
const EVENT: Record<string, string> = { report_submitted: "MVR 제출", report_approved: "MVR 승인", followup_sent: "후속 서신 송부", other: "기타" };
const DL_TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = { done: "success", done_late: "warning", overdue: "danger", due: "warning", upcoming: "neutral" };
const tone = (d: Deadline) => (d.coverage === "incomplete" && d.state !== "overdue" ? "warning" : DL_TONE[d.state] ?? "neutral");
const dlLabel = (d: Deadline) => `${d.coverage === "incomplete" ? `⚠ 달력 미확인(${d.basis?.missingYears.join(", ")}) · ` : ""}${STEP[d.step]} ${d.due}${d.doneOn ? ` · ${d.state === "done" ? "완료" : "지연 완료"} ${d.doneOn}` : d.state === "overdue" ? " · 기한 지남" : d.daysLeft !== null ? ` · ${d.daysLeft}일 남음` : ""}`;

function useMonitoring(projectId: string) {
  const { orgId } = useOrg();
  return useQuery({ queryKey: orgKey(orgId, "monitoring", projectId), queryFn: () => api<{ asOf: string; rules: Rules | null; visits: Visit[] }>(orgPath(orgId, `projects/${enc(projectId)}/monitoring`)) });
}

export function MonitoringPage() {
  const { projectId = "" } = useParams();
  const ov = useProjectOverview(projectId);
  const q = useMonitoring(projectId);
  const [site, setSite] = useState("");
  const visits = (q.data?.visits ?? []).filter((v) => !site || v.sites.some((s) => s.id === site));
  const upcoming = visits.filter((v) => v.phase !== "after"), after = visits.filter((v) => v.phase === "after").reverse();
  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: ov.data?.project.name ?? "프로젝트", to: `/p/${projectId}/overview` }, { label: "모니터링" }]} title="모니터링"
        meta={<span>방문 준비·방문 후 기록·보고서 기한 · 기준일 {q.data?.asOf ?? ""}</span>} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-4 md:px-6">
          {q.isError ? <ErrorMessage error={q.error} /> : !q.data ? <Loading /> : (
            <>
              <RulesPanel projectId={projectId} rules={q.data.rules} />
              {(ov.data?.sites ?? []).length ? (
                <select aria-label="기관" className="h-8 rounded-md border bg-background px-2 text-xs" value={site} onChange={(e) => setSite(e.target.value)}>
                  <option value="">모든 기관</option>{ov.data!.sites.map((s) => <option key={s.id} value={s.id}>{s.site_number} {s.institution_name}</option>)}
                </select>
              ) : null}
              <section className="space-y-1"><h2 className="text-sm font-semibold">예정 방문</h2>
                {upcoming.length ? <ul className="divide-y rounded-md border">{upcoming.map((v) => <VisitRow key={v.id} v={v} projectId={projectId} />)}</ul>
                  : <EmptyState title="예정된 방문이 없습니다.">방문 계획은 기관 방문 마일스톤(SIV·MV·COV)으로 등록됩니다. 방문 계획 문서로 Mira에게 마일스톤 제안을 요청하세요.</EmptyState>}</section>
              <section className="space-y-1"><h2 className="text-sm font-semibold">방문 완료 · 보고서</h2>
                {after.length ? <ul className="divide-y rounded-md border">{after.map((v) => <VisitRow key={v.id} v={v} projectId={projectId} />)}</ul> : <p className="text-sm text-muted-foreground">완료된 방문이 없습니다.</p>}</section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function VisitRow({ v, projectId }: { v: Visit; projectId: string }) {
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-3 py-2 text-sm">
      <Link className="font-medium hover:underline" to={`/p/${projectId}/visits/${v.id}`}>{v.title}</Link>
      <span className="text-xs text-muted-foreground">{v.sites.map((s) => s.label).join(", ")} · {v.visitType ?? ""} · {v.actualDate ? `실제 ${v.actualDate}` : v.revisedPlannedDate ? `변경 ${v.revisedPlannedDate} (원계획 ${v.plannedDate})` : `예정 ${v.plannedDate ?? "미정"}`}{v.ownerName ? ` · 담당 ${v.ownerName}` : ""}</span>
      {v.phase === "overdue_visit" ? <StatusBadge value={{ label: "예정일 지남·실제일 미기록", tone: "warning" }} /> : null}
      {v.deadlines.map((d) => <StatusBadge key={d.step} value={{ label: dlLabel(d), tone: tone(d) }} />)}
    </li>
  );
}

function RulesPanel({ projectId, rules }: { projectId: string; rules: Rules | null }) {
  const navigate = useNavigate();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ basis: rules?.basis ?? "working", reportDraftDays: rules?.reportDraftDays?.toString() ?? "", reportFinalDays: rules?.reportFinalDays?.toString() ?? "",
    followUpLetterDays: rules?.followUpLetterDays?.toString() ?? "", holidays: (rules?.holidays ?? []).join(", "), country: rules?.calendar?.country ?? "KR",
    workingDays: (rules?.calendar?.workingDays ?? []).join(", "), siteHolidays: Object.entries(rules?.siteHolidays ?? {}).map(([k, v]) => `${k}: ${v.join(" ")}`).join("\n"), documentName: rules?.source?.documentName ?? "", versionId: rules?.source?.versionId ?? "", location: rules?.source?.location ?? "", quote: rules?.source?.quote ?? "", note: rules?.note ?? "" });
  // A quotation comes only from a selected project-wide document (the server checks it); otherwise the source is a label and the wording a note.
  const docs = useProjectDocuments(projectId).data?.filter((d) => (d.scope === "project" || d.scope === "organization") && !d.blinded) ?? [];
  const m = useCollab<{ conversationId?: string }>();
  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  const save = () => m.mutate({ path: `projects/${projectId}/monitoring/rules`, json: { basis: f.basis, reportDraftDays: num(f.reportDraftDays), reportFinalDays: num(f.reportFinalDays), followUpLetterDays: num(f.followUpLetterDays),
    holidays: f.holidays.split(/[,\s]+/).filter(Boolean), calendar: { country: f.country || null, workingDays: f.workingDays.split(/[,\s]+/).filter(Boolean) },
    siteHolidays: Object.fromEntries(f.siteHolidays.split("\n").map((l) => l.split(":")).filter((p) => p.length === 2 && p[0]!.trim()).map(([k, v]) => [k!.trim(), v!.split(/[,\s]+/).filter(Boolean)])), source: f.versionId ? { documentName: docs.find((d) => d.version.id === f.versionId)?.title ?? f.documentName, versionId: f.versionId, location: f.location, quote: f.quote }
      : f.documentName ? { documentName: f.documentName, versionId: null, location: f.location, quote: "" } : null, note: f.note.trim() || null } }, { onSuccess: () => setEdit(false) });
  return (
    <section className="space-y-2 rounded-md border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">보고 기한 규칙</h2>
        {rules ? <span className="text-xs text-muted-foreground">MVR 초안 {rules.reportDraftDays ?? "—"} · 최종 {rules.reportFinalDays ?? "—"} · 후속 서신 {rules.followUpLetterDays ?? "—"} ({rules.basis === "working" ? "영업일" : "역일"}, 휴일 {rules.holidays.length}일){rules.source?.withheld ? " · 근거: 열람 권한이 없는 문서" : rules.source ? ` · 근거 ${rules.source.documentName} ${rules.source.location}` : " · 근거 미기재"}</span>
          : <span className="text-xs text-status-warning">규칙이 없어 보고 기한을 계산하지 않습니다. 프로젝트 문서(MP 등)의 기한을 입력하세요.</span>}
        <span className="ml-auto flex gap-1">
          <Button size="xs" variant="outline" disabled={m.isPending} onClick={() => m.mutate({ path: `projects/${projectId}/monitoring/find-rules`, json: {} }, { onSuccess: (r) => r.conversationId && navigate(`/p/${projectId}/conversations/${r.conversationId}`) })}><Sparkles />MP에서 찾기</Button>
          <Button size="xs" variant="ghost" onClick={() => setEdit((x) => !x)}>{rules ? "수정" : "입력"}</Button>
        </span>
      </div>
      {edit ? (
        <div className="grid gap-2 text-xs sm:grid-cols-4">
          <select className="h-8 rounded-md border bg-background px-2" value={f.basis} onChange={(e) => setF({ ...f, basis: e.target.value as Rules["basis"] })} aria-label="기준"><option value="working">영업일</option><option value="calendar">역일</option></select>
          <Input value={f.reportDraftDays} onChange={(e) => setF({ ...f, reportDraftDays: e.target.value })} placeholder="MVR 초안 (일)" />
          <Input value={f.reportFinalDays} onChange={(e) => setF({ ...f, reportFinalDays: e.target.value })} placeholder="최종 MVR (일)" />
          <Input value={f.followUpLetterDays} onChange={(e) => setF({ ...f, followUpLetterDays: e.target.value })} placeholder="후속 서신 (일)" />
          <select className="h-8 rounded-md border bg-background px-2" value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} aria-label="국가 공휴일"><option value="KR">대한민국 공휴일</option><option value="">국가 공휴일 없음</option></select>
          <Input className="sm:col-span-3" value={f.holidays} onChange={(e) => setF({ ...f, holidays: e.target.value })} placeholder="회사 휴무일 (공휴일 외, YYYY-MM-DD, 쉼표로 구분)" />
          <Input className="sm:col-span-4" value={f.workingDays} onChange={(e) => setF({ ...f, workingDays: e.target.value })} placeholder="공휴일이지만 근무하는 날 (선택)" />
          <textarea className="rounded-md border bg-background p-2 sm:col-span-4" rows={2} value={f.siteHolidays} onChange={(e) => setF({ ...f, siteHolidays: e.target.value })} placeholder="기관별 휴무일 (선택, 줄마다 '기관 ID: 날짜 날짜')" />
          <select className="h-8 rounded-md border bg-background px-2" value={f.versionId} onChange={(e) => setF({ ...f, versionId: e.target.value, quote: e.target.value ? f.quote : "" })} aria-label="근거 문서">
            <option value="">근거 문서 선택 안 함</option>{docs.map((d) => <option key={d.version.id} value={d.version.id}>{d.title}</option>)}</select>
          {f.versionId ? null : <Input value={f.documentName} onChange={(e) => setF({ ...f, documentName: e.target.value })} placeholder="근거 이름 (예: MP v3)" />}
          <Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="위치 (예: §7.2)" />
          <Input className={f.versionId ? "sm:col-span-2" : ""} value={f.quote} disabled={!f.versionId} onChange={(e) => setF({ ...f, quote: e.target.value })} placeholder={f.versionId ? "원문 문장" : "원문 문장은 근거 문서를 선택해야 입력됩니다"} />
          <Input className="sm:col-span-4" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="메모 (직접 작성한 설명)" />
          <div className="flex gap-2 sm:col-span-4"><Button size="xs" onClick={save} disabled={m.isPending}>저장</Button><span className="text-muted-foreground">빈 칸은 문서에 없는 기한입니다(계산하지 않음).</span></div>
        </div>
      ) : null}
      {rules?.calendar?.country ? <CalendarCoverage country={rules.calendar.country} /> : null}
      {m.isError ? <ErrorMessage error={m.error} /> : null}
    </section>
  );
}

/** The shared country calendars this project's deadlines use; missing years can be loaded from the public source. */
function CalendarCoverage({ country }: { country: string }) {
  const { orgId } = useOrg();
  const q = useQuery({ queryKey: orgKey(orgId, "monitoring", "calendars", country), queryFn: () => api<{ calendars: { year: number; dates: string[]; source: string; retrievedAt: number }[] }>(orgPath(orgId, `holiday-calendars?country=${country}`)) });
  const m = useCollab();
  const now = new Date().getUTCFullYear(), want = [now, now + 1];
  const have = new Set((q.data?.calendars ?? []).map((c) => c.year));
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-muted-foreground">공휴일 달력 ({country}):</span>
      {(q.data?.calendars ?? []).map((c) => <span key={c.year} title={`${c.source} · ${dateTime(c.retrievedAt)}`}>{c.year} ({c.dates.length}일)</span>)}
      {want.filter((y) => !have.has(y)).map((y) => <Button key={y} size="xs" variant="outline" disabled={m.isPending} onClick={() => m.mutate({ path: "holiday-calendars/load", json: { country, year: y } }, { onSuccess: () => void q.refetch() })}>{y} 불러오기</Button>)}
      {want.some((y) => !have.has(y)) ? <span className="text-status-warning">달력이 없는 해의 공휴일은 근무일로 계산되지 않도록 기한에 '달력 미확인'이 표시됩니다.</span> : null}
      {m.isError ? <ErrorMessage error={m.error} /> : null}
    </div>
  );
}

type Workspace = { asOf: string; rules: Rules | null; visit: Visit & { sites: { id: string; label: string | null }[] };
  open: { id: string; kind: string; title: string; state: string | null; due: string | null; dueDate: string | null; ownerName: string | null; owner: string | null }[];
  contacts: { id: string; title: string; date?: string }[]; decisions: { id: string; title: string }[]; visits: Visit[];
  qa: { id: string; title: string; status: string }[]; notes: { id: string; title: string; summary: string | null; scope: string }[];
  recordings: { versionId: string; title: string; status: string; contactDate: string | null; transcript: { versionId: string } | null }[];
  documents: { documentId: string; title: string; versionId: string; seq: number; purpose: string; review: { status: string; decidedAt: number | null } | null }[];
  conversations: { conversationId: string; purpose: string; createdAt: number }[] };
const PURPOSE: Record<string, string> = { prepare: "방문 준비", post_visit: "방문 후 기록", report: "MVR", followup: "후속 서신" };

export function VisitPage() {
  const { projectId = "", visitId = "" } = useParams();
  const { orgId } = useOrg();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: orgKey(orgId, "visit", visitId), queryFn: () => api<Workspace>(orgPath(orgId, `visits/${enc(visitId)}`)) });
  const m = useCollab<{ conversationId?: string }>();
  const [ev, setEv] = useState({ kind: "report_submitted", date: "" });
  if (q.isError) return <div className="p-6"><ErrorMessage error={q.error} /></div>;
  if (!q.data) return <div className="p-6"><Loading /></div>;
  const w = q.data, v = w.visit;
  const start = (purpose: string) => m.mutate({ path: `visits/${visitId}/start`, json: { purpose } }, { onSuccess: (r) => r.conversationId && navigate(`/p/${projectId}/conversations/${r.conversationId}`) });
  const site = v.sites[0]?.id;
  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: "모니터링", to: `/p/${projectId}/monitoring` }, { label: v.title }]} title={v.title}
        meta={<span>{v.sites.map((s) => s.label).join(", ")} · {v.visitType ?? ""} · {v.actualDate ? `실제 ${v.actualDate}` : v.revisedPlannedDate ? `변경 ${v.revisedPlannedDate} (원계획 ${v.plannedDate})` : `예정 ${v.plannedDate ?? "미정"}`}</span>} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-4 md:px-6">
          <section className="flex flex-wrap gap-2">
            <Button size="sm" disabled={m.isPending} onClick={() => start("prepare")}><ClipboardList />방문 준비 (체크리스트)</Button>
            <Button size="sm" variant="outline" nativeButton={false} render={<Link to={`/p/${projectId}/communications?tab=recordings${site ? `&site=${site}` : ""}`} />}><Mic />방문 녹음 올리기</Button>
            <Button size="sm" variant="outline" nativeButton={false} render={<Link to={`/p/${projectId}/notes${site ? `?site=${site}` : ""}`} />}><NotebookPen />방문 메모</Button>
            <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => start("post_visit")}><Sparkles />방문 후 기록 제안</Button>
            <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => start("report")}><FileText />MVR 초안</Button>
            <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => start("followup")}><FileText />후속 서신 초안</Button>
          </section>
          {m.isError ? <ErrorMessage error={m.error} /> : null}
          <section className="space-y-2 rounded-md border p-3 text-sm">
            <h2 className="font-semibold">보고서 진행</h2>
            {!w.rules ? <Notice tone="warning">보고 기한 규칙이 없습니다. <Link className="underline" to={`/p/${projectId}/monitoring`}>모니터링</Link>에서 프로젝트 문서의 기한을 입력하세요.</Notice>
              : !v.actualDate ? <p className="text-xs text-muted-foreground">실제 방문일이 기록되면(마일스톤 업데이트 승인) 기한이 계산됩니다.</p>
              : <div className="flex flex-wrap gap-1.5">{v.deadlines.map((d) => <StatusBadge key={d.step} value={{ label: dlLabel(d), tone: tone(d) }} />)}</div>}
            <ul className="space-y-0.5 text-xs">
              {w.documents.map((d) => <li key={d.documentId}><Link className="text-primary hover:underline" to={`/p/${projectId}/d/${d.versionId}`}>{d.title}</Link> v{d.seq} · {PURPOSE[d.purpose] ?? d.purpose} · {d.review ? `공식 검토 ${d.review.status}${d.review.decidedAt ? ` ${dateTime(d.review.decidedAt)}` : ""}` : "검토 요청 전"}</li>)}
              {v.events.map((e, i) => <li key={i}>{EVENT[e.kind] ?? e.kind} {e.date}{e.note ? ` · ${e.note}` : ""} · {e.by ?? ""}{e.recordedAgainst ? ` · 기록 당시 기한 ${e.recordedAgainst.due}` : ""}</li>)}
            </ul>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select className="h-7 rounded-md border bg-background px-1.5" value={ev.kind} onChange={(e) => setEv({ ...ev, kind: e.target.value })} aria-label="단계">{Object.entries(EVENT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <Input type="date" className="h-7 w-36" value={ev.date} onChange={(e) => setEv({ ...ev, date: e.target.value })} />
              <Button size="xs" variant="outline" disabled={!ev.date || m.isPending} onClick={() => m.mutate({ path: `visits/${visitId}/events`, json: ev }, { onSuccess: () => { setEv({ ...ev, date: "" }); void q.refetch(); } })}>단계 기록</Button>
            </div>
          </section>
          <div className="grid gap-4 md:grid-cols-2">
            <Panel title={`미해결 이슈·조치 ${w.open.length}`}>{w.open.map((r) => <li key={r.id}><Link className="hover:underline" to={`/p/${projectId}/issues?kind=${r.kind}&record=${r.id}`}>{r.title}</Link> <span className="text-muted-foreground">{r.kind === "action" ? `기한 ${r.due ?? "미기재"} · 담당 ${r.ownerName ?? r.owner ?? "미기재"}` : r.state ?? ""}</span></li>)}</Panel>
            <Panel title="최근 연락 기록">{w.contacts.map((r) => <li key={r.id}><Link className="hover:underline" to={`/p/${projectId}/communications`}>{r.title}</Link></li>)}</Panel>
            <Panel title="게시된 Q&A">{w.qa.map((t) => <li key={t.id}><Link className="hover:underline" to={`/p/${projectId}/qa?thread=${t.id}`}>{t.title}</Link></li>)}</Panel>
            <Panel title="기관·프로젝트 노트">{w.notes.map((n) => <li key={n.id}>{n.title}{n.summary ? <span className="text-muted-foreground"> — {n.summary}</span> : null}</li>)}</Panel>
            <Panel title="녹음">{w.recordings.map((r) => <li key={r.versionId}>{r.transcript ? <Link className="hover:underline" to={`/p/${projectId}/transcripts/${r.transcript.versionId}`}>{r.title}</Link> : r.title} <span className="text-muted-foreground">{r.contactDate ?? ""} · {r.status}</span></li>)}</Panel>
            <Panel title="이전·다음 방문">{w.visits.map((x) => <li key={x.id} className={cn(x.phase === "after" && "text-muted-foreground")}><Link className="hover:underline" to={`/p/${projectId}/visits/${x.id}`}>{x.title}</Link> {x.actualDate ?? x.revisedPlannedDate ?? x.plannedDate ?? ""}</li>)}</Panel>
          </div>
          {w.conversations.length ? <section className="text-xs"><h2 className="mb-1 text-sm font-semibold">이 방문의 대화</h2>
            <ul className="space-y-0.5">{w.conversations.map((c) => <li key={c.conversationId}><Link className="text-primary hover:underline" to={`/p/${projectId}/conversations/${c.conversationId}`}><MessageSquare className="mr-1 inline size-3" />{PURPOSE[c.purpose] ?? c.purpose}</Link> {dateTime(c.createdAt)}</li>)}</ul></section> : null}
        </div>
      </div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode[] }) {
  return (
    <section className="space-y-1 rounded-md border p-3 text-sm">
      <h2 className="font-semibold">{title}</h2>
      {children.length ? <ul className="space-y-1 text-xs">{children}</ul> : <p className="text-xs text-muted-foreground">없음</p>}
    </section>
  );
}
