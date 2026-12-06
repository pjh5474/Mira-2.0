// Presentation mapping (owner decision 2026-12-06): server states, codes and messages are mapped to CRA/PM/Reviewer wording HERE, in one
// place. The server's contract is unchanged; the original value is always kept as technical detail (progressive disclosure), never dropped.
// PROVISIONAL wording for Stage A; the vocabulary is reviewed with the owner in Stage B.
import { ApiError } from "./api";

export type Tone = "neutral" | "info" | "warn" | "bad" | "ok";
export interface Presented { label: string; tone: Tone; detail?: string }

const REVIEW: Record<string, Presented> = {
  open: { label: "검토 대기", tone: "warn" },
  approved: { label: "공식 승인됨 (발행 아님)", tone: "ok" },
  changes_requested: { label: "수정 요청됨", tone: "bad" },
  withdrawn: { label: "요청 철회됨", tone: "neutral" }
};
export const reviewStatus = (s: string): Presented => ({ ...(REVIEW[s] ?? { label: s, tone: "neutral" }), detail: s });

// Document production: the proposal's engine state, then the draft state derived from the run (api.ts conversation view).
const PRODUCTION: Record<string, Presented> = {
  pending: { label: "실행 승인 대기", tone: "info" },
  running: { label: "작성 중", tone: "info" },
  uncertain: { label: "상태 확인 필요", tone: "warn" },
  not_started: { label: "실행되지 않음", tone: "warn" },
  draft: { label: "초안 완료", tone: "ok" },
  blocked: { label: "작성 보류: 자료 간 충돌", tone: "bad" },
  // A run that ended without a usable result (cancelled, failed, lost). The server does not say which; the wording must not guess.
  unavailable: { label: "결과 없음 (취소 또는 실패)", tone: "warn" },
  missing_output: { label: "결과 파일 확인 불가", tone: "bad" }
};
export const productionStatus = (proposalState: string, draftState?: string | null): Presented => {
  const key = draftState && draftState !== "pending" && draftState !== "running" ? draftState : proposalState;
  return { ...(PRODUCTION[key] ?? { label: key, tone: "neutral" }), detail: draftState ? `${proposalState} / ${draftState}` : proposalState };
};

const BASIS: Record<string, string> = { owner_reserved: "작성자가 정할 사항", to_resolve_from_sources: "자료에서 확인", specified: "지정된 값" };
export const requiredContentBasis = (b: string): Presented => ({ label: BASIS[b] ?? b, tone: "neutral", detail: b });

/** Known server messages and codes, mapped to user wording; anything unknown is shown with a generic sentence plus the server's text. */
const ERRORS: [RegExp, string][] = [
  [/think_unavailable|assistant is not available/i, "지금은 Mira Assistant를 사용할 수 없습니다."],
  [/conversation locked/i, "권한 변경으로 이 대화가 잠겼습니다. 현재 권한으로 새 대화를 시작하세요."],
  [/access to a source of this conversation was removed/i, "이 대화의 자료 중 하나에 대한 접근 권한이 없어져 대화가 잠겼습니다."],
  [/Confirm the current execution settings/i, "실행 조건이 바뀌었습니다. 새 조건을 확인한 뒤 다시 승인하세요."],
  [/Review the exact production proposal/i, "제안 내용을 확인했다는 표시가 필요합니다."]
];
export function presentError(e: unknown): Presented {
  if (!(e instanceof ApiError)) return { label: "요청을 처리하지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.", tone: "bad", detail: String(e) };
  const detail = [e.serverMessage, e.reason].filter(Boolean).join(" — ");
  const known = ERRORS.find(([re]) => re.test(e.serverMessage) || (e.reason && re.test(e.reason)));
  if (known) return { label: known[1], tone: "bad", detail };
  if (e.status === 404) return { label: "찾을 수 없거나 볼 권한이 없습니다.", tone: "bad", detail };
  if (e.status === 403) return { label: "이 작업을 할 권한이 없습니다.", tone: "bad", detail };
  if (e.status === 409) return { label: "현재 상태에서는 할 수 없습니다. 새로 고친 뒤 다시 확인하세요.", tone: "warn", detail };
  return { label: "요청을 처리하지 못했습니다.", tone: "bad", detail };
}

/** Spend: unknown is never $0 (PF-07); reservations are bookings, not cost. */
export function usageText(u: { runs: number; settledUsd: number; active: number; reservedUsd: number; unknownSpendRuns: number }) {
  return `${u.runs}회 · 확정 $${u.settledUsd.toFixed(4)}` + (u.active ? ` · 진행 중 ${u.active}건 (예약 $${u.reservedUsd.toFixed(4)})` : "")
    + (u.unknownSpendRuns ? ` · 비용 미확인 ${u.unknownSpendRuns}건` : "");
}

export const dateTime = (t?: number | null) => (t ? new Date(t).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" }) : "");
