// Project Workbook (roadmap 2026-12-11): a deterministic XLSX/CSV export of a project's approved operational records, visits with report
// deadlines and Q&A, built only from what the exporting user may read (the store gathers it under the user's own authorization). No model,
// no inference: every cell is a stored field or a plain formatting of one. Sheet layout follows the company Project Status Report's logs
// (Contact Log, Issue Log, actions, decisions, site visits, Q&A) so the workbook can be handed over as-is.
import type { CellValue, SheetSpec } from "../export/xlsx";
import type { ExportDataset } from "./organization";

type Site = { id: string; label: string | null };
type Item = { type: string; text: string; reportedBy?: string | null; owner?: string | null; due?: string | null };
type RecordView = {
  id: string; kind: string; sites: Site[]; state: string | null; revision: number; content: Record<string, unknown>;
  approvedBy: string | null; decidedAt: number | null; ownerName: string | null;
};
type Deadline = { step: string; due: string; doneOn: string | null; state: string; coverage?: string };
type Visit = { id: string; title: string; visitType: string | null; sites: Site[]; plannedDate: string | null; revisedPlannedDate: string | null; actualDate: string | null;
  state: string | null; deadlines: Deadline[]; ownerName: string | null; owner: string | null };
export type WorkbookQa = { id: string; title: string; question: string; status: string; sites: Site[]; category: string | null; createdAt: number; questionDate: string | null; questioner: string | null;
  answer: string | null; answerer: string | null; answeredAt: number | null; confirmation: string | null; authority: string | null; visibility: string; applicability: string | null };
export type WorkbookData = { project: { name: string; protocol: string | null }; asOf: string; exportedBy: string; exportedAt: number;
  records: RecordView[]; visits: Visit[]; qa: WorkbookQa[]; filters?: { sites: (string | null)[]; from: string | null; to: string | null } };

const METHOD: Record<string, string> = { phone: "전화", email: "이메일", meeting: "회의", site_visit: "기관 방문", remote_visit: "원격 방문", message: "메시지", other: "기타", unknown: "미상" };
const ITEM: Record<string, string> = { reported: "보고", verified: "확인", interpretation: "해석", decision: "결정", unresolved: "미해결", action: "조치" };
const STATE: Record<string, string> = { open: "열림", monitoring: "모니터링 중", resolved: "해결됨", closed: "종료", done: "완료", cancelled: "취소", planned: "예정",
  in_progress: "진행 중", proposed: "제안", agreed: "합의", superseded: "대체됨", delayed: "지연" };
const QA_STATE: Record<string, string> = { open: "답변 대기", answered: "답변됨", confirmed: "확정", published: "게시됨", superseded: "대체됨", closed: "종료" };
const CONFIRM: Record<string, string> = { direct: "답변자 본인 확인", recorded: "기록자 확인", reviewed: "검토자 확인" };
const STEP: Record<string, string> = { report_draft: "MVR 초안", report_final: "최종 MVR", followup_letter: "후속 서신" };
const ISSUE_CAT: Record<string, string> = { deviation: "프로토콜 일탈", safety: "안전성", consent: "동의", data_quality: "데이터 품질", investigational_product: "임상시험용 의약품",
  regulatory: "규제·IRB", site_process: "기관 절차", other: "기타" };
const MILESTONE_CAT: Record<string, string> = { contract: "계약", startup: "착수", regulatory: "규제", irb: "IRB", site_activation: "기관 개시", site_visit: "기관 방문",
  enrollment: "등록", reporting: "보고", data_management: "데이터 관리", closeout: "종료", other: "기타" };
const QA_CAT: Record<string, string> = { irb: "IRB", contract: "계약", site_visit: "방문·모니터링", enrollment: "등록", edc_query: "EDC·쿼리", safety: "안전성", protocol_training: "계획서·교육",
  payment: "연구비", cra_change: "인력 변경", documents: "문서", investigational_product: "임상시험용 의약품", other: "기타" };
const DL_STATE: Record<string, string> = { done: "완료", done_late: "지연 완료", overdue: "기한 지남", due: "임박", upcoming: "예정" };

const s = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
// Dates are native Excel date cells (yyyy-mm-dd), so they sort and filter as dates; CSV writes them as YYYY-MM-DD. Free-text dates stay text.
const dt = (v: unknown): CellValue => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : s(v));
const day = (ms: number | null) => (ms ? dt(new Date(ms + 9 * 3600_000).toISOString().slice(0, 10)) : null); // Korean calendar day, as elsewhere in the product
// An action's due date: the normalized dueDate, or a stated due that is already a plain date (records approved before dueDate existed).
const dueOf = (c: Record<string, unknown>) => s(c.dueDate) ?? (typeof c.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c.due.trim()) ? c.due.trim() : null);
const sites = (x: Site[]) => x.map((y) => y.label ?? "").filter(Boolean).join(", ") || "과제 전체";
const label = (m: Record<string, string>, v: unknown) => (typeof v === "string" ? m[v] ?? v : null);
const wrap = (v: string | null): CellValue => (v ? { value: v, wrap: true } : null);

export function workbookSheets(d: WorkbookData): SheetSpec[] {
  const of = (kind: string) => d.records.filter((r) => r.kind === kind);
  const titleOf = new Map(d.records.map((r) => [r.id, s(r.content.title) ?? s(r.content.subject) ?? r.id]));
  const scope = `${d.project.name}${d.project.protocol ? ` (${d.project.protocol})` : ""} · 기준일 ${d.asOf}`;
  const note = "내보낸 사람이 볼 수 있는 승인된 기록만 포함합니다. 기록은 출처에 근거해 CRA가 승인한 것이며, 승인이 사실임을 뜻하지는 않습니다.";

  const logs = of("contact_log").sort((a, b) => String(a.content.contactDate ?? "").localeCompare(String(b.content.contactDate ?? "")));
  const contact: SheetSpec = { name: "연락 기록", title: `연락 기록 · ${scope}`, note,
    columns: [{ header: "연락일", width: 12 }, { header: "방법", width: 9 }, { header: "기관", width: 28 }, { header: "주제", width: 34 }, { header: "참여자", width: 24 },
      { header: "내용", width: 70 }, { header: "조치", width: 6 }, { header: "미해결", width: 7 }, { header: "승인자", width: 14 }, { header: "승인일", width: 12 }, { header: "기록 ID", width: 16 }],
    rows: logs.map((r) => {
      const c = r.content, items = (c.items as Item[] | undefined) ?? [];
      const parts = (c.participants as { name: string; role?: string | null; organization?: string | null }[] | undefined) ?? [];
      return [dt(c.contactDate), label(METHOD, c.method), sites(r.sites), wrap(s(c.subject)),
        wrap(parts.map((p) => [p.name, p.role, p.organization].filter(Boolean).join(" / ")).join("; ") || null),
        wrap(items.map((i) => `[${ITEM[i.type] ?? i.type}] ${i.text}${i.type === "action" ? ` (담당 ${i.owner ?? "미기재"}, 기한 ${i.due ?? "미기재"})` : i.reportedBy ? ` (${i.reportedBy})` : ""}`).join("\n") || null),
        items.filter((i) => i.type === "action").length, items.filter((i) => i.type === "unresolved").length, r.approvedBy, day(r.decidedAt), r.id];
    }) };

  const issues: SheetSpec = { name: "이슈", title: `이슈 · ${scope}`, note,
    columns: [{ header: "식별일", width: 12 }, { header: "기관", width: 28 }, { header: "분류", width: 14 }, { header: "제목", width: 34 }, { header: "설명", width: 60 },
      { header: "대상자", width: 14 }, { header: "상태", width: 10 }, { header: "발생일", width: 12 }, { header: "해결일", width: 12 }, { header: "해결 내용", width: 40 }, { header: "담당", width: 14 }, { header: "기록 ID", width: 16 }],
    rows: of("issue").sort((a, b) => String(a.content.identifiedDate ?? "").localeCompare(String(b.content.identifiedDate ?? ""))).map((r) => {
      const c = r.content;
      return [dt(c.identifiedDate), sites(r.sites), label(ISSUE_CAT, c.category), wrap(s(c.title)), wrap(s(c.description)), ((c.subjects as string[] | undefined) ?? []).join(", ") || null,
        label(STATE, r.state ?? c.state), dt(c.occurredDate), dt(c.resolvedDate), wrap(s(c.resolution)), r.ownerName ?? s(c.owner), r.id];
    }) };

  const actions: SheetSpec = { name: "조치", title: `조치 · ${scope}`, note,
    columns: [{ header: "기한", width: 12 }, { header: "기한(원문)", width: 14 }, { header: "기관", width: 28 }, { header: "조치", width: 40 }, { header: "담당(원문)", width: 14 },
      { header: "담당 구성원", width: 14 }, { header: "상태", width: 10 }, { header: "완료일", width: 12 }, { header: "관련 이슈", width: 30 }, { header: "기록 ID", width: 16 }],
    rows: of("action").sort((a, b) => (dueOf(a.content) ?? "9999").localeCompare(dueOf(b.content) ?? "9999")).map((r) => {
      const c = r.content, due = dueOf(c), overdue = !!due && due < d.asOf && !["done", "cancelled"].includes(String(r.state ?? c.state));
      return [overdue ? { value: new Date(`${due}T00:00:00Z`), color: "#B42318", bold: true } : dt(due), s(c.due), sites(r.sites), wrap(s(c.title)), s(c.owner), r.ownerName,
        label(STATE, r.state ?? c.state), dt(c.completedDate), typeof c.issue === "string" ? wrap(titleOf.get(c.issue) ?? c.issue) : null, r.id];
    }) };

  const decisions: SheetSpec = { name: "결정", title: `결정 · ${scope}`, note,
    columns: [{ header: "결정일", width: 12 }, { header: "기관", width: 28 }, { header: "제목", width: 34 }, { header: "결정 내용", width: 60 }, { header: "결정한 사람", width: 18 }, { header: "상태", width: 10 }, { header: "기록 ID", width: 16 }],
    rows: of("decision").map((r) => [dt(r.content.decidedDate), sites(r.sites), wrap(s(r.content.title)), wrap(s(r.content.decision)), s(r.content.decidedBy), label(STATE, r.state ?? r.content.state), r.id]) };

  const dl = (v: Visit, step: string) => { const x = v.deadlines.find((y) => y.step === step); return x ? [x.coverage === "incomplete" ? `${x.due} (잠정)` : dt(x.due), x.doneOn ? dt(x.doneOn) : DL_STATE[x.state] ?? x.state] : [null, null]; };
  const visits: SheetSpec = { name: "방문·보고 기한", title: `방문·보고 기한 · ${scope}`, note: "보고 기한은 프로젝트 모니터링 규칙과 근무일 달력으로 계산합니다. (잠정)은 그 해 공휴일 달력이 없어 공휴일을 빼지 못한 기한입니다.",
    columns: [{ header: "기관", width: 28 }, { header: "방문", width: 26 }, { header: "유형", width: 7 }, { header: "원계획일", width: 12 }, { header: "변경 계획일", width: 12 }, { header: "실제 방문일", width: 12 },
      { header: "MVR 초안 기한", width: 16 }, { header: "MVR 초안", width: 12 }, { header: "최종 MVR 기한", width: 16 }, { header: "최종 MVR", width: 12 },
      { header: "후속 서신 기한", width: 16 }, { header: "후속 서신", width: 12 }, { header: "담당", width: 14 }, { header: "기록 ID", width: 16 }],
    rows: [...d.visits].sort((a, b) => String(a.actualDate ?? a.revisedPlannedDate ?? a.plannedDate ?? "").localeCompare(String(b.actualDate ?? b.revisedPlannedDate ?? b.plannedDate ?? ""))).map((v) =>
      [sites(v.sites), v.title, v.visitType, dt(v.plannedDate), dt(v.revisedPlannedDate), dt(v.actualDate), ...dl(v, "report_draft"), ...dl(v, "report_final"), ...dl(v, "followup_letter"), v.ownerName ?? v.owner, v.id]) };

  const milestones: SheetSpec = { name: "마일스톤", title: `마일스톤 · ${scope}`, note,
    columns: [{ header: "수준", width: 8 }, { header: "기관", width: 28 }, { header: "분류", width: 16 }, { header: "제목", width: 34 }, { header: "원계획일", width: 12 }, { header: "변경 계획일", width: 12 },
      { header: "변경 사유", width: 30 }, { header: "실제일", width: 12 }, { header: "상태", width: 10 }, { header: "기록 ID", width: 16 }],
    rows: of("milestone").filter((r) => !d.visits.some((v) => v.id === r.id)).sort((a, b) => String(a.content.plannedDate ?? "").localeCompare(String(b.content.plannedDate ?? ""))).map((r) => {
      const c = r.content;
      return [c.level === "study" ? "과제" : "기관", sites(r.sites), label(MILESTONE_CAT, c.category), wrap(s(c.title)), dt(c.plannedDate), dt(c.revisedPlannedDate), wrap(s(c.revisionReason)), dt(c.actualDate), label(STATE, r.state ?? c.state), r.id];
    }) };

  const qa: SheetSpec = { name: "Q&A", title: `Q&A · ${scope}`, note: "확정된 답변만 '답변'에 표시합니다. 게시되지 않은 질문은 내보낸 사람이 참여한 것만 포함됩니다. 과거 답변이 지금도 적용되는지는 적용 범위와 현재 문서로 확인하세요.",
    columns: [{ header: "질문일", width: 12 }, { header: "기관", width: 28 }, { header: "분류", width: 14 }, { header: "질문자", width: 14 }, { header: "질문", width: 50 }, { header: "답변", width: 60 },
      { header: "답변자", width: 14 }, { header: "답변일", width: 12 }, { header: "확정", width: 16 }, { header: "권한", width: 12 }, { header: "상태", width: 10 }, { header: "공개 범위", width: 12 }, { header: "적용 범위", width: 24 }, { header: "ID", width: 16 }],
    rows: [...d.qa].sort((a, b) => a.createdAt - b.createdAt).map((t) => [dt(t.questionDate) ?? day(t.createdAt), sites(t.sites), label(QA_CAT, t.category), t.questioner, wrap(t.question), wrap(t.answer), t.answerer, day(t.answeredAt),
      label(CONFIRM, t.confirmation), t.authority, QA_STATE[t.status] ?? t.status, t.visibility === "participants" ? "참여자" : t.visibility === "site" ? "기관 게시" : "프로젝트 게시", t.applicability, t.id]) };

  const cover: SheetSpec = { name: "개요", title: `프로젝트 워크북 · ${d.project.name}`, note,
    columns: [{ header: "항목", width: 20 }, { header: "값", width: 60 }],
    rows: [["프로젝트", d.project.name], ["프로토콜", d.project.protocol], ["기준일", d.asOf], ["내보낸 사람", d.exportedBy], ["내보낸 시각", `${new Date(d.exportedAt + 9 * 3600_000).toISOString().slice(0, 16).replace("T", " ")} (KST)`],
      ...[contact, issues, actions, decisions, visits, milestones, qa].map((x): CellValue[] => [x.name, `${x.rows.length}건`]),
      ...(d.filters?.sites.length ? [["기관 범위", d.filters.sites.filter(Boolean).join(", ")] as CellValue[]] : []),
      ...(d.filters?.from || d.filters?.to ? [["기간", `${d.filters.from ?? "처음"} ~ ${d.filters.to ?? "현재"}`] as CellValue[]] : [])] };
  const data = [contact, issues, actions, decisions, visits, milestones, qa].map((x) => ({ ...x, autoFilter: true }));
  return [cover, ...data];
}

/** The sheet names callers may ask for as CSV (one sheet per file). */
export const WORKBOOK_SHEETS: Record<string, string> = { contacts: "연락 기록", issues: "이슈", actions: "조치", decisions: "결정", visits: "방문·보고 기한", milestones: "마일스톤", qa: "Q&A" };
/** The datasets each CSV sheet reads (and only those): actions also read issues for their titles; milestones read visits to leave visit milestones out. */
export const SHEET_DATASETS: Record<string, ExportDataset[]> = { contacts: ["contact_log"], issues: ["issue"], actions: ["action", "issue"], decisions: ["decision"],
  visits: ["visits"], milestones: ["milestone", "visits"], qa: ["qa"] };
export const ALL_DATASETS: ExportDataset[] = ["contact_log", "issue", "action", "decision", "milestone", "visits", "qa"];

/**
 * One sheet as CSV (RFC 4180, UTF-8 with BOM so Excel opens Korean text correctly). Cells that a spreadsheet would evaluate (=, +, -, @, tab,
 * CR at the start) are prefixed with an apostrophe: exported text is never run as a formula.
 */
export function sheetCsv(sheet: SheetSpec): string {
  const text = (v: CellValue): string => {
    const x = v !== null && typeof v === "object" && !(v instanceof Date) ? v.value : v;
    if (x === null || x === undefined) return "";
    const str = x instanceof Date ? x.toISOString().slice(0, 10) : String(x);
    const safe = typeof x === "string" && /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return "﻿" + [sheet.columns.map((c) => text(c.header)), ...sheet.rows.map((r) => r.map(text))].map((r) => r.join(",")).join("\r\n") + "\r\n";
}
