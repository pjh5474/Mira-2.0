// Mira Document Studio (private development UI). All dynamic content is written as text nodes and attributes only (no HTML parsing
// of any value): source documents can carry injected text. The Studio token lives only in this tab's sessionStorage and is typed by the user.
"use strict";

// ---- UI strings (Korean). Kept together so a future localization has one place to change. ------------------------------------
const STR = {
  title: "Mira Document Studio",
  banner: "현재 개발 테스트 환경입니다. 가상(Synthetic) 임상시험 자료만 사용할 수 있으며, 실제 임상시험 문서 및 개인정보가 포함된 자료의 업로드를 금지합니다.",
  ackText: "업로드하는 모든 파일이 실제 임상시험 정보 및 개인정보를 포함하지 않는 가상 테스트 자료임을 확인합니다.",
  loginTitle: "접속", loginHint: "Studio 토큰을 입력하세요. 토큰은 이 탭의 세션에만 보관되며 서버 코드에는 포함되지 않습니다.",
  token: "Studio 토큰", login: "접속", logout: "접속 해제", reload: "새로 고침",
  badToken: "토큰이 올바르지 않거나 Studio가 설정되어 있지 않습니다.", netError: "서버에 연결하지 못했습니다.",
  environment: "실행 환경", runtime: "런타임", echo: "Echo (모의 실행, 비용 없음)", live: "Live AI (유료)", paid: "유료 실행",
  enabled: "사용", disabled: "사용 안 함", writerModel: "작성 모델", judgeModel: "검토(Judge) 모델", judge: "Judge 검토",
  budget: "예산 한도(추정)", perRun: "실행당", perCase: "케이스당", tools: "도구 구성", turns: "최대 턴", seeding: "스냅샷 시드(실험)",
  cases: "케이스", newCase: "새 케이스", caseTitle: "케이스 이름", create: "만들기", back: "← 케이스 목록", noCases: "아직 케이스가 없습니다.", open: "열기",
  files: "업로드한 문서", upload: "문서 업로드", roleTemplate: "대상 서식(빈 양식)", roleReference: "참고 문서", roleEvidence: "추가 근거(수정용)",
  chooseFiles: "파일 선택", uploadBtn: "업로드", ackRequired: "업로드 전에 위 확인란에 체크해야 합니다.", uploaded: "업로드 완료",
  startTask: "작업 시작", task: "작업 종류", instructions: "요청 내용", useFiles: "사용할 문서", start: "작업 시작",
  taskNames: { "protocol-deviation-report": "계획서 위반 사례보고서 (CRA 과제)", "document-edit-smoke": "문서 수정 (간단 테스트)", "custom-document-task": "사용자 지정 요청" },
  chooseAtLeast: "문서를 하나 이상 선택하고 요청 내용을 입력하세요.",
  paidConfirmTitle: "유료 실행 확인", paidConfirmBody: "이 작업은 실제 AI 모델을 호출하여 비용이 발생합니다.",
  paidModel: "모델", paidLimit: "이번 실행의 추정 한도", paidRemaining: "케이스 남은 예산(추정)", paidNote: "한도는 추정치이며 실제 청구 금액을 보장하지 않습니다.",
  paidConfirmBtn: "확인하고 유료 실행", cancel: "취소",
  budgetTitle: "케이스 예산(추정)", spent: "사용", reserved: "예약", remaining: "남음", unreconciled: "사용량 미확정 실행이 있어 유료 실행이 차단되었습니다.",
  runs: "실행 이력", roleNames: { writer: "작성", judge: "Judge 검토", revision: "수정", utility: "유틸리티" },
  utilities: "임상 유틸리티", utilitiesNote: "문서를 읽어 근거와 함께 정리하는 작은 도구입니다. 결과는 의사결정 지원 자료이며 최종 판단은 CRA가 합니다.", utilityRun: "유틸리티 실행", utilityUnavailable: "현재 사용할 수 없음",
  utilRisk: { R0: "위험도 R0 (결정적 처리)", R1: "위험도 R1 (사람이 확인하는 추출)", R2: "위험도 R2 (보고·적격성 관련)" }, utilExecutors: "실행 방식", utilNoModel: "모델 호출 없음 (모의 실행)",
  utilSummary: "요약", utilDocs: "문서", utilRows: "타임라인 행", utilConflicts: "충돌", utilMissing: "누락", utilOther: "기타 확인", utilLookups: "적용 버전 질의 결과", utilUnresolved: "미해결 질문 (숨기지 않고 남긴 항목)", utilQueryErrors: "질의 형식 오류",
  utilStatus: { determined: "확정", cannot_determine: "판단 불가", none_applicable: "적용 버전 없음" }, utilSeverity: { high: "높음", medium: "보통", low: "낮음" },
  outcomeNames: { succeeded: "정상 완료", partial: "부분 결과", aborted: "중단됨", deadline: "시간 제한으로 중단", failed: "실패", lost: "실행 상태 불명 (컨테이너 유실)", not_started: "시작되지 않음", refused: "거부됨" },
  partialNote: "부분 산출물입니다. 정상 완료된 실행이 아니므로 Judge 검토와 수정 요청에 사용할 수 없습니다. 다운로드하여 직접 확인하세요.",
  lostNote: "컨테이너를 잃어 실제 실행·비용 상태를 알 수 없습니다. 예산은 운영자가 확인할 때까지 보류됩니다.",
  abortDeadline: "실행 시간 제한에 도달하여 중단을 요청했습니다. 요청이 즉시 종료를 보장하지는 않습니다.",
  ledgerUncertain: "정산 보류: 실제 사용량을 확인할 수 없습니다 (운영자 확인 필요).",
  verifLevel: { failed: "실패", limited: "제한적 검증 — 보호 필드 검증이 완전하지 않습니다", structural_ok: "구조 검사 통과 (DOCX 한정, 내용 정확성 아님)", not_performed: "검증이 수행되지 않았습니다" },
  notChecked: "자동 검증이 적용되지 않은 산출물", limitedBecause: "제한 사유", failedChecks: "실패한 필수 검사",
  findingsInvalid: "Judge 검토 결과 파일이 형식 검사를 통과하지 못했습니다. 수정 요청에 사용할 수 없습니다.",
  statusNames: { staging: "준비 중", running: "실행 중", settled: "정리 중", collected: "완료", partial_completion: "초안 저장 · 최종 답변 미완료", failed: "실패", refused: "거부됨", unknown: "알 수 없음" },
  simulated: "모의 실행(Echo)", elapsed: "경과", cost: "추정 비용", cliCost: "CLI 보고", costNote: "추정치이며 실제 청구 금액과 다를 수 있습니다.", unavailable: "확인 불가",
  init: "초기화", agent: "실행", preview: "미리보기 생성", restoration: "환경 복원",
  abortBudget: "예산 한도에 도달하여 중단되었습니다.", abortUsage: "사용량을 확인할 수 없어 안전을 위해 중단되었습니다.", abort: "실행 중단",
  artifacts: "산출물", download: "다운로드", previewBtn: "미리보기", previewLabel: "LibreOffice 미리보기 — Microsoft Word/Excel에서는 레이아웃이 다를 수 있습니다",
  noPreview: "미리보기를 만들 수 없습니다. 원본 파일을 다운로드하세요.", askJudge: "Judge 검토 요청", verification: "자동 문서 검증 (의미적 정확성은 확인하지 않음)",
  verifOk: "통과", verifFail: "실패", limited: "제한", hard: "필수", soft: "참고",
  findings: "Judge 검토 결과", simulatedFindings: "모의 결과입니다. 실제 모델이 실행되지 않았습니다.", noFindings: "검토 결과를 읽을 수 없습니다.",
  craConfirm: "CRA 확인 필요 사항", sev: { blocker: "차단", major: "중대", minor: "경미" },
  cat: { evidence_correction: "근거 기반 수정", human_confirmation: "사람 확인 필요", missing_evidence: "근거 부족", unresolved_contradiction: "해소되지 않은 모순", format_defect: "서식/형식 결함", submission_blocker: "제출 차단 사항" },
  apply: "적용", rejectF: "거부", claim: "내용", problem: "문제", evidence: "근거 위치", recommendation: "권고", location: "위치", confidence: "확신도",
  revisionTitle: "수정 요청", revisionNotes: "추가 지시 또는 메모 (선택)", revisionEvidence: "추가 근거 문서 (선택)", revise: "선택한 항목으로 수정 요청", selectFinding: "적용할 항목을 하나 이상 선택하세요.",
  lineage: "상위 실행", started: "요청이 접수되었습니다.", errorPrefix: "오류", budgetRefused: "예산 규칙에 따라 시작할 수 없습니다", reasons: { budget_exhausted: "남은 예산이 최소 시작 금액보다 적습니다.", unreconciled_usage: "사용량이 확정되지 않은 실행이 있습니다.", budget_zero: "예산이 0으로 설정되어 있어 실행할 수 없습니다.", duplicate_active: "같은 요청이 이미 진행 중입니다. 끝난 뒤 다시 시도하세요.", duplicate_run_id: "이미 접수된 실행입니다.", ack_required: "업로드 확인이 필요합니다.", ack_expired: "업로드 확인이 만료되었습니다. 다시 확인하세요.", ack_exhausted: "이 확인으로 업로드할 수 있는 파일 수를 초과했습니다.", duplicate_name: "같은 이름의 파일이 이미 있습니다." }
};

// Standalone document review (S1): per-request targets, sources and scope; findings by kind.
Object.assign(STR, {
  reviewTitle: "문서 검토", reviewNote: "업로드한 문서를 독립적으로 검토합니다(검토 전용: 문서를 수정하지 않습니다). 검토할 문서와 참고 자료를 이번 요청에 맞게 고르세요.",
  reviewTargets: "검토할 문서", reviewSources: "참고 자료 (선택)", reviewScope: "검토 범위·요청",
  reviewScopePlaceholder: "예: 전체 레이아웃 검토 / 3절의 날짜와 수치가 참고 자료와 일치하는지 확인",
  startReview: "검토 시작", chooseTarget: "검토할 문서를 하나 이상 선택하세요.",
  reviewNoSources: "참고 자료 없이 검토하면 문서 자체의 내부 검토만 수행되며, 근거 자료에 대한 사실·절차·규정 준수 검증이 아닙니다.",
  includeNotes: "작성자 메모(notes.md)도 Judge에게 제공 (기본: 제외)",
  kindNames: { confirmed_defect: "확인된 결함", risk: "위험", verification_request: "확인 요청", editorial_suggestion: "편집 제안", finalization_check: "최종화 점검", unclassified: "종류 미지정" },
  priority: "검토 우선순위", sopClass: "SOP 분류 (근거 절차)", affected: "해당 위치", correction: "수정 제안", noChange: "문서 수정 제안 없음",
  related: "관련 문서", observation: "관찰", page: "페이지", basis: { text: "텍스트", structure: "구조", render: "렌더링 화면" },
  coverage: "시각 검토 범위", pagesInspected: "실제로 본 페이지", pagesTotal: "전체 페이지", noCoverage: "시각 검토 기록이 없습니다.",
  reviewBasis: { internal_document_review: "내부 문서 검토 — 근거 자료 대조 검증이 아닙니다", source_verification: "근거 자료 대조 검토" },
  uploadReviewNoRevision: "여러 문서를 함께 검토한 결과는 수정 요청을 지원하지 않습니다. 수정하려면 문서 하나씩 검토를 요청하세요.",
  decision: "결정", decNone: "미결정", decAccepted: "수용", decRejected: "거부", decDeferred: "보류",
  modifyLoc: "이 위치 수정 승인", modifyWhole: "이 지적 전체 수정 승인", instruction: "소유자 지시(승인한 위치 안에서만 적용)",
  authTitle: "실행될 승인 내용(서버가 확정한 결정)", authStale: "확인 화면이 표시된 뒤 결정이 바뀌었습니다. 아래의 최신 승인 내용을 확인한 뒤 다시 실행하세요.",
  authWhole: "지적 전체", authInstruction: "소유자 지시", authNoInstruction: "소유자 지시 없음", authAcceptedOnly: "수용(문서 수정 없음)",
  authRejected: "거부", authDeferred: "보류", authUndecided: "미결정", authLegacyApplied: "적용 요청", authNotes: "소유자 메모",
  acceptNoModify: "수용만 하고 수정을 승인하지 않은 지적은 문서를 바꾸지 않으며, 확인·완료 대기 항목으로 남습니다.",
  noModifyApproved: "수정을 승인한 위치가 없습니다. 수용만으로는 문서를 바꾸지 않습니다.",
  reviewMode: "재검토 방식", modeIndependent: "독립 검토(이전 지적·결정·수정 메모 없이)", modeClosure: "종결 확인(승인한 수정이 반영됐는지 위치별 확인)",
  closureTitle: "종결 확인 결과", closureStatus: { implemented: "반영됨", partially_implemented: "일부 반영", not_implemented: "반영 안 됨", not_reported: "보고 없음(반영으로 간주하지 않음)" },
  unapproved: "승인 범위 밖 변경", openItems: "남은 항목", closureComplete: "승인한 모든 수정이 반영됐고 범위 밖 변경은 보고되지 않았습니다.",
  findingsStatus: { missing: "검토 결과 파일이 없습니다.", unreadable: "검토 결과 파일을 읽을 수 없습니다.", invalid: "검토 결과 파일이 형식 검사를 통과하지 못했습니다. 원본 파일은 보존되어 있습니다.",
    partial: "정상 완료되지 않은 검토의 부분 결과입니다. 완료된 검토가 아니며 수정 요청에 사용할 수 없습니다.", none: "검토가 완료되었고 보고된 발견 사항이 없습니다." },
  basisClaimed: "검토 방식(모델 보고)", recordedInputs: "실제로 제공된 입력", reviewedFiles: "검토 대상", sourceFiles: "참고 자료", noSourceFiles: "없음 (내부 문서 검토)",
  citedSources: "발견 사항에 인용된 참고 자료 (인용 기록이며 실제 열람의 증거는 아님)"
});

const app = document.getElementById("app");
let TOKEN = null;
try { TOKEN = sessionStorage.getItem("mira-studio-token"); } catch { TOKEN = null; }
let STATUS = null;
let TIMER = null;

/** Small DOM helper: text and attributes only. */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, String(v));
  }
  for (const kid of kids.flat(2)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); };
const usd = (n) => (typeof n === "number" ? `$${n.toFixed(4).replace(/0{1,2}$/, "")}` : STR.unavailable);
const mmss = (ms) => { const s = Math.floor(ms / 1000); return ms < 1000 ? `${ms}ms` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const secs = (ms) => (typeof ms === "number" ? `${(ms / 1000).toFixed(1)}s` : "-");

async function api(method, path, body, raw, headers, signal) {
  const hd = { authorization: `Bearer ${TOKEN}`, ...(headers || {}) };
  let payload;
  if (body !== undefined && !raw) { hd["content-type"] = "application/json"; payload = JSON.stringify(body); } else if (raw) payload = body;
  return fetch(`/api/studio${path}`, { method, headers: hd, body: payload, signal });
}
async function apiJson(method, path, body, signal) {
  const res = await api(method, path, body, false, undefined, signal);
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { ok: res.ok, status: res.status, data };
}
async function download(path, name) {
  const res = await api("GET", path);
  if (!res.ok) return alertBox(`${STR.errorPrefix}: ${res.status}`);
  const url = URL.createObjectURL(await res.blob());
  const a = h("a", { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}
let ALERT = null;
function alertBox(msg) { if (ALERT) { ALERT.textContent = msg; ALERT.style.display = msg ? "block" : "none"; } }

function banner() { return h("div", { class: "banner", role: "note" }, STR.banner); }

// ---- login --------------------------------------------------------------------------------------------------------------
function renderLogin(message) {
  stopTimer(); clear(app);
  const input = h("input", { type: "password", autocomplete: "off", "aria-label": STR.token });
  const err = h("div", { class: "err" }, message || "");
  const go = async () => {
    TOKEN = input.value.trim(); input.value = ""; err.textContent = "";
    try {
      const r = await apiJson("GET", "/status");
      if (!r.ok) { TOKEN = null; err.textContent = STR.badToken; return; }
      try { sessionStorage.setItem("mira-studio-token", TOKEN); } catch { /* storage blocked: token stays in memory only */ }
      STATUS = r.data; renderShell();
    } catch { TOKEN = null; err.textContent = STR.netError; }
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  app.append(h("header", { class: "top" }, h("h1", null, STR.title)), banner(),
    h("div", { class: "card" }, h("h2", null, STR.loginTitle), h("p", { class: "muted" }, STR.loginHint), h("div", { class: "row" }, input, h("button", { onclick: go }, STR.login)), err));
  input.focus();
}
function logout() { TOKEN = null; try { sessionStorage.removeItem("mira-studio-token"); } catch { /* ignore */ } renderLogin(); }

// ---- shell ----------------------------------------------------------------------------------------------------------------
function envCard(s) {
  const live = s.runtime === "claude";
  return h("div", { class: "card" }, h("h2", null, STR.environment), h("div", { class: "grid" },
    h("div", { class: "kv" }, `${STR.runtime}: `, h("span", { class: live ? "pill live" : "pill ok" }, live ? STR.live : STR.echo)),
    h("div", { class: "kv" }, `Claude · ${STR.paid}: `, h("b", null, s.paidExecution ? STR.enabled : STR.disabled)),
    s.thinkWorkspaceEnabled ? h("div", { class: "kv" }, "Think · ", h("b", null, s.thinkModel)) : null,
    h("div", { class: "kv" }, `${STR.writerModel}: `, h("b", null, s.writerModel)),
    h("div", { class: "kv" }, `${STR.judgeModel}: `, h("b", null, s.judgeModel)),
    h("div", { class: "kv" }, `${STR.judge}: `, h("b", null, s.judgeEnabled ? STR.enabled : STR.disabled)),
    h("div", { class: "kv" }, `${STR.budget}: `, h("b", null, `${STR.perRun} $${s.budget.perRunUsd.toFixed(2)} / ${STR.perCase} $${s.budget.perCaseUsd.toFixed(2)}`)),
    h("div", { class: "kv" }, `${STR.tools}: `, h("b", null, s.toolProfile)),
    h("div", { class: "kv" }, `${STR.turns}: `, h("b", null, s.maxTurns)),
    h("div", { class: "kv" }, `${STR.seeding}: `, h("b", null, s.snapshotSeeding ? STR.enabled : STR.disabled))));
}

let MAIN = null;
function renderShell() {
  stopTimer(); clear(app);
  ALERT = h("div", { class: "err card", style: "display:none", role: "alert" });
  MAIN = h("div", { id: "main" });
  app.append(h("header", { class: "top" }, h("h1", null, STR.title), h("div", { class: "row" },
    h("button", { class: "secondary", onclick: async () => { const r = await apiJson("GET", "/status"); if (r.ok) { STATUS = r.data; renderShell(); } else logout(); } }, STR.reload),
    h("button", { class: "secondary", onclick: logout }, STR.logout))), banner(), envCard(STATUS), ALERT, MAIN);
  let selected;
  try { selected = sessionStorage.getItem("mira-studio-case"); } catch { /* storage unavailable */ }
  if (selected) showCase(selected); else showCases();
}
function stopTimer() { if (TIMER) { clearTimeout(TIMER); TIMER = null; } }

// ---- case list ----------------------------------------------------------------------------------------------------------
async function showCases() {
  try { sessionStorage.removeItem("mira-studio-case"); } catch { /* storage unavailable */ }
  stopTimer(); clear(MAIN); alertBox("");
  const list = h("div", null);
  const title = h("input", { type: "text", placeholder: STR.caseTitle, maxlength: 120, "aria-label": STR.caseTitle });
  const make = async () => {
    const r = await apiJson("POST", "/cases", { title: title.value });
    if (r.ok) showCase(r.data.id); else alertBox(`${STR.errorPrefix}: ${r.status}`);
  };
  MAIN.append(h("div", { class: "card" }, h("h2", null, STR.newCase), h("div", { class: "row" }, title, h("button", { onclick: make }, STR.create))),
    h("div", { class: "card" }, h("h2", null, STR.cases), list));
  const r = await apiJson("GET", "/cases");
  if (!r.ok) return alertBox(`${STR.errorPrefix}: ${r.status}`);
  if (!r.data.cases.length) list.append(h("p", { class: "muted" }, STR.noCases));
  else list.append(h("table", null, h("tbody", null, r.data.cases.map((c) => h("tr", null, h("td", null, c.title), h("td", { class: "muted" }, new Date(c.createdAt).toLocaleString("ko-KR")), h("td", null, h("button", { class: "secondary", onclick: () => showCase(c.id) }, STR.open)))))));
}

// ---- one case -------------------------------------------------------------------------------------------------------------
const SEL = {}; // owner's finding selections survive re-rendering while runs are polled: SEL[judgeRunId] = { apply:Set, reject:Set, notes }
let CASE = null;       // last fetched case view
let HOSTS = null;      // persistent DOM hosts of the current case page

async function showCase(id) {
  try { sessionStorage.setItem("mira-studio-case", id); } catch { /* storage unavailable */ }
  stopTimer(); clear(MAIN); alertBox("");
  HOSTS = { files: h("div"), budget: h("div"), runs: h("div"), startForm: h("div"), reviewForm: h("div"), utilities: h("div"), production: h("div", { hidden: true }) };
  MAIN.append(h("div", { class: "row" }, h("button", { class: "secondary", onclick: showCases }, STR.back)), HOSTS.budget,
    h("div", { class: "card" }, h("h2", null, STR.files), HOSTS.files, uploadForm(id), representationForm(id)),
    workspacePanel(id),
    HOSTS.production,
    h("div", { class: "card" }, h("h2", null, STR.startTask), HOSTS.startForm),
    STATUS.judgeEnabled ? h("div", { class: "card" }, h("h2", null, STR.reviewTitle), h("div", { class: "muted" }, STR.reviewNote), HOSTS.reviewForm) : null,
    STATUS.thinkTimelineEnabled ? timelineForm(id) : null,
    h("div", { class: "card" }, h("h2", null, STR.utilities), h("div", { class: "muted" }, STR.utilitiesNote), HOSTS.utilities),
    h("div", { class: "card" }, h("h2", null, STR.runs), HOSTS.runs));
  await refreshCase(id, true);
}

const sourceLabels = {
  direct: "텍스트 사용 가능", prepared: "준비된 읽기 자료", needs_representation: "읽기 자료 필요",
  unsupported: "지원하지 않는 형식", too_large: "읽기 한도 초과", turn_limit: "이 요청의 문서 한도 초과",
  unreadable: "읽을 수 없음", original: "원본 직접 읽기"
};

function representationForm(id) {
  const picker = h("input", { type: "file", accept: ".json,application/json", multiple: true, "aria-label": "준비된 읽기 자료" });
  const ack = h("input", { type: "checkbox" });
  const note = h("p", { role: "status", class: "muted" });
  const button = h("button", { class: "secondary", onclick: async () => {
    if (!ack.checked || !picker.files.length) return;
    button.disabled = true;
    note.textContent = "";
    const results = [];
    try {
      const ticket = await apiJson("POST", `/cases/${id}/ack`);
      if (!ticket.ok) throw new Error(String(ticket.status));
      for (const file of picker.files) {
        try {
          if (file.size > 16000) throw new Error(sourceLabels.too_large);
          const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()));
          const r = await apiJson("PUT", `/cases/${id}/representations?ack=${encodeURIComponent(ticket.data.ackId)}`, value);
          results.push(`${file.name} · ${r.ok ? STR.uploaded : r.data?.error || r.status}`);
        } catch (error) { results.push(`${file.name} · ${error.message}`); }
      }
      if (button.isConnected) await refreshCase(id, false);
    } catch (error) { results.push(error.message); }
    finally { note.textContent = results.join(" / "); button.disabled = false; ack.checked = false; picker.value = ""; }
  } }, "읽기 자료 연결");
  return h("details", null, h("summary", null, "준비된 읽기 자료 연결 (JSON)"),
    h("p", { class: "muted" }, "PDF, DOCX, XLSX 원본을 먼저 업로드한 후 함께 제공된 JSON 파일을 선택하세요."),
    picker, h("label", { class: "row" }, ack, STR.ackText), button, note);
}

const turnLabels = {
  in_progress: "진행 중", answered: "응답 완료", partial_completion: "부분 완료", failed: "실패",
  empty: "응답 없음", refused: "거절", uncertain_usage: "사용량 확인 필요"
};
const activityLabels = { ls: "목록", find: "파일 검색", grep: "본문 검색", read: "읽기", readDocument: "원본 읽기", activate_skill: "스킬 활성화", read_skill_resource: "스킬 자료 읽기", buildWorkbook: "워크북 생성", proposeSkill: "스킬 초안 저장", proposeDocument: "문서 제작 제안", getDocumentProduction: "제작 문서 확인" };

function skillReviewPanel(path) {
  const list = h("div");
  const note = h("p", { class: "muted", role: "status" });
  const panel = h("section", { hidden: true }, h("h3", null, "케이스 스킬"), list, note);
  let signature, saving = false;
  async function refresh() {
    try {
      const result = await apiJson("GET", `${path}/skills`, undefined, AbortSignal.timeout(8000));
      if (!panel.isConnected) return;
      if (!result.ok) throw new Error("스킬 이력을 불러오지 못했습니다.");
      const revisions = result.data.revisions;
      panel.hidden = !revisions.length;
      const next = JSON.stringify(revisions);
      if (next === signature) return;
      signature = next;
      list.replaceChildren(...revisions.slice().reverse().map((revision) => {
        const state = revision.active ? "승인됨 · 사용 가능" : revision.review?.decision === "approved" ? "이전 승인 버전" : revision.review ? "거절됨" : "검토 대기";
        const checked = h("input", { type: "checkbox" });
        async function decide(decision) {
          if (saving || (decision === "approved" && !checked.checked)) return;
          saving = true;
          note.textContent = "";
          try {
            const response = await apiJson("POST", `${path}/skills/${revision.runId}`, { sha256: revision.sha256, decision, reviewed: checked.checked }, AbortSignal.timeout(8000));
            if (!response.ok) throw new Error(response.data?.error || "스킬 검토를 저장하지 못했습니다.");
            note.textContent = decision === "approved" ? "다음 Think 요청부터 이 버전을 사용할 수 있습니다." : "이 버전을 거절했습니다.";
            await refresh();
          } catch (error) { note.textContent = error.message; }
          finally { saving = false; }
        }
        const approve = h("button", { disabled: true, onclick: () => decide("approved") }, "이 버전 승인");
        checked.addEventListener("change", () => { approve.disabled = !checked.checked; });
        return h("details", { open: !revision.review }, h("summary", null, revision.name, " · ", state),
          h("p", { class: "muted conversation-text" }, "범위 · 이 케이스\n", `작성 실행 · ${revision.runId}\n`, `SHA-256 ${revision.sha256}`,
            revision.parent ? `\n이전 버전 SHA-256 ${revision.parent.sha256}` : "",
            revision.review ? `\n검토 · ${new Date(revision.review.at).toLocaleString()}` : ""),
          h("pre", { class: "conversation-text" }, revision.markdown),
          revision.review ? null : h("div", null,
            h("label", { class: "row" }, checked, "재사용할 방법만 포함하며 케이스의 기밀 정보나 개인정보가 없음을 확인했습니다."),
            h("div", { class: "row" }, approve,
              h("button", { class: "secondary", onclick: () => decide("rejected") }, "이 버전 거절"))));
      }));
    } catch (error) {
      if (panel.isConnected) { panel.hidden = false; note.textContent = error.message; }
    }
  }
  return { panel, refresh };
}

function workspacePanel(id) {
  const path = `/cases/${id}`;
  const skills = skillReviewPanel(path);
  const history = h("div");
  const request = h("textarea", { maxlength: 4000, "aria-label": "Think 요청" });
  const confirm = h("input", { type: "checkbox", "aria-label": "Luna 실행 확인" });
  const draft = h("input", { type: "checkbox" });
  // S3/F1: files the user designates for THIS request. They are always staged for the Writer as originals; Think may add others.
  // The list is built from the case's current files each time the section is opened (the case may not be loaded yet when this panel is built).
  let designate = [];
  const designateList = h("div");
  const designation = STATUS.thinkDocumentProductionEnabled ? h("details", { ontoggle: (e) => {
    if (!e.target.open) return;
    const kept = new Set(designate.filter((d) => d.cb.checked).map((d) => d.f.name));
    designate = ((CASE && CASE.files) || []).map((f) => ({ f, cb: h("input", { type: "checkbox", checked: kept.has(f.name) }) }));
    clear(designateList);
    designateList.append(...designate.map((d) => h("label", { class: "row" }, d.cb, h("span", null, d.f.name, h("span", { class: "muted" }, ` (${d.f.role})`)))));
  } }, h("summary", null, "이 요청에 사용할 파일 지정 (선택)"),
    h("p", { class: "muted" }, "지정한 파일은 문서 제작 시 원본 그대로 Writer에게 항상 제공됩니다. 지정은 파일의 역할(서식·참고·근거)을 바꾸지 않습니다."), designateList) : null;
  const note = h("p", { class: "muted", role: "status" });
  const pendingKey = `mira-workspace-pending-${id}`;
  let pending, latest, missing = false, submitting = false, refreshing = false, active = true, count = 0, slots = 0, signature, timer;
  let recoveryChecks = 0, postReason = "";
  const maxRecoveryChecks = 4;
  const timeout = () => AbortSignal.timeout(8000);
  try {
    const stored = sessionStorage.getItem(pendingKey);
    if (stored) {
      const attempt = stored.startsWith("{") ? JSON.parse(stored) : { key: stored };
      if (typeof attempt.key === "string" && attempt.key.length <= 80 && attempt.key) pending = attempt;
    }
  } catch { /* storage unavailable */ }
  const button = h("button", { disabled: true, onclick: () => {
    const value = request.value.trim();
    if (!value || !confirm.checked || button.disabled) return;
    const repeatOf = latest?.request.trim() === value && !!latest.skillDraft === draft.checked ? latest.runId : undefined;
    if (repeatOf && !window.confirm("이전과 같은 요청입니다. 새 유료 실행으로 제출하시겠습니까?")) return;
    const designated = draft.checked ? [] : designate.filter((d) => d.cb.checked).map((d) => d.f.name);
    pending = { key: crypto.randomUUID(), text: value, ...(draft.checked ? { skillDraft: true } : {}), ...(repeatOf ? { repeatOf } : {}), ...(designated.length ? { designated } : {}) };
    try { sessionStorage.setItem(pendingKey, JSON.stringify(pending)); } catch { /* storage unavailable */ }
    return sendPending();
  } }, "Think에 요청");
  const check = h("button", { class: "secondary", onclick: () => { recoveryChecks = 0; return refresh(); } }, "접수 상태 다시 확인");
  const retry = h("button", { class: "secondary", onclick: () => {
    if (!pending || !missing || !confirm.checked || retry.disabled) return;
    if (!pending.text) {
      const original = request.value.trim();
      if (!original) return;
      pending.text = original;
      try { sessionStorage.setItem(pendingKey, JSON.stringify(pending)); } catch { /* storage unavailable */ }
    }
    return sendPending();
  } }, "동일 요청 다시 보내기");
  const recovery = h("div", { hidden: !pending }, h("div", { class: "row" }, check, retry));
  const controls = STATUS.thinkWorkspaceEnabled ? h("div", null, request, designation,
    h("label", { class: "row" }, draft, "스킬 초안 요청 · 케이스 자료 없이 입력한 피드백으로 작성"),
    h("label", { class: "row" }, confirm, `Luna 실행과 요청당 $${STATUS.thinkRequestUsd.toFixed(2)} 예약을 확인합니다.`), button, recovery) : null;
  const card = h("div", { class: "card", hidden: !controls }, h("h2", null, "Think 대화"), history, controls, note, skills.panel);
  if (pending?.text) { request.value = pending.text; draft.checked = pending.skillDraft === true; }

  async function sendPending() {
    clearTimeout(timer);
    submitting = true;
    missing = false;
    recoveryChecks = 0;
    postReason = "";
    syncControls();
    note.textContent = "요청 접수 확인 중";
    try {
      const r = await apiJson("POST", `${path}/ask`, { task: "workspace", ...pending }, timeout());
      if (r.status === 409 && r.data?.error === "workspace_repeat") {
        clearPending();
        note.textContent = "같은 요청의 추가 실행을 막았습니다. 이력을 확인한 뒤 필요한 경우 새 실행을 확인해 주세요.";
      } else if (!r.ok) postReason = r.data?.reason || r.data?.error || `HTTP ${r.status}`;
    } catch {
      postReason = "요청 응답을 받지 못했습니다.";
    } finally {
      submitting = false;
      confirm.checked = false;
      if (card.isConnected) await refresh();
    }
  }
  function clearPending() {
    pending = undefined;
    missing = false;
    try { sessionStorage.removeItem(pendingKey); } catch { /* storage unavailable */ }
  }
  function syncControls() {
    button.disabled = submitting || refreshing || active || !!pending || slots >= (STATUS.thinkWorkspaceProfile?.maxRequests ?? 2);
    button.textContent = count ? "후속 요청 보내기" : "Think에 요청";
    request.readOnly = !!pending?.text;
    draft.disabled = !!pending || submitting;
    recovery.hidden = !pending;
    check.disabled = submitting || refreshing;
    retry.hidden = !missing || recoveryChecks < maxRecoveryChecks;
    retry.disabled = submitting || refreshing || active;
  }
  async function refresh() {
    if (!card.isConnected || refreshing || submitting) return;
    clearTimeout(timer);
    refreshing = true;
    syncControls();
    if (pending) {
      recoveryChecks++;
      try {
        const lookup = await apiJson("GET", `${path}/ask/request-status?key=${encodeURIComponent(pending.key)}`, undefined, timeout());
        if (!lookup.ok || !lookup.data || !Object.hasOwn(lookup.data, "turn")) throw new Error("lookup failed");
        if (lookup.data.turn) {
          const turn = lookup.data.turn;
          clearPending();
          request.value = "";
          draft.checked = false;
          note.textContent = turn.notice || "";
        } else {
          missing = true;
          note.textContent = [postReason, recoveryChecks < maxRecoveryChecks ? "접수 상태 확인 중"
            : pending.text ? "접수 기록이 없습니다. 확인하거나 같은 요청 키로 다시 보낼 수 있습니다."
              : "접수 기록이 없습니다. 이전 요청 내용을 그대로 입력하면 같은 요청 키로 다시 보낼 수 있습니다."].filter(Boolean).join(" ");
        }
      } catch {
        missing = false;
        note.textContent = "접수 상태를 확인할 수 없습니다. 접수 상태 다시 확인을 선택하세요.";
      }
    }
    try {
      const r = await apiJson("GET", `${path}/ask/history`, undefined, timeout());
      if (!card.isConnected) return;
      if (!r.ok) throw new Error(String(r.status));
      const turns = r.data.turns;
      count = turns.length;
      slots = turns.filter((turn) => turn.occupiesSlot).length;
      latest = turns.filter((turn) => turn.occupiesSlot).at(-1);
      active = turns.some((turn) => turn.state === "in_progress" || turn.settling);
      if (!active && controls && slots >= (STATUS.thinkWorkspaceProfile?.maxRequests ?? 2)) note.textContent = "실행 한도에 도달했습니다.";
      card.hidden = !count && !controls;
      const next = JSON.stringify(turns);
      if (next !== signature) {
        history.replaceChildren(...turns.map((turn) => workspaceTurn(path, turn)));
        signature = next;
        if (turns.some((turn) => turn.skillDraft)) void skills.refresh();
        if (STATUS.thinkDocumentProductionEnabled && turns.some((turn) => turn.activity.some((event) => event.tool === "proposeDocument"))) {
          void renderDocumentProposals(id);
        }
        if (!active && count) refreshCase(id, false).catch(() => {});
      }
    } catch {
      if (card.isConnected && !pending) note.textContent = "대화 기록을 불러오지 못했습니다. 새로 고침하여 상태를 확인하세요.";
    } finally {
      refreshing = false;
      if (card.isConnected) {
        syncControls();
        if (pending ? recoveryChecks < maxRecoveryChecks : active) timer = setTimeout(refresh, 1500);
      }
    }
  }
  setTimeout(refresh, 0);
  return card;
}

const withoutSandboxLinks = (value) => value.replace(/\[([^\]\n]+)\]\(sandbox:[^)\n]+\)|sandbox:\/[^\s)]+/g, "");
// The history view carries a 4,000-character preview. The complete settled reply is fetched from its own authorized route on request.
function replyPreview(path, turn, body) {
  const note = h("p", { class: "muted" }, `미리보기 · 전체 ${turn.replyChars.toLocaleString()}자 중 앞 4,000자만 표시합니다.`);
  const show = h("button", { class: "secondary", onclick: async () => {
    show.disabled = true;
    const r = await apiJson("GET", `${path}/ask/${turn.runId}/reply`);
    if (!r.ok || r.data?.runId !== turn.runId || typeof r.data.text !== "string") { note.textContent = `전체 답변을 불러오지 못했습니다 (${r.status}).`; show.disabled = false; return; }
    body.textContent = withoutSandboxLinks(r.data.text);
    note.textContent = `전체 답변 · ${r.data.chars.toLocaleString()}자 · SHA-256 ${r.data.sha256}`;
    show.remove();
  } }, "전체 답변 보기");
  return h("div", null, body, note, show);
}

function workspaceTurn(path, turn) {
  const text = (value) => h("p", { class: "conversation-text" }, value);
  const sources = h("details", null, h("summary", null, `요청 당시 문서 · 읽은 문서 ${turn.sources.filter((s) => s.consulted).length}/${turn.sources.length}`),
    h("ul", null, turn.sources.map((s) => h("li", null,
      h("button", { class: "secondary", onclick: () => download(`${path}/files?name=${encodeURIComponent(s.name)}`, s.name) }, s.name),
      ` · ${sourceLabels[s.access] || s.access}`, s.consulted ? " · 읽음" : "",
      s.reason ? h("div", { class: "muted" }, s.reason) : null,
      h("div", { class: "muted conversation-text" }, `SHA-256 ${s.sha256}`),
      s.representation ? h("div", { class: "muted conversation-text" }, s.representation.locations, " · ", s.representation.limitations,
        h("br"), s.representation.reader, ` · SHA-256 ${s.representation.sha256}`) : null))));
  const artifact = turn.artifact;
  const artifactPath = artifact && artifact.downloadPath === `/api/studio${path}/runs/${turn.runId}/artifacts/${artifact.name}` ? artifact.downloadPath.slice("/api/studio".length) : null;
  const workbookUnavailable = !artifactPath && turn.state !== "in_progress" && !turn.settling && turn.activity.some((event) => event.tool === "buildWorkbook");
  const reply = turn.reply && withoutSandboxLinks(turn.reply);
  return h("article", { class: "card" },
    h("div", { class: "row" }, h("strong", null, "사용자"), turn.skillDraft ? h("span", { class: "pill" }, "스킬 초안") : null,
      h("span", { class: "pill" }, turnLabels[turn.state] || turn.state),
      turn.settling ? h("span", { class: "pill" }, "정산 확인 중") : null), text(turn.request),
    reply ? h("div", null, h("strong", null, "Think"), turn.replyTruncated ? replyPreview(path, turn, text(reply)) : text(reply)) : null,
    turn.notice ? h("p", { class: "muted" }, turn.notice) : null,
    workbookUnavailable ? h("p", { class: "muted" }, "다운로드할 워크북이 없습니다.") : null,
    h("details", null, h("summary", null, `도구 활동 · ${turn.activity.length}`),
      h("ol", null, turn.activity.map((event) => h("li", null, activityLabels[event.tool] || event.tool, event.detail ? ` · ${event.detail}` : "", event.ok ? "" : " · 실패")))),
    sources,
    artifactPath ? h("button", { onclick: () => download(artifactPath, artifact.name) }, `XLSX ${STR.download}`) : null);
}

function timelineForm(caseId) {
  const text = h("textarea", { "aria-label": "문서 타임라인 요청", maxlength: 4000 });
  const confirmation = h("input", { type: "checkbox" });
  const message = h("p", { class: "muted", role: "status" });
  let attempt;
  const button = h("button", { onclick: async () => {
    const request = text.value.trim();
    if (!request || !confirmation.checked || button.disabled) return;
    if (attempt?.text !== request) attempt = { text: request, key: crypto.randomUUID() };
    button.disabled = true;
    try {
      const r = await apiJson("POST", `/cases/${caseId}/ask`, { task: "timeline", ...attempt });
      if (!r.ok || !r.data?.submission?.submissionId) {
        message.textContent = r.data?.reason || "요청을 시작하지 못했습니다.";
        return;
      }
      message.textContent = "타임라인을 작성하고 있습니다.";
      const end = Date.now() + 135000;
      while (Date.now() < end && button.isConnected) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        const status = await apiJson("GET", `/cases/${caseId}/ask/${r.data.submission.submissionId}`);
        if (status.data?.outcome?.state && status.data.outcome.state !== "in_progress") {
          await refreshCase(caseId, false);
          const result = status.data;
          message.textContent = [result.outcome.notice || (result.artifact ? "실행 목록에서 타임라인을 다운로드할 수 있습니다." : "다운로드할 타임라인이 없습니다."), result.reply].filter(Boolean).join(" ");
          attempt = undefined;
          return;
        }
      }
      message.textContent = "실행 목록에서 결과와 사용량 상태를 확인하세요.";
    } catch {
      message.textContent = "연결 상태를 확인한 후 같은 요청을 다시 확인하세요.";
    } finally {
      button.disabled = false;
      confirmation.checked = false;
    }
  } }, "타임라인 작성 시작");
  return h("div", { class: "card" }, h("h2", null, "Think 문서 타임라인"), text,
    h("label", { class: "row" }, confirmation, `Luna 실행 및 최대 $${STATUS.thinkRequestUsd} 예약을 확인합니다.`), button, message);
}

async function refreshCase(id, rebuildForms) {
  const hosts = HOSTS;
  const r = await apiJson("GET", `/cases/${id}`);
  if (HOSTS !== hosts || !hosts?.runs.isConnected) return;
  if (!r.ok) return alertBox(`${STR.errorPrefix}: ${r.status}`);
  CASE = r.data;
  renderBudget(); renderFiles();
  if (rebuildForms) { renderStartForm(id); renderReviewForm(id); renderUtilities(id); }
  renderRuns(id);
  void renderDocumentProposals(id);
  stopTimer();
  if (CASE.runs.some((x) => !x.finished && x.status !== "unknown")) TIMER = setTimeout(() => refreshCase(id, false), 2500);
}

function renderBudget() {
  clear(HOSTS.budget);
  const b = CASE.budget;
  HOSTS.budget.append(h("div", { class: "card" }, h("h2", null, `${STR.budgetTitle} — ${CASE.title}`), h("div", { class: "grid" },
    h("div", { class: "kv" }, `${STR.spent}: `, h("b", null, `$${b.spentUsd.toFixed(2)}`)), h("div", { class: "kv" }, `${STR.reserved}: `, h("b", null, `$${b.reservedUsd.toFixed(2)}`)),
    h("div", { class: "kv" }, `${STR.remaining}: `, h("b", null, `$${b.remainingUsd.toFixed(2)} / $${b.perCaseUsd.toFixed(2)}`))),
    b.unreconciled ? h("div", { class: "err" }, STR.unreconciled) : null, h("div", { class: "muted" }, STR.costNote)));
}

function renderFiles() {
  clear(HOSTS.files);
  const roleName = { template: STR.roleTemplate, reference: STR.roleReference, evidence: STR.roleEvidence };
  if (!CASE.files.length) return;
  HOSTS.files.append(h("table", null, h("tbody", null, CASE.files.map((f) => h("tr", null,
    h("td", null, h("button", { class: "secondary", onclick: () => download(`/cases/${CASE.id}/files?name=${encodeURIComponent(f.name)}`, f.name) }, f.name)),
    h("td", { class: "muted" }, roleName[f.role]), h("td", { class: "muted" }, `${(f.size / 1024).toFixed(1)} KB`),
    h("td", { class: "muted" }, sourceLabels[f.access] || f.access, f.reason ? h("div", null, f.reason) : null))))));
}

async function renderDocumentProposals(caseId) {
  const host = HOSTS?.production;
  if (!host) return;
  const path = `/cases/${caseId}/document-production`;
  let result;
  try { result = await apiJson("GET", path); } catch { return; }
  if (HOSTS?.production !== host || !host.isConnected || !result.ok) return;
  const proposals = result.data.proposals;
  const signature = JSON.stringify(proposals);
  if (host.dataset.proposals === signature) return;
  host.dataset.proposals = signature;
  host.hidden = !proposals.length;
  const previousCards = new Map(Array.from(host.children, (card) => [card.dataset.proposalKey, card]));
  host.replaceChildren(...proposals.slice().reverse().map((proposal) => {
    const proposalId = proposal.proposalId || proposal.runId;
    const key = JSON.stringify([proposalId, proposal.sha256, proposal.state, proposal.productionRunId, proposal.retryable, STATUS.paidExecution]);
    const previous = previousCards.get(key);
    if (previous) return previous;
    const review = h("input", { type: "checkbox" });
    const message = h("p", { role: "status" });
    const confirmation = h("div");
    const start = h("button", { disabled: true, onclick: () => submit(false) }, proposal.retryable ? "다시 시도" : "Claude 작성 요청");
    review.addEventListener("change", () => { start.disabled = !review.checked; });
    let sending = false;
    async function submit(confirmPaid) {
      if (sending || !review.checked || !start.isConnected) return;
      sending = true; start.disabled = true;
      clear(confirmation); message.textContent = "";
      try {
        const response = await apiJson("POST", `${path}/${proposalId}`, { sha256: proposal.sha256, reviewed: true, confirmPaid,
          ...(proposal.retryable ? { retryFrom: proposal.productionRunId } : {}) });
        await handleStart(response, caseId, confirmation, message, () => submit(true));
        if (response.data?.runId) void renderDocumentProposals(caseId);
      } catch {
        message.textContent = "실행 상태를 확인하려면 케이스를 새로고침하세요.";
      } finally { sending = false; start.disabled = !review.checked; }
    }
    const canStart = proposal.state === "pending" || proposal.retryable;
    const card = h("details", { class: "card", open: canStart },
      h("summary", null, `문서 제작 제안 · ${proposal.output}`),
      h("p", { class: "muted" }, `제안 ${proposalId} · SHA-256 ${proposal.sha256}`),
      h("ul", null, proposal.files.map((file) => h("li", null, `${file.name} · ${file.role} · ${file.inspected ? "Think 확인" : "Think 미확인"}${file.origin === "designated" ? " · 사용자 지정" : file.origin === "think-added" ? " · Think 추가" : ""}`))),
      proposal.binding ? h("p", null, `출력 ${proposal.binding.name} → ${proposal.binding.template ? `서식 ${proposal.binding.template} (SHA-256 ${proposal.binding.templateSha256.slice(0, 12)}…, ${proposal.binding.basis === "declared" ? "Think 지정" : "유일한 서식"})` : "서식 없음"}`) : null,
      proposal.request ? h("p", { class: "muted" }, `원래 요청 ${proposal.request.name} · SHA-256 ${proposal.request.sha256} (참고용, 승인된 지시가 우선)`) : null,
      proposal.formattingOnly ? h("p", { class: "muted" }, "Think가 원본 근거가 필요 없는 서식 작업으로 표시했습니다.") : null,
      proposal.scope?.citedNotAuthorized?.length ? h("p", { class: "muted" }, `지시문에 인용되었지만 Writer에게 제공되지 않는 문서: ${proposal.scope.citedNotAuthorized.join(", ")}`) : null,
      proposal.scope?.inspectedNotAuthorized?.length ? h("p", { class: "muted" }, `Think가 읽었지만 Writer에게 제공되지 않는 문서: ${proposal.scope.inspectedNotAuthorized.join(", ")}`) : null,
      proposal.previousProposal ? h("p", null, `이전 제작 제안 ${proposal.previousProposal}`) : null,
      proposal.priorDraft ? h("p", { class: "muted" }, `${proposal.priorDraft.name} · SHA-256 ${proposal.priorDraft.sha256}`) : null,
      h("pre", { class: "conversation-text" }, proposal.instructions),
      proposal.state !== "pending" ? h("p", null, `${({ not_started: "실행 시작 전 실패", running: "실행 중", uncertain: "실행 또는 사용량 확인 필요", completed: "실행 종료", unavailable: "제안 실행 불가" })[proposal.state]}${proposal.productionRunId ? " · " + proposal.productionRunId : ""}`) : null,
      !canStart ? null :
        STATUS.paidExecution ? h("div", null, h("label", { class: "row" }, review, "이 지시와 파일을 검토했습니다."), start, confirmation, message) :
          h("p", null, "Claude 작성 모드에서 검토한 제안을 시작할 수 있습니다."));
    card.dataset.proposalKey = key;
    return card;
  }));
}

function uploadForm(caseId) {
  const ack = h("input", { type: "checkbox", id: "ack" });
  const role = h("select", { "aria-label": STR.upload }, h("option", { value: "reference" }, STR.roleReference), h("option", { value: "template" }, STR.roleTemplate), h("option", { value: "evidence" }, STR.roleEvidence));
  const pick = h("input", { type: "file", multiple: true });
  const msg = h("div", { class: "muted" });
  const go = async () => {
    msg.className = "muted"; msg.textContent = "";
    if (!ack.checked) { msg.className = "err"; msg.textContent = STR.ackRequired; return; }
    if (!pick.files.length) return;
    const a = await apiJson("POST", `/cases/${caseId}/ack`);
    if (!a.ok) { msg.className = "err"; msg.textContent = `${STR.errorPrefix}: ${a.status}`; return; }
    for (const f of pick.files) {
      const r = await api("PUT", `/cases/${caseId}/files?name=${encodeURIComponent(f.name)}&ack=${encodeURIComponent(a.data.ackId)}&role=${role.value}`, f, true);
      let d = null; try { d = await r.json(); } catch { d = null; }
      const line = r.ok ? `${f.name}: ${STR.uploaded}` : `${f.name}: ${STR.reasons[d && d.error] || `${STR.errorPrefix} ${r.status}`}`;
      msg.append(h("div", { class: r.ok ? "" : "err" }, line));
    }
    pick.value = ""; ack.checked = false; // each batch needs a renewed acknowledgement
    await refreshCase(caseId, true);
  };
  return h("div", null, h("h3", null, STR.upload), h("label", { class: "row" }, ack, h("span", null, STR.ackText)),
    h("div", { class: "row" }, role, pick, h("button", { onclick: go }, STR.uploadBtn)), msg);
}

function renderStartForm(caseId) {
  clear(HOSTS.startForm);
  const task = h("select", { "aria-label": STR.task }, (STATUS.writerTasks || []).map((t) => h("option", { value: t }, STR.taskNames[t] || t)));
  const text = h("textarea", { "aria-label": STR.instructions, placeholder: STR.instructions });
  const boxes = CASE.files.filter((f) => f.role !== "evidence").map((f) => ({ f, cb: h("input", { type: "checkbox", checked: true }) }));
  // S3/F7: optional output declaration, one per line: "output name | template name" ("-" = no template). Required with several templates.
  const outputs = h("textarea", { "aria-label": "출력과 서식", placeholder: "출력 이름 | 서식 파일 이름 (서식 없음은 -) — 서식이 둘 이상이면 필수", rows: 3 });
  const confirmHost = h("div"); const msg = h("div", { class: "err" });
  const submit = async (confirmPaid) => {
    msg.textContent = ""; clear(confirmHost);
    const files = boxes.filter((b) => b.cb.checked).map((b) => b.f.name);
    if (!files.length || !text.value.trim()) { msg.textContent = STR.chooseAtLeast; return; }
    const lines = outputs.value.split("\n").map((l) => l.trim()).filter(Boolean);
    const declared = lines.map((l) => { const [name, template] = l.split("|").map((x) => (x || "").trim()); return { name, template: !template || template === "-" ? null : template }; });
    const r = await apiJson("POST", `/cases/${caseId}/runs`, { task: task.value, instructions: text.value, files, ...(declared.length ? { outputs: declared } : {}), confirmPaid: confirmPaid === true });
    await handleStart(r, caseId, confirmHost, msg, () => submit(true));
  };
  HOSTS.startForm.append(h("div", { class: "row" }, h("label", null, STR.task, task)), text,
    h("h3", null, STR.useFiles), h("div", null, boxes.map((b) => h("label", { class: "row" }, b.cb, h("span", null, b.f.name, h("span", { class: "muted" }, ` (${b.f.role === "template" ? STR.roleTemplate : STR.roleReference})`))))),
    h("h3", null, "출력과 서식 (선택)"), outputs,
    h("div", { class: "row" }, h("button", { onclick: () => submit(false) }, STR.start)), confirmHost, msg);
}

/** Standalone review of uploaded documents: targets and sources are chosen for this request only, never both for one file. */
function renderReviewForm(caseId) {
  clear(HOSTS.reviewForm);
  if (!STATUS.judgeEnabled) return;
  const roleName = { template: STR.roleTemplate, reference: STR.roleReference, evidence: STR.roleEvidence };
  const rows = CASE.files.map((f) => ({ f, t: h("input", { type: "checkbox" }), s: h("input", { type: "checkbox" }) }));
  for (const r of rows) {
    r.t.addEventListener("change", () => { if (r.t.checked) r.s.checked = false; syncNote(); });
    r.s.addEventListener("change", () => { if (r.s.checked) r.t.checked = false; syncNote(); });
  }
  const scope = h("textarea", { "aria-label": STR.reviewScope, placeholder: STR.reviewScopePlaceholder });
  const note = h("div", { class: "muted" });
  function syncNote() { note.textContent = rows.some((r) => r.t.checked) && !rows.some((r) => r.s.checked) ? STR.reviewNoSources : ""; }
  const confirmHost = h("div"), msg = h("div", { class: "err" });
  const submit = async (confirmPaid) => {
    msg.className = "err"; msg.textContent = ""; clear(confirmHost);
    const targets = rows.filter((r) => r.t.checked).map((r) => r.f.name), sources = rows.filter((r) => r.s.checked).map((r) => r.f.name);
    if (!targets.length) { msg.textContent = STR.chooseTarget; return; }
    const r = await apiJson("POST", `/cases/${caseId}/judge`, { targets, sources, scope: scope.value, confirmPaid: confirmPaid === true });
    await handleStart(r, caseId, confirmHost, msg, () => submit(true));
  };
  HOSTS.reviewForm.append(
    h("table", null, h("tbody", null, h("tr", null, h("th", null, STR.reviewTargets), h("th", null, STR.reviewSources), h("th", null, "")),
      rows.map((r) => h("tr", null, h("td", null, r.t), h("td", null, r.s), h("td", null, r.f.name, h("span", { class: "muted" }, ` (${roleName[r.f.role] || r.f.role})`)))))),
    h("label", null, STR.reviewScope, scope), note,
    h("div", { class: "row" }, h("button", { onclick: () => submit(false) }, STR.startReview)), confirmHost, msg);
}

let UTILS = null; // utility catalog (contracts) from the server
async function renderUtilities(caseId) {
  clear(HOSTS.utilities);
  if (!UTILS) { const r = await apiJson("GET", "/utilities"); UTILS = r.ok ? r.data.utilities : []; }
  if (!HOSTS || !HOSTS.utilities.isConnected) return;
  for (const u of UTILS) {
    const boxes = CASE.files.filter((f) => f.role !== "evidence").map((f) => ({ f, cb: h("input", { type: "checkbox", checked: true }) }));
    const fields = u.params.map((p) => ({ p, el: h("textarea", { "aria-label": p.labelKo, placeholder: p.example || "" }) }));
    const msg = h("div", { class: "err" });
    const go = async () => {
      msg.className = "err"; msg.textContent = "";
      const files = boxes.filter((b) => b.cb.checked).map((b) => b.f.name);
      if (!files.length) { msg.textContent = STR.chooseAtLeast; return; }
      const params = {}; for (const x of fields) params[x.p.key] = x.el.value;
      const r = await apiJson("POST", `/cases/${caseId}/utilities/${u.id}/runs`, { files, params });
      if (r.status === 402 || r.status === 403 || r.status === 409) { msg.textContent = `${STR.budgetRefused}: ${STR.reasons[r.data && r.data.reason] || (r.data && (r.data.reason || r.data.error))}`; return; }
      if (!r.ok) { msg.textContent = `${STR.errorPrefix}: ${r.status} ${(r.data && (r.data.error || r.data.reason)) || ""}`; return; }
      msg.className = "muted"; msg.textContent = STR.started;
      await refreshCase(caseId, false);
    };
    HOSTS.utilities.append(h("div", { class: "card" }, h("h3", null, u.titleKo), h("div", null, u.descriptionKo),
      h("div", { class: "muted" }, `${STR.utilRisk[u.risk] || u.risk} · ${STR.utilExecutors}: ${u.executors.join(" + ")} · ${u.inputs.kindKo}`),
      u.available ? h("div", null,
        h("h3", null, STR.useFiles), h("div", null, boxes.map((b) => h("label", { class: "row" }, b.cb, h("span", null, b.f.name)))),
        fields.map((x) => h("div", null, h("label", null, x.p.labelKo, x.el), x.p.help ? h("div", { class: "muted" }, x.p.help) : null)),
        h("div", { class: "row" }, h("button", { onclick: go }, STR.utilityRun)), msg)
      : h("div", { class: "err" }, `${STR.utilityUnavailable}: ${u.unavailableReason}`)));
  }
}

function utilityBlock(run) {
  const u = run.utility, s = u.summary;
  const out = [h("div", { class: "kv" }, `${STR.utilSummary}: ${STR.utilDocs} ${s.documents} · ${STR.utilRows} ${s.rows} · ${STR.utilConflicts} ${s.conflicts} · ${STR.utilMissing} ${s.missing} · ${STR.utilOther} ${s.other}`)];
  if (run.simulated) out.push(h("div", { class: "pill" }, STR.utilNoModel));
  if (u.queryErrors && u.queryErrors.length) out.push(h("div", { class: "err" }, `${STR.utilQueryErrors}: ${u.queryErrors.join(" / ")}`));
  if (u.lookups && u.lookups.length) out.push(h("h3", null, STR.utilLookups), h("table", null, h("tbody", null, u.lookups.map((q) => h("tr", null, h("td", null, `${q.family} · ${q.siteId} · ${q.eventDate}`), h("td", { class: q.status === "determined" ? "" : "err" }, STR.utilStatus[q.status] || q.status), h("td", null, q.version ? `v${q.version}` : ""))))));
  if (u.unresolved && u.unresolved.length) out.push(h("h3", null, STR.utilUnresolved), h("table", null, h("tbody", null, u.unresolved.map((x) => h("tr", null, h("td", { class: `sev-${x.severity}` }, STR.utilSeverity[x.severity] || x.severity), h("td", null, x.subject), h("td", null, x.question))))));
  return h("div", null, out);
}

/** The server-resolved authorization of a revision, exactly as it will be staged (shown before a paid run; the confirm is bound to its digest). */
function authorizationView(s) {
  if (!s) return null;
  const line = (label, ids) => (ids && ids.length ? h("li", null, `${label}: ${ids.join(", ")}`) : null);
  if (s.legacy) return h("div", null, h("h4", null, STR.authTitle), h("ul", null, line(STR.authLegacyApplied, s.applied), line(STR.authRejected, s.rejected),
    s.notes ? h("li", null, `${STR.authNotes}: "${s.notes}"`) : null));
  return h("div", null, h("h4", null, STR.authTitle), h("ul", null,
    ...s.approvedChanges.map((c) => h("li", null, h("b", null, c.id), ` · ${STR.modifyLoc}: ${c.scope === "finding" ? STR.authWhole : c.locations.map((l) => `#${l.index} ${l.location}`).join("; ")}`,
      h("div", null, c.instruction === null ? h("i", null, STR.authNoInstruction) : [`${STR.authInstruction}: `, h("q", null, c.instruction)]))),
    line(STR.authAcceptedOnly, s.acceptedWithoutModification), line(STR.authRejected, s.rejected), line(STR.authDeferred, s.deferred), line(STR.authUndecided, s.undecided)));
}

/** Shared handling of a start/judge/revise response, including the explicit paid-run confirmation step. */
async function handleStart(r, caseId, confirmHost, msg, again) {
  if (r.status === 409 && r.data && r.data.needsConfirmation) {
    confirmHost.append(h("div", { class: "card" }, h("h3", null, STR.paidConfirmTitle), r.data.stale ? h("div", { class: "err" }, STR.authStale) : null, h("p", null, STR.paidConfirmBody),
      h("div", { class: "kv" }, `${STR.paidModel}: `, h("b", null, r.data.model)), h("div", { class: "kv" }, `${STR.paidLimit}: `, h("b", null, `$${r.data.perRunLimitUsd.toFixed(2)}`)),
      h("div", { class: "kv" }, `${STR.paidRemaining}: `, h("b", null, `$${r.data.remainingUsd.toFixed(2)}`)), h("p", { class: "muted" }, STR.paidNote),
      r.data.authorization ? authorizationView(r.data.authorization.summary) : null,
      r.data.outputs ? outputPlanView(r.data.outputs, true) : null,
      h("div", { class: "row" }, h("button", { onclick: () => again(r.data) }, STR.paidConfirmBtn), h("button", { class: "secondary", onclick: () => clear(confirmHost) }, STR.cancel))));
    return;
  }
  if (r.status === 402) { msg.textContent = `${STR.budgetRefused}: ${STR.reasons[r.data && r.data.reason] || (r.data && r.data.reason)}`; return; }
  if (!r.ok) { msg.textContent = `${STR.errorPrefix}: ${r.status} ${(r.data && (r.data.error || r.data.reason)) || ""}`; return; }
  msg.className = "muted"; msg.textContent = STR.started;
  await refreshCase(caseId, false);
}

// ---- runs -------------------------------------------------------------------------------------------------------------
function renderRuns(caseId) {
  clear(HOSTS.runs);
  const byId = Object.fromEntries(CASE.runs.map((r) => [r.runId, r]));
  for (const run of [...CASE.runs].reverse()) HOSTS.runs.append(runCard(caseId, run, byId));
}

function runCard(caseId, run, byId) {
  const body = h("div");
  const live = !run.finished;
  const parent = run.parentRunId && byId[run.parentRunId];
  const head = h("div", { class: "row" }, h("b", null, STR.roleNames[run.role] || run.role), h("span", { class: "muted" }, run.runId.slice(-8)),
    h("span", { class: "pill" }, (run.role === "think" && turnLabels[run.status]) || (run.finished && run.outcome && STR.outcomeNames[run.outcome]) || STR.statusNames[run.status] || run.status), run.simulated ? h("span", { class: "pill" }, STR.simulated) : null,
    h("span", { class: "muted" }, `${STR.elapsed} ${typeof run.elapsedMs === "number" ? mmss(run.elapsedMs) : "—"}`),
    parent ? h("span", { class: "muted" }, `${STR.lineage}: ${STR.roleNames[parent.role]} ${parent.runId.slice(-8)}`) : null,
    live && run.status !== "unknown" ? h("button", { class: "secondary", onclick: async () => { await apiJson("POST", `/cases/${caseId}/runs/${run.runId}/abort`); refreshCase(caseId, false); } }, STR.abort) : null);
  body.append(head);
  if (run.usage) {
    const u = run.usage;
    body.append(h("div", { class: "kv" }, `${STR.cost}: `, h("b", null, usd(u.estimatedCostUsd)), `  (${STR.cliCost}: ${usd(u.cliCostUsd)})  — ${STR.costNote}`));
    if (run.guard && run.guard.abortReason) body.append(h("div", { class: "err" }, run.guard.abortReason === "budget_limit_reached" ? STR.abortBudget : run.guard.abortReason === "deadline_exceeded" ? STR.abortDeadline : STR.abortUsage));
    const t = run.timings || {};
    body.append(h("div", { class: "kv" }, `${STR.init} ${secs(t.initMs)} · ${STR.agent} ${secs(t.agentMs)} · ${STR.preview} ${secs(t.previewMs)}${run.restoration ? ` · ${STR.restoration}: ${run.restoration}` : ""}`));
  }
  if (run.partial) body.append(h("div", { class: "err" }, STR.partialNote));
  if (run.outcome === "lost" || (run.ledger && run.ledger.uncertain && !run.ledger.reconciled)) body.append(h("div", { class: "err" }, run.outcome === "lost" ? STR.lostNote : STR.ledgerUncertain));
  if (run.stageError || run.collectError) body.append(h("div", { class: "err" }, [run.stageError, run.collectError].filter(Boolean).join(" / ")));
  if (run.artifacts && run.artifacts.length) body.append(artifactTable(caseId, run));
  const pv = h("div"); body.append(pv); run._pv = pv;
  if (run.verification) body.append(verificationBlock(run.verification));
  if (run.audit) body.append(auditBlock(run.audit));
  if (run.role === "utility" && run.utility) body.append(utilityBlock(run));
  if (run.artifactsUsable && run.role !== "judge" && run.role !== "utility" && STATUS.judgeEnabled)
    body.append(judgeRequest(caseId, run, body));
  if (run.role === "judge" && run.finished) body.append(findingsPanel(caseId, run, byId));
  return h("div", { class: "card" }, body);
}

function artifactTable(caseId, run) {
  return h("table", null, h("tbody", null, run.artifacts.map((a) => h("tr", null,
    h("td", null, a.name), h("td", { class: "muted" }, `${(a.size / 1024).toFixed(1)} KB`), h("td", { class: "muted" }, a.sha256.slice(0, 10)),
    h("td", { class: "row" },
      h("button", { class: "secondary", onclick: () => download(`/cases/${caseId}/runs/${run.runId}/artifacts/${encodeURIComponent(a.name)}`, a.name) }, STR.download),
      a.previewable || a.kind === "image" || a.kind === "text" ? h("button", { class: "secondary", onclick: () => showPreview(caseId, run, a) }, STR.previewBtn) : null)))));
}

async function showPreview(caseId, run, a) {
  const host = run._pv; clear(host);
  const base = `/cases/${caseId}/runs/${run.runId}`;
  if (a.previewable) {
    const res = await api("GET", `${base}/previews/${encodeURIComponent(a.name)}`);
    if (!res.ok) return host.append(h("div", { class: "err" }, STR.noPreview));
    const url = URL.createObjectURL(await res.blob());
    host.append(h("div", { class: "muted" }, a.kind === "pdf" ? a.name : STR.previewLabel), h("iframe", { class: "preview", src: url, title: a.name }));
  } else if (a.kind === "image") {
    const res = await api("GET", `${base}/artifacts/${encodeURIComponent(a.name)}`);
    if (res.ok) host.append(h("img", { class: "preview", src: URL.createObjectURL(await res.blob()), alt: a.name }));
  } else if (a.kind === "text") {
    const res = await api("GET", `${base}/artifacts/${encodeURIComponent(a.name)}`);
    if (res.ok) host.append(h("pre", null, (await res.text()).slice(0, 200000)));
  } else host.append(h("div", { class: "muted" }, STR.noPreview));
}

/** S3/F7: the run's output contract. In the paid confirmation it is display only: it is not covered by a confirmation digest. */
function outputPlanView(plan, confirmation) {
  const items = plan.mode === "bound" ? plan.bindings.map((b) => `${b.name} → ${b.template ? `${b.template} (${(b.templateSha256 || "").slice(0, 12)}…)` : "서식 없음"} · ${b.basis}`)
    : plan.mode === "inferred" ? [`출력 이름 미지정 · 모든 DOCX를 유일한 서식 ${plan.template}와 비교 (추정, 정확한 연결 아님 · ${plan.basis})`] : ["DOCX 서식 없음 · 서식 검증 없음"];
  return h("div", { class: "kv" }, h("b", null, "출력과 서식"), confirmation ? h("span", { class: "muted" }, " (표시용 · 이 확인은 다이제스트로 묶이지 않습니다)") : null,
    h("ul", null, items.map((x) => h("li", null, x))));
}

/** S3/F8: planned inputs recorded at reservation versus what DocumentAgent staged. Digests only; never the instruction or request text. */
function auditBlock(a) {
  const st = a.staging || { state: "unknown" };
  const state = st.state === "matches" ? `일치 (${st.inputs}개)` : st.state === "not_staged" ? "아직 적재되지 않음" : st.state === "mismatch" ? "불일치" : st.state;
  return h("details", { open: st.state === "mismatch" }, h("summary", null, "실행 입력 기록: ", h("b", { class: st.state === "mismatch" ? "err" : "" }, state)),
    h("div", { class: "muted" }, `지시문 SHA-256 ${a.instructionsSha256}${a.request ? ` · 원래 요청 ${a.request.name} SHA-256 ${a.request.sha256}` : ""} · 예약 시점의 계획이며 실행 증거가 아닙니다`),
    st.state === "mismatch" ? h("div", { class: "err" }, `누락 ${st.missing.join(", ") || "-"} · 예상 외 ${st.unexpected.join(", ") || "-"} · 다이제스트 ${st.digest.join(", ") || "-"} · 역할 ${st.role.join(", ") || "-"}`) : null,
    h("table", null, h("tbody", null, a.inputs.map((i) => h("tr", null, h("td", null, i.name), h("td", { class: "muted" }, i.role || "-"), h("td", { class: "muted" }, i.origin), h("td", { class: "muted" }, (i.sha256 || "—").slice(0, 12)))))),
    a.outputs ? outputPlanView(a.outputs, false) : null);
}

function verificationBlock(v) {
  const level = v.level || (v.ok ? "structural_ok" : "failed");
  const cls = level === "structural_ok" ? "" : "err";
  const extra = [];
  if (v.failed && v.failed.length) extra.push(h("div", { class: "err" }, `${STR.failedChecks}:`, h("ul", null, v.failed.map((x) => h("li", null, x)))));
  if (v.limitedBecause && v.limitedBecause.length) extra.push(h("div", { class: "muted" }, `${STR.limitedBecause}:`, h("ul", null, v.limitedBecause.map((x) => h("li", null, x)))));
  if (v.notPerformedFor && v.notPerformedFor.length) extra.push(h("div", { class: "muted" }, `${STR.notChecked}: ${v.notPerformedFor.join(", ")}`));
  return h("details", { open: level !== "structural_ok" }, h("summary", null, `${STR.verification}: `, h("b", { class: cls }, STR.verifLevel[level] || level)),
    ...extra,
    h("table", null, h("tbody", null, (v.checks || []).map((k) => h("tr", null, h("td", { class: k.pass && !k.na ? "" : "err" }, k.na ? STR.limited : k.pass ? STR.verifOk : STR.verifFail), h("td", { class: "muted" }, k.hard ? STR.hard : STR.soft), h("td", null, k.artifact), h("td", null, k.name, k.detail ? h("div", { class: "muted" }, k.detail) : null))))),
    h("div", { class: "muted" }, v.scope));
}

/** Judge review of a finished run. The Writer's notes.md is excluded unless the owner explicitly includes it. */
function judgeRequest(caseId, run, host) {
  const hasNotes = run.role === "writer" && (run.artifacts || []).some((a) => (a.name || "").toLowerCase() === "notes.md");
  const notes = hasNotes ? h("input", { type: "checkbox" }) : null;
  // a revision run is re-reviewed either independently (default) or as a closure check of the approved changes
  const mode = run.role === "revision" ? h("select", { "aria-label": STR.reviewMode }, h("option", { value: "independent" }, STR.modeIndependent), h("option", { value: "closure" }, STR.modeClosure)) : null;
  return h("div", { class: "row" }, h("button", { class: "secondary", onclick: () => startJudge(caseId, run.runId, host, notes ? notes.checked : undefined, mode ? mode.value : undefined) }, STR.askJudge),
    notes ? h("label", { class: "row" }, notes, h("span", { class: "muted" }, STR.includeNotes)) : null, mode);
}

async function startJudge(caseId, runId, host, includeWriterNotes, reviewMode) {
  const confirmHost = h("div"), msg = h("div", { class: "err" });
  host.append(confirmHost, msg);
  const go = async (confirmPaid) => { msg.textContent = ""; clear(confirmHost); const r = await apiJson("POST", `/cases/${caseId}/judge`, { runId, ...(includeWriterNotes === undefined ? {} : { includeWriterNotes }), ...(reviewMode ? { reviewMode } : {}), confirmPaid: confirmPaid === true }); await handleStart(r, caseId, confirmHost, msg, () => go(true)); };
  await go(false);
}

// ---- Judge findings and revision -----------------------------------------------------------------------------------
const NEEDS_HUMAN = ["human_confirmation", "missing_evidence", "unresolved_contradiction", "submission_blocker"];

function findingsPanel(caseId, run, byId) {
  const f = run.findings;
  const box = h("div", null, h("h3", null, STR.findings), run.simulated ? h("div", { class: "pill" }, STR.simulatedFindings) : null);
  const st = run.findingsStatus;
  // the inputs the server actually staged, next to what the model says about its own review basis
  const ri = run.reviewInputs;
  if (ri) box.append(h("div", { class: "muted" }, `${STR.recordedInputs}: ${STR.reviewedFiles} ${ri.targets.map((x) => x.name).join(", ")} · ${STR.sourceFiles} ${ri.sources.length ? ri.sources.map((x) => x.name).join(", ") : STR.noSourceFiles}`));
  if (!Array.isArray(f)) {
    box.append(h("div", { class: "err" }, (st && STR.findingsStatus[st]) || (run.findingsError ? STR.findingsInvalid : STR.noFindings)));
    if (run.findingsError) box.append(h("ul", null, run.findingsError.map((x) => h("li", { class: "muted" }, x))));
    return box;
  }
  if (st === "partial") box.append(h("div", { class: "err" }, STR.findingsStatus.partial));
  if (st === "none") box.append(h("div", { class: "muted" }, STR.findingsStatus.none));
  // owner decisions, bound to this exact findings.json (the server refuses them if the file changed)
  const sel = (SEL[run.runId] ||= { d: {}, evidence: new Set(), sha: run.findingsSha256 });
  const row = (x) => {
    const d = (sel.d[x.id] ||= { decision: "", modify: new Set(), instruction: "" });
    const locs = Array.isArray(x.affectedLocations) ? x.affectedLocations : [];
    const controls = h("div");
    const draw = () => {
      clear(controls);
      if (d.decision !== "accepted") return;
      const boxes = (locs.length ? locs.map((a, i) => [i, a.location]) : [[true, STR.modifyWhole]]).map(([k, label]) => h("label", { class: "row" },
        h("input", { type: "checkbox", checked: d.modify.has(k), onchange: (e) => { if (e.target.checked) d.modify.add(k); else d.modify.delete(k); } }), h("span", null, locs.length ? `${STR.modifyLoc}: ${label}` : label)));
      const ins = h("textarea", { "aria-label": STR.instruction, placeholder: STR.instruction, maxlength: 2000 }); ins.value = d.instruction; ins.addEventListener("input", () => { d.instruction = ins.value; });
      controls.append(...boxes, ins);
    };
    const pick = h("select", { "aria-label": STR.decision, onchange: (e) => { d.decision = e.target.value; if (d.decision !== "accepted") { d.modify.clear(); d.instruction = ""; } draw(); } },
      ...[["", STR.decNone], ["accepted", STR.decAccepted], ["rejected", STR.decRejected], ["deferred", STR.decDeferred]].map(([v, t]) => h("option", { value: v, selected: d.decision === v }, t)));
    draw();
    const ev = Array.isArray(x.evidence) ? x.evidence.map((e) => h("div", { class: "muted" }, `${e.file || ""} ${e.location || ""}${e.page ? ` (${STR.page} ${e.page})` : ""}${e.quote ? ` — "${e.quote}"` : ""}${e.observation ? ` — ${STR.observation}: ${e.observation}` : ""}`)) : [];
    const loc = Array.isArray(x.affectedLocations) && x.affectedLocations.length ? h("div", null, `${STR.affected}:`, h("ul", null, x.affectedLocations.map((a) =>
      h("li", null, `${a.location} — `, a.correction ? `${STR.correction}: ${a.correction}` : h("i", null, `${STR.noChange}: ${a.noChange || ""}`))))) : null;
    const sop = x.sopClassification ? h("div", null, `${STR.sopClass}: `, h("b", null, x.sopClassification.label), h("span", { class: "muted" }, ` — ${x.sopClassification.source.file} ${x.sopClassification.source.location}${x.sopClassification.source.quote ? ` "${x.sopClassification.source.quote}"` : ""}`)) : null;
    return h("tr", null, h("td", null, pick, controls),
      h("td", null, h("div", null, h("b", null, x.id), " ", x.reviewPriority ? h("b", null, `${x.reviewPriority} `) : null, h("span", { class: `sev-${x.severity}` }, STR.sev[x.severity] || x.severity || ""), " ", h("span", { class: "pill" }, STR.cat[x.category] || x.category || ""), x.basis ? h("span", { class: "muted" }, ` ${STR.basis[x.basis] || x.basis}`) : null, x.confidence ? h("span", { class: "muted" }, ` ${STR.confidence}: ${x.confidence}`) : null),
        h("div", { class: "muted" }, `${x.artifact || ""} ${x.location ? `· ${x.location}` : ""}`), x.relatedArtifacts && x.relatedArtifacts.length ? h("div", { class: "muted" }, `${STR.related}: ${x.relatedArtifacts.join(", ")}`) : null,
        h("div", null, `${STR.claim}: ${x.claim || ""}`), h("div", null, `${STR.problem}: ${x.problem || ""}`),
        h("div", null, `${STR.evidence}:`, ev), loc, sop, h("div", null, `${STR.recommendation}: ${x.recommendation || ""}`)));
  };
  const human = f.filter((x) => NEEDS_HUMAN.includes(x.category));
  if (human.length) box.append(h("h3", null, STR.craConfirm), h("ul", null, human.map((x) => h("li", null, `${x.id} · ${STR.cat[x.category] || x.category} · ${x.problem || x.claim || ""} → ${x.recommendation || ""}`))));
  if (run.reviewBasisClaimed) box.append(h("div", { class: run.reviewBasisClaimed === "internal_document_review" ? "err" : "muted" }, `${STR.basisClaimed}: ${STR.reviewBasis[run.reviewBasisClaimed] || run.reviewBasisClaimed}`));
  if (run.reviewBasisConflict) box.append(h("div", { class: "err" }, run.reviewBasisConflict));
  if (Array.isArray(run.citedSources) && run.citedSources.length) box.append(h("div", { class: "muted" }, `${STR.citedSources}: ${run.citedSources.join(", ")}`));
  box.append(h("h3", null, STR.coverage), Array.isArray(run.reviewCoverage) && run.reviewCoverage.length
    ? h("ul", null, run.reviewCoverage.map((c) => h("li", null, `${c.artifact}: ${STR.pagesInspected} ${Array.isArray(c.pagesInspected) && c.pagesInspected.length ? c.pagesInspected.join(", ") : "—"}${c.pagesTotal ? ` / ${STR.pagesTotal} ${c.pagesTotal}` : ""}${c.notes ? ` — ${c.notes}` : ""}`)))
    : h("div", { class: "muted" }, STR.noCoverage));
  // grouped by kind (v1 findings without a kind are shown last, unchanged); within a group by review priority
  const order = ["confirmed_defect", "risk", "verification_request", "editorial_suggestion", "finalization_check", "unclassified"];
  const groups = order.map((k) => [k, f.filter((x) => (x.kind || "unclassified") === k).sort((a, b) => String(a.reviewPriority || "P9").localeCompare(String(b.reviewPriority || "P9")))]).filter(([, xs]) => xs.length);
  for (const [k, xs] of groups) box.append(h("h3", null, `${STR.kindNames[k]} (${xs.length})`), h("table", null, h("tbody", null, xs.map(row))));
  // closure review: the server's per-location status from the owner decisions (document state only, never clinical resolution)
  const cl = run.closure;
  if (cl && cl.error) box.append(h("h3", null, STR.closureTitle), h("div", { class: "err" }, cl.error));
  else if (cl) {
    box.append(h("h3", null, STR.closureTitle), h("div", { class: "muted" }, cl.statement),
      h("ul", null, cl.items.map((i) => h("li", { class: i.status === "implemented" ? "" : "err" }, `${i.findingId}${i.location ? ` · ${i.location}` : ""}: ${STR.closureStatus[i.status] || i.status}${i.observation ? ` — ${i.observation}` : ""}`))));
    if (cl.unapprovedChanges.length) box.append(h("h3", null, STR.unapproved), h("ul", null, cl.unapprovedChanges.map((u) => h("li", { class: "err" }, `${u.location}: ${u.observation}${u.page ? ` (${STR.page} ${u.page})` : ""}`))));
    if (cl.openItems.length) box.append(h("h3", null, STR.openItems), h("ul", null, cl.openItems.map((o) => h("li", null, `${o.findingId}${o.locationIndex !== undefined ? ` #${o.locationIndex}` : ""}: ${STR.closureStatus[o.state] || o.state}`))));
    if (cl.complete) box.append(h("div", { class: "muted" }, STR.closureComplete));
  }
  // revision request: from a run review (base = the reviewed run) or from a single-document upload review (base = that document)
  const uploaded = ri && ri.mode === "uploaded";
  const base = uploaded ? null : run.parentRunId;
  if (uploaded && ri.targets.length !== 1) { box.append(h("div", { class: "muted" }, STR.uploadReviewNoRevision)); return box; }
  if (!uploaded && !base) return box;
  if (st && st !== "complete") return box;   // partial or empty results are not offered for revision (the server refuses them too)
  const evBoxes = CASE.files.filter((x) => x.role === "evidence").map((x) => h("label", { class: "row" }, h("input", { type: "checkbox", checked: sel.evidence.has(x.name), onchange: (e) => { if (e.target.checked) sel.evidence.add(x.name); else sel.evidence.delete(x.name); } }), h("span", null, x.name)));
  const confirmHost = h("div"), msg = h("div", { class: "err" });
  const go = async (confirmPaid, confirmation) => {
    msg.textContent = ""; clear(confirmHost);
    const decisions = Object.entries(sel.d).filter(([, d]) => d.decision).map(([id, d]) => ({ id, decision: d.decision,
      ...(d.decision === "accepted" && d.modify.size ? { modify: d.modify.has(true) ? true : [...d.modify].sort((a, b) => a - b) } : {}),
      ...(d.decision === "accepted" && d.instruction.trim() ? { instruction: d.instruction.trim() } : {}) }));
    if (!decisions.some((d) => d.modify !== undefined)) { msg.textContent = STR.noModifyApproved; return; }
    const r = await apiJson("POST", `/cases/${caseId}/revise`, { ...(base ? { baseRunId: base } : {}), judgeRunId: run.runId, findingsSha256: sel.sha, decisions, evidence: [...sel.evidence], confirmPaid: confirmPaid === true,
      ...(confirmation && confirmation.authorization ? { confirmedAuthorizationSha256: confirmation.authorization.sha256 } : {}) });
    await handleStart(r, caseId, confirmHost, msg, (data) => go(true, data));
  };
  box.append(h("h3", null, STR.revisionTitle), h("div", { class: "muted" }, STR.acceptNoModify), evBoxes.length ? h("div", null, h("div", { class: "muted" }, STR.revisionEvidence), evBoxes) : null, h("div", { class: "row" }, h("button", { onclick: () => go(false) }, STR.revise)), confirmHost, msg);
  return box;
}

// ---- start ----------------------------------------------------------------------------------------------------------------
(async function start() {
  if (!TOKEN) return renderLogin();
  try {
    const r = await apiJson("GET", "/status");
    if (r.ok) { STATUS = r.data; renderShell(); } else { TOKEN = null; renderLogin(STR.badToken); }
  } catch { renderLogin(STR.netError); }
})();
