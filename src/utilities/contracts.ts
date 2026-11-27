// Utility contracts: small, declarative data per utility (not code per utility). Think reads them to decide what to ask for, the Studio renders the
// direct-invocation form from them, validators check outputs against them. Pure module (no Markdown/Worker imports) so Node tests can load it.
export type Risk = "R0" | "R1" | "R2";
export interface ParamSpec { key: string; labelKo: string; labelEn: string; type: "lines" | "text"; required: boolean; example?: string; help?: string }
export interface UtilityContract {
  id: string;
  /** Skill name (SKILL.md) that carries the judgement and procedure for this utility. */
  skill: string;
  titleKo: string; titleEn: string; descriptionKo: string; descriptionEn: string;
  /** R0 deterministic/structured, R1 extraction a human confirms, R2 drives deviations/eligibility/regulatory documents. */
  risk: Risk;
  /** Executors in order of use. e1 = deterministic Worker code, e2 = lightweight extraction model, e3 = Claude Code Document Agent. */
  executors: ("e1" | "e2" | "e3")[];
  inputs: { accept: string[]; min: number; max: number; kindKo: string };
  params: ParamSpec[];
  outputs: { name: string; kind: "xlsx" | "docx" }[];
  judge: "none" | "optional" | "default";
  /** Which modes the utility can run in. live needs an approved extraction experiment (model + converted text), so it is off until then. */
  modes: { echo: boolean; live: boolean };
  /** Model cost ceiling per run by mode (USD). 0 = deterministic, no model. */
  maxCostUsd: { echo: number; live: number };
}

export const DOCUMENT_TIMELINE: UtilityContract = {
  id: "document-timeline",
  skill: "document-timeline",
  titleKo: "문서 타임라인·목록", titleEn: "Document Timeline and Inventory",
  descriptionKo: "문서 버전별 작성·등록·제출·접수·승인·시행·기관 적용 일자를 근거와 함께 정리하고, 특정 기관·일자에 적용된 버전을 확인합니다. 충돌과 누락은 숨기지 않고 질문으로 남깁니다.",
  descriptionEn: "Per document version: creation, registration, submission, receipt, approval, effective and site-implementation dates with sources; which version applied at a site on a date; conflicts and gaps shown as questions.",
  risk: "R1", executors: ["e2", "e1"],
  inputs: { accept: ["pdf", "docx", "xlsx", "txt", "md"], min: 1, max: 40, kindKo: "Protocol, ICF, 기관 서식, 시행 대장, 승인 통지 등" },
  params: [{
    key: "queries", labelKo: "적용 버전 질의 (한 줄에 하나: 문서군 | 기관 | 사건 일자)", labelEn: "Applicable-version questions (one per line: family | site | event date)",
    type: "lines", required: false, example: "protocol | SIM-ALPHA | 2032-06-14", help: "비워 두면 타임라인과 목록만 만듭니다."
  }],
  outputs: [{ name: "document-timeline.xlsx", kind: "xlsx" }],
  judge: "optional",
  modes: { echo: true, live: false },
  maxCostUsd: { echo: 0, live: 0.3 }
};

export const UTILITIES: Record<string, UtilityContract> = { [DOCUMENT_TIMELINE.id]: DOCUMENT_TIMELINE };

export interface Query { family: string; siteId: string; eventDate: string }
const MAX_QUERIES = 20;
/** `protocol | SIM-ALPHA | 2032-06-14` per line. Malformed lines are reported, never guessed. */
export function parseQueries(text: string | undefined): { queries: Query[]; errors: string[] } {
  const queries: Query[] = [], errors: string[] = [];
  const lines = (text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > MAX_QUERIES) errors.push(`At most ${MAX_QUERIES} questions are accepted; the rest were ignored.`);
  for (const [i, line] of lines.slice(0, MAX_QUERIES).entries()) {
    const p = line.split("|").map((x) => x.trim());
    if (p.length !== 3 || p.some((x) => !x || x.length > 80)) { errors.push(`Line ${i + 1}: expected "family | site | event date".`); continue; }
    queries.push({ family: p[0]!, siteId: p[1]!, eventDate: p[2]! });
  }
  return { queries, errors };
}

/** Why a utility cannot start in the current mode, or null when it can. */
export function unavailableReason(c: UtilityContract, runtime: "echo" | "claude"): string | null {
  if (runtime === "echo") return c.modes.echo ? null : "this utility has no echo mode";
  return c.modes.live ? null : "live extraction is not enabled: it needs an approved extraction experiment (model, converted text, cost measurement)";
}
