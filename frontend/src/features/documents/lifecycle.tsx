// Document Workspace: the working document's immutable versions, the Judge reviews of each version, revisions (accepted findings, the CRA's
// own instructions, or both, from any version), final designation, and a comparison of two saved versions (rendered previews side by side
// and a paragraph-level text comparison of the saved artifacts). Every paid start shows the server's execution conditions first and names
// their digest; the server decides everything.
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, ApiError, orgPath } from "@/lib/api";
import type { ReviewText } from "@/lib/contracts";
import { useOrg } from "@/app/org";
import { orgKey } from "@/app/query-client";
import { ErrorMessage, Loading, Notice, StatusBadge, TechnicalDetail } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ChangeSummary } from "@/components/confirm";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { exportHref, useDraftPreview, useReviewText } from "./data";

const enc = encodeURIComponent;

export interface LifecycleVersion {
  id: string; seq: number; name: string; sha256: string; size: number; createdAt: number; createdBy: string; parentVersionId: string | null; runId: string | null;
  meta: { origin?: string; request?: { instructions?: string | null; judgeRunId?: string | null; decisions?: { id: string; decision: string }[] | null } | null;
    appliedChanges?: string | null; simulated?: boolean; uploadedFrom?: { name: string } } | null;
}
interface Finding { id: string; severity?: string; kind?: string; category?: string; problem?: string; recommendation?: string; location?: string;
  affectedLocations?: { location?: string; correction?: string; noChange?: string }[] }
interface Review { versionId: string; runId: string; status?: string; outcome?: string | null; findingsStatus?: string; findings: Finding[] | null; findingsSha256?: string | null; note?: string;
  reviewInputs?: { scope?: string } | null }
export interface Lifecycle {
  document: { id: string; title: string; projectId: string; finalVersionId: string | null }; owner: boolean; conversationId: string;
  versions: LifecycleVersion[]; reviews: Review[];
  revisions: { runId: string; baseVersionId: string; state: string; publishedVersionId: string | null; createdAt: number; reason?: string; request?: { instructions?: string | null } | null }[];
}

interface ReviewState { error?: string; settled?: boolean; ledger?: { settled?: boolean } }
/** Poll only while a run is genuinely in progress: an unreadable review or a settled ledger entry is terminal. */
const running = (l?: Lifecycle) => !!l && (l.revisions.some((r) => r.state === "running")
  || l.reviews.some((r) => { const x = r as Review & ReviewState; return !x.error && !x.findingsStatus && !x.outcome && x.status !== "collected" && x.settled !== true && x.ledger?.settled !== true; }));

export function useLifecycle(versionId: string) {
  const { orgId } = useOrg();
  return useQuery({
    queryKey: orgKey(orgId, "version", versionId, "lifecycle"),
    queryFn: () => api<Lifecycle>(orgPath(orgId, `versions/${enc(versionId)}/lifecycle`)),
    retry: false, refetchInterval: (q) => (running(q.state.data) ? 5000 : false)
  });
}

type Contract = { contract: Record<string, unknown> & { settings?: { runtime?: string; model?: string | null }; reservationUsd?: number; role?: string }; sha256: string };

/** A paid start: the first call returns the execution conditions (409); the confirmed call names their digest. */
function useStart(versionId: string, action: "judge" | "revise") {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { body: Record<string, unknown>; contractSha256?: string }) => {
      try {
        return { started: await api<{ runId: string }>(orgPath(orgId, `versions/${enc(versionId)}/${action}`), { method: "POST", json: { ...x.body, confirmPaid: true, ...(x.contractSha256 ? { contractSha256: x.contractSha256 } : {}) } }) };
      } catch (e) {
        if (e instanceof ApiError && e.status === 409 && e.body.kind === "execution") return { confirm: e.body.execution as Contract, stale: !!e.body.stale };
        throw e;
      }
    },
    onSettled: () => invalidate(qc, orgId, versionId)
  });
}

/** Only the history and the version meta: the rendered view and the text are audited reads, read once per page session. */
const invalidate = (qc: ReturnType<typeof useQueryClient>, orgId: string, versionId: string) => Promise.all([
  qc.invalidateQueries({ queryKey: orgKey(orgId, "version", versionId, "lifecycle") }),
  qc.invalidateQueries({ queryKey: orgKey(orgId, "version", versionId, "meta") })
]);

function ConfirmRun({ pending, onCancel, onConfirm }: { pending: { c: Contract; stale: boolean; what: string } | null; onCancel: () => void; onConfirm: () => void }) {
  const c = pending?.c.contract;
  return (
    <Dialog open={!!pending} onOpenChange={(o) => { if (!o) onCancel(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{pending?.what} 실행 조건 확인</DialogTitle>
          <DialogDescription>아래 조건으로 실행합니다. 결과는 새 버전 또는 검토 결과로 저장되며, 이전 버전은 바뀌지 않습니다.</DialogDescription></DialogHeader>
        {pending?.stale ? <Notice tone="warning">실행 조건이 바뀌었습니다. 새 조건을 확인하세요.</Notice> : null}
        {c ? <ChangeSummary rows={[["실행", String(c.settings?.runtime ?? "—")], ["모델", String(c.settings?.model ?? "—")],
          ["예약 한도", typeof c.reservationUsd === "number" ? `$${c.reservationUsd.toFixed(2)}` : "—"], ["조건 다이제스트", <code key="d" className="text-xs">{pending!.c.sha256.slice(0, 16)}…</code>]]} /> : null}
        {c ? <TechnicalDetail summary="전체 실행 조건"><pre className="max-h-64 overflow-auto text-xs">{JSON.stringify(c, null, 2)}</pre></TechnicalDetail> : null}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>취소</DialogClose>
          <Button onClick={onConfirm}>이 조건으로 실행</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Decisions for the selected findings: each accepted finding authorizes its proposed corrections (or, with none listed, the finding as a whole). */
function decisionsFor(findings: Finding[], selected: Set<string>) {
  return findings.filter((f) => selected.has(f.id)).map((f) => {
    const locs = f.affectedLocations ?? [];
    const fix = locs.flatMap((l, i) => (l.correction ? [i] : []));
    return { id: f.id, decision: "accepted", ...(locs.length === 0 ? { modify: true } : fix.length ? { modify: fix } : {}) };
  });
}

const ORIGIN: Record<string, string> = { revision: "수정본", uploaded: "업로드한 문서" };
const date = (ms: number) => new Date(ms).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" });

/** The version history, Judge reviews and revision controls of the version shown. */
export function VersionPanel({ versionId, projectId, life, compareWith }: { versionId: string; projectId: string; life: Lifecycle; compareWith: (a: string, b: string) => void }) {
  const { orgId } = useOrg();
  const qc = useQueryClient();
  const me = life.versions.find((v) => v.id === versionId);
  const reviews = life.reviews.filter((r) => r.versionId === versionId);
  const done = reviews.filter((r) => r.findings?.length && r.findingsSha256);
  const [reviewId, setReviewId] = useState<string | undefined>();
  const review = done.find((r) => r.runId === reviewId) ?? done.at(-1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [instructions, setInstructions] = useState("");
  const [scope, setScope] = useState("");
  const [pending, setPending] = useState<{ c: Contract; stale: boolean; what: string; run: (sha: string) => void } | null>(null);
  const judge = useStart(versionId, "judge");
  const revise = useStart(versionId, "revise");
  const final = useMutation({
    mutationFn: (f: boolean) => api(orgPath(orgId, `versions/${enc(versionId)}/final`), { method: "POST", json: { final: f } }),
    onSettled: () => invalidate(qc, orgId, versionId)
  });
  const go = (m: typeof judge, what: string, body: Record<string, unknown>, after?: () => void) => {
    const run = (sha?: string) => m.mutate({ body, contractSha256: sha }, { onSuccess: (r) => {
      if ("confirm" in r && r.confirm) setPending({ c: r.confirm, stale: r.stale, what, run: (s) => run(s) });
      else { setPending(null); after?.(); }
    } });
    run();
  };
  const reviseBody = () => ({ ...(review && selected.size ? { judgeRunId: review.runId, findingsSha256: review.findingsSha256, decisions: decisionsFor(review.findings!, selected) } : {}),
    ...(instructions.trim() ? { instructions: instructions.trim() } : {}) });
  const canRevise = life.owner && (selected.size > 0 || instructions.trim().length > 0);
  const err = judge.error ?? revise.error ?? final.error;
  return (
    <div className="space-y-4 text-sm">
      <section aria-label="버전 기록" className="space-y-1">
        <h3 className="text-xs font-medium text-muted-foreground">버전 기록 · {life.versions.length}개</h3>
        <ol className="divide-y rounded-md border">
          {[...life.versions].reverse().map((v) => (
            <li key={v.id} className={cn("flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2 py-1.5", v.id === versionId && "bg-secondary")}>
              <Link className="font-medium text-primary hover:underline" to={`/p/${projectId}/d/${v.id}?c=${life.conversationId}`}>v{v.seq}</Link>
              <span className="text-muted-foreground">{ORIGIN[v.meta?.origin ?? ""] ?? "초안"}{v.parentVersionId ? ` · v${life.versions.find((p) => p.id === v.parentVersionId)?.seq ?? "?"}에서` : ""}</span>
              {life.document.finalVersionId === v.id ? <StatusBadge value={{ label: "최종 지정", tone: "success" }} /> : null}
              {v.meta?.simulated ? <StatusBadge value={{ label: "시뮬레이션", tone: "neutral" }} /> : null}
              <span className="ml-auto text-xs text-muted-foreground">{date(v.createdAt)}</span>
              <span className="flex w-full min-w-0 gap-3 text-xs">
                <a className="shrink-0 text-primary hover:underline" href={exportHref(orgId, v.id)}>내려받기</a>
                {v.id !== versionId ? <button type="button" className="shrink-0 text-primary hover:underline" onClick={() => compareWith(v.id, versionId)}>현재 버전과 비교</button> : null}
                {v.meta?.request?.instructions ? <span className="min-w-0 truncate text-muted-foreground" title={v.meta.request.instructions}>지시: {v.meta.request.instructions}</span> : null}
              </span>
            </li>
          ))}
        </ol>
        {life.revisions.filter((r) => r.state !== "published").map((r) => (
          <p key={r.runId} className="text-xs text-muted-foreground">
            수정 실행 (v{life.versions.find((v) => v.id === r.baseVersionId)?.seq}에서): {r.state === "running" ? "진행 중 · 자동 갱신" : r.state === "succeeded" ? "완료 · 게시 대기" : `끝남 (${r.state})`}{r.reason ? ` · ${r.reason}` : ""}
          </p>
        ))}
      </section>

      {me?.meta?.appliedChanges ? (
        <section aria-label="이 버전의 변경 기록">
          <h3 className="text-xs font-medium text-muted-foreground">이 버전에 적용된 변경 (수정 실행의 자체 기록)</h3>
          <p className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-2 text-xs">{me.meta.appliedChanges}</p>
        </section>
      ) : null}
      {me?.meta?.request ? (
        <section aria-label="이 버전의 수정 요청" className="text-xs">
          <h3 className="font-medium text-muted-foreground">이 버전을 만든 요청</h3>
          {me.meta.request.decisions?.length ? <p>반영한 Judge 지적: {me.meta.request.decisions.filter((d) => d.decision === "accepted").map((d) => d.id).join(", ") || "없음"}</p> : null}
          {me.meta.request.instructions ? <p className="whitespace-pre-wrap">지시: {me.meta.request.instructions}</p> : null}
        </section>
      ) : null}

      <section aria-label="Judge 검토" className="space-y-2">
        <h3 className="text-xs font-medium text-muted-foreground">이 버전의 Judge 검토 · {reviews.length}건</h3>
        {reviews.filter((r) => !r.findings?.length).map((r) => (
          <p key={r.runId} className="text-xs text-muted-foreground">{r.note ?? (r.findingsStatus === "none" ? "지적 없음" : r.findingsStatus ? `결과: ${r.findingsStatus}` : "진행 중 · 자동 갱신")}</p>
        ))}
        {done.length > 1 ? (
          <select aria-label="검토 선택" className="rounded-md border bg-background px-2 py-1 text-xs" value={review?.runId} onChange={(e) => { setReviewId(e.target.value); setSelected(new Set()); }}>
            {done.map((r, i) => <option key={r.runId} value={r.runId}>검토 {i + 1}{r.reviewInputs?.scope ? ` · ${r.reviewInputs.scope.slice(0, 40)}` : ""}</option>)}
          </select>
        ) : null}
        {review ? (
          <ul className="space-y-1.5">
            {review.findings!.map((f) => (
              <li key={f.id} className="rounded-md border p-2">
                <label className="flex items-start gap-2">
                  {life.owner ? <input type="checkbox" className="mt-0.5" checked={selected.has(f.id)}
                    onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(f.id); else n.delete(f.id); return n; })} /> : null}
                  <span className="min-w-0">
                    <span className="font-medium">{f.id}</span> <span className="text-xs text-muted-foreground">{f.severity} · {f.kind ?? f.category}</span>
                    <span className="block">{f.problem}</span>
                    {f.recommendation ? <span className="block text-xs text-muted-foreground">제안: {f.recommendation}</span> : null}
                    {f.affectedLocations?.map((l, i) => <span key={i} className="block text-xs">· {l.location}: {l.correction ?? l.noChange}</span>)}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ) : null}
        {life.owner ? (
          <div className="flex gap-2">
            <input aria-label="검토 범위 (선택)" placeholder="검토 범위 (선택): 예) 프로토콜·SOP 대비, 누락·불일치, 템플릿 준수" value={scope} onChange={(e) => setScope(e.target.value)}
              className="min-w-0 flex-1 rounded-md border bg-background px-2 py-1 text-xs" />
            <Button size="sm" variant="outline" disabled={judge.isPending} onClick={() => go(judge, "Judge 검토", scope.trim() ? { scope: scope.trim() } : {})}>Judge 검토 요청</Button>
          </div>
        ) : null}
      </section>

      {life.owner ? (
        <section aria-label="수정 요청" className="space-y-2">
          <h3 className="text-xs font-medium text-muted-foreground">이 버전(v{me?.seq})을 바탕으로 수정</h3>
          <Textarea aria-label="수정 지시" placeholder="직접 수정 지시 (선택한 지적과 함께 적용됩니다)" value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={3} />
          <p className="text-xs text-muted-foreground">선택한 지적 {selected.size}개{instructions.trim() ? " + 직접 지시" : ""}. 결과는 새 버전(v{life.versions.length + 1})으로 저장되며 이 버전은 그대로 남습니다.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!canRevise || revise.isPending} onClick={() => go(revise, "수정", reviseBody(), () => { setSelected(new Set()); setInstructions(""); })}>수정본 만들기</Button>
            {life.document.finalVersionId === versionId
              ? <Button size="sm" variant="outline" disabled={final.isPending} onClick={() => final.mutate(false)}>최종 지정 해제</Button>
              : <Button size="sm" variant="outline" disabled={final.isPending} onClick={() => final.mutate(true)}>이 버전을 최종으로 지정</Button>}
          </div>
        </section>
      ) : null}
      {err ? <ErrorMessage error={err} /> : null}
      <ConfirmRun pending={pending} onCancel={() => setPending(null)} onConfirm={() => pending?.run(pending.c.sha256)} />
    </div>
  );
}

/** Paragraph-level comparison (longest common subsequence); adjacent removed/added runs are shown as modified. */
type Row = { kind: "same" | "added" | "removed" | "modified"; a?: string; b?: string };
export function diffParagraphs(a: string[], b: string[]): Row[] {
  const n = a.length, m = b.length;
  if (n * m > 4_000_000) return [{ kind: "modified", a: a.join("\n"), b: b.join("\n") }];
  const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i]![j] = a[i] === b[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const raw: Row[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { raw.push({ kind: "same", a: a[i], b: b[j] }); i++; j++; }
    else if (L[i + 1]![j]! >= L[i]![j + 1]!) raw.push({ kind: "removed", a: a[i++] });
    else raw.push({ kind: "added", b: b[j++] });
  }
  while (i < n) raw.push({ kind: "removed", a: a[i++] });
  while (j < m) raw.push({ kind: "added", b: b[j++] });
  // Pair a removed paragraph directly followed by an added one as a modification.
  const out: Row[] = [];
  for (let k = 0; k < raw.length; k++) {
    const r = raw[k]!, nx = raw[k + 1];
    if (r.kind === "removed" && nx?.kind === "added") { out.push({ kind: "modified", a: r.a, b: nx.b }); k++; } else out.push(r);
  }
  return out;
}
const paras = (t?: ReviewText) => (t?.parts ?? []).flatMap((p) => p.text.split("\n")).map((s) => s.trim()).filter(Boolean);

function Pane({ v, label }: { v: LifecycleVersion; label: string }) {
  const preview = useDraftPreview(v.id, true);
  const url = useMemo(() => (preview.data ? URL.createObjectURL(preview.data.blob) : undefined), [preview.data]);
  return (
    <figure className="min-w-0 flex-1 space-y-1">
      <figcaption className="text-xs font-medium">{label}: v{v.seq} · {v.name}</figcaption>
      {preview.isError ? <Notice tone="info">이 버전의 렌더링된 보기가 없습니다. 아래 텍스트 비교를 사용하세요.</Notice>
        : !url ? <Loading what="문서 보기 불러오는 중" />
        : preview.data!.sha256 && preview.data!.sha256 !== v.sha256 ? <Notice tone="danger">받은 렌더링이 이 버전과 일치하지 않습니다.</Notice>
        : <iframe src={url} title={`v${v.seq} 렌더링된 보기`} className="h-[70vh] w-full rounded-md border bg-white" />}
    </figure>
  );
}

/** Two saved versions side by side (rendered previews) and their text comparison, from the saved artifacts. */
export function Compare({ life, a, b, onChange, onClose }: { life: Lifecycle; a: string; b: string; onChange: (a: string, b: string) => void; onClose: () => void }) {
  const va = life.versions.find((v) => v.id === a), vb = life.versions.find((v) => v.id === b);
  const ta = useReviewText(a, !!va), tb = useReviewText(b, !!vb);
  const rows = useMemo(() => (ta.data && tb.data ? diffParagraphs(paras(ta.data), paras(tb.data)) : null), [ta.data, tb.data]);
  const [view, setView] = useState<"text" | "preview">("text");
  if (!va || !vb) return null;
  const pick = (which: "a" | "b") => (
    <select aria-label={which === "a" ? "이전 버전" : "비교 버전"} className="rounded-md border bg-background px-2 py-1 text-sm" value={which === "a" ? a : b}
      onChange={(e) => (which === "a" ? onChange(e.target.value, b) : onChange(a, e.target.value))}>
      {life.versions.map((v) => <option key={v.id} value={v.id}>v{v.seq} {ORIGIN[v.meta?.origin ?? ""] ?? "초안"}</option>)}
    </select>
  );
  const changed = rows?.filter((r) => r.kind !== "same").length ?? 0;
  return (
    <section aria-label="버전 비교" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">버전 비교</span>{pick("a")}<span>→</span>{pick("b")}
        <div role="group" className="inline-flex rounded-md border p-0.5">
          {([["text", "텍스트 비교"], ["preview", "나란히 보기"]] as const).map(([m, l]) => (
            <button key={m} type="button" aria-pressed={view === m} onClick={() => setView(m)} className={cn("rounded-sm px-2 py-0.5", view === m ? "bg-secondary font-medium" : "hover:bg-accent")}>{l}</button>
          ))}
        </div>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={onClose}>비교 닫기</Button>
      </div>
      {va.sha256 === vb.sha256 ? <Notice tone="info">두 버전의 파일이 같습니다 (SHA-256 동일). 텍스트 변경이 없습니다.</Notice> : null}
      {view === "preview" ? <div className="flex gap-3"><Pane v={va} label="이전" /><Pane v={vb} label="비교" /></div>
        : ta.isError || tb.isError ? <ErrorMessage error={ta.error ?? tb.error} />
        : !rows ? <Loading what="텍스트 불러오는 중" />
        : (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">문단 단위 비교 · 변경 {changed}곳 · 추출된 텍스트 기준 (서식·표 배치·이미지는 비교하지 않습니다)</p>
            <div className="grid grid-cols-2 gap-x-3 text-(length:--text-document) leading-relaxed">
              {rows.map((r, k) => (
                <div key={k} className="contents">
                  <p className={cn("whitespace-pre-wrap px-1 py-0.5", r.kind === "removed" && "bg-red-50 line-through decoration-red-400 dark:bg-red-950/40", r.kind === "modified" && "bg-amber-50 dark:bg-amber-950/40", r.kind === "added" && "opacity-0")}>{r.a ?? " "}</p>
                  <p className={cn("whitespace-pre-wrap px-1 py-0.5", r.kind === "added" && "bg-green-50 dark:bg-green-950/40", r.kind === "modified" && "bg-amber-50 dark:bg-amber-950/40", r.kind === "removed" && "opacity-0")}>{r.b ?? " "}</p>
                </div>
              ))}
            </div>
          </div>
        )}
    </section>
  );
}
