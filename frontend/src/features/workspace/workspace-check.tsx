// Stage A: same-origin data check. Reads the workspace and review queue through the Product API and shows them plainly; links open the
// existing /app screens. Not the redesigned My Workspace.
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, orgPath } from "@/lib/api";
import type { ReviewRequest } from "@/lib/contracts";
import { dateTime, reviewStatus } from "@/lib/presentation";
import { orgKey, useServerData } from "@/app/query-client";
import { useOrg } from "@/app/org";
import { ErrorMessage, Loading, StatusBadge } from "@/components/status";

export function WorkspaceCheck() {
  const { orgId, workspace } = useOrg();
  const reviewsQ = useQuery({ queryKey: orgKey(orgId, "reviews"), queryFn: () => api<{ requests: ReviewRequest[] }>(orgPath(orgId, "reviews")) });
  const reviews = useServerData(reviewsQ);
  if (!workspace) return <Loading />;
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">업무 공간 (데이터 연결 점검)</h1>
      <section>
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">프로젝트</h2>
        <ul className="space-y-1 text-sm">
          {workspace.projects.map((p) => <li key={p.id}><a className="underline-offset-4 hover:underline" href={`/app#/p/${p.id}/overview`}>{p.name}</a> <span className="text-muted-foreground">{p.protocol}</span></li>)}
          {!workspace.projects.length ? <li className="text-muted-foreground">참여 중인 프로젝트가 없습니다.</li> : null}
        </ul>
      </section>
      <section>
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">검토</h2>
        {reviewsQ.isError ? <ErrorMessage error={reviewsQ.error} /> : !reviews ? <Loading /> : (
          <ul className="space-y-1 text-sm">
            {reviews.requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2">
                <a className="underline-offset-4 hover:underline" href={`/app#/d/${r.versionId}`}>{r.title}</a>
                <StatusBadge value={reviewStatus(r.status)} />
                {r.canDecide ? <StatusBadge value={{ label: "내 결정 필요", tone: "warn" }} /> : null}
                <span className="text-xs text-muted-foreground">{dateTime(r.createdAt)}</span>
              </li>
            ))}
            {!reviews.requests.length ? <li className="text-muted-foreground">검토 요청이 없습니다.</li> : null}
          </ul>
        )}
      </section>
      <section>
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">대화 (폴링·입력 보존 점검)</h2>
        <ul className="space-y-1 text-sm">
          {workspace.conversations.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2">
              <Link className="underline-offset-4 hover:underline" to={`/c/${c.id}`}>{c.title}</Link>
              {c.status === "locked" ? <StatusBadge value={{ label: "잠김", tone: "bad", detail: c.status_reason ?? undefined }} /> : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
