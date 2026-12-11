// One Writer proposal in the thread (Stage B D3): 제안 → 실행 조건 → 승인 → 작성 → 결과. What is shown follows the current state. Before
// approval every decision-relevant condition of the execution contract is visible in plain words, and the complete contract (identifiers,
// digests, raw JSON) is one disclosure away. Approval binds the shown proposal and contract digests (server-checked); paid execution needs
// its own separate consent. No progress percentage or estimate is shown (the API has none); cancellation appears only when the server
// marks the run cancellable; a run without a result is "취소 또는 실패" because the API does not say which.
import { useId, useState, type ReactNode } from "react";
import { ArrowDown, ArrowRight, Check, FileText } from "lucide-react";
import { Link, useParams } from "react-router";
import { useOrg } from "@/app/org";
import type { ConversationSource, Execution, ExecutionContract, Proposal } from "@/lib/contracts";
import {
  STAGES, TERMS, inputOrigin, inputRole, minutes, productionState, requiredContentBasis, usd, caseLimit, type ProductionPresented
} from "@/lib/presentation";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ErrorMessage, Notice, StatusBadge, TechnicalDetail } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useProjectOverview } from "@/features/documents/data";
import { useAbortProduction, useStartProduction } from "./data";

function Steps({ s }: { s: ProductionPresented }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-1 gap-y-1 text-xs" aria-label="작성 단계">
      {STAGES.map((label, i) => {
        const done = i < s.stage, current = i === s.stage;
        return (
          <li key={label} className="flex items-center gap-1">
            {i > 0 ? <span aria-hidden className={cn("h-px w-3", done || current ? "bg-primary/50" : "bg-border")} /> : null}
            <span aria-current={current ? "step" : undefined} className={cn("inline-flex items-center gap-1 rounded-sm px-1.5 py-px",
              current ? "bg-primary/10 font-medium text-primary" : done ? "text-foreground" : "text-muted-foreground")}>
              {done ? <Check aria-hidden className="size-3" /> : null}{label}{done ? <span className="sr-only"> (완료)</span> : current ? <span className="sr-only"> (현재)</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid grid-cols-[8.5rem_1fr] gap-x-3 border-b py-1.5 last:border-b-0 max-sm:grid-cols-1">
    <dt className="text-muted-foreground">{label}</dt><dd className="min-w-0">{children}</dd>
  </div>
);

function RequiredContent({ items, evidence = [], sources = [] }: { items: NonNullable<Proposal["requiredContent"]>; evidence?: Proposal["evidence"]; sources?: ConversationSource[] }) {
  const cited = (refs: string[] = []) => refs.map((ref) => {
    const e = evidence?.find((x) => x.reference === ref);
    const v = e?.versionId ? sources.find((s) => s.versionId === e.versionId)?.version : undefined;
    return e ? `${e.name}${v ? ` v${v}` : ""} · ${e.location}` : "확인할 수 없는 근거";
  });
  return (
    <table className="w-full text-left">
      <thead className="text-xs text-muted-foreground"><tr className="border-b"><th className="py-1 pr-2 font-normal">항목</th><th className="py-1 pr-2 font-normal">근거</th><th className="py-1 font-normal">값 · 자료</th></tr></thead>
      <tbody>{items.map((r, i) => (
        <tr key={i} className="border-b align-top last:border-b-0">
          <td className="py-1.5 pr-2">{r.item}</td>
          <td className="py-1.5 pr-2 whitespace-nowrap"><span title={r.basis}>{requiredContentBasis(r.basis).label}</span></td>
          <td className="py-1.5 text-muted-foreground">{[r.value, (r.sources ?? []).join(", ")].filter(Boolean).join(" · ") || "—"}
            {r.evidence?.length ? <ul className="mt-0.5 text-xs">{cited(r.evidence).map((t, k) => <li key={k}>근거: {t}</li>)}</ul> : null}</td>
        </tr>
      ))}</tbody>
    </table>
  );
}

function Conditions({ c, sources }: { c: ExecutionContract; sources: ConversationSource[] }) {
  const version = (name: string) => sources.find((s) => s.name === name)?.version;
  return (
    <dl className="text-sm">
      <Row label="실행 방식">{c.simulated
        ? <><StatusBadge value={{ label: "시뮬레이션 · 모델 비용 없음", tone: "neutral" }} /> <span className="ml-1">모델을 실행하지 않습니다.</span></>
        : <><StatusBadge value={{ label: "유료 실행", tone: "warning" }} /> <span className="ml-1">모델 {c.model ?? "(표시 없음)"}</span></>}</Row>
      <Row label="설정된 비용 한도">
        이번 실행 예약 {usd(c.reservationUsd)} · 실행당 {usd(c.limits.perRunUsd)} · 대화당 {caseLimit(c.limits.perCaseUsd)}
        <p className="text-xs text-muted-foreground">{c.simulated
          ? "설정된 한도이며 지출 금액이 아닙니다. 시뮬레이션에서는 모델 비용이 발생하지 않습니다."
          : "설정된 한도이며 지출 금액이 아닙니다. 실제 모델 비용은 실행이 끝난 뒤 확정됩니다."}</p>
      </Row>
      <Row label="시간 제한">{minutes(c.runDeadlineMs)}{typeof c.maxTurns === "number" ? <span className="text-muted-foreground"> · 최대 {c.maxTurns}단계</span> : null}</Row>
      <Row label="재시도">{c.retryFrom ? <>이전 실행을 다시 시도합니다 <span className="text-muted-foreground">({c.retryFrom.slice(0, 8)})</span></> : "새 실행"}</Row>
      <Row label={TERMS.writerInputs}>
        {c.inputs.length ? <ul className="space-y-0.5">{c.inputs.map((i) => (
          <li key={i.name} className="flex flex-wrap items-baseline gap-x-2">
            <span>{i.name}</span>
            <span className="text-xs text-muted-foreground">{[version(i.name) ? `v${version(i.name)}` : null, inputRole(i.role), inputOrigin(i.origin)].filter(Boolean).join(" · ")}</span>
          </li>
        ))}</ul> : "없음"}
        <p className="mt-1 text-xs text-muted-foreground">전달된 자료를 Writer가 실제로 읽거나 사용했다는 뜻은 아닙니다.</p>
      </Row>
      <Row label="양식">{c.template ? c.template.name : "없음"}</Row>
      <Row label={TERMS.requiredContent}>{c.requiredContent?.length ? `${c.requiredContent.length}개 항목 (위 표)` : <>없음 — 사유: {c.requiredContentRationale || "(기재 없음)"}</>}</Row>
      <Row label="작업 제한">{[c.toolProfile ? `도구 범위 ${c.toolProfile}` : null, c.disallowedTools?.length ? `금지 도구 ${c.disallowedTools.length}개` : null].filter(Boolean).join(" · ") || "—"}</Row>
    </dl>
  );
}

/**
 * SD-02: what a confirmation belongs to. The approval and the separate paid-execution consent are recorded for one exact proposal (id and
 * digest), execution contract (digest) and retry target; when any of them changes, both confirmations no longer apply (derived during
 * render, so the start button is unavailable in the same render that shows the new conditions). A confirmation is discarded for good when the
 * identity changes (closure review: A → B → A must not bring back A's confirmation).
 */
const consentIdentity = (p: Proposal, contractSha256: string, retryFrom: string | undefined) =>
  JSON.stringify([p.proposalId ?? p.runId, p.sha256, contractSha256, retryFrom ?? null]);

function Approval({ p, exec, conversationId, s, sources, controlsId, canExecute, permission }: { p: Proposal; exec: Execution | null; conversationId: string;
  s: ProductionPresented; sources: ConversationSource[]; controlsId: string; canExecute: boolean; permission: "checking" | "denied" | "unknown" | "allowed" }) {
  const [consent, setConsent] = useState<{ identity: string; approved: boolean; paid: boolean } | null>(null);
  const start = useStartProduction(conversationId);
  const current = exec && !("unavailable" in exec) ? consentIdentity(p, exec.sha256, s.retry && p.productionRunId ? p.productionRunId : undefined) : null;
  // Adjusting state while rendering (React's documented pattern): the stale confirmation is dropped before anything is committed.
  if (consent && consent.identity !== current) setConsent(null);
  if (!exec) return <Notice tone="warning">실행 조건을 아직 받지 못했습니다. 잠시 뒤 다시 확인하세요.</Notice>;
  if ("unavailable" in exec) return <Notice tone="danger" title="실행 조건을 확인할 수 없어 실행할 수 없습니다.">
    <TechnicalDetail summary="서버 응답">{exec.unavailable}</TechnicalDetail></Notice>;
  const c = exec.contract;
  const needsPaid = !c.simulated;
  const retryFrom = s.retry && p.productionRunId ? p.productionRunId : undefined;
  const identity = consentIdentity(p, exec.sha256, retryFrom);
  const mine = consent?.identity === identity ? consent : null;
  const approved = !!mine?.approved;
  const paid = !!mine?.paid;
  const set = (k: "approved" | "paid", v: boolean) => setConsent({ identity, approved: k === "approved" ? v : approved, paid: k === "paid" ? v : paid });
  const ready = canExecute && approved && (!needsPaid || paid) && !start.isPending;
  const stale = start.error instanceof ApiError && start.error.status === 409;
  const submit = () => {
    // The digests sent are the ones on screen now, and the confirmations must belong to exactly them.
    if (!ready || consent?.identity !== identity) return;
    start.mutate({ proposalId: p.proposalId ?? p.runId, sha256: p.sha256, confirmPaid: needsPaid && paid, contractSha256: exec.sha256, ...(retryFrom ? { retryFrom } : {}) },
      // A refused start keeps no confirmation: the person confirms again against what is shown after the refusal (a 409 refreshes it).
      { onError: () => setConsent(null) });
  };
  return (
    <div className="space-y-3">
      <section aria-label={TERMS.executionContract} className="rounded-md border px-3 py-1">
        <h4 className="pt-1.5 pb-1 text-xs font-medium text-muted-foreground">{TERMS.executionContract} (승인 대상)</h4>
        <Conditions c={c} sources={sources} />
      </section>
      <TechnicalDetail summary="기술 정보 (전체 실행 조건)">
        <dl className="space-y-0.5">
          <div>지시문 버전 {c.instructions.version} · {c.instructions.sha256}</div>
          <div>실행 정책 {c.executionPolicy} · 런타임 {c.runtime}{c.image ? ` · 이미지 ${c.image}` : ""}</div>
          <div>제안 {p.proposalId ?? p.runId} · 제안 다이제스트 {p.sha256}</div>
          <div>실행 조건 다이제스트 {exec.sha256}</div>
        </dl>
        <pre className="mt-2 max-h-72 overflow-auto rounded-sm bg-muted p-2 font-mono text-[11px] leading-snug whitespace-pre-wrap">{JSON.stringify(c, null, 2)}</pre>
      </TechnicalDetail>
      {!canExecute ? (
        <div data-execution-not-permitted={permission}><Notice tone={permission === "checking" ? "info" : "warning"}>
          {permission === "checking" ? "현재 프로젝트 권한을 확인하는 중입니다. 확인되기 전에는 실행을 승인할 수 없습니다."
            : permission === "unknown" ? "현재 프로젝트 권한을 확인할 수 없어 실행을 승인할 수 없습니다. 새로 고친 뒤 다시 확인하세요."
            : "현재 프로젝트 역할로는 문서 작성 실행을 승인할 수 없습니다. 제안 내용과 실행 조건은 계속 볼 수 있습니다."}
        </Notice></div>
      ) : <div id={controlsId} className="scroll-mt-4 space-y-2">
        <label className="flex items-start gap-2.5">
          <Checkbox className="mt-0.5" checked={approved} onCheckedChange={(v) => set("approved", !!v)} />
          <span>제안 내용, 자료와 위 {TERMS.executionContract}을 검토했고 이 문서 작성 실행을 승인합니다.</span>
        </label>
        {needsPaid ? (
          <div className="rounded-md border border-status-warning-border bg-status-warning-subtle px-3 py-2">
            <label className="flex items-start gap-2.5">
              <Checkbox className="mt-0.5" checked={paid} onCheckedChange={(v) => set("paid", !!v)} />
              <span><b className="font-medium">{TERMS.paidConsent}:</b> 이 실행은 유료 모델을 사용하며 실행당 최대 {usd(c.limits.perRunUsd)}의 비용이 발생할 수 있음에 동의합니다.</span>
            </label>
            <p className="mt-1 pl-6.5 text-xs text-muted-foreground">이번 실행 예약 {usd(c.reservationUsd)} · 실행당 한도 {usd(c.limits.perRunUsd)} · 대화당 한도 {caseLimit(c.limits.perCaseUsd)} · 모델 {c.model ?? "(표시 없음)"}</p>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!ready} onClick={submit} data-consent-identity={identity}>
            {s.retry ? "다시 실행" : "작성 실행"}
          </Button>
          {needsPaid ? <StatusBadge value={{ label: `유료 실행 · ${c.model ?? "모델 표시 없음"}`, tone: "warning" }} /> : null}
          <span className="text-xs text-muted-foreground">승인은 위에 표시된 실행 조건에만 적용됩니다. 조건이 바뀌면 다시 승인해야 합니다.</span>
        </div>
        {start.isError ? <><ErrorMessage error={start.error} />{stale ? <p className="text-xs text-muted-foreground">화면의 실행 조건을 새로 불러왔습니다. 바뀐 조건을 확인한 뒤 다시 승인하세요.</p> : null}</> : null}
      </div>}
    </div>
  );
}

export function ProductionCard({ p, conversationId, sources }: { p: Proposal; conversationId: string; sources: ConversationSource[] }) {
  const s = productionState(p);
  const abort = useAbortProduction(conversationId);
  const { projectId = "" } = useParams();
  const { workspace } = useOrg();
  // SD-04: starting and cancelling a Writer run both need the current project role's execution.approve (the server's check for
  // conversations/<id>/production and runs/<id>/abort); the proposal stays readable with assistant.use. Unknown or failed is not permitted.
  const ov = useProjectOverview(projectId);
  const permission = ov.isError ? "unknown" as const : !ov.data ? "checking" as const : ov.data.me.actions.includes("execution.approve") ? "allowed" as const : "denied" as const;
  const canExecute = permission === "allowed";
  // 확인 필요 only from a recorded assessment flag (the workspace's recent drafts); unknown is shown as nothing, never as a pass.
  const needsAttention = p.draft?.versionId ? workspace?.drafts.find((d) => d.version_id === p.draft!.versionId)?.needsAttention : undefined;
  const controlsId = useId();
  // Moves to the approval controls without changing anything (no tick, no consent, no start): long conditions on a small screen.
  const toControls = () => {
    const el = document.getElementById(controlsId);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.querySelector<HTMLElement>('[role="checkbox"]')?.focus({ preventScroll: true });
  };
  const finished = s.stage === 4;
  const proposalBody = (
    <div className="space-y-3">
      <div>
        <h4 className="text-xs font-medium text-muted-foreground">작성 지시</h4>
        <p className="mt-0.5 whitespace-pre-wrap leading-relaxed">{p.instructions}</p>
      </div>
      {p.files?.length ? <div>
        <h4 className="text-xs font-medium text-muted-foreground">{TERMS.writerInputs}</h4>
        <p className="mt-0.5">{p.files.map((f) => f.name).join(", ")}</p>
      </div> : null}
      {p.requiredContent?.length ? <div>
        <h4 className="text-xs font-medium text-muted-foreground">{TERMS.requiredContent}</h4>
        <RequiredContent items={p.requiredContent} evidence={p.evidence} sources={sources} />
      </div> : null}
    </div>
  );
  return (
    <article aria-label={`문서 작성 제안: ${p.output}`} className="rounded-lg border bg-card">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2.5">
        <FileText aria-hidden className="size-4 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">문서 작성 제안</p>
          <h3 className="truncate font-medium">{p.output}</h3>
        </div>
        <StatusBadge value={s} icon={s.stage === 3 && s.tone === "info" ? "spinner" : undefined} />
        {s.outcome === "draft" && needsAttention ? <StatusBadge value={{ label: "확인 필요", tone: "warning" }} /> : null}
        <div className="flex basis-full flex-wrap items-center gap-x-3 gap-y-1"><Steps s={s} />
          {s.awaitingApproval && canExecute && p.execution && !("unavailable" in p.execution)
            ? <Button variant="link" size="sm" className="ml-auto h-auto px-0" onClick={toControls}><ArrowDown />승인 항목으로 이동</Button> : null}</div>
      </header>
      <div className="space-y-3 px-4 py-3">
        {s.awaitingApproval ? <>{proposalBody}<Approval p={p} exec={p.execution} conversationId={conversationId} s={s} sources={sources} controlsId={controlsId} canExecute={canExecute} permission={permission} /></> : (
          <>
            {p.state === "unavailable" && s.stage === 0 ? <Notice tone="warning">저장된 제안은 볼 수 있지만 현재 문서 작성에 사용할 수 없습니다.</Notice> : null}
            {s.stage === 3 && s.tone === "info" ? (
              <div className="flex flex-wrap items-center gap-3">
                <p>승인된 조건으로 문서를 작성하고 있습니다. 끝나면 이곳에 결과가 표시됩니다.</p>
                {p.cancellable && p.productionRunId && canExecute ? <CancelButton busy={abort.isPending} onConfirm={() => abort.mutate(p.productionRunId!)} /> : null}
              </div>
            ) : null}
            {s.stage === 3 && s.tone === "warning" ? <Notice tone="warning">실행 상태를 확인할 수 없습니다. 비용 확인이 끝나기 전에는 결과를 표시하지 않습니다.</Notice> : null}
            {s.outcome === "draft" && p.draft?.versionId ? (
              <Notice tone={needsAttention ? "warning" : "success"} title="초안이 작성되었습니다.">
                <p>초안은 검증·승인·발행된 문서가 아닙니다.{needsAttention ? " 필수 내용 점검에서 사람이 확인할 항목이 표시되었습니다." : " 필수 내용 점검 결과와 함께 확인하세요."}</p>
                <Button size="sm" className="mt-1" nativeButton={false}
                  render={<Link to={`/p/${projectId}/d/${p.draft.versionId}?c=${encodeURIComponent(conversationId)}`} />}>초안 열고 점검 결과 확인<ArrowRight /></Button>
              </Notice>
            ) : null}
            {s.outcome === "blocked" ? (
              <Notice tone="danger" title="자료 간 충돌로 작성이 보류되었습니다.">
                {p.draft?.blockingConflicts?.text ? <><p className="whitespace-pre-wrap">{p.draft.blockingConflicts.text}</p>
                  <p className="text-sm">다음 단계: 위 설명에서 확인이 필요한 내용을 확인한 뒤, 이 대화에서 Mira에게 알려 주세요.</p></>
                  : <p className="text-muted-foreground">{p.draft?.blockingConflicts?.note ?? "충돌 내용을 표시할 수 없습니다."}</p>}
              </Notice>
            ) : null}
            {s.outcome === "none" ? (
              <Notice tone="warning" title={s.label}>
                <p>이 실행은 초안을 만들지 못했습니다. 취소되었는지 실패했는지는 이 화면에서 구분되지 않습니다.</p>
              </Notice>
            ) : null}
            {s.outcome === "missing_output" ? <Notice tone="warning">작성 결과 파일을 확인할 수 없어 초안을 표시할 수 없습니다.</Notice> : null}
            {abort.isError ? <ErrorMessage error={abort.error} /> : null}
            <details className="group">
              <summary className="cursor-pointer text-xs text-muted-foreground select-none hover:text-foreground">{finished ? "제안 내용 보기" : "제안 내용"}</summary>
              <div className="mt-2">{proposalBody}</div>
            </details>
          </>
        )}
      </div>
    </article>
  );
}

function CancelButton({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size="sm" disabled={busy} />}>실행 취소</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>문서 작성을 취소할까요?</DialogTitle>
          <DialogDescription>진행 중인 작성이 중단되고 초안이 만들어지지 않습니다. 이미 사용된 비용은 되돌려지지 않습니다.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>계속 작성</DialogClose>
          <DialogClose render={<Button variant="destructive" onClick={onConfirm} />}>실행 취소</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
