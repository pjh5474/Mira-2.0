// Document & Review Workspace (Stage B D4, Stage C increment 3): one exact draft version, document first. The extracted text of the draft is
// visible by default for a reader whose role allows the review view; the review panel beside it (a drawer below 1280 px) holds the
// required-content assessment, formal review, content review and the draft's sources and record. The same page serves authors, CRA users
// and formal reviewers; what each can do follows the server's permissions and flags. The version in the address is the version shown:
// nothing here redirects to a newer or different one.
import { useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { ArrowLeft, Download, PanelRight, PanelRightClose } from "lucide-react";
import type { ReviewText } from "@/lib/contracts";
import { TERMS, documentScope, draftNotice, partLabel, reviewStatus } from "@/lib/presentation";
import { WIDE, useMedia } from "@/lib/use-media";
import { cn } from "@/lib/utils";
import { useOrg } from "@/app/org";
import { PageHeader, type Crumb } from "@/components/page";
import { EmptyState, ErrorMessage, Loading, Notice, StatusBadge, TechnicalDetail } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { AssessmentDetail, AssessmentSummary, flagged } from "./assessment";
import { ContentReview, FormalReview } from "./review";
import { exportHref, useProjectDocuments, useProjectOverview, useReviewText, useVersionMeta, useVersionReviews } from "./data";

export function DocumentRoute() {
  const { versionId = "" } = useParams();
  return <DocumentWorkspace key={versionId} versionId={versionId} />;
}

/** The extracted text: real paragraph breaks and story-part boundaries; no inferred headings, tables or layout. */
function DocumentText({ t }: { t: ReviewText }) {
  if (!t.parts) return <Notice tone="info">이 형식은 본문 텍스트를 표시하지 않습니다. 원본은 권한이 있으면 내보내기로 확인할 수 있습니다.</Notice>;
  const parts = [...t.parts].sort((a, b) => Number(b.part === "body") - Number(a.part === "body"));
  return (
    <div className="space-y-6">
      {t.skipped?.length ? (
        <Notice tone="warning" title="문서 일부를 읽지 못했습니다">
          <ul className="list-disc pl-4">{t.skipped.map((s, k) => <li key={k}>{s.name} ({s.reason})</li>)}</ul>
        </Notice>
      ) : null}
      {parts.map((p, k) => {
        const paras = p.text.replace(/\n+$/, "").split("\n");
        return (
          <section key={k} aria-label={partLabel(p.part)} className={cn(p.part !== "body" && "border-t pt-4")}>
            <h2 className="mb-2 text-xs font-medium text-muted-foreground">{partLabel(p.part)}{parts.filter((x) => x.part === p.part).length > 1 ? ` · ${p.name}` : ""}</h2>
            <div className="text-(length:--text-document) leading-relaxed">
              {paras.map((line, i) => line.trim() ? <p key={i} className="py-0.5 whitespace-pre-wrap">{line}</p> : <div key={i} aria-hidden className="h-3" />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const Section = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section id={id} aria-label={title} className="scroll-mt-2 space-y-2 border-b px-4 py-3 last:border-b-0">
    <h2 className="text-sm font-semibold">{title}</h2>{children}
  </section>
);

function DocumentWorkspace({ versionId }: { versionId: string }) {
  const { projectId = "" } = useParams();
  const [search] = useSearchParams();
  const fromConversation = search.get("c");
  const { orgId } = useOrg();
  const wide = useMedia(WIDE);
  const [panel, setPanel] = useState(true);
  const [drawer, setDrawer] = useState(false);

  const meta = useVersionMeta(versionId);
  const overview = useProjectOverview(projectId);
  const documents = useProjectDocuments(projectId);
  const reviews = useVersionReviews(versionId);
  const actions = overview.data?.me.actions ?? [];
  const canRead = actions.includes("draft.review") || actions.includes("draft.export");
  const v = meta.isError ? undefined : meta.data;
  // The project in the address is only a hint: the page shows project context (name, role, permissions, scope) and reads the text only
  // once the project's own authorized document list contains this exact version. Drafts are always version 1 and the list holds every
  // document the caller may read, so a draft that is not there does not belong to this project (or is not readable).
  const doc = documents.data?.find((d) => d.version.id === versionId);
  const text = useReviewText(versionId, !!v && v.kind === "draft" && !!doc && canRead);

  // Opens the panel (or the drawer) at a section without changing anything.
  const show = (section: string) => {
    if (wide) setPanel(true); else setDrawer(true);
    setTimeout(() => document.getElementById(section)?.scrollIntoView({ block: "start", behavior: "smooth" }), wide ? 50 : 350);
  };

  const project = doc ? overview.data?.project : undefined;
  const site = doc?.site_id ? overview.data?.sites.find((s) => s.id === doc.site_id) : undefined;
  const title = doc?.title ?? v?.name ?? "문서";
  const crumbs: Crumb[] = [
    { label: project?.name ?? "프로젝트", to: project && actions.includes("assistant.use") ? `/p/${projectId}/conversations` : undefined },
    fromConversation && project ? { label: "대화", to: `/p/${projectId}/conversations/${fromConversation}` } : { label: "문서", to: project ? `/p/${projectId}/documents` : undefined },
    { label: doc?.version.seq ? `v${doc.version.seq}` : "버전" }
  ];

  if (meta.isError) return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={crumbs} title="문서" />
      <div className="mx-auto w-full max-w-(--document-max-width) p-6"><ErrorMessage error={meta.error} /></div>
    </div>
  );
  if (overview.isError || documents.isError) return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: "프로젝트" }, { label: "문서" }]} title={v?.name ?? "문서"} />
      <div className="mx-auto w-full max-w-(--document-max-width) p-6"><ErrorMessage error={overview.error ?? documents.error} /></div>
    </div>
  );
  if (!v || overview.isPending || documents.isPending) return <div className="p-6"><Loading /></div>;
  if (!doc) return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: "문서" }]} title="문서를 찾을 수 없습니다" />
      <div className="mx-auto w-full max-w-(--document-max-width) space-y-3 p-6">
        <Notice tone="warning">이 프로젝트의 문서에서 이 버전을 찾을 수 없습니다. 다른 프로젝트의 링크이거나 볼 수 없는 문서일 수 있습니다. 검토 요청이나 내 업무에서 다시 여세요.</Notice>
        <Button variant="outline" size="sm" nativeButton={false} render={<Link to="/" />}>내 업무로</Button>
      </div>
    </div>
  );
  if (v.kind !== "draft") return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={crumbs} title={title} />
      <div className="mx-auto w-full max-w-(--document-max-width) space-y-3 p-6">
        <Notice tone="info">이 화면은 초안 검토용입니다. 등록된 문서는 프로젝트 문서에서 내려받습니다.</Notice>
        <Link className="text-primary hover:underline" to={`/p/${projectId}/documents`}>프로젝트 문서</Link>
      </div>
    </div>
  );

  const a = v.meta?.assessment ?? null;
  const requests = reviews.data ?? [];
  const openRequest = requests.find((q) => q.status === "open");
  const status = draftNotice(v.notice);
  const f = flagged(a);

  const panelBody = (
    <div>
      <nav aria-label="검토 패널 바로가기" className="flex flex-wrap gap-x-3 gap-y-1 border-b px-4 py-2 text-xs">
        {[["panel-assessment", TERMS.requiredContentCheck], ["panel-formal", TERMS.formalReview], ["panel-content", TERMS.contentReview], ["panel-info", "자료·기록"]].map(([id, label]) => (
          <button key={id} type="button" className="rounded-sm text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring outline-none"
            onClick={() => document.getElementById(id!)?.scrollIntoView({ block: "start", behavior: "smooth" })}>{label}</button>
        ))}
      </nav>
      <Section id="panel-assessment" title={TERMS.requiredContentCheck}>
        <AssessmentSummary a={a} />
        <AssessmentDetail a={a} />
      </Section>
      <Section id="panel-formal" title={TERMS.formalReview}>
        {reviews.isError ? <ErrorMessage error={reviews.error} /> : !reviews.data ? <Loading /> : (
          <FormalReview requests={requests} versionId={versionId} projectId={projectId} documentId={doc?.id} scope={doc?.scope} actions={actions}
            assessment={a} onShowAssessment={() => document.getElementById("panel-assessment")?.scrollIntoView({ block: "start", behavior: "smooth" })} />
        )}
      </Section>
      <Section id="panel-content" title={TERMS.contentReview}>
        <ContentReview v={v} versionId={versionId} projectId={projectId} actions={actions} />
      </Section>
      <Section id="panel-info" title="자료·기록">
        <div>
          <h3 className="text-xs font-medium text-muted-foreground">{TERMS.writerInputs}</h3>
          {v.derivedFrom.length ? <ul className="mt-1 space-y-0.5">{v.derivedFrom.map((d) => <li key={d.versionId}>{d.name ?? "(볼 수 없는 자료)"}</li>)}</ul> : <p className="text-muted-foreground">기록 없음</p>}
          <p className="mt-1 text-xs text-muted-foreground">전달된 자료를 Writer가 실제로 읽거나 사용했다는 뜻은 아닙니다.</p>
        </div>
        {v.meta?.writerNotes ? <div>
          <h3 className="text-xs font-medium text-muted-foreground">Writer 메모 (Writer 자체 기록)</h3>
          <p className="mt-1 whitespace-pre-wrap">{v.meta.writerNotes}</p>
        </div> : null}
        {v.meta?.simulated ? <p className="text-xs text-muted-foreground">시뮬레이션 실행으로 만든 초안입니다. 모델은 실행되지 않았습니다.</p> : null}
        <TechnicalDetail>
          <dl className="space-y-0.5">
            <div>파일 {v.name} · {v.size.toLocaleString()} bytes</div>
            <div>버전 {versionId}{doc ? ` · 문서 ${doc.id}` : ""}</div>
            <div>SHA-256 {v.sha256}</div>
            {v.meta?.writerInstructions ? <div>Writer 지시문 {v.meta.writerInstructions.version} · {v.meta.writerInstructions.sha256}</div> : null}
            {v.meta?.approval?.contractSha256 ? <div>승인된 실행 조건 다이제스트 {v.meta.approval.contractSha256}</div> : null}
            {v.meta?.runId ? <div>문서 작성 실행 {v.meta.runId}</div> : null}
            {v.derivedFrom.map((d) => <div key={d.versionId}>자료 {d.name ?? "—"} · {d.versionId} · {d.sha256 ?? "—"}</div>)}
            {v.notice ? <div>서버 상태 문구: {v.notice}</div> : null}
          </dl>
        </TechnicalDetail>
      </Section>
    </div>
  );

  const showPanel = wide && panel;
  return (
    <div className="flex h-full">
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader crumbs={crumbs} title={title}
          meta={<>
            <StatusBadge value={status} />
            {openRequest ? <StatusBadge value={{ ...reviewStatus("open"), label: "공식 검토 대기" }} /> : null}
            {a?.needsAttention ? <StatusBadge value={{ label: "확인 필요", tone: "warning" }} /> : null}
            {v.meta?.simulated ? <StatusBadge value={{ label: TERMS.simulated, tone: "neutral" }} icon="dashed" /> : null}
            {doc ? <StatusBadge value={documentScope(doc.scope, site ? `${site.site_number} ${site.institution_name}` : null)} icon={doc.scope === "user" ? "lock" : undefined} /> : null}
            {doc?.blinded ? <StatusBadge value={{ label: `${TERMS.unblinded} 전용`, tone: "warning" }} icon="lock" /> : null}
            <span>{doc?.version.seq ? `v${doc.version.seq} · ` : ""}{v.name}</span>
          </>}
          actions={<>
            {fromConversation ? <Button variant="ghost" size="sm" nativeButton={false} render={<Link to={`/p/${projectId}/conversations/${fromConversation}`} />}><ArrowLeft />대화로</Button> : null}
            {actions.includes("draft.export") ? (
              <Button variant="outline" size="sm" nativeButton={false} render={<a href={exportHref(orgId, versionId)} />} title="권한이 필요하며 내보내기는 기록됩니다">
                <Download />DOCX 내보내기
              </Button>
            ) : null}
            <Button variant="ghost" size="icon-sm" aria-label={wide ? (panel ? "검토 패널 닫기" : "검토 패널 열기") : "검토 패널 열기"} aria-pressed={wide ? panel : drawer}
              onClick={() => (wide ? setPanel((o) => !o) : setDrawer(true))}>{showPanel ? <PanelRightClose /> : <PanelRight />}</Button>
          </>} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-(--document-max-width) space-y-4 px-6 py-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border bg-muted/40 px-3 py-2 text-sm">
              <span className="font-medium">{TERMS.requiredContentCheck}</span>
              {!a ? <span className="text-muted-foreground">결과 없음</span>
                : a.needsAttention ? <StatusBadge value={{ label: f.length ? `확인 필요 · ${f.length}개 항목` : "확인 필요", tone: "warning" }} />
                : !a.contract ? <StatusBadge value={{ label: "이전 형식 · 모두 확인 필요", tone: "warning" }} />
                : <span className="text-muted-foreground">표시된 항목 없음 (통과 아님)</span>}
              <span className="text-muted-foreground">·</span>
              <span className="font-medium">{TERMS.formalReview}</span>
              <span className="text-muted-foreground">{openRequest ? "검토 대기" : requests.length ? reviewStatus(requests[0]!.status).label : "요청 없음"}</span>
              <Button variant="link" size="sm" className="ml-auto h-auto px-0" onClick={() => show("panel-assessment")}>점검 결과 보기</Button>
            </div>
            <p className="text-xs text-muted-foreground">
              추출된 텍스트입니다. 원본 문서의 서식·표·위치·이미지·주석은 표시되지 않으며, 표의 칸은 한 줄씩 나뉘어 보입니다. 원본과 같은 모양의 문서가 아닙니다.
              {actions.includes("draft.export") ? " 원본은 DOCX 내보내기로 확인하세요 (기록됨)." : ""}
            </p>
            {!canRead ? <Notice tone="info">이 역할로는 초안 본문을 볼 수 없습니다. 점검 결과와 검토 기록은 검토 패널에서 볼 수 있습니다.</Notice>
              : text.isError ? <ErrorMessage error={text.error} />
              : !text.data ? <Loading what="본문 불러오는 중" />
              : <article aria-label="초안 본문 (추출된 텍스트)"><DocumentText t={text.data} /></article>}
            {canRead && text.data && !text.data.parts?.some((p) => p.text.trim()) && text.data.parts ? <EmptyState title="표시할 본문 텍스트가 없습니다." /> : null}
          </div>
        </div>
      </div>
      {showPanel ? <aside aria-label="검토 패널" className="w-(--review-panel-width) shrink-0 overflow-y-auto border-l bg-background">{panelBody}</aside> : null}
      {!wide ? (
        <Sheet open={drawer} onOpenChange={setDrawer}>
          <SheetContent side="right" className="w-(--review-panel-width) max-w-full overflow-y-auto p-0 data-[side=right]:sm:max-w-(--review-panel-width)">
            <SheetTitle className="px-4 pt-4">검토 패널</SheetTitle>
            {panelBody}
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}
