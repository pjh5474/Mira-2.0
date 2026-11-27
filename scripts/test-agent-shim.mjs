// Scenario tests that execute the REAL DocumentAgent, CaseLedger and Studio API code of ANY git revision under Node, against stubs
// (fake Durable Object storage, fake harness, fake R2; see scripts/shim/). No Cloudflare, no container, no model, no cost.
//   baseline (reproduces the review's findings on f6cad10):
//     git archive f6cad10 src skills | tar -x -C <dir> ; MIRA_SRC_ROOT=<dir> VARIANT=baseline node --import ./scripts/shim/register.mjs --experimental-transform-types scripts/test-agent-shim.mjs
//   fixed (current tree):
//     VARIANT=fixed node --import ./scripts/shim/register.mjs --experimental-transform-types scripts/test-agent-shim.mjs
// Each scenario states what the BASELINE is expected to do (the defect) and what the FIXED tree must do. A mismatch exits non-zero.
// This is NOT a Cloudflare runtime test: container behaviour, the real harness, R2 and routing need a deployed echo run.
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.env.MIRA_SRC_ROOT || process.cwd();
const VARIANT = process.env.VARIANT === "baseline" ? "baseline" : "fixed";
const imp = (p) => import(pathToFileURL(join(ROOT, p)).href);
const { DocumentAgent } = await imp("src/agents/document-agent.ts");
const { CaseLedger } = await imp("src/studio/case.ts");
const api = await imp("src/studio/api.ts");
const { CALLS } = await import(new URL("./shim/stub-container.mjs", import.meta.url).href);
const { JOBS } = await import(new URL("./shim/stub-lifecycle.mjs", import.meta.url).href);

const rows = [];
const round = (n) => Math.round(n * 10000) / 10000;
async function scenario(name, expected, fn) {
  CALLS.length = 0; JOBS.length = 0; globalThis.__harness = {};
  let observed;
  try { observed = await fn(); } catch (e) { observed = { crashed: String(e?.message ?? e).slice(0, 120) }; }
  const want = expected[VARIANT];
  const ok = JSON.stringify(observed) === JSON.stringify(want);
  rows.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}  [${VARIANT}] ${name}\n        observed ${JSON.stringify(observed)}${ok ? "" : `\n        expected ${JSON.stringify(want)}`}`);
}

const store = () => {
  const m = new Map();
  return { m, api: { get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async (k) => m.delete(k), deleteAll: async () => m.clear() } };
};
const settleLog = [];
const fakeLedgerStub = (fail = false) => ({ settle: async (...a) => { if (fail) throw new Error("ledger unavailable"); settleLog.push(a); return { applied: "first" }; } });
function makeAgent(envOver = {}, name = "run-1") {
  const s = store(), bg = [];
  const ctx = { id: { name }, storage: s.api, waitUntil: (p) => bg.push(Promise.resolve(p).catch(() => undefined)), container: { running: false }, exports: { ContainerEgress: {} } };
  const stub = { current: fakeLedgerStub() };
  const env = { MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true", ANTHROPIC_API_KEY: "stub", MIRA_MODEL: "claude-sonnet-5-5", MIRA_RUN_DEADLINE_MIN: "30",
    MIRA_FILES: { get: async () => ({ arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }), put: async () => {}, head: async () => null, list: async () => ({ objects: [], truncated: false }) },
    CaseLedger: { getByName: () => stub.current }, ...envOver };
  return { agent: new DocumentAgent(ctx, env), s, bg, stub, ctx };
}
const REQ = { task: "document-edit-smoke", instructions: "i", inputs: [{ name: "a.docx", key: "k" }] };
const claudeRec = (over = {}) => ({ runId: "run-1", task: "x", runtime: "claude", model: "claude-sonnet-5-5", status: "settled", execution: { status: "unanswered" }, artifactsAvailable: false, draftQuality: "not_assessed", submissionReadiness: "not_assessed", inputs: [], artifacts: [], usage: { live: null, sessionLog: null }, toolCalls: 0, timings: { createdAt: 1, submittedAt: 2, stagedAt: 3, harnessSubmitAt: 2 }, judge: null, caseId: "case-x", limitUsd: 1, ...over });

// ---- finding 2: administrative paid execution
await scenario("F2 admin start of a paid run without a case budget reservation", {
  baseline: { status: "staging", submitted: true, limitUsd: null },   // defect: a paid run starts with no limit and no ledger
  fixed: { status: "refused", submitted: false, limitUsd: null }
}, async () => {
  const { agent, bg } = makeAgent();
  const rec = await agent.start("run-1", REQ, {});
  await Promise.allSettled(bg);
  return { status: rec.status, submitted: CALLS.some((c) => c[0] === "submit"), limitUsd: rec.limitUsd ?? null };
});

// ---- finding 1: guard never ends after container loss
await scenario("F1 guard job after a lost-container run (legacy record shape)", {
  baseline: { reschedules: true },   // defect: the alarm re-arms every 15 s forever
  fixed: { reschedules: false }
}, async () => {
  const { agent, s } = makeAgent();
  await s.api.put("run", claudeRec({ status: "settled", collectError: "container stopped before artifacts were collected", restoration: "unknown" }));
  const r = await agent.guard.onJob({});
  return { reschedules: !!r };
});
if (VARIANT === "fixed") {
  await scenario("F1 guard ends for every explicit terminal outcome", { fixed: { reschedules: [false, false, false, false, false, false, false] } }, async () => {
    const out = [];
    for (const outcome of ["lost", "not_started", "failed", "aborted", "deadline", "partial", "succeeded"]) {
      const { agent, s } = makeAgent();
      await s.api.put("run", claudeRec({ outcome, status: outcome === "succeeded" ? "collected" : "settled" }));
      out.push(!!(await agent.guard.onJob({})));
    }
    return { reschedules: out };
  });
  await scenario("F1/F3 a terminal run with an undelivered ledger settlement is retried, then the guard ends", { fixed: { first: true, pendingAfterFail: true, second: false, pendingAfterOk: false, settled: 1 } }, async () => {
    const { agent, s, stub } = makeAgent();
    await s.api.put("run", claudeRec({ outcome: "lost", status: "settled" }));
    await s.api.put("ledger:pending", { label: "container_lost", costUsd: null, started: true, uncertain: true, attempts: 0 });
    settleLog.length = 0;
    stub.current = fakeLedgerStub(true);
    const first = !!(await agent.guard.onJob({}));
    const pendingAfterFail = !!(await s.api.get("ledger:pending"));
    stub.current = fakeLedgerStub(false);
    const second = !!(await agent.guard.onJob({}));
    return { first, pendingAfterFail, second, pendingAfterOk: !!(await s.api.get("ledger:pending")), settled: settleLog.length };
  });
}

// ---- finding 3 (agent side): the start fails after the prompt was submitted
await scenario("F3 start fails after submission (harness.submit throws): record and accounting", {
  baseline: { threw: true, status: "staging", outcome: null, settleCalls: 0 },   // defect: stays 'staging', nothing accounted
  fixed: { threw: true, status: "failed", outcome: "failed", settleCalls: 1, settle: { costUsd: null, started: true, uncertain: true } }
}, async () => {
  const { agent, s, bg } = makeAgent();
  globalThis.__harness = { submitThrows: "boom" };
  settleLog.length = 0;
  let threw = false;
  try { await agent.startStudio("run-1", REQ, { caseId: "case-x", limitUsd: 1 }); } catch { threw = true; }
  await Promise.allSettled(bg);
  const rec = await s.api.get("run");
  const out = { threw, status: rec?.status, outcome: rec?.outcome ?? null, settleCalls: settleLog.length };
  if (VARIANT === "fixed") out.settle = { costUsd: settleLog[0]?.[1].costUsd, started: settleLog[0]?.[1].started, uncertain: settleLog[0]?.[1].uncertain };
  return out;
});

// ---- finding 8 (fixed only; the baseline has no deadline code at all)
if (VARIANT === "fixed") {
  await scenario("F8 deadline: a run past the wall-clock limit is aborted by the guard job (no browser polling)", { fixed: { aborted: true, abortReason: "deadline_exceeded", hasRequestTime: true, reschedules: true } }, async () => {
    const { agent, s } = makeAgent();
    await s.api.put("run", claudeRec({ status: "running", execution: { status: "pending" }, timings: { createdAt: 1, submittedAt: 2, stagedAt: Date.now() - 31 * 60_000, harnessSubmitAt: 2 } }));
    const r = await agent.guard.onJob({});
    const g = await s.api.get("guard");
    return { aborted: CALLS.some((c) => c[0] === "abort"), abortReason: g?.abortReason, hasRequestTime: !!g?.abortRequestedAt, reschedules: !!r };
  });
  await scenario("F8 escalation: abort requested long ago, still not terminal -> container stop (once)", { fixed: { stops: 1, forcedStopRecorded: true, stopsAfterSecond: 1 } }, async () => {
    const { agent, s } = makeAgent();
    await s.api.put("run", claudeRec({ status: "running", execution: { status: "pending" }, timings: { createdAt: 1, submittedAt: 2, stagedAt: Date.now() - 3_600_000, harnessSubmitAt: 2 } }));
    await s.api.put("guard", { lastCostUsd: null, lastAt: null, abortReason: "deadline_exceeded", abortRequestedAt: Date.now() - 6 * 60_000 });
    await agent.guard.onJob({});
    const stops = CALLS.filter((c) => c[0] === "stop").length;
    const g = await s.api.get("guard");
    await agent.guard.onJob({});
    return { stops, forcedStopRecorded: !!g?.forcedStopAt, stopsAfterSecond: CALLS.filter((c) => c[0] === "stop").length };
  });
}

// ---- Studio API with the REAL CaseLedger: finding 3 (API side), finding 5, zero budget
function studioEnv(over = {}) {
  const ledgers = new Map(), agents = new Map();
  const mk = (id) => {
    const s = store();
    return new CaseLedger({ storage: s.api, id: { name: id } }, { MIRA_FILES: { put: async () => {} } });
  };
  const env = {
    MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_BUDGET_RUN_USD: "1.00", MIRA_BUDGET_TASK_USD: "2.00", MIRA_BUDGET_MIN_START_USD: "0.25",
    CaseLedger: { getByName: (id) => (ledgers.has(id) ? ledgers.get(id) : (ledgers.set(id, mk(id)), ledgers.get(id))) },
    DocumentAgent: { getByName: (id) => agents.get(id) ?? { startStudio: async () => ({ status: "staging" }), status: async () => null, abort: async () => false } },
    MIRA_FILES: { get: async (k) => (env.__objects?.[k] ? { text: async () => env.__objects[k], arrayBuffer: async () => new TextEncoder().encode(env.__objects[k]).buffer } : null), put: async (k, v) => { (env.__puts ??= []).push(k); }, head: async () => null, list: async () => ({ objects: [] }) },
    __agents: agents, ...over
  };
  return env;
}
const call = (env, method, path, body) => api.handleStudio(new Request(`https://x${path}`, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env, new URL(`https://x${path}`));
async function newCase(env) {
  const id = `case-${crypto.randomUUID()}`;
  const L = env.CaseLedger.getByName(id);
  await L.create(id, "t");
  const ack = await L.ack();
  await L.addFile(ack.ackId, { name: "a.docx", key: "k", size: 1, sha256: "0", role: "reference" });
  return { id, L };
}

await scenario("F3 Studio start where the DO accepted the run but the request failed afterwards: the reservation", {
  baseline: { http: 500, reserved: 0, spent: 0, settledRun: true, lateSettleRecorded: false },   // defect: released at $0, late spend lost
  fixed: { http: 500, reserved: 1, spent: 0, settledRun: false, lateSettleRecorded: true }
}, async () => {
  const env = studioEnv();
  const { id, L } = await newCase(env);
  env.__agents.set("*", null);
  const real = env.DocumentAgent.getByName;
  env.DocumentAgent.getByName = (rid) => ({ startStudio: async () => { throw new Error("rpc lost after accept"); }, status: async () => ({ status: "running", runId: rid }), abort: async () => false });
  const r = await call(env, "POST", `/api/studio/cases/${id}/runs`, { task: "protocol-deviation-report", instructions: "x", files: ["a.docx"] });
  const v = await L.view();
  const run = v.runs[0];
  const runId = run.runId;
  try { await L.settle(runId, { costUsd: 0.2, started: true, outcome: "collected" }); } catch { /* none */ }
  const after = (await L.view()).runs[0];
  return { http: r.status, reserved: run.settled ? 0 : run.reservedUsd, spent: round(run.spentUsd ?? 0), settledRun: run.settled, lateSettleRecorded: round(after.spentUsd ?? 0) === 0.2 };
});
if (VARIANT === "fixed") await scenario("F3 Studio start where the run cannot be read at all: the reservation is kept and flagged uncertain", { fixed: { http: 500, reserved: 1, uncertain: true, blocksNextStart: true } }, async () => {
  const env = studioEnv();
  const { id, L } = await newCase(env);
  env.DocumentAgent.getByName = () => ({ startStudio: async () => { throw new Error("lost"); }, status: async () => { throw new Error("unreachable"); }, abort: async () => false });
  const r = await call(env, "POST", `/api/studio/cases/${id}/runs`, { task: "protocol-deviation-report", instructions: "x", files: ["a.docx"] });
  const v = await L.view();
  const second = await L.reserve({ runId: "other", role: "writer", label: "other" }, { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.25 });
  return { http: r.status, reserved: v.runs[0].reservedUsd, uncertain: !!v.runs[0].uncertain, blocksNextStart: !second.ok };
});

// finding 5: revision lineage / duplicate finding ids / partial base
function reviseEnv(findingsText, { baseOutcome = "succeeded", judgeParent = "W" } = {}) {
  const env = studioEnv({ MIRA_JUDGE_ENABLED: "true" });
  env.__objects = { fkey: findingsText };
  const rec = (id, extra = {}) => ({ runId: id, status: "collected", artifactsAvailable: true, outcome: "succeeded", execution: { status: "done" }, artifacts: [{ name: "pd.docx", kind: "deliverable", r2Key: "pdkey", size: 10, sha256: "a", signatureOk: true, verifiedInR2: true }, { name: "findings.json", kind: "deliverable", r2Key: "fkey", size: findingsText.length, sha256: "b", signatureOk: null, verifiedInR2: true }], usage: { live: null, sessionLog: null }, timings: { createdAt: 1, collectedAt: 2 }, runtime: "echo", ...extra });
  env.DocumentAgent.getByName = (id) => ({ status: async () => rec(id, id === "W" ? { outcome: baseOutcome } : {}), startStudio: async () => ({ status: "staging" }), abort: async () => false });
  return { env, judgeParent };
}
async function reviseCase(env, judgeParent) {
  const { id, L } = await newCase(env);
  const lim = { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.25 };
  await L.reserve({ runId: "W", role: "writer", label: "w", task: "protocol-deviation-report", instructions: "i", inputNames: ["a.docx"] }, lim);
  await L.settle("W", { costUsd: 0.1, started: true, outcome: "collected" });
  await L.reserve({ runId: "W2", role: "writer", label: "w2" }, lim); await L.settle("W2", { costUsd: 0.1, started: true, outcome: "collected" });
  await L.reserve({ runId: "J", role: "judge", label: "j", parentRunId: judgeParent }, lim); await L.settle("J", { costUsd: 0.1, started: true, outcome: "collected" });
  return id;
}
const F = (id) => ({ id, category: "format_defect", severity: "minor", confidence: "high", problem: "p", evidence: [] });
// the Studio's run-id check accepts only uuid-shaped ids, so use real-looking ones
await scenario("F5 revision with a Judge run that reviewed a DIFFERENT base run", { baseline: { http: 202 }, fixed: { http: 409 } }, async () => {
  const { env } = reviseEnv(JSON.stringify({ findings: [F("F-03")] }));
  const id = await reviseCase(env, "W2");   // J reviewed W2, not W
  const r = await call(env, "POST", `/api/studio/cases/${id}/revise`, { baseRunId: "W", judgeRunId: "J", applyIds: ["F-03", "JF-03"], rejectIds: [] });
  return { http: r.status };
});
await scenario("F5 revision from a findings.json with duplicate finding ids", { baseline: { http: 202 }, fixed: { http: 409 } }, async () => {
  const { env } = reviseEnv(JSON.stringify({ findings: [F("F-03"), F("F-03")] }));
  const id = await reviseCase(env, "W");
  const r = await call(env, "POST", `/api/studio/cases/${id}/revise`, { baseRunId: "W", judgeRunId: "J", applyIds: ["F-03", "JF-03"], rejectIds: [] });
  return { http: r.status };
});
await scenario("F5 revision from a findings.json with an invalid category", { baseline: { http: 202 }, fixed: { http: 409 } }, async () => {
  const { env } = reviseEnv(JSON.stringify({ findings: [{ ...F("F-03"), category: "made_up" }] }));
  const id = await reviseCase(env, "W");
  const r = await call(env, "POST", `/api/studio/cases/${id}/revise`, { baseRunId: "W", judgeRunId: "J", applyIds: ["F-03", "JF-03"], rejectIds: [] });
  return { http: r.status };
});
if (VARIANT === "fixed") {
  await scenario("F5 a valid lineage is accepted and Judge ids are JF-nn; unknown ids are rejected", { fixed: { ok: 202, unknownIds: 400 } }, async () => {
    const { env } = reviseEnv(JSON.stringify({ findings: [F("F-03"), F("F-04")] }));
    const id = await reviseCase(env, "W");
    const ok = await call(env, "POST", `/api/studio/cases/${id}/revise`, { baseRunId: "W", judgeRunId: "J", applyIds: ["JF-03", "JF-04"], rejectIds: [] });
    const env2 = reviseEnv(JSON.stringify({ findings: [F("F-03")] })).env;
    const id2 = await reviseCase(env2, "W");
    const bad = await call(env2, "POST", `/api/studio/cases/${id2}/revise`, { baseRunId: "W", judgeRunId: "J", applyIds: ["F-03"], rejectIds: [] });
    return { ok: ok.status, unknownIds: bad.status };
  });
  await scenario("F4 a base run that ended aborted (artifacts collected) is refused for Judge and Revision", { fixed: { revise: 409, judge: 409 } }, async () => {
    const { env } = reviseEnv(JSON.stringify({ findings: [F("F-03")] }), { baseOutcome: "aborted" });
    const id = await reviseCase(env, "W");
    const rv = await call(env, "POST", `/api/studio/cases/${id}/revise`, { baseRunId: "W", judgeRunId: "J", applyIds: ["JF-03"], rejectIds: [] });
    const jd = await call(env, "POST", `/api/studio/cases/${id}/judge`, { runId: "W" });
    return { revise: rv.status, judge: jd.status };
  });
}

// zero budget
await scenario("zero budget: MIRA_BUDGET_TASK_USD=0 / MIRA_BUDGET_RUN_USD=0", {
  baseline: { caseLimit: 2, runLimit: 1, start: 202 },   // defect: falls back to the positive defaults
  fixed: { caseLimit: 0, runLimit: 0, start: 403 }
}, async () => {
  const env = studioEnv({ MIRA_BUDGET_TASK_USD: "0", MIRA_BUDGET_RUN_USD: "0" });
  const lim = api.limitsOf(env);
  const { id } = await newCase(env);
  const r = await call(env, "POST", `/api/studio/cases/${id}/runs`, { task: "protocol-deviation-report", instructions: "x", files: ["a.docx"] });
  return { caseLimit: lim.perCaseUsd, runLimit: lim.perRunUsd, start: r.status };
});

// ---- finding 7: reconciliation at the ledger
await scenario("F7 reconciling a run: what the baseline allowed vs the audited rules", {
  baseline: { activeRunSpendErased: true, noReasonNeeded: true, audit: false },   // defect: any run, any time, no reason, no record
  fixed: { activeRefused: "run_may_be_active", noEvidenceRefused: "reason_and_evidence_required", applied: true, audit: true, repeat: "noop" }
}, async () => {
  const s = store();
  const L = new CaseLedger({ storage: s.api, id: { name: "case-r" } }, { MIRA_FILES: { put: async () => {} } });
  await L.create("case-r", "t");
  const lim = { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.25 };
  await L.reserve({ runId: "a", role: "writer", label: "a" }, lim);
  if (VARIANT === "baseline") {
    await L.reconcile("a", 0);   // a run that is still active and reserved
    const run = (await L.view()).runs[0];
    return { activeRunSpendErased: run.spentUsd === 0 && run.unreconciled === false, noReasonNeeded: true, audit: !!run.reconciliations };
  }
  await L.markUncertain("a", "x");
  const active = await L.reconcile({ runId: "a", costUsd: 0, reason: "checked provider billing console", evidence: "screenshot reference 123", runActive: true });
  const noEv = await L.reconcile({ runId: "a", costUsd: 0, reason: "", evidence: "", runActive: false });
  const ok = await L.reconcile({ runId: "a", costUsd: 0.15, reason: "checked provider billing console", evidence: "screenshot reference 123", runActive: false });
  const again = await L.reconcile({ runId: "a", costUsd: 0.15, reason: "checked provider billing console", evidence: "screenshot reference 123", runActive: false });
  const run = (await L.view()).runs[0];
  return { activeRefused: active.reason, noEvidenceRefused: noEv.reason, applied: ok.ok && ok.applied, audit: run.reconciliations?.length === 1 && run.reconciliations[0].previous.uncertain === true, repeat: again.applied === false ? "noop" : "applied" };
});

const failed = rows.filter((x) => !x).length;
console.log(`\n${rows.length - failed}/${rows.length} scenarios matched the expectation for the ${VARIANT.toUpperCase()} tree`);
process.exit(failed ? 1 : 0);
