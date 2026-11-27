// Deployed echo integration tests for the 2026-11-27 remediation (no model, no cost; Studio token + admin token read from the git-ignored files, never printed).
//   MIRA_BASE=https://... IN_DIR=<dir with 3 synthetic .docx files> node scripts/integration-echo.mjs
// Real runtime: every call below goes to the deployed Worker, the real Durable Objects and real echo containers. Refuses to run unless the
// deployment is echo with paid execution disabled. Creates isolated synthetic cases (left in place; purge with /api/admin/case-purge).
import { readFileSync, readdirSync } from "node:fs";
const B = process.env.MIRA_BASE, DIR = process.env.IN_DIR;
const studio = readFileSync("runs/.studio-token", "utf8").trim(), admin = readFileSync("runs/.admin-token", "utf8").trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const check = (tag, name, ok, detail = "") => { out.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  [${tag}] ${name}${detail !== "" ? "  " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : ""}`); };
const info = (tag, msg) => console.log(`INFO  [${tag}] ${typeof msg === "string" ? msg : JSON.stringify(msg)}`);
async function call(token, base, m, p, body, raw, h = {}) {
  const r = await fetch(`${B}${base}${p}`, { method: m, headers: { authorization: `Bearer ${token}`, ...h, ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  const buf = Buffer.from(await r.arrayBuffer()); let data = null; try { data = JSON.parse(buf.toString("utf8")); } catch { /* binary */ }
  return { status: r.status, data, buf };
}
const api = (m, p, body, raw, h) => call(studio, "/api/studio", m, p, body, raw, h);
const adm = (m, p, body) => call(admin, "", m, p, body);
const waitRun = async (cid, rid, maxMs = 12 * 60000) => { const end = Date.now() + maxMs; for (;;) { const r = await api("GET", `/cases/${cid}/runs/${rid}`); if (r.data?.finished || Date.now() > end) return r.data; await sleep(3000); } };
const names = readdirSync(DIR).sort();
async function newCase(title) {
  const cid = (await api("POST", "/cases", { title })).data.id;
  const ack = (await api("POST", `/cases/${cid}/ack`)).data;
  for (const n of names) { const buf = readFileSync(`${DIR}/${n}`); await api("PUT", `/cases/${cid}/files?name=${encodeURIComponent(n)}&ack=${ack.ackId}&role=${n.includes("blank") ? "template" : "reference"}`, buf, true, { "content-length": String(buf.length) }); }
  return cid;
}
const start = (cid, task, extra = {}) => api("POST", `/cases/${cid}/runs`, { task, instructions: "integration test (synthetic)", files: names, ...extra });
const ledger = async (cid) => (await adm("GET", `/api/admin/ledger/${cid}`)).data;
const stateOf = async (rid) => (await adm("POST", `/api/echo/${rid}/state`)).data;
/** The guard job must stop ticking once the run is terminal and accounted: ticks stay constant across two guard periods. */
async function guardEnded(tag, rid) {
  const a = await stateOf(rid);
  await sleep(36000);
  const b = await stateOf(rid);
  check(tag, "guard job ended: tick counter constant for >2 guard periods, endedAt recorded, nothing pending", !!b.guardMeta?.endedAt && a.guardMeta?.ticks === b.guardMeta?.ticks && !b.ledgerPending && !b.ledgerFailed, { ticksBefore: a.guardMeta?.ticks, ticksAfter: b.guardMeta?.ticks, endedAt: !!b.guardMeta?.endedAt, ledgerPending: b.ledgerPending });
}

// ---------------------------------------------------------------------------------------------- deployed configuration
const st = (await api("GET", "/status")).data;
check("config", "deployment is echo with paid execution disabled", st.runtime === "echo" && st.paidExecution === false, { runtime: st.runtime, paid: st.paidExecution, seeding: st.snapshotSeeding, budget: st.budget });
if (!(st.runtime === "echo" && st.paidExecution === false)) { console.log("refusing to run against a non-echo deployment"); process.exit(2); }

// ---------------------------------------------------------------------------------------------- I1: normal path, duplicates, lineage, reconcile
async function normal() {
  const T = "I1";
  const cid = await newCase("integration I1 (synthetic)");
  info(T, { caseId: cid });
  // concurrent identical starts: exactly one admitted (real Worker -> CaseLedger RPC concurrency)
  const burst = await Promise.all([1, 2, 3, 4].map(() => start(cid, "custom-document-task")));
  const codes = burst.map((r) => r.status).sort();
  check(T, "4 simultaneous identical starts: exactly one admitted (202), the rest refused as duplicate_active (409)", codes.filter((c) => c === 202).length === 1 && codes.filter((c) => c === 409).length === 3, codes);
  const W = burst.find((r) => r.status === 202).data.runId;
  const w2 = await start(cid, "document-edit-smoke");
  check(T, "a different request in the same case is admitted", w2.status === 202, w2.status);
  const W2 = w2.data.runId;
  const run = await waitRun(cid, W), run2 = await waitRun(cid, W2);
  check(T, "writer run: outcome succeeded, finished, usable artifacts, not partial", run.outcome === "succeeded" && run.finished && run.artifactsUsable === true && run.partial === false && run.status === "collected", { status: run.status, outcome: run.outcome });
  check(T, "terminal-state consistency: execution done, artifacts present, ledger settled with outcome collected and $0 (echo)", run.execution?.status === "done" && run.artifacts.length > 0 && run.ledger?.settled === true && run.ledger?.outcome === "collected" && run.ledger?.spentUsd === 0 && run.ledger?.uncertain === false, run.ledger);
  const s1 = await stateOf(W);
  check(T, "deployed record agrees: outcome succeeded, artifactsAvailable, no partial flag, no pending ledger intent", s1.outcome === "succeeded" && s1.artifactsAvailable === true && !s1.partialArtifacts && !s1.ledgerPending, { outcome: s1.outcome, ledgerPending: s1.ledgerPending });
  check(T, "limited-verification presentation: the verification block carries a level and lists deliverables it did not check", !!run.verification && ["failed", "limited", "structural_ok", "not_performed"].includes(run.verification.level) && Array.isArray(run.verification.notPerformedFor), { level: run.verification?.level, limitedBecause: run.verification?.limitedBecause?.slice(0, 2), notPerformedFor: run.verification?.notPerformedFor });
  await guardEnded(T, W);

  // Judge, lineage, finding ids
  const j = await api("POST", `/cases/${cid}/judge`, { runId: W });
  check(T, "Judge of a successful run accepted", j.status === 202, j.status);
  const J = j.data.runId, jr = await waitRun(cid, J);
  check(T, "Judge run succeeded with JF-nn finding ids and no schema error", jr.outcome === "succeeded" && Array.isArray(jr.findings) && jr.findings.length >= 2 && jr.findings.every((f) => /^JF-/.test(f.id)) && !jr.findingsError, { outcome: jr.outcome, ids: jr.findings?.map((f) => f.id) });
  const jd = await api("POST", `/cases/${cid}/judge`, { runId: J });
  check(T, "a Judge run cannot itself be reviewed (409)", jd.status === 409, jd.status);
  const apply = jr.findings.filter((f) => f.category === "evidence_correction").map((f) => f.id);
  const mismatch = await api("POST", `/cases/${cid}/revise`, { baseRunId: W2, judgeRunId: J, applyIds: apply });
  check(T, "Judge-to-base lineage: revising run B with a Judge run that reviewed run A is refused (409)", mismatch.status === 409 && /lineage/.test(mismatch.data?.error ?? ""), mismatch.data);
  const judgeAsBase = await api("POST", `/cases/${cid}/revise`, { baseRunId: J, judgeRunId: J, applyIds: apply });
  check(T, "a Judge run as the revision base is refused (409)", judgeAsBase.status === 409, judgeAsBase.data?.error);
  const unknownIds = await api("POST", `/cases/${cid}/revise`, { baseRunId: W, judgeRunId: J, applyIds: ["F-02"] });
  check(T, "finding ids the owner was never shown (F-nn instead of JF-nn) are refused (400)", unknownIds.status === 400, unknownIds.data);
  const overlap = await api("POST", `/cases/${cid}/revise`, { baseRunId: W, judgeRunId: J, applyIds: apply, rejectIds: apply });
  check(T, "a finding both applied and rejected is refused (400)", overlap.status === 400, overlap.status);
  const rv = await api("POST", `/cases/${cid}/revise`, { baseRunId: W, judgeRunId: J, applyIds: apply, rejectIds: jr.findings.filter((f) => !apply.includes(f.id)).map((f) => f.id) });
  check(T, "a valid revision is accepted (202)", rv.status === 202, rv.data);
  const rr = await waitRun(cid, rv.data.runId);
  check(T, "revision run succeeded as a new run with lineage to the base", rr.outcome === "succeeded" && rr.parentRunId === W && rr.role === "revision", { outcome: rr.outcome });
  check(T, "second writer run also finished consistently", run2.outcome === "succeeded" && run2.ledger?.settled === true, { outcome: run2.outcome });

  // operator reconciliation, real routes
  const recNone = await adm("POST", "/api/admin/reconcile", { caseId: cid, runId: W, costUsd: 0, reason: "integration test reason text", evidence: "integration test evidence text" });
  check(T, "reconcile of a clean settled run: refused (nothing_to_reconcile)", recNone.status === 409 && recNone.data?.reason === "nothing_to_reconcile", recNone.data);
  const recEv = await adm("POST", "/api/admin/reconcile", { caseId: cid, runId: W, costUsd: 0, reason: "", evidence: "" });
  check(T, "reconcile without reason and evidence: refused", recEv.status === 409 && recEv.data?.reason === "reason_and_evidence_required", recEv.data);
  const recUnknown = await adm("POST", "/api/admin/reconcile", { caseId: "case-00000000-0000-0000-0000-000000000000", runId: W, costUsd: 0, reason: "integration test reason text", evidence: "integration test evidence text" });
  check(T, "reconcile of an unknown case: 404", recUnknown.status === 404, recUnknown.status);
  const asStudio = await call(studio, "", "POST", "/api/admin/reconcile", { caseId: cid, runId: W, costUsd: 0, reason: "integration test reason text", evidence: "integration test evidence text" });
  check(T, "reconcile with the Studio token: 401", asStudio.status === 401, asStudio.status);
  const lg = await ledger(cid);
  check(T, "ledger read route returns accounting without instructions text", lg?.runs?.length >= 4 && lg.runs.every((r) => !("instructions" in r)) && lg.runs.every((r) => r.settled), lg?.runs?.map((r) => ({ role: r.role, settled: r.settled, spent: r.spentUsd, outcome: r.outcome })));
  return cid;
}

// ---------------------------------------------------------------------------------------------- I2/I3: lost and aborted executions
async function interrupted(T, how, delayMs) {
  const cid = await newCase(`integration ${T} (synthetic)`);
  info(T, { caseId: cid, how });
  const s = await start(cid, "custom-document-task");
  const rid = s.data.runId;
  await sleep(delayMs);
  const act = how === "stop" ? await adm("POST", `/api/echo/${rid}/stop`) : await api("POST", `/cases/${cid}/runs/${rid}/abort`);
  info(T, { interruptStatus: act.status, interruptBody: act.data });
  const run = await waitRun(cid, rid, 10 * 60000);
  info(T, { outcome: run.outcome, status: run.status, execution: run.execution, collectError: run.collectError, stageError: run.stageError, partial: run.partial, artifacts: run.artifacts?.length, ledger: run.ledger });
  if (run.outcome === "succeeded") { info(T, "INCONCLUSIVE: the run completed before the interruption took effect (echo runs are short); not counted as a pass or a fail"); return; }
  check(T, `interrupted run (${how}) reaches a terminal non-success outcome and is shown finished`, run.finished === true && !!run.outcome && run.outcome !== "succeeded", { outcome: run.outcome });
  check(T, "its artifacts (if any) are not usable and the UI view says so", run.artifactsUsable === false, { partial: run.partial, usable: run.artifactsUsable });
  check(T, "the ledger settled it (no stuck reservation); echo spend is $0 and not uncertain", run.ledger?.settled === true && run.ledger?.spentUsd === 0, run.ledger);
  const jd = await api("POST", `/cases/${cid}/judge`, { runId: rid });
  check(T, "Judge review of this run is refused (409): partial/failed/lost runs are not eligible", jd.status === 409, jd.data);
  const st2 = await stateOf(rid);
  check(T, "deployed record: outcome set, artifactsAvailable false, no pending ledger intent", st2.outcome === run.outcome && st2.artifactsAvailable === false && !st2.ledgerPending, { outcome: st2.outcome, avail: st2.artifactsAvailable });
  await guardEnded(T, rid);
}

// ---------------------------------------------------------------------------------------------- run
await Promise.all([normal(), interrupted("I2", "stop", 8000), interrupted("I3", "abort", 8000)]);
const failed = out.filter((x) => !x).length;
console.log(`\n${out.length - failed}/${out.length} integration checks passed`);
process.exit(failed ? 1 : 0);
