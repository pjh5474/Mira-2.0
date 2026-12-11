// The conversation thread and its context panel (Stage B D2). Each turn shows the request, Mira's reply and, per turn, the documents
// Mira opened and the ones it actually read (opening is not reading). A proposal appears right after the turn that made it.
import { Fragment } from "react";
import { Link } from "react-router";
import { FileText } from "lucide-react";
import type { ConversationSource, ConversationTurn, ConversationView, Proposal } from "@/lib/contracts";
import { TERMS, dateTime, productionState, sourceDomain, sourceOrigin, turnStatus, usageText } from "@/lib/presentation";
import { StatusBadge, TechnicalDetail } from "@/components/status";
import { ProductionCard } from "./production-card";
import { CitedAnswer } from "./citations";
import { SourceActions, SourceControls } from "./source-actions";
import { ReplyActions } from "@/features/collab/reply-actions";

const opened = (t: ConversationTurn) => [...new Set((t.activity ?? []).filter((a) => a.tool === "openDocument" && a.ok && a.detail).map((a) => a.detail!))];
const read = (t: ConversationTurn) => (t.sources ?? []).filter((s) => s.consulted).map((s) => s.name);

function Turn({ t, conversationId, versions }: { t: ConversationTurn; conversationId: string; versions: ConversationSource[] }) {
  const st = turnStatus(t.state);
  const o = opened(t), r = read(t);
  return (
    <div className="space-y-3">
      <div className="ml-auto max-w-[85%] rounded-lg bg-message-user px-3.5 py-2.5">
        <p className="sr-only">내 요청</p>
        <p className="whitespace-pre-wrap text-(length:--text-document) leading-relaxed">{t.request}</p>
        <p className="mt-1 text-right text-xs text-muted-foreground">{dateTime(t.createdAt)}</p>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-primary">Mira</span>
          {t.state !== "answered" ? <StatusBadge value={st} icon={t.state === "in_progress" ? "spinner" : undefined} /> : null}
        </div>
        {t.reply ? <CitedAnswer text={t.reply} citations={t.citations ?? []} turnId={t.runId} conversationId={conversationId} versions={versions} /> : null}
        {t.replyTruncated ? <p className="text-xs text-muted-foreground">답변의 일부만 표시됩니다.</p> : null}
        {t.reply && t.state === "answered" ? <ReplyActions conversationId={conversationId} runId={t.runId} request={t.request} reply={t.reply} /> : null}
        {t.notice && t.state !== "answered" ? <p className="text-muted-foreground">{t.notice}</p> : null}
        {o.length || r.length ? (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer select-none hover:text-foreground">{TERMS.opened} {o.length} · {TERMS.read} {r.length}</summary>
            <dl className="mt-1 space-y-0.5 pl-3">
              {o.length ? <div><dt className="inline">{TERMS.opened}: </dt><dd className="inline">{o.join(", ")}</dd></div> : null}
              {r.length ? <div><dt className="inline">{TERMS.read}: </dt><dd className="inline">{r.join(", ")}</dd></div> : null}
            </dl>
          </details>
        ) : null}
      </div>
    </div>
  );
}

export function Thread({ v }: { v: ConversationView }) {
  const byTurn = new Map<string, Proposal[]>();
  for (const p of v.proposals) byTurn.set(p.runId, [...(byTurn.get(p.runId) ?? []), p]);
  const turnIds = new Set(v.turns.map((t) => t.runId));
  const orphans = v.proposals.filter((p) => !turnIds.has(p.runId));
  const cards = (ps: Proposal[]) => ps.map((p) => <ProductionCard key={p.proposalId ?? p.runId} p={p} conversationId={v.conversation.id} sources={v.sources} />);
  return (
    <div className="space-y-6">
      {v.turns.map((t) => <Fragment key={t.runId}><Turn t={t} conversationId={v.conversation.id} versions={v.sources} />{cards(byTurn.get(t.runId) ?? [])}</Fragment>)}
      {cards(orphans)}
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-1.5 border-b px-4 py-3 last:border-b-0">
    <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
    {children}
  </section>
);
const Muted = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-muted-foreground">{children}</p>;

function SourceRow({ s, conversationId }: { s: ConversationSource; conversationId: string }) {
  return (
    <li className={s.excluded ? "py-1 opacity-60" : "py-1"}>
      <p className={s.excluded ? "truncate line-through" : "truncate"} title={s.name}>{s.title ?? s.name}</p>
      <p className="text-xs text-muted-foreground">v{s.version} · {s.domain === "task" ? "이 대화 전용 업로드" : sourceDomain(s.domain)} · {sourceOrigin(s.origin)}
        {s.role === "template" ? " · 양식" : ""}{s.excluded ? " · 제외됨" : ""}</p>
      {s.warnings?.length ? <ul className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">{s.warnings.map((w) => <li key={w}>⚠ {w}</li>)}</ul> : null}
      <SourceControls s={s} conversationId={conversationId} />
    </li>
  );
}

export function ContextPanel({ v, projectName }: { v: ConversationView; projectName?: string }) {
  const allOpened = [...new Set(v.turns.flatMap(opened))];
  const allRead = [...new Set(v.turns.flatMap(read))];
  const drafts = v.proposals.filter((p) => p.draft?.state === "draft" && p.draft.versionId);
  const supplied = v.proposals.filter((p) => p.files?.length);
  return (
    <div className="text-sm">
      <Section title="범위">
        <p>{projectName ? <Link className="hover:underline" to={`/p/${v.conversation.projectId}/conversations`}>{projectName}</Link> : "프로젝트"}</p>
        <Muted>{TERMS.privateConversation}: 나만 볼 수 있습니다.</Muted>
      </Section>
      <Section title={`${TERMS.connected} ${v.sources.length}개 (최대 60개)`}>
        {v.sources.length ? <ul className="divide-y">{v.sources.map((s) => <SourceRow key={s.versionId} s={s} conversationId={v.conversation.id} />)}</ul>
          : <Muted>아직 연결된 자료가 없습니다. 요청하면 Mira가 필요한 자료를 찾아 엽니다.</Muted>}
        <Muted>연결된 자료는 이 대화에서 사용할 수 있는 자료입니다. 연결은 열람이나 읽음을 뜻하지 않습니다.</Muted>
        <SourceActions v={v} />
      </Section>
      <Section title={`${TERMS.opened} · ${TERMS.read}`}>
        <p><span className="text-muted-foreground">{TERMS.opened}:</span> {allOpened.join(", ") || "없음"}</p>
        <p><span className="text-muted-foreground">{TERMS.read}:</span> {allRead.join(", ") || "없음"}</p>
        <Muted>응답별 내역은 각 답변 아래에 있습니다.</Muted>
      </Section>
      <Section title={TERMS.writerInputs}>
        {supplied.length ? <ul className="space-y-1">{supplied.map((p) => (
          <li key={p.proposalId ?? p.runId}><p className="truncate">{p.output}</p><p className="text-xs text-muted-foreground">{p.files!.map((f) => f.name).join(", ")}</p></li>
        ))}</ul> : <Muted>문서 작성 제안이 없습니다.</Muted>}
        <Muted>전달은 Writer가 실제로 읽거나 사용했다는 뜻이 아닙니다.</Muted>
      </Section>
      <Section title="초안">
        {drafts.length ? <ul className="space-y-1">{drafts.map((p) => (
          <li key={p.proposalId ?? p.runId} className="flex items-center gap-2">
            <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <Link className="min-w-0 flex-1 truncate text-primary hover:underline" to={`/p/${v.conversation.projectId}/d/${p.draft!.versionId}?c=${encodeURIComponent(v.conversation.id)}`}>{p.output}</Link>
            <StatusBadge value={productionState(p)} />
          </li>
        ))}</ul> : <Muted>이 대화에서 만든 초안이 없습니다.</Muted>}
      </Section>
      <Section title="사용량 (추정)">
        <p>Mira {usageText(v.usage.think)}</p>
        <p>{TERMS.writerRun} {usageText(v.usage.writer)}</p>
        <Muted>사례 원장 기준 추정치이며 청구 금액이 아닙니다. 비용 미확인은 0원이 아닙니다.</Muted>
        <TechnicalDetail>대화 {v.conversation.id} · {v.usage.note}</TechnicalDetail>
      </Section>
    </div>
  );
}
