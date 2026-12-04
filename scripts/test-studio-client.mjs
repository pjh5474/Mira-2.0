// Studio client regression tests for the owner-decision → revision approval boundary (S2 follow-up).
// The REAL Studio page script (src/studio/app.js.txt) runs in jsdom and talks to the REAL Studio API (handleStudio) and the REAL CaseLedger,
// executed under Node with the existing shim (fake Durable Object storage, fake R2, a stub DocumentAgent that records what would be started).
// Runtime is "claude" with paid execution on, so the paid-confirmation step is exercised; nothing calls a model and nothing leaves the process.
// Synthetic technical fixture only.
//   node --import ./scripts/shim/register.mjs scripts/test-studio-client.mjs
//   npm run test:studio-client
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { JSDOM } from "jsdom";

const api = await import("../src/studio/api.ts");
const { CaseLedger } = await import("../src/studio/case.ts");
// MIRA_STUDIO_APP=<file> runs the same tests against another page script (e.g. the pre-correction client, to show what they detect).
const APP = readFileSync(process.env.MIRA_STUDIO_APP || new URL("../src/studio/app.js.txt", import.meta.url), "utf8");
const sha = (s) => createHash("sha256").update(s).digest("hex");
const INSTR = "Change only the value in row A to 9. Do not modify any other cell or paragraph.";
const JID = "judge-00000000-0000-4000-8000-000000000001";

const FINDINGS = JSON.stringify({ reviewedArtifacts: ["memo.docx"], reviewBasis: "source_verification", findings: [
  { id: "F-01", kind: "confirmed_defect", reviewPriority: "P1", category: "evidence_correction", severity: "blocker", artifact: "memo.docx", problem: "row A differs from the log",
    elements: [{ element: "row A value", status: "missing", note: "the table shows 1; the log shows 2" }, { element: "row A label", status: "satisfied", note: "Table, row A" }],
    affectedLocations: [{ location: "Table, row A", correction: "Change 1 to 2" }, { location: "Table, total; Conclusion", noChange: "holds once corrected" }], evidence: [{ file: "log.txt", location: "line 1", quote: "A: 2" }] },
  { id: "F-02", kind: "finalization_check", reviewPriority: "P1", category: "submission_blocker", severity: "major", artifact: "memo.docx", problem: "unsigned",
    affectedLocations: [{ location: "Approved by", noChange: "placeholder" }], evidence: [] },
  { id: "F-03", kind: "verification_request", reviewPriority: "P2", category: "human_confirmation", severity: "minor", artifact: "memo.docx", problem: "not established",
    affectedLocations: [{ location: "Conclusion", noChange: "confirm" }], evidence: [] },
  { id: "F-04", kind: "editorial_suggestion", reviewPriority: "P3", category: "format_defect", severity: "minor", artifact: "memo.docx", problem: "layout",
    affectedLocations: [{ location: "Header row", correction: "fill it" }, { location: "Abbreviation line", correction: "delete it" }], evidence: [] }] });

async function fixture() {
  const objects = new Map([["fkey", new TextEncoder().encode(FINDINGS)]]);
  const started = [];
  const storage = () => { const m = new Map(); return { get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async (k) => m.delete(k), deleteAll: async () => m.clear(), list: async () => new Map(m) }; };
  const ledgers = new Map();
  const rec = (id) => ({ runId: id, status: "collected", artifactsAvailable: true, outcome: "succeeded", execution: { status: "done" }, role: id.startsWith("judge-") ? "judge" : "revision",
    artifacts: id.startsWith("judge-") ? [{ name: "findings.json", kind: "deliverable", r2Key: "fkey", size: FINDINGS.length, sha256: "f", verifiedInR2: true }] : [],
    usage: { live: null, sessionLog: null }, timings: { createdAt: 1, submittedAt: 2, collectedAt: 3 }, runtime: "claude" });
  const env = {
    MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true", ANTHROPIC_API_KEY: "stub", MIRA_MODEL: "claude-sonnet-5-5", MIRA_JUDGE_ENABLED: "true",
    MIRA_BUDGET_RUN_USD: "1.00", MIRA_BUDGET_TASK_USD: "2.00", MIRA_BUDGET_MIN_START_USD: "0.25",
    CaseLedger: { getByName: (id) => ledgers.get(id) ?? (ledgers.set(id, new CaseLedger({ storage: storage(), id: { name: id } }, { MIRA_FILES: { put: async () => {} } })), ledgers.get(id)) },
    DocumentAgent: { getByName: (id) => ({ status: async () => (id === JID || started.some((s) => s.runId === id) ? rec(id) : null), abort: async () => false,
      startStudio: async (runId, req, opts) => { started.push({ runId, req, opts }); return { status: "staging" }; } }) },
    MIRA_FILES: { get: async (k) => (objects.has(k) ? { text: async () => new TextDecoder().decode(objects.get(k)), arrayBuffer: async () => objects.get(k).slice().buffer } : null),
      put: async (k, v) => { objects.set(k, typeof v === "string" ? new TextEncoder().encode(v) : new Uint8Array(v)); }, head: async () => null }
  };
  const id = "case-00000000-0000-4000-8000-00000000c11e";
  const L = env.CaseLedger.getByName(id);
  await L.create(id, "client test");
  const ack = await L.ack();
  await L.addFile(ack.ackId, { name: "memo.docx", key: "km", size: 10, sha256: "sha-m", role: "reference" });
  await L.addFile(ack.ackId, { name: "log.txt", key: "kl", size: 5, sha256: "sha-l", role: "reference" });
  await L.reserve({ runId: JID, role: "judge", label: "review of upload", reviewInputs: { mode: "uploaded", targets: [{ name: "memo.docx", sha256: "sha-m" }], sources: [{ name: "log.txt", sha256: "sha-l", role: "reference" }], scope: "check" } },
    { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.25 });
  await L.settle(JID, { costUsd: 0.1, started: true, outcome: "collected" });
  const posts = [], judgePosts = [];
  const dom = new JSDOM(`<!doctype html><div id="app"></div>`, { url: "https://studio.test/", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  w.sessionStorage.setItem("mira-studio-token", "t"); w.sessionStorage.setItem("mira-studio-case", id);
  w.fetch = async (url, init = {}) => {
    const u = `https://x${url}`;
    if (init.method === "POST" && /\/revise$/.test(url)) posts.push(JSON.parse(init.body));
    if (init.method === "POST" && /\/judge$/.test(url)) judgePosts.push(JSON.parse(init.body));
    return api.handleStudio(new Request(u, { method: init.method || "GET", headers: { "content-type": "application/json" }, body: init.body }), env, new URL(u));
  };
  w.eval(APP + "\n;window.__SEL = SEL;\n");
  const page = new Page(w);
  await page.until(() => page.row("JF-01"));
  return { env, L, objects, started, posts, judgePosts, page, w, close: () => w.close() };
}

class Page {
  constructor(w) { this.w = w; }
  tick(ms = 0) { return new Promise((r) => setTimeout(r, ms)); }
  async until(f, ms = 4000) { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error("timeout waiting for the page"); await this.tick(10); } }
  row(id) { return [...this.w.document.querySelectorAll("tr")].find((tr) => tr.cells?.[1]?.querySelector("b")?.textContent === id); }
  async decide(id, v) { const s = this.row(id).querySelector("select"); s.value = v; s.dispatchEvent(new this.w.Event("change", { bubbles: true })); await this.tick(); }
  async location(id, i) { this.row(id).querySelectorAll("input[type=checkbox]")[i].click(); await this.tick(); }
  async type(id, text) { const t = this.row(id).querySelector("textarea"); t.focus(); t.value = ""; for (const ch of text) { t.value += ch; t.dispatchEvent(new this.w.Event("input", { bubbles: true })); } await this.tick(); }
  visible(id) { return this.row(id)?.querySelector("textarea")?.value ?? null; }
  button(text) { return [...this.w.document.querySelectorAll("button")].find((b) => b.textContent === text); }
  async submit() { this.button("선택한 항목으로 수정 요청").click(); await this.settle(); }
  async confirm() { this.button("확인하고 유료 실행").click(); await this.settle(); }
  async settle() { for (let i = 0; i < 40; i++) await this.tick(5); }
  dialogText() { const h = [...this.w.document.querySelectorAll("h3")].find((x) => x.textContent === "유료 실행 확인"); return h ? h.parentElement.textContent : null; }
  error() { return [...this.w.document.querySelectorAll("div.err")].map((d) => d.textContent).filter(Boolean).join(" | "); }
}

const results = [];
async function test(name, fn) {
  const f = await fixture();
  try { await fn(f); results.push(true); console.log(`PASS  ${name}`); }
  catch (e) { results.push(false); console.log(`FAIL  ${name}\n      ${e.message}`); }
  finally { f.close(); }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const eq = (a, b, msg) => assert(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
const stagedSelection = async (f) => {
  const entry = (await f.L.view()).runs.find((r) => r.role === "revision");
  const bytes = f.objects.get(entry.revisionInputs.decisions.key);
  return { entry, text: new TextDecoder().decode(bytes), digest: sha(bytes), recorded: entry.revisionInputs.decisions.sha256 };
};
const reservations = async (f) => (await f.L.view()).runs.filter((r) => r.role === "revision").length;

await test("1 accepted finding with a location and an instruction: summary, confirmation and the staged record carry the exact instruction", async (f) => {
  const p = f.page;
  await p.decide("JF-01", "accepted"); await p.location("JF-01", 0); await p.type("JF-01", INSTR);
  await p.submit();
  eq(f.posts[0].decisions, [{ id: "JF-01", decision: "accepted", modify: [0], instruction: INSTR }], "request body");
  const d = p.dialogText(); assert(d && d.includes(INSTR) && d.includes("#0 Table, row A"), "confirmation shows the exact instruction and location");
  eq(f.started.length, 0, "nothing started before confirmation"); eq(await reservations(f), 0, "no reservation before confirmation");
  await p.confirm();
  eq(f.started.length, 1, "one revision started");
  const s = await stagedSelection(f);
  eq(f.posts[1].confirmedAuthorizationSha256, s.digest, "the confirmed digest is the staged record's digest");
  eq(s.recorded, s.digest, "ledger records the staged digest");
  eq(JSON.parse(s.text).approvedChanges[0].instruction, INSTR, "staged instruction exact");
});

await test("2 changing other findings after entering the instruction keeps it", async (f) => {
  const p = f.page;
  await p.decide("JF-01", "accepted"); await p.location("JF-01", 0); await p.type("JF-01", INSTR);
  await p.decide("JF-02", "accepted"); await p.decide("JF-03", "accepted"); await p.decide("JF-04", "rejected");
  eq(p.visible("JF-01"), INSTR, "still visible");
  await p.submit(); await p.confirm();
  const sel = JSON.parse((await stagedSelection(f)).text);
  eq(sel.approvedChanges.map((c) => [c.id, c.instruction]), [["JF-01", INSTR]], "instruction staged");
  eq(sel.acceptedWithoutModification.map((a) => a.id).sort(), ["JF-02", "JF-03"], "accepted without modification");
  eq(sel.rejectedFindingIds, ["JF-04"], "rejected");
});

await test("3 accepted → deferred → accepted visibly clears the instruction (intentional); the summary says 'no instruction'", async (f) => {
  const p = f.page;
  await p.decide("JF-01", "accepted"); await p.location("JF-01", 0); await p.type("JF-01", INSTR);
  await p.decide("JF-01", "deferred");
  eq(p.visible("JF-01"), null, "no instruction field while deferred");
  await p.decide("JF-01", "accepted");
  eq(p.visible("JF-01"), "", "the field is visibly empty again");
  await p.location("JF-01", 0); await p.submit();
  eq(f.posts[0].decisions, [{ id: "JF-01", decision: "accepted", modify: [0] }], "no instruction sent");
  assert(p.dialogText().includes("소유자 지시 없음"), "summary states that no instruction was given");
});

await test("4 a visible instruction with no location selected on the same finding is refused visibly; nothing is reserved or started", async (f) => {
  const p = f.page;
  await p.decide("JF-01", "accepted"); await p.type("JF-01", INSTR);
  await p.decide("JF-04", "accepted"); await p.location("JF-04", 0);
  await p.submit();
  eq(f.posts[0].decisions.find((d) => d.id === "JF-01"), { id: "JF-01", decision: "accepted", instruction: INSTR }, "the instruction is sent, not dropped");
  assert(/오류: 400 .*instruction is accepted only together with an approved modification/.test(p.error()), `visible error, got "${p.error()}"`);
  eq(p.dialogText(), null, "no paid confirmation"); eq(f.started.length, 0, "nothing started"); eq(await reservations(f), 0, "no reservation");
});

await test("5 an instruction typed into a different accepted finding without a location is refused visibly", async (f) => {
  const p = f.page;
  await p.decide("JF-01", "accepted"); await p.location("JF-01", 0);
  await p.decide("JF-03", "accepted"); await p.type("JF-03", INSTR);
  await p.submit();
  eq(f.posts[0].decisions.find((d) => d.id === "JF-03"), { id: "JF-03", decision: "accepted", instruction: INSTR }, "the instruction is sent");
  assert(/오류: 400 .*JF-03.*instruction is accepted only together/.test(p.error()), `visible error naming JF-03, got "${p.error()}"`);
  eq(p.dialogText(), null, "no paid confirmation"); eq(f.started.length, 0, "nothing started");
});

await test("6 a valid modification without an instruction still works and is staged without one", async (f) => {
  const p = f.page;
  await p.decide("JF-01", "accepted"); await p.location("JF-01", 0);
  await p.submit(); await p.confirm();
  eq(f.started.length, 1, "started");
  const sel = JSON.parse((await stagedSelection(f)).text);
  eq(sel.approvedChanges[0].instruction, undefined, "no instruction staged");
  eq(sel.approvedChanges[0].approvedLocations.map((l) => l.index), [0], "location 0");
});

await test("7 the confirmation lists the effective approved locations, exact instructions, accepted-only, rejected, deferred and undecided findings", async (f) => {
  const p = f.page;
  await p.decide("JF-01", "accepted"); await p.location("JF-01", 0); await p.type("JF-01", INSTR);
  await p.decide("JF-02", "accepted"); await p.decide("JF-04", "deferred");
  await p.submit();
  const d = p.dialogText();
  for (const s of ["JF-01", "#0 Table, row A", INSTR, "수용(문서 수정 없음): JF-02", "보류: JF-04", "미결정: JF-03", "claude-sonnet-5-5", "$1.00"]) assert(d.includes(s), `dialog lacks "${s}"`);
  assert(!d.includes("#1 Table, total"), "an unapproved location is not listed as approved");
});

await test("8 a decision changed after the confirmation is shown cannot run under the stale confirmation; the fresh one runs", async (f) => {
  const p = f.page;
  await p.decide("JF-01", "accepted"); await p.location("JF-01", 0); await p.type("JF-01", INSTR);
  await p.submit();
  const first = f.posts[0];
  await p.type("JF-01", INSTR + " Also keep the header.");   // changed after the dialog appeared
  await p.confirm();
  eq(f.started.length, 0, "the stale confirmation started nothing"); eq(await reservations(f), 0, "no reservation");
  assert(p.dialogText().includes("결정이 바뀌었습니다") && p.dialogText().includes("Also keep the header."), "a fresh confirmation shows the stale notice and the new instruction");
  eq(f.posts[1].confirmedAuthorizationSha256 !== undefined, true, "the confirm carried the old digest");
  await p.confirm();
  eq(f.started.length, 1, "the fresh confirmation runs");
  const s = await stagedSelection(f);
  eq(JSON.parse(s.text).approvedChanges[0].instruction, INSTR + " Also keep the header.", "the staged record is the newly confirmed one");
  eq(f.posts[2].confirmedAuthorizationSha256, s.digest, "bound to the new digest");
  assert(first.decisions[0].instruction === INSTR, "first request had the original text");
});

await test("9 invalid requests are refused before any paid execution: no modification at all, and a confirm without a confirmed digest", async (f) => {
  const p = f.page;
  await p.decide("JF-01", "accepted"); await p.type("JF-01", INSTR);
  await p.submit();
  eq(f.posts.length, 0, "no request when nothing is approved"); assert(p.error().includes("수정을 승인한 위치가 없습니다"), "visible local message");
  // the API itself: confirmPaid without the confirmed digest gets a confirmation, never a run
  const u = "https://x/api/studio/cases/case-00000000-0000-4000-8000-00000000c11e/revise";
  const r = await api.handleStudio(new Request(u, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ judgeRunId: JID, findingsSha256: "f", decisions: [{ id: "JF-01", decision: "accepted", modify: [0] }], confirmPaid: true }) }), f.env, new URL(u));
  const body = await r.json();
  eq([r.status, body.needsConfirmation, body.stale, typeof body.authorization?.sha256], [409, true, true, "string"], "confirm without digest");
  eq(f.started.length, 0, "nothing started"); eq(await reservations(f), 0, "no reservation");
});

await test("10 the confirmed authorization, the ledger's recorded decisions digest and the staged bytes agree", async (f) => {
  const p = f.page;
  await p.decide("JF-01", "accepted"); await p.location("JF-01", 0); await p.type("JF-01", INSTR);
  await p.decide("JF-03", "accepted"); await p.decide("JF-04", "rejected");
  await p.submit();
  const shown = p.dialogText();
  await p.confirm();
  const s = await stagedSelection(f);
  const staged = f.started[0].req.inputs.find((i) => i.name === "selected-findings.json");
  eq([staged.expectedSha256, s.recorded, f.posts[1].confirmedAuthorizationSha256], [s.digest, s.digest, s.digest], "one digest everywhere");
  const sel = JSON.parse(s.text);
  for (const c of sel.approvedChanges) assert(shown.includes(c.id) && (!c.instruction || shown.includes(c.instruction)), "everything staged was shown");
  eq(s.entry.revisionInputs.approved, [{ id: "JF-01", locations: [0] }], "approved scope");
});

await test("11 elements: shown as the Judge's assessment and staged with the approved change as context only", async (f) => {
  const p = f.page;
  const cell = p.row("JF-01").cells[1].textContent;
  assert(cell.includes("요소별 판단") && cell.includes("누락") && cell.includes("row A value") && cell.includes("충족"), "elements shown under the finding");
  await p.decide("JF-01", "accepted"); await p.location("JF-01", 0); await p.type("JF-01", INSTR);
  await p.submit(); await p.confirm();
  const sel = JSON.parse((await stagedSelection(f)).text);
  eq(sel.approvedChanges[0].elements.map((e) => e.status), ["missing", "satisfied"], "elements not stripped on the way to the reviser");
  assert(sel.rules.some((r) => /context only: they neither authorize a change nor withhold an approved one/.test(r)), "context-only rule staged");
  eq(sel.approvedChanges[0].approvedLocations.map((l) => l.index), [0], "authorization unchanged");
});

await test("12 task roles: chosen per selected source before the review; a change after the paid confirmation withdraws it; the confirmed request is the one shown", async (f) => {
  const p = f.page, d = f.w.document;
  const form = [...d.querySelectorAll("table")].find((t) => t.textContent.includes("검토할 문서") && t.textContent.includes("이번 검토에서의 역할"));
  assert(form, "the review form has a task-role column");
  const rowOf = (name) => [...form.querySelectorAll("tr")].find((tr) => tr.textContent.includes(name));
  const [tMemo] = rowOf("memo.docx").querySelectorAll("input"); const [, sLog] = rowOf("log.txt").querySelectorAll("input"); const role = rowOf("log.txt").querySelector("select");
  assert(role.disabled, "no role before the source is selected");
  tMemo.click(); sLog.click(); await p.tick();
  assert(!role.disabled, "role enabled for a selected source");
  role.value = "requirement"; role.dispatchEvent(new f.w.Event("change", { bubbles: true }));
  p.button("검토 시작").click(); await p.settle();
  eq(f.judgePosts[0].taskRoles, { "log.txt": "requirement" }, "request carries the role");
  assert(p.dialogText() && d.body.textContent.includes("log.txt → 요구사항"), "confirmation shows the roles");
  role.value = "evidence"; role.dispatchEvent(new f.w.Event("change", { bubbles: true })); await p.tick();
  assert(!p.dialogText(), "changing a role after the confirmation was shown withdraws it");
  p.button("검토 시작").click(); await p.settle();
  role.value = "requirement"; // a later edit without a change event must not leak into the confirmed request
  p.button("확인하고 유료 실행").click(); await p.settle();
  eq(f.judgePosts.at(-1), { ...f.judgePosts.at(-2), confirmPaid: true }, "the confirm resends exactly the request that was shown");
  eq(f.judgePosts.at(-1).taskRoles, { "log.txt": "evidence" }, "confirmed role");
  const entry = (await f.L.view()).runs.find((r) => r.role === "judge" && r.runId !== JID);
  eq(entry.reviewInputs.sources.map((x) => [x.name, x.role, x.taskRole]), [["log.txt", "reference", "evidence"]], "recorded with the run");
  eq((await f.L.view()).files.map((x) => x.role), ["reference", "reference"], "stored file roles unchanged");
  assert(f.started.at(-1).req.inputs.find((i) => i.name === "log.txt").role.startsWith("evidence for this review"), "staged with the task-role label");
});

await test("13 readiness F3: the findings panel, the revision section and the paid confirmation name the originating review, its kind and the exact base version; finding ids are review-qualified", async (f) => {
  const p = f.page, d = f.w.document;
  const panel = d.body.textContent;
  assert(panel.includes("최초 검토 (업로드 문서)") && panel.includes(JID), "the findings panel names the review kind and run");
  assert(panel.includes("수정 요청 시 대상: memo.docx · sha256 sha-m") && panel.includes("업로드한 원본 (케이스 파일)"), "the revision section names the version it would change");
  await p.decide("JF-01", "accepted"); await p.location("JF-01", 0);
  await p.submit();
  const dlg = p.dialogText();
  assert(dlg.includes("이 수정의 출처와 대상"), "binding block shown in the paid confirmation");
  assert(dlg.includes(`결정을 가져온 검토: ${JID} · 최초 검토 (업로드 문서)`), "originating review and kind");
  assert(dlg.includes("수정할 문서 버전: memo.docx · sha256 sha-m") && dlg.includes("업로드한 원본 (케이스 파일)"), "base version by digest and origin");
  assert(dlg.includes(`${JID}#JF-01`), "the approved finding is qualified by its review");
  await p.confirm();
  const s = await stagedSelection(f);
  eq(JSON.parse(s.text).binding.judgeRunId, JID, "the staged binding is the same review");
  eq(f.posts[1].confirmedAuthorizationSha256, s.digest, "confirmation integrity unchanged");
});

const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} client approval-boundary tests passed`);
process.exit(failed ? 1 : 0);
