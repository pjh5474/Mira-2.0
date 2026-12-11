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
import { createHash } from "node:crypto";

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
    // view(): the run's case record (DocumentAgent.start reads it for the input boundary); a Studio case holding the request's input key.
    CaseLedger: { getByName: (n) => Object.assign(stub.current, { view: stub.current.view ?? (async () => ({ id: n, files: [{ key: "k" }], runs: [] })) }) }, ...envOver };
  return { agent: new DocumentAgent(ctx, env), s, bg, stub, ctx, env };
}
const REQ = { task: "document-edit-smoke", instructions: "i", inputs: [{ name: "a.docx", key: "k" }] };
// Product authorization scenarios run the echo runtime: a paid Product run additionally needs the digest-pinned image (own scenarios).
const ECHO = { MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false" };
// The registry entry of the stub source bytes [1, 2, 3] (Product admission takes size and digest from the registry, not from a read).
const SRC = { sha256: createHash("sha256").update(Buffer.from([1, 2, 3])).digest("hex"), size: 3 };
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

// ---- operational provenance (2026-12-04): the admitting Worker version and execution configuration are recorded at run start
if (VARIANT === "fixed") await scenario("Run start records the Worker version and execution configuration (no secrets)", {
  fixed: { workerVersionId: "ver-1", workerVersionTag: "t1", executionPolicy: "per-role", paidExecution: true, thinkEnabled: false, agentImages: "prebuilt", toolProfile: null, seedSetup: false, billingRoute: "direct_api_key", recordedAt: "run_start", secretFree: true }
}, async () => {
  const { agent, s, bg } = makeAgent({ CF_VERSION_METADATA: { id: "ver-1", tag: "t1" }, MIRA_EXECUTION_POLICY: "per-role", MIRA_AGENT_IMAGES: "prebuilt" });
  await agent.startStudio("run-1", REQ, { caseId: "case-x", limitUsd: 1 }).catch(() => undefined);
  await Promise.allSettled(bg);
  const d = (await s.api.get("run"))?.deployment;
  return { ...d, secretFree: !JSON.stringify(d ?? {}).includes("stub") };
});

// ---- PF-02 / PF-03 (product review corrections): the input boundary and product admission are enforced by the agent itself
if (VARIANT === "fixed") await scenario("PF-02: a Studio run never stages a product registry key or another case's object; refusal records its terminal version", {
  fixed: { outcome: "refused", boundary: true, submitted: false, settledVersion: "ver-9" }
}, async () => {
  const { agent, s, bg } = makeAgent({ CF_VERSION_METADATA: { id: "ver-9" } });
  CALLS.length = 0;
  await agent.startStudio("run-1", { ...REQ, inputs: [{ name: "a.docx", key: "org/o-1/d/d-1/v-1/a.docx" }] }, { caseId: "case-x", limitUsd: 1 }).catch(() => undefined);
  await Promise.allSettled(bg);
  const rec = await s.api.get("run");
  return { outcome: rec?.outcome, boundary: /storage boundary/.test(rec?.execution?.reason ?? ""), submitted: CALLS.some((c) => c[0] === "submit"), settledVersion: rec?.settledWorkerVersionId };
});
if (VARIANT === "fixed") await scenario("PF-03: a product run is attributed to its tenant and refused at admission when the conversation's access was revoked", {
  fixed: { outcome: "refused", reason: true, tenant: "c-1", purpose: "writer.admit", submitted: false }
}, async () => {
  const calls = [];
  const tenant = { orgId: "o-1", projectId: "p-1", userId: "u-1", conversationId: "c-1", inputPrefix: "org/o-1/d/" };
  const { agent, s, bg, stub } = makeAgent({ ...ECHO, MiraOrganization: { getByName: () => ({ agentAccess: async (...a) => { calls.push(a); return { ok: false, reason: "access to a source of this conversation was removed" }; } }) } });
  stub.current.view = async () => ({ id: "case-x", tenant, files: [{ key: "org/o-1/d/d-1/v-1/a.docx", ...SRC }], runs: [] });
  CALLS.length = 0;
  await agent.startStudio("run-1", { ...REQ, inputs: [{ name: "a.docx", key: "org/o-1/d/d-1/v-1/a.docx" }] }, { caseId: "case-x", limitUsd: 1 }).catch(() => undefined);
  await Promise.allSettled(bg);
  const rec = await s.api.get("run");
  return { outcome: rec?.outcome, reason: /product authorization refused/.test(rec?.execution?.reason ?? ""), tenant: rec?.tenant?.conversationId, purpose: calls[0]?.[2]?.purpose, submitted: CALLS.some((c) => c[0] === "submit") };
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

// ---- S1: standalone review of uploaded documents (per-request targets and sources), Writer notes, findings in the case view,
//      and the code-review corrections F1-F9 (execution identity, notes opt-in, lineage and claimed basis, nulls, scope, statuses, limits)
if (VARIANT === "fixed") {
  const lim = { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.25 };
  const JID = "judge-11111111-1111-4111-8111-111111111111";
  const RID = "rev-22222222-2222-4222-8222-222222222222";
  // recs: runId -> overrides; objects: R2 key -> text (null = missing object)
  const s1Env = ({ findings, recs = {}, objects = {} } = {}) => {
    const env = studioEnv({ MIRA_JUDGE_ENABLED: "true" });
    env.__objects = { ...(findings !== undefined ? { fkey: findings } : {}), ...objects };
    const started = [];
    const isJudge = (id) => id.startsWith("judge-");
    const rec = (id) => ({ runId: id, status: "collected", artifactsAvailable: true, outcome: "succeeded", execution: { status: "done" }, role: isJudge(id) ? "judge" : id.startsWith("rev-") ? "revision" : "writer",
      artifacts: isJudge(id)
        ? [{ name: "findings.json", kind: "deliverable", r2Key: "fkey", size: (findings ?? "").length, sha256: "f", verifiedInR2: true }]
        : id.startsWith("rev-")
          ? [{ name: "draft.docx", kind: "deliverable", r2Key: "rkey", size: 10, sha256: "r", verifiedInR2: true }, { name: "revision-notes.md", kind: "deliverable", r2Key: "rnkey", size: 5, sha256: "rn", verifiedInR2: true }]
          : [{ name: "draft.docx", kind: "deliverable", r2Key: "dkey", size: 10, sha256: "d", verifiedInR2: true }, { name: "notes.md", kind: "deliverable", r2Key: "nkey", size: 5, sha256: "n", verifiedInR2: true }],
      usage: { live: null, sessionLog: null }, timings: { createdAt: 1, submittedAt: 2, collectedAt: 3 }, runtime: "echo", ...(recs[id] ?? {}) });
    env.DocumentAgent.getByName = (id) => ({ startStudio: async (runId, req, opts) => { started.push({ runId, req, opts }); return { status: "staging" }; }, status: async () => rec(id), abort: async () => false });
    return { env, started };
  };
  const s1Case = async (env) => {
    const { id, L } = await newCase(env);   // a.docx (reference, sha256 "0")
    const ack = await L.ack();
    await L.addFile(ack.ackId, { name: "b.docx", key: "kb", size: 2, sha256: "sha-b", role: "reference" });
    await L.addFile(ack.ackId, { name: "tpl.docx", key: "kt", size: 3, sha256: "sha-t", role: "template" });
    await L.addFile(ack.ackId, { name: "ev.txt", key: "ke", size: 4, sha256: "sha-e", role: "evidence" });
    await L.addFile(ack.ackId, { name: "huge.pdf", key: "kh", size: 101 * 1024 * 1024, sha256: "sha-h", role: "reference" });
    return { id, L };
  };
  const runCase = async (env, inputNames = ["a.docx", "tpl.docx"]) => {
    const { id, L } = await s1Case(env);
    await L.reserve({ runId: "W", role: "writer", label: "w", task: "custom-document-task", instructions: "write it", inputNames }, lim);
    await L.settle("W", { costUsd: 0.1, started: true, outcome: "collected" });
    return { id, L };
  };
  const post = (env, path, body) => call(env, "POST", path, body);
  const get = async (env, path) => (await call(env, "GET", path)).json();

  await scenario("S1 upload review: only the selected files are staged, pinned by digest, with target and source roles; no run lineage",
    { fixed: { http: 202, inputs: [["tpl.docx", "sha-t", "template (blank institutional form)"], ["ev.txt", "sha-e", "source document"], ["a.docx", "0", "artifact under review"], ["b.docx", "sha-b", "artifact under review"]],
      parentRunId: null, task: "document-review", judgeRunId: true, scopeQuoted: true, internalOnlyNote: false, authorshipClaim: false, ledgerInputs: ["tpl.docx", "ev.txt", "a.docx", "b.docx"] } }, async () => {
    const { env, started } = s1Env();
    const { id, L } = await s1Case(env);
    const r = await post(env, `/api/studio/cases/${id}/judge`, { targets: ["a.docx", "b.docx"], sources: ["tpl.docx", "ev.txt"], scope: "Check section 3 dates" });
    const st = started[0];
    const entry = (await L.view()).runs[0];
    return { http: r.status, inputs: st.req.inputs.map((i) => [i.name, i.expectedSha256, i.role]), parentRunId: st.opts.parentRunId ?? null, task: st.req.task,
      judgeRunId: /^judge-/.test(st.runId), scopeQuoted: st.req.instructions.includes("Check section 3 dates"), internalOnlyNote: /internal document review/.test(st.req.instructions),
      authorshipClaim: /written by|not written|author is (?!not stated)/i.test(st.req.instructions), ledgerInputs: entry.inputNames };
  });
  await scenario("C3 upload review: task roles label only the chosen sources for this request, are recorded with the inputs, and never change the stored file role",
    { fixed: { http: 202, inputs: [["tpl.docx", "template (blank institutional form)"], ["ev.txt", "evidence for this review (event evidence: establishes what happened)"], ["b.docx", "requirement for this review (normative source: states what must be done, included or true)"], ["a.docx", "artifact under review"]],
      recorded: [["tpl.docx", "template", null], ["ev.txt", "evidence", "evidence"], ["b.docx", "reference", "requirement"]], roleNote: true, storedRoles: ["reference", "reference", "template", "evidence", "reference"],
      noRoleInstructionsUnchanged: true, refusals: [400, 400, 400, 400, 400] } }, async () => {
    const { env, started } = s1Env();
    const { id, L } = await s1Case(env);
    const r = await post(env, `/api/studio/cases/${id}/judge`, { targets: ["a.docx"], sources: ["tpl.docx", "ev.txt", "b.docx"], scope: "roles", taskRoles: { "ev.txt": "evidence", "b.docx": "requirement" } });
    const entry = (await L.view()).runs[0];
    const plain = await post(env, `/api/studio/cases/${id}/judge`, { targets: ["b.docx"], sources: ["ev.txt"], scope: "roles" });
    const e2 = s1Env(); const c2 = await s1Case(e2.env); // a second case: the per-case budget admits two reservations
    const plainWithEmpty = await post(e2.env, `/api/studio/cases/${c2.id}/judge`, { targets: ["b.docx"], sources: ["ev.txt"], scope: "roles", taskRoles: {} });
    const go = async (body) => (await post(env, `/api/studio/cases/${id}/judge`, body)).status;
    const refusals = [await go({ targets: ["a.docx"], sources: ["ev.txt"], taskRoles: { "a.docx": "requirement" } }), await go({ targets: ["a.docx"], sources: ["ev.txt"], taskRoles: { "ev.txt": "rule" } }),
      await go({ targets: ["a.docx"], sources: ["tpl.docx"], taskRoles: { "tpl.docx": "requirement" } }), await go({ runId: "W", taskRoles: { "ev.txt": "evidence" } }), await go({ targets: ["a.docx"], sources: ["ev.txt"], taskRoles: "evidence" })];
    const files = (await L.view()).files.map((f) => f.role);
    return { http: r.status, inputs: started[0].req.inputs.map((i) => [i.name, i.role]), recorded: entry.reviewInputs.sources.map((x) => [x.name, x.role, x.taskRole ?? null]),
      roleNote: /applies to this review only/.test(started[0].req.instructions), storedRoles: files,
      noRoleInstructionsUnchanged: plain.status === 202 && plainWithEmpty.status === 202 && !/applies to this review only/.test(started[1].req.instructions) &&
        e2.started[0].req.instructions === started[1].req.instructions && e2.started[0].req.inputs.every((i) => !/for this review/.test(i.role ?? "")), refusals };
  });
  await scenario("S1 document-only review is allowed and is labelled an internal review, not source verification", { fixed: { http: 202, staged: ["a.docx"], internalOnlyNote: true } }, async () => {
    const { env, started } = s1Env();
    const { id } = await s1Case(env);
    const r = await post(env, `/api/studio/cases/${id}/judge`, { targets: ["a.docx"] });
    return { http: r.status, staged: started[0]?.req.inputs.map((i) => i.name), internalOnlyNote: /internal document review/.test(started[0]?.req.instructions ?? "") };
  });
  await scenario("S1 invalid selections are refused before any reservation (overlap, unknown, both modes, notes on uploads, size limit)",
    { fixed: { overlap: 400, unknown: 400, both: 400, notesOnUpload: 400, noTarget: 400, badScope: 400, tooLarge: 409, reservations: 0, started: 0 } }, async () => {
    const { env, started } = s1Env();
    const { id, L } = await s1Case(env);
    const go = (b) => post(env, `/api/studio/cases/${id}/judge`, b).then((r) => r.status);
    const out = { overlap: await go({ targets: ["a.docx"], sources: ["a.docx"] }), unknown: await go({ targets: ["a.docx"], sources: ["../other-case.docx"] }),
      both: await go({ runId: "W", targets: ["a.docx"] }), notesOnUpload: await go({ targets: ["a.docx"], includeWriterNotes: true }), noTarget: await go({ targets: [], sources: ["a.docx"] }),
      badScope: await go({ targets: ["a.docx"], scope: 7 }), tooLarge: await go({ targets: ["a.docx"], sources: ["huge.pdf"] }) };
    return { ...out, reservations: (await L.view()).runs.length, started: started.length };
  });

  // F1: execution identity
  await scenario("F1 unrelated upload reviews run side by side; an equivalent (reordered) selection is refused while active; scope is part of the identity; budget unchanged",
    { fixed: { first: 202, unrelatedSameCount: 202, reordered: 409, reorderedReason: "duplicate_active", otherScope: 202, active: 3, reservedUsd: 3 } }, async () => {
    const { env } = s1Env();
    env.MIRA_BUDGET_TASK_USD = "5.00";   // room for three concurrent reviews: this scenario tests identity, the next one the budget cap
    const { id, L } = await s1Case(env);
    const go = (b) => post(env, `/api/studio/cases/${id}/judge`, b);
    const first = await go({ targets: ["a.docx"], sources: ["tpl.docx", "ev.txt"], scope: "s" });
    const unrelated = await go({ targets: ["b.docx"], sources: ["tpl.docx"], scope: "s" });
    const reordered = await go({ targets: ["a.docx"], sources: ["ev.txt", "tpl.docx"], scope: " s " });
    const otherScope = await go({ targets: ["a.docx"], sources: ["tpl.docx", "ev.txt"], scope: "layout only" });
    const v = await L.view();
    return { first: first.status, unrelatedSameCount: unrelated.status, reordered: reordered.status, reorderedReason: (await reordered.json()).reason, otherScope: otherScope.status,
      active: v.runs.filter((r) => !r.settled).length, reservedUsd: round(v.runs.reduce((n, r) => n + (r.settled ? 0 : r.reservedUsd), 0)) };
  });
  await scenario("F1 the case budget still bounds concurrent reviews (no new admission path)", { fixed: { statuses: [202, 202, 402], reason: "budget_exhausted" } }, async () => {
    const { env } = s1Env();
    const { id } = await s1Case(env);
    const out = [];
    let last;
    for (const t of ["a.docx", "b.docx", "tpl.docx"]) { last = await post(env, `/api/studio/cases/${id}/judge`, { targets: [t] }); out.push(last.status); }
    return { statuses: out, reason: (await last.json()).reason };
  });

  // F2: notes opt-in only where supported
  await scenario("F2 notes: excluded by default; included on opt-in; refused for a revision run, for a Writer run without notes.md, and when not boolean",
    { fixed: { byDefault: ["a.docx", "tpl.docx", "draft.docx"], optIn: ["a.docx", "tpl.docx", "draft.docx", "notes.md"], revisionOptIn: 400, revisionDefaultExcludesRevisionNotes: true, noNotesOptIn: 400, notBoolean: 400 } }, async () => {
    const one = s1Env();
    const c1 = await runCase(one.env);
    await post(one.env, `/api/studio/cases/${c1.id}/judge`, { runId: "W" });
    const two = s1Env();
    const c2 = await runCase(two.env);
    await post(two.env, `/api/studio/cases/${c2.id}/judge`, { runId: "W", includeWriterNotes: true });
    const bad = await post(one.env, `/api/studio/cases/${c1.id}/judge`, { runId: "W", includeWriterNotes: "yes" });
    const three = s1Env();
    const c3 = await runCase(three.env);
    await c3.L.reserve({ runId: RID, role: "revision", label: "rev", parentRunId: "W", instructions: "write it", inputNames: ["a.docx"] }, lim);
    await c3.L.settle(RID, { costUsd: 0.1, started: true, outcome: "collected" });
    const revOptIn = await post(three.env, `/api/studio/cases/${c3.id}/judge`, { runId: RID, includeWriterNotes: false });
    await post(three.env, `/api/studio/cases/${c3.id}/judge`, { runId: RID });
    const four = s1Env({ recs: { W: { artifacts: [{ name: "draft.docx", kind: "deliverable", r2Key: "dkey", size: 10, sha256: "d", verifiedInR2: true }] } } });
    const c4 = await runCase(four.env);
    const noNotes = await post(four.env, `/api/studio/cases/${c4.id}/judge`, { runId: "W", includeWriterNotes: true });
    return { byDefault: one.started[0].req.inputs.map((i) => i.name), optIn: two.started[0].req.inputs.map((i) => i.name), revisionOptIn: revOptIn.status,
      // S2: the default re-review of a revision run is independent, so the reviser's notes are not staged (closure review stages them as claims)
      revisionDefaultExcludesRevisionNotes: three.started.length === 1 && !three.started[0].req.inputs.some((i) => /revision-notes/.test(i.name)), noNotesOptIn: noNotes.status, notBoolean: bad.status };
  });

  // F3/F6: authoritative lineage and the claimed basis
  await scenario("F3/F6 the ledger records which files were reviewed and which were sources, with digests (upload and run reviews)",
    { fixed: { upload: { mode: "uploaded", targets: [["a.docx", "0"]], sources: [["ev.txt", "sha-e", "evidence"], ["tpl.docx", "sha-t", "template"]], scope: "x" },
      run: { mode: "run", targets: [["draft.docx", "d"]], sources: [["a.docx", "0", "reference"], ["tpl.docx", "sha-t", "template"]] } } }, async () => {
    const { env } = s1Env();
    const { id, L } = await runCase(env);
    await post(env, `/api/studio/cases/${id}/judge`, { targets: ["a.docx"], sources: ["ev.txt", "tpl.docx"], scope: "x" });
    await post(env, `/api/studio/cases/${id}/judge`, { runId: "W" });
    const judges = (await L.view()).runs.filter((r) => r.role === "judge");
    const shape = (ri) => ({ mode: ri.mode, targets: ri.targets.map((x) => [x.name, x.sha256]), sources: ri.sources.map((x) => [x.name, x.sha256, x.role]), ...(ri.scope ? { scope: ri.scope } : {}) });
    return { upload: shape(judges.find((r) => r.reviewInputs.mode === "uploaded").reviewInputs), run: shape(judges.find((r) => r.reviewInputs.mode === "run").reviewInputs) };
  });
  const S1F = (extra = {}) => JSON.stringify({ reviewBasis: "internal_document_review", coverage: [{ artifact: "a.docx", pagesTotal: 2, pagesInspected: [1] }],
    findings: [{ id: "F-01", kind: "finalization_check", reviewPriority: "P2", category: "human_confirmation", severity: "minor", problem: "p", evidence: [{ file: "a.docx", location: "p1", observation: "blank signature", page: 1 }],
      affectedLocations: [{ location: "signature block", noChange: "the signer completes it; no document change proposed" }] }], ...extra });
  const withUploadReview = async (env, L, sources = []) => {
    await L.reserve({ runId: JID, role: "judge", label: "review of 1 uploaded document(s) · k", reviewInputs: { mode: "uploaded", targets: [{ name: "a.docx", sha256: "0" }], sources } }, lim);
    await L.settle(JID, { costUsd: 0.1, started: true, outcome: "collected" });
  };
  await scenario("F3 a claimed source verification with no supplied sources is flagged, and is not flagged when sources were supplied",
    { fixed: { noSources: { claimed: "source_verification", flagged: true, cited: [] }, withSources: { claimed: "source_verification", flagged: false, cited: ["ev.txt"] } } }, async () => {
    const claim = S1F({ reviewBasis: "source_verification" });
    const a = s1Env({ findings: claim }); const ca = await runCase(a.env); await withUploadReview(a.env, ca.L);
    const viewA = (await get(a.env, `/api/studio/cases/${ca.id}`)).runs.find((r) => r.runId === JID);
    const cited = JSON.stringify({ ...JSON.parse(claim), findings: [{ ...JSON.parse(claim).findings[0], evidence: [{ file: "ev.txt", location: "line 2", quote: "q" }] }] });
    const b = s1Env({ findings: cited }); const cb = await runCase(b.env); await withUploadReview(b.env, cb.L, [{ name: "ev.txt", sha256: "sha-e", role: "evidence" }]);
    const viewB = await get(b.env, `/api/studio/cases/${cb.id}/runs/${JID}`);
    const pick = (v) => ({ claimed: v.reviewBasisClaimed, flagged: !!v.reviewBasisConflict, cited: v.citedSources });
    return { noSources: pick(viewA), withSources: pick(viewB) };
  });

  // F5: scope on run reviews
  await scenario("F5 a run review carries the owner's scope into the Judge instructions; without scope the instructions are unchanged",
    { fixed: { withScope: true, recorded: "Only section 3 dates", withoutScopeHasFocus: false } }, async () => {
    const { env, started } = s1Env();
    const { id, L } = await runCase(env);
    await post(env, `/api/studio/cases/${id}/judge`, { runId: "W", scope: "Only section 3 dates" });
    const two = s1Env(); const c2 = await runCase(two.env);
    await post(two.env, `/api/studio/cases/${c2.id}/judge`, { runId: "W" });
    const entry = (await L.view()).runs.find((r) => r.role === "judge");
    return { withScope: started[0].req.instructions.includes("Only section 3 dates"), recorded: entry.reviewInputs.scope, withoutScopeHasFocus: /Review focus requested/.test(two.started[0].req.instructions) };
  });

  // F4 at the API: nulls in optional fields no longer hide a valid review
  await scenario("F4 optional nulls are absent; a present invalid value still rejects the file with diagnostics",
    { fixed: { nullsStatus: "complete", nullsKinds: ["finalization_check"], invalidStatus: "invalid", invalidError: true } }, async () => {
    const withNulls = JSON.stringify({ reviewBasis: null, coverage: null, findings: [{ id: "F-01", kind: "finalization_check", reviewPriority: null, basis: null, category: "human_confirmation", severity: "minor", problem: "p",
      relatedArtifacts: null, sopClassification: null, evidence: [{ file: "a.docx", location: "p1", observation: "blank", page: null, quote: null }], affectedLocations: [{ location: "sig", noChange: "n", correction: null }] }] });
    const a = s1Env({ findings: withNulls }); const ca = await runCase(a.env); await withUploadReview(a.env, ca.L);
    const va = await get(a.env, `/api/studio/cases/${ca.id}/runs/${JID}`);
    const b = s1Env({ findings: S1F().replace('"finalization_check"', '"big_problem"') }); const cb = await runCase(b.env); await withUploadReview(b.env, cb.L);
    const vb = await get(b.env, `/api/studio/cases/${cb.id}/runs/${JID}`);
    return { nullsStatus: va.findingsStatus, nullsKinds: (va.findings ?? []).map((x) => x.kind), invalidStatus: vb.findingsStatus, invalidError: (vb.findingsError ?? []).some((e) => /invalid kind/.test(e)) };
  });

  // F7/F8: statuses
  await scenario("F7/F8 findings statuses: complete, none, missing, unreadable, invalid and partial are distinguished; partial findings cannot be revised",
    { fixed: { complete: "complete", none: "none", missingObject: "missing", notJson: "unreadable", invalid: "invalid", partial: "partial", partialFindingsShown: true, partialRevise: 409 } }, async () => {
    const status = async (opts) => { const e = s1Env(opts); const c = await runCase(e.env); await withUploadReview(e.env, c.L); return { e, c, v: (await get(e.env, `/api/studio/cases/${c.id}`)).runs.find((r) => r.runId === JID) }; };
    const complete = await status({ findings: S1F() });
    const none = await status({ findings: JSON.stringify({ findings: [] }) });
    const missing = await status({});
    const notJson = await status({ findings: "{not json" });
    const invalid = await status({ findings: JSON.stringify({ findings: [{ id: "F-01" }] }) });
    const partial = await status({ findings: S1F(), recs: { [JID]: { outcome: "aborted", status: "settled" } } });
    // a partial Judge of a real run: the existing revise rule refuses it
    const e = s1Env({ findings: S1F(), recs: { [JID]: { outcome: "aborted", status: "settled" } } }); const c = await runCase(e.env);
    await c.L.reserve({ runId: JID, role: "judge", label: "judge of W", parentRunId: "W" }, lim); await c.L.settle(JID, { costUsd: 0.1, started: true, outcome: "collected" });
    const rv = await post(e.env, `/api/studio/cases/${c.id}/revise`, { baseRunId: "W", judgeRunId: JID, applyIds: ["JF-01"], rejectIds: [] });
    return { complete: complete.v.findingsStatus, none: none.v.findingsStatus, missingObject: missing.v.findingsStatus, notJson: notJson.v.findingsStatus, invalid: invalid.v.findingsStatus,
      partial: partial.v.findingsStatus, partialFindingsShown: Array.isArray(partial.v.findings), partialRevise: rv.status };
  });
  await scenario("S2 an upload review is not revised through a base run (it has none): a baseRunId is refused", { fixed: { http: 409 } }, async () => {
    const { env } = s1Env({ findings: S1F() });
    const { id, L } = await runCase(env);
    await withUploadReview(env, L);
    const r = await post(env, `/api/studio/cases/${id}/revise`, { baseRunId: "W", judgeRunId: JID, applyIds: ["JF-01"], rejectIds: [] });
    return { http: r.status };
  });

  // F9: limits before reservation on the run-review and revise paths
  await scenario("F9 run review and revise refuse an assembled input set over 40 files before any reservation or stored selection",
    { fixed: { judge: 409, revise: 409, newRuns: 0, started: 0, storedSelections: 0 } }, async () => {
    const big = Array.from({ length: 39 }, (_, i) => `f${String(i).padStart(2, "0")}.txt`);
    const { env, started } = s1Env({ findings: S1F() });
    const { id, L } = await s1Case(env);
    for (let k = 0; k < big.length; k += 15) { const ack = await L.ack(); for (const n of big.slice(k, k + 15)) await L.addFile(ack.ackId, { name: n, key: `k-${n}`, size: 1, sha256: `s-${n}`, role: "reference" }); }
    await L.reserve({ runId: "W", role: "writer", label: "w", task: "custom-document-task", instructions: "i", inputNames: big }, lim);
    await L.settle("W", { costUsd: 0.1, started: true, outcome: "collected" });
    await L.reserve({ runId: JID, role: "judge", label: "judge of W", parentRunId: "W" }, lim); await L.settle(JID, { costUsd: 0.1, started: true, outcome: "collected" });
    const before = (await L.view()).runs.length;
    const jd = await post(env, `/api/studio/cases/${id}/judge`, { runId: "W", includeWriterNotes: true });   // 39 sources + 2 deliverables = 41
    const rv = await post(env, `/api/studio/cases/${id}/revise`, { baseRunId: "W", judgeRunId: JID, applyIds: ["JF-01"], rejectIds: [] });   // 39 + 2 + selected-findings = 42
    return { judge: jd.status, revise: rv.status, newRuns: (await L.view()).runs.length - before, started: started.length, storedSelections: (env.__puts ?? []).filter((k) => /selected-findings/.test(k)).length };
  });
  // ---- S2: owner decisions, uploaded-document revision, closure and independent re-review ---------------------------------------------
  // A findings file whose findings differ in kind, locations and artifact, so every decision rule can be exercised.
  const S2F = JSON.stringify({ reviewBasis: "source_verification", findings: [
    { id: "F-01", kind: "confirmed_defect", category: "evidence_correction", severity: "major", problem: "wrong date", artifact: "a.docx", evidence: [{ file: "ev.txt", location: "l2", quote: "q" }],
      affectedLocations: [{ location: "section 2", correction: "use the recorded date" }, { location: "section 4", correction: "same date again" }] },
    { id: "F-02", kind: "verification_request", category: "human_confirmation", severity: "minor", problem: "not established", artifact: "a.docx", evidence: [],
      affectedLocations: [{ location: "section 5", noChange: "a person must confirm" }] },
    { id: "F-03", kind: "editorial_suggestion", category: "format_defect", severity: "minor", problem: "layout", artifact: "a.docx", evidence: [] },
    { id: "F-04", kind: "risk", category: "missing_evidence", severity: "minor", problem: "p", artifact: "a.docx", evidence: [] },
    { id: "F-05", kind: "finalization_check", category: "submission_blocker", severity: "minor", problem: "unsigned", artifact: "a.docx", evidence: [], affectedLocations: [{ location: "signatures", noChange: "signed at issue" }] }] });
  // R2 writes are kept, so the stored selection can be read back exactly as the reviser receives it.
  const keepPuts = (env) => { env.MIRA_FILES.put = async (k, v) => { (env.__puts ??= []).push(k); env.__objects[k] = typeof v === "string" ? v : new TextDecoder().decode(v); }; return env; };
  const uploadCase = async ({ targets = [{ name: "a.docx", sha256: "0" }], sources = [{ name: "ev.txt", sha256: "sha-e", role: "evidence" }], findings = S2F, recs = {} } = {}) => {
    const e = s1Env({ findings, recs }); keepPuts(e.env);
    const { id, L } = await s1Case(e.env);
    await L.reserve({ runId: JID, role: "judge", label: "review of upload · k", reviewInputs: { mode: "uploaded", targets, sources, scope: "check dates" } }, lim);
    await L.settle(JID, { costUsd: 0.1, started: true, outcome: "collected" });
    return { ...e, id, L };
  };
  const DEC = [{ id: "JF-01", decision: "accepted", modify: [1], instruction: "keep the sentence, change only the date" }, { id: "JF-02", decision: "accepted" },
    { id: "JF-03", decision: "rejected" }, { id: "JF-04", decision: "deferred" }];
  const reviseBody = (extra = {}) => ({ judgeRunId: JID, findingsSha256: "f", decisions: DEC, ...extra });
  const selection = (env) => JSON.parse(env.__objects[(env.__puts ?? []).find((k) => /selected-findings/.test(k))]);

  await scenario("S2 uploaded revision: the reviewed case file is the base (pinned), recorded sources only, Judge run as lineage, no Writer instructions",
    { fixed: { http: 202, staged: [["ev.txt", "sha-e", "source document"], ["a.docx", "0", "previous version"], ["selected-findings.json", true, "owner-selected findings to apply"]],
      parentRunId: JID, role: "revision", lineage: { mode: "uploaded", schema: "decisions", judgeRunId: JID, findingsSha256: "f", base: [["a.docx", "0", "k", "case_file"]], approved: [{ id: "JF-01", locations: [1] }] },
      noWriterInstructions: true, scopeCarried: true, caseFileUntouched: true, writesOnlySelection: true } }, async () => {
    const { env, started, id, L } = await uploadCase();
    const r = await post(env, `/api/studio/cases/${id}/revise`, reviseBody());
    const st = started[0];
    const v = await L.view();
    const entry = v.runs.find((x) => x.role === "revision");
    const ri = entry.revisionInputs;
    return { http: r.status, staged: st.req.inputs.map((i) => [i.name, i.name === "selected-findings.json" ? /^[0-9a-f]{64}$/.test(i.expectedSha256) : i.expectedSha256, i.role]),
      parentRunId: st.opts.parentRunId, role: entry.role,
      lineage: { mode: ri.mode, schema: ri.schema, judgeRunId: ri.judgeRunId, findingsSha256: ri.findingsSha256, base: ri.base.map((b) => [b.name, b.sha256, b.key, b.origin]), approved: ri.approved },
      noWriterInstructions: !/original task instructions/i.test(st.req.instructions) && /not produced by Mira/.test(entry.instructions), scopeCarried: st.req.instructions.includes("check dates"),
      caseFileUntouched: v.files.find((f) => f.name === "a.docx").sha256 === "0", writesOnlySelection: (env.__puts ?? []).every((k) => /\/work\/requests\/[0-9a-f-]{36}\/selected-findings\.json$/.test(k)) };
  });

  await scenario("S2 decisions: partial-location approval, accept without modify, reject, defer and undecided are recorded as such; acceptance authorizes no change",
    { fixed: { schema: "mira.selected-findings/2", approved: [{ id: "JF-01", scope: "locations", approved: [1], notApproved: [0], instruction: true }],
      noModify: [["JF-02", "accepted_pending_verification"]], rejected: ["JF-03"], deferred: ["JF-04"], undecided: ["JF-05"], binding: { judgeRunId: JID, findingsSha256: "f", mode: "uploaded", base: [{ name: "a.docx", sha256: "0" }] }, ruleSaysNoClinical: true } }, async () => {
    const { env, id } = await uploadCase();
    await post(env, `/api/studio/cases/${id}/revise`, reviseBody());
    const sel = selection(env);
    return { schema: sel.schema, approved: sel.approvedChanges.map((a) => ({ id: a.id, scope: a.scope, approved: a.approvedLocations.map((l) => l.index), notApproved: a.notApprovedLocations.map((l) => l.index), instruction: !!a.instruction })),
      noModify: sel.acceptedWithoutModification.map((a) => [a.id, a.state]), rejected: sel.rejectedFindingIds, deferred: sel.deferredFindingIds, undecided: sel.undecidedFindingIds,
      binding: sel.binding, ruleSaysNoClinical: sel.rules.some((r) => /does not mean that any clinical/.test(r)) };
  });

  await scenario("S2 stale, invalid, ambiguous or unauthorized decisions are refused before any reservation or stored selection",
    { fixed: { staleFindings: 409, unknownId: 400, duplicate: 400, modifyOnRejected: 400, modifyOnDeferred: 400, indexOutOfRange: 400, repeatedIndex: 400, instructionWithoutModify: 400,
      noChangeWithoutInstruction: 400, wholeOnLocations: 400, noModifyAtAll: 400, mixedWithLegacy: 400, notesWithDecisions: 400, legacyOnUpload: 400, baseRunOnUpload: 409, missingSha: 400,
      unknownField: 400, tooLongInstruction: 400, emptyDecisions: 400, reservations: 1, started: 0, storedSelections: 0 } }, async () => {
    const { env, started, id, L } = await uploadCase();
    const go = (b) => post(env, `/api/studio/cases/${id}/revise`, b).then((r) => r.status);
    const one = (d) => reviseBody({ decisions: [d] });
    const out = {
      staleFindings: await go(reviseBody({ findingsSha256: "other" })),
      unknownId: await go(one({ id: "F-01", decision: "accepted", modify: [0] })),
      duplicate: await go(reviseBody({ decisions: [{ id: "JF-01", decision: "accepted", modify: [0] }, { id: "JF-01", decision: "rejected" }] })),
      modifyOnRejected: await go(one({ id: "JF-01", decision: "rejected", modify: [0] })),
      modifyOnDeferred: await go(one({ id: "JF-01", decision: "deferred", modify: [0] })),
      indexOutOfRange: await go(one({ id: "JF-01", decision: "accepted", modify: [2] })),
      repeatedIndex: await go(one({ id: "JF-01", decision: "accepted", modify: [0, 0] })),
      instructionWithoutModify: await go(reviseBody({ decisions: [{ id: "JF-01", decision: "accepted", modify: [0] }, { id: "JF-02", decision: "accepted", instruction: "also fix section 9" }] })),
      noChangeWithoutInstruction: await go(one({ id: "JF-02", decision: "accepted", modify: [0] })),
      wholeOnLocations: await go(one({ id: "JF-01", decision: "accepted", modify: true })),
      noModifyAtAll: await go(reviseBody({ decisions: [{ id: "JF-01", decision: "accepted" }, { id: "JF-03", decision: "rejected" }] })),
      mixedWithLegacy: await go(reviseBody({ applyIds: ["JF-01"] })),
      notesWithDecisions: await go(reviseBody({ notes: "do more" })),
      legacyOnUpload: await go({ judgeRunId: JID, applyIds: ["JF-01"], rejectIds: [] }),
      baseRunOnUpload: await go(reviseBody({ baseRunId: "W" })),
      missingSha: await go({ judgeRunId: JID, decisions: DEC }),
      unknownField: await go(one({ id: "JF-01", decision: "accepted", modify: [0], scope: "everything" })),
      tooLongInstruction: await go(one({ id: "JF-01", decision: "accepted", modify: [0], instruction: "x".repeat(2001) })),
      emptyDecisions: await go(reviseBody({ decisions: [] }))
    };
    return { ...out, reservations: (await L.view()).runs.length, started: started.length, storedSelections: (env.__puts ?? []).length };
  });

  await scenario("S2 uploaded revision refuses what it cannot do safely: several targets, a changed target or source, a finding about another document, a partial review",
    { fixed: { multiTarget: 409, changedTarget: 409, changedSource: 409, otherArtifact: 409, partialJudge: 409, started: 0 } }, async () => {
    const multi = await uploadCase({ targets: [{ name: "a.docx", sha256: "0" }, { name: "b.docx", sha256: "sha-b" }] });
    const changed = await uploadCase({ targets: [{ name: "a.docx", sha256: "old-digest" }] });
    const src = await uploadCase({ sources: [{ name: "ev.txt", sha256: "old-digest", role: "evidence" }] });
    const other = await uploadCase({ findings: JSON.stringify({ findings: [{ ...JSON.parse(S2F).findings[0], artifact: "b.docx" }] }) });
    const partial = await uploadCase({ recs: { [JID]: { outcome: "aborted", status: "settled" } } });
    const go = (c, b = reviseBody()) => post(c.env, `/api/studio/cases/${c.id}/revise`, b).then((r) => r.status);
    return { multiTarget: await go(multi), changedTarget: await go(changed), changedSource: await go(src),
      otherArtifact: await go(other, reviseBody({ decisions: [{ id: "JF-01", decision: "accepted", modify: [0] }] })), partialJudge: await go(partial),
      started: [multi, changed, src, other, partial].reduce((n, c) => n + c.started.length, 0) };
  });

  await scenario("S2 Writer-based revision: the legacy selection still works; per-finding decisions record run lineage with the base run's artifacts",
    { fixed: { legacy: 202, legacySchema: "legacy", decisions: 202, mode: "run", base: [["draft.docx", "d", "run_artifact", "W"], ["notes.md", "n", "run_artifact", "W"]], keepsWriterInstructions: true, staleSha: 409 } }, async () => {
    const run = async () => { const e = s1Env({ findings: JSON.stringify({ findings: [{ ...JSON.parse(S2F).findings[0], artifact: "draft.docx" }] }) }); keepPuts(e.env); const c = await runCase(e.env);
      await c.L.reserve({ runId: JID, role: "judge", label: "judge of W", parentRunId: "W" }, lim); await c.L.settle(JID, { costUsd: 0.1, started: true, outcome: "collected" }); return { ...e, ...c }; };
    const a = await run();
    const legacy = await post(a.env, `/api/studio/cases/${a.id}/revise`, { baseRunId: "W", judgeRunId: JID, applyIds: ["JF-01"], rejectIds: [] });
    const b = await run();
    const dec = await post(b.env, `/api/studio/cases/${b.id}/revise`, { baseRunId: "W", judgeRunId: JID, findingsSha256: "f", decisions: [{ id: "JF-01", decision: "accepted", modify: [0] }] });
    const c = await run();
    const stale = await post(c.env, `/api/studio/cases/${c.id}/revise`, { baseRunId: "W", judgeRunId: JID, findingsSha256: "x", decisions: [{ id: "JF-01", decision: "accepted", modify: [0] }] });
    const ri = (await b.L.view()).runs.find((r) => r.role === "revision").revisionInputs;
    return { legacy: legacy.status, legacySchema: (await a.L.view()).runs.find((r) => r.role === "revision").revisionInputs.schema, decisions: dec.status, mode: ri.mode,
      base: ri.base.map((x) => [x.name, x.sha256, x.origin, x.runId]), keepsWriterInstructions: b.started[0].req.instructions.includes("write it"), staleSha: stale.status };
  });

  // a finished decisions-based revision of an uploaded document, ready to be re-reviewed
  const revisedUpload = async () => {
    const c = await uploadCase();
    await post(c.env, `/api/studio/cases/${c.id}/revise`, reviseBody());
    const rid = c.started[0].runId;
    await c.L.settle(rid, { costUsd: 0.1, started: true, outcome: "collected" });
    c.started.length = 0;
    return { ...c, rid };
  };
  await scenario("S2 re-review isolation: independent gets only sources and the revised document; closure adds the before-version, decisions and notes under their own roles",
    { fixed: { independent: [["ev.txt", "source document"], ["draft.docx", "artifact under review"]],
      closure: [["ev.txt", "source document"], ["draft.docx", "artifact under review"], ["before-revision__a.docx", "version before revision (reference only; not under review)"],
        ["owner-decisions.json", "owner decisions (approved scope; not under review)"], ["reviser-claims__revision-notes.md", "reviser's claimed changes (execution claims, not proof)"]],
      independentHasNoPriorReview: true, closureSaysClaimsNotProof: true, recorded: { independent: "independent", closure: "closure", decisionsPinned: true }, uploadNoTaskText: true } }, async () => {
    const one = await revisedUpload();
    await post(one.env, `/api/studio/cases/${one.id}/judge`, { runId: one.rid });
    const two = await revisedUpload();
    await post(two.env, `/api/studio/cases/${two.id}/judge`, { runId: two.rid, reviewMode: "closure" });
    const ind = one.started[0].req, clo = two.started[0].req;
    const recI = (await one.L.view()).runs.find((r) => r.role === "judge" && r.parentRunId === one.rid).reviewInputs;
    const v2 = await two.L.view();
    const recC = v2.runs.find((r) => r.role === "judge" && r.parentRunId === two.rid).reviewInputs;
    const revEntry = v2.runs.find((r) => r.runId === two.rid);
    return { independent: ind.inputs.map((i) => [i.name, i.role]), closure: clo.inputs.map((i) => [i.name, i.role]),
      independentHasNoPriorReview: !/JF-|approved|decision|revision-notes|before-revision/i.test(ind.instructions + ind.inputs.map((i) => i.name).join(" ")),
      closureSaysClaimsNotProof: /claims, not evidence/.test(clo.instructions) && /not mean that a clinical/.test(clo.instructions),
      recorded: { independent: recI.purpose, closure: recC.purpose, decisionsPinned: recC.decisions.sha256 === revEntry.revisionInputs.decisions.sha256 && recC.decisions.key === revEntry.revisionInputs.decisions.key },
      uploadNoTaskText: /not produced from task instructions/.test(ind.instructions) && !/selected-findings/.test(ind.instructions) };
  });

  await scenario("S2 reviewMode is refused where it does not apply: Writer run, upload review, invalid value; closure of a legacy revision",
    { fixed: { onWriter: 400, onUpload: 400, invalid: 400, closureOfLegacy: 409, independentOfLegacy: 202 } }, async () => {
    const { env, id, L } = await (async () => { const e = s1Env({ findings: S2F }); const c = await runCase(e.env); return { ...e, ...c }; })();
    const onWriter = await post(env, `/api/studio/cases/${id}/judge`, { runId: "W", reviewMode: "closure" });
    const onUpload = await post(env, `/api/studio/cases/${id}/judge`, { targets: ["a.docx"], reviewMode: "independent" });
    const invalid = await post(env, `/api/studio/cases/${id}/judge`, { runId: "W", reviewMode: "both" });
    await L.reserve({ runId: RID, role: "revision", label: "rev", parentRunId: "W", instructions: "write it", inputNames: ["a.docx"] }, lim);
    await L.settle(RID, { costUsd: 0.1, started: true, outcome: "collected" });
    const closureOfLegacy = await post(env, `/api/studio/cases/${id}/judge`, { runId: RID, reviewMode: "closure" });
    const independentOfLegacy = await post(env, `/api/studio/cases/${id}/judge`, { runId: RID });
    return { onWriter: onWriter.status, onUpload: onUpload.status, invalid: invalid.status, closureOfLegacy: closureOfLegacy.status, independentOfLegacy: independentOfLegacy.status };
  });

  await scenario("S2 closure view: every approved location gets a status (unreported is not done), open items come from the decisions, tampered decisions are flagged",
    { fixed: { items: [["JF-01", 1, "partially_implemented"]], unreported: [["JF-01", 1, "not_reported"]], unapproved: 1, open: [["JF-01", "partially_implemented"], ["JF-02", "accepted_pending_verification"], ["JF-04", "deferred"], ["JF-05", "undecided"]],
      complete: false, statementNoClinical: true, outOfScope: [["JF-01", 0]], tampered: "the owner decisions given to this review are missing or changed", independentHasNoClosure: true } }, async () => {
    const CJ = "judge-33333333-3333-4333-8333-333333333333";
    const make = async (closureFindings) => {
      const c = await revisedUpload();
      const ri = (await c.L.view()).runs.find((r) => r.runId === c.rid).revisionInputs;
      c.env.__objects.fkey = JSON.stringify({ findings: [], ...closureFindings });
      await c.L.reserve({ runId: CJ, role: "judge", label: "closure", parentRunId: c.rid, reviewInputs: { mode: "run", targets: [{ name: "draft.docx", sha256: "r" }], sources: [], purpose: "closure", decisions: { name: "owner-decisions.json", ...ri.decisions } } }, lim);
      await c.L.settle(CJ, { costUsd: 0.1, started: true, outcome: "collected" });
      return { c, ri, view: async () => (await get(c.env, `/api/studio/cases/${c.id}/runs/${CJ}`)).closure };
    };
    const a = await make({ closure: [{ findingId: "JF-01", locationIndex: 1, status: "partially_implemented", observation: "date changed in one sentence only" }, { findingId: "JF-01", locationIndex: 0, status: "implemented", observation: "x" }],
      unapprovedChanges: [{ location: "section 7", observation: "a sentence was reworded" }] });
    const va = await a.view();
    const b = await make({});
    const vb = await b.view();
    const t = await make({ closure: [] });
    t.c.env.__objects[t.ri.decisions.key] = "{\"approvedChanges\":[]}";
    const vt = await t.view();
    const ind = await revisedUpload();
    ind.env.__objects.fkey = JSON.stringify({ findings: [], closure: [] });
    await ind.L.reserve({ runId: CJ, role: "judge", label: "ind", parentRunId: ind.rid, reviewInputs: { mode: "run", targets: [], sources: [], purpose: "independent" } }, lim);
    await ind.L.settle(CJ, { costUsd: 0.1, started: true, outcome: "collected" });
    const vi = await get(ind.env, `/api/studio/cases/${ind.id}/runs/${CJ}`);
    return { items: va.items.map((i) => [i.findingId, i.locationIndex, i.status]), unreported: vb.items.map((i) => [i.findingId, i.locationIndex, i.status]), unapproved: va.unapprovedChanges.length,
      open: va.openItems.map((o) => [o.findingId, o.state]), complete: va.complete, statementNoClinical: /does not establish that any clinical/.test(va.statement),
      outOfScope: va.outOfScopeEntries.map((o) => [o.findingId, o.locationIndex]), tampered: vt.error, independentHasNoClosure: vi.closure === undefined };
  });

  await scenario("S2 concurrency and budget: an identical revision is refused while active; the case budget still bounds revisions; a confirmed start failure is released by the existing rule",
    { fixed: { first: 202, second: 409, reason: "duplicate_active", budget: 402, startFailure: 500, reservation: "released" } }, async () => {
    const c = await uploadCase();
    const first = await post(c.env, `/api/studio/cases/${c.id}/revise`, reviseBody());
    const second = await post(c.env, `/api/studio/cases/${c.id}/revise`, reviseBody());
    const d = await uploadCase();
    d.env.MIRA_BUDGET_TASK_USD = "0.30";
    const budget = await post(d.env, `/api/studio/cases/${d.id}/revise`, reviseBody());
    const f = await uploadCase();
    f.env.DocumentAgent.getByName = (rid) => ({ status: async () => (rid === JID ? { runId: JID, status: "collected", artifactsAvailable: true, outcome: "succeeded", execution: { status: "done" }, role: "judge",
      artifacts: [{ name: "findings.json", kind: "deliverable", r2Key: "fkey", size: 1, sha256: "f", verifiedInR2: true }], usage: { live: null, sessionLog: null }, timings: { createdAt: 1 }, runtime: "echo" } : null),
      startStudio: async () => { throw new Error("container refused"); }, abort: async () => false });
    const failed = await post(f.env, `/api/studio/cases/${f.id}/revise`, reviseBody());
    return { first: first.status, second: second.status, reason: (await second.json()).reason, budget: budget.status, startFailure: failed.status, reservation: (await failed.json()).reservation };   // reachable agent, no record: the existing rule releases
  });

  // ---- CR-1/CR-2 corrections: repeated revision lineage and the role of revision notes ----------------------------------------------------
  await scenario("CR-1/CR-2 upload -> revision 1 -> revision 2: recorded sources only (never the earlier version), no notes as a previous version; exact identities",
    { fixed: { http: 202, staged: [["ev.txt", "sha-e", "source document"], ["draft.docx", "r", "previous version"], ["selected-findings.json", true, "owner-selected findings to apply"]],
      lineage: { mode: "run", parentIsRev1: true, base: [["draft.docx", "r", "run_artifact", true]], sources: [["ev.txt", "sha-e", "evidence"]] },
      closureOfRev2: [["ev.txt", "source document"], ["draft.docx", "artifact under review"], ["before-revision__draft.docx", "version before revision (reference only; not under review)"],
        ["owner-decisions.json", "owner decisions (approved scope; not under review)"], ["reviser-claims__revision-notes.md", "reviser's claimed changes (execution claims, not proof)"]],
      notesFindingRefused: 409 } }, async () => {
    const c = await revisedUpload();
    const J2 = "judge-44444444-4444-4444-8444-444444444444";
    await post(c.env, `/api/studio/cases/${c.id}/judge`, { runId: c.rid });   // independent review of revision 1 (records the reservation)
    const jr = (await c.L.view()).runs.find((r) => r.role === "judge" && r.parentRunId === c.rid);
    await c.L.settle(jr.runId, { costUsd: 0.1, started: true, outcome: "collected" });
    c.env.__objects.fkey = JSON.stringify({ findings: [{ id: "F-01", category: "format_defect", severity: "minor", problem: "p", artifact: "draft.docx", affectedLocations: [{ location: "x", correction: "y" }] },
      { id: "F-02", category: "format_defect", severity: "minor", problem: "p", artifact: "revision-notes.md", affectedLocations: [{ location: "x", correction: "y" }] }] });
    c.started.length = 0;
    const r = await post(c.env, `/api/studio/cases/${c.id}/revise`, { baseRunId: c.rid, judgeRunId: jr.runId, findingsSha256: "f", decisions: [{ id: "JF-01", decision: "accepted", modify: [0] }] });
    const notesFinding = await post(c.env, `/api/studio/cases/${c.id}/revise`, { baseRunId: c.rid, judgeRunId: jr.runId, findingsSha256: "f", decisions: [{ id: "JF-02", decision: "accepted", modify: [0] }] });
    const st = c.started[0];
    const rev2 = (await c.L.view()).runs.find((x) => x.runId === st.runId);
    await c.L.settle(rev2.runId, { costUsd: 0.1, started: true, outcome: "collected" });
    c.started.length = 0;
    await post(c.env, `/api/studio/cases/${c.id}/judge`, { runId: rev2.runId, reviewMode: "closure" });
    const ri = rev2.revisionInputs;
    return { http: r.status, staged: st.req.inputs.map((i) => [i.name, i.name === "selected-findings.json" ? /^[0-9a-f]{64}$/.test(i.expectedSha256) : i.expectedSha256, i.role]),
      lineage: { mode: ri.mode, parentIsRev1: st.opts.parentRunId === c.rid, base: ri.base.map((b) => [b.name, b.sha256, b.origin, b.runId === c.rid]), sources: ri.sources.map((x) => [x.name, x.sha256, x.role]) },
      closureOfRev2: c.started[0].req.inputs.map((i) => [i.name, i.role]), notesFindingRefused: notesFinding.status };
  });

  await scenario("CR-1 a recorded source of the base revision that changed or disappeared is refused before any reservation or stored selection",
    { fixed: { changed: 409, missing: 409, newRuns: 0, storedSelections: 0 } }, async () => {
    const { env, id, L } = await (async () => { const e = s1Env({ findings: JSON.stringify({ findings: [{ id: "F-01", category: "format_defect", severity: "minor", problem: "p", artifact: "draft.docx", affectedLocations: [{ location: "x", correction: "y" }] }] }) }); keepPuts(e.env); return { ...e, ...(await s1Case(e.env)) }; })();
    const mk = async (rid, jid, sources) => {
      await L.reserve({ runId: rid, role: "revision", label: rid, parentRunId: "x", instructions: "i", revisionInputs: { mode: "uploaded", schema: "decisions", judgeRunId: "x", findingsSha256: "f", base: [], sources, decisions: { key: "k", sha256: "s" }, approved: [] } }, lim);
      await L.settle(rid, { costUsd: 0, started: true, outcome: "collected" });
      await L.reserve({ runId: jid, role: "judge", label: jid, parentRunId: rid }, lim); await L.settle(jid, { costUsd: 0, started: true, outcome: "collected" });
    };
    env.MIRA_BUDGET_TASK_USD = "9";
    await mk("rev-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "judge-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", [{ name: "ev.txt", sha256: "old-digest", role: "evidence" }]);
    await mk("rev-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "judge-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", [{ name: "gone.txt", sha256: "x", role: "reference" }]);
    const before = (await L.view()).runs.length;
    const go = (b, j) => post(env, `/api/studio/cases/${id}/revise`, { baseRunId: b, judgeRunId: j, findingsSha256: "f", decisions: [{ id: "JF-01", decision: "accepted", modify: [0] }] }).then((r) => r.status);
    return { changed: await go("rev-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "judge-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"), missing: await go("rev-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "judge-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"),
      newRuns: (await L.view()).runs.length - before, storedSelections: (env.__puts ?? []).length };
  });

  await scenario("CR-2 legacy revision base: revision-notes.md is not a previous version; a Writer base still passes all its deliverables unchanged",
    { fixed: { legacyFromRevision: [["a.docx", "source document"], ["draft.docx", "previous version"], ["selected-findings.json", "owner-selected findings to apply"]],
      fromWriter: [["a.docx", "source document"], ["tpl.docx", "template (blank institutional form)"], ["draft.docx", "previous version"], ["notes.md", "previous version"], ["selected-findings.json", "owner-selected findings to apply"]] } }, async () => {
    const a = s1Env({ findings: JSON.stringify({ findings: [F("F-01")] }) }); const ca = await runCase(a.env);
    await ca.L.reserve({ runId: RID, role: "revision", label: "rev", parentRunId: "W", instructions: "write it", inputNames: ["a.docx", "draft.docx", "notes.md", "selected-findings.json"] }, lim);
    await ca.L.settle(RID, { costUsd: 0.1, started: true, outcome: "collected" });
    await ca.L.reserve({ runId: JID, role: "judge", label: "j", parentRunId: RID }, lim); await ca.L.settle(JID, { costUsd: 0.1, started: true, outcome: "collected" });
    await post(a.env, `/api/studio/cases/${ca.id}/revise`, { baseRunId: RID, judgeRunId: JID, applyIds: ["JF-01"], rejectIds: [] });
    const b = s1Env({ findings: JSON.stringify({ findings: [F("F-01")] }) }); const cb = await runCase(b.env);
    await cb.L.reserve({ runId: JID, role: "judge", label: "j", parentRunId: "W" }, lim); await cb.L.settle(JID, { costUsd: 0.1, started: true, outcome: "collected" });
    await post(b.env, `/api/studio/cases/${cb.id}/revise`, { baseRunId: "W", judgeRunId: JID, applyIds: ["JF-01"], rejectIds: [] });
    return { legacyFromRevision: a.started[0].req.inputs.map((i) => [i.name, i.role]), fromWriter: b.started[0].req.inputs.map((i) => [i.name, i.role]) };
  });


  // S2 follow-up: a paid revision runs only under the server-resolved authorization the owner confirmed (digest of the staged selected-findings.json)
  const paid = (env) => Object.assign(env, { MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true", ANTHROPIC_API_KEY: "stub" });
  const digestOf = (text) => createHash("sha256").update(text).digest("hex");
  await scenario("S2 paid uploaded revision: the confirmation carries the resolved summary and the digest of the record to be staged; only a matching confirm starts, once",
    { fixed: { first: 409, summary: { binding: { judgeRunId: "judge-11111111-1111-4111-8111-111111111111", review: "initial", base: [{ name: "a.docx", sha256: "0" }], baseOrigin: { kind: "case_file" } }, // readiness F3
      approvedChanges: [{ id: "JF-01", ref: "judge-11111111-1111-4111-8111-111111111111#JF-01", scope: "locations", locations: [{ index: 1, location: "section 4" }], instruction: "keep the sentence, change only the date" }],
      acceptedWithoutModification: ["JF-02"], rejected: ["JF-03"], deferred: ["JF-04"], undecided: ["JF-05"] }, digestIsStoredRecord: true, noDigest: [409, true], changed: [409, true, null],
      startedBeforeMatch: 0, reservedBeforeMatch: 0, match: 202, started: 1, stagedDigest: true, ledgerDigest: true } }, async () => {
    const { env, started, id, L } = await uploadCase(); paid(env);
    const r1 = await post(env, `/api/studio/cases/${id}/revise`, reviseBody());
    const b1 = await r1.json();
    const stored = (env.__puts ?? []).filter((k) => /selected-findings/.test(k)).map((k) => env.__objects[k]);
    const noDigest = await (await post(env, `/api/studio/cases/${id}/revise`, reviseBody({ confirmPaid: true }))).json();
    const changedBody = reviseBody({ confirmPaid: true, confirmedAuthorizationSha256: b1.authorization.sha256, decisions: [{ ...DEC[0], instruction: "something else" }, ...DEC.slice(1)] });
    const changed = await (await post(env, `/api/studio/cases/${id}/revise`, changedBody)).json();
    const startedBeforeMatch = started.length, reservedBeforeMatch = (await L.view()).runs.filter((r) => r.role === "revision").length;
    const ok = await post(env, `/api/studio/cases/${id}/revise`, reviseBody({ confirmPaid: true, confirmedAuthorizationSha256: b1.authorization.sha256 }));
    const ri = (await L.view()).runs.find((r) => r.role === "revision").revisionInputs;
    return { first: r1.status, summary: b1.authorization.summary, digestIsStoredRecord: digestOf(stored[0]) === b1.authorization.sha256,
      noDigest: [409, noDigest.stale], changed: [409, changed.stale, changed.authorization.summary.approvedChanges[0].instruction === "something else" ? null : "old"],
      startedBeforeMatch, reservedBeforeMatch, match: ok.status, started: started.length,
      stagedDigest: started[0].req.inputs.find((i) => i.name === "selected-findings.json").expectedSha256 === b1.authorization.sha256, ledgerDigest: ri.decisions.sha256 === b1.authorization.sha256 };
  });

  await scenario("S2 paid Writer-based revision: decisions and the legacy selection are bound the same way; echo needs no confirmation",
    { fixed: { decisions: [409, true, 202], legacy: [409, { legacy: true, binding: { judgeRunId: "judge-11111111-1111-4111-8111-111111111111", review: "run", base: [{ name: "draft.docx", sha256: "d" }, { name: "notes.md", sha256: "n" }], baseOrigin: { kind: "run_output", runId: "W", role: "writer" } }, applied: ["JF-01"], rejected: [], notes: "n" }, 409, 202], echo: 202 } }, async () => {
    const run = async () => { const e = s1Env({ findings: JSON.stringify({ findings: [{ ...JSON.parse(S2F).findings[0], artifact: "draft.docx" }] }) }); keepPuts(e.env); const c = await runCase(e.env);
      await c.L.reserve({ runId: JID, role: "judge", label: "judge of W", parentRunId: "W" }, lim); await c.L.settle(JID, { costUsd: 0.1, started: true, outcome: "collected" }); return { ...e, ...c }; };
    const a = await run(); paid(a.env);
    const db = { baseRunId: "W", judgeRunId: JID, findingsSha256: "f", decisions: [{ id: "JF-01", decision: "accepted", modify: [0] }] };
    const d1 = await post(a.env, `/api/studio/cases/${a.id}/revise`, db); const d1b = await d1.json();
    const d2 = await post(a.env, `/api/studio/cases/${a.id}/revise`, { ...db, confirmPaid: true, confirmedAuthorizationSha256: d1b.authorization.sha256 });
    const b = await run(); paid(b.env);
    const lb = { baseRunId: "W", judgeRunId: JID, applyIds: ["JF-01"], rejectIds: [], notes: "n" };
    const l1 = await post(b.env, `/api/studio/cases/${b.id}/revise`, lb); const l1b = await l1.json();
    const l2 = await post(b.env, `/api/studio/cases/${b.id}/revise`, { ...lb, notes: "changed", confirmPaid: true, confirmedAuthorizationSha256: l1b.authorization.sha256 });
    const l3 = await post(b.env, `/api/studio/cases/${b.id}/revise`, { ...lb, confirmPaid: true, confirmedAuthorizationSha256: l1b.authorization.sha256 });
    const c = await run();
    const e1 = await post(c.env, `/api/studio/cases/${c.id}/revise`, db);
    return { decisions: [d1.status, typeof d1b.authorization.sha256 === "string", d2.status], legacy: [l1.status, l1b.authorization.summary, l2.status, l3.status], echo: e1.status };
  });

  // ---- S3: owner-direct Direct Evidence pinning, exact output bindings, the reservation audit, and revision template inheritance ----
  const s3Case = async (env) => {
    const c = await s1Case(env);   // a.docx, b.docx, tpl.docx (template, sha-t), ev.txt (evidence), huge.pdf (101 MiB)
    const ack = await c.L.ack();
    await c.L.addFile(ack.ackId, { name: "tpl2.docx", key: "kt2", size: 3, sha256: "sha-t2", role: "template" });
    return c;
  };
  const sha = (text) => createHash("sha256").update(text).digest("hex");
  const TPL = "template to complete (blank institutional form)";

  await scenario("S3 owner-direct: every input pinned by digest; one template is a labelled inference; the reservation records the plan, not staging",
    { fixed: { http: 202, pinned: [["a.docx", "0"], ["tpl.docx", "sha-t"]], outputs: { mode: "inferred", template: "tpl.docx", templateSha256: "sha-t", basis: "single-template" },
      audit: { schema: "mira.run-audit/1", recordedAt: "reservation", instructionsOk: true, inputs: [["a.docx", "0", "", "owner-selected"], ["tpl.docx", "sha-t", TPL, "owner-selected"]] },
      ledgerInstructions: "Write the letter.", view: "not_staged" } }, async () => {
    const { env, started } = s1Env();
    const { id, L } = await s3Case(env);
    const r = await post(env, `/api/studio/cases/${id}/runs`, { task: "custom-document-task", instructions: "Write the letter.", files: ["a.docx", "tpl.docx"] });
    const entry = (await L.view()).runs[0];
    env.DocumentAgent.getByName = () => ({ status: async () => ({ runId: entry.runId, status: "staging", inputs: [], artifacts: [], usage: { live: null, sessionLog: null }, timings: { createdAt: 1 }, runtime: "echo", execution: { status: "pending" } }) });
    const view = await get(env, `/api/studio/cases/${id}/runs/${entry.runId}`);
    return { http: r.status, pinned: started[0].req.inputs.map((i) => [i.name, i.expectedSha256]), outputs: started[0].req.outputs,
      audit: { schema: entry.audit.schema, recordedAt: entry.audit.recordedAt, instructionsOk: entry.audit.instructionsSha256 === sha("Write the letter."),
        inputs: entry.audit.inputs.map((i) => [i.name, i.sha256, i.role, i.origin]) }, ledgerInstructions: entry.instructions, view: view.audit.staging.state };
  });

  await scenario("S3 owner-direct: several templates need declared outputs; declared outputs bind each output to its own template and reach the Writer; refusals happen before any reservation",
    { fixed: { ambiguous: [400, ["tpl.docx", "tpl2.docx"]], bound: 202, bindings: [["letter.docx", "tpl.docx", "sha-t"], ["log.docx", "tpl2.docx", "sha-t2"], ["summary.md", null, null]],
      writerTold: true, ledgerKeepsOwnerText: true, sentDigestRecorded: true, badTemplate: 400, dupOutput: 400, tooLarge: 400, dupFile: 400, reservedByRefusals: 1, startedByRefusals: 1 } }, async () => {
    const { env, started } = s1Env();
    const { id, L } = await s3Case(env);
    const files = ["a.docx", "tpl.docx", "tpl2.docx"];
    const amb = await post(env, `/api/studio/cases/${id}/runs`, { task: "custom-document-task", instructions: "Write both.", files });
    const outputs = [{ name: "letter.docx", template: "tpl.docx" }, { name: "log.docx", template: "tpl2.docx" }, { name: "summary.md", template: null }];
    const ok = await post(env, `/api/studio/cases/${id}/runs`, { task: "custom-document-task", instructions: "Write both.", files, outputs });
    const entry = (await L.view()).runs[0];
    const req = started[0].req;
    const bad = await post(env, `/api/studio/cases/${id}/runs`, { task: "custom-document-task", instructions: "x", files, outputs: [{ name: "letter.docx", template: "ev.txt" }] });
    const dup = await post(env, `/api/studio/cases/${id}/runs`, { task: "custom-document-task", instructions: "x", files, outputs: [{ name: "a2.docx", template: null }, { name: "A2.docx", template: null }] });
    const big = await post(env, `/api/studio/cases/${id}/runs`, { task: "custom-document-task", instructions: "x", files: ["a.docx", "huge.pdf"] });
    const dupFile = await post(env, `/api/studio/cases/${id}/runs`, { task: "custom-document-task", instructions: "x", files: ["a.docx", "a.docx"] });
    return { ambiguous: [amb.status, (await amb.json()).files], bound: ok.status, bindings: req.outputs.bindings.map((b) => [b.name, b.template, b.templateSha256]),
      writerTold: /Save exactly these outputs/.test(req.instructions) && req.instructions.includes('"output":"log.docx","template":"tpl2.docx"'),
      ledgerKeepsOwnerText: entry.instructions === "Write both.", sentDigestRecorded: entry.audit.instructionsSha256 === sha(req.instructions),
      badTemplate: bad.status, dupOutput: dup.status, tooLarge: big.status, dupFile: dupFile.status, reservedByRefusals: (await L.view()).runs.length, startedByRefusals: started.length };
  });

  await scenario("S3 paid owner-direct: the confirmation shows the output plan as display only (no digest binding is claimed); echo needs none",
    { fixed: { first: 409, shown: "bound", authorization: false, confirmed: 202 } }, async () => {
    const { env } = s1Env(); paid(env);
    const { id } = await s3Case(env);
    const body = { task: "custom-document-task", instructions: "Write.", files: ["a.docx", "tpl.docx"], outputs: [{ name: "letter.docx", template: "tpl.docx" }] };
    const r1 = await post(env, `/api/studio/cases/${id}/runs`, body); const b1 = await r1.json();
    const r2 = await post(env, `/api/studio/cases/${id}/runs`, { ...body, confirmPaid: true });
    return { first: r1.status, shown: b1.outputs.mode, authorization: "authorization" in b1, confirmed: r2.status };
  });

  await scenario("S3 revision: an uploaded original with one template is resolved and labelled (not historical); several templates without a recorded binding are refused before the decisions record is stored; S2 records unchanged",
    { fixed: { one: [202, { mode: "inferred", template: "tpl.docx", templateSha256: "sha-t", basis: "resolved-at-revision" }], selectionUnchanged: true, two: [409, ["tpl.docx", "tpl2.docx"]], storedOnRefusal: 0, startedOnRefusal: 0 } }, async () => {
    const a = await uploadCase({ sources: [{ name: "ev.txt", sha256: "sha-e", role: "evidence" }, { name: "tpl.docx", sha256: "sha-t", role: "template" }] });
    const r1 = await post(a.env, `/api/studio/cases/${a.id}/revise`, reviseBody());
    const sel = selection(a.env);
    const ack = await a.L.ack();
    const b = await uploadCase({ sources: [{ name: "ev.txt", sha256: "sha-e", role: "evidence" }, { name: "tpl.docx", sha256: "sha-t", role: "template" }, { name: "tpl2.docx", sha256: "sha-t2", role: "template" }] });
    const ack2 = await b.L.ack(); await b.L.addFile(ack2.ackId, { name: "tpl2.docx", key: "kt2", size: 3, sha256: "sha-t2", role: "template" });
    const r2 = await post(b.env, `/api/studio/cases/${b.id}/revise`, reviseBody());
    void ack;
    return { one: [r1.status, a.started[0].req.outputs], selectionUnchanged: sel.schema === "mira.selected-findings/2" && !("outputs" in sel) && Object.keys(sel.binding).join() === "judgeRunId,findingsSha256,mode,base" && !/tpl\.docx|resolved-at-revision|templateSha256/.test(JSON.stringify(sel)),
      two: [r2.status, (await r2.json()).files], storedOnRefusal: (b.env.__puts ?? []).filter((k) => /selected-findings/.test(k)).length, startedOnRefusal: b.started.length };
  });

  await scenario("S3 revision of a run with recorded exact bindings inherits them, re-checked against the pinned template; a changed template is refused as stale",
    { fixed: { inherited: [202, { mode: "bound", bindings: [{ name: "draft.docx", template: "tpl.docx", templateSha256: "sha-t", basis: "inherited" }] }], stale: [409, ["tpl.docx"]] } }, async () => {
    const mk = async () => {
      const e = s1Env({ findings: JSON.stringify({ findings: [{ ...JSON.parse(S2F).findings[0], artifact: "draft.docx" }] }) }); keepPuts(e.env);
      const c = await s3Case(e.env);
      await c.L.reserve({ runId: "W", role: "writer", label: "w", task: "custom-document-task", instructions: "write it", inputNames: ["a.docx", "tpl.docx", "tpl2.docx"],
        audit: { schema: "mira.run-audit/1", recordedAt: "reservation", instructionsSha256: "x", inputs: [],
          outputs: { mode: "bound", bindings: [{ name: "draft.docx", template: "tpl.docx", templateSha256: "sha-t", basis: "declared" }, { name: "other.docx", template: "tpl2.docx", templateSha256: "sha-t2", basis: "declared" }] } } }, lim);
      await c.L.settle("W", { costUsd: 0.1, started: true, outcome: "collected" });
      await c.L.reserve({ runId: JID, role: "judge", label: "judge of W", parentRunId: "W" }, lim); await c.L.settle(JID, { costUsd: 0.1, started: true, outcome: "collected" });
      return { ...e, ...c };
    };
    const body = { baseRunId: "W", judgeRunId: JID, findingsSha256: "f", decisions: [{ id: "JF-01", decision: "accepted", modify: [0] }] };
    const a = await mk();
    const r1 = await post(a.env, `/api/studio/cases/${a.id}/revise`, body);
    const b = await mk();
    // the template the base was bound to now has a different digest in the case view the route reads
    const st = await b.L.view(); const t = st.files.find((f) => f.name === "tpl.docx"); if (t) t.sha256 = "sha-changed";
    b.L.view = async () => st;
    const r2 = await post(b.env, `/api/studio/cases/${b.id}/revise`, body);
    return { inherited: [r1.status, a.started[0]?.req.outputs], stale: [r2.status, (await r2.json()).files] };
  });

}

// ---- prebuilt agent images (owner decision 2026-12-03): the role's custom image, or a refusal; never a silent fallback to runtime setup
if (VARIANT === "fixed") {
  const { skillsDigest } = await imp("src/runtime/agent-image.ts");
  const images = { writer: "registry.example/mira-agent-writer@sha256:" + "a".repeat(64), judge: "registry.example/mira-agent-judge@sha256:" + "b".repeat(64), reader: "r" };
  const declared = JSON.stringify({ writer: await skillsDigest("writer"), judge: await skillsDigest("judge") });
  const mk = (env) => makeAgent({ MIRA_AGENT_IMAGES: "prebuilt", MIRA_AGENT_IMAGE_SKILLS: declared, ...env });
  const imageOf = (name, env = {}) => {
    const ctx = { id: { name }, storage: { get: async () => undefined, put: async () => {} }, waitUntil: () => {}, container: { running: false, images }, exports: { ContainerEgress: {} } };
    return new DocumentAgent(ctx, { MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_AGENT_IMAGES: "prebuilt", ...env }).harness.opts.agent.image;
  };
  await scenario("IMG role images: writer and revision use the writer image, judge the judge image; off keeps the managed setup", {
    fixed: { writer: images.writer, revision: images.writer, judge: images.judge, off: "stub" }
  }, async () => ({ writer: imageOf("run-1").image, revision: imageOf("rev-1").image, judge: imageOf("judge-1").image, off: imageOf("run-1", { MIRA_AGENT_IMAGES: "" }) }));
  await scenario("IMG a stale declared Skills digest, or a missing role image, refuses the run before any container or model work", {
    fixed: { stale: ["refused", false, true], missing: ["refused", false, true], ok: ["staging", true] }
  }, async () => {
    const run = async (env, imgs) => {
      CALLS.length = 0;
      const m = mk(env); m.ctx.container.images = imgs;
      const rec = await m.agent.start("run-1", REQ, { studio: { caseId: "c1", limitUsd: 1 } }); await Promise.allSettled(m.bg);
      return [rec.status, CALLS.some((c) => c[0] === "submit"), ...(rec.status === "refused" ? [/image/.test(JSON.stringify(rec))] : [])];
    };
    return { stale: await run({ MIRA_AGENT_IMAGE_SKILLS: JSON.stringify({ writer: "0".repeat(64) }) }, images), missing: await run({}, { judge: images.judge }), ok: await run({}, images) };
  });
}

// ---- cancellation while the container or prompt has not started (2026-12-04): owner abort must end the run at once, settle once, and never let a late start continue it
if (VARIANT === "fixed") {
  const waiting = async (name, over = {}) => {
    const m = makeAgent({}, name);
    globalThis.__harness = { pending: [{ operationId: name, status: "queued" }], abortWithdraws: true, ...over }; // abortWithdraws: the harness drops the withdrawn operation, as the real one does
    settleLog.length = 0;
    const started = m.agent.startStudio(name, REQ, { caseId: "case-x", limitUsd: 1 });
    return { ...m, started };
  };
  const ended = async (m, name) => { const r = await m.s.api.get("run"); return { status: r?.status, outcome: r?.outcome, execution: r?.execution, settles: settleLog.length, settle: settleLog[0] ? { runId: settleLog[0][0], ...settleLog[0][1] } : null, withdrew: CALLS.some((c) => c[0] === "abort" && c[1] === name) }; };
  for (const name of ["run-1", "judge-j1", "rev-r1"]) {
    await scenario(`cancel before start: ${name} (Writer, Judge and Revision share one path) ends at once, settles $0 once, withdraws the queued prompt`, { fixed: {
      status: "settled", outcome: "aborted", execution: { status: "unanswered", reason: "aborted" }, settles: 1,
      settle: { runId: name, costUsd: 0, started: false, uncertain: false, outcome: "aborted_before_start" }, withdrew: true, aborted: true, promptly: true, bgDone: true } }, async () => {
      const m = await waiting(name);
      await m.started;
      const t0 = Date.now();
      const aborted = await m.agent.abort();
      await Promise.allSettled(m.bg); // the staging loop observes the terminal record and returns
      return { ...(await ended(m, name)), aborted, promptly: Date.now() - t0 < 3000, bgDone: true };
    });
  }
  // Readiness review finding 1 (2026-12-04): the prompt is delivered (operation "running") while the owner's cancellation is withdrawing it.
  // The staging loop sees "running" and stages; the cancellation must not settle the run as never executed, and no stale save may
  // overwrite a terminal record. Delivery evidence: the harness appends "<operationId>:user" to the transcript when the operation starts.
  await scenario("race: prompt delivered while the cancellation withdraws it -> not settled as never run, record never overwritten, delivery timestamp kept", { fixed: {
    settles: 1, neverRanSettle: false, settle: [true, true, "container_lost"], finalTerminal: true, overwrittenAfterTerminal: false, runningObservedAt: false, cancel: true } }, async () => {
    const name = "run-1";
    const m = makeAgent({}, name);
    let openAbort, openExec, openWait;
    const abortGate = new Promise((r) => { openAbort = r; }), execGate = new Promise((r) => { openExec = r; }), waitGate = new Promise((r) => { openWait = r; });
    let execs = 0;
    const empty = () => new ReadableStream({ start(c) { c.close(); } });
    m.ctx.container = { running: true, exec: async () => { if (execs++ === 0) await execGate; return { stdout: empty(), stderr: empty(), exitCode: Promise.resolve(0), stdin: new WritableStream() }; } };
    globalThis.__harness = { pending: [{ operationId: name, status: "queued" }], abortWithdraws: true, abortGate, waitGate, result: { status: "unanswered", reason: "aborted" } };
    settleLog.length = 0;
    await m.agent.startStudio(name, REQ, { caseId: "case-x", limitUsd: 1 });
    const cancel = m.agent.abort();                                        // reads "queued", then blocks inside the withdrawal
    await new Promise((r) => setTimeout(r, 50));
    globalThis.__harness.pending = [{ operationId: name, status: "running" }]; // the daemon starts the prompt before the abort reaches it
    globalThis.__harness.messages = [{ id: `${name}:user`, role: "user", parts: [], operationId: name }];
    await new Promise((r) => setTimeout(r, 1200));                         // the staging loop polls, sees "running" and begins staging (held at the first exec)
    openAbort();                                                           // the abort reaches the running prompt: it settles and leaves the open list
    const cancelled = await cancel;
    const afterCancel = await m.s.api.get("run");
    openExec();                                                            // staging completes after the cancellation
    await new Promise((r) => setTimeout(r, 100));
    const afterStage = await m.s.api.get("run");
    m.ctx.container.running = false;                                       // container gone before collection: execution evidence unknown
    openWait();
    await Promise.allSettled(m.bg);
    const final = await m.s.api.get("run");
    const term = (r) => !!r?.outcome;
    // runningObservedAt stays absent here: the poll never saw the operation running (delivery is established from the transcript instead)
    return { settles: settleLog.length, neverRanSettle: settleLog.some((x) => x[1].started === false && x[1].costUsd === 0),
      settle: settleLog[0] ? [settleLog[0][1].started, settleLog[0][1].uncertain, settleLog[0][1].outcome] : null,
      finalTerminal: term(final), overwrittenAfterTerminal: term(afterCancel) && !term(afterStage), runningObservedAt: !!final?.timings?.runningObservedAt, cancel: cancelled === true };
  });
  await scenario("race: the staging loop's poll is already in flight when the cancellation starts; it sees the delivered prompt and stages -> no never-ran settlement, the terminal record is not overwritten", { fixed: {
    neverRanSettle: false, settles: 1, settle: [true, true, "container_lost"], overwrittenAfterTerminal: false, finalTerminal: true, runningObservedAt: true } }, async () => {
    const name = "run-1";
    const m = makeAgent({}, name);
    let openPoll, openAbort, openExec, openWait;
    const pollGate = new Promise((r) => { openPoll = r; }), abortGate = new Promise((r) => { openAbort = r; }), execGate = new Promise((r) => { openExec = r; }), waitGate = new Promise((r) => { openWait = r; });
    let execs = 0;
    const empty = () => new ReadableStream({ start(c) { c.close(); } });
    m.ctx.container = { running: true, exec: async () => { if (execs++ === 0) await execGate; return { stdout: empty(), stderr: empty(), exitCode: Promise.resolve(0), stdin: new WritableStream() }; } };
    globalThis.__harness = { pending: [{ operationId: name, status: "queued" }], abortWithdraws: true, abortGate, waitGate, result: { status: "unanswered", reason: "aborted" },
      // call 1: the staging loop's poll, answered late with the delivered prompt; call 2: the cancellation's first look, answered "queued" at once
      pendingQueue: [{ gate: pollGate, value: [{ operationId: name, status: "running" }] }, { value: [{ operationId: name, status: "queued" }] }] };
    settleLog.length = 0;
    await m.agent.startStudio(name, REQ, { caseId: "case-x", limitUsd: 1 });
    await new Promise((r) => setTimeout(r, 50));                          // the loop is now waiting inside its poll
    const cancel = m.agent.abort();                                        // reads "queued", then blocks inside the withdrawal
    await new Promise((r) => setTimeout(r, 50));
    globalThis.__harness.messages = [{ id: `${name}:user`, role: "user", parts: [], operationId: name }]; // the daemon started the prompt
    globalThis.__harness.pending = [{ operationId: name, status: "running" }];
    openPoll();                                                            // the loop learns "running", marks it and starts staging (held at the first exec)
    await new Promise((r) => setTimeout(r, 50));
    openAbort();                                                           // the abort reaches the running prompt: it settles and leaves the open list
    await cancel;
    const afterCancel = await m.s.api.get("run");
    openExec();
    await new Promise((r) => setTimeout(r, 100));
    const afterStage = await m.s.api.get("run");
    m.ctx.container.running = false;
    openWait();
    await Promise.allSettled(m.bg);
    const final = await m.s.api.get("run");
    const term = (r) => !!r?.outcome;
    return { neverRanSettle: settleLog.some((x) => x[1].started === false && x[1].costUsd === 0), settles: settleLog.length,
      settle: settleLog[0] ? [settleLog[0][1].started, settleLog[0][1].uncertain, settleLog[0][1].outcome] : null, overwrittenAfterTerminal: term(afterCancel) && !term(afterStage),
      finalTerminal: term(final), runningObservedAt: !!final?.timings?.runningObservedAt };
  });
  // Final F1 correction (2026-12-04): the prompt was sent to a launched container, whose daemon may have started it, but its start frame has
  // not been processed. The cancellation sees "queued", withdraws it (the harness settles it locally at once), and finds neither a running
  // operation nor a transcript entry. Non-delivery is not established: the run must not be settled as never executed.
  await scenario("race: prompt in flight to a launched container, start not yet processed; withdrawal leaves no pending or transcript evidence -> not settled as never run", { fixed: {
    neverRanSettle: false, settles: 1, settle: [true, true, "container_lost"], finalTerminal: true, cancel: true, transcriptEmpty: true } }, async () => {
    const name = "run-1";
    const m = makeAgent({}, name);
    let openWait;
    const waitGate = new Promise((r) => { openWait = r; });
    m.ctx.container = { running: true, exec: async () => { throw new Error("not reached"); } };
    globalThis.__harness = { pending: [{ operationId: name, status: "queued" }], abortWithdraws: true, waitGate, result: { status: "unanswered", reason: "aborted" },
      runtimeId: "rt-1", containerRunning: true, messages: [] }; // a container was launched for this run; the prompt may have reached its daemon
    settleLog.length = 0;
    await m.agent.startStudio(name, REQ, { caseId: "case-x", limitUsd: 1 });
    await new Promise((r) => setTimeout(r, 50));
    const cancelled = await m.agent.abort();                               // reads "queued", withdraws: pending and transcript both empty
    m.ctx.container.running = false; globalThis.__harness.containerRunning = false; // stopped by the cancellation
    openWait();
    await Promise.allSettled(m.bg);
    const final = await m.s.api.get("run");
    return { neverRanSettle: settleLog.some((x) => x[1].started === false && x[1].costUsd === 0), settles: settleLog.length,
      settle: settleLog[0] ? [settleLog[0][1].started, settleLog[0][1].uncertain, settleLog[0][1].outcome] : null, finalTerminal: !!final?.outcome, cancel: cancelled === true,
      transcriptEmpty: globalThis.__harness.messages.length === 0 };
  });
  await scenario("cancel before start: two concurrent cancellations settle once", { fixed: { settles: 1, outcome: "aborted", both: [true, true] } }, async () => {
    const m = await waiting("run-1");
    await m.started;
    const both = await Promise.all([m.agent.abort(), m.agent.abort()]);
    await Promise.allSettled(m.bg);
    const e = await ended(m, "run-1");
    return { settles: e.settles, outcome: e.outcome, both };
  });
  await scenario("race: the prompt reached the container (operation running) -> the running-execution path, no early settlement", { fixed: { outcome: null, status: "staging", settles: 0, abortAll: true, aborted: true } }, async () => {
    const m = makeAgent();
    globalThis.__harness = { pending: [{ operationId: "run-1", status: "running" }] };
    settleLog.length = 0;
    await m.s.api.put("run", claudeRec({ status: "staging", execution: { status: "pending" }, caseId: "case-x", limitUsd: 1, timings: { createdAt: 1, submittedAt: 2, harnessSubmitAt: 2 } }));
    const aborted = await m.agent.abort();
    const r = await m.s.api.get("run");
    return { outcome: r.outcome ?? null, status: r.status, settles: settleLog.length, abortAll: CALLS.some((c) => c[0] === "abort" && c[1] === undefined), aborted };
  });
  await scenario("race: inputs already staged (status running) -> not cancelled before start", { fixed: { status: "running", outcome: null, settles: 0 } }, async () => {
    const m = makeAgent();
    globalThis.__harness = { pending: [{ operationId: "run-1", status: "queued" }] };
    settleLog.length = 0;
    await m.s.api.put("run", claudeRec({ status: "running", execution: { status: "pending" }, caseId: "case-x", limitUsd: 1, timings: { createdAt: 1, submittedAt: 2, harnessSubmitAt: 2, stagedAt: 3 } }));
    await m.agent.abort();
    const r = await m.s.api.get("run");
    return { status: r.status, outcome: r.outcome ?? null, settles: settleLog.length };
  });
  await scenario("race: cancelled while harness.submit is still starting the container; the late submit failure cannot re-settle or overwrite", { fixed: { settles: 1, outcome: "aborted", lateStartReturned: "settled", settleOutcome: "aborted_before_start" } }, async () => {
    let release;
    const gate = new Promise((r) => { release = r; });
    const m = makeAgent();
    globalThis.__harness = { pending: [{ operationId: "run-1", status: "queued" }], abortWithdraws: true, submitGate: gate, submitThrows: "container start failed late" };
    settleLog.length = 0;
    const start = m.agent.startStudio("run-1", REQ, { caseId: "case-x", limitUsd: 1 }).then((r) => r.status, (e) => `threw:${e.message}`);
    await new Promise((r) => setTimeout(r, 20)); // start() is blocked inside submit; the run record already exists
    await m.agent.abort();
    release();
    const lateStartReturned = await start;
    await Promise.allSettled(m.bg);
    const r = await m.s.api.get("run");
    return { settles: settleLog.length, outcome: r.outcome, lateStartReturned, settleOutcome: settleLog[0]?.[1].outcome };
  });
  await scenario("late submit SUCCESS after cancellation: the run stays aborted, settles once, and the late prompt is withdrawn again", { fixed: { settles: 1, outcome: "aborted", lateStartReturned: "settled", withdrawCalls: 2 } }, async () => {
    let release;
    const gate = new Promise((r) => { release = r; });
    const m = makeAgent();
    globalThis.__harness = { pending: [{ operationId: "run-1", status: "queued" }], abortWithdraws: true, submitGate: gate };
    settleLog.length = 0;
    const start = m.agent.startStudio("run-1", REQ, { caseId: "case-x", limitUsd: 1 }).then((r) => r.status, (e) => `threw:${e.message}`);
    await new Promise((r) => setTimeout(r, 20));
    await m.agent.abort();
    globalThis.__harness.pending = [{ operationId: "run-1", status: "queued" }]; // the late enqueue re-creates the operation
    release();
    const lateStartReturned = await start;
    await Promise.allSettled(m.bg);
    const r = await m.s.api.get("run");
    return { settles: settleLog.length, outcome: r.outcome, lateStartReturned, withdrawCalls: CALLS.filter((c) => c[0] === "abort" && c[1] === "run-1").length };
  });
  await scenario("withdrawal NOT confirmed (the operation is still open): the run is not settled; once the harness withdraws it, one retry settles once", { fixed: { first: { returned: true, settles: 0, outcome: null, status: "staging", stops: 0 }, retry: { returned: true, settles: 1, outcome: "aborted" } } }, async () => {
    const m = await waiting("run-1", { abortWithdraws: false });
    await m.started;
    const returned = await m.agent.abort();
    const r1 = await m.s.api.get("run");
    const first = { returned, settles: settleLog.length, outcome: r1.outcome ?? null, status: r1.status, stops: CALLS.filter((c) => c[0] === "stop").length };
    globalThis.__harness.abortWithdraws = true;
    const returned2 = await m.agent.abort();
    await Promise.allSettled(m.bg);
    const r2 = await m.s.api.get("run");
    return { first, retry: { returned: returned2, settles: settleLog.length, outcome: r2.outcome } };
  });
  await scenario("withdrawal TIMES OUT (the harness hangs): the run stays open and unsettled; a later confirmed withdrawal settles once", { fixed: { hung: { settles: 0, outcome: null }, retry: { settles: 1, outcome: "aborted" } } }, async () => {
    const m = await waiting("run-1", { abortHangs: true });
    await m.started;
    await m.agent.abort(); // bounded: returns after the withdrawal wait, without settling
    const r1 = await m.s.api.get("run");
    const hung = { settles: settleLog.length, outcome: r1.outcome ?? null };
    globalThis.__harness.abortHangs = false; globalThis.__harness.abortWithdraws = true;
    await m.agent.abort();
    await Promise.allSettled(m.bg);
    const r2 = await m.s.api.get("run");
    return { hung, retry: { settles: settleLog.length, outcome: r2.outcome } };
  });
  await scenario("cancellation is honoured by the staging loop itself (abort recorded, no direct finish): ends without waiting for the deadline", { fixed: { outcome: "aborted", settles: 1, promptly: true } }, async () => {
    const m = await waiting("run-1");
    await m.started;
    await m.s.api.put("abortRequested", { at: Date.now() }); // e.g. the abort RPC was lost after recording the request
    const t0 = Date.now();
    await Promise.allSettled(m.bg);
    const r = await m.s.api.get("run");
    return { outcome: r.outcome, settles: settleLog.length, promptly: Date.now() - t0 < 3000 };
  });
}

// ---- staging deadline (2026-12-04): absolute from the persisted submission time, bounded harness calls, safe settlement
if (VARIANT === "fixed") {
  const { LIFECYCLE_TIMING } = await imp("src/agents/document-agent.ts");
  const STAGE = 20 * 60_000, DEFAULTS = { ...LIFECYCLE_TIMING };
  const stagingRun = async (submittedAgo, over = {}) => {
    const m = makeAgent();
    const t = Date.now() - submittedAgo;
    globalThis.__harness = { pending: [{ operationId: "run-1", status: "queued" }], abortWithdraws: true, ...over };
    settleLog.length = 0;
    await m.s.api.put("run", claudeRec({ status: "staging", execution: { status: "pending" }, caseId: "case-x", limitUsd: 1, timings: { createdAt: t, submittedAt: t, harnessSubmitAt: t } }));
    await m.s.api.put("stage", { files: [], brief: "", simulate: false });
    return m;
  };
  const view = async (m) => { const r = await m.s.api.get("run"); return { outcome: r.outcome ?? null, status: r.status, settles: settleLog.length, settle: settleLog[0] ? [settleLog[0][1].costUsd, settleLog[0][1].started, settleLog[0][1].uncertain, settleLog[0][1].outcome] : null }; };
  const fast = () => Object.assign(LIFECYCLE_TIMING, DEFAULTS, { withdrawMs: 150, harnessCallMs: 150, submitWaitMs: 100 });
  const restore = () => Object.assign(LIFECYCLE_TIMING, DEFAULTS);

  await scenario("deadline: a run submitted longer ago than the staging deadline ends at the first drive (new object, no fresh 20 minutes), settled $0 once", { fixed: { outcome: "not_started", status: "failed", settles: 1, settle: [0, false, false, "failed"], withdrew: true, promptly: true } }, async () => {
    fast();
    const m = await stagingRun(STAGE + 60_000);
    const t0 = Date.now();
    await m.agent.status(); await Promise.allSettled(m.bg);
    restore();
    return { ...(await view(m)), withdrew: CALLS.some((c) => c[0] === "abort" && c[1] === "run-1"), promptly: Date.now() - t0 < 3000 };
  });
  await scenario("deadline: repeated polling through NEW objects (eviction, loop re-entry) does not move it", { fixed: { outcome: "not_started", settles: 1, withinBound: true } }, async () => {
    fast();
    const m = await stagingRun(STAGE - 1500);
    const t0 = Date.now();
    let ended = null;
    while (Date.now() - t0 < 5000 && !ended) {
      const again = new DocumentAgent(m.ctx, m.env); // a fresh object each time: nothing in memory survives
      await again.status(); await new Promise((r) => setTimeout(r, 300));
      const r = await m.s.api.get("run"); if (r.outcome) ended = Date.now() - t0;
    }
    await Promise.allSettled(m.bg);
    restore();
    return { outcome: (await m.s.api.get("run")).outcome ?? null, settles: settleLog.length, withinBound: ended !== null && ended < 4000 };
  });
  await scenario("blocked harness: a hung pending() cannot hold the deadline handling; nothing is settled while the withdrawal is unconfirmed; once the harness answers (the withdrawn prompt is gone, no container) it settles once, conservatively as uncertain, never as a confirmed $0", { fixed: { hung: { returned: true, outcome: null, settles: 0 }, after: { outcome: "lost", settles: 1, settle: [null, true, true, "container_lost"] } } }, async () => {
    fast();
    const m = await stagingRun(STAGE + 60_000, { pendingHangs: true });
    const t0 = Date.now();
    await m.agent.status(); await Promise.allSettled(m.bg);
    const r1 = await m.s.api.get("run");
    const hung = { returned: Date.now() - t0 < 4000, outcome: r1.outcome ?? null, settles: settleLog.length };
    globalThis.__harness.pendingHangs = false;
    await m.agent.status(); await Promise.allSettled(m.bg);
    restore();
    const v = await view(m);
    return { hung, after: { outcome: v.outcome, settles: v.settles, settle: v.settle } };
  });
  await scenario("blocked harness with a recorded cancellation: unconfirmed while pending() hangs, then ended aborted, settled $0 once", { fixed: { hung: { outcome: null, settles: 0 }, after: { outcome: "aborted", settles: 1, settle: [0, false, false, "aborted_before_start"] } } }, async () => {
    fast();
    const m = await stagingRun(60_000, { pendingHangs: true });
    await m.s.api.put("abortRequested", { at: Date.now() });
    await m.agent.status(); await Promise.allSettled(m.bg);
    const r1 = await m.s.api.get("run");
    const hung = { outcome: r1.outcome ?? null, settles: settleLog.length };
    globalThis.__harness.pendingHangs = false;
    await m.agent.status(); await Promise.allSettled(m.bg);
    restore();
    const v = await view(m);
    return { hung, after: { outcome: v.outcome, settles: v.settles, settle: v.settle } };
  });
  await scenario("blocked submit: start() returns after the bound as accepted, the loop and guard run; a late submit failure is accounted once", { fixed: { returned: "staging", promptly: true, armedGuard: true, outcome: "failed", settles: 1 } }, async () => {
    fast();
    let release;
    const gate = new Promise((r) => { release = r; });
    const m = makeAgent();
    globalThis.__harness = { pending: [{ operationId: "run-1", status: "queued" }], abortWithdraws: true, submitGate: gate, submitThrows: "late start failure" };
    settleLog.length = 0;
    const t0 = Date.now();
    const rec = await m.agent.startStudio("run-1", REQ, { caseId: "case-x", limitUsd: 1 });
    const promptly = Date.now() - t0 < 3000;
    const armedGuard = JOBS.length > 0;
    release();
    await new Promise((r) => setTimeout(r, 100));
    const r = await m.s.api.get("run");
    // the staging loop observes the terminal record and returns
    await Promise.allSettled(m.bg);
    restore();
    return { returned: rec.status, promptly, armedGuard, outcome: r.outcome ?? null, settles: settleLog.length };
  });
  // Runtime continuity (ADR-61): the terminal outcome names the Worker version that recorded it, apart from the admitting version.
  await scenario("a run admitted under one Worker version and ended under another keeps both identities", { fixed: { admitted: "ver-1", settled: "ver-2", outcome: "failed" } }, async () => {
    fast();
    let release;
    const gate = new Promise((r) => { release = r; });
    const m = makeAgent({ CF_VERSION_METADATA: { id: "ver-1", tag: "t1" } });
    globalThis.__harness = { pending: [{ operationId: "run-1", status: "queued" }], abortWithdraws: true, submitGate: gate, submitThrows: "late start failure" };
    settleLog.length = 0;
    await m.agent.startStudio("run-1", REQ, { caseId: "case-x", limitUsd: 1 });
    m.agent.env.CF_VERSION_METADATA = { id: "ver-2", tag: "t2" };
    release();
    await new Promise((r) => setTimeout(r, 100));
    await Promise.allSettled(m.bg);
    const r = await m.s.api.get("run");
    restore();
    return { admitted: r.deployment?.workerVersionId ?? null, settled: r.settledWorkerVersionId ?? null, outcome: r.outcome ?? null };
  });
}

// ---- Closure corrections (closure verification of 16e88bf: CV-02, PF-02, PF-03, PF-08), against the real DocumentAgent
if (VARIANT === "fixed") {
  const TENANT = { orgId: "o-1", projectId: "p-1", userId: "u-1", conversationId: "c-1", inputPrefix: "org/o-1/d/" };
  const PKEY = "org/o-1/d/d-1/v-1/a.docx";
  const BIND = { caseId: "case-x", runId: "run-1" };
  const productAgent = (access) => {
    const calls = [];
    const m = makeAgent({ ...ECHO, MiraOrganization: { getByName: () => ({
      agentAccess: async (...a) => { calls.push(a[2]?.purpose); return access(a[2]?.purpose, calls); },
      recordAgentUse: async (...a) => { calls.push(`use:${a[2]?.kind}`); return { recorded: 1 }; } }) } });
    m.stub.current.view = async () => ({ id: "case-x", tenant: TENANT, files: [{ key: PKEY, ...SRC }], runs: [] });
    return { ...m, calls };
  };
  const PREQ = { ...REQ, inputs: [{ name: "a.docx", key: PKEY }] };
  // The complete admitted settings for makeAgent's environment (PF-08): derived as the Studio API derives them.
  const WS = await imp("src/runtime/writer-settings.ts").catch(() => null);
  const settingsOf = (env) => WS ? WS.writerSettings(env, "writer") : { runtime: "claude", model: "claude-sonnet-5-5" };
  const ADMITTED = { ...settingsOf(makeAgent().env), deadlineMs: 600_000 };

  await scenario("CV-02: a run whose dispatch authority was withdrawn (absent record) never starts, even when the dispatch arrives later", { fixed: { state: "withdrawn", outcome: "refused", withdrawn: true, submitted: false, again: "terminal" } }, async () => {
    const { agent, s, bg } = makeAgent();
    const w = await agent.withdrawDispatch(BIND);
    await agent.startStudio("run-1", REQ, { caseId: "case-x", limitUsd: 1 }).catch(() => undefined);
    await Promise.allSettled(bg);
    const rec = await s.api.get("run");
    return { state: w.state, outcome: rec?.outcome, withdrawn: /withdrawn/.test(rec?.execution?.reason ?? ""), submitted: CALLS.some((c) => c[0] === "submit"), again: (await agent.withdrawDispatch(BIND)).state };
  });
  await scenario("CV-02 interval: withdrawal committed while start() is reading its inputs (record not yet written) -> refused before dispatch", { fixed: { state: "withdrawn", outcome: "refused", submitted: false, staged: false } }, async () => {
    let w;
    const m = makeAgent({ MIRA_FILES: { get: async () => { w = await m.agent.withdrawDispatch(BIND); return { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }; }, put: async () => {}, head: async () => null, list: async () => ({ objects: [], truncated: false }) } });
    await m.agent.startStudio("run-1", REQ, { caseId: "case-x", limitUsd: 1 }).catch(() => undefined);
    await Promise.allSettled(m.bg);
    const rec = await m.s.api.get("run");
    return { state: w?.state, outcome: rec?.outcome, submitted: CALLS.some((c) => c[0] === "submit"), staged: !!(await m.s.api.get("stage")) };
  });
  await scenario("CV-02: a committed dispatch (stage written) or an existing record is never withdrawn", { fixed: { staged: "active", recorded: "active", terminal: "terminal" } }, async () => {
    const a = makeAgent(); await a.s.api.put("stage", { files: [] });
    const b = makeAgent(); await b.s.api.put("run", claudeRec({ status: "running", outcome: undefined }));
    const c = makeAgent(); await c.s.api.put("run", claudeRec({ outcome: "failed", status: "failed" }));
    return { staged: (await a.agent.withdrawDispatch(BIND)).state, recorded: (await b.agent.withdrawDispatch(BIND)).state, terminal: (await c.agent.withdrawDispatch(BIND)).state };
  });
  await scenario("PF-08: the agent runs only the admitted settings: a changed model is refused; the admitted deadline is recorded", { fixed: { changed: "refused", changedReason: true, deadlineMs: 600000 } }, async () => {
    const a = makeAgent();
    await a.agent.startStudio("run-1", REQ, { caseId: "case-x", limitUsd: 1, admitted: { ...ADMITTED, model: "claude-opus-5-5" } }).catch(() => undefined);
    await Promise.allSettled(a.bg);
    const r1 = await a.s.api.get("run");
    const b = makeAgent();
    await b.agent.startStudio("run-1", REQ, { caseId: "case-x", limitUsd: 1, admitted: ADMITTED }).catch(() => undefined);
    await Promise.allSettled(b.bg);
    const r2 = await b.s.api.get("run");
    return { changed: r1?.outcome, changedReason: /confirmed execution contract/.test(r1?.execution?.reason ?? ""), deadlineMs: r2?.deadlineMs };
  });
  await scenario("PF-02: operator abort and usage act only on a positively classified legacy run (absent or product record refused inside the agent)", { fixed: { absent: "threw", product: "threw", legacyUsage: "ok", aborts: 0 } }, async () => {
    const out = {};
    const a = makeAgent();
    out.absent = await a.agent.operatorAbort().then(() => "ran", () => "threw");
    const p = makeAgent();
    await p.s.api.put("run", claudeRec({ tenant: { ...TENANT }, status: "running", outcome: undefined }));
    out.product = await p.agent.operatorAbort().then(() => "ran", () => "threw");
    const l = makeAgent();
    l.stub.current.tenancy = async () => false;
    await l.s.api.put("run", claudeRec({}));
    out.legacyUsage = await l.agent.operatorUsage().then(() => "ok", (e) => `threw:${e.message}`);
    out.aborts = CALLS.filter((c) => c[0] === "abort").length;
    return out;
  });
  await scenario("PF-02 interleaving: a case whose ownership is not positively Studio (tenancy unknown) is refused by the agent", { fixed: { usage: "threw" } }, async () => {
    const l = makeAgent();
    l.stub.current.tenancy = async () => { throw new Error("unavailable"); };
    await l.s.api.put("run", claudeRec({}));
    return { usage: await l.agent.operatorUsage().then(() => "ok", () => "threw") };
  });
  await scenario("PF-03: a revocation after dispatch is enforced by the guard (writer.continue): cancellation intent is persisted and a queued prompt is withdrawn", { fixed: { purpose: "writer.continue", revoked: true, intent: "authorization_revoked", outcome: "aborted", settle: [0, false, false, "aborted_before_start"] } }, async () => {
    const m = productAgent(() => ({ ok: false, reason: "access to a source of this conversation was removed" }));
    globalThis.__harness = { pending: [{ operationId: "run-1", status: "queued" }], abortWithdraws: true };
    settleLog.length = 0;
    await m.s.api.put("run", claudeRec({ status: "staging", outcome: undefined, tenant: { ...TENANT }, execution: { status: "pending" }, timings: { createdAt: Date.now(), submittedAt: Date.now(), harnessSubmitAt: Date.now() } }));
    await m.agent.guard.onJob({});
    await Promise.allSettled(m.bg);
    const r = await m.s.api.get("run");
    return { purpose: m.calls[0], revoked: !!(await m.s.api.get("auth:revoked")), intent: (await m.s.api.get("abortRequested"))?.reason, outcome: r?.outcome ?? null, settle: settleLog[0]?.[1] ? [settleLog[0][1].costUsd, settleLog[0][1].started, !!settleLog[0][1].uncertain, settleLog[0][1].outcome] : settleLog[0] };
  });
  const stagingAgent = (revokeDuringRead) => {
    let revoked = false;
    const calls = [];
    const empty = () => new ReadableStream({ start(c) { c.close(); } });
    const m = makeAgent({ ...ECHO,
      MIRA_FILES: { get: async () => { if (revokeDuringRead && calls.includes("writer.stage")) revoked = true; return { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }; }, put: async () => {}, head: async () => null, list: async () => ({ objects: [], truncated: false }) },
      MiraOrganization: { getByName: () => ({
        agentAccess: async (...a) => { calls.push(a[2]?.purpose); return revoked ? { ok: false, reason: "access to a source of this conversation was removed" } : { ok: true }; },
        recordAgentUse: async (...a) => { calls.push(`use:${a[2]?.kind}`); return { recorded: 1 }; } }) } });
    m.stub.current.view = async () => ({ id: "case-x", tenant: TENANT, files: [{ key: PKEY, ...SRC }], runs: [] });
    m.ctx.container = { running: true, exec: async () => ({ stdout: empty(), stderr: empty(), exitCode: Promise.resolve(0), stdin: new WritableStream() }) };
    return { ...m, calls };
  };
  for (const revoke of [true, false]) {
    await scenario(`PF-03/PF-07: Writer staging ${revoke ? "re-checks authorization AFTER its R2 reads (revoked during the read: nothing crosses, no staged record)" : "records the actual staging of product sources after it happened"}`,
      { fixed: revoke ? { stageChecks: 2, staged: false, refused: true } : { stageChecks: 2, staged: true, refused: false } }, async () => {
      const m = stagingAgent(revoke);
      globalThis.__harness = { pending: [{ operationId: "run-1", status: "running" }], waitGate: new Promise(() => {}) };
      await m.agent.startStudio("run-1", PREQ, { caseId: "case-x", limitUsd: 1 }).catch(() => undefined);
      await new Promise((r) => setTimeout(r, 1500));
      const rec = await m.s.api.get("run");
      return { stageChecks: m.calls.filter((c) => c === "writer.stage").length, staged: m.calls.includes("use:staged"), refused: /product authorization refused/.test(JSON.stringify(rec?.execution ?? {}) + (rec?.stageError ?? "") + JSON.stringify(rec ?? {})) };
    });
  }
  await scenario("PF-03: an authorized product run passes the guard check (no cancellation)", { fixed: { revoked: false, intent: null } }, async () => {
    const m = productAgent(() => ({ ok: true }));
    globalThis.__harness = { pending: [{ operationId: "run-1", status: "queued" }] };
    await m.s.api.put("run", claudeRec({ status: "staging", outcome: undefined, tenant: { ...TENANT }, execution: { status: "pending" }, timings: { createdAt: Date.now(), submittedAt: Date.now(), harnessSubmitAt: Date.now() } }));
    await m.agent.guard.onJob({});
    return { revoked: !!(await m.s.api.get("auth:revoked")), intent: (await m.s.api.get("abortRequested"))?.reason ?? null };
  });
}

// ---- Residual contract corrections (targeted verification of 369f37d: N-01, N-02, PF-03, PF-08), against the real DocumentAgent
if (VARIANT === "fixed") {
  const TENANT = { orgId: "o-1", projectId: "p-1", userId: "u-1", conversationId: "c-1", inputPrefix: "org/o-1/d/" };
  const PKEY = "org/o-1/d/d-1/v-1/a.docx";
  const PREQ = { ...REQ, inputs: [{ name: "a.docx", key: PKEY }] };
  const BIND = { caseId: "case-x", runId: "run-1" };
  const WS = await imp("src/runtime/writer-settings.ts").catch(() => null);
  const settingsOf = (env) => WS ? WS.writerSettings(env, "writer") : { runtime: "claude", model: "claude-sonnet-5-5" };
  const DA = await imp("src/agents/document-agent.ts");
  const LT = DA.LIFECYCLE_TIMING, LT0 = { ...LT };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const text = (t) => new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(t)); c.close(); } });
  // A running container whose Claude Code session log reports real usage (the guard measures cost from it).
  const usageContainer = () => ({ running: true, exec: async (cmd) => ({
    stdout: text(cmd[0] === "find" ? "/root/.claude/projects/p/s.jsonl\n" : cmd[0] === "python3" ? JSON.stringify({ files: 1, messages: 4, inputTokens: 100_000, outputTokens: 10_000, cacheReadTokens: 0, cacheCreationTokens: 0 }) : ""),
    stderr: text(""), exitCode: Promise.resolve(0), stdin: new WritableStream() }) });
  const tenantAgent = (access, envOver = {}) => {
    const uses = [];
    const m = makeAgent({ ...ECHO, ...envOver, MiraOrganization: { getByName: () => ({
      agentAccess: async (...a) => { uses.push(a[2]); return access(a[2], uses); },
      recordAgentUse: async (...a) => { uses.push({ purpose: `use:${a[2]?.kind}` }); return { recorded: 1 }; } }) } });
    m.stub.current.view = async () => ({ id: "case-x", tenant: TENANT, files: [{ key: PKEY, ...SRC }], runs: [] });
    return { ...m, uses };
  };

  await scenario("N-01: paid running run, measured cost, authorization RPC never answers, abort never returns: deadline enforcement and escalation proceed; the first abort state is never overwritten; unanswered authorization fails closed",
    { fixed: { stalled: false, cost: true, abortReason: "deadline_exceeded", aborts: 1, preserved: true, stops: 1, forced: true, failClosed: true, reasonKept: "deadline_exceeded" } }, async () => {
    Object.assign(LT, { authorizationMs: 100, withdrawMs: 100 });
    try {
      const m = tenantAgent(() => new Promise(() => {})); // the organization store never answers
      m.ctx.container = usageContainer();
      globalThis.__harness = { pending: [{ operationId: "run-1", status: "running" }], abortHangs: true, waitGate: new Promise(() => {}) };
      const now = Date.now();
      await m.s.api.put("run", claudeRec({ status: "running", outcome: undefined, tenant: { ...TENANT }, execution: { status: "pending" }, limitUsd: 5,
        timings: { createdAt: now - 32 * 60_000, submittedAt: now - 32 * 60_000, harnessSubmitAt: now - 32 * 60_000, stagedAt: now - 31 * 60_000 } }));
      const tick = () => Promise.race([m.agent.guard.onJob({}).then(() => "ok"), sleep(3000).then(() => "stalled")]);
      const t1 = await tick();
      const g1 = await m.s.api.get("guard");
      // Escalation grace elapsed since the (failed) abort request.
      await m.s.api.put("guard", { ...g1, abortRequestedAt: now - 6 * 60_000 });
      const t2 = await tick();
      const g2 = await m.s.api.get("guard");
      const abortsBeforeAuth = CALLS.filter((c) => c[0] === "abort").length;
      const t3 = await tick(), t4 = await tick();
      const g4 = await m.s.api.get("guard");
      return { stalled: [t1, t2, t3, t4].includes("stalled"), cost: (g1?.lastCostUsd ?? 0) > 0, abortReason: g1?.abortReason, aborts: abortsBeforeAuth,
        preserved: g2?.abortRequestedAt === now - 6 * 60_000, stops: CALLS.filter((c) => c[0] === "stop").length, forced: !!g2?.forcedStopAt,
        failClosed: /could not be established/.test((await m.s.api.get("auth:revoked"))?.reason ?? ""), reasonKept: g4?.abortReason };
    } finally { Object.assign(LT, LT0); }
  });

  await scenario("N-02: the dispatch withdrawal is bound to the authoritative case and run; a mismatch writes nothing", { fixed: { wrongRun: "mismatch", wrongCase: "mismatch", markers: 0, bound: "withdrawn", markerCase: "case-x" } }, async () => {
    const a = makeAgent();
    const wrongRun = (await a.agent.withdrawDispatch({ caseId: "case-x", runId: "run-2" }).catch(() => ({ state: "threw" }))).state;
    const b = makeAgent(); await b.s.api.put("run", claudeRec({ status: "running", outcome: undefined }));
    const wrongCase = (await b.agent.withdrawDispatch({ caseId: "case-y", runId: "run-1" }).catch(() => ({ state: "threw" }))).state;
    const markers = (await a.s.api.get("dispatch:withdrawn") ? 1 : 0) + (await b.s.api.get("dispatch:withdrawn") ? 1 : 0);
    const c = makeAgent();
    const bound = (await c.agent.withdrawDispatch(BIND)).state;
    return { wrongRun, wrongCase, markers, bound, markerCase: (await c.s.api.get("dispatch:withdrawn"))?.caseId };
  });

  await scenario("PF-03 (simplified): Product admission reads no registry bytes; one dispatch authorization with the admitted generation, then dispatch",
    { fixed: { registryReads: 0, admits: 1, gen: 7, submitted: true, inputSha: true } }, async () => {
    let reads = 0;
    const m = tenantAgent(async () => ({ ok: true, execGen: 7 }), { MIRA_FILES: { get: async () => { reads++; return { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }; }, put: async () => {}, head: async () => null, list: async () => ({ objects: [], truncated: false }) } });
    // image: null is what an unpinned (echo) Product contract states; it must equal this deployment's (absent) prebuilt image.
    await m.agent.startStudio("run-1", PREQ, { caseId: "case-x", limitUsd: 1, admitted: { ...settingsOf(m.env), deadlineMs: 600_000, reservationUsd: 1, execGen: 7, image: null } }).catch(() => undefined);
    const rec = await m.s.api.get("run");
    const admits = m.uses.filter((u) => u.purpose === "writer.admit");
    return { registryReads: reads, admits: admits.length, gen: admits[0]?.execGen, submitted: CALLS.some((c) => c[0] === "submit"), inputSha: rec?.inputs?.[0]?.sha256 === SRC.sha256 };
  });
  await scenario("PF-03: a revocation at the dispatch authorization refuses the start; nothing is dispatched", { fixed: { outcome: "refused", submitted: false } }, async () => {
    const m = tenantAgent(async () => ({ ok: false, reason: "execution authorization was withdrawn after this run was approved" }));
    await m.agent.startStudio("run-1", PREQ, { caseId: "case-x", limitUsd: 1, admitted: { ...settingsOf(m.env), deadlineMs: 600_000, reservationUsd: 1, execGen: 7 } }).catch(() => undefined);
    await Promise.allSettled(m.bg);
    return { outcome: (await m.s.api.get("run"))?.outcome, submitted: CALLS.some((c) => c[0] === "submit") };
  });
  await scenario("New defect (pre-submit race): a cancellation that settles the run after the dispatch commit wins; never submitted, the terminal record is kept",
    { fixed: { submitted: false, outcome: "aborted", settled: 1, status: "settled" } }, async () => {
    let m;
    m = makeAgent({ ...ECHO, MIRA_SEED_SETUP: "true", DocumentAgent: { getByName: () => ({ templateSeed: async () => { await m.agent.abort(); return null; } }) } });
    globalThis.__harness = { pending: [], abortWithdraws: true };
    settleLog.length = 0;
    await m.agent.startStudio("run-1", REQ, { caseId: "case-x", limitUsd: 1 }).catch(() => undefined);
    await Promise.allSettled(m.bg);
    const rec = await m.s.api.get("run");
    return { submitted: CALLS.some((c) => c[0] === "submit"), outcome: rec?.outcome, settled: settleLog.length, status: rec?.status };
  });
  await scenario("Cancellation: a Product user cancels only a running execution; preparation and finalization are refused without any change",
    { fixed: { staging: false, collecting: false, running: true, intent: true, untouched: true } }, async () => {
    const a = makeAgent(ECHO); await a.s.api.put("run", claudeRec({ status: "staging", outcome: undefined, execution: { status: "pending" } }));
    const staging = (await a.agent.userAbort()).aborted;
    const b = makeAgent(ECHO); await b.s.api.put("run", claudeRec({ status: "collecting", outcome: undefined, execution: { status: "done" } }));
    const collecting = (await b.agent.userAbort()).aborted;
    const untouched = !(await a.s.api.get("abortRequested")) && !(await b.s.api.get("abortRequested")) && !CALLS.some((c) => c[0] === "abort");
    const c = makeAgent(ECHO); await c.s.api.put("run", claudeRec({ status: "running", outcome: undefined, execution: { status: "pending" }, timings: { createdAt: 1, submittedAt: 2, stagedAt: 3, harnessSubmitAt: 2 } }));
    globalThis.__harness = { pending: [{ operationId: "run-1", status: "running" }] };
    const running = (await c.agent.userAbort()).aborted;
    return { staging, collecting, running, intent: !!(await c.s.api.get("abortRequested")), untouched };
  });
  await scenario("N-01 (usage probe): a stalled usage command never blocks the guard; usage counts as unavailable and the deadline is enforced",
    { fixed: { stalled: false, cost: null, abortReason: "deadline_exceeded" } }, async () => {
    Object.assign(LT, { harnessCallMs: 100, withdrawMs: 100, authorizationMs: 100 });
    try {
      const m = makeAgent();
      m.ctx.container = { running: true, exec: async (cmd) => cmd[0] === "find" ? new Promise(() => {}) : { stdout: text(""), stderr: text(""), exitCode: Promise.resolve(0) } };
      globalThis.__harness = { pending: [{ operationId: "run-1", status: "running" }], waitGate: new Promise(() => {}) };
      const now = Date.now();
      await m.s.api.put("run", claudeRec({ status: "running", outcome: undefined, execution: { status: "pending" }, limitUsd: 5, timings: { createdAt: now - 32 * 60_000, submittedAt: now - 32 * 60_000, harnessSubmitAt: now - 32 * 60_000, stagedAt: now - 31 * 60_000 } }));
      const r = await Promise.race([m.agent.guard.onJob({}).then(() => "ok"), sleep(3000).then(() => "stalled")]);
      const g = await m.s.api.get("guard");
      return { stalled: r === "stalled", cost: g?.lastCostUsd ?? null, abortReason: g?.abortReason };
    } finally { Object.assign(LT, LT0); }
  });
  await scenario("PF-08 (image): a paid Product run needs the digest-pinned image bound at confirmation; a different bound image is refused",
    { fixed: { unpinned: "refused", unpinnedWhy: true, differs: "refused", differsWhy: true, submitted: false } }, async () => {
    const PIN = (c) => "registry.example/mira-agent-writer@sha256:" + c.repeat(64);
    const a = tenantAgent(async () => ({ ok: true, execGen: 1 }), { MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true" });
    await a.agent.startStudio("run-1", PREQ, { caseId: "case-x", limitUsd: 1, admitted: { ...settingsOf(a.env), deadlineMs: 600_000, reservationUsd: 1, execGen: 1, image: null } }).catch(() => undefined);
    const ra = await a.s.api.get("run");
    const b = tenantAgent(async () => ({ ok: true, execGen: 1 }), { MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true", MIRA_AGENT_IMAGES: "prebuilt" });
    b.ctx.container = { running: false, images: { writer: PIN("b") } };
    await b.agent.startStudio("run-1", PREQ, { caseId: "case-x", limitUsd: 1, admitted: { ...settingsOf(b.env), deadlineMs: 600_000, reservationUsd: 1, execGen: 1, image: PIN("a") } }).catch(() => undefined);
    const rb = await b.s.api.get("run");
    return { unpinned: ra?.outcome, unpinnedWhy: /digest-pinned/.test(ra?.execution?.reason ?? ""), differs: rb?.outcome, differsWhy: /\bimage\b/.test(rb?.execution?.reason ?? ""), submitted: CALLS.some((c) => c[0] === "submit") };
  });

  const mismatch = async (envOver, admittedOver, limitUsd = 1) => {
    const m = makeAgent(envOver);
    const admitted = { ...settingsOf({ ...m.env }), deadlineMs: 600_000, reservationUsd: limitUsd, ...admittedOver };
    await m.agent.startStudio("run-1", REQ, { caseId: "case-x", limitUsd, admitted }).catch(() => undefined);
    await Promise.allSettled(m.bg);
    const rec = await m.s.api.get("run");
    return { outcome: rec?.outcome ?? rec?.status, why: (rec?.execution?.reason ?? "").replace(/^.*contract \(|\)$/g, ""), submitted: CALLS.some((c) => c[0] === "submit"), admitted: !!rec?.admitted };
  };
  await scenario("PF-08: approved lean profile vs effective full; turn cap, image mode and reservation mismatches are refused; matching settings run and are persisted",
    { fixed: {
      lean: { outcome: "refused", why: "toolProfile, disallowedTools", submitted: false, admitted: false },
      turns: { outcome: "refused", why: "maxTurns", submitted: false, admitted: false },
      images: { outcome: "refused", why: "agentImages", submitted: false, admitted: false },
      reservation: { outcome: "refused", why: "reservation", submitted: false, admitted: false },
      matching: { submitted: true, admitted: true } } }, async () => {
    const lean = settingsOf({ ...makeAgent().env, MIRA_TOOL_PROFILE: "lean" });
    const out = {};
    out.lean = await mismatch({}, { toolProfile: lean.toolProfile, disallowedTools: lean.disallowedTools }); CALLS.length = 0;
    out.turns = await mismatch({}, { maxTurns: 30 }); CALLS.length = 0;
    out.images = await mismatch({}, { agentImages: "prebuilt" }); CALLS.length = 0;
    out.reservation = await mismatch({}, { reservationUsd: 2 }); CALLS.length = 0;
    const ok = await mismatch({}, {});
    out.matching = { submitted: ok.submitted, admitted: ok.admitted };
    return out;
  });
  await scenario("PF-08: a run admitted under one configuration is not staged by a deployment whose effective settings differ (no silent substitution)",
    { fixed: { refusedAtStaging: true } }, async () => {
    let changed = false;
    const m = makeAgent({ MIRA_FILES: { get: async () => { if (!changed) { changed = true; m.env.MIRA_TOOL_PROFILE = "lean"; } return { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }; }, put: async () => {}, head: async () => null, list: async () => ({ objects: [], truncated: false }) } });
    const empty = () => new ReadableStream({ start(c) { c.close(); } });
    m.ctx.container = { running: true, exec: async () => ({ stdout: empty(), stderr: empty(), exitCode: Promise.resolve(0), stdin: new WritableStream() }) };
    globalThis.__harness = { pending: [{ operationId: "run-1", status: "running" }], waitGate: new Promise(() => {}) };
    await m.agent.startStudio("run-1", REQ, { caseId: "case-x", limitUsd: 1, admitted: { ...settingsOf({ ...m.env }), deadlineMs: 600_000, reservationUsd: 1 } }).catch(() => undefined);
    await sleep(1500);
    const rec = await m.s.api.get("run");
    return { refusedAtStaging: /differ from the confirmed execution contract/.test(JSON.stringify(rec ?? {})) };
  });
}

// ---- container release (2026-12-11): a terminal run stops its container through the native harness stop, unless an operation is still open
if (VARIANT === "fixed") await scenario("Container release: a terminal run stops its running container; an open operation keeps it for the idle-timeout fallback", {
  fixed: { released: { outcome: "failed", stops: 1 }, openKept: { outcome: "failed", stops: 0 }, notRunning: { outcome: "failed", stops: 0 } }
}, async () => {
  const run = async (running, pending) => {
    CALLS.length = 0;
    const m = makeAgent();
    m.ctx.container.running = running;
    globalThis.__harness = { submitThrows: "boom", pending };
    await m.agent.startStudio("run-1", REQ, { caseId: "case-x", limitUsd: 1 }).catch(() => undefined);
    await Promise.allSettled(m.bg);
    return { outcome: (await m.s.api.get("run"))?.outcome, stops: CALLS.filter((c) => c[0] === "stop").length };
  };
  return { released: await run(true, []), openKept: await run(true, [{ operationId: "run-1", status: "queued" }]), notRunning: await run(false, []) };
});

const failed = rows.filter((x) => !x).length;
console.log(`\n${rows.length - failed}/${rows.length} scenarios matched the expectation for the ${VARIANT.toUpperCase()} tree`);
process.exit(failed ? 1 : 0);
