// 사용량 (org.usage): the existing usage report, derived from every conversation's case ledger on request (PF-07). Kept distinct: settled
// (known spend of settled runs), reserved (active bookings, not cost) and unknown (runs whose spend is unknown, never shown as zero).
// Estimates from Mira's own records, not a Cloudflare or model-provider invoice. Totals here are sums of the rows shown, labelled as such.
import { useState } from "react";
import type { UsageReport } from "@/lib/contracts";
import { RUN_ROLE } from "@/lib/presentation";
import { EmptyState, ErrorMessage, Loading, Notice, StatusBadge, TechnicalDetail } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdminPage, useNames } from "./common";
import { useUsage } from "./data";

type Row = UsageReport["rows"][number];
const money = (n: number) => `$${n.toFixed(4)}`;

/** Settled spend of a row: a known amount, or a known part plus runs whose spend is unknown. Never "$0" when something is unknown. */
function Settled({ r }: { r: Pick<Row, "settledUsd" | "unknownSpendRuns" | "runs" | "active"> }) {
  if (!r.unknownSpendRuns) return <span>{money(r.settledUsd)}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {r.settledUsd > 0 ? <span>{money(r.settledUsd)} 이상</span> : <span className="text-muted-foreground">알 수 없음</span>}
      <StatusBadge value={{ label: `비용 미확인 ${r.unknownSpendRuns}건`, tone: "warning", detail: "spend unknown: not zero" }} />
    </span>
  );
}

export function UsagePage() {
  const q = useUsage();
  const names = useNames();
  const [project, setProject] = useState("all");
  const data = q.isError ? undefined : q.data;
  const rows = (data?.rows ?? []).filter((r) => project === "all" || r.project_id === project);
  const projects = [...new Set((data?.rows ?? []).map((r) => r.project_id))];
  const label = (id: string) => names.project(id) ?? `프로젝트 ${id.slice(0, 10)}…`;
  const sum = rows.reduce((a, r) => ({ runs: a.runs + r.runs, active: a.active + r.active, reservedUsd: a.reservedUsd + r.reservedUsd, settledUsd: a.settledUsd + r.settledUsd,
    unknownSpendRuns: a.unknownSpendRuns + r.unknownSpendRuns }), { runs: 0, active: 0, reservedUsd: 0, settledUsd: 0, unknownSpendRuns: 0 });
  return (
    <AdminPage title="사용량" permission="org.usage" meta={<span>Mira 기록에서 계산한 추정치 · 청구 금액 아님</span>}
      actions={<Button size="sm" variant="outline" onClick={() => q.refetch()} disabled={q.isFetching}>{q.isFetching ? "계산 중…" : "다시 계산"}</Button>}>
      <Notice tone="info" title="추정치입니다.">
        <p>각 대화의 실행 기록에서 지금 계산한 값이며 Cloudflare나 모델 제공자의 청구서가 아닙니다. 확정 비용은 끝난 실행의 알려진 비용, 예약은 진행 중 실행에 잡아 둔 한도(비용 아님), 비용 미확인은 비용을 알 수 없는 실행 수입니다. 미확인 비용은 0으로 계산하지 않습니다.</p>
      </Notice>
      {q.isError ? <ErrorMessage error={q.error} /> : !data ? <Loading what="실행 기록에서 계산하는 중" /> : (
        <>
          {!data.complete ? (
            <Notice tone="warning" title="일부 대화의 기록을 읽지 못해 합계가 불완전합니다.">
              <p>읽지 못한 대화 {data.unavailableConversations.length}건은 아래 표에 포함되지 않았습니다.</p>
            </Notice>
          ) : null}
          {!data.rows.length ? <EmptyState title="아직 실행 기록이 없습니다.">Mira 대화나 문서 작성이 실행되면 이곳에 표시됩니다.</EmptyState> : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {projects.length > 1 ? (
                  <Select value={project} onValueChange={(v) => setProject(String(v ?? "all"))}>
                    <SelectTrigger size="sm" className="w-auto min-w-48" aria-label="프로젝트"><SelectValue>{(v: string) => v === "all" ? "모든 프로젝트" : label(v)}</SelectValue></SelectTrigger>
                    <SelectContent><SelectItem value="all">모든 프로젝트</SelectItem>{projects.map((p) => <SelectItem key={p} value={p}>{label(p)}</SelectItem>)}</SelectContent>
                  </Select>
                ) : null}
              </div>
              <dl className="grid grid-cols-2 gap-3 rounded-md border px-4 py-3 sm:grid-cols-4" aria-label="표시된 행의 합계">
                <div><dt className="text-xs text-muted-foreground">실행</dt><dd className="font-medium">{sum.runs}회</dd></div>
                <div><dt className="text-xs text-muted-foreground">확정 비용 (알려진 금액)</dt><dd className="font-medium"><Settled r={sum} /></dd></div>
                <div><dt className="text-xs text-muted-foreground">진행 중 · 예약 (비용 아님)</dt><dd className="font-medium">{sum.active}건 · {money(sum.reservedUsd)}</dd></div>
                <div><dt className="text-xs text-muted-foreground">비용 미확인</dt><dd className="font-medium">{sum.unknownSpendRuns ? `${sum.unknownSpendRuns}건` : "없음"}</dd></div>
              </dl>
              <table className="w-full table-fixed text-left">
                <caption className="sr-only">사용량</caption>
                <thead className="hidden text-xs text-muted-foreground md:table-header-group"><tr className="border-b">
                  <th className="h-row pr-3 font-normal">프로젝트 · 사용자</th><th className="h-row w-36 pr-3 font-normal">실행 주체</th><th className="h-row w-24 pr-3 font-normal">실행</th>
                  <th className="h-row w-40 pr-3 font-normal">진행 중 · 예약</th><th className="h-row w-56 font-normal">확정 비용</th>
                </tr></thead>
                <tbody>{rows.map((r, i) => (
                  <tr key={i} className="border-b align-top" data-usage-row={i}>
                    <td className="py-2 pr-3">
                      <p className="font-medium break-words">{label(r.project_id)}</p>
                      <p className="text-xs text-muted-foreground">{r.user_id ? names.user(r.user_id) : "사용자 구분 없음"}</p>
                      <div className="mt-1 space-y-0.5 text-xs md:hidden">
                        <p>{RUN_ROLE[r.role] ?? r.role} · {r.runs}회{r.active ? ` · 진행 중 ${r.active}건 (예약 ${money(r.reservedUsd)})` : ""}</p>
                        <p><Settled r={r} /></p>
                      </div>
                    </td>
                    <td className="hidden py-2 pr-3 md:table-cell">{RUN_ROLE[r.role] ?? r.role}</td>
                    <td className="hidden py-2 pr-3 md:table-cell">{r.runs}회{r.executed !== r.runs ? <span className="block text-xs text-muted-foreground">실제 실행 {r.executed}</span> : null}</td>
                    <td className="hidden py-2 pr-3 md:table-cell">{r.active ? `${r.active}건 · ${money(r.reservedUsd)}` : <span className="text-muted-foreground">없음</span>}</td>
                    <td className="hidden py-2 md:table-cell"><Settled r={r} />{r.reconciledRuns ? <span className="block text-xs text-muted-foreground">정산 확인 {r.reconciledRuns}건</span> : null}</td>
                  </tr>
                ))}</tbody>
              </table>
              <TechnicalDetail summary="계산 기준 (서버 설명)">{data.note}</TechnicalDetail>
            </>
          )}
        </>
      )}
    </AdminPage>
  );
}
