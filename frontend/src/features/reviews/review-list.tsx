// One compact list of formal review requests, shared by the global and project queues and the home page. Each row is one request on one
// exact draft version and opens that version in the Document & Review Workspace (never a newer one). Status, "my decision needed" and the
// decision come from the server record; nothing is inferred.
import { Link } from "react-router";
import type { ReviewRequest } from "@/lib/contracts";
import { dateTime, reviewStatus } from "@/lib/presentation";
import { EmptyState, StatusBadge } from "@/components/status";
import { reviewHref } from "./data";

export function ReviewRow({ q, projectName, superseded }: { q: ReviewRequest; projectName?: string; superseded?: boolean }) {
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1 border-b py-2.5 last:border-b-0">
      <div className="min-w-0 flex-1 basis-72 space-y-0.5">
        <Link to={reviewHref(q)} className="font-medium break-words hover:underline">{q.title}</Link>
        <p className="text-xs text-muted-foreground break-words">
          {projectName ? `${projectName} · ` : ""}{q.name ? `${q.name} · ` : ""}요청 {q.requestedBy ?? "—"} · {dateTime(q.createdAt)}
        </p>
        {q.scope ? <p className="line-clamp-2 text-xs"><span className="text-muted-foreground">검토 범위 </span>{q.scope}</p> : null}
        {q.status !== "open" && (q.decidedBy || q.decisionNote) ? (
          <p className="line-clamp-2 text-xs">
            <span className="text-muted-foreground">{q.status === "withdrawn" ? "철회" : "결정"}{q.decidedBy ? ` ${q.decidedBy}` : ""}{q.decidedAt ? ` · ${dateTime(q.decidedAt)}` : ""}{q.decisionNote ? " — " : ""}</span>
            {q.decisionNote}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {q.canDecide ? <StatusBadge value={{ label: "내 결정 필요", tone: "info" }} /> : null}
        <StatusBadge value={reviewStatus(q.status)} />
        {superseded ? <span className="text-xs text-muted-foreground">이후 요청 있음</span> : null}
      </div>
    </li>
  );
}

/** A titled section of requests; projectName resolves a request's project for cross-project lists. */
export function ReviewSection({ title, description, requests, empty, projectName, latest, id }: {
  title: string; description?: string; requests: ReviewRequest[]; empty: string; projectName?: (projectId?: string) => string | undefined;
  latest?: Map<string, ReviewRequest>; id?: string
}) {
  return (
    <section aria-labelledby={id} className="space-y-1">
      <h2 id={id} className="text-sm font-semibold">{title}{requests.length ? <span className="ml-1.5 font-normal text-muted-foreground">{requests.length}</span> : null}</h2>
      {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      {requests.length ? (
        <ul>{requests.map((q) => <ReviewRow key={q.id} q={q} projectName={projectName?.(q.projectId)} superseded={!!latest && latest.get(q.versionId)?.id !== q.id} />)}</ul>
      ) : <EmptyState title={empty} />}
    </section>
  );
}
