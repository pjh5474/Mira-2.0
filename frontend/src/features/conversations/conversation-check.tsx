// Stage A: conversation lifecycle check, not the redesigned conversation workspace. It verifies the patterns the migration will use:
//  - polling only while a turn or Writer run is pending (refetchInterval from the data);
//  - the composer's text is local React state, so a refresh never erases it (the existing page re-renders everything every 5 s);
//  - one idempotency key per submission, reused if the same submission is retried;
//  - server errors mapped to user wording, with the server's text kept as technical detail;
//  - execution conditions that bind an approval stay visible; implementation detail is behind a disclosure.
// Execution approval itself stays in the existing page until the conversation screen is migrated (Stage C).
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import { api, idempotencyKey, orgPath } from "@/lib/api";
import type { ConversationView, Proposal } from "@/lib/contracts";
import { dateTime, productionStatus, requiredContentBasis, usageText } from "@/lib/presentation";
import { orgKey, useServerData } from "@/app/query-client";
import { useOrg } from "@/app/org";
import { Button } from "@/components/ui/button";
import { ErrorMessage, Loading, StatusBadge, TechnicalDetail } from "@/components/status";

const PENDING_TURN = new Set(["running", "submitted", "queued"]);
export const isPending = (v?: ConversationView) => !!v && (v.turns.some((t) => PENDING_TURN.has(t.state)) ||
  v.proposals.some((p) => p.state === "running" || p.state === "queued" || p.draft?.state === "running"));

export function ConversationCheck() {
  const { conversationId = "" } = useParams();
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const key = orgKey(orgId, "conversation", conversationId);
  const q = useQuery({
    queryKey: key,
    queryFn: () => api<ConversationView>(orgPath(orgId, `conversations/${encodeURIComponent(conversationId)}`)),
    refetchInterval: (query) => (isPending(query.state.data) ? 5000 : false)
  });
  const v = useServerData(q);
  const [text, setText] = useState("");
  const submission = useRef<{ text: string; key: string } | null>(null);
  const ask = useMutation({
    mutationFn: (s: { text: string; key: string }) => api(orgPath(orgId, `conversations/${encodeURIComponent(conversationId)}/ask`), { method: "POST", json: s }),
    onSuccess: () => { submission.current = null; setText(""); return qc.invalidateQueries({ queryKey: key }); }
  });
  const send = () => {
    const t = text.trim();
    if (!t) return;
    // Same text retried after a failure keeps its key, so the server can recognise a duplicate; edited text is a new submission.
    if (!submission.current || submission.current.text !== t) submission.current = { text: t, key: idempotencyKey() };
    ask.mutate(submission.current);
  };

  if (q.isError) return <div className="space-y-3"><h1 className="text-xl font-semibold">대화</h1><ErrorMessage error={q.error} /></div>;
  if (!v) return <Loading />;
  return (
    <div className="max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold">{v.conversation.title}</h1>
        <p className="text-xs text-muted-foreground">비공개 대화 · Assistant {usageText(v.usage.think)} · 문서 작성 {usageText(v.usage.writer)}
          {isPending(v) ? " · 진행 중 (5초마다 갱신)" : ""}</p>
      </header>
      <section aria-label="연결된 문서" className="text-sm">
        <h2 className="text-sm font-medium text-muted-foreground">연결된 문서 {v.sources.length}개</h2>
        <ul>{v.sources.map((s) => <li key={s.versionId}>{s.title ?? s.name} <span className="text-xs text-muted-foreground">v{s.version} · {s.domain === "company" ? "회사 지식" : "프로젝트"} · {s.origin === "agent" ? "Mira가 찾음" : "내가 선택"}</span></li>)}</ul>
      </section>
      <ol className="space-y-3">
        {v.turns.map((t) => (
          <li key={t.runId + t.createdAt} className="rounded-lg border p-3 text-sm">
            <p className="text-xs text-muted-foreground">{dateTime(t.createdAt)}</p>
            {/* Model and user text are React text nodes: never parsed as HTML. */}
            <p className="font-medium whitespace-pre-wrap">{t.request}</p>
            {t.reply ? <p className="mt-1 whitespace-pre-wrap">{t.reply}</p> : null}
          </li>
        ))}
      </ol>
      {v.proposals.map((p) => <ProposalSummary key={p.proposalId ?? p.runId} p={p} />)}
      <div className="space-y-2">
        <label htmlFor="composer" className="text-sm font-medium">요청</label>
        <textarea id="composer" value={text} onChange={(e) => setText(e.target.value)} rows={3}
          className="w-full rounded-lg border border-input bg-background p-2 text-sm" placeholder="예: 2차 방문 후속 서한 초안을 준비해 주세요." />
        <Button onClick={send} disabled={ask.isPending || !text.trim()}>{ask.isPending ? "보내는 중…" : "보내기"}</Button>
        {ask.isError ? <ErrorMessage error={ask.error} /> : null}
      </div>
    </div>
  );
}

function ProposalSummary({ p }: { p: Proposal }) {
  const status = productionStatus(p.state, p.draft?.state);
  const exec = p.execution && "contract" in p.execution ? p.execution : null;
  return (
    <section className="space-y-2 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2"><h2 className="font-medium">문서 작성 제안: {p.output}</h2><StatusBadge value={status} /></div>
      <p className="whitespace-pre-wrap">{p.instructions}</p>
      {p.draft?.state === "blocked" ? <p className="whitespace-pre-wrap text-status-bad">{p.draft.blockingConflicts?.text ?? p.draft.blockingConflicts?.note}</p> : null}
      {exec ? (
        <div className="rounded-md border border-status-info/40 p-2">
          {/* Conditions that bind an approval are always visible; only implementation identifiers are behind the disclosure. */}
          <p className="font-medium">승인 대상 실행 조건</p>
          <p>{exec.contract.simulated ? "시뮬레이션 실행 (모델 없음, 비용 없음)" : "유료 실행: 비용이 발생하며 별도 동의가 필요합니다"}</p>
          <p>한도: 실행당 ${exec.contract.limits.perRunUsd} · 케이스당 ${exec.contract.limits.perCaseUsd}</p>
          <p>자료: {exec.contract.inputs.map((i) => i.name).join(", ")}</p>
          <p>필수 내용: {exec.contract.requiredContent?.length ? exec.contract.requiredContent.map((r) => `${r.item} (${requiredContentBasis(r.basis).label})`).join(", ") : `없음 — ${exec.contract.requiredContentRationale ?? "사유 없음"}`}</p>
          <TechnicalDetail>모델 {exec.contract.model ?? "없음"} · {exec.contract.executionPolicy} · {exec.contract.runtime} · 지시문 {exec.contract.instructions.version} ({exec.contract.instructions.sha256.slice(0, 12)}) · 조건 {exec.sha256.slice(0, 12)}</TechnicalDetail>
        </div>
      ) : p.execution && "unavailable" in p.execution ? <p className="text-status-bad">실행 조건을 확인할 수 없습니다.<TechnicalDetail>{p.execution.unavailable}</TechnicalDetail></p> : null}
    </section>
  );
}
