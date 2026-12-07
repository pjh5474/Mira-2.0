// 검토 요청 (global) and a project's 검토 (project-scoped): the existing review queues, kept in separate parts so a decision required from
// me is never mixed with a request I made. Decisions themselves happen on the exact version in the Document & Review Workspace.
import { Link, useParams } from "react-router";
import type { ReviewRequest } from "@/lib/contracts";
import { useOrg } from "@/app/org";
import { useCurrentData } from "@/app/query-client";
import { PageHeader } from "@/components/page";
import { ErrorMessage, Loading, Notice } from "@/components/status";
import { latestPerVersion, toDecide, useMyReviews, useProjectReviews } from "./data";
import { ReviewSection } from "./review-list";

const ABOUT = "공식 검토는 초안의 정확한 한 버전에 대한 Reviewer/QA의 결정입니다. 승인은 그 버전에만 적용되며 발행·배포·전송이 아닙니다. 결정은 문서를 열어 검토 패널에서 합니다.";
const order = (rs: ReviewRequest[]) => [...rs].sort((a, b) => Number(b.status === "open") - Number(a.status === "open") || b.createdAt - a.createdAt);

/** /reviews : decisions required from me, then the requests I made (server-filtered queue, open first, at most 200). */
export function ReviewQueue() {
  const { workspace } = useOrg();
  const q = useMyReviews();
  const projects = workspace?.projects ?? [];
  const approver = projects.some((p) => p.actions?.includes("draft.approve"));
  const name = (pid?: string) => projects.find((p) => p.id === pid)?.name;
  const data = useCurrentData(q); // SD-01: confirmed since this page opened
  const rs = data ?? [];
  const decide = toDecide(rs);
  const mine = order(rs.filter((r) => r.mine));
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="검토 요청" meta={<span>{ABOUT}</span>} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl space-y-6 px-6 py-5">
          {q.isError ? <ErrorMessage error={q.error} /> : !data ? <Loading /> : (
            <>
              {approver || decide.length ? <ReviewSection id="decide" title="내 결정 필요" requests={decide} projectName={name}
                description="내가 결정할 수 있는 열린 요청입니다 (요청자와 초안 작성자는 결정할 수 없습니다)." empty="지금 결정할 공식 검토가 없습니다." /> : null}
              <ReviewSection id="requested" title="내가 요청한 검토" requests={mine} projectName={name} latest={latestPerVersion(mine)}
                description="상태는 요청마다 기록된 것이며, 그 버전에만 해당합니다." empty="내가 요청한 공식 검토가 없습니다." />
              {rs.length >= 200 ? <Notice tone="info">최대 200건까지 표시합니다. 열린 요청이 먼저 표시됩니다.</Notice> : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** /p/:projectId/reviews : the project's queue (every request the caller may read in the project), same parts plus the rest. */
export function ProjectReviewQueue() {
  const { projectId = "" } = useParams();
  const { workspace } = useOrg();
  const project = workspace?.projects.find((p) => p.id === projectId);
  const q = useProjectReviews(projectId);
  const data = useCurrentData(q); // SD-01: confirmed since this page opened
  const rs = data ?? [];
  const decide = toDecide(rs);
  const mine = order(rs.filter((r) => r.mine));
  const others = order(rs.filter((r) => !r.mine && !(r.status === "open" && r.canDecide)));
  const latest = latestPerVersion(rs);
  return (
    <div className="flex h-full flex-col">
      <PageHeader crumbs={[{ label: project?.name ?? "프로젝트", to: project ? `/p/${projectId}/overview` : undefined }, { label: "검토" }]}
        title="프로젝트 검토" meta={<span>{ABOUT}</span>} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl space-y-6 px-6 py-5">
          {q.isError ? <ErrorMessage error={q.error} /> : !data ? <Loading /> : (
            <>
              {project?.actions?.includes("draft.approve") || decide.length
                ? <ReviewSection id="decide" title="내 결정 필요" requests={decide} empty="지금 결정할 공식 검토가 없습니다." /> : null}
              {project?.actions?.includes("draft.share") || mine.length
                ? <ReviewSection id="requested" title="내가 요청한 검토" requests={mine} latest={latest} empty="이 프로젝트에서 내가 요청한 공식 검토가 없습니다." /> : null}
              <ReviewSection id="project" title="프로젝트의 다른 검토" requests={others} latest={latest}
                description="내가 볼 수 있는 초안의 요청만 표시됩니다." empty="다른 공식 검토 요청이 없습니다." />
              <p className="text-xs text-muted-foreground">초안 목록과 등록 문서는 <Link className="text-primary hover:underline" to={`/p/${projectId}/documents`}>프로젝트 문서</Link>에 있습니다. <Link className="text-primary hover:underline" to="/reviews">내 검토 요청 전체</Link></p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
