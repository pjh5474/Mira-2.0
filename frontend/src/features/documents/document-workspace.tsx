// Document & Review Workspace (Stage B D4, Stage C increment 3): one exact draft version, document first. The extracted text of the draft is
// visible by default for a reader whose role allows the review view; the review panel beside it (a drawer below 1280 px) holds the
// required-content assessment, formal review, content review and the draft's sources and record. The same page serves authors, CRA users
// and formal reviewers; what each can do follows the server's permissions and flags. The version in the address is the version shown:
// nothing here redirects to a newer or different one.
import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router";
import { ArrowLeft, Download, PanelRight, PanelRightClose } from "lucide-react";
import type { ReviewText } from "@/lib/contracts";
import { TERMS, documentScope, draftNotice, partLabel, reviewStatus } from "@/lib/presentation";
import { WIDE, useMedia } from "@/lib/use-media";
import { cn } from "@/lib/utils";
import { useOrg } from "@/app/org";
import { orgKey, useCurrentData } from "@/app/query-client";
import { PageHeader, type Crumb } from "@/components/page";
import { EmptyState, ErrorMessage, Loading, Notice, StatusBadge, TechnicalDetail } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { AssessmentDetail, AssessmentSummary, flagged } from "./assessment";
import { ContentReview, FormalReview } from "./review";
import { ApiError } from "@/lib/api";
import { exportHref, useDraftPreview, useProjectDocuments, useProjectOverview, useReviewText, useVersionMeta, useVersionReviews } from "./data";
import { Compare, VersionPanel, useLifecycle } from "./lifecycle";

export function DocumentRoute() {
  const { versionId = "" } = useParams();
  return <DocumentWorkspace key={versionId} versionId={versionId} />;
}

/** The extracted text: real paragraph breaks and story-part boundaries; no inferred headings, tables or layout. */
function DocumentText({ t, focus }: { t: ReviewText; focus?: string[] | null }) {
  // "문서에서 보기" from the required-content check: the first paragraph with the value (else with one of its dates, numbers or identifiers).
  const n = (x: string) => x.normalize("NFKC").replace(/\s+/g, " ").toLowerCase();
  const target = (() => {
    if (!focus?.length || !t.parts) return null;
    for (const term of focus) for (const [k, p] of t.parts.entries()) { const i = p.text.split("\n").findIndex((l) => n(l).includes(n(term))); if (i >= 0) return `${k}:${i}`; }
    return null;
  })();
  useEffect(() => { if (target) document.getElementById("doc-focus")?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [target]);
  if (!t.parts) return <Notice tone="info">이 형식은 본문 텍스트를 표시하지 않습니다. 원본은 권한이 있으면 내보내기로 확인할 수 있습니다.</Notice>;
  const parts = [...t.parts].sort((a, b) => Number(b.part === "body") - Number(a.part === "body"));
  return (
    <div className="space-y-6">
      {t.skipped?.length ? (
        <Notice tone="warning" title="문서 일부를 읽지 못했습니다">
          <ul className="list-disc pl-4">{t.skipped.map((s, k) => <li key={k}>{s.name} ({s.reason})</li>)}</ul>
        </Notice>
      ) : null}
      {focus?.length && !target ? <Notice tone="info">이 값의 위치를 추출된 텍스트에서 찾지 못했습니다.</Notice> : null}
      {parts.map((p, k) => {
        const at = t.parts!.indexOf(p);
        const paras = p.text.replace(/\n+$/, "").split("\n");
        return (
          <section key={k} aria-label={partLabel(p.part)} className={cn(p.part !== "body" && "border-t pt-4")}>
            <h2 className="mb-2 text-xs font-medium text-muted-foreground">{partLabel(p.part)}{parts.filter((x) => x.part === p.part).length > 1 ? ` · ${p.name}` : ""}</h2>
            <div className="text-(length:--text-document) leading-relaxed">
              {paras.map((line, i) => line.trim() ? <p key={i} id={target === `${at}:${i}` ? "doc-focus" : undefined}
                className={cn("py-0.5 whitespace-pre-wrap", target === `${at}:${i}` && "rounded-sm bg-yellow-100 ring-2 ring-yellow-300 dark:bg-yellow-900/40")}>{line}</p> : <div key={i} aria-hidden className="h-3" />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** An object URL for the rendered preview's bytes while they are shown; revoked when they change or the page closes. None without bytes. */
function useObjectUrl(blob?: Blob) {
  const [url, setUrl] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    setUrl({ blob, url: u });
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return blob && url?.blob === blob ? url.url : undefined;
}

const MISSING: Record<string, string> = {
  not_generated: "이 초안은 문서 작성 실행으로 만들어지지 않아 렌더링된 보기가 없습니다.",
  not_rendered: "이 초안의 작성 실행에서 렌더링된 보기가 만들어지지 않았습니다 (렌더링 실패, 지원하지 않는 형식이거나 이전 실행)."
};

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

  const qc = useQueryClient();
  const meta = useVersionMeta(versionId);
  const overview = useProjectOverview(projectId);
  const documents = useProjectDocuments(projectId);
  const reviews = useVersionReviews(versionId);
  // SD-01: every entry to this page (a link, Back, a restored route) re-checks current access before anything of the draft is shown. The
  // checks are the lightweight reads (version meta: the server's per-version access check with no audited view; the project overview: role
  // and actions; the project's permission-filtered document list); until all three have answered since this page opened, nothing protected
  // is rendered, cached or not. The extracted text (an audited review view) is not read again for that: it is shown from this session's
  // cache only after the current checks pass and only if it is the text of this exact version (same SHA-256).
  const v = useCurrentData(meta);
  const ov = useCurrentData(overview);
  const list = useCurrentData(documents);
  const requestsData = useCurrentData(reviews);
  const actions = ov?.me.actions ?? [];
  const canRead = actions.includes("draft.review") || actions.includes("draft.export");
  // The project in the address is only a hint: the page shows project context (name, role, permissions, scope) and reads the text only
  // once the project's own authorized document list contains this exact version, or (an earlier version of a working document; the list
  // holds each document's latest version) the document's own server-checked version history places it in a listed document of this project.
  const lifeQ = useLifecycle(versionId);
  const life = useCurrentData(lifeQ);
  const [cmp, setCmp] = useState<[string, string] | null>(null);
  const listed = list?.find((d) => d.version.id === versionId);
  const lifeV = life?.versions.find((x) => x.id === versionId);
  const sameDoc = !listed && lifeV && life!.document.projectId === projectId ? list?.find((d) => d.id === life!.document.id) : undefined;
  const doc = listed ?? (sameDoc && lifeV ? { ...sameDoc, version: { id: lifeV.id, seq: lifeV.seq, name: lifeV.name, sha256: lifeV.sha256, size: lifeV.size } } : undefined);
  const authorized = !!v && !!ov && !!doc && v.kind === "draft" && (!doc.version.sha256 || doc.version.sha256 === v.sha256);
  // OWN-01: the rendered view (LibreOffice PDF from the Writer's run, these exact bytes) is the primary view; the extracted text is the second
  // view, and the one shown when no rendering exists. Each is an audited review view, read only when shown.
  const [mode, setMode] = useState<"preview" | "text">("preview");
  const [focus, setFocus] = useState<string[] | null>(null);
  const preview = useDraftPreview(versionId, authorized && canRead && mode === "preview");
  const missing = preview.error instanceof ApiError && preview.error.status === 404 && preview.error.reason && MISSING[preview.error.reason] ? preview.error.reason : null;
  const showText = mode === "text" || !!missing;
  const text = useReviewText(versionId, authorized && canRead && showText);
  const mismatch = !!text.data && !!v && text.data.sha256 !== v.sha256;
  const body = authorized && canRead && !text.isError && !mismatch ? text.data : undefined;
  const previewMismatch = !!preview.data && !!v && preview.data.sha256 !== v.sha256;
  const rendered = authorized && canRead && !preview.isError && !previewMismatch ? preview.data : undefined;
  const previewUrl = useObjectUrl(rendered?.blob);
  // On a denial (any check failed, the version is not in the project's readable list, or the role no longer reads drafts) the cached text of
  // this version is discarded, so no later render or late response of an earlier context can show it.
  const denied = meta.isError || overview.isError || documents.isError || (!!list && !doc) || (!!ov && !canRead) || mismatch || previewMismatch;
  useEffect(() => {
    if (!denied) return;
    qc.removeQueries({ queryKey: orgKey(orgId, "version", versionId, "review-text") });
    qc.removeQueries({ queryKey: orgKey(orgId, "version", versionId, "preview") });
  }, [denied, qc, orgId, versionId]);

  // Opens the panel (or the drawer) at a section without changing anything.
  const show = (section: string) => {
    if (wide) setPanel(true); else setDrawer(true);
    setTimeout(() => document.getElementById(section)?.scrollIntoView({ block: "start", behavior: "smooth" }), wide ? 50 : 350);
  };

  const project = doc ? ov?.project : undefined;
  const site = doc?.site_id ? ov?.sites.find((s) => s.id === doc.site_id) : undefined;
  const title = doc?.title ?? v?.name ?? "문서";
  const crumbs: Crumb[] = [
    { label: project?.name ?? "프로젝트", to: project ? `/p/${projectId}/overview` : undefined },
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
  if (!v || !ov || !list || (!listed && !life && !lifeQ.isError)) return <div className="p-6" data-access-check><Loading what="현재 접근 권한을 확인하는 중" /></div>;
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
  const requests = requestsData ?? [];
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
      {life ? (
        <Section id="panel-versions" title="버전 · Judge 검토 · 수정">
          <VersionPanel versionId={versionId} projectId={projectId} life={life} compareWith={(a, b) => setCmp([a, b])} />
        </Section>
      ) : null}
      <Section id="panel-assessment" title={TERMS.requiredContentCheck}>
        <AssessmentSummary a={a} />
        <AssessmentDetail a={a} onLocate={canRead ? (terms) => { setMode("text"); setFocus(terms); } : undefined}
          onSources={() => document.getElementById("panel-info")?.scrollIntoView({ block: "start", behavior: "smooth" })} />
      </Section>
      <Section id="panel-formal" title={TERMS.formalReview}>
        {reviews.isError ? <ErrorMessage error={reviews.error} /> : !requestsData ? <Loading /> : (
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
            {life && canRead && life.versions.length > 1 && !cmp ? (
              <Button variant="outline" size="sm" onClick={() => setCmp([lifeV?.parentVersionId ?? life.versions.find((x) => x.id !== versionId)!.id, versionId])}>
                이전 버전과 비교
              </Button>
            ) : null}
            {life && canRead && cmp ? <Compare life={life} a={cmp[0]} b={cmp[1]} onChange={(a, b) => setCmp([a, b])} onClose={() => setCmp(null)} /> : null}
            {cmp ? null : canRead ? (
              <div role="group" aria-label="본문 보기 방식" className="inline-flex rounded-md border p-0.5 text-sm">
                {([["preview", "문서 보기"], ["text", "추출된 텍스트"]] as const).map(([m, label]) => (
                  <button key={m} type="button" aria-pressed={(showText ? "text" : "preview") === m} disabled={m === "preview" && !!missing}
                    onClick={() => setMode(m)} className={cn("rounded-sm px-2.5 py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:text-muted-foreground disabled:opacity-60",
                      (showText ? "text" : "preview") === m ? "bg-secondary font-medium" : "hover:bg-accent")}>{label}</button>
                ))}
              </div>
            ) : null}
            {cmp ? null : !canRead ? <Notice tone="info">이 역할로는 초안 본문을 볼 수 없습니다. 점검 결과와 검토 기록은 검토 패널에서 볼 수 있습니다.</Notice>
              : !showText ? (
                preview.isError ? (
                  <Notice tone="danger" title="렌더링된 보기를 표시하지 않습니다.">
                    <p>{preview.error instanceof ApiError && preview.error.status === 410 ? "저장된 렌더링이 이 버전과 일치하는지 확인할 수 없습니다." : "렌더링된 보기를 불러오지 못했습니다."} 추출된 텍스트로 볼 수 있습니다.</p>
                    <Button variant="outline" size="sm" className="mt-1" onClick={() => setMode("text")}>추출된 텍스트 보기</Button>
                    <TechnicalDetail summary="서버 응답">{preview.error instanceof ApiError ? preview.error.serverMessage : String(preview.error)}</TechnicalDetail>
                  </Notice>
                ) : previewMismatch ? <Notice tone="danger">받은 렌더링이 이 버전과 일치하지 않아 표시하지 않습니다. 새로 고친 뒤 다시 여세요.</Notice>
                : !previewUrl ? <Loading what="문서 보기 불러오는 중" />
                : (
                  <figure className="space-y-2" data-rendered-preview>
                    <iframe src={previewUrl} title={`${title} (렌더링된 보기)`} className="h-[78vh] min-h-96 w-full rounded-md border bg-white" />
                    <figcaption className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>LibreOffice로 렌더링한 보기입니다. Microsoft Word와 쪽 나눔·글꼴·간격이 다를 수 있으며, 이 보기는 원본이 아닙니다. 원본 문서는 DOCX입니다{actions.includes("draft.export") ? " (DOCX 내보내기, 기록됨)" : ""}.</span>
                      <a href={previewUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">새 탭에서 열기</a>
                    </figcaption>
                  </figure>
                )
              ) : <>
                {missing ? <Notice tone="info">{MISSING[missing]} 추출된 텍스트를 표시합니다.</Notice> : null}
                <p className="text-xs text-muted-foreground">
                  추출된 텍스트입니다. 원본 문서의 서식·표·위치·이미지·주석은 표시되지 않으며, 표의 칸은 한 줄씩 나뉘어 보입니다. 원본과 같은 모양의 문서가 아닙니다.
                  {actions.includes("draft.export") ? " 원본은 DOCX 내보내기로 확인하세요 (기록됨)." : ""}
                </p>
              </>}
            {cmp || !canRead || !showText ? null
              : text.isError ? <ErrorMessage error={text.error} />
              : mismatch ? <Notice tone="danger">받은 본문이 이 버전과 일치하지 않아 표시하지 않습니다. 새로 고친 뒤 다시 여세요.</Notice>
              : !body ? <Loading what="본문 불러오는 중" />
              : <article aria-label="초안 본문 (추출된 텍스트)"><DocumentText t={body} focus={focus} /></article>}
            {canRead && showText && body && !body.parts?.some((p) => p.text.trim()) && body.parts ? <EmptyState title="표시할 본문 텍스트가 없습니다." /> : null}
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
