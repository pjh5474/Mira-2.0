// Think v0 safety tests: mode variables, gate invariants (Think can never enable paid Claude execution), the experiment-wide spending cap,
// and ProjectAgent's real admission/settlement code against the REAL CaseLedger (stub Think base class, no model, no network).
//   node --import ./scripts/shim/register.mjs scripts/test-think-safety.mjs   (npm run test:think-safety)
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { modeVars, violations } from "./lib/mode-vars.mjs";

const imp = (p) => import(pathToFileURL(join(process.cwd(), p)).href);
const { thinkUnavailableReason } = await imp("src/runtime/think-gate.ts");
const { checkGate } = await imp("src/runtime/gate.ts");
const { CaseLedger } = await imp("src/studio/case.ts");
const { ProjectAgent } = await imp("src/agents/project-agent.ts");
const { thinkCostUsd } = await imp("src/runtime/pricing.ts");

// ---------------------------------------------------------------------------------------------- mode variables
test("modes name ALL safety variables explicitly; think never touches the Claude runtime or paid gate", () => {
  const e = modeVars("echo");
  assert.deepEqual(e, { MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_THINK_ENABLED: "false" }, "echo disables both Think and paid execution explicitly");
  const th = modeVars("think", { experimentId: "e1", capUsd: 0.4 });
  assert.equal(th.MIRA_RUNTIME, "echo"); assert.equal(th.MIRA_PAID_EXECUTION, "false"); assert.equal(th.MIRA_THINK_ENABLED, "true");
  assert.equal(th.MIRA_THINK_EXPERIMENT_ID, "e1"); assert.equal(th.MIRA_THINK_EXPERIMENT_CAP_USD, "0.4");
  const live = modeVars("live");
  assert.equal(live.MIRA_THINK_ENABLED, "false", "a Claude experiment never enables Think");
  assert.equal(live.MIRA_RUNTIME, "claude");
});

test("think mode requires a declared experiment and a sane cap", () => {
  assert.throws(() => modeVars("think", {}), /--experiment/);
  assert.throws(() => modeVars("think", { experimentId: "E 1!", capUsd: 0.4 }), /--experiment/);
  assert.throws(() => modeVars("think", { experimentId: "e1" }), /--cap-usd/);
  assert.throws(() => modeVars("think", { experimentId: "e1", capUsd: 0 }), /--cap-usd/);
  assert.throws(() => modeVars("think", { experimentId: "e1", capUsd: 50 }), /--cap-usd/);
  assert.throws(() => modeVars("nope"), /unknown mode/);
});

test("post-deploy verification catches any configuration that violates the mode", () => {
  const good = { runtime: "echo", paidExecution: false, thinkEnabled: true };
  assert.deepEqual(violations("think", good), []);
  assert.ok(violations("think", { ...good, paidExecution: true }).length >= 1);
  assert.ok(violations("think", { ...good, runtime: "claude" }).length >= 1);
  assert.ok(violations("echo", { runtime: "echo", paidExecution: false, thinkEnabled: true }).some((x) => /Think/.test(x)));
  assert.ok(violations("echo", { runtime: "echo", paidExecution: true, thinkEnabled: false }).some((x) => /paid/.test(x)));
  assert.ok(violations("live", { runtime: "claude", paidExecution: true, thinkEnabled: true }).some((x) => /Think/.test(x)));
  assert.deepEqual(violations("echo", { runtime: "echo", paidExecution: false, thinkEnabled: false }), []);
});

// ---------------------------------------------------------------------------------------------- gate invariants
const CASE = "case-11111111-2222-3333-4444-555555555555";
const GOOD = { MIRA_THINK_ENABLED: "true", MIRA_PAID_EXECUTION: "false", MIRA_RUNTIME: "echo", MIRA_THINK_EXPERIMENT_ID: "e1", MIRA_THINK_EXPERIMENT_CAP_USD: "0.40", AI: {} };
const MODEL = "@cf/openai/gpt-oss-120b";
test("Think gate: every missing precondition refuses; the full set passes", () => {
  assert.equal(thinkUnavailableReason(GOOD, MODEL, CASE), null);
  assert.match(thinkUnavailableReason({ ...GOOD, MIRA_THINK_ENABLED: "false" }, MODEL, CASE), /disabled/);
  assert.match(thinkUnavailableReason({ ...GOOD, MIRA_THINK_ENABLED: undefined }, MODEL, CASE), /disabled/);
  assert.match(thinkUnavailableReason({ ...GOOD, MIRA_THINK_EXPERIMENT_ID: undefined }, MODEL, CASE), /experiment envelope/);
  assert.match(thinkUnavailableReason({ ...GOOD, MIRA_THINK_EXPERIMENT_CAP_USD: "0" }, MODEL, CASE), /cap is zero/);
  assert.match(thinkUnavailableReason({ ...GOOD, MIRA_THINK_EXPERIMENT_CAP_USD: "abc" }, MODEL, CASE), /cap is zero/);
  assert.match(thinkUnavailableReason({ ...GOOD, AI: undefined }, MODEL, CASE), /binding/);
  assert.match(thinkUnavailableReason(GOOD, "@cf/meta/unlisted-model", CASE), /no price/);
  assert.match(thinkUnavailableReason(GOOD, MODEL, "default"), /case id/);
});

test("Think and paid Claude execution are mutually exclusive in both directions", () => {
  assert.match(thinkUnavailableReason({ ...GOOD, MIRA_PAID_EXECUTION: "true" }, MODEL, CASE), /Claude paid execution/);
  assert.match(thinkUnavailableReason({ ...GOOD, MIRA_RUNTIME: "claude" }, MODEL, CASE), /Claude paid execution/);
  // enabling Think does not open the Claude gate: in the Think-mode configuration the Claude path stays echo and never needs the paid flag
  const g = checkGate({ ...GOOD });
  assert.deepEqual(g, { ok: true, runtime: "echo" });
  // and the Claude gate still refuses without its own explicit flag, whatever Think says
  assert.equal(checkGate({ MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "false", MIRA_THINK_ENABLED: "true", ANTHROPIC_API_KEY: "x" }).ok, false);
  assert.equal(checkGate({ MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true", MIRA_THINK_ENABLED: "false", ANTHROPIC_API_KEY: "x" }).ok, true, "(documents the live-mode combination: Think off)");
});

// ---------------------------------------------------------------------------------------------- ProjectAgent admission and settlement (real code)
function store() { const m = new Map(); return { get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : undefined), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async (k) => m.delete(k), deleteAll: async () => m.clear() }; }
function world(over = {}) {
  const ledgers = new Map();
  const env = {
    ...GOOD, MIRA_BUDGET_RUN_USD: "1.00", MIRA_BUDGET_TASK_USD: "2.00", MIRA_BUDGET_MIN_START_USD: "0.25", MIRA_FILES: { put: async (k) => { (globalThis.__r2keys ??= []).push(k); } },
    CaseLedger: { getByName: (id) => { if (!ledgers.has(id)) { const L = new CaseLedger({ storage: store(), id: { name: id } }, env); let tail = Promise.resolve(); ledgers.set(id, new Proxy(L, { get(o, k) { const v = o[k]; if (typeof v !== "function") return v; return (...a) => { const r = tail.then(() => v.apply(o, a)); tail = r.catch(() => undefined); return r; }; } })); } return ledgers.get(id); } },
    ...over
  };
  const agentFor = (caseId) => { globalThis.__think = { submitted: [] }; return new ProjectAgent({ id: { name: caseId }, storage: store() }, env); };
  const newCase = async () => { const id = `case-${crypto.randomUUID()}`; await env.CaseLedger.getByName(id).create(id, "t"); return id; };
  return { env, agentFor, newCase };
}
const run = async (agent, text, usage = { inputTokens: 8000, outputTokens: 600 }) => { const r = await agent.ask(text, `k-${Math.random()}`); if (r.accepted) { await agent.onStepFinish({ usage }); await agent.onChatResponse(); } return r; };

test("ProjectAgent: automatic retries are off, the model is configurable independently, five steps per request", () => {
  const { agentFor } = world();
  const a = agentFor(CASE);
  assert.equal(a.chatRecovery.maxAttempts, 1); assert.equal(a.chatRecovery.maxInterruptedAttempts, 1); assert.equal(a.chatRecovery.shouldKeepRecovering(), false);
  assert.equal(a.getModel(), MODEL);
  assert.equal(world({ MIRA_THINK_MODEL: "@cf/openai/gpt-oss-20b" }).agentFor(CASE).getModel(), "@cf/openai/gpt-oss-20b");
  assert.equal(a.beforeTurn().maxSteps, 5);
});

test("ProjectAgent: refused requests reserve NOTHING and submit nothing (gate closed)", async () => {
  const w = world({ MIRA_THINK_ENABLED: "false" });
  const id = await w.newCase();
  const a = w.agentFor(id);
  const r = await a.ask("문서 타임라인 만들어줘.", "k1");
  assert.equal(r.accepted, false); assert.match(r.reason, /disabled/);
  assert.equal((await w.env.CaseLedger.getByName(id).view()).runs.length, 0);
  assert.equal(globalThis.__think.submitted.length, 0);
});

test("the experiment envelope never appears in the Studio case index; real cases still do", async () => {
  globalThis.__r2keys = [];
  const w = world();
  const id = await w.newCase();
  assert.equal((await w.agentFor(id).ask("hi", "k1")).accepted, true);
  assert.ok(globalThis.__r2keys.includes(`studio/index/${id}.json`));
  assert.ok(!globalThis.__r2keys.some((k) => k.includes("experiment-")), "no index entry for the experiment ledger");
});

test("ProjectAgent: a request reserves in BOTH ledgers ($0.03) and settles both at measured cost", async () => {
  const w = world();
  const id = await w.newCase();
  const a = w.agentFor(id);
  const r = await a.ask("hello", "k1");
  assert.equal(r.accepted, true);
  const X = await w.env.CaseLedger.getByName("experiment-e1").view(), C = await w.env.CaseLedger.getByName(id).view();
  assert.equal(X.runs.length, 1); assert.equal(C.runs.length, 1);
  assert.equal(X.runs[0].reservedUsd, 0.03); assert.equal(C.runs[0].reservedUsd, 0.03); assert.equal(X.runs[0].runId, C.runs[0].runId);
  assert.equal(globalThis.__think.submitted.length, 1);
  await a.onStepFinish({ usage: { inputTokens: 8000, outputTokens: 600 } });
  await a.onStepFinish({ usage: { inputTokens: 9000, outputTokens: 300 } });
  await a.onChatResponse();
  const cost = thinkCostUsd(MODEL, { inputTokens: 17000, outputTokens: 900 });
  const X2 = await w.env.CaseLedger.getByName("experiment-e1").view(), C2 = await w.env.CaseLedger.getByName(id).view();
  assert.ok(Math.abs(X2.runs[0].spentUsd - cost) < 1e-4 && X2.runs[0].settled, JSON.stringify(X2.runs[0]));
  assert.ok(Math.abs(C2.runs[0].spentUsd - cost) < 1e-4 && C2.runs[0].settled);
  const last = await a.lastUsage();
  assert.equal(last.inputTokens, 17000); assert.equal(last.steps, 2); assert.equal(last.ok, true);
});

test("per-case cap: the $0.10 Think cap counts MEASURED spend; once spent, the next request is refused and reserves nothing in the experiment", async () => {
  const w = world();
  const id = await w.newCase();
  const a = w.agentFor(id);
  const big = { inputTokens: 100000, outputTokens: 0 }; // $0.035 each at list price
  for (let i = 0; i < 3; i++) assert.equal((await run(a, `q${i}`, big)).accepted, true, `request ${i + 1}`);
  const fourth = await a.ask("q4", "k4");
  assert.equal(fourth.accepted, false); assert.match(fourth.reason, /role_budget_exhausted/);
  const X = await w.env.CaseLedger.getByName("experiment-e1").view();
  assert.equal(X.runs.length, 4, "the experiment reservation was made first");
  assert.equal(X.runs.filter((r) => !r.settled).length, 0, "and was released when the case refused");
});

test("one request in flight per case: a second ask waits; a stale unsettled request is settled as unknown spend before a new one is admitted", async () => {
  const w = world();
  const id = await w.newCase();
  const a = w.agentFor(id);
  assert.equal((await a.ask("first", "k1")).accepted, true);
  const second = await a.ask("second", "k2");
  assert.equal(second.accepted, false); assert.match(second.reason, /already in progress/);
  assert.equal((await w.env.CaseLedger.getByName("experiment-e1").view()).runs.length, 1, "nothing was reserved for the refused request");
  // make the first one stale
  const cur = await a.ctx.storage.get("think:cur");
  await a.ctx.storage.put("think:cur", { ...cur, at: Date.now() - 11 * 60_000 });
  const third = await a.ask("third", "k3");
  const X = await w.env.CaseLedger.getByName("experiment-e1").view();
  assert.equal(X.runs[0].settled, true); assert.equal(X.runs[0].unreconciled, true, "the abandoned request's spend is unknown, so it is flagged");
  assert.equal(third.accepted, false, "an unreconciled request blocks further admission in the experiment");
});

test("experiment-wide cap across cases: admission stops before the next reservation would exceed the envelope", async () => {
  const w = world({ MIRA_THINK_EXPERIMENT_CAP_USD: "0.40" });
  let admitted = 0, refused = null;
  // concurrent reservations in many cases: outstanding reservations count immediately
  const cases = await Promise.all(Array.from({ length: 20 }, () => w.newCase()));
  const results = await Promise.all(cases.map((id) => w.agentFor(id).ask("x", `k-${id}`)));
  admitted = results.filter((r) => r.accepted).length;
  refused = results.find((r) => !r.accepted);
  assert.equal(admitted, 13, "13 x $0.03 = $0.39 fits under $0.40; the 14th would reach $0.42");
  assert.match(refused.reason, /experiment budget: budget_exhausted/);
  const X = await w.env.CaseLedger.getByName("experiment-e1").view();
  assert.ok(X.runs.reduce((n, r) => n + r.reservedUsd, 0) <= 0.40 + 1e-9);
});

test("failed and uncertain requests are counted, and an uncertain one blocks further admission until reconciled", async () => {
  const w = world({ MIRA_THINK_EXPERIMENT_CAP_USD: "0.40" });
  const id = await w.newCase();
  const a = w.agentFor(id);
  assert.equal((await a.ask("q1", "k1")).accepted, true);
  await a.onChatError(new Error("model error")); // no usage measured: the spend is UNKNOWN
  await new Promise((r) => setTimeout(r, 20));
  const X = await w.env.CaseLedger.getByName("experiment-e1").view();
  assert.equal(X.runs[0].settled, true); assert.equal(X.runs[0].spentUsd, 0.03, "the whole reservation is counted"); assert.equal(X.runs[0].unreconciled, true);
  const next = await w.agentFor(await w.newCase()).ask("q2", "k2");
  assert.equal(next.accepted, false); assert.match(next.reason, /unreconciled_usage/);
  // a failed request that DID use tokens is counted at its measured cost and does not block
  const w2 = world();
  const b = w2.agentFor(await w2.newCase());
  assert.equal((await b.ask("q", "k")).accepted, true);
  await b.onStepFinish({ usage: { inputTokens: 5000, outputTokens: 100 } });
  await b.onChatError(new Error("late failure"));
  await new Promise((r) => setTimeout(r, 20));
  const X2 = await w2.env.CaseLedger.getByName("experiment-e1").view();
  assert.ok(X2.runs[0].spentUsd > 0 && X2.runs[0].spentUsd < 0.03 && X2.runs[0].unreconciled === false);
});

test("a terminal submission settles its request even when onChatResponse never fires (turn paused at an approval)", async () => {
  const w = world();
  const id = await w.newCase();
  const a = w.agentFor(id);
  a.inspectSubmission = async () => ({ submissionId: "sub-1", status: "completed" });
  assert.equal((await a.ask("hi", "k1")).accepted, true);
  await a.onStepFinish({ usage: { inputTokens: 6000, outputTokens: 200 } });
  const before = await w.env.CaseLedger.getByName("experiment-e1").view();
  assert.equal(before.runs[0].settled, false);
  await a.submission("sub-1");
  const after = await w.env.CaseLedger.getByName("experiment-e1").view();
  assert.equal(after.runs[0].settled, true); assert.ok(after.runs[0].spentUsd > 0 && after.runs[0].spentUsd < 0.03);
  a.inspectSubmission = async () => ({ submissionId: "sub-2", status: "running" });
  assert.equal((await a.ask("again", "k2")).accepted, true, "settled request no longer blocks the case");
  await a.submission("sub-2");
  assert.equal((await w.env.CaseLedger.getByName("experiment-e1").view()).runs[1].settled, false, "a running submission is not settled");
});

test("steps that report no token usage are UNKNOWN spend, not $0", async () => {
  const w = world();
  const a = w.agentFor(await w.newCase());
  assert.equal((await a.ask("hi", "k1")).accepted, true);
  await a.onStepFinish({ usage: {} });
  await a.onChatResponse({ status: "completed" });
  const X = await w.env.CaseLedger.getByName("experiment-e1").view();
  assert.equal(X.runs[0].spentUsd, 0.03); assert.equal(X.runs[0].unreconciled, true);
});

test("a submit failure after reservation settles both ledgers (never a silent leak)", async () => {
  const w = world();
  const id = await w.newCase();
  const a = w.agentFor(id);
  globalThis.__think.throws = "queue unavailable";
  await assert.rejects(() => a.ask("q", "k"), /queue unavailable/);
  await new Promise((r) => setTimeout(r, 20));
  const X = await w.env.CaseLedger.getByName("experiment-e1").view(), C = await w.env.CaseLedger.getByName(id).view();
  assert.equal(X.runs[0].settled, true); assert.equal(C.runs[0].settled, true);
});

test("the startUtility action is approval-gated, durable and idempotent; Think has no tool that runs anything else", () => {
  const { agentFor } = world();
  const a = agentFor(CASE);
  const act = a.getActions().startUtility.config;
  assert.equal(act.approval, true); assert.equal(act.kind, "durable-pause");
  const k1 = act.idempotencyKey({ input: { utilityId: "document-timeline", files: ["b", "a"], params: { queries: "x" } } });
  const k2 = act.idempotencyKey({ input: { utilityId: "document-timeline", files: ["a", "b"], params: { queries: "x" } } });
  assert.equal(k1, k2, "file order does not change the key");
  assert.deepEqual(Object.keys(a.getTools()).sort(), ["listCaseFiles", "listUtilities"]);
  assert.deepEqual(Object.keys(a.getActions()), ["startUtility"]);
});
