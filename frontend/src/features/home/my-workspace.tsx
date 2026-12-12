// 내 업무 (Stage B D5, E1): one home for every role, its content following the server's permissions and records. Order: heading, compact
// Mira composer with project selection (only where the user may use Mira), actions needing my attention, review work of projects I
// coordinate, recent conversations, my projects and assigned sites, then administration shortcuts.
//
// Actions come only from existing authorized data, by fixed rules (no model, no urgency, deadlines or ownership invented):
//   - 내 결정 필요: open review requests the server says I can decide (GET reviews, canDecide);
//   - 수정 요청됨: my own requests whose newest request on that version is changes_requested;
//   - 필수 내용 확인 필요: my recent drafts whose recorded assessment needs attention (workspace.drafts, 20 most recent), unless my newest
//     request on that version was approved.
// One row per exact version. E1: running or blocked document production is not gathered here (it stays in its conversation); no
// conversation detail is opened, so opening this page publishes nothing and changes nothing.
import { useEffect, type ReactNode } from "react";
import { useQueries } from "@tanstack/react-query";
import { Link, useLocation } from "react-router";
import { ArrowRight, BookOpen, ScrollText, Settings, Wallet } from "lucide-react";
import type { Presented } from "@/lib/presentation";
import { ROLE, TERMS, dateTime, reviewStatus, shortDate } from "@/lib/presentation";
import type { ReviewRequest, Workspace } from "@/lib/contracts";
import { useCurrentWorkspace, useOrg } from "@/app/org";
import { useCurrentData } from "@/app/query-client";
import { PageHeader } from "@/components/page";
import { EmptyState, ErrorMessage, Loading, Notice, StatusBadge } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Starter, useProjectChoice } from "@/features/conversations/workspace";
import { projectDocumentsQuery, projectOverviewQuery } from "@/features/documents/data";
import { latestPerVersion, toDecide, useMyReviews, useProjectsReviews } from "@/features/reviews/data";
import { ReviewSection } from "@/features/reviews/review-list";
import { useMyWork, type MyWorkItem } from "@/features/records/data";
import { KIND_LABEL, STATE_LABEL } from "@/features/records/operational";
import { QA_STATUS } from "@/features/collab/data";

interface ActionItem { versionId: string; projectId: string; title: string; reasons: Presented[]; status: Presented; detail?: string; at: number; group: number }

/** The fixed rules above; group order: decisions, changes requested, attention; newest first within a group. */
export function actionItems(reviews: ReviewRequest[], drafts: Workspace["drafts"]): ActionItem[] {
  const items = new Map<string, ActionItem>();
  const add = (vid: string, make: () => ActionItem, extend: (i: ActionItem) => void) => { const i = items.get(vid); if (i) extend(i); else items.set(vid, make()); };
  for (const q of toDecide(reviews)) {
    add(q.versionId, () => ({ versionId: q.versionId, projectId: q.projectId!, title: q.title, reasons: [{ label: "내 결정 필요", tone: "info" }],
      status: { ...reviewStatus("open"), label: "공식 검토 대기" }, detail: `요청 ${q.requestedBy ?? "—"} · ${dateTime(q.createdAt)}`, at: q.createdAt, group: 0 }), () => {});
  }
  const mine = latestPerVersion(reviews.filter((q) => q.mine));
  for (const q of mine.values()) {
    if (q.status !== "changes_requested") continue;
    add(q.versionId, () => ({ versionId: q.versionId, projectId: q.projectId!, title: q.title, reasons: [{ label: TERMS.changesRequested, tone: "danger" }],
      status: reviewStatus(q.status), detail: `결정 ${q.decidedBy ?? "—"}${q.decisionNote ? ` — ${q.decisionNote}` : ""}`, at: q.decidedAt ?? q.createdAt, group: 1 }), () => {});
  }
  for (const d of drafts) {
    if (d.needsAttention !== true) continue;
    const q = mine.get(d.version_id);
    if (q?.status === "approved") continue;
    const reason: Presented = { label: "필수 내용 확인 필요", tone: "warning" };
    add(d.version_id, () => ({ versionId: d.version_id, projectId: d.project_id, title: d.title, reasons: [reason],
      status: q ? (q.status === "open" ? { ...reviewStatus("open"), label: "공식 검토 대기" } : reviewStatus(q.status)) : { label: d.scope === "user" ? "비공개 초안" : "초안", tone: "neutral" },
      detail: `초안 작성 ${dateTime(d.created_at)}`, at: d.created_at, group: 2 }), (i) => { i.reasons.push(reason); });
  }
  return [...items.values()].sort((a, b) => a.group - b.group || b.at - a.at);
}

/** Site labels for the versions of the given projects, from the projects' own document lists and site records (read-only). */
function useSiteLabels(projectIds: string[]) {
  const { orgId } = useOrg();
  const docs = useQueries({ queries: projectIds.map((pid) => projectDocumentsQuery(orgId, pid)) });
  const overviews = useQueries({ queries: projectIds.map((pid) => projectOverviewQuery(orgId, pid)) });
  return (projectId: string, versionId: string) => {
    const k = projectIds.indexOf(projectId);
    const d = docs[k]?.data?.find((x) => x.version.id === versionId);
    const s = d?.site_id ? overviews[k]?.data?.sites.find((x) => x.id === d.site_id) : undefined;
    return s ? `${s.site_number} ${s.institution_name}` : undefined;
  };
}

function Section({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-1.5">
      <div className="flex items-center gap-2"><h2 id={id} className="text-sm font-semibold">{title}</h2>{action ? <div className="ml-auto">{action}</div> : null}</div>
      {children}
    </section>
  );
}

const More = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">{children}<ArrowRight aria-hidden className="size-3" /></Link>
);

function Actions({ projectName }: { projectName: (id?: string) => string | undefined }) {
  const { workspace } = useOrg();
  const reviews = useMyReviews();
  const reviewsData = useCurrentData(reviews);
  const items = reviewsData && workspace ? actionItems(reviewsData, workspace.drafts) : [];
  const site = useSiteLabels([...new Set(items.map((i) => i.projectId))]);
  return (
    <Section id="home-actions" title="확인할 일" action={<More to="/reviews">검토 요청 전체</More>}>
      {reviews.isError ? <ErrorMessage error={reviews.error} /> : !reviewsData || !workspace ? <Loading /> : items.length ? (
        <ul>{items.map((i) => {
          const s = site(i.projectId, i.versionId);
          return (
            <li key={i.versionId} className="flex flex-wrap items-start gap-x-3 gap-y-1 border-b py-2.5 last:border-b-0">
              <div className="min-w-0 flex-1 basis-72 space-y-0.5">
                <Link to={`/p/${i.projectId}/d/${i.versionId}`} className="font-medium break-words hover:underline">{i.title}</Link>
                <p className="text-xs text-muted-foreground break-words">{projectName(i.projectId) ?? "프로젝트"}{s ? ` · ${s}` : ""}</p>
                {i.detail ? <p className="line-clamp-2 text-xs text-muted-foreground">{i.detail}</p> : null}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {i.reasons.map((r) => <StatusBadge key={r.label} value={r} />)}
                {i.reasons.some((r) => r.label === i.status.label) ? null : <StatusBadge value={i.status} />}
              </div>
            </li>
          );
        })}</ul>
      ) : <EmptyState title="지금 확인할 일이 없습니다." />}
      <p className="text-xs text-muted-foreground">
        검토 요청과 내 최근 초안 20개를 기준으로 합니다. 진행 중이거나 보류된 문서 작성은 각 대화에서 확인하세요.
      </p>
    </Section>
  );
}

/** Open formal reviews in projects whose team I manage (project.members, the PM role): their progress, not my decision. */
function ProjectReviewWork({ projects }: { projects: Workspace["projects"] }) {
  const queues = useProjectsReviews(projects.map((p) => p.id));
  const failed = queues.find((q) => q.isError);
  const open = queues.flatMap((q) => (q.data ?? []).filter((r) => r.status === "open" && !r.canDecide));
  const name = (pid?: string) => projects.find((p) => p.id === pid)?.name;
  return (
    <div className="space-y-1.5">
      {failed ? <ErrorMessage error={failed.error} /> : queues.some((q) => q.isPending || !q.isFetchedAfterMount) ? <Loading /> : (
        <ReviewSection id="home-project-reviews" title="내 프로젝트의 진행 중인 공식 검토" requests={open} projectName={projects.length > 1 ? name : undefined}
          description="내가 관리하는 프로젝트의 열린 요청입니다. 결정은 Reviewer/QA가 합니다." empty="진행 중인 공식 검토가 없습니다." />
      )}
      <div className="flex flex-wrap gap-x-4">{projects.map((p) => <More key={p.id} to={`/p/${p.id}/reviews`}>{projects.length > 1 ? `${p.name} 검토` : "프로젝트 검토 전체"}</More>)}</div>
    </div>
  );
}

function RecentConversations({ projectName }: { projectName: (id?: string) => string | undefined }) {
  const { workspace } = useOrg();
  const rows = (workspace?.conversations ?? []).slice(0, 8);
  return (
    <Section id="home-conversations" title="최근 대화" action={<More to="/conversations">내 대화 전체</More>}>
      {rows.length ? (
        <ul>{rows.map((c) => (
          <li key={c.id} className="flex items-center gap-3 border-b py-2 last:border-b-0">
            <div className="min-w-0 flex-1">
              <Link to={`/p/${c.project_id}/conversations/${c.id}`} className="block truncate font-medium hover:underline">{c.title}</Link>
              <p className="truncate text-xs text-muted-foreground">{projectName(c.project_id) ?? "프로젝트"}</p>
            </div>
            {c.status === "locked" ? <StatusBadge value={{ label: TERMS.locked, tone: "danger" }} icon="lock" /> : null}
            <span className="shrink-0 text-xs text-muted-foreground">{shortDate(c.updated_at)}</span>
          </li>
        ))}</ul>
      ) : <EmptyState title="아직 대화가 없습니다.">위에서 요청을 적으면 선택한 프로젝트에서 대화가 시작됩니다.</EmptyState>}
    </Section>
  );
}

function MyProjects({ ws }: { ws: Workspace }) {
  return (
    <Section id="home-projects" title="내 프로젝트" action={<More to="/projects">전체 프로젝트</More>}>
      <ul>{ws.projects.map((p) => {
        const sites = ws.sites.filter((s) => s.project_id === p.id);
        return (
          <li key={p.id} className="space-y-0.5 border-b py-2 last:border-b-0">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <Link to={`/p/${p.id}/overview`} className="min-w-0 font-medium break-words hover:underline">{p.name}</Link>
              <span className="text-xs text-muted-foreground">{ROLE[p.role] ?? p.role}{p.protocol ? ` · ${p.protocol}` : ""}</span>
            </div>
            {sites.length ? <p className="text-xs"><span className="text-muted-foreground">배정 기관 </span>{sites.map((s) => `${s.site_number} ${s.institution_name}`).join(", ")}</p> : null}
            <div className="flex flex-wrap gap-x-3 text-xs">
              {p.actions?.includes("assistant.use") ? <Link className="text-primary hover:underline" to={`/p/${p.id}/conversations`}>대화</Link> : null}
              <Link className="text-primary hover:underline" to={`/p/${p.id}/reviews`}>검토</Link>
              <Link className="text-primary hover:underline" to={`/p/${p.id}/documents`}>문서</Link>
            </div>
          </li>
        );
      })}</ul>
    </Section>
  );
}

function Administration() {
  const { orgCan } = useOrg();
  const links = [
    orgCan("org.members") && { to: "/admin/members", icon: Settings, label: orgCan("project.create") ? "구성원 · 프로젝트 만들기" : "구성원" },
    orgCan("org.usage") && { to: "/admin/usage", icon: Wallet, label: "사용량" },
    orgCan("org.audit") && { to: "/admin/audit", icon: ScrollText, label: "감사 기록" },
    orgCan("knowledge.manage") && { to: "/knowledge", icon: BookOpen, label: "회사 지식 관리" }
  ].filter(Boolean) as { to: string; icon: typeof Settings; label: string }[];
  if (!links.length) return null;
  return (
    <Section id="home-admin" title="관리">
      <div className="flex flex-wrap gap-2">
        {links.map((l) => <Button key={l.to} variant="outline" size="sm" nativeButton={false} render={<Link to={l.to} />}><l.icon />{l.label}</Button>)}
      </div>
      <p className="text-xs text-muted-foreground">조직 관리 권한은 임상 프로젝트 자료를 볼 수 있는 권한이 아닙니다.</p>
    </Section>
  );
}

const WHEN: Record<string, Presented> = { overdue: { label: "기한 지남", tone: "danger" }, soon: { label: "7일 이내", tone: "warning" },
  later: { label: "예정", tone: "neutral" }, undated: { label: "날짜 미확정", tone: "neutral" } };
// A site visit opens its visit workspace (preparation, post-visit record, report deadlines); other records open in Issues & Actions.
const recordHref = (r: MyWorkItem) => r.kind === "milestone" && r.category === "site_visit" ? `/p/${r.project.id}/visits/${encodeURIComponent(r.id)}`
  : r.kind === "contact_log" ? `/p/${r.project.id}/communications?record=${encodeURIComponent(r.id)}` : `/p/${r.project.id}/issues?kind=${r.kind}&record=${encodeURIComponent(r.id)}`;
function WorkRow({ r, multi, extra }: { r: MyWorkItem; multi: boolean; extra?: ReactNode }) {
  const site = r.sites.map((s) => s.label).filter(Boolean).join(", ") || "과제 전체";
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1.5 text-sm">
      {extra}
      <span className="text-xs text-muted-foreground">{KIND_LABEL[r.kind] ?? r.kind}</span>
      <Link className="min-w-0 font-medium break-words hover:underline" to={recordHref(r)}>{r.title}</Link>
      <span className="text-xs text-muted-foreground">
        {r.state ? `${STATE_LABEL[r.state] ?? r.state} · ` : ""}{r.kind === "milestone" ? `계획 ${r.revisedPlannedDate ?? r.plannedDate ?? "—"}` : r.kind === "action" ? `기한 ${r.due ?? "미기재"}${r.date && r.date !== r.due ? ` (${r.date})` : ""}` : ""}
        {` · ${site}`}{multi ? ` · ${r.project.name}` : ""}{r.owner && !r.ownerMember ? ` · 원문 담당 "${r.owner}"` : ""}
      </span>
    </li>
  );
}
/**
 * Q&A waiting on me (owner, 2026-12-12): exactly the threads the 내 업무 badge counts come first (a question for me to answer, a new answer
 * to my own question), then other threads with new posts. The badge links here (/?focus=questions).
 */
function MyQuestions({ multi }: { multi: boolean }) {
  const q = useMyWork();
  const location = useLocation();
  const focus = new URLSearchParams(location.search).get("focus") === "questions";
  useEffect(() => { if (focus) document.getElementById("home-my-questions")?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [focus, location.key, q.data]);
  const questions = q.data?.questions ?? [];
  if (!questions.length) return null;
  const kind = (t: (typeof questions)[number]) => t.me?.pending ? 0 : t.me?.role === "asker" && (t.me?.unread ?? 0) > 0 ? 1 : 2;
  const sorted = [...questions].sort((a, b) => kind(a) - kind(b));
  const n = [0, 1, 2].map((k) => questions.filter((t) => kind(t) === k).length);
  const LABEL: Presented[] = [{ label: "답변 필요", tone: "danger" }, { label: "새 답변", tone: "info" }, { label: "새 글", tone: "neutral" }];
  return (
    <Section id="home-my-questions" title="Q&A" action={<span className="text-xs text-muted-foreground">답변 필요 {n[0]} · 내 질문에 새 답변 {n[1]}{n[2] ? ` · 새 글 ${n[2]}` : ""}</span>}>
      <ul className="divide-y">{sorted.map((t) => (
        <li key={t.id} className="flex flex-wrap items-baseline gap-x-2 py-1.5 text-sm">
          <StatusBadge value={kind(t) === 2 ? { label: `새 글 ${t.me?.unread ?? 0}`, tone: "neutral" } : LABEL[kind(t)]!} />
          <Link className="font-medium hover:underline" to={`/p/${t.projectId}/qa?thread=${t.id}`}>{t.title}</Link>
          <span className="text-xs text-muted-foreground">{QA_STATUS[t.status]?.label ?? t.status}{multi && t.project?.name ? ` · ${t.project.name}` : ""}</span>
        </li>
      ))}</ul>
    </Section>
  );
}
/** 내 조치: records the CRA linked to me (never matched by name), records without an owner link at my sites, and my pending proposals. */
function MyActions({ multi }: { multi: boolean }) {
  const q = useMyWork();
  if (q.isError) return <Section id="home-my-actions" title="내 조치"><ErrorMessage error={q.error} /></Section>;
  if (!q.data) return <Section id="home-my-actions" title="내 조치"><Loading /></Section>;
  const { mine, unlinked, proposals, asOf, truncated } = q.data;
  const counts = { overdue: mine.filter((r) => r.when === "overdue").length, soon: mine.filter((r) => r.when === "soon").length };
  return (
    <Section id="home-my-actions" title="내 조치" action={<span className="text-xs text-muted-foreground">기준일 {asOf}{counts.overdue ? ` · 기한 지남 ${counts.overdue}` : ""}{counts.soon ? ` · 7일 이내 ${counts.soon}` : ""}</span>}>
      {!mine.length ? <p className="text-sm text-muted-foreground">나에게 연결된 진행 중 조치·이슈·마일스톤이 없습니다. 담당자 연결은 기록에서 CRA가 합니다.</p> : (
        <ul className="divide-y">{mine.map((r) => <WorkRow key={r.id} r={r} multi={multi} extra={<StatusBadge value={WHEN[r.when ?? "undated"]!} />} />)}</ul>
      )}
      {proposals.length ? (
        <div className="mt-3">
          <h3 className="text-xs font-semibold text-muted-foreground">내 승인 대기 제안 {proposals.length}</h3>
          <ul className="divide-y">{proposals.map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline gap-x-2 py-1.5 text-sm">
              <span className="text-xs text-muted-foreground">{KIND_LABEL[r.kind] ?? r.kind}</span>
              <Link className="font-medium hover:underline" to={`/p/${r.project.id}/conversations/${r.conversationId}`}>{r.title}</Link>
              <span className="text-xs text-muted-foreground">{r.proposedAt ? shortDate(r.proposedAt) : ""}{multi ? ` · ${r.project.name}` : ""}</span>
            </li>
          ))}</ul>
        </div>
      ) : null}
      {unlinked.length ? (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">담당자 연결이 없는 진행 중 기록 {unlinked.length} (내 기관)</summary>
          <p className="mt-1 text-xs text-muted-foreground">원문에 적힌 담당 이름은 자동으로 구성원과 연결하지 않습니다. 기록을 열어 구성원이나 외부 담당으로 연결하세요.</p>
          <ul className="divide-y">{unlinked.map((r) => <WorkRow key={r.id} r={r} multi={multi} />)}</ul>
        </details>
      ) : null}
      {truncated ? <p className="mt-2 text-xs text-status-warning">항목이 많아 일부만 표시했습니다. 프로젝트의 이슈·조치 화면에서 전체를 보세요.</p> : null}
    </Section>
  );
}

/** / : 내 업무. */
export function MyWorkspace() {
  const { workspace: ws, workspaceError, me } = useOrg();
  // SD-01: drafts and conversations from an earlier visit are not shown until the workspace has been confirmed again since this page opened.
  const current = useCurrentWorkspace();
  const { projects: assistantProjects, projectId, picker } = useProjectChoice();
  const projectName = (id?: string) => ws?.projects.find((p) => p.id === id)?.name;
  const coordinated = (ws?.projects ?? []).filter((p) => p.actions?.includes("project.members"));
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="내 업무" meta={<span>{ws?.org?.name ? `${ws.org.name} · ` : ""}{me.user?.email}</span>} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl space-y-7 px-6 py-5">
          {workspaceError ? <ErrorMessage error={workspaceError} /> : !ws || !current ? <Loading /> : (
            <>
              {assistantProjects.length ? (
                <Section id="home-composer" title="Mira에게 요청">
                  <Starter compact projectId={projectId} projectPicker={assistantProjects.length > 1 ? picker : undefined} />
                  {assistantProjects.length === 1 ? <p className="text-xs text-muted-foreground">프로젝트: {assistantProjects[0]!.name}</p> : null}
                </Section>
              ) : null}
              {ws.projects.length ? <Actions projectName={projectName} /> : (
                <Notice tone="info" title="참여 중인 임상 프로젝트가 없습니다.">
                  <p>조직 관리 권한(구성원, 사용량, 감사 기록, 회사 지식)은 프로젝트 자료를 볼 수 있는 권한이 아닙니다. 프로젝트의 문서, 초안, 검토와 Mira 대화는 프로젝트 구성원으로 추가된 경우에만 사용할 수 있습니다.</p>
                </Notice>
              )}
              {ws.projects.length ? <MyQuestions multi={ws.projects.length > 1} /> : null}
              {ws.projects.length ? <MyActions multi={ws.projects.length > 1} /> : null}
              {coordinated.length ? <ProjectReviewWork projects={coordinated} /> : null}
              {ws.projects.length ? (
                <div className="grid grid-cols-1 gap-7 lg:grid-cols-2">
                  {assistantProjects.length || ws.conversations.length ? <RecentConversations projectName={projectName} /> : null}
                  <MyProjects ws={ws} />
                </div>
              ) : null}
              <Administration />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
