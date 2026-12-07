// Review of one exact draft version, kept in separate parts: 공식 검토 (formal review requests, approval of this exact version or changes
// requested, withdrawal), 내용 검토 (a person's review note; not approval) and sharing a private draft with the project. Controls follow the
// server's flags (canDecide, canWithdraw) and the caller's project permissions; the server re-checks every action. Before a formal decision
// the material warnings of the required-content assessment stay in view. Release is not implemented and is not offered.
import { useState } from "react";
import type { Assessment, ReviewRequest, VersionMeta } from "@/lib/contracts";
import { TERMS, dateTime, reviewStatus } from "@/lib/presentation";
import { ErrorMessage, Notice, StatusBadge } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AssessmentSummary } from "./assessment";
import { useContentReview, useDecideReview, useRequestReview, useShareDraft, useWithdrawReview } from "./data";

function Confirm({ trigger, title, description, confirm, onConfirm, disabled, destructive }: {
  trigger: string; title: string; description: string; confirm: string; onConfirm: () => void; disabled?: boolean; destructive?: boolean
}) {
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant={destructive ? "outline" : "default"} disabled={disabled} />}>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <DialogClose render={<Button variant={destructive ? "destructive" : "default"} onClick={onConfirm} />}>{confirm}</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Decision({ q, versionId, projectId, assessment, onShowAssessment }: {
  q: ReviewRequest; versionId: string; projectId: string; assessment?: Assessment | null; onShowAssessment: () => void
}) {
  const [note, setNote] = useState("");
  const decide = useDecideReview(versionId, projectId);
  const id = `decision-${q.id}`;
  return (
    <div className="space-y-2 rounded-md border bg-muted/40 px-3 py-2.5">
      <p className="font-medium">이 버전에 대한 공식 결정</p>
      <AssessmentSummary a={assessment} />
      <Button variant="link" size="sm" className="h-auto px-0" onClick={onShowAssessment}>{TERMS.requiredContentCheck} 세부 보기</Button>
      <label htmlFor={id} className="block text-xs text-muted-foreground">결정 사유 (수정 요청 시 필수)</label>
      <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="무엇을 확인했는지, 무엇을 고쳐야 하는지 적어 주세요." />
      <div className="flex flex-wrap items-center gap-2">
        <Confirm trigger="이 버전 승인" title="이 버전을 공식 승인할까요?" confirm="이 버전 승인" disabled={decide.isPending}
          description="승인은 지금 보고 있는 이 정확한 버전에만 적용됩니다. 발행·배포·전송이 아니며, 승인한 뒤에는 이 버전에 새 검토를 요청할 수 없습니다."
          onConfirm={() => decide.mutate({ requestId: q.id, decision: "approved", note })} />
        <Button size="sm" variant="outline" disabled={decide.isPending || !note.trim()} onClick={() => decide.mutate({ requestId: q.id, decision: "changes_requested", note })}>
          {TERMS.changesRequested}
        </Button>
        {!note.trim() ? <span className="text-xs text-muted-foreground">수정 요청에는 사유가 필요합니다.</span> : null}
      </div>
      {decide.isError ? <ErrorMessage error={decide.error} /> : null}
    </div>
  );
}

function RequestRow({ q, versionId, projectId, assessment, onShowAssessment }: {
  q: ReviewRequest; versionId: string; projectId: string; assessment?: Assessment | null; onShowAssessment: () => void
}) {
  const withdraw = useWithdrawReview(versionId, projectId);
  return (
    <li className="space-y-1.5 border-b py-2.5 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge value={reviewStatus(q.status)} />
        {q.canDecide ? <StatusBadge value={{ label: "내 결정 필요", tone: "info" }} /> : null}
        <span className="text-xs text-muted-foreground">요청 {q.requestedBy ?? "—"} · {dateTime(q.createdAt)}</span>
      </div>
      {q.scope ? <p className="text-sm whitespace-pre-wrap"><span className="text-xs text-muted-foreground">검토 범위 </span>{q.scope}</p> : null}
      {q.decidedBy || q.decisionNote ? (
        <div className="text-sm">
          <p className="text-xs text-muted-foreground">{q.status === "withdrawn" ? "철회" : "결정"} {q.decidedBy ?? ""}{q.decidedAt ? ` · ${dateTime(q.decidedAt)}` : ""}</p>
          {q.decisionNote ? <p className="whitespace-pre-wrap">{q.decisionNote}</p> : null}
        </div>
      ) : null}
      {q.canDecide ? <Decision q={q} versionId={versionId} projectId={projectId} assessment={assessment} onShowAssessment={onShowAssessment} /> : null}
      {q.canWithdraw ? (
        <Confirm trigger="요청 철회" title="공식 검토 요청을 철회할까요?" confirm="요청 철회" destructive disabled={withdraw.isPending}
          description="철회한 요청은 결정할 수 없게 됩니다. 필요하면 이 버전에 다시 요청할 수 있습니다." onConfirm={() => withdraw.mutate(q.id)} />
      ) : null}
      {withdraw.isError ? <ErrorMessage error={withdraw.error} /> : null}
    </li>
  );
}

export function FormalReview({ requests, versionId, projectId, documentId, scope, actions, assessment, onShowAssessment }: {
  requests: ReviewRequest[]; versionId: string; projectId: string; documentId?: string; scope?: string; actions: string[];
  assessment?: Assessment | null; onShowAssessment: () => void
}) {
  const [reqScope, setReqScope] = useState("");
  const request = useRequestReview(versionId, projectId);
  const open = requests.find((q) => q.status === "open");
  const approved = requests.some((q) => q.status === "approved");
  const canShare = actions.includes("draft.share");
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Reviewer/QA가 이 정확한 버전을 공식 승인하거나 수정을 요청합니다. 승인은 이 버전에 대한 것이며 발행·배포·전송이 아닙니다.</p>
      {requests.length ? <ul>{requests.map((q) => <RequestRow key={q.id} q={q} versionId={versionId} projectId={projectId} assessment={assessment} onShowAssessment={onShowAssessment} />)}</ul>
        : <p className="text-muted-foreground">이 버전에 대한 공식 검토 요청이 없습니다.</p>}
      {approved ? <Notice tone="success">이 버전은 공식 승인되었습니다. 새 검토는 새 버전에 대해 요청합니다.</Notice>
        : open || !canShare ? null
        : scope === "user" ? <ShareDraft versionId={versionId} projectId={projectId} documentId={documentId} />
        : (
          <div className="space-y-2">
            <label htmlFor="review-scope" className="block text-xs text-muted-foreground">검토 범위나 요청 사항 (선택)</label>
            <Textarea id="review-scope" value={reqScope} onChange={(e) => setReqScope(e.target.value)} rows={2} placeholder="참고 문서를 하나하나 지정할 필요는 없습니다." />
            <Button size="sm" disabled={request.isPending} onClick={() => request.mutate(reqScope, { onSuccess: () => setReqScope("") })}>공식 검토 요청</Button>
            {request.isError ? <ErrorMessage error={request.error} /> : null}
          </div>
        )}
    </div>
  );
}

function ShareDraft({ versionId, projectId, documentId }: { versionId: string; projectId: string; documentId?: string }) {
  const share = useShareDraft(versionId, projectId);
  if (!documentId) return <p className="text-xs text-muted-foreground">이 초안의 공유 정보를 확인할 수 없습니다.</p>;
  return (
    <div className="space-y-2">
      <p className="text-sm">비공개 초안입니다. 공식 검토를 요청하려면 먼저 프로젝트에 공유하세요.</p>
      <Confirm trigger="프로젝트에 공유" title="이 초안을 프로젝트에 공유할까요?" confirm="공유" disabled={share.isPending}
        description="공유 범위는 근거 자료의 범위를 넘지 않습니다 (기관 자료에서 나온 초안은 해당 기관 범위). 공유한 뒤에는 이 버전에 공식 검토를 요청할 수 있습니다."
        onConfirm={() => share.mutate(documentId)} />
      {share.isError ? <ErrorMessage error={share.error} /> : null}
    </div>
  );
}

export function ContentReview({ v, versionId, projectId, actions }: { v: VersionMeta; versionId: string; projectId: string; actions: string[] }) {
  const [note, setNote] = useState("");
  const record = useContentReview(versionId, projectId);
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">내용 검토 기록은 검토 의견을 남기는 것이며 공식 승인이 아닙니다. 문서를 열었다는 것만으로 검토한 것으로 기록되지 않습니다.</p>
      {v.reviews.length ? <ul className="space-y-2">{v.reviews.map((r, k) => (
        <li key={k} className="text-sm"><p className="text-xs text-muted-foreground">{r.email ?? "—"} · {dateTime(r.at)}</p>{r.note ? <p className="whitespace-pre-wrap">{r.note}</p> : null}</li>
      ))}</ul> : <p className="text-muted-foreground">기록된 내용 검토가 없습니다.</p>}
      {actions.includes("draft.review") ? (
        <div className="space-y-2">
          <label htmlFor="content-review" className="sr-only">내용 검토 의견</label>
          <Textarea id="content-review" value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="검토 의견 (내용 검토 기록이며 공식 승인이 아닙니다)" />
          <Button size="sm" variant="outline" disabled={record.isPending} onClick={() => record.mutate(note, { onSuccess: () => setNote("") })}>내용 검토 기록</Button>
          {record.isError ? <ErrorMessage error={record.error} /> : null}
        </div>
      ) : null}
    </div>
  );
}
