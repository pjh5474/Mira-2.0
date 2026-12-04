// Diagnostic (local only; no network, no deployment, no evaluation case): runs the REAL Studio client (src/studio/app.js.txt) in jsdom
// against a mocked API, drives the finding-decision UI, captures the outgoing /revise request bodies and resolves them with the server's
// own pure functions (validateFindings, resolveDecisions, selectionDocument), i.e. the bytes the server would stage as selected-findings.json.
// The only change to the client is an appended line exposing its in-memory selection state (SEL) for inspection.
// usage: node runs/s2-b/diag/instruction-harness.mts <path-to-jsdom-node_modules-parent>
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { validateFindings, resolveDecisions, selectionDocument } from "../../../src/studio/findings.ts";

const require = createRequire(process.argv[2].replace(/\/?$/, "/") + "package.json");
const { JSDOM } = require("jsdom");
const APP = readFileSync("src/studio/app.js.txt", "utf8") + "\n;window.__SEL = SEL;\n";
const INSTR = "Change only the Kits dispensed value in the Reconciliation table to 44. Do not modify any other cell, paragraph, conclusion, approval field or document element.";

// A synthetic technical fixture with the same shape as an uploaded-document review (not the S2-B findings or case).
const FINDINGS_RAW = { reviewedArtifacts: ["memo.docx"], reviewBasis: "source_verification",
  coverage: [{ artifact: "memo.docx", pagesTotal: 1, pagesInspected: [1] }],
  findings: [
    { id: "F-01", kind: "confirmed_defect", reviewPriority: "P1", category: "evidence_correction", severity: "blocker", confidence: "high", artifact: "memo.docx", location: "Table, row A",
      affectedLocations: [{ location: "Table, row A", correction: "Change 1 to 2" }, { location: "Table, total; Conclusion", noChange: "Holds once corrected" }],
      claim: "c", problem: "p", basis: "text", evidence: [{ file: "log.txt", location: "line 1", quote: "A: 2" }], recommendation: "r" },
    { id: "F-02", kind: "finalization_check", reviewPriority: "P1", category: "submission_blocker", severity: "major", confidence: "high", artifact: "memo.docx", location: "Approval",
      affectedLocations: [{ location: "Approved by", noChange: "placeholder" }], claim: "c", problem: "p", basis: "text", evidence: [{ file: "memo.docx", location: "p1", quote: "[Approver]" }], recommendation: "r" },
    { id: "F-03", kind: "verification_request", reviewPriority: "P2", category: "human_confirmation", severity: "minor", confidence: "medium", artifact: "memo.docx", location: "Conclusion",
      affectedLocations: [{ location: "Conclusion", noChange: "confirm" }], claim: "c", problem: "p", basis: "text", evidence: [{ file: "log.txt", location: "line 2", quote: "q" }], recommendation: "r" },
    { id: "F-04", kind: "editorial_suggestion", reviewPriority: "P3", category: "format_defect", severity: "minor", confidence: "high", artifact: "memo.docx", location: "Header",
      affectedLocations: [{ location: "Header row", correction: "fill" }, { location: "Abbrev", correction: "delete" }], claim: "c", problem: "p", basis: "render", evidence: [{ file: "memo.docx", location: "p1", observation: "o", page: 1 }], recommendation: "r" }],
  verifiedOk: [], notChecked: [] };
const RAW = JSON.stringify(FINDINGS_RAW);
const SHA = createHash("sha256").update(RAW).digest("hex");
const V = validateFindings(JSON.parse(RAW)) as any;
if (!V.ok) throw new Error("fixture invalid: " + V.errors);

type Out = { posts: any[]; staged: string[]; responses: string[] };
async function session(liveOtherRun: boolean, drive: (ui: UI) => Promise<void>) {
  const judge = { runId: "judge-diag", role: "judge", status: "collected", finished: true, outcome: "succeeded", simulated: true, elapsedMs: 1000,
    findings: V.findings, findingsStatus: "complete", findingsSha256: SHA, reviewInputs: { mode: "uploaded", targets: [{ name: "memo.docx", sha256: "x" }], sources: [{ name: "log.txt", sha256: "y", role: "reference" }] } };
  const other = { runId: "writer-live", role: "writer", status: "running", finished: false, simulated: true };
  const caseView = { id: "case-diag", title: "diag", files: [{ name: "memo.docx", role: "reference", size: 1, sha256: "x" }, { name: "log.txt", role: "reference", size: 1, sha256: "y" }],
    runs: liveOtherRun ? [judge, other] : [judge], budget: { perCaseUsd: 2, spentUsd: 0, reservedUsd: 0, remainingUsd: 2 } };
  const out: Out = { posts: [], staged: [], responses: [] };
  let gets = 0;
  const dom = new JSDOM(`<!doctype html><div id="app"></div>`, { url: "https://studio.test/", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window as any;
  w.sessionStorage.setItem("mira-studio-token", "t"); w.sessionStorage.setItem("mira-studio-case", "case-diag");
  const res = (status: number, data: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => data, blob: async () => new w.Blob([]) });
  w.fetch = async (url: string, init: any = {}) => {
    const path = url.replace(/^\/api\/studio/, ""), m = init.method || "GET";
    if (path === "/status") return res(200, { runtime: "claude", paidExecution: true, judgeEnabled: true, writerModel: "m", judgeModel: "m", budget: { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.25 }, toolProfile: "lean", maxTurns: 30 });
    if (path === "/cases/case-diag" && m === "GET") { gets++; return res(200, caseView); }
    if (path === "/cases/case-diag/revise" && m === "POST") {
      const body = JSON.parse(init.body); out.posts.push(body);
      const r = resolveDecisions(V.findings, body.decisions, ["memo.docx"]) as any;
      if (!r.ok) { out.responses.push(`${r.status} ${r.error}`); return res(r.status, { error: r.error }); }
      // like the server: the selection document is written before the paid-confirmation check
      out.staged.push(JSON.stringify(selectionDocument({ judgeRunId: "judge-diag", findingsSha256: SHA, mode: "uploaded", base: [{ name: "memo.docx", sha256: "x" }] }, r.value), null, 1));
      if (!body.confirmPaid) { out.responses.push("409 needsConfirmation"); return res(409, { needsConfirmation: true, model: "m", perRunLimitUsd: 1, remainingUsd: 2 }); }
      out.responses.push("200 started"); return res(200, { runId: "rev-diag" });
    }
    if (path === "/utilities") return res(200, { utilities: [] });
    return res(404, {});
  };
  w.eval(APP);
  const ui = new UI(w);
  await ui.until(() => ui.row("JF-01"));
  await drive(ui);
  await ui.tick(50);
  const gc = gets; w.close();
  return { ...out, refreshes: gc };
}

class UI {
  w: any;
  constructor(w: any) { this.w = w; }
  tick(ms = 0) { return new Promise((r) => setTimeout(r, ms)); }
  async until(f: () => unknown, ms = 3000) { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error("timeout"); await this.tick(10); } }
  row(id: string): any { return [...this.w.document.querySelectorAll("tr")].find((tr: any) => tr.cells?.[1]?.querySelector("b")?.textContent === id); }
  async decide(id: string, v: string) { const s = this.row(id).querySelector("select"); s.value = v; s.dispatchEvent(new this.w.Event("change", { bubbles: true })); await this.tick(); }
  async tick0(id: string, i: number) { const c = this.row(id).querySelectorAll("input[type=checkbox]")[i]; c.click(); await this.tick(); }
  async type(id: string, text: string, fireInput = true) {
    const t = this.row(id).querySelector("textarea"); t.focus();
    if (fireInput) for (const ch of text) { t.value += ch; t.dispatchEvent(new this.w.Event("input", { bubbles: true })); }
    else t.value = text;   // programmatic value change: no input event (e.g. an extension or autofill writing the field)
    await this.tick();
  }
  visible(id: string) { return this.row(id)?.querySelector("textarea")?.value ?? null; }
  state(id: string) { const s = (this.w.__SEL["judge-diag"] || { d: {} }).d[id]; return s ? { decision: s.decision, modify: [...s.modify], instruction: s.instruction } : null; }
  async submit() { const b = [...this.w.document.querySelectorAll("button")].find((x: any) => x.textContent === "선택한 항목으로 수정 요청"); b.click(); await this.tick(30); }
  async confirm() { const b = [...this.w.document.querySelectorAll("button")].find((x: any) => x.textContent === "확인하고 유료 실행"); if (!b) throw new Error("no confirm button"); b.click(); await this.tick(30); }
}

const snap: Record<string, unknown> = {};
const report = (name: string, r: any, extra: Record<string, unknown>) => {
  const last = r.posts.at(-1);
  const sent = last?.decisions.find((d: any) => d.id === "JF-01");
  const staged = r.staged.at(-1) ? JSON.parse(r.staged.at(-1)) : null;
  console.log(JSON.stringify({ scenario: name, ...extra, posts: r.posts.length, responses: r.responses,
    sentDecisions: last?.decisions, sentJF01Instruction: sent?.instruction ?? null,
    stagedJF01Instruction: staged?.approvedChanges?.find((c: any) => c.id === "JF-01")?.instruction ?? null,
    stagedBytesDistinct: new Set(r.staged).size, refreshes: r.refreshes }));
};
const base = async (ui: UI) => { await ui.decide("JF-01", "accepted"); await ui.tick0("JF-01", 0); await ui.type("JF-01", INSTR); };
const scenarios: [string, boolean, (ui: UI) => Promise<Record<string, unknown>>][] = [
  ["1 accept, tick location 0, type instruction, submit, confirm", false, async (ui) => { await base(ui); const v = ui.visible("JF-01"), s = ui.state("JF-01"); await ui.submit(); await ui.confirm(); return { visibleBeforeSubmit: v, clientState: s }; }],
  ["2 change the other findings' decisions after the instruction", false, async (ui) => { await base(ui); await ui.decide("JF-02", "accepted"); await ui.decide("JF-03", "accepted"); await ui.decide("JF-04", "rejected"); const v = ui.visible("JF-01"), s = ui.state("JF-01"); await ui.submit(); await ui.confirm(); return { visibleBeforeSubmit: v, clientState: s }; }],
  ["3 untick and retick location 0 after the instruction", false, async (ui) => { await base(ui); await ui.tick0("JF-01", 0); await ui.tick0("JF-01", 0); const v = ui.visible("JF-01"), s = ui.state("JF-01"); await ui.submit(); await ui.confirm(); return { visibleBeforeSubmit: v, clientState: s }; }],
  ["4 accepted -> deferred -> accepted, retick location 0 (instruction intentionally cleared)", false, async (ui) => { await base(ui); await ui.decide("JF-01", "deferred"); await ui.decide("JF-01", "accepted"); await ui.tick0("JF-01", 0); const v = ui.visible("JF-01"), s = ui.state("JF-01"); await ui.submit(); await ui.confirm(); return { visibleBeforeSubmit: v, clientState: s }; }],
  ["5a type and submit immediately (no blur, no wait)", false, async (ui) => { await ui.decide("JF-01", "accepted"); await ui.tick0("JF-01", 0); const t = ui.row("JF-01").querySelector("textarea"); for (const ch of INSTR) { t.value += ch; t.dispatchEvent(new ui.w.Event("input", { bubbles: true })); } const v = t.value, s = ui.state("JF-01"); await ui.submit(); await ui.confirm(); return { visibleBeforeSubmit: v, clientState: s }; }],
  ["5b type while the case view is re-rendered by polling (another run still live)", true, async (ui) => { await ui.decide("JF-01", "accepted"); await ui.tick0("JF-01", 0); for (const ch of INSTR) { const t = ui.row("JF-01").querySelector("textarea"); t.value += ch; t.dispatchEvent(new ui.w.Event("input", { bubbles: true })); await ui.tick(20); } await ui.tick(2700); const v = ui.visible("JF-01"), s = ui.state("JF-01"); await ui.submit(); await ui.confirm(); return { visibleBeforeSubmit: v, clientState: s }; }],
  ["6 valid modification without an instruction", false, async (ui) => { await ui.decide("JF-01", "accepted"); await ui.tick0("JF-01", 0); await ui.submit(); await ui.confirm(); return { visibleBeforeSubmit: ui.visible("JF-01"), clientState: ui.state("JF-01") }; }],
  ["7 instruction typed before ticking the location", false, async (ui) => { await ui.decide("JF-01", "accepted"); await ui.type("JF-01", INSTR); await ui.tick0("JF-01", 0); const v = ui.visible("JF-01"), s = ui.state("JF-01"); await ui.submit(); await ui.confirm(); return { visibleBeforeSubmit: v, clientState: s }; }],
  ["8 instruction typed on JF-01 but no location ticked on JF-01 (JF-04 location ticked so a modification exists)", false, async (ui) => { await ui.decide("JF-01", "accepted"); await ui.type("JF-01", INSTR); await ui.decide("JF-04", "accepted"); await ui.tick0("JF-04", 0); const v = ui.visible("JF-01"), s = ui.state("JF-01"); await ui.submit(); await ui.confirm(); return { visibleBeforeSubmit: v, clientState: s }; }],
  ["9 instruction typed into an accepted finding without locations (JF-03 textarea) while JF-01 location 0 is ticked", false, async (ui) => { await ui.decide("JF-01", "accepted"); await ui.tick0("JF-01", 0); await ui.decide("JF-03", "accepted"); await ui.type("JF-03", INSTR); const v = ui.visible("JF-03"), s = ui.state("JF-03"); await ui.submit(); await ui.confirm(); const st = ui.state("JF-01"); return { visibleJF03BeforeSubmit: v, clientStateJF03: s, clientStateJF01: st }; }],
  ["10 S2-B owner sequence: JF-01 accept+tick+instruction, JF-02/03 accept, JF-04 reject; submit, submit again, confirm", false, async (ui) => { await base(ui); await ui.decide("JF-02", "accepted"); await ui.decide("JF-03", "accepted"); await ui.decide("JF-04", "rejected"); const v = ui.visible("JF-01"); await ui.submit(); await ui.submit(); await ui.confirm(); return { visibleBeforeSubmit: v, clientState: ui.state("JF-01") }; }],
  ["11 [not a Studio interaction] value written programmatically without an input event", false, async (ui) => { await ui.decide("JF-01", "accepted"); await ui.tick0("JF-01", 0); await ui.type("JF-01", INSTR, false); const v = ui.visible("JF-01"), s = ui.state("JF-01"); await ui.submit(); await ui.confirm(); return { visibleBeforeSubmit: v, clientState: s }; }]
];
for (const [name, live, drive] of scenarios) {
  let extra: Record<string, unknown> = {};
  const r = await session(live, async (ui) => { extra = await drive(ui); });
  for (const k of Object.keys(extra)) if (typeof extra[k] === "string" && (extra[k] as string).length > 40) extra[k] = (extra[k] as string) === INSTR ? "<INSTR exact>" : `<${(extra[k] as string).length} chars>`;
  for (const k of Object.keys(extra)) { const s = extra[k] as any; if (s && typeof s === "object" && typeof s.instruction === "string") s.instruction = s.instruction === INSTR ? "<INSTR exact>" : s.instruction === "" ? "" : `<${s.instruction.length} chars>`; }
  report(name, r, extra);
}
process.exit(0);
