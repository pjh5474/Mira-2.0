// Project Timeline: the project overview (study milestones, per-site open and overdue work), a comparison of selected sites' milestones, and
// the activity history (project-wide or a detailed site timeline). Every entry references its authoritative record or document version;
// nothing is copied. Filters (site, date range, type, state, owner) and paging run on the server under the reader's site and blinding.
import { useState } from "react";
import { useParams } from "react-router";
import { CalendarClock, ChevronRight, FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import { dateTime } from "@/lib/presentation";
import { PageHeader } from "@/components/page";
import { EmptyState, ErrorMessage, Loading, StatusBadge, TechnicalDetail } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { useProjectOverview } from "@/features/documents/data";
import { useRecord, useTimeline, useTimelineSummary, type TimelineEntry, type TimelineFilter, type TimelineRecordRef } from "./data";
import { KIND_LABEL, MILESTONE_CATEGORY_LABEL, STATE_LABEL, stateTone } from "./operational";
import { RecordBody } from "./records";

const DATE_KIND: Record<string, string> = { contact: "연락", recorded: "기록", occurred: "발생", identified: "인지", resolved: "해결", due: "기한", completed: "완료",
  decided: "결정", planned: "최초 계획", revised: "변경 계획", actual: "실제" };
const TYPES = ["milestone", "contact_log", "issue", "action", "decision", "document"] as const;
const TYPE_LABEL: Record<string, string> = { ...KIND_LABEL, document: "문서" };
const INACTIVE = new Set(["resolved", "closed", "done", "cancelled", "superseded", "reversed"]);
const STATE_FILTERS = ["", "open", "planned", "in_progress", "monitoring", "done", "resolved"] as const;

/** Days from a to b (both YYYY-MM-DD); positive when b is later. */
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const current = (m: TimelineRecordRef) => m.revisedPlannedDate ?? m.plannedDate;
function Variance({ m }: { m: TimelineRecordRef }) {
  const base = m.plannedDate, now = m.actualDate ?? m.revisedPlannedDate;
  if (!base || !now || now === base) return null;
  const d = days(base, now);
  return <span className={cn("text-xs", d > 0 ? "text-status-warning" : "text-muted-foreground")}>{d > 0 ? `+${d}일` : `${d}일`}{m.actualDate ? "" : " (계획 변경)"}</span>;
}
function MilestoneDates({ m, today }: { m: TimelineRecordRef; today: string }) {
  const late = !m.actualDate && !INACTIVE.has(m.state ?? "") && !!current(m) && current(m)! < today;
  return (
    <span className="text-xs">
      <span className="text-muted-foreground">계획</span> {m.plannedDate ?? "—"}
      {m.revisedPlannedDate ? <> <span className="text-muted-foreground">→ 변경</span> {m.revisedPlannedDate}</> : null}
      {m.actualDate ? <> · <span className="text-muted-foreground">실제</span> {m.actualDate}</> : null} <Variance m={m} />
      {late ? <StatusBadge className="ml-1" value={{ label: "지연", tone: "warning" }} /> : null}
    </span>
  );
}
const label = (m: TimelineRecordRef) => m.visitType && m.visitType !== "other" ? m.visitType : MILESTONE_CATEGORY_LABEL[m.category ?? ""] ?? m.category ?? "기타";

export function TimelinePage() {
  const { projectId = "" } = useParams();
  const ov = useProjectOverview(projectId);
  const [tab, setTab] = useState<"overview" | "compare" | "activity">("overview");
  const [siteFocus, setSiteFocus] = useState<string | null>(null);
  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: ov.data?.project.name ?? "프로젝트", to: `/p/${projectId}/overview` }, { label: "타임라인" }]} title="타임라인"
        meta={<span>마일스톤 · 활동 기록 · 내가 볼 수 있는 범위만 표시</span>} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-4 md:px-6">
          <div role="tablist" className="flex gap-1">
            {([["overview", "전체 개요"], ["compare", "기관 비교"], ["activity", "활동 기록"]] as const).map(([k, l]) => (
              <Button key={k} role="tab" aria-selected={tab === k} size="sm" variant={tab === k ? "default" : "outline"} onClick={() => setTab(k)}>{l}</Button>
            ))}
          </div>
          {tab === "overview" ? <Overview projectId={projectId} onSite={(id) => { setSiteFocus(id); setTab("activity"); }} /> : null}
          {tab === "compare" ? <Compare projectId={projectId} /> : null}
          {tab === "activity" ? <Activity key={siteFocus ?? "all"} projectId={projectId} site={siteFocus} /> : null}
          <TechnicalDetail summary="이 화면에 대해"><p>승인된 연락 기록·이슈·조치·결정·마일스톤의 날짜(최초 계획, 변경 계획, 실제, 기한, 완료 등)와 공유 문서의 등록·검토 승인 이력을 날짜순으로 보여줍니다. 항목은 원본 기록을 가리키며 내용을 복사하지 않습니다. 기관 배정과 눈가림 권한에 맞는 항목만 서버에서 골라 가져옵니다. 시스템 시각은 한국 날짜 기준입니다.</p></TechnicalDetail>
        </div>
      </div>
    </div>
  );
}

function Overview({ projectId, onSite }: { projectId: string; onSite: (id: string) => void }) {
  const q = useTimelineSummary(projectId);
  if (q.isError) return <ErrorMessage error={q.error} />;
  if (!q.data) return <Loading />;
  const { today, sites, counts, milestones } = q.data;
  const study = milestones.filter((m) => !m.sites.length || m.level === "study");
  const count = (siteId: string | null, kind: string) => counts.find((c) => c.siteId === siteId && c.kind === kind);
  const next = (siteId: string) => milestones.filter((m) => m.sites.some((s) => s.id === siteId) && !m.actualDate && !INACTIVE.has(m.state ?? "") && current(m))
    .sort((a, b) => (current(a)! < current(b)! ? -1 : 1))[0];
  const last = (siteId: string) => milestones.filter((m) => m.sites.some((s) => s.id === siteId) && m.actualDate).sort((a, b) => (a.actualDate! < b.actualDate! ? 1 : -1))[0];
  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">과제 마일스톤 <span className="font-normal text-muted-foreground">기준일 {today}</span></h2>
        {!study.length ? <EmptyState title="과제 수준 마일스톤이 없습니다.">계획서나 일정 문서를 대화에 주고 마일스톤을 요청하면 Mira가 제안하고, 승인하면 여기에 나타납니다.</EmptyState> : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground"><tr><th className="py-1 font-normal">마일스톤</th><th className="font-normal">최초 계획</th><th className="font-normal">변경 계획</th><th className="font-normal">실제</th><th className="font-normal">차이</th><th className="font-normal">상태</th></tr></thead>
            <tbody className="divide-y">{study.map((m) => (
              <tr key={m.id} className="align-top"><td className="py-1">{m.title}</td><td>{m.plannedDate ?? "—"}</td><td>{m.revisedPlannedDate ?? "—"}</td><td>{m.actualDate ?? "—"}</td>
                <td><Variance m={m} /></td><td>{m.state ? <StatusBadge value={{ label: STATE_LABEL[m.state] ?? m.state, tone: stateTone(m.state) }} /> : null}</td></tr>
            ))}</tbody>
          </table>
        )}
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">기관별 현황</h2>
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground"><tr><th className="py-1 font-normal">기관</th><th className="font-normal">열린 이슈</th><th className="font-normal">열린 조치 (기한 지남)</th><th className="font-normal">다음 마일스톤</th><th className="font-normal">최근 완료</th><th /></tr></thead>
          <tbody className="divide-y">
            {sites.map((s) => {
              const i = count(s.id, "issue"), a = count(s.id, "action"), ms = count(s.id, "milestone"), n = next(s.id), l = last(s.id);
              return (
                <tr key={s.id} className="align-top">
                  <td className="py-1 font-medium">{s.label}</td>
                  <td>{i?.open ?? 0}</td>
                  <td>{a?.open ?? 0}{a?.overdue ? <span className="text-status-warning"> ({a.overdue})</span> : null}</td>
                  <td>{n ? <><span>{n.title}</span> <MilestoneDates m={n} today={today} /></> : <span className="text-muted-foreground">—</span>}{ms?.overdue ? <span className="ml-1 text-xs text-status-warning">지연 {ms.overdue}</span> : null}</td>
                  <td>{l ? <span className="text-xs">{l.title} · {l.actualDate}</span> : <span className="text-muted-foreground">—</span>}</td>
                  <td><Button size="xs" variant="ghost" onClick={() => onSite(s.id)}>기관 타임라인</Button></td>
                </tr>
              );
            })}
            {count(null, "issue") || count(null, "action") ? <tr><td className="py-1 text-muted-foreground">과제 전체(특정 기관 없음)</td><td>{count(null, "issue")?.open ?? 0}</td>
              <td>{count(null, "action")?.open ?? 0}{count(null, "action")?.overdue ? <span className="text-status-warning"> ({count(null, "action")!.overdue})</span> : null}</td><td /><td /><td /></tr> : null}
          </tbody>
        </table>
        <p className="text-xs text-muted-foreground">기한 지남: 원문에서 확인된 날짜(기한 날짜)가 지난 열린 조치만 셉니다. “다음 방문 전”처럼 날짜가 정해지지 않은 기한은 세지 않습니다.</p>
      </section>
    </div>
  );
}

function Compare({ projectId }: { projectId: string }) {
  const ov = useProjectOverview(projectId);
  const [picked, setPicked] = useState<string[]>([]);
  const q = useTimelineSummary(projectId, picked);
  const sites = (ov.data?.sites ?? []).filter((s) => picked.includes(s.id));
  const ms = (q.data?.milestones ?? []).filter((m) => m.sites.length && m.level !== "study");
  const groups = [...new Set(ms.map(label))];
  return (
    <div className="space-y-3">
      <div className="flex max-h-40 flex-wrap gap-x-3 gap-y-1 overflow-auto rounded-md border p-2 text-xs">
        <span className="text-muted-foreground">비교할 기관</span>
        {(ov.data?.sites ?? []).map((s) => (
          <label key={s.id} className="flex items-center gap-1"><Checkbox checked={picked.includes(s.id)} onCheckedChange={(v) => setPicked((p) => (v === true ? [...p, s.id].slice(0, 12) : p.filter((x) => x !== s.id)))} />{s.site_number} {s.institution_name}</label>
        ))}
      </div>
      {!picked.length ? <EmptyState title="비교할 기관을 고르세요.">최대 12곳의 마일스톤(최초 계획, 변경 계획, 실제)을 나란히 봅니다.</EmptyState>
        : q.isError ? <ErrorMessage error={q.error} /> : !q.data ? <Loading /> : !groups.length ? <EmptyState title="선택한 기관의 마일스톤이 없습니다." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted-foreground"><tr><th className="py-1 font-normal">마일스톤</th>{sites.map((s) => <th key={s.id} className="font-normal">{s.site_number} {s.institution_name}</th>)}</tr></thead>
              <tbody className="divide-y">{groups.map((g) => (
                <tr key={g} className="align-top"><td className="py-1 font-medium">{g}</td>
                  {sites.map((s) => <td key={s.id} className="space-y-1 py-1">{ms.filter((m) => label(m) === g && m.sites.some((x) => x.id === s.id)).map((m) => (
                    <div key={m.id}><MilestoneDates m={m} today={q.data.today} />{m.state ? <StatusBadge className="ml-1" value={{ label: STATE_LABEL[m.state] ?? m.state, tone: stateTone(m.state) }} /> : null}</div>
                  ))}</td>)}
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
    </div>
  );
}

function Activity({ projectId, site }: { projectId: string; site: string | null }) {
  const ov = useProjectOverview(projectId);
  const initial: TimelineFilter = { siteIds: site ? [site] : [], includeStudy: !!site, types: [], states: [], order: "desc" };
  const [draft, setDraft] = useState<TimelineFilter>(initial);
  const [applied, setApplied] = useState<TimelineFilter>(initial);
  const q = useTimeline(projectId, applied);
  const set = (patch: Partial<TimelineFilter>) => setDraft((d) => ({ ...d, ...patch }));
  const entries = q.data?.pages.flatMap((p) => p.entries) ?? [];
  const byDate = entries.reduce<[string, TimelineEntry[]][]>((acc, e) => { const last = acc.at(-1); if (last && last[0] === e.date) last[1].push(e); else acc.push([e.date, [e]]); return acc; }, []);
  const sites = ov.data?.sites ?? [];
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  return (
    <div className="space-y-3">
      <form className="space-y-2 rounded-md border p-3 text-sm" onSubmit={(e) => { e.preventDefault(); setApplied(draft); }}>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="기관" className="h-8 rounded-md border bg-background px-2" value={draft.siteIds[0] ?? ""} onChange={(e) => set({ siteIds: e.target.value ? [e.target.value] : [], includeStudy: !!e.target.value })}>
            <option value="">프로젝트 전체</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.site_number} {s.institution_name}</option>)}
          </select>
          {draft.siteIds.length ? <label className="flex items-center gap-1 text-xs"><Checkbox checked={!!draft.includeStudy} onCheckedChange={(v) => set({ includeStudy: v === true })} />과제 전체 항목 포함</label> : null}
          <label className="flex items-center gap-1 text-xs">기간<Input type="date" className="h-8 w-36" value={draft.from ?? ""} onChange={(e) => set({ from: e.target.value || undefined })} /></label>
          <span className="text-xs">~</span>
          <Input type="date" aria-label="기간 끝" className="h-8 w-36" value={draft.to ?? ""} onChange={(e) => set({ to: e.target.value || undefined })} />
          <select aria-label="상태" className="h-8 rounded-md border bg-background px-2" value={draft.states[0] ?? ""} onChange={(e) => set({ states: e.target.value ? [e.target.value] : [] })}>
            {STATE_FILTERS.map((s) => <option key={s} value={s}>{s ? STATE_LABEL[s] : "모든 상태"}</option>)}
          </select>
          <label className="flex items-center gap-1 text-xs"><Checkbox checked={draft.owner === "me"} onCheckedChange={(v) => set({ owner: v === true ? "me" : undefined })} />내 담당만</label>
          <select aria-label="정렬" className="h-8 rounded-md border bg-background px-2" value={draft.order} onChange={(e) => set({ order: e.target.value as "asc" | "desc" })}>
            <option value="desc">최근 날짜부터</option><option value="asc">이른 날짜부터</option>
          </select>
          <Button size="sm" type="submit">적용</Button>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          <span className="text-muted-foreground">종류</span>
          {TYPES.map((t) => <label key={t} className="flex items-center gap-1"><Checkbox checked={draft.types.includes(t)} onCheckedChange={(v) => set({ types: v === true ? [...draft.types, t] : draft.types.filter((x) => x !== t) })} />{TYPE_LABEL[t]}</label>)}
          {draft.states.length || draft.owner ? <span className="text-muted-foreground">(상태·담당 조건은 기록에만 적용되어 문서 이력은 빠집니다)</span> : null}
        </div>
      </form>
      {q.isError ? <ErrorMessage error={q.error} /> : !q.data ? <Loading /> : !entries.length ? <EmptyState title="조건에 맞는 항목이 없습니다." /> : (
        <>
          <ol className="space-y-3">
            {byDate.map(([date, list]) => (
              <li key={date}>
                <h3 className={cn("mb-1 text-xs font-semibold", date > today && "text-primary")}>{date}{date > today ? " · 예정" : date === today ? " · 오늘" : ""}</h3>
                <ul className="divide-y rounded-md border">{list.map((e) => <Entry key={e.key} e={e} today={today} />)}</ul>
              </li>
            ))}
          </ol>
          {q.hasNextPage ? <Button size="sm" variant="outline" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>더 보기</Button> : null}
        </>
      )}
    </div>
  );
}

function Entry({ e, today }: { e: TimelineEntry; today: string }) {
  const [open, setOpen] = useState(false);
  const rec = useRecord(e.type === "record" ? e.record.id : "", open && e.type === "record");
  if (e.type === "document") {
    return (
      <li className="flex flex-wrap items-baseline gap-x-3 px-3 py-2 text-sm">
        <FileText aria-hidden className="size-4 self-center text-muted-foreground" />
        <span className="text-xs text-muted-foreground">{e.event === "registered" ? "문서 등록" : "검토 승인"}</span>
        <span className="font-medium">{e.document.title}</span><span className="text-xs text-muted-foreground">v{e.document.seq} · {e.document.name}</span>
        <span className="text-xs text-muted-foreground">{e.document.site ?? "프로젝트 문서"} · {dateTime(e.at)}</span>
      </li>
    );
  }
  const r = e.record;
  const superseded = e.dateKind === "planned" && !!r.revisedPlannedDate;
  const late = (e.dateKind === "due" || e.dateKind === "revised" || (e.dateKind === "planned" && !superseded)) && e.date < today && !INACTIVE.has(r.state ?? "") && !r.actualDate;
  return (
    <li>
      <button type="button" className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2 text-left text-sm hover:bg-accent/50" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronRight aria-hidden className={cn("size-4 self-center text-muted-foreground transition-transform", open && "rotate-90")} />
        {r.kind === "milestone" ? <CalendarClock aria-hidden className="size-4 self-center text-muted-foreground" /> : null}
        <span className={cn("text-xs", superseded ? "text-muted-foreground line-through" : "text-muted-foreground")}>{DATE_KIND[e.dateKind] ?? e.dateKind}</span>
        <span className="text-xs">{KIND_LABEL[r.kind] ?? r.kind}</span>
        <span className="min-w-0 font-medium break-words">{r.title}</span>
        {r.state ? <StatusBadge value={{ label: STATE_LABEL[r.state] ?? r.state, tone: stateTone(r.state) }} /> : null}
        {late ? <StatusBadge value={{ label: "지연", tone: "warning" }} /> : null}
        {r.kind === "action" && e.dateKind === "due" && r.due && r.due !== e.date ? <span className="text-xs text-muted-foreground">원문 “{r.due}”</span> : null}
        <span className="text-xs text-muted-foreground">{r.sites.length ? r.sites.map((s) => s.label).join(", ") : "과제 전체"}</span>
        {r.ownerName || r.owner ? <span className="text-xs text-muted-foreground">담당 {r.ownerName ?? r.owner}{r.ownerExternal ? " (외부)" : ""}</span> : null}
      </button>
      {open ? <div className="border-t bg-muted/20 px-4 py-3">{rec.isError ? <ErrorMessage error={rec.error} /> : !rec.data ? <Loading /> : <RecordBody record={rec.data} />}</div> : null}
    </li>
  );
}
