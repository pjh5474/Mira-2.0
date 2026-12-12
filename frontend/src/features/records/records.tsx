// Contact Log records: the proposal card in the conversation (the CRA approves, edits or rejects; source visibility is shown before
// approval) and the project's Communications section (approved records the reader may see). Item types stay visibly distinct: reported,
// verified, interpretation, decision, unresolved, action. Approval does not make a reported statement true.
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { ExportButton } from "@/components/workbook-download";
import { ChevronRight, ListChecks, Lock, MessageSquareText, Phone, Search } from "lucide-react";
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
import { RecordingsPanel } from "./recordings";
import { CONTACT_CATEGORIES, ITEM_TYPES, METHODS, useConversationRecords, useDecideRecord, useProjectRecords,
  type ContactLogContent, type ContactLogRecord, type OpContent, type OperationalRecord, type OpRecord, type OwnerChoice, type RecordFilter, type RecordItem } from "./data";
import { Brief, Due, History, KIND_LABEL, OpBody, OpEditor, SimilarNotice, STATE_LABEL, UpdateChange } from "./operational";

export const METHOD_LABEL: Record<string, string> = { phone: "전화", email: "이메일", meeting: "회의", site_visit: "기관 방문", remote_visit: "원격 방문", message: "메시지", other: "기타", unknown: "방법 미기재" };
const ITEM: Record<RecordItem["type"], { label: string; hint: string; cls: string }> = {
  reported: { label: "전달된 내용", hint: "누군가 말하거나 적은 내용. 확인된 사실이 아닙니다.", cls: "border-l-slate-400" },
  verified: { label: "확인된 사실", hint: "명시된 기록과 대조해 확인한 내용", cls: "border-l-emerald-500" },
  interpretation: { label: "해석", hint: "작성자 또는 Mira의 해석", cls: "border-l-violet-400" },
  decision: { label: "합의·결정", hint: "당사자가 합의하거나 결정한 내용", cls: "border-l-sky-500" },
  unresolved: { label: "미해결", hint: "답이 나지 않은 질문이나 문제", cls: "border-l-amber-500" },
  action: { label: "후속 조치", hint: "담당자와 기한(기재된 경우)", cls: "border-l-rose-500" }
};
export const CATEGORY: Record<string, string> = { irb: "IRB", contract: "계약", site_visit: "기관 방문", enrollment: "등록", edc_query: "EDC·쿼리", safety: "안전성", protocol_training: "계획서·교육",
  payment: "연구비", cra_change: "CRA 변경", documents: "문서 송수신", investigational_product: "임상시험용 의약품", other: "기타" };
const DIRECTION: Record<string, string> = { outgoing: "발신(우리가 연락)", incoming: "수신(상대가 연락)", both: "양방향" };
const FLAG: Record<string, string> = { safety: "안전성 검토", deviation: "일탈 검토", consent: "동의 검토", privacy: "개인정보 검토", other: "검토 필요" };
const VISIBILITY: Record<string, string> = { personal: "나만 열람(이 대화의 작업 업로드)", project: "프로젝트 구성원", site: "기관 배정 구성원", company: "회사 지식" };

export function RecordBody({ record }: { record: OperationalRecord }) {
  return record.kind === "contact_log" ? <ContactLogBody record={record} /> : <><OpBody record={record} /><History record={record} /></>;
}

function ContactLogBody({ record }: { record: ContactLogRecord }) {
  const c = record.content;
  // Items keep their position in the approved log (the index item links use); the tracked records show their CURRENT state.
  const groups = ITEM_TYPES.map((t) => [t, c.items.map((i, idx) => ({ ...i, idx })).filter((i) => i.type === t)] as const).filter(([, items]) => items.length);
  const tracked = new Map((record.links?.items ?? []).map((x) => [x.item, x.records]));
  return (
    <div className="space-y-3 text-sm">
      <dl className="grid gap-x-3 gap-y-1 text-xs sm:grid-cols-[7rem_1fr]">
        <dt className="text-muted-foreground">연락 방법</dt><dd>{METHOD_LABEL[c.method] ?? c.method}{c.direction ? <span className="text-muted-foreground"> · {DIRECTION[c.direction]}</span> : null}</dd>
        {c.categories?.length ? <><dt className="text-muted-foreground">분류</dt><dd>{c.categories.map((x) => CATEGORY[x] ?? x).join(", ")}</dd></> : null}
        {c.responsibleCra ? <><dt className="text-muted-foreground">담당 CRA(당시)</dt><dd>{c.responsibleCra}</dd></> : null}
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
                {type === "action" ? <span className="text-xs text-muted-foreground"> · {i.assignment === "proposed" ? "Mira 제안 (합의된 조치 아님)" : i.assignment === "assigned" ? "원문상 배정" : "배정 여부 미지정"} · 담당 {i.owner || "미기재"} · 기한 <Due due={i.due} dueDate={i.dueDate} />
                  {i.followsUp != null && c.items[i.followsUp] ? <> · 후속 대상: “{c.items[i.followsUp].text.slice(0, 40)}{c.items[i.followsUp].text.length > 40 ? "…" : ""}”</> : null}</span> : null}
                {i.reviewFlag ? <StatusBadge className="ml-1" value={{ label: FLAG[i.reviewFlag] ?? "검토 필요", tone: "warning" }} /> : null}
                <Evidence record={record} refs={i.evidence} />
                {tracked.get(i.idx)?.length ? <span className="block text-xs"><span className="text-muted-foreground">추적 기록(현재 상태): </span>{tracked.get(i.idx)!.map((x) => <Brief key={x.id} x={x} />)}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {c.limitations ? <p className="text-xs text-muted-foreground">한계: {c.limitations}</p> : null}
      {record.status === "approved" ? <p className="text-xs text-muted-foreground">이 연락에서 기록된 후속 조치 {c.items.filter((i) => i.type === "action").length}건 · 미해결 {c.items.filter((i) => i.type === "unresolved").length}건
        (연락 당시 기록, 바뀌지 않음) · 현재 열린 추적 기록 {record.links?.openLinked ?? 0}건</p> : null}
      {record.links?.related.length ? <p className="text-xs"><span className="text-muted-foreground">이 기록에서 이어진 이슈·조치·결정: </span>{record.links.related.map((x) => <Brief key={x.id} x={x} />)}</p> : null}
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
        <label className="space-y-0.5 text-xs">방향
          <select className="block w-full rounded-md border bg-background px-2 py-1" value={value.direction ?? ""} onChange={(e) => set({ direction: (e.target.value || null) as ContactLogContent["direction"] })}>
            <option value="">미기재</option>{Object.entries(DIRECTION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="space-y-0.5 text-xs">담당 CRA(당시, 원문)<Input value={value.responsibleCra ?? ""} onChange={(e) => set({ responsibleCra: e.target.value || null })} /></label>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs"><span className="text-muted-foreground">분류</span>
        {CONTACT_CATEGORIES.map((k) => <label key={k} className="flex items-center gap-1"><Checkbox checked={(value.categories ?? []).includes(k)}
          onCheckedChange={(v) => set({ categories: v === true ? [...(value.categories ?? []), k] : (value.categories ?? []).filter((x) => x !== k) })} />{CATEGORY[k]}</label>)}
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
  const [editing, setEditing] = useState<ContactLogContent | OpContent | null>(null);
  const update = record.kind !== "contact_log" && !!record.targetId;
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
  const op = record.kind !== "contact_log" ? record : null;
  // The CRA's link choices: undefined keeps the proposal's, null / [] removes, a value replaces (the server checks each).
  const [issue, setIssue] = useState<string | null | undefined>(undefined);
  const [tracks, setTracks] = useState<{ record: string; item: number }[] | undefined>(undefined);
  const [owner, setOwner] = useState<OwnerChoice | undefined>(undefined);
  const approve = () => decide.mutate({ id: record.id, action: "approve", ...(editing ? { content: editing } : {}),
    ...(!update && (needsChoice || site) ? { scope: site ? "site" : "project", ...(site ? { siteId: site } : {}) } : {}), siteIds: linked, acknowledgePrivateSources: ack,
    ...(issue !== undefined ? { issue } : {}), ...(tracks !== undefined ? { tracks } : {}), ...(owner ? { owner } : {}) });
  return (
    <div className="space-y-3">
      {record.kind !== "contact_log" ? <SimilarNotice record={record} /> : null}
      {record.kind !== "contact_log" && update ? <UpdateChange record={record} /> : null}
      {editing ? (record.kind === "contact_log" ? <Editor value={editing as ContactLogContent} onChange={setEditing} /> : <OpEditor kind={record.kind} value={editing as OpContent} onChange={setEditing} />)
        : <RecordBody record={record} />}
      <section className="space-y-1 rounded-md border bg-muted/30 p-2 text-xs">
        <h4 className="font-semibold">{update ? "승인하면 공유 기록의 새 개정이 됩니다" : "승인하면 프로젝트 공유 기록이 됩니다"}</h4>
        <p className="text-muted-foreground">승인된 기록은 아래 범위의 구성원이 보고, Mira가 이 프로젝트의 다른 대화에서도 찾아 사용합니다. 대화 내용 자체는 공유되지 않습니다.</p>
        <ul className="space-y-0.5">
          {record.sources.map((s) => (
            <li key={s.recordId ?? s.versionId} className="flex flex-wrap items-center gap-1">
              {s.visibility === "personal" ? <Lock aria-hidden className="size-3 text-status-warning" /> : null}
              <span className="font-medium">{s.recordId ? "승인된 기록: " : ""}{s.name}</span>
              <span className="text-muted-foreground">· 근거 열람: {VISIBILITY[s.visibility]}{s.site ? ` (${s.site})` : ""}{s.blinded ? " · 눈가림" : ""}</span>
            </li>
          ))}
        </ul>
        <fieldset className="space-y-0.5">
          <legend>관련 기관 <span className="text-muted-foreground">(이 기록이 다루는 기관. 열람 범위는 바꾸지 않습니다)</span></legend>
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
        {update ? <p>열람 범위: 기존 기록과 같음 ({record.target?.site ?? "프로젝트 전체"})</p> : <label className="flex flex-wrap items-center gap-2">열람 범위
          <select className="rounded-md border bg-background px-1 py-0.5" value={site} onChange={(e) => setSite(e.target.value)}>
            {suggested?.scope !== "site" ? <option value="">프로젝트 전체</option> : null}
            {(ov.data?.sites ?? []).filter((s) => suggested?.scope !== "site" || s.id === suggested.siteId).map((s) => <option key={s.id} value={s.id}>{s.site_number} {s.institution_name}</option>)}
          </select>
          {suggested?.scope === "site" ? <span className="text-muted-foreground">근거가 기관 자료라 이 기관으로 제한됩니다(인용 항목을 지워도 범위는 넓어지지 않습니다).</span> : null}
        </label>}
        {op ? <LinkChoices record={op} projectId={projectId} issue={issue} setIssue={setIssue} tracks={tracks} setTracks={setTracks} owner={owner} setOwner={setOwner} /> : null}
        {personal.length ? (
          <Notice tone="warning" title="다른 구성원은 근거를 열 수 없습니다">
            <p>{personal.map((s) => s.name).join(", ")}은(는) 이 대화의 작업 업로드라 나만 열 수 있습니다. 자동으로 공유되지 않습니다. 근거까지 공유하려면 문서 화면에서 프로젝트 또는 기관 문서로 등록한 뒤 다시 기록을 요청하세요.</p>
            <label className="mt-1 flex items-center gap-2"><Checkbox checked={ack} onCheckedChange={(v) => setAck(v === true)} />근거는 나만 열 수 있다는 것을 확인하고 기록만 공유합니다</label>
          </Notice>
        ) : null}
      </section>
      {record.dateIssues?.length && !editing ? (
        <Notice tone="warning" title="실제 날짜가 기준일보다 늦습니다">
          <p>{record.dateIssues.join(", ")} · 기준일 {record.asOf}. 일어난 날짜(연락, 발생, 완료, 해결, 실제 방문)는 기준일보다 늦을 수 없습니다. 원문 표기는 제안에 남아 있습니다. 편집해 날짜를 고치거나 반려하세요.</p>
        </Notice>
      ) : null}
      {decide.isError ? <ErrorMessage error={decide.error} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={decide.isPending || (personal.length > 0 && !ack) || (!!record.dateIssues?.length && !editing)} onClick={approve}>{editing ? "수정 내용으로 승인" : "승인"}</Button>
        {editing ? <Button size="sm" variant="outline" onClick={() => setEditing(null)}>편집 취소</Button>
          : <Button size="sm" variant="outline" onClick={() => setEditing(structuredClone(record.content))}>편집</Button>}
        <Button size="sm" variant="ghost" disabled={decide.isPending} onClick={() => decide.mutate({ id: record.id, action: "reject" })}>반려</Button>
      </div>
    </div>
  );
}

/**
 * Links and owner on an operational proposal, each the CRA's to keep, remove or replace before approval: the linked issue (an action can be
 * approved without a pending or rejected issue), the Contact Log items it follows up, and the owner link (never set by Mira).
 */
function LinkChoices({ record, projectId, issue, setIssue, tracks, setTracks, owner, setOwner }: { record: OpRecord; projectId: string;
  issue: string | null | undefined; setIssue: (v: string | null | undefined) => void; tracks: { record: string; item: number }[] | undefined;
  setTracks: (v: { record: string; item: number }[] | undefined) => void; owner: OwnerChoice | undefined; setOwner: (v: OwnerChoice | undefined) => void }) {
  const ov = useProjectOverview(projectId);
  const linksIssue = record.kind === "action" || record.kind === "decision";
  const openIssues = useProjectRecords(projectId, { siteIds: [], methods: [], status: "approved", kinds: ["issue"], open: true });
  const issues = (openIssues.data?.pages.flatMap((p) => p.records) ?? []) as OpRecord[];
  const current = issue === undefined ? record.content.issue ?? null : issue;
  const currentBrief = current ? record.links?.issue ?? issues.find((i) => i.id === current)?.content : null;
  const pending = record.content.issue && issue === undefined && !issues.some((i) => i.id === record.content.issue);
  const shownTracks = tracks ?? (record.tracked ?? []).map((t) => ({ record: t.log.id, item: t.item }));
  const ownable = record.kind !== "decision";
  const proposedAction = record.kind === "action" && record.content.assignment === "proposed";
  const ownerValue = owner ? (owner.member ?? (owner.external ? "external" : "")) : "";
  return (
    <div className="space-y-1 border-t pt-1">
      {linksIssue ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>관련 이슈</span>
          <select aria-label="관련 이슈" className="max-w-80 rounded-md border bg-background px-1 py-0.5" value={issue === undefined ? "__keep" : issue ?? ""} onChange={(e) => setIssue(e.target.value === "__keep" ? undefined : e.target.value || null)}>
            {record.content.issue ? <option value="__keep">제안대로 유지{currentBrief && "title" in currentBrief ? `: ${currentBrief.title}` : ""}</option> : <option value="__keep">연결 없음(제안대로)</option>}
            <option value="">연결 해제</option>
            {issues.filter((i) => i.id !== record.content.issue).map((i) => <option key={i.id} value={i.id}>{i.content.title}</option>)}
          </select>
          {pending ? <span className="text-status-warning">연결된 이슈가 아직 승인되지 않았거나 반려되었습니다. 이슈를 먼저 승인하거나, 연결을 해제하고 이 기록만 승인할 수 있습니다.</span> : null}
        </div>
      ) : null}
      {shownTracks.length ? (
        <div className="space-y-0.5">
          <span>후속 대상 연락 기록 항목</span>
          {shownTracks.map((t) => {
            const info = record.tracked?.find((x) => x.log.id === t.record && x.item === t.item);
            return <div key={`${t.record}:${t.item}`} className="flex flex-wrap items-center gap-2 pl-2">
              <span>{info ? `${info.log.title} · 항목 ${t.item + 1}` : `항목 ${t.item + 1}`}{info?.text ? <span className="text-muted-foreground"> “{info.text.slice(0, 50)}”</span> : null}</span>
              {info && info.log.status !== "approved" ? <span className="text-status-warning">연락 기록을 먼저 승인하세요</span> : null}
              {info?.changed ? <span className="text-status-warning">항목이 수정됨</span> : null}
              <Button size="xs" variant="ghost" onClick={() => setTracks(shownTracks.filter((x) => x !== t))}>연결 해제</Button>
            </div>;
          })}
        </div>
      ) : null}
      {ownable ? (
        <label className="flex flex-wrap items-center gap-2">담당자 연결
          <select aria-label="담당자 연결" className="rounded-md border bg-background px-1 py-0.5" disabled={proposedAction} value={owner ? ownerValue : "__keep"}
            onChange={(e) => setOwner(e.target.value === "__keep" ? undefined : { member: e.target.value.startsWith("u-") ? e.target.value : null, external: e.target.value === "external" })}>
            <option value="__keep">{isUpdate(record) ? "기존 기록의 연결 유지" : "연결 없음"}{record.content.owner ? ` · 원문 “${record.content.owner}”` : ""}</option>
            <option value="">연결 없음</option>
            <option value="external">외부 담당자(Mira 사용자 아님)</option>
            {(ov.data?.team ?? []).map((m) => <option key={m.user_id} value={m.user_id}>{m.name ?? m.email}</option>)}
          </select>
          <span className="text-muted-foreground">{proposedAction ? "Mira 제안 조치는 담당자가 없습니다." : "원문의 담당 표기는 그대로 남습니다. 이름이 비슷해도 자동 연결하지 않습니다."}</span>
        </label>
      ) : null}
    </div>
  );
}
const isUpdate = (r: OpRecord) => !!r.targetId;

/** The conversation's Contact Log proposals and decided records, below the thread. */
export function ConversationRecords({ conversationId, projectId, pending }: { conversationId: string; projectId: string; pending: boolean }) {
  const q = useConversationRecords(conversationId, pending);
  if (q.isError || !q.data?.length) return null;
  return (
    <section aria-label="기록 제안" className="mt-6 space-y-3">
      {q.data.map((r) => (
        <article key={r.id} className="rounded-lg border bg-card p-3">
          <header className="mb-2 flex flex-wrap items-center gap-2">
            {r.kind === "contact_log" ? <Phone aria-hidden className="size-4 text-muted-foreground" /> : <ListChecks aria-hidden className="size-4 text-muted-foreground" />}
            <h3 className="mr-auto text-sm font-semibold">{KIND_LABEL[r.kind]}{r.kind !== "contact_log" && r.targetId ? " 수정" : ""} · {r.kind === "contact_log" ? r.content.subject : r.content.title}
              {r.kind !== "contact_log" ? <span className="ml-1 font-normal text-muted-foreground">({STATE_LABEL[r.content.state] ?? r.content.state})</span> : null}</h3>
            <StatusBadge value={r.status === "proposed" ? { label: "제안 · 승인 전", tone: "info" } : r.status === "approved" || r.status === "applied" ? { label: `승인됨${r.edited ? " · 수정 후" : ""}`, tone: "success" } : { label: "반려", tone: "neutral" }} />
          </header>
          {r.status === "proposed" ? <ProposalCard record={r} conversationId={conversationId} projectId={projectId} /> : <RecordBody record={r} />}
          {r.status === "approved" || r.status === "applied" ? <p className="mt-2 text-xs text-muted-foreground">{dateTime(r.decidedAt)} 승인{r.status === "applied" ? " · 기존 기록에 반영됨" : ` · 열람 범위 ${r.site ?? "프로젝트 전체"}`}{r.blinded ? " · 눈가림" : ""} · <Link className="text-primary hover:underline" to={`/p/${projectId}/${r.kind === "contact_log" ? "communications" : r.kind === "milestone" ? "timeline" : "issues"}`}>{r.kind === "contact_log" ? "커뮤니케이션" : r.kind === "milestone" ? "타임라인" : "이슈·조치"}에서 보기</Link></p> : null}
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
  // ?record=<id> (from a visit, My Work or another page) opens that Contact Log in the list.
  const [open, setOpen] = useState<string | null>(() => new URLSearchParams(window.location.search).get("record"));
  const name = ov.data?.project.name ?? "프로젝트";
  const records = (q.data?.pages.flatMap((p) => p.records) ?? []) as ContactLogRecord[];
  const set = (patch: Partial<RecordFilter>) => setDraft((d) => ({ ...d, ...patch }));
  const sites = ov.data?.sites ?? [];
  // ?tab=recordings opens the recordings; ?site=<id> is a site's Communications view (recording uploads preselect that site).
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "recordings" ? "recordings" : "logs";
  const presetSite = params.get("site");
  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: name, to: `/p/${projectId}/overview` }, { label: "커뮤니케이션" }]} title="커뮤니케이션"
        meta={<span>연락 기록과 녹음 · 내가 볼 수 있는 범위만 표시{presetSite ? ` · 기관 ${sites.find((s) => s.id === presetSite)?.site_number ?? ""}` : ""}</span>}
        actions={tab === "logs" ? <ExportButton projectId={projectId} sheet="contacts" scope={{ siteIds: applied.siteIds, from: applied.from, to: applied.to }} /> : undefined} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-4 md:px-6">
          <div role="tablist" className="flex gap-1">
            {([["logs", "연락 기록"], ["recordings", "녹음"]] as const).map(([k, l]) => (
              <Button key={k} role="tab" aria-selected={tab === k} size="sm" variant={tab === k ? "default" : "outline"}
                onClick={() => { const n = new URLSearchParams(params); if (k === "logs") n.delete("tab"); else n.set("tab", k); setParams(n); }}>{l}</Button>
            ))}
          </div>
          {tab === "recordings" ? (ov.data ? <RecordingsPanel projectId={projectId} sites={sites} presetSite={presetSite} /> : <Loading />) : <>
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
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              <span className="text-muted-foreground">분류</span>
              {CONTACT_CATEGORIES.map((k) => (
                <label key={k} className="flex items-center gap-1"><Checkbox checked={(draft.categories ?? []).includes(k)}
                  onCheckedChange={(v) => set({ categories: v === true ? [...(draft.categories ?? []), k] : (draft.categories ?? []).filter((x) => x !== k) })} />{CATEGORY[k]}</label>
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
                  const actions = r.content.items.filter((i) => i.type === "action").length, unresolved = r.content.items.filter((i) => i.type === "unresolved").length, openLinked = r.links?.openLinked ?? 0;
                  const flagged = r.content.items.some((i) => i.reviewFlag);
                  return (
                    <li key={r.id}>
                      <button type="button" className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2 text-left hover:bg-accent/50" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                        <ChevronRight aria-hidden className={cn("size-4 self-center text-muted-foreground transition-transform", open === r.id && "rotate-90")} />
                        <span className="text-xs text-muted-foreground">{r.content.contactDate ?? "일자 미기재"}</span>
                        <span className="text-xs">{METHOD_LABEL[r.content.method]}{r.content.categories?.length ? ` · ${r.content.categories.map((x) => CATEGORY[x] ?? x).join(", ")}` : ""}</span>
                        <span className="min-w-0 font-medium break-words">{r.content.subject}</span>
                        <span className="text-xs text-muted-foreground">{r.sites.length ? r.sites.map((x) => x.label).join(", ") : "과제 전체"}</span>
                        {actions || unresolved ? <span className="text-xs text-muted-foreground">기록 당시 후속 조치 {actions} · 미해결 {unresolved}</span> : null}
                        {openLinked ? <StatusBadge value={{ label: `열린 추적 기록 ${openLinked}`, tone: "info" }} /> : null}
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
          </>}
        </div>
      </div>
    </div>
  );
}
