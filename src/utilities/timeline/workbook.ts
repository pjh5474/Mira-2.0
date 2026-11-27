// Timeline -> editable spreadsheet (via the reusable exporter). Labels live in one table (Korean first, English available).
import type { CellValue, SheetSpec } from "../../export/xlsx.ts";
import { DATE_ROLES, type DateRole, type Finding, type LookupResult, type Timeline } from "./model.ts";

export type Locale = "ko" | "en";
const L = {
  ko: {
    overview: "개요", timeline: "타임라인", lookup: "적용 버전", findings: "충돌·누락", inventory: "문서 목록", sources: "근거",
    title: "문서 타임라인 및 목록", simulated: "※ 모의 실행(Echo): 문서를 읽거나 모델을 실행하지 않았습니다. 고정된 합성 예시입니다.",
    synthetic: "합성(가상) 자료만 사용합니다. 실제 임상시험 정보·개인정보를 포함하지 않습니다.",
    how: "읽는 방법: 날짜는 문서 자체가 그 역할(승인·시행 등)을 명시한 경우에만 '확정'입니다. 파일 이름의 날짜·FINAL 표기·PDF 여부·통지서 존재는 근거가 되지 않으며 '단서'로만 기록합니다. 빈 칸은 근거가 없다는 뜻이며 추정하지 않았습니다. 충돌하는 값은 하나를 고르지 않고 모두 표시합니다. 이 표는 의사결정 지원 자료이며 최종 판단은 CRA가 합니다.",
    counts: "항목 수", docs: "문서 수", rowsN: "타임라인 행", conflicts: "충돌", missing: "누락", other: "기타 확인 사항", queries: "적용 버전 질의",
    family: "문서군", version: "버전", site: "기관", study: "(연구 전체)", files: "근거 파일",
    roles: { created: "작성일", registered: "등록일", submitted: "제출일", received: "접수일", approved: "승인일", effective: "시행(효력)일", site_implemented: "기관 적용일" } as Record<DateRole, string>,
    st: { confirmed: "확정", interpretation: "해석", conflict: "충돌", missing: "" },
    qFamily: "문서군", qSite: "기관", qDate: "사건 일자", qResult: "판정", qVersion: "적용 버전", qBasis: "근거", qWhy: "사유", qAsk: "필요한 확인",
    res: { determined: "확정", cannot_determine: "판단 불가", none_applicable: "적용 가능한 버전 없음" },
    fKind: "유형", fSeverity: "중요도", fSubject: "대상", fDetail: "내용", fQuestion: "확인 질문", fRefs: "근거 위치",
    sev: { high: "높음", medium: "보통", low: "낮음" },
    kind: { conflict: "충돌", missing: "누락", order: "순서 이상", clue_only: "단서만 있음", name_mismatch: "파일명 불일치", unprovided_reference: "미제공 문서 참조", unparseable: "날짜 해석 불가" },
    iFile: "파일", iType: "문서 유형", iTitle: "제목", iVersion: "버전", iSite: "기관", iFacts: "추출된 날짜 수", iClues: "단서(파일명 등)",
    sFile: "파일", sLoc: "위치", sQuote: "인용", sFamily: "문서군", sVersion: "버전", sSite: "기관", sRole: "역할", sValue: "값", sStatus: "상태",
    none: "없음"
  },
  en: {
    overview: "Overview", timeline: "Timeline", lookup: "Applicable version", findings: "Conflicts and missing", inventory: "Inventory", sources: "Sources",
    title: "Document timeline and inventory", simulated: "NOTE: ECHO SIMULATION: no document was read and no model ran. This is a fixed synthetic example.",
    synthetic: "Synthetic data only. Contains no real clinical trial or personal information.",
    how: "How to read: a date is 'confirmed' only when the document itself states that role (approval, effective...). File-name dates, FINAL, PDF, or the presence of a notice are not evidence; they are recorded as clues only. Blank means no source states it; nothing was inferred. Conflicting values are all shown; none is chosen. This is decision support; the CRA decides.",
    counts: "Counts", docs: "Documents", rowsN: "Timeline rows", conflicts: "Conflicts", missing: "Missing", other: "Other items to confirm", queries: "Applicable-version queries",
    family: "Document family", version: "Version", site: "Site", study: "(study level)", files: "Source files",
    roles: { created: "Created", registered: "Registered", submitted: "Submitted", received: "Received", approved: "Approved", effective: "Effective", site_implemented: "Site implemented" } as Record<DateRole, string>,
    st: { confirmed: "confirmed", interpretation: "interpretation", conflict: "CONFLICT", missing: "" },
    qFamily: "Family", qSite: "Site", qDate: "Event date", qResult: "Result", qVersion: "Applicable version", qBasis: "Basis", qWhy: "Reasons", qAsk: "To confirm",
    res: { determined: "determined", cannot_determine: "cannot determine", none_applicable: "no version applicable" },
    fKind: "Kind", fSeverity: "Severity", fSubject: "Subject", fDetail: "Detail", fQuestion: "Question", fRefs: "Source locations",
    sev: { high: "high", medium: "medium", low: "low" },
    kind: { conflict: "conflict", missing: "missing", order: "order problem", clue_only: "clue only", name_mismatch: "name mismatch", unprovided_reference: "document not provided", unparseable: "unreadable date" },
    iFile: "File", iType: "Type", iTitle: "Title", iVersion: "Version", iSite: "Site", iFacts: "Dates extracted", iClues: "Clues (file name etc.)",
    sFile: "File", sLoc: "Location", sQuote: "Quote", sFamily: "Family", sVersion: "Version", sSite: "Site", sRole: "Role", sValue: "Value", sStatus: "Status",
    none: "none"
  }
} as const;

const FILL = { conflict: "#F8D7DA", interpretation: "#FFF3CD", missing: "#EEEEEE" };
const ref = (r: { file: string; location: string; quote: string }) => `${r.file} · ${r.location} · "${r.quote}"`;

export interface WorkbookMeta { runId: string; simulated: boolean; generatedAt: string; locale?: Locale }

export function timelineSheets(tl: Timeline, lookups: LookupResult[], meta: WorkbookMeta): SheetSpec[] {
  const t = L[meta.locale ?? "ko"];
  const nOf = (k: Finding["kind"]) => tl.findings.filter((f) => f.kind === k).length;
  const other = tl.findings.length - nOf("conflict") - nOf("missing");
  const kv = (a: string, b: string | number): CellValue[] => [{ value: a, bold: true }, b];
  const overview: SheetSpec = {
    name: t.overview, title: t.title, note: [meta.simulated ? t.simulated : "", t.synthetic, t.how].filter(Boolean).join("\n\n"),
    columns: [{ header: "", width: 28 }, { header: "", width: 90 }],
    rows: [kv("Run", meta.runId), kv("Generated", meta.generatedAt), kv(t.docs, tl.inventory.length), kv(t.rowsN, tl.rows.length), kv(t.conflicts, nOf("conflict")), kv(t.missing, nOf("missing")), kv(t.other, other), kv(t.queries, lookups.length)]
  };
  const timeline: SheetSpec = {
    name: t.timeline, columns: [{ header: t.family, width: 20 }, { header: t.version, width: 10 }, { header: t.site, width: 16 }, ...DATE_ROLES.map((r) => ({ header: t.roles[r], width: 22 })), { header: t.files, width: 40 }],
    rows: tl.rows.map((r) => [r.family, r.version, r.siteId === "*" ? t.study : r.siteId, ...DATE_ROLES.map((role): CellValue => {
      const c = r.cells[role];
      if (c.state === "missing") return { value: "", fill: FILL.missing };
      if (c.state === "conflict") return { value: `${t.st.conflict}: ${c.alternatives.map((a) => a.value).join(" | ")}`, fill: FILL.conflict, wrap: true };
      return { value: c.state === "interpretation" ? `${c.value} (${t.st.interpretation})` : `${c.value}`, ...(c.state === "interpretation" ? { fill: FILL.interpretation } : {}), wrap: true };
    }), r.files.join("\n")])
  };
  const lookup: SheetSpec = {
    name: t.lookup, columns: [{ header: t.qFamily, width: 16 }, { header: t.qSite, width: 16 }, { header: t.qDate, width: 20 }, { header: t.qResult, width: 20 }, { header: t.qVersion, width: 12 }, { header: t.qBasis, width: 60 }, { header: t.qWhy, width: 60 }, { header: t.qAsk, width: 50 }],
    rows: lookups.map((q) => [q.query.family, q.query.siteId, q.query.eventDate, { value: t.res[q.status], bold: true, ...(q.status === "determined" ? {} : { fill: FILL.interpretation }) }, q.version ?? "", q.basis.map(ref).join("\n"), q.reasons.join("\n"), q.questions.join("\n")])
  };
  const findings: SheetSpec = {
    name: t.findings, columns: [{ header: t.fKind, width: 18 }, { header: t.fSeverity, width: 10 }, { header: t.fSubject, width: 36 }, { header: t.fDetail, width: 70 }, { header: t.fQuestion, width: 50 }, { header: t.fRefs, width: 60 }],
    rows: tl.findings.map((f) => [t.kind[f.kind], t.sev[f.severity], f.subject, f.detail, f.question, f.refs.map(ref).join("\n")])
  };
  const inventory: SheetSpec = {
    name: t.inventory, columns: [{ header: t.iFile, width: 40 }, { header: t.iType, width: 20 }, { header: t.iTitle, width: 30 }, { header: t.iVersion, width: 10 }, { header: t.iSite, width: 14 }, { header: t.iFacts, width: 12 }, { header: t.iClues, width: 50 }],
    rows: tl.inventory.map((d) => [d.file, d.docType, d.title ?? "", d.version ?? "", d.siteId ?? "", d.facts.length, d.clues.map((c) => `${c.kind}: ${c.value}`).join("\n")])
  };
  const sources: SheetSpec = {
    name: t.sources, columns: [{ header: t.sFamily, width: 16 }, { header: t.sVersion, width: 10 }, { header: t.sSite, width: 14 }, { header: t.sRole, width: 18 }, { header: t.sValue, width: 24 }, { header: t.sStatus, width: 14 }, { header: t.sFile, width: 36 }, { header: t.sLoc, width: 20 }, { header: t.sQuote, width: 70 }],
    rows: tl.inventory.flatMap((d) => d.facts.map((f) => [f.family, f.version ?? "", f.siteId ?? t.study, t.roles[f.role], f.value, f.status === "confirmed" ? t.st.confirmed : t.st.interpretation, f.source.file, f.source.location, f.source.quote]))
  };
  return [overview, timeline, lookup, findings, inventory, sources];
}
