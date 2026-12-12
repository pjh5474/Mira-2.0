// 필수 내용 점검 (required-content assessment) of one draft, as recorded at publication. Never a pass/fail: the summary says whether anything
// was flagged for a person, and that no flag is not a pass. The Writer's own report (a claim, not evidence) and the platform's text check of
// the document are kept apart for every item. Incomplete inspections, legacy assessments and the server's limitations stay visible.
import type { Assessment, AssessedItem } from "@/lib/contracts";
import { TERMS, attention, contractStatus, documentCheck, partLabel, reportStatus, requiredContentBasis, writerStatus } from "@/lib/presentation";
import { Notice, StatusBadge, TechnicalDetail } from "@/components/status";
import { Button } from "@/components/ui/button";

/**
 * Three kinds of flags, each with its own response (owner, 2026-12-12): a value that differs from what was approved; evidence or inclusion a
 * person must still confirm; and decisions or completion only a person makes (signature, issuance, classification). Unflagged items last.
 */
const GROUPS: { key: string; title: string; hint: string; flags: string[] }[] = [
  { key: "value", title: "값 불일치", hint: "승인된 값·근거와 다르게 쓰였을 수 있습니다. 문서와 근거를 대조하세요.", flags: ["value_conflict", "ledger_conflict", "blocked", "source_disallowed"] },
  { key: "evidence", title: "근거·포함 확인 필요", hint: "근거가 확인되지 않았거나 문서에서 찾지 못했습니다.", flags: ["verified_but_omitted", "unresolved_mandatory", "reported_but_not_found", "source_unverified", "inclusion_unverified", "not_reported", "ledger_duplicate", "contract_invalid"] },
  { key: "human", title: "사람의 결정·완료 필요", hint: "서명·발행·분류처럼 사람이 정하거나 채울 항목입니다. Writer 오류가 아닙니다.", flags: ["owner_action"] }
];
/** Text to look for in the document: the approved (or reported) value without evidence markers, and its dates, numbers and identifiers. */
const present = (i: AssessedItem) => (i.documentCheck as { status?: string } | null)?.status === "text_present";
const findTerms = (i: AssessedItem) => {
  const v = (i.approvedValue ?? i.writer?.value ?? "").replace(/\s*[[(（]\s*ev-\d{4,6}[^\])）]*[\])）]/g, "").trim();
  return v ? [v, ...(v.normalize("NFKC").match(/[A-Za-z]*\d[\w./:-]*/g) ?? []).map((t) => t.replace(/[.:/-]+$/, ""))] : [];
};

/** Items the assessment flagged for a person, as recorded (no count is derived beyond the recorded flags). */
export const flagged = (a?: Assessment | null) => (a?.items ?? []).filter((i) => !!i.attention);

/** The one-paragraph state of the assessment, used in the panel and before a formal decision. */
export function AssessmentSummary({ a }: { a?: Assessment | null }) {
  if (!a) return <Notice tone="warning" title={`${TERMS.requiredContentCheck} 결과 없음`}>이 버전에는 기록된 점검 결과가 없습니다. 필요한 내용은 사람이 모두 확인해야 합니다.</Notice>;
  const f = flagged(a);
  if (a.needsAttention) return (
    <Notice tone="warning" title="확인 필요">
      <p>완료나 발송 전에 사람이 확인해야 할 항목이 있습니다{f.length ? ` (${f.length}개 항목)` : ""}.</p>
      {f.length ? <ul className="list-disc pl-4">{f.map((i, n) => <li key={n}>{i.item} — {attention(i.attention!).label}</li>)}</ul> : null}
    </Notice>
  );
  if (!a.contract) return <Notice tone="warning" title="이전 형식의 점검">필수 내용 계약 확인 근거가 없는 이전 형식입니다. 사람이 모두 확인해야 합니다.</Notice>;
  return <Notice tone="info" title="자동 점검에서 표시된 항목 없음">모든 요구 사항을 찾았다는 뜻은 아니며, 사람의 검토가 필요합니다. 아래 한계를 함께 확인하세요.</Notice>;
}

function Item({ i, onLocate, onSources }: { i: AssessedItem; onLocate?: (terms: string[]) => void; onSources?: () => void }) {
  const basis = requiredContentBasis(i.basis);
  const w = i.writer ?? { status: "not_reported" };
  const extra = (i.issues ?? []).filter((x) => x !== i.attention);
  return (
    <li className="space-y-1.5 rounded-md border px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{i.item}</span>
        <span className="text-xs text-muted-foreground" title={i.basis}>{basis.label}</span>
        {i.attention ? <StatusBadge className="ml-auto" value={attention(i.attention)} /> : null}
      </div>
      {(onLocate && present(i) && findTerms(i).length) || (onSources && i.writer?.sources?.length) ? (
        <div className="flex flex-wrap gap-2">
          {onLocate && present(i) && findTerms(i).length ? <Button size="xs" variant="outline" onClick={() => onLocate(findTerms(i))}>문서에서 보기</Button> : null}
          {onSources && i.writer?.sources?.length ? <Button size="xs" variant="ghost" onClick={onSources}>근거 자료 보기</Button> : null}
        </div>
      ) : null}
      {i.approvedValue ? <p className="text-xs"><span className="text-muted-foreground">승인된 값 </span>{i.approvedValue}</p> : null}
      <dl className="grid grid-cols-[6.5rem_1fr] gap-x-2 gap-y-1 text-xs">
        <dt className="text-muted-foreground">Writer 보고<span className="block">(자체 보고, 증거 아님)</span></dt>
        <dd className="min-w-0 space-y-0.5">
          <p>{writerStatus(w.status)}{w.verifiedInSources ? " · 자료에서 확인했다고 보고" : ""}</p>
          {w.value ? <p>값: {w.value}{w.location ? ` · 위치: ${w.location}` : ""}</p> : w.location ? <p>위치: {w.location}</p> : null}
          {w.sources?.length ? <p className="text-muted-foreground">인용: {w.sources.map((s) => s.file + (s.location ? ` (${s.location})` : "")).join("; ")}</p> : null}
          {w.reason ? <p className="text-muted-foreground">사유: {w.reason}</p> : null}
        </dd>
        <dt className="text-muted-foreground">플랫폼 문서 확인</dt>
        <dd className="min-w-0">{documentCheck(i.documentCheck)}</dd>
      </dl>
      {extra.length ? <p className="text-xs text-muted-foreground">다른 표시: {extra.map((x) => attention(x).label).join(", ")}</p> : null}
      {i.notes?.length ? <TechnicalDetail summary="점검 메모 (서버 원문)"><ul className="list-disc pl-4">{i.notes.map((n, k) => <li key={k}>{n}</li>)}</ul></TechnicalDetail> : null}
    </li>
  );
}

export function AssessmentDetail({ a, onLocate, onSources }: { a?: Assessment | null; onLocate?: (terms: string[]) => void; onSources?: () => void }) {
  if (!a) return null;
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-[7rem_1fr] gap-x-2 gap-y-1 text-xs">
        <dt className="text-muted-foreground">필수 내용 계약</dt>
        <dd>{a.contract ? <>{contractStatus(a.contract.status)}{a.contract.rationale ? ` — ${a.contract.rationale}` : ""}</> : "기록 없음 (이전 형식)"}</dd>
        {a.reportStatus ? <><dt className="text-muted-foreground">Writer 보고</dt><dd>{reportStatus(a.reportStatus)}</dd></> : null}
        <dt className="text-muted-foreground">확인한 부분</dt>
        <dd>{a.partsRead?.length ? a.partsRead.map(partLabel).join(", ") : a.partsRead === null ? "문서를 읽지 못함" : "기록 없음"}</dd>
      </dl>
      {a.contract?.issues?.length ? <Notice tone="danger" title="필수 내용 계약 문제"><ul className="list-disc pl-4">{a.contract.issues.map((x, k) => <li key={k}>{x}</li>)}</ul></Notice> : null}
      {a.inspection && a.inspection.complete === false ? (
        <Notice tone="warning" title="문서 일부를 확인하지 못했습니다">
          <ul className="list-disc pl-4">{a.inspection.skipped.map((x, k) => <li key={k}>{x.name} ({x.reason})</li>)}</ul>
        </Notice>
      ) : null}
      {a.items.length ? (
        <div className="space-y-4">
          {[...GROUPS, { key: "none", title: "표시 없음", hint: "자동 점검에서 표시된 것이 없을 뿐, 통과를 뜻하지 않습니다.", flags: [] as string[] }].map((g) => {
            const known = GROUPS.flatMap((x) => x.flags);
            const items = a.items.filter((i) => g.key === "none" ? !i.attention : g.key === "evidence" ? !!i.attention && (g.flags.includes(i.attention) || !known.includes(i.attention)) : !!i.attention && g.flags.includes(i.attention));
            return items.length ? (
              <section key={g.key} aria-label={g.title} className="space-y-2">
                <h4 className="text-xs font-medium">{g.title} <span className="text-muted-foreground">{items.length}</span></h4>
                <p className="text-xs text-muted-foreground">{g.hint}</p>
                <ul className="space-y-2">{items.map((i, k) => <Item key={k} i={i} onLocate={onLocate} onSources={onSources} />)}</ul>
              </section>
            ) : null;
          })}
        </div>
      ) : <p className="text-muted-foreground">점검할 항목이 없습니다.</p>}
      <div>
        <h4 className="text-xs font-medium">점검의 한계</h4>
        <p className="text-xs text-muted-foreground">자동 점검은 사람의 검토를 대신하지 않습니다. 서버가 기록한 한계 (원문):</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">{(a.limitations ?? []).map((l, k) => <li key={k}>{l}</li>)}</ul>
      </div>
    </div>
  );
}
