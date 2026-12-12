// 개요 (project section, Increment 7): the project's entry point, the React counterpart of the existing overview tab. Only data the caller
// can already read, from lists the other project screens use: the project overview (project, my role and actions, team, sites), the
// project's permission-filtered document list (drafts with their recorded assessment flag), the project review queue and, with
// assistant.use, my conversation list. No conversation detail or draft body is opened; nothing is aggregated beyond counting these lists;
// no progress, deadlines, risk or KPIs (none exist in the records); no placeholders for features that do not exist.
import type { ReactNode } from "react";
import { Link, useParams } from "react-router";
import { ChevronRight, ClipboardCheck, FileText, ListChecks, MessageSquare, MessageCircleQuestion, Plus, Stethoscope, Users } from "lucide-react";
import { PROJECT_ACTION, ROLE, TERMS, dateTime } from "@/lib/presentation";
import { useOrg } from "@/app/org";
import { useCurrentData } from "@/app/query-client";
import { PageHeader } from "@/components/page";
import { EmptyState, ErrorMessage, Loading, StatusBadge } from "@/components/status";
import { Button } from "@/components/ui/button";
import { useProjectDocuments, useProjectOverview } from "@/features/documents/data";
import { useProjectConversations } from "@/features/conversations/data";
import { toDecide, useProjectReviews } from "@/features/reviews/data";
import { ReviewRow } from "@/features/reviews/review-list";
import { ExportButton } from "@/components/workbook-download";
import { dlLabel, tone, useMonitoring, useQaList } from "@/features/collab/data";
import { useTimelineSummary } from "@/features/records/data";

const OPEN_SHOWN = 5;

function Section({ id, title, action, children }: { id: string; title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-1.5">
      <div className="flex flex-wrap items-baseline gap-2"><h2 id={id} className="mr-auto text-sm font-semibold">{title}</h2>{action}</div>
      {children}
    </section>
  );
}

function Destination({ to, icon: Icon, label, detail }: { to: string; icon: typeof FileText; label: string; detail?: ReactNode }) {
  return (
    <li className="border-b last:border-b-0">
      <Link to={to} className="flex items-center gap-3 rounded-sm px-1 py-2 outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring">
        <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="font-medium">{label}</span>
        {detail ? <span className="min-w-0 truncate text-xs text-muted-foreground">{detail}</span> : null}
        <ChevronRight aria-hidden className="ml-auto size-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

export function ProjectOverviewPage() {
  const { projectId = "" } = useParams();
  const { workspace } = useOrg();
  const ov = useProjectOverview(projectId);
  const o = ov.isError ? undefined : ov.data;
  const can = (a: string) => !!o?.me.actions.includes(a);
  const docs = useProjectDocuments(projectId);
  const reviews = useProjectReviews(projectId);
  const convs = useProjectConversations(o && can("assistant.use") ? projectId : undefined);
  const base = `/p/${projectId}`;

  if (ov.isError) return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: "프로젝트" }, { label: "개요" }]} title="프로젝트" />
      <div className="mx-auto w-full max-w-5xl px-4 py-4 md:px-6"><ErrorMessage error={ov.error} /></div>
    </div>
  );
  if (!o) return <Loading what="프로젝트를 불러오는 중" />;

  // SD-01: draft titles and review entries only once confirmed since this page opened.
  const list = useCurrentData(docs);
  const drafts = (list ?? []).filter((d) => d.kind === "draft");
  const attention = drafts.filter((d) => d.assessment?.needsAttention === true);
  const requests = useCurrentData(reviews);
  const open = (requests ?? []).filter((q) => q.status === "open");
  const mine = requests ? toDecide(requests) : [];
  const openShown = [...mine, ...open.filter((q) => !q.canDecide)].slice(0, OPEN_SHOWN);
  const mySites = (workspace?.sites ?? []).filter((s) => s.project_id === projectId);
  const blindedHidden = o.project.blinded && !o.me.unblinded;

  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: o.project.name }, { label: "개요" }]} title={o.project.name}
        meta={<>
          {o.project.protocol ? <span>{o.project.protocol}</span> : null}
          <span>내 프로젝트 역할 {ROLE[o.me.role] ?? o.me.role}</span>
          {o.project.blinded ? <StatusBadge value={{ label: `${TERMS.blinded} 프로젝트`, tone: "neutral" }} /> : null}
          {o.project.restrictBySite ? <StatusBadge value={{ label: "기관별 접근 제한", tone: "neutral" }} /> : null}
        </>}
        actions={<div className="flex gap-2">{can("doc.read") ? <ExportButton projectId={projectId} /> : null}
          {can("assistant.use") ? <Button size="sm" nativeButton={false} render={<Link to={`${base}/conversations`} />}><Plus />Mira와 새 대화</Button> : null}</div>} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-4 md:px-6">

          <Section id="ov-go" title="바로 가기">
            <ul>
              {can("assistant.use") ? <Destination to={`${base}/conversations`} icon={MessageSquare} label="대화"
                detail={convs.data ? `내 대화 ${convs.data.length}건` : undefined} /> : null}
              <Destination to={`${base}/documents`} icon={FileText} label="문서" detail={list ? `볼 수 있는 문서 ${list.length - drafts.length}건 · 초안 ${drafts.length}건` : undefined} />
              <Destination to={`${base}/reviews`} icon={ClipboardCheck} label="검토" detail={requests ? `진행 중 ${open.length}건${mine.length ? ` · 내 결정 필요 ${mine.length}건` : ""}` : undefined} />
              <Destination to={`${base}/team`} icon={Users} label="팀·기관" detail={`구성원 ${o.team?.length ?? 0}명 · 기관 ${o.sites.length}곳`} />
            </ul>
            {blindedHidden ? <p className="text-xs text-muted-foreground">{TERMS.unblinded} 전용 자료는 볼 권한이 없으므로 목록과 개수에 포함되지 않습니다.</p> : null}
          </Section>

          {can("doc.read") ? <Operations projectId={projectId} base={base} /> : null}

          <Section id="ov-attention" title={<>확인이 필요한 초안{attention.length ? <span className="ml-1.5 font-normal text-muted-foreground">{attention.length}</span> : null}</>}>
            <p className="text-xs text-muted-foreground">내가 볼 수 있는 초안 중 기록된 필수 내용 점검 결과에 확인할 항목이 있는 초안입니다. 점검 결과가 없는 초안은 여기에 나오지 않으며, 목록에 없다고 문제가 없다는 뜻은 아닙니다.</p>
            {docs.isError ? <ErrorMessage error={docs.error} /> : !list ? <Loading /> : !attention.length ? <EmptyState title="확인 필요로 기록된 초안이 없습니다." /> : (
              <ul>{attention.map((d) => (
                <li key={d.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b py-2 last:border-b-0" data-attention={d.title}>
                  <Link to={`${base}/d/${d.version.id}`} className="min-w-0 font-medium break-words hover:underline">{d.title}</Link>
                  <span className="text-xs text-muted-foreground">{d.version.name}{d.scope === "user" ? " · 비공개 초안" : ""}{d.created_at ? ` · ${dateTime(d.created_at)}` : ""}</span>
                  <StatusBadge value={{ label: "확인 필요", tone: "warning" }} />
                </li>
              ))}</ul>
            )}
          </Section>

          <Section id="ov-reviews" title={<>진행 중인 공식 검토{open.length ? <span className="ml-1.5 font-normal text-muted-foreground">{open.length}</span> : null}</>}
            action={<Link className="text-xs text-primary hover:underline" to={`${base}/reviews`}>프로젝트 검토 전체</Link>}>
            {reviews.isError ? <ErrorMessage error={reviews.error} /> : !requests ? <Loading /> : !open.length ? <EmptyState title="진행 중인 공식 검토 요청이 없습니다." /> : (
              <>
                <ul>{openShown.map((q) => <ReviewRow key={q.id} q={q} />)}</ul>
                {open.length > openShown.length ? <p className="text-xs text-muted-foreground">외 {open.length - openShown.length}건은 프로젝트 검토에서 볼 수 있습니다.</p> : null}
              </>
            )}
          </Section>

          <Section id="ov-access" title="이 프로젝트에서 내 접근" action={<Link className="text-xs text-primary hover:underline" to={`${base}/team`}>팀·기관에서 보기</Link>}>
            <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[9rem_1fr]">
              <dt className="text-muted-foreground">프로젝트 역할</dt><dd>{ROLE[o.me.role] ?? o.me.role}</dd>
              <dt className="text-muted-foreground">배정 기관</dt>
              <dd>{mySites.length ? mySites.map((s) => `${s.site_number} ${s.institution_name}`).join(", ") : "없음"}
                {o.project.restrictBySite && ["cra", "contributor", "viewer"].includes(o.me.role) ? <span className="block text-xs text-muted-foreground">기관 자료는 배정된 기관의 것만 볼 수 있습니다.</span> : null}</dd>
              {o.project.blinded ? <>
                <dt className="text-muted-foreground">{TERMS.unblinded} 접근</dt>
                <dd>{o.me.unblinded ? "있음" : "없음"}{o.me.unblindingAuthority ? ` · ${TERMS.unblinded} 권한자` : ""}</dd>
              </> : null}
              <dt className="text-muted-foreground">할 수 있는 일</dt>
              <dd className="flex flex-wrap gap-1">{o.me.actions.length ? o.me.actions.map((a) => <span key={a} className="rounded-sm border px-1.5 py-px text-xs" title={a}>{PROJECT_ACTION[a] ?? a}</span>) : "없음"}</dd>
            </dl>
          </Section>
        </div>
      </div>
    </div>
  );
}

/**
 * Operations at a glance (CRA/PM, 2026-12-11 UX pass): what is late or waiting in this project, each linked to where it is handled.
 * Reuses the Monitoring, Timeline summary and Q&A queries; every count is within what the reader may see.
 */
function Operations({ projectId, base }: { projectId: string; base: string }) {
  const mon = useMonitoring(projectId);
  const sum = useTimelineSummary(projectId);
  const qa = useQaList({ project: projectId, view: "all" });
  const visits = mon.data?.visits ?? [];
  const late = visits.flatMap((v) => v.deadlines.filter((d) => !d.doneOn && d.state === "overdue").map((d) => ({ v, d })));
  const soon = visits.flatMap((v) => v.deadlines.filter((d) => !d.doneOn && d.state === "due").map((d) => ({ v, d })));
  const next = visits.filter((v) => v.phase !== "after");
  const missed = next.filter((v) => v.phase === "overdue_visit").length;
  const counts = (sum.data?.counts ?? []).filter((c) => c.kind === "action" || c.kind === "issue");
  const total = (k: "open" | "overdue", kind?: string) => counts.filter((c) => !kind || c.kind === kind).reduce((n, c) => n + c[k], 0);
  const threads = qa.data?.pages.flatMap((p) => p.threads) ?? [];
  const waiting = threads.filter((t) => t.status === "open").length, toConfirm = threads.filter((t) => t.status === "answered").length;
  const unpublished = threads.filter((t) => t.status === "confirmed").length;
  const mine = threads.filter((t) => t.me?.pending).length;
  const part = (xs: (string | false)[]) => xs.filter(Boolean).join(" · ") || undefined;
  return (
    <Section id="ov-operations" title="운영 현황">
      <ul>
        <Destination to={`${base}/monitoring`} icon={Stethoscope} label="모니터링" detail={mon.data ? part([
          late.length > 0 && `보고 기한 지남 ${late.length}`, soon.length > 0 && `기한 임박 ${soon.length}`, `예정 방문 ${next.length}`, missed > 0 && `예정일 지난 방문 ${missed}`]) : undefined} />
        <Destination to={`${base}/issues`} icon={ListChecks} label="이슈·조치" detail={sum.data ? part([
          `진행 중 조치 ${total("open", "action")}`, total("overdue", "action") > 0 && `기한 지남 ${total("overdue", "action")}`, `진행 중 이슈 ${total("open", "issue")}`]) : undefined} />
        <Destination to={`${base}/qa`} icon={MessageCircleQuestion} label="Q&A" detail={qa.data ? part([
          mine > 0 && `내 차례 ${mine}`, `답변 대기 ${waiting}`, toConfirm > 0 && `확정 대기 ${toConfirm}`, unpublished > 0 && `확정·게시 전 ${unpublished}`]) : undefined} />
      </ul>
      {late.length ? (
        <ul className="mt-2 space-y-1 text-sm">{late.slice(0, 5).map(({ v, d }) => (
          <li key={v.id + d.step} className="flex flex-wrap items-baseline gap-x-2">
            <StatusBadge value={{ label: dlLabel(d), tone: tone(d) }} />
            <Link className="hover:underline" to={`${base}/visits/${v.id}`}>{v.title}</Link>
            <span className="text-xs text-muted-foreground">{v.sites.map((x) => x.label).filter(Boolean).join(", ")}</span>
          </li>
        ))}</ul>
      ) : null}
    </Section>
  );
}
