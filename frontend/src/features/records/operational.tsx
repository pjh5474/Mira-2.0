// Issues, actions and decisions: their body, a light editor for the CRA, the change an update proposes, revision history, and the project's
// "이슈·조치" page (server-side filters and paging, like Communications). The facts stay typed (reported, verified, interpretation,
// unresolved), an action says whether a source assigned it or Mira proposed it, and closing states show the evidence that closed them.
import { useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { FilePen } from "lucide-react";
import { api, orgPath } from "@/lib/api";
import { useOrg } from "@/app/org";
import { ExportButton } from "@/components/workbook-download";
import { ChevronRight, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { dateTime } from "@/lib/presentation";
import { PageHeader } from "@/components/page";
import { EmptyState, ErrorMessage, Loading, Notice, StatusBadge, TechnicalDetail } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { useProjectOverview } from "@/features/documents/data";
import { Evidence } from "./evidence";
import { FACT_TYPES, useAssignOwner, useProjectRecords, useRecord, useRecordHistory, type Fact, type OpContent, type OpRecord, type RecordBrief, type RecordFilter } from "./data";

export const KIND_LABEL: Record<string, string> = { contact_log: "연락 기록", issue: "이슈", action: "조치", decision: "결정", milestone: "마일스톤" };
export const STATE_LABEL: Record<string, string> = { open: "열림", monitoring: "모니터링 중", resolved: "해결됨", closed: "종료", done: "완료", cancelled: "취소",
  active: "유효", superseded: "대체됨", reversed: "번복됨", planned: "예정", in_progress: "진행 중" };
const STATES: Record<string, string[]> = { issue: ["open", "monitoring", "resolved", "closed"], action: ["open", "done", "cancelled"], decision: ["active", "superseded", "reversed"],
  milestone: ["planned", "in_progress", "done", "cancelled"] };
export const MILESTONE_CATEGORY_LABEL: Record<string, string> = { contract: "계약", startup: "착수", regulatory: "규제", irb: "IRB", site_activation: "기관 개시", site_visit: "기관 방문",
  enrollment: "등록", reporting: "보고", data_management: "데이터 관리", closeout: "종료", other: "기타" };
/** A deadline: the stated wording, its calendar date when the source established one, or "날짜 미확정" when only wording exists. */
export function Due({ due, dueDate }: { due?: string | null; dueDate?: string | null }) {
  if (!due) return <span className="text-muted-foreground">미기재</span>;
  const iso = dueDate ?? (/^\d{4}-\d{2}-\d{2}$/.test(due.trim()) ? due.trim() : null);
  return <>{due}{iso ? (iso !== due ? <span className="text-muted-foreground"> ({iso})</span> : null) : <span className="text-status-warning"> · 날짜 미확정</span>}</>;
}
const CLOSED = new Set(["resolved", "closed", "done", "cancelled", "superseded", "reversed"]);
export const CATEGORY_LABEL: Record<string, string> = { deviation: "프로토콜 일탈", safety: "안전성", consent: "동의", data_quality: "데이터 품질", investigational_product: "임상시험용 의약품",
  regulatory: "규제·IRB", site_process: "기관 절차", other: "기타" };
const FACT: Record<Fact["type"], { label: string; hint: string; cls: string }> = {
  reported: { label: "전달된 내용", hint: "누군가 말하거나 적은 내용. 확인된 사실이 아닙니다.", cls: "border-l-slate-400" },
  verified: { label: "확인된 사실", hint: "명시된 기록과 대조해 확인한 내용", cls: "border-l-emerald-500" },
  interpretation: { label: "해석", hint: "작성자 또는 Mira의 해석", cls: "border-l-violet-400" },
  unresolved: { label: "미해결", hint: "아직 답이 나지 않은 점", cls: "border-l-amber-500" }
};
export const stateTone = (s: string | null | undefined) => (!s ? "neutral" : CLOSED.has(s) ? "neutral" : "info") as "neutral" | "info";

export function Brief({ x }: { x: RecordBrief }) {
  return <span className="mr-2 inline-flex items-center gap-1">{KIND_LABEL[x.kind] ?? x.kind} · {x.title}{x.state ? <StatusBadge value={{ label: STATE_LABEL[x.state] ?? x.state, tone: stateTone(x.state) }} /> : null}</span>;
}

/** The fields an operational record shows, in reading order, with "원문에 없음" for what the sources do not state. */
function fields(kind: string, c: OpContent): [string, React.ReactNode][] {
  const none = <span className="text-muted-foreground">원문에 없음</span>;
  const v = (x: string | null | undefined) => x || none;
  if (kind === "milestone") return [["수준", c.level === "study" ? "과제 전체" : "기관"], ["분류", MILESTONE_CATEGORY_LABEL[c.category ?? ""] ?? c.category], ...(c.visitType ? [["방문 유형", c.visitType] as [string, React.ReactNode]] : []),
    ["최초 계획일", v(c.plannedDate)], ["변경 계획일", c.revisedPlannedDate ? <>{c.revisedPlannedDate}{c.revisionReason ? <span className="text-muted-foreground"> · {c.revisionReason}</span> : null}</> : "—"], ["실제일", c.actualDate || "—"]];
  if (kind === "issue") return [["분류", CATEGORY_LABEL[c.category ?? ""] ?? c.category], ["대상자", c.subjects?.length ? c.subjects.join(", ") : "—"], ["발생일", v(c.occurredDate)],
    ["인지일", v(c.identifiedDate)], ["해결일", c.resolvedDate || "—"], ...(c.resolution ? [["해결 내용", c.resolution] as [string, React.ReactNode]] : [])];
  if (kind === "action") return [["배정", c.assignment === "proposed" ? <span className="text-status-warning">Mira 제안 · 합의된 조치 아님</span> : "원문상 배정"],
    ["기한", <Due due={c.due} dueDate={c.dueDate} />], ["완료일", c.completedDate || "—"]];
  return [["결정 내용", c.decision], ["결정한 사람", v(c.decidedBy)], ["결정일", v(c.decidedDate)]];
}

export function OpBody({ record, content = record.content }: { record: OpRecord; content?: OpContent }) {
  const c = content;
  const groups = FACT_TYPES.map((t) => [t, c.facts.filter((f) => f.type === t)] as const).filter(([, items]) => items.length);
  return (
    <div className="space-y-3 text-sm">
      {c.description ? <p className="whitespace-pre-wrap">{c.description}</p> : null}
      <dl className="grid gap-x-3 gap-y-1 text-xs sm:grid-cols-[7rem_1fr]">
        <dt className="text-muted-foreground">상태</dt><dd><StatusBadge value={{ label: STATE_LABEL[c.state] ?? c.state, tone: stateTone(c.state) }} />
          {c.stateEvidence.length ? <span className="ml-1 text-muted-foreground">근거<Evidence record={record} refs={c.stateEvidence} /></span> : null}
          {CLOSED.has(c.state) && c.stateEvidence.length && !c.stateEvidence.some((r) => c.facts.some((f) => f.type === "verified" && f.evidence.includes(r)))
            ? <span className="ml-1 text-xs text-status-warning">전달된 내용 근거(확인 전)</span> : null}</dd>
        {fields(record.kind, c).map(([k, val]) => <Fragment key={k} k={k} v={val} />)}
        {record.kind !== "decision" ? <><dt className="text-muted-foreground">담당</dt><dd><Owner record={record} content={c} /></dd></> : null}
        {record.tracked?.length ? <><dt className="text-muted-foreground">후속 대상</dt><dd className="space-y-0.5">{record.tracked.map((t) => (
          <p key={`${t.log.id}:${t.item}`}>연락 기록 · {t.log.title} · 항목 {t.item + 1}{t.text ? <span className="text-muted-foreground"> “{t.text.slice(0, 60)}{t.text.length > 60 ? "…" : ""}”</span> : null}
            {t.log.status !== "approved" ? <span className="text-status-warning"> · 연락 기록 승인 전</span> : null}{t.changed ? <span className="text-status-warning"> · 항목이 수정됨: 다시 연결 필요</span> : null}</p>))}</dd></> : null}
        <dt className="text-muted-foreground">관련 기관</dt>
        <dd>{record.sites?.length ? record.sites.map((x) => x.label).join(", ") : c.sites.length ? <span>{c.sites.join(", ")} <span className="text-muted-foreground">(원문 표기)</span></span> : "과제 전체(특정 기관 없음)"}</dd>
        {record.links?.issue ? <><dt className="text-muted-foreground">관련 이슈</dt><dd><Brief x={record.links.issue} /></dd></> : null}
        {record.links?.related.length ? <><dt className="text-muted-foreground">{record.kind === "issue" ? "조치·결정" : "관련 기록"}</dt><dd>{record.links.related.map((x) => <Brief key={x.id} x={x} />)}</dd></> : null}
        {record.links?.sources.length ? <><dt className="text-muted-foreground">근거 기록</dt><dd>{record.links.sources.map((x) => <Brief key={x.id} x={x} />)}</dd></> : null}
      </dl>
      {groups.map(([type, items]) => (
        <section key={type} className="space-y-1">
          <h4 className="text-xs font-semibold">{FACT[type].label} <span className="font-normal text-muted-foreground">{FACT[type].hint}</span></h4>
          <ul className="space-y-1">
            {items.map((f, n) => (
              <li key={n} className={cn("border-l-2 pl-2", FACT[type].cls)}>
                <span className="whitespace-pre-wrap">{f.text}</span>
                {f.reportedBy ? <span className="text-xs text-muted-foreground"> — {f.reportedBy}</span> : null}
                {f.occurredDate ? <span className="text-xs text-muted-foreground"> · 발생일 {f.occurredDate}</span> : null}
                {f.verifiedAgainst ? <span className="text-xs text-muted-foreground"> (대조: {f.verifiedAgainst})</span> : null}
                <Evidence record={record} refs={f.evidence} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {c.limitations ? <p className="text-xs text-muted-foreground">한계: {c.limitations}</p> : null}
    </div>
  );
}
/**
 * The owner in one of four visible states: a linked project member, a confirmed external person, stated in the source but not linked, or
 * unassigned. On an approved record a CRA with approval rights links or changes it (a new revision; the stated wording stays).
 */
function Owner({ record, content }: { record: OpRecord; content: OpContent }) {
  const ov = useProjectOverview(record.projectId);
  const assign = useAssignOwner(record.projectId);
  const [edit, setEdit] = useState(false);
  const stated = content.owner ? <span>{content.owner} <span className="text-muted-foreground">(원문 표기)</span></span> : null;
  const state = content.ownerMember ? <span><span className="font-medium">{record.ownerName ?? "구성원"}</span> <span className="text-muted-foreground">· 구성원 연결</span>{content.owner ? <span className="text-muted-foreground"> · 원문 “{content.owner}”</span> : null}</span>
    : content.ownerExternal ? <span>{content.owner ?? "외부 담당자"} <span className="text-muted-foreground">· 외부 담당자(Mira 사용자 아님)</span></span>
    : stated ? <span>{stated} <span className="text-status-warning">· 구성원 연결 없음</span></span>
    : <span className="text-muted-foreground">{record.kind === "action" && content.assignment === "proposed" ? "미지정 (Mira 제안 조치)" : "미지정"}</span>;
  const can = record.status === "approved" && !!ov.data?.me.actions.includes("record.approve") && !(record.kind === "action" && content.assignment === "proposed");
  if (!edit) return <>{state}{can ? <Button size="xs" variant="ghost" className="ml-1" onClick={() => setEdit(true)}>담당자 연결</Button> : null}</>;
  const choose = (v: string) => assign.mutate({ id: record.id, revision: record.revision, member: v.startsWith("u-") ? v : null, external: v === "external" }, { onSuccess: () => setEdit(false) });
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <select aria-label="담당자" className="rounded-md border bg-background px-1 py-0.5" disabled={assign.isPending}
        value={content.ownerMember ?? (content.ownerExternal ? "external" : "")} onChange={(e) => choose(e.target.value)}>
        <option value="">연결 없음{content.owner ? ` (원문 “${content.owner}” 유지)` : ""}</option>
        <option value="external">외부 담당자(Mira 사용자 아님)</option>
        {(ov.data?.team ?? []).map((m) => <option key={m.user_id} value={m.user_id}>{m.name ?? m.email}</option>)}
      </select>
      <Button size="xs" variant="ghost" onClick={() => setEdit(false)}>닫기</Button>
      <span className="text-muted-foreground">이름이 비슷해도 자동으로 연결하지 않습니다. 이전 담당은 개정 이력에 남습니다.</span>
      {assign.isError ? <ErrorMessage error={assign.error} /> : null}
    </span>
  );
}
function Fragment({ k, v }: { k: string; v: React.ReactNode }) {
  return <><dt className="text-muted-foreground">{k}</dt><dd className="whitespace-pre-wrap">{v}</dd></>;
}

/** The CRA's corrections before approval: title, description, state and the stated fields; facts' text and type. Evidence cannot be added here. */
export function OpEditor({ kind, value, onChange }: { kind: string; value: OpContent; onChange: (v: OpContent) => void }) {
  const set = (patch: Partial<OpContent>) => onChange({ ...value, ...patch });
  const text = (label: string, key: keyof OpContent, w = "") => (
    <label className={cn("space-y-0.5 text-xs", w)}>{label}<Input disabled={kind === "action" && value.assignment === "proposed" && (key === "owner" || key === "due")}
      value={(value[key] as string | null | undefined) ?? ""} onChange={(e) => set({ [key]: e.target.value || null } as Partial<OpContent>)} /></label>
  );
  return (
    <div className="space-y-2 text-sm">
      <label className="block space-y-0.5 text-xs">제목<Input value={value.title} onChange={(e) => set({ title: e.target.value })} /></label>
      {kind === "decision" ? <label className="block space-y-0.5 text-xs">결정 내용<Textarea rows={2} value={value.decision ?? ""} onChange={(e) => set({ decision: e.target.value })} /></label>
        : <label className="block space-y-0.5 text-xs">설명<Textarea rows={2} value={value.description ?? ""} onChange={(e) => set({ description: e.target.value })} /></label>}
      <div className="grid gap-2 sm:grid-cols-4">
        <label className="space-y-0.5 text-xs">상태
          <select className="block w-full rounded-md border bg-background px-2 py-1" value={value.state} onChange={(e) => set({ state: e.target.value })}>
            {STATES[kind]?.map((s) => <option key={s} value={s}>{STATE_LABEL[s]}</option>)}
          </select>
        </label>
        {kind === "issue" ? <>{text("발생일", "occurredDate")}{text("인지일", "identifiedDate")}{text("해결일", "resolvedDate")}</> : null}
        {kind === "action" ? <>
          <label className="space-y-0.5 text-xs">배정
            <select className="block w-full rounded-md border bg-background px-2 py-1" value={value.assignment} onChange={(e) => set(e.target.value === "proposed" ? { assignment: "proposed", owner: null, due: null, dueDate: null } : { assignment: "assigned" })}>
              <option value="assigned">원문상 배정</option><option value="proposed">Mira 제안</option>
            </select>
          </label>
          {text("담당(원문)", "owner")}{text("기한(원문)", "due")}{text("기한 날짜(YYYY-MM-DD)", "dueDate")}{text("완료일", "completedDate")}
        </> : null}
        {kind === "milestone" ? <>{text("최초 계획일", "plannedDate")}{text("변경 계획일", "revisedPlannedDate")}{text("실제일", "actualDate")}{text("담당(원문)", "owner")}</> : null}
        {kind === "issue" ? text("담당(원문)", "owner") : null}
        {kind === "decision" ? <>{text("결정한 사람", "decidedBy")}{text("결정일", "decidedDate")}</> : null}
      </div>
      {CLOSED.has(value.state) && !value.stateEvidence.length ? <p className="text-xs text-status-warning">종료 상태는 근거가 필요합니다. 근거가 있는 제안을 Mira에게 다시 요청하세요.</p> : null}
      <ul className="space-y-2">
        {value.facts.map((f, n) => (
          <li key={n} className="space-y-1 rounded-md border p-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select className="rounded-md border bg-background px-1 py-0.5" value={f.type} onChange={(e) => set({ facts: value.facts.map((x, k) => (k === n ? { ...x, type: e.target.value as Fact["type"] } : x)) })}>
                {FACT_TYPES.map((t) => <option key={t} value={t}>{FACT[t].label}</option>)}
              </select>
              <span className="text-muted-foreground">근거 {f.evidence.length}개</span>
              <Button size="xs" variant="ghost" className="ml-auto" disabled={value.facts.length < 2} onClick={() => set({ facts: value.facts.filter((_, k) => k !== n) })}>항목 삭제</Button>
            </div>
            <Textarea rows={2} value={f.text} onChange={(e) => set({ facts: value.facts.map((x, k) => (k === n ? { ...x, text: e.target.value } : x)) })} />
          </li>
        ))}
      </ul>
    </div>
  );
}

const DIFF_FIELDS: [keyof OpContent, string][] = [["title", "제목"], ["state", "상태"], ["description", "설명"], ["decision", "결정 내용"], ["assignment", "배정"], ["owner", "담당"],
  ["due", "기한"], ["dueDate", "기한 날짜"], ["plannedDate", "최초 계획일"], ["revisedPlannedDate", "변경 계획일"], ["revisionReason", "변경 사유"], ["actualDate", "실제일"], ["completedDate", "완료일"], ["resolvedDate", "해결일"], ["resolution", "해결 내용"], ["identifiedDate", "인지일"], ["occurredDate", "발생일"], ["decidedDate", "결정일"]];
const show = (k: keyof OpContent, v: unknown) => (v == null || v === "" ? "—" : k === "state" ? STATE_LABEL[String(v)] ?? String(v) : k === "assignment" ? (v === "proposed" ? "Mira 제안" : "원문상 배정") : String(v));

/** An update proposal: what changes against the current revision, and why. */
export function UpdateChange({ record }: { record: OpRecord }) {
  const before = record.target?.content;
  if (!before) return <Notice tone="warning" title="수정 대상 기록을 볼 수 없습니다">기존 기록에 접근할 수 없어 변경 내용을 비교할 수 없습니다.</Notice>;
  const changed = DIFF_FIELDS.filter(([k]) => JSON.stringify(before[k] ?? null) !== JSON.stringify(record.content[k] ?? null));
  const facts = record.content.facts.length - before.facts.length;
  return (
    <section className="space-y-1 rounded-md border border-primary/30 bg-primary/5 p-2 text-xs">
      <h4 className="font-semibold">기존 {KIND_LABEL[record.kind]} 수정 제안 · 개정 {record.target?.revision} → {(record.target?.revision ?? 0) + 1}</h4>
      {record.change ? <p>변경 이유: {record.change}</p> : null}
      {changed.length ? (
        <table className="w-full text-left"><tbody>
          {changed.map(([k, label]) => <tr key={k} className="align-top"><th className="w-24 py-0.5 font-normal text-muted-foreground">{label}</th>
            <td className="py-0.5 line-through decoration-muted-foreground/60">{show(k, before[k])}</td><td className="py-0.5 font-medium">{show(k, record.content[k])}</td></tr>)}
        </tbody></table>
      ) : <p className="text-muted-foreground">주요 항목 변경 없음</p>}
      <p className="text-muted-foreground">근거 항목 {before.facts.length}개 → {record.content.facts.length}개{facts > 0 ? ` (${facts}개 추가)` : ""}. 승인하면 이전 개정은 이력에 남습니다. 열람 범위는 기존 기록({record.target?.site ?? "프로젝트 전체"})을 유지합니다.</p>
    </section>
  );
}

export function SimilarNotice({ record }: { record: OpRecord }) {
  if (!record.similar?.length) return null;
  return (
    <Notice tone="warning" title="비슷한 기존 기록이 있습니다">
      <p>같은 일이라면 새로 승인하지 말고 반려한 뒤 Mira에게 기존 기록의 수정을 요청하세요.</p>
      <ul className="mt-1 list-disc pl-4">{record.similar.map((s) => <li key={s.id}>{s.title}{s.state ? ` · ${STATE_LABEL[s.state] ?? s.state}` : ""}{s.date ? ` · ${s.date}` : ""}</li>)}</ul>
    </Notice>
  );
}

/** The fields whose history matters per kind (schedule revisions, deadline changes, reassignment), shown on each revision. */
function revisionFacts(kind: string, c: OpContent) {
  const parts = kind === "milestone" ? [`계획 ${c.plannedDate ?? "—"}`, c.revisedPlannedDate ? `변경 ${c.revisedPlannedDate}` : "", c.actualDate ? `실제 ${c.actualDate}` : ""]
    : kind === "action" ? [`기한 ${c.due ?? "미기재"}${c.dueDate && c.dueDate !== c.due ? ` (${c.dueDate})` : ""}`, c.completedDate ? `완료 ${c.completedDate}` : ""]
    : kind === "issue" ? [c.resolvedDate ? `해결 ${c.resolvedDate}` : ""] : [];
  if (kind !== "decision") parts.push(`담당 ${c.owner ?? "미기재"}${c.ownerMember ? " · 구성원 연결" : c.ownerExternal ? " · 외부" : ""}`);
  const t = parts.filter(Boolean).join(" · ");
  return t ? ` · ${t}` : "";
}
export function History({ record }: { record: OpRecord }) {
  const [open, setOpen] = useState(false);
  const q = useRecordHistory(record.id, open);
  if (record.revision < 2) return null;
  return (
    <details className="text-xs" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer text-muted-foreground">개정 이력 {record.revision}건</summary>
      {q.isError ? <ErrorMessage error={q.error} /> : !q.data ? <Loading /> : (
        <ol className="mt-1 space-y-0.5">
          {q.data.map((r) => { const c = r.content as OpContent; return <li key={r.revision}>개정 {r.revision} · {dateTime(r.decidedAt)} · {r.decidedBy ?? "CRA"} 승인 · 상태 {STATE_LABEL[c.state] ?? c.state}{revisionFacts(record.kind, c)}{r.change ? ` · ${r.change}` : ""}</li>; })}
        </ol>
      )}
    </details>
  );
}

/** 이슈·조치: the project's issues, actions and decisions, project-wide or per site; filters and paging run on the server. */
/**
 * Documents started from the record itself (contextual document generation): an issue opens a Protocol Deviation Report conversation with
 * its facts, sources and site carried over. Mira drafts through document production; nothing is submitted to the IRB.
 */
function RecordDocuments({ record, projectId }: { record: OpRecord; projectId: string }) {
  const { orgId } = useOrg();
  const navigate = useNavigate();
  // One request identity per visit to this issue: a double click or a retry opens the same conversation; coming back later starts a new report.
  const requestKey = useRef(crypto.randomUUID());
  const m = useMutation({ mutationFn: (purpose: string) => api<{ conversationId: string }>(orgPath(orgId, `records/${encodeURIComponent(record.id)}/document`), { method: "POST", json: { purpose, requestKey: requestKey.current } }),
    onSuccess: (r) => navigate(`/p/${projectId}/conversations/${r.conversationId}`) });
  if (record.kind !== "issue") return null;
  const deviation = record.content.category === "deviation" || record.content.reviewFlag === "deviation";
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <Button size="sm" variant={deviation ? "default" : "outline"} disabled={m.isPending} onClick={() => m.mutate("deviation_report")}><FilePen />일탈 보고서 초안</Button>
      <span className="text-muted-foreground">이 이슈의 내용·근거·기관으로 Mira와 대화를 시작합니다. 기관 양식과 IRB 보고 요건을 찾아 초안을 만들며, IRB에 제출하지는 않습니다.</span>
      {m.isError ? <ErrorMessage error={m.error} /> : null}
    </div>
  );
}

export function IssuesPage() {
  const { projectId = "" } = useParams();
  const ov = useProjectOverview(projectId);
  const [params, setParams] = useSearchParams();
  const linked = params.get("record");
  const pinned = useRecord(linked ?? "", !!linked);
  const [kind, setKind] = useState<"issue" | "action" | "decision" | "milestone">(() => (["issue", "action", "decision", "milestone"] as const).find((k) => k === params.get("kind")) ?? "issue");
  const [draft, setDraft] = useState<RecordFilter>({ siteIds: [], methods: [], status: "approved", open: true });
  const [applied, setApplied] = useState<RecordFilter>(draft);
  const q = useProjectRecords(projectId, { ...applied, kinds: [kind] });
  const [openId, setOpenId] = useState<string | null>(null);
  const records = (q.data?.pages.flatMap((p) => p.records) ?? []) as OpRecord[];
  const set = (patch: Partial<RecordFilter>) => setDraft((d) => ({ ...d, ...patch }));
  const sites = ov.data?.sites ?? [];
  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: ov.data?.project.name ?? "프로젝트", to: `/p/${projectId}/overview` }, { label: "이슈·조치" }]} title="이슈·조치"
        meta={<span>이슈, 조치, 결정 · 내가 볼 수 있는 범위만 표시</span>}
        actions={<ExportButton projectId={projectId} sheet={(({ issue: "issues", action: "actions", decision: "decisions", milestone: "milestones" }) as const)[kind]} scope={{ siteIds: applied.siteIds, from: applied.from, to: applied.to }} />} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-4 md:px-6">
          {linked ? (
            <section className="space-y-2 rounded-md border border-primary/40 p-3" aria-label="연결된 기록">
              {pinned.isError ? <ErrorMessage error={pinned.error} /> : !pinned.data ? <Loading /> : (
                <>
                  <div className="flex flex-wrap items-baseline gap-2">
                    <StatusBadge value={{ label: STATE_LABEL[(pinned.data as OpRecord).content.state] ?? (pinned.data as OpRecord).content.state, tone: stateTone((pinned.data as OpRecord).content.state) }} />
                    <span className="font-medium">{(pinned.data as OpRecord).content.title}</span>
                    <Button size="xs" variant="ghost" className="ml-auto" onClick={() => setParams({})}>닫기</Button>
                  </div>
                  <OpBody record={pinned.data as OpRecord} />
                  <RecordDocuments record={pinned.data as OpRecord} projectId={projectId} />
                  <History record={pinned.data as OpRecord} />
                </>
              )}
            </section>
          ) : null}
          <div role="tablist" className="flex gap-1">
            {(["issue", "action", "decision", "milestone"] as const).map((k) => (
              <Button key={k} role="tab" aria-selected={kind === k} size="sm" variant={kind === k ? "default" : "outline"} onClick={() => { setKind(k); setOpenId(null); }}>{KIND_LABEL[k]}</Button>
            ))}
          </div>
          <form className="space-y-2 rounded-md border p-3 text-sm" onSubmit={(e) => { e.preventDefault(); setApplied(draft); setOpenId(null); }}>
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="상태" className="h-8 rounded-md border bg-background px-2" value={draft.status === "approved" ? (draft.open ? "open" : "all") : draft.status}
                onChange={(e) => set(e.target.value === "open" ? { status: "approved", open: true } : e.target.value === "all" ? { status: "approved", open: false } : { status: e.target.value as RecordFilter["status"], open: false })}>
                <option value="open">진행 중</option><option value="all">전체(종료 포함)</option><option value="proposed">내 승인 대기 제안</option><option value="rejected">내가 반려한 제안</option>
              </select>
              {kind === "action" ? <label className="flex items-center gap-1 text-xs">기한<Input type="date" className="h-8 w-36" value={draft.dueBefore ?? ""} onChange={(e) => set({ dueBefore: e.target.value || undefined })} />까지</label> : null}
              {kind !== "decision" ? <label className="flex items-center gap-1 text-xs"><Checkbox checked={draft.owner === "me"} onCheckedChange={(v) => set({ owner: v === true ? "me" : undefined })} />내 담당만</label> : null}
              <Input className="h-8 w-56" placeholder="제목, 대상자, 담당…" value={draft.query ?? ""} onChange={(e) => set({ query: e.target.value })} />
              <Button size="sm" type="submit"><Search />찾기</Button>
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
          {q.isError ? <ErrorMessage error={q.error} /> : !q.data ? <Loading /> : !records.length
            ? <EmptyState title={`조건에 맞는 ${KIND_LABEL[kind]}이(가) 없습니다.`}>대화에서 연락 기록이나 문서를 바탕으로 이슈·조치·결정을 요청하면 Mira가 제안하고, 승인하면 여기에 나타납니다.</EmptyState> : (
            <>
              <ul className="divide-y rounded-md border">
                {records.map((r) => (
                  <li key={r.id}>
                    <button type="button" className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2 text-left hover:bg-accent/50" aria-expanded={openId === r.id} onClick={() => setOpenId(openId === r.id ? null : r.id)}>
                      <ChevronRight aria-hidden className={cn("size-4 self-center text-muted-foreground transition-transform", openId === r.id && "rotate-90")} />
                      <StatusBadge value={{ label: STATE_LABEL[r.content.state] ?? r.content.state, tone: stateTone(r.content.state) }} />
                      <span className="min-w-0 font-medium break-words">{r.content.title}</span>
                      {kind === "issue" && r.content.category ? <span className="text-xs">{CATEGORY_LABEL[r.content.category]}</span> : null}
                      {kind === "action" ? <span className="text-xs text-muted-foreground">{r.content.assignment === "proposed" ? "Mira 제안" : `담당 ${r.ownerName ?? r.content.owner ?? "미기재"}`} · 기한 <Due due={r.content.due} dueDate={r.content.dueDate} /></span> : null}
                      {kind === "milestone" ? <span className="text-xs text-muted-foreground">{MILESTONE_CATEGORY_LABEL[r.content.category ?? ""] ?? ""}{r.content.visitType ? ` ${r.content.visitType}` : ""} · 계획 {r.content.plannedDate ?? "—"}{r.content.revisedPlannedDate ? ` → ${r.content.revisedPlannedDate}` : ""}{r.content.actualDate ? ` · 실제 ${r.content.actualDate}` : ""}</span> : null}
                      {kind === "decision" && r.content.decidedDate ? <span className="text-xs text-muted-foreground">{r.content.decidedDate}</span> : null}
                      <span className="text-xs text-muted-foreground">{r.sites.length ? r.sites.map((x) => x.label).join(", ") : "과제 전체"}</span>
                      {r.content.reviewFlag ? <StatusBadge value={{ label: "검토 표시", tone: "warning" }} /> : null}
                      {r.revision > 1 ? <span className="text-xs text-muted-foreground">개정 {r.revision}</span> : null}
                    </button>
                    {openId === r.id ? (
                      <div className="space-y-2 border-t bg-muted/20 px-4 py-3">
                        <OpBody record={r} />
                        {r.status === "approved" ? <RecordDocuments record={r} projectId={projectId} /> : null}
                        <History record={r} />
                        <p className="text-xs text-muted-foreground">{r.status === "approved" ? `${r.approvedBy} 승인 · ${dateTime(r.decidedAt)} · 열람 범위 ${r.site ?? "프로젝트 전체"}` : `제안 ${dateTime(r.proposedAt)}`}{r.blinded ? " · 눈가림" : ""}</p>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
              {q.hasNextPage ? <Button size="sm" variant="outline" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>더 보기</Button> : null}
            </>
          )}
          <TechnicalDetail summary="이 화면에 대해"><p>대화에서 제안되고 CRA가 승인한 이슈·조치·결정입니다. 수정은 Mira가 제안하고 CRA가 승인하며, 이전 내용은 개정 이력에 남습니다. 기관 배정과 눈가림 권한에 따라 볼 수 있는 기록만 서버에서 골라 50건씩 가져옵니다.</p></TechnicalDetail>
        </div>
      </div>
    </div>
  );
}
