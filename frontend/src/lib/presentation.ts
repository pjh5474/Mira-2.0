// Presentation glossary and mappings (Stage B D6, owner decision 2026-12-06): server states, codes and messages become CRA/PM/Reviewer
// wording HERE and nowhere else. The server's contract is unchanged; the original value always stays available as technical detail.
// Rules: Korean first, familiar clinical terms (CRA, PM, IRB, SOP, Protocol) kept; no distinction the API does not provide (a cancelled and a
// failed Writer run look the same); supplying a document to the Writer is never presented as proof that it was read or used.
import { ApiError } from "./api";

export const TERMS = {
  assistant: "Mira",
  writerRun: "문서 작성",
  executionContract: "실행 조건",
  executionApproval: "작성 실행 승인",
  paidConsent: "비용 발생 동의",
  requiredContent: "필수 작성 내용",
  requiredContentCheck: "필수 내용 점검",
  connected: "연결된 자료",
  opened: "열람한 자료",
  read: "읽은 자료",
  writerInputs: "작성에 사용하도록 전달된 자료",
  contentReview: "내용 검토",
  formalReview: "공식 검토",
  changesRequested: "수정 요청",
  approved: "해당 버전 승인",
  blocked: "작성 보류",
  locked: "잠긴 대화",
  blinded: "눈가림",
  unblinded: "비눈가림",
  privateConversation: "비공개 대화",
  simulated: "시뮬레이션"
} as const;

export type Tone = "neutral" | "info" | "warning" | "danger" | "success";
export interface Presented { label: string; tone: Tone; detail?: string }

const REVIEW: Record<string, Presented> = {
  open: { label: "검토 대기", tone: "warning" },
  approved: { label: TERMS.approved, tone: "success" },
  changes_requested: { label: TERMS.changesRequested, tone: "danger" },
  withdrawn: { label: "요청 철회", tone: "neutral" }
};
export const reviewStatus = (s: string): Presented => ({ ...(REVIEW[s] ?? { label: s, tone: "neutral" }), detail: s });

// ---- Think turns ---------------------------------------------------------------------------------------------------------------------
const TURN: Record<string, Presented> = {
  in_progress: { label: "Mira가 작업 중", tone: "info" },
  answered: { label: "답변", tone: "neutral" },
  pending_approval: { label: "승인 대기", tone: "info" },
  refused: { label: "접수되지 않음", tone: "danger" },
  failed: { label: "처리 실패", tone: "danger" },
  empty: { label: "답변 없음", tone: "warning" },
  uncertain_usage: { label: "사용량 확인 불가", tone: "warning" }
};
export const turnStatus = (s: string): Presented => ({ ...(TURN[s] ?? { label: s, tone: "neutral" }), detail: s });
export const turnPending = (s: string) => s === "in_progress";

// ---- Document production -------------------------------------------------------------------------------------------------------------
/** The stages of one proposal (D3): 제안 → 실행 조건 → 승인 → 작성 → 결과. */
export const STAGES = ["제안", "실행 조건", "승인", "작성", "결과"] as const;
export type Stage = 0 | 1 | 2 | 3 | 4;

export interface ProductionPresented extends Presented { stage: Stage; awaitingApproval: boolean; retry: boolean; outcome?: "draft" | "blocked" | "none" | "missing_output" }
/**
 * Proposal state (ledger) and draft state (conversation view) → one presented state. "pending" and a retryable "not_started" await the
 * user's approval of the shown execution conditions. An unavailable proposal differs from an unavailable result of a Writer run.
 */
export function productionState(p: { state: string; retryable?: boolean; draft: { state: string } | null }): ProductionPresented {
  const d = p.draft?.state;
  const detail = d ? `${p.state} / ${d}` : p.state;
  if (d === "draft") return { label: "초안 작성됨", tone: "success", stage: 4, awaitingApproval: false, retry: false, outcome: "draft", detail };
  if (d === "blocked") return { label: TERMS.blocked, tone: "danger", stage: 4, awaitingApproval: false, retry: false, outcome: "blocked", detail };
  if (d === "unavailable") return { label: "작성 결과 없음 — 취소 또는 실패", tone: "warning", stage: 4, awaitingApproval: false, retry: false, outcome: "none", detail };
  if (d === "missing_output") return { label: "작성 결과를 확인할 수 없음", tone: "warning", stage: 4, awaitingApproval: false, retry: false, outcome: "missing_output", detail };
  if (p.state === "preparing") return { label: "제안 정리 중 — 답변이 끝나면 승인할 수 있습니다", tone: "info", stage: 0, awaitingApproval: false, retry: false, detail };
  if (p.state === "unavailable") return { label: "제안 실행 불가", tone: "warning", stage: 0, awaitingApproval: false, retry: false, detail };
  if (p.state === "pending") return { label: "실행 조건 확인 후 승인 필요", tone: "info", stage: 1, awaitingApproval: true, retry: false, detail };
  if (p.state === "not_started" && p.retryable) return { label: "실행되지 않음 — 다시 승인할 수 있음", tone: "warning", stage: 1, awaitingApproval: true, retry: true, detail };
  if (p.state === "not_started") return { label: "실행되지 않음", tone: "warning", stage: 0, awaitingApproval: false, retry: false, detail };
  if (p.state === "running" || p.state === "queued" || d === "running") return { label: "작성 중", tone: "info", stage: 3, awaitingApproval: false, retry: false, detail };
  if (p.state === "uncertain" || d === "uncertain") return { label: "상태 확인 필요", tone: "warning", stage: 3, awaitingApproval: false, retry: false, detail };
  return { label: "확인 중", tone: "neutral", stage: 0, awaitingApproval: false, retry: false, detail };
}
export const productionPending = (p: { state: string; draft: { state: string } | null }) =>
  p.state === "running" || p.state === "queued" || p.draft?.state === "running";

const BASIS: Record<string, string> = { owner_reserved: "작성자가 정할 사항", to_resolve_from_sources: "자료에서 확인", specified: "지정된 값" };
export const requiredContentBasis = (b: string): Presented => ({ label: BASIS[b] ?? b, tone: "neutral", detail: b });

/** Writer input roles as the contract states them (free text in some paths); unknown text is shown as it is. */
const INPUT_ROLE: [RegExp, string][] = [[/^template/i, "양식"], [/^requirement/i, "요구 사항 근거"], [/^evidence/i, "사실 근거"], [/^reference/i, "참고 자료"], [/^source document/i, "자료"]];
export const inputRole = (r?: string) => (r ? INPUT_ROLE.find(([re]) => re.test(r))?.[1] ?? r : "");
/** Who put a Writer input into the proposal (output-binding.ts Origin). */
const INPUT_ORIGIN: Record<string, string> = { designated: "내가 지정", "think-added": "Mira가 추가", "owner-selected": "내가 선택", "case-file": "대화 자료",
  "run-artifact": "이전 초안", "platform-generated": "플랫폼 생성", user: "내가 선택", agent: "Mira가 찾음" };
export const inputOrigin = (o?: string | null) => (o ? INPUT_ORIGIN[o] ?? o : "");
export const sourceOrigin = (o?: string | null) => (o === "agent" ? "Mira가 찾음" : o === "user" ? "내가 선택" : o ?? "");
export const sourceDomain = (d: string) => (d === "company" ? "회사 지식" : "프로젝트");

export const usd = (n?: number | null) => (typeof n === "number" ? `$${n.toFixed(2)}` : "—");
/** A per-conversation ceiling: none on company-test (the server reports no number). */
export const caseLimit = (n?: number | null) => (typeof n === "number" && Number.isFinite(n) ? usd(n) : "제한 없음");
export const minutes = (ms?: number) => (typeof ms === "number" ? `${Math.round(ms / 60000)}분` : "—");

// ---- Errors --------------------------------------------------------------------------------------------------------------------------
/** Known server messages and codes, mapped to user wording; anything unknown gets a generic sentence plus the server's text. */
const ERRORS: [RegExp, string][] = [
  [/think_unavailable|assistant is not available/i, "지금은 Mira를 사용할 수 없습니다."],
  [/conversation locked/i, "권한 변경으로 이 대화가 잠겼습니다. 현재 권한으로 새 대화를 시작하세요."],
  [/access to a source of this conversation was removed/i, "이 대화의 자료 중 하나에 대한 접근 권한이 없어져 대화가 잠겼습니다."],
  [/Confirm the current execution settings/i, "실행 조건이 바뀌었습니다. 새 조건을 확인한 뒤 다시 승인하세요."],
  [/Review the exact production proposal/i, "제안 내용을 확인하고 승인한다는 표시가 필요합니다."],
  [/previous request has the same text/i, "직전 요청과 같은 내용입니다. 내용을 바꿔서 보내세요."],
  [/already in progress/i, "이전 요청을 처리하는 중입니다. 끝난 뒤 다시 보내세요."],
  [/newer version of .* was registered/i, "선택한 문서에 새 버전이 등록되었습니다. 목록을 새로 고친 뒤 다시 선택하세요."],
  [/same file name/i, "같은 파일 이름의 문서 두 개를 함께 연결할 수 없습니다."],
  [/selected company document is retired/i, "선택한 회사 문서가 폐기되었습니다."],
  [/share the draft with the project before requesting/i, "공식 검토를 요청하려면 먼저 초안을 프로젝트에 공유하세요."],
  [/already has an open review request/i, "이 버전에는 이미 진행 중인 공식 검토 요청이 있습니다."],
  [/this version is formally approved/i, "이 버전은 이미 공식 승인되었습니다. 새 검토는 새 버전에 대해 요청합니다."],
  [/no longer open/i, "검토 요청이 더 이상 진행 중이 아닙니다. 새로 고친 뒤 확인하세요."],
  [/requester or the draft's author cannot decide/i, "검토를 요청한 사람이나 초안 작성자는 공식 검토를 결정할 수 없습니다."],
  [/say what needs to change/i, "수정 요청에는 수정할 내용을 적어야 합니다."],
  [/version changed after the review was requested/i, "검토 요청 뒤 버전이 바뀌었습니다. 새 버전에 대해 다시 요청하세요."],
  [/span more than one site or include personal material/i, "자료가 여러 기관에 걸치거나 개인 자료를 포함해 초안을 공유할 수 없습니다. 비공개로 남습니다."],
  [/a file name with a supported extension is required/i, "지원하는 형식(DOCX, XLSX, PDF, MD, TXT, CSV, PPTX)의 파일을 고르세요."],
  [/at most 50 MiB/i, "파일은 50 MB 이하여야 합니다."],
  [/upload incomplete/i, "파일이 끝까지 올라가지 않았습니다. 다시 시도하세요."],
  [/effectiveFrom must be a date/i, "시행일이 올바른 날짜가 아닙니다."],
  [/the document is retired; restore it/i, "폐기된 문서입니다. 다시 사용으로 바꾼 뒤 새 버전을 등록하세요."],
  [/a title and a kind/i, "제목과 종류를 입력하세요."],
  [/kind must be sop, working_file or template/i, "회사 지식의 종류를 고르세요."],
  [/unknown site/i, "선택한 기관이 이 프로젝트에 없습니다."],
  [/a project keeps at least one PM/i, "프로젝트에는 PM이 한 명 이상 있어야 합니다. 다른 PM을 먼저 지정하세요."],
  [/assign another active PM to these projects first/i, "이 구성원이 유일한 PM인 프로젝트가 있습니다. 그 프로젝트에 다른 PM을 먼저 지정하세요."],
  [/keeps at least one active owner/i, "조직에는 활성 Owner가 한 명 이상 있어야 합니다."],
  [/invalid email/i, "이메일 주소가 올바르지 않습니다."],
  [/invalid role/i, "선택할 수 없는 역할입니다."],
  [/not an organization member/i, "조직의 활성 구성원이 아닙니다."],
  [/not a project member/i, "이 프로젝트의 구성원이 아닙니다. 먼저 프로젝트 구성원으로 추가하세요."],
  [/institution and site number required/i, "기관과 기관 번호를 입력하세요."],
  [/unknown institution/i, "기관 목록에 없는 기관입니다."],
  [/a name and an organization member as PM are required/i, "프로젝트 이름과 PM(조직 구성원)이 필요합니다."],
  [/unblinded access cannot be self-granted/i, "비눈가림 접근은 자신에게 부여할 수 없습니다."],
  [/the invitation is no longer open/i, "이미 수락되었거나 취소된 초대입니다."],
  [/failed its integrity check|content unavailable/i, "문서 내용을 확인할 수 없습니다 (저장된 파일이 등록된 버전과 일치하지 않거나 없음)."]
];
export function presentError(e: unknown): Presented {
  if (!(e instanceof ApiError)) return { label: "요청을 처리하지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.", tone: "danger", detail: String(e) };
  const detail = [e.serverMessage, e.reason].filter(Boolean).join(" — ");
  const known = ERRORS.find(([re]) => re.test(e.serverMessage) || (e.reason && re.test(e.reason)));
  if (known) return { label: known[1], tone: "danger", detail };
  if (e.status === 404) return { label: "찾을 수 없거나 볼 권한이 없습니다.", tone: "danger", detail };
  if (e.status === 403) return { label: "이 작업을 할 권한이 없습니다.", tone: "danger", detail };
  if (e.status === 409) return { label: "현재 상태에서는 할 수 없습니다. 새로 고친 뒤 다시 확인하세요.", tone: "warning", detail };
  return { label: "요청을 처리하지 못했습니다.", tone: "danger", detail };
}

/** The lock explanation (same facts as the existing page). */
export const LOCK_EXPLANATION = "권한 변경(기관 배정, 눈가림 해제, 역할, 문서 범위)으로 이 대화의 자료 중 하나 이상을 더 이상 볼 수 없게 되어 대화가 잠겼습니다. " +
  "이전 내용에 해당 자료가 들어 있을 수 있으므로 권한이 다시 부여되어도 잠긴 대화는 열리지 않으며, 이 대화에서 나온 초안도 더 이상 표시되지 않습니다. 현재 권한으로 새 대화를 시작하세요.";

/** Spend: unknown is never $0 (PF-07); reservations are bookings, not cost. */
export function usageText(u: { runs: number; settledUsd: number; active: number; reservedUsd: number; unknownSpendRuns: number }) {
  return `${u.runs}회 · 확정 $${u.settledUsd.toFixed(4)}` + (u.active ? ` · 진행 중 ${u.active}건 (예약 $${u.reservedUsd.toFixed(4)})` : "")
    + (u.unknownSpendRuns ? ` · 비용 미확인 ${u.unknownSpendRuns}건` : "");
}

export const dateTime = (t?: number | null) => (t ? new Date(t).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" }) : "");
export const shortDate = (t?: number | null) => {
  if (!t) return "";
  const d = new Date(t), now = new Date();
  return d.toDateString() === now.toDateString() ? d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("ko-KR", { month: "short", day: "numeric" });
};

/** A conversation title from the user's first request, without any model call (D2): its first line, shortened. */
export const titleFromRequest = (text: string) => {
  const line = text.trim().split(/\r?\n/)[0]!.replace(/\s+/g, " ");
  return line.length > 60 ? line.slice(0, 59) + "…" : line;
};

export const ROLE: Record<string, string> = { pm: "PM", lead_cra: "Lead CRA", cra: "CRA", reviewer: "Reviewer/QA", contributor: "Contributor", viewer: "Viewer" };
/** Organization roles (a different concept from project roles: they grant administration, never project content). */
export const ORG_ROLE: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Member" };
/** Project actions as the server grants them per role (permissions.ts); shown, never decided, here. */
export const PROJECT_ACTION: Record<string, string> = {
  "doc.read": "문서 보기", "doc.register": "문서 등록", "assistant.use": "Mira 사용", "execution.approve": "문서 작성 실행 승인", "draft.review": "초안 검토 보기",
  "draft.export": "초안 내보내기", "draft.share": "초안 공유·검토 요청", "draft.approve": "공식 검토 결정", "project.members": "팀 관리", "site.manage": "기관 추가",
  "site.assign": "기관 배정", "record.approve": "기록 승인(연락·이슈·조치·결정·마일스톤)", "audit.read": "프로젝트 감사 기록", "usage.read": "프로젝트 사용량"
};
/** Run roles in usage records. */
export const RUN_ROLE: Record<string, string> = { think: "Mira (Think)", assistant: "Mira (Assistant)", writer: "문서 작성 (Writer)" };

/** Audit actions → wording. Unknown actions are shown as recorded. The original code always stays visible. */
const AUDIT: Record<string, string> = {
  "org.bootstrap": "조직 생성", "org.owner_invitation": "Owner 초대 (플랫폼)", "org.invite": "구성원 초대", "org.invitation_revoked": "초대 취소", "org.join": "초대 수락 (조직 가입)",
  "org.member_status": "구성원 상태 변경", "org.export": "기록 내보내기",
  "project.create": "프로젝트 생성", "project.member": "프로젝트 역할 변경", "project.unblinded": "비눈가림 접근 변경", "project.unblinding_authority": "비눈가림 권한자 지정 변경",
  "site.create": "기관 추가", "site.assign": "기관 배정 변경",
  "document.register": "문서 등록", "document.content_failed": "문서 내용 확인 실패", "document.issue_denied": "문서 제공 거부",
  "knowledge.register": "회사 지식 등록", "knowledge.version": "회사 지식 새 버전", "knowledge.retire": "회사 지식 폐기", "knowledge.restore": "회사 지식 다시 사용",
  "conversation.create": "대화 시작", "conversation.delete": "대화 삭제", "conversation.delete_work": "대화 삭제에 따른 작업 취소", "conversation.locked": "대화 잠김",
  "conversation.source_attached": "대화 자료 연결",
  "record.proposed": "기록 제안", "record.approved": "기록 승인", "record.rejected": "기록 제안 반려", "record.agent_read": "Mira 기록 조회", "record.updated": "기록 개정 승인", "record.owner_changed": "기록 담당자 연결 변경",
  "think.open": "Mira 자료 열람", "think.discover": "Mira 자료 찾기", "think.stage": "Mira 자료 준비",
  "execution.approve": "문서 작성 실행 승인", "execution.admitted": "문서 작성 시작 허용", "execution.refused": "문서 작성 거부", "execution.abort": "문서 작성 중단",
  "execution.duplicate": "중복 실행 요청", "execution.confirmation_required": "실행 조건 재확인 요구",
  "writer.admit": "Writer 시작 확인", "writer.stage": "Writer 자료 준비", "writer.continue": "Writer 계속",
  "draft.publish": "초안 생성", "draft.share": "초안 공유", "draft.review": "초안 검토 기록", "draft.content_review": "내용 검토 기록", "draft.review_view": "초안 본문 열람", "draft.preview_pdf": "초안 PDF 사본 제공",
  "draft.export": "초안 내보내기", "draft.export_attempt": "초안 내보내기 시도", "draft.export_denied": "초안 내보내기 거부", "draft.export_failed": "초안 내보내기 실패", "draft.approve": "초안 승인",
  "review.request": "공식 검토 요청", "review.approved": "공식 검토 승인", "review.changes_requested": "공식 검토 수정 요청", "review.withdrawn": "공식 검토 요청 철회",
  "blinded.read": "비눈가림 자료 열람", "blinded.access_authorized": "비눈가림 자료 접근 허용"
};
export const auditAction = (a: string) => AUDIT[a] ?? a;
/** The area an audit action belongs to (for the filter), from its prefix. */
export const auditArea = (a: string) => {
  const p = a.split(".")[0]!;
  return ["org"].includes(p) ? "조직" : ["project", "site"].includes(p) ? "프로젝트·기관" : ["document", "knowledge", "blinded"].includes(p) ? "문서·회사 지식"
    : ["draft", "review"].includes(p) ? "초안·검토" : ["conversation", "think", "execution", "writer"].includes(p) ? "대화·작성" : "기타";
};

export const KNOWLEDGE_KIND: Record<string, string> = { sop: "SOP", working_file: "작업 파일", template: "회사 양식" };
/** Company Knowledge state: retirement keeps the document and its versions (not deletion); it only stops new selection. */
export const knowledgeStatus = (retired: unknown): Presented => retired
  ? { label: "폐기됨", tone: "neutral", detail: "retired: kept and readable where already used; not offered for new work" }
  : { label: "사용 중", tone: "success" };
export const fileSize = (n?: number) => typeof n !== "number" ? "" : n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
/** A registered effective date, shown exactly as recorded (YYYY-MM-DD; no time-zone conversion). */
export const effectiveDate = (d?: string | null) => d ?? "";
export const documentKind = (k: string) => (k === "template" ? "양식" : k === "draft" ? "초안" : "자료");

// ---- documents and review (Stage C increment 3) ---------------------------------------------------------------------------------------
// Required-content assessment (src/studio/required-content.ts). Every value is mapped; an unknown one is shown as recorded, never as a pass.
const ATTENTION: Record<string, Presented> = {
  contract_invalid: { label: "필수 내용 계약 문제", tone: "danger" },
  ledger_conflict: { label: "Writer 보고 상충", tone: "danger" },
  value_conflict: { label: "승인된 값과 다름", tone: "danger" },
  source_disallowed: { label: "승인되지 않은 근거 인용", tone: "danger" },
  blocked: { label: "충돌로 보류", tone: "danger" },
  verified_but_omitted: { label: "자료로 확인되었으나 문서에 빠짐", tone: "danger" },
  unresolved_mandatory: { label: "필수 항목 미해결", tone: "danger" },
  reported_but_not_found: { label: "포함 보고됐으나 문서에서 찾지 못함", tone: "danger" },
  source_unverified: { label: "자료 확인 근거 없음", tone: "warning" },
  inclusion_unverified: { label: "포함 여부 미확인", tone: "warning" },
  owner_action: { label: "작성자 결정 필요", tone: "warning" },
  not_reported: { label: "Writer 보고 없음", tone: "warning" },
  ledger_duplicate: { label: "중복 보고", tone: "warning" }
};
export const attention = (a: string): Presented => ({ ...(ATTENTION[a] ?? { label: a, tone: "warning" }), detail: a });

const CONTRACT: Record<string, string> = { declared: "선언됨", none_required: "필수 항목 없음 (사유 있음)", empty_unjustified: "비어 있음 (사유 없음)", missing: "없음" };
export const contractStatus = (s: string) => CONTRACT[s] ?? s;

const WRITER_STATUS: Record<string, string> = { included: "포함했다고 보고", placeholder: "빈칸으로 둠", blocked: "충돌로 보류", not_reported: "보고 없음" };
export const writerStatus = (s: string) => WRITER_STATUS[s] ?? s;

const REPORT_STATUS: Record<string, string> = { reported: "있음", not_reported: "없음", invalid: "형식 오류" };
export const reportStatus = (s: string) => REPORT_STATUS[s] ?? s;

/** Platform document check of one item. Drafts from before assessment schema 2 carry a plain string: shown as recorded, never upgraded. */
const LEGACY_CHECK: Record<string, string> = { found_in_document: "본문 문자열 있음 (이전 형식, 본문만 확인)", not_found_in_document: "본문에서 찾지 못함 (이전 형식)", not_checked: "확인 안 함" };
export function documentCheck(c: unknown): string {
  if (!c) return "확인 기록 없음";
  if (typeof c === "string") return LEGACY_CHECK[c] ?? c;
  const x = c as { status: string; parts?: string[]; reason?: string };
  if (x.status === "text_present") return `값 문자열 있음 (${(x.parts ?? []).map(partLabel).join(", ")}) · 위치·정확성은 확인하지 않음`;
  if (x.status === "text_absent") return "문서에서 찾지 못함";
  if (x.status === "not_found_in_inspected") return "확인한 부분에서 찾지 못함 (일부 부분은 확인하지 못함)";
  if (x.status === "unverified") return `확인하지 못함${x.reason ? ` (${x.reason})` : ""}`;
  if (x.status === "not_applicable") return "해당 없음 (값이 정해지지 않은 항목)";
  return x.status;
}

const PART: Record<string, string> = { body: "본문", header: "머리글", footer: "바닥글", footnotes: "각주", endnotes: "미주" };
export const partLabel = (p: string) => PART[p] ?? p;

/** A draft's status line (api.ts draftNotice): it follows the latest formal decision of that exact version. Never release or issuance. */
export function draftNotice(notice: string | null | undefined): Presented {
  if (notice?.startsWith("Formally approved")) return { label: TERMS.approved, tone: "success", detail: notice };
  if (notice?.includes("Changes requested")) return { label: TERMS.changesRequested, tone: "danger", detail: notice };
  return { label: "초안", tone: "neutral", detail: notice ?? undefined };
}

/** Where a document is visible (documents.scope). */
export function documentScope(scope: string | undefined, site?: string | null): Presented {
  if (scope === "user") return { label: "비공개 초안 · 나만 볼 수 있음", tone: "neutral" };
  if (scope === "site") return { label: `기관 공유${site ? ` · ${site}` : ""}`, tone: "neutral" };
  if (scope === "project") return { label: "프로젝트 공유", tone: "neutral" };
  return { label: scope ?? "공유 범위 확인 불가", tone: "neutral" };
}
