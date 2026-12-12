// Non-LLM tests for the Clinical Utilities foundation: Document Timeline core, XLSX export, utility contracts, ledger roles. No model, no network.
//   node scripts/test-utilities.mjs   (npm run test:utilities)
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { runPython } from "./lib/python.mjs";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildTimeline, compare, compareVersions, lookupApplicable, parseWhen, versionParts } from "../src/utilities/timeline/model.ts";
import { buildXlsx, safeSheetName } from "../src/export/xlsx.ts";

const src = (file, location, quote) => ({ file, location, quote });
const fact = (family, version, siteId, role, value, file, status = "confirmed") => ({ family, version, siteId, role, value, status, source: src(file, "p.1", `${role} ${value}`) });
const doc = (file, docType, version, facts, extra = {}) => ({ file, docType, version, facts, clues: [], ...extra });

// A COMET-like synthetic set (all values invented for the tests)
const P1 = doc("D05_protocol_v1.0.pdf", "protocol", "v1.0", [fact("protocol", "v1.0", undefined, "approved", "2032-03-01", "D05"), fact("protocol", "v1.0", undefined, "effective", "2032-04-19", "D05")]);
const P2 = doc("D06_protocol_v2.0.pdf", "protocol", "v2.0", [fact("protocol", "v2.0", undefined, "approved", "2032-05-30", "D06"), fact("protocol", "v2.0", undefined, "effective", "2032-06-21", "D06")]);
const ALPHA = doc("D07_alpha_register.pdf", "activation register", undefined, [fact("protocol", "v1.0", "ALPHA", "site_implemented", "2032-04-26", "D07"), fact("protocol", "v2.0", "ALPHA", "site_implemented", "2032-06-21T08:00+09:00", "D07")], { siteId: "ALPHA" });
const BETA = doc("D08_beta_register.pdf", "activation register", undefined, [fact("protocol", "v1.0", "BETA", "site_implemented", "2032-05-03", "D08")], { siteId: "BETA" });
const tl = () => buildTimeline([P1, P2, ALPHA, BETA], { sites: ["ALPHA", "BETA"] });
const ask = (t, site, date) => lookupApplicable(t, { family: "protocol", siteId: site, eventDate: date });

test("time: ISO parsing, precision and ordering are explicit", () => {
  assert.equal(parseWhen("2032-02-30"), null, "impossible date");
  assert.equal(parseWhen("20320101"), null);
  assert.equal(parseWhen("2032-06-21T08:00+09:00").start, parseWhen("2032-06-21T08:00").start, "naive = KST by default");
  const day = parseWhen("2032-06-21"), min = parseWhen("2032-06-21T08:00+09:00");
  assert.equal(compare(day, min), "ambiguous", "a minute inside a day cannot be ordered against that day");
  assert.equal(compare(parseWhen("2032-06-20"), day), "before");
  assert.equal(compare(parseWhen("2032-06-22"), day), "after");
  assert.deepEqual(versionParts("v1.0"), [1, 0]);
  assert.equal(versionParts("draft"), null);
  assert.ok(compareVersions("v2.0", "v1.0") > 0);
  assert.equal(compareVersions("v2.0", "final"), null);
});

test("lookup (S01-like): the version applied on the event date is decided by SITE IMPLEMENTATION, not recency or file order", () => {
  const t = tl();
  const r = ask(t, "ALPHA", "2032-06-14");
  assert.equal(r.status, "determined"); assert.equal(r.version, "1.0");
  assert.ok(r.basis.some((b) => b.file === "D07"), "the answer cites the activation register");
  assert.equal(ask(t, "ALPHA", "2032-06-22").version, "2.0");
  assert.equal(ask(t, "ALPHA", "2032-06-21T07:59+09:00").version, "1.0");
  assert.equal(ask(t, "ALPHA", "2032-06-21T08:01+09:00").version, "2.0");
});

test("lookup: same-day or same-minute overlap is cannot_determine, never a guess", () => {
  const t = tl();
  const day = ask(t, "ALPHA", "2032-06-21");
  assert.equal(day.status, "cannot_determine");
  assert.match(day.reasons.join(" "), /overlap/);
  assert.equal(ask(t, "ALPHA", "2032-06-21T08:00+09:00").status, "cannot_determine");
});

test("lookup: a later version without a site implementation record is not assumed applied or not applied once it is effective", () => {
  const t = tl();
  assert.equal(ask(t, "BETA", "2032-06-14").version, "1.0", "v2.0 was not even effective yet");
  const late = ask(t, "BETA", "2032-06-25");
  assert.equal(late.status, "cannot_determine");
  assert.match(late.reasons.join(" "), /no source states when it was implemented at BETA/);
  assert.ok(late.questions.some((q) => /BETA implementation record for v2.0/.test(q)));
  assert.equal(ask(t, "ALPHA", "2032-04-01").status, "none_applicable");
  assert.equal(ask(t, "GAMMA", "2032-06-25").status, "cannot_determine", "an unknown site has no implementation records");
  assert.equal(lookupApplicable(t, { family: "protocol", siteId: "ALPHA", eventDate: "June 14" }).status, "cannot_determine");
  assert.equal(lookupApplicable(t, { family: "unknown-family", siteId: "ALPHA", eventDate: "2032-06-14" }).status, "cannot_determine");
});

test("conflicts: two sources with different dates for the same role are shown, none is chosen, and the lookup refuses to answer", () => {
  const conflicting = doc("D09_other_register.pdf", "activation register", undefined, [fact("protocol", "v1.0", "ALPHA", "site_implemented", "2032-05-10", "D09")], { siteId: "ALPHA" });
  const t = buildTimeline([P1, P2, ALPHA, BETA, conflicting], { sites: ["ALPHA", "BETA"] });
  const f = t.findings.find((x) => x.kind === "conflict");
  assert.ok(f, "conflict finding");
  assert.equal(f.severity, "high");
  assert.ok(f.refs.length === 2 && f.detail.includes("None was chosen"));
  const row = t.rows.find((r) => r.version === "1.0" && r.siteId === "ALPHA");
  assert.equal(row.cells.site_implemented.state, "conflict");
  assert.equal(row.cells.site_implemented.value, undefined);
  assert.equal(ask(t, "ALPHA", "2032-06-14").status, "cannot_determine");
  // the same value stated by two sources is corroboration, not a conflict
  const same = doc("D10_copy.pdf", "activation register", undefined, [fact("protocol", "v1.0", "ALPHA", "site_implemented", "2032-04-26", "D10")], { siteId: "ALPHA" });
  const t2 = buildTimeline([P1, P2, ALPHA, BETA, same], { sites: ["ALPHA", "BETA"] });
  assert.ok(!t2.findings.some((x) => x.kind === "conflict"));
  assert.equal(t2.rows.find((r) => r.version === "1.0" && r.siteId === "ALPHA").cells.site_implemented.corroboratedBy, 1);
});

test("missing information is a finding with a question, not a blank filled in", () => {
  const t = tl();
  const miss = t.findings.filter((f) => f.kind === "missing");
  assert.ok(miss.some((f) => /protocol 2.0 \(BETA\) site_implemented/.test(f.subject) && f.severity === "high"));
  assert.ok(miss.every((f) => f.question.length > 10));
  assert.ok(!miss.some((f) => /protocol 1.0 \(ALPHA\)/.test(f.subject)), "nothing is missing for v1.0 at ALPHA");
  const noApproval = buildTimeline([doc("x.pdf", "protocol", "v3.0", [fact("protocol", "v3.0", undefined, "effective", "2032-07-01", "x")])]);
  assert.ok(noApproval.findings.some((f) => f.kind === "missing" && /approved/.test(f.subject)));
});

test("status clues are not evidence: FINAL / file-name dates / name-vs-content mismatches become findings", () => {
  const clue = doc("protocol_v2_FINAL.pdf", "protocol", "v2.0", [], { clues: [{ kind: "status_word", value: "FINAL", source: src("protocol_v2_FINAL.pdf", "name", "FINAL") }, { kind: "filename_date", value: "2032-06-01" }] });
  const t = buildTimeline([clue]);
  assert.ok(t.findings.some((f) => f.kind === "clue_only" && /not proof of approval/.test(f.detail)));
  assert.ok(t.findings.some((f) => f.kind === "clue_only" && /file name/.test(f.detail)));
  assert.equal(t.rows.length, 0, "clues never create role dates");
  const mismatch = doc("protocol_v1.0.pdf", "protocol", "v2.0", [], { clues: [{ kind: "filename_version", value: "v1.0" }] });
  assert.ok(buildTimeline([mismatch]).findings.some((f) => f.kind === "name_mismatch"));
});

test("order problems are flagged: site implementation before approval, effective before approval", () => {
  const bad = doc("D11.pdf", "protocol", "v4.0", [fact("protocol", "v4.0", undefined, "approved", "2032-08-10", "D11"), fact("protocol", "v4.0", undefined, "effective", "2032-08-01", "D11"), fact("protocol", "v4.0", "ALPHA", "site_implemented", "2032-07-30", "D11")]);
  const t = buildTimeline([bad], { sites: ["ALPHA"] });
  const order = t.findings.filter((f) => f.kind === "order");
  assert.ok(order.some((f) => /effective is earlier than approved/.test(f.detail)));
  assert.ok(order.some((f) => /Site implementation .* earlier than approved/.test(f.detail)));
});

test("unparseable dates are reported and never used; documents referenced but not provided are listed", () => {
  const odd = doc("D12.pdf", "protocol", "v1.0", [fact("protocol", "v1.0", undefined, "approved", "2032/03/01", "D12"), fact("protocol", "v0.9", undefined, "approved", "2032-01-01", "D12")]);
  const t = buildTimeline([odd]);
  assert.ok(t.findings.some((f) => f.kind === "unparseable"));
  assert.ok(t.findings.some((f) => f.kind === "unprovided_reference" && /0.9/.test(f.subject)));
  assert.equal(t.rows.find((r) => r.version === "1.0")?.cells.approved.state ?? "missing", "missing");
});

test("XLSX export: valid workbook, safe sheet names, text stays text, explicit formula only, date format, frozen header", async () => {
  assert.equal(safeSheetName("a/b:c*?[x]", new Set()), "a b c x");
  const used = new Set();
  assert.equal(safeSheetName("Timeline", used), "Timeline");
  assert.equal(safeSheetName("timeline", used), "timeline (2)");
  assert.ok(safeSheetName("x".repeat(60), new Set()).length <= 31);
  const bytes = await buildXlsx([{ name: "T", title: "제목", note: "n", columns: [{ header: "a" }, { header: "b" }], rows: [["=1+1", { value: "=2+2" }], [{ formula: "=1+2" }, new Date(Date.UTC(2032, 5, 14))], ["x".repeat(40000), null]] }]);
  assert.equal(String.fromCharCode(bytes[0], bytes[1]), "PK");
  const dir = mkdtempSync(join(tmpdir(), "xl-"));
  writeFileSync(join(dir, "o.xlsx"), bytes);
  const py = `import zipfile,re,sys\nz=zipfile.ZipFile(sys.argv[1]);s=z.read("xl/worksheets/sheet1.xml").decode();ss=z.read("xl/sharedStrings.xml").decode()\nprint(len(re.findall(r"<f>",s)), re.findall(r"<f>([^<]*)</f>",s), 'state="frozen"' in s, "=1+1" in ss, "=2+2" in ss, "truncated" in ss)\n`;
  writeFileSync(join(dir, "c.py"), py);
  const r = runPython([join(dir, "c.py"), join(dir, "o.xlsx")], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout.trim(), /^1 \['=1\+2'\] True True True True$/, r.stdout);
  await assert.rejects(() => buildXlsx([]), /1-20 sheets/);
});

// ------------------------------------------------------------------------------------------------ extraction boundary
import { cluesFromFileName, dateForms, echoFixture, validateExtraction } from "../src/utilities/timeline/extract.ts";
import { timelineSheets } from "../src/utilities/timeline/workbook.ts";
import { budgetOf, reserveRun, settleRun } from "../src/studio/ledger-core.ts";

const TEXT = "연구계획서 v2.0\n승인일: 2032년 5월 30일 (IRB 승인)\nProtocol v2.0 effective 2032-06-21 at all sites.\nFINAL";
test("extraction: a fact is accepted only with a quote that occurs in the source text AND contains the date", () => {
  const raw = { docType: "protocol", version: "v2.0", facts: [
    { family: "protocol", version: "v2.0", role: "approved", value: "2032-05-30", status: "confirmed", quote: "승인일: 2032년 5월 30일", location: "p.1" },
    { family: "protocol", version: "v2.0", role: "effective", value: "2032-06-21", status: "confirmed", quote: "effective 2032-06-21", location: "p.1" },
    { family: "protocol", version: "v2.0", role: "effective", value: "2032-07-01", status: "confirmed", quote: "effective 2032-07-01", location: "p.2" },        // quote not in the text
    { family: "protocol", version: "v2.0", role: "approved", value: "2032-05-31", status: "confirmed", quote: "승인일: 2032년 5월 30일" },               // quote lacks the date
    { family: "protocol", version: "v2.0", role: "signed", value: "2032-05-30", quote: "승인일: 2032년 5월 30일" },                                    // unknown role
    { family: "protocol", version: "v2.0", role: "created", value: "May 30", quote: "승인일: 2032년 5월 30일" },                                      // not ISO
    { family: "protocol", version: "v2.0", role: "approved", value: "2032-05-30" }                                                                    // no quote
  ] };
  const { doc, rejected } = validateExtraction("D06.pdf", raw, TEXT);
  assert.equal(doc.facts.length, 2);
  assert.deepEqual(doc.facts.map((f) => f.role), ["approved", "effective"]);
  assert.equal(rejected.length, 5);
  assert.ok(rejected.some((r) => /does not occur/.test(r.reason)) && rejected.some((r) => /does not contain the date/.test(r.reason)) && rejected.some((r) => /unknown date role/.test(r.reason)) && rejected.some((r) => /no supporting quote/.test(r.reason)));
  assert.ok(dateForms("2032-05-30").includes("2032년 5월 30일"));
});
test("extraction: 'confirmed' needs the quote itself to name the role; otherwise the fact is an interpretation", () => {
  const { doc } = validateExtraction("x.pdf", { docType: "protocol", facts: [{ family: "protocol", version: "v1.0", role: "approved", value: "2032-05-30", status: "confirmed", quote: "발행 2032-05-30" }] }, "발행 2032-05-30");
  assert.equal(doc.facts[0].status, "interpretation");
});
test("extraction: file-name signals are clues, never dates, versions or approvals", () => {
  const c = cluesFromFileName("D06_Protocol_v2.0_FINAL_20320530.pdf");
  assert.deepEqual(c.map((x) => x.kind).sort(), ["filename_date", "filename_version", "status_word"]);
  assert.equal(c.find((x) => x.kind === "filename_date").value, "2032-05-30");
  const { doc } = validateExtraction("D06_Protocol_v2.0_FINAL_20320530.pdf", { docType: "protocol", facts: [] }, "text");
  assert.equal(doc.facts.length, 0);
  assert.equal(doc.version, undefined);
});
test("workbook: all sheets exist, conflicts and gaps are visible in the cells, simulation is labelled", async () => {
  const conflicting = doc("D09.pdf", "activation register", undefined, [fact("protocol", "v1.0", "ALPHA", "site_implemented", "2032-05-10", "D09")], { siteId: "ALPHA" });
  const t = buildTimeline([P1, P2, ALPHA, BETA, conflicting], { sites: ["ALPHA", "BETA"] });
  const lookups = [lookupApplicable(t, { family: "protocol", siteId: "ALPHA", eventDate: "2032-06-14" }), lookupApplicable(t, { family: "protocol", siteId: "BETA", eventDate: "2032-06-25" })];
  const sheets = timelineSheets(t, lookups, { runId: "r1", simulated: true, generatedAt: "2032-06-30T00:00:00Z", locale: "ko" });
  assert.deepEqual(sheets.map((s) => s.name), ["개요", "타임라인", "적용 버전", "충돌·누락", "문서 목록", "근거"]);
  assert.match(sheets[0].note, /모의 실행/);
  const cells = JSON.stringify(sheets[1].rows);
  assert.ok(cells.includes("충돌: 2032-04-26 | 2032-05-10"), "the conflict shows both values");
  const en = timelineSheets(t, lookups, { runId: "r1", simulated: false, generatedAt: "x", locale: "en" });
  assert.equal(en[0].name, "Overview"); assert.ok(!/ECHO SIMULATION/.test(en[0].note));
  assert.equal((await buildXlsx(sheets)).length > 1000, true);
  assert.equal(echoFixture().length, 4);
  const sim = buildTimeline(echoFixture(), { sites: ["SIM-ALPHA", "SIM-BETA"] });
  assert.equal(lookupApplicable(sim, { family: "protocol", siteId: "SIM-ALPHA", eventDate: "2032-06-14" }).version, "1.0");
});

// ------------------------------------------------------------------------------------------------ ledger: utility and think roles
const LIMITS = { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.25 };
const newCase = () => ({ id: "case-x", title: "t", createdAt: 0, acks: [], files: [], runs: [], protectedCase: false });
test("ledger: a deterministic utility (fixedLimitUsd 0) still runs when paid budget is zero, exhausted or unreconciled", () => {
  const c = newCase();
  assert.equal(reserveRun(c, { runId: "u1", role: "utility", label: "document-timeline", fixedLimitUsd: 0 }, { perRunUsd: 0, perCaseUsd: 0, minStartUsd: 0.25 }, 1).ok, true);
  assert.equal(c.runs[0].reservedUsd, 0);
  assert.equal("fixedLimitUsd" in c.runs[0], false, "request-only fields are not persisted");
  const d = newCase();
  reserveRun(d, { runId: "w", role: "writer", label: "w" }, LIMITS, 1); settleRun(d, "w", { costUsd: null, started: true, outcome: "lost" });
  assert.equal(reserveRun(d, { runId: "x", role: "writer", label: "x" }, LIMITS, 2).ok, false, "paid work stays blocked");
  assert.equal(reserveRun(d, { runId: "u", role: "utility", label: "t", fixedLimitUsd: 0 }, LIMITS, 2).ok, true, "free work does not");
  assert.equal(reserveRun(d, { runId: "u", role: "utility", label: "t2", fixedLimitUsd: 0 }, LIMITS, 2).reason, "duplicate_run_id");
});
test("ledger: Think routing is capped per case ($0.03 per request, $0.10 cumulative) and counts toward the case budget", () => {
  const c = newCase();
  const ask = (n) => reserveRun(c, { runId: `t${n}`, role: "think", label: `req${n}`, fixedLimitUsd: 0.03, roleCapUsd: 0.1 }, LIMITS, n);
  assert.deepEqual([1, 2, 3].map((n) => ask(n).ok), [true, true, true]);
  const fourth = ask(4);
  assert.equal(fourth.ok, false); assert.equal(fourth.reason, "role_budget_exhausted");
  settleRun(c, "t1", { costUsd: 0.005, started: true, outcome: "done" });
  assert.equal(ask(5).ok, true, "unused reservation returns to the role cap after settlement at actual cost");
  assert.equal(budgetOf(c, 2).reservedUsd + budgetOf(c, 2).spentUsd <= 0.12 + 1e-9, true);
  const w = reserveRun(c, { runId: "w", role: "writer", label: "w" }, LIMITS, 9);
  assert.equal(w.ok, true); assert.ok(w.limitUsd <= 1 && w.limitUsd < 1 + 1e-9, "Think spending reduces what a Writer run may reserve");
});

import { hasThinkPrice, thinkCostUsd } from "../src/runtime/pricing.ts";
test("Think pricing: Workers AI prices are explicit; an unlisted model has no price and is refused", () => {
  assert.equal(hasThinkPrice("@cf/openai/gpt-oss-120b"), true);
  assert.equal(hasThinkPrice("@cf/meta/llama-unknown"), false);
  assert.ok(Math.abs(thinkCostUsd("@cf/openai/gpt-oss-120b", { inputTokens: 3000, outputTokens: 500 }) - 0.001425) < 1e-9);
  assert.ok(Math.abs(thinkCostUsd("@cf/openai/gpt-oss-20b", { inputTokens: 1_000_000, outputTokens: 1_000_000 }) - 0.5) < 1e-9);
  assert.equal(thinkCostUsd("@cf/unknown/model", { inputTokens: 1, outputTokens: 1 }), null);
  // a typical routing request (a few thousand input tokens, a few hundred output) is far below the $0.01-0.03 target
  assert.ok(thinkCostUsd("@cf/openai/gpt-oss-120b", { inputTokens: 12000, outputTokens: 1500 }) < 0.01);
});

test("note summaries: kept only in the note's language and without status words the note does not contain (owner, 2026-12-12)", async () => {
  const { faithfulSummary } = await import("../src/product/enrich.ts");
  assert.equal(faithfulSummary("한빛 약국 담당자 휴가, 다음 주 복귀", "한빛 약국 담당자가 휴가 중이며 다음 주 복귀"), true);
  assert.equal(faithfulSummary("한빛 약국 담당자 휴가, 다음 주 복귀", "Hanbit pharmacy contact on leave until next week"), false, "English summary of a Korean note");
  assert.equal(faithfulSummary("가온 IRB 서류 회신 대기", "가온 IRB 서류 회신 예정"), false, "adds 예정");
  assert.equal(faithfulSummary("가온 IRB 회신 다음 주 예정", "가온 IRB 회신이 다음 주 예정"), true, "예정 is in the note");
  assert.equal(faithfulSummary("Call the pharmacy about the freezer log", "Call the pharmacy about the freezer log"), true);
  assert.equal(faithfulSummary("Call the pharmacy about the freezer log", "Freezer log call completed"), false, "adds completed");
  assert.equal(faithfulSummary("Call the pharmacy about the freezer log", "약국에 냉동고 기록 문의"), false, "Korean summary of an English note");
  assert.equal(faithfulSummary("EDC query 3건 resolve 요청 (Hanbit)", "Hanbit EDC query 3건 resolve 요청"), true, "mixed CRA note keeps its Korean summary");
  assert.equal(faithfulSummary("EDC query 3건 resolve 요청 (Hanbit)", "Request to resolve 3 EDC queries at Hanbit"), false, "mixed note, summary without Korean");
});
