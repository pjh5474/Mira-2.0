// The OpenAI Responses route (openai/gpt-6-luna through AI Gateway) on the REAL pinned Think SDK in workerd, with a fake gateway `fetch` and a fake Workers AI `run`.
// No network, no model, no credential, no deployment. Every test counts provider invocations at the fake and inspects the exact outbound request.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { start } from "./harness.mjs";

const LUNA = { MIRA_THINK_MODEL: "openai/gpt-6-luna", AI_GATEWAY_ID: "gw-rt", MIRA_THINK_BYOK_ALIAS: "openai-rt" };
let h;
const boot = async (vars = LUNA) => { h = await start(vars); };
beforeEach(async () => { await boot(); });
afterEach(async () => { await h?.stop(); });

const runs = async (id) => (await h.ledger(id)).runs.filter((r) => r.role === "think");
const exp = async () => h.ledger("experiment-rt");
const settledAll = async (id) => { const r = await runs(id); return r.length > 0 && r.every((x) => x.settled); };
const fid = async (id, i = 0) => { const f = (await h.ledger(id)).files[i]; return `f${i + 1}-${f.sha256.slice(0, 8)}`; };
const tool = (name, args, o = {}) => ({ kind: "tool", name, args, usage: { p: 300, c: 40 }, ...o });
const text = (t, o = {}) => ({ kind: "text", text: t, usage: { p: 400, c: 20 }, ...o });
const ask = async (steps, key = "k1") => { const id = await h.newCase(); await h.script(steps); const r = await h.agent(id, "ask", "hello", key); return { id, r }; };
const rec = async (id) => h.agent(id, "requestRecord", (await h.agent(id, "requests"))[0]);
const near = (a, b) => Math.abs(a - b) < 2e-8;

test("Unified Billing (MIRA_THINK_BILLING=unified): the real provider sends no alias, no no-wholesale and no provider key; the rest is unchanged", async () => {
  await h.stop(); await boot({ MIRA_THINK_MODEL: "openai/gpt-6-luna", AI_GATEWAY_ID: "mira-gateway", MIRA_THINK_BILLING: "unified" });
  const { id } = await ask([text("ok")]);
  await h.until(async () => settledAll(id));
  const calls = await h.calls();
  assert.equal(calls.length, 1, "the guarded request was sent");
  const q = calls[0].inputs;
  assert.equal(q.url, "https://workers-binding.ai/ai-gateway/gateways/mira-gateway/openai/v1/responses");
  for (const k of ["authorization", "x-api-key", "cf-aig-authorization", "cf-aig-byok-alias", "cf-aig-no-wholesale"]) assert.equal(q.headers[k], undefined, k);
  assert.equal(q.headers["cf-aig-skip-cache"], "true"); assert.equal(q.headers["cf-aig-max-attempts"], "1"); assert.equal(q.headers["cf-aig-collect-log-payload"], "false");
  assert.equal(q.body.model, "gpt-6-luna"); assert.equal(q.body.store, false);
  // Ambiguous configuration (Unified Billing plus an alias) never reaches the provider.
  await h.stop(); await boot({ MIRA_THINK_MODEL: "openai/gpt-6-luna", AI_GATEWAY_ID: "mira-gateway", MIRA_THINK_BILLING: "unified", MIRA_THINK_BYOK_ALIAS: "default" });
  await ask([text("ok")], "k2");
  assert.equal((await h.calls()).length, 0, "refused before any provider call");
});

test("the effective outbound request is exactly the declared Luna profile (URL, headers and body as sent)", async () => {
  const { id } = await ask([text("ok")]);
  await h.until(async () => settledAll(id));
  const calls = await h.calls();
  assert.equal(calls.length, 1);
  const { model, inputs: q } = calls[0];
  assert.equal(model, "openai/gpt-6-luna");
  assert.equal(q.url, "https://workers-binding.ai/ai-gateway/gateways/gw-rt/openai/v1/responses");
  assert.equal(q.method, "POST");
  for (const k of ["authorization", "x-api-key", "cf-aig-authorization"]) assert.equal(q.headers[k], undefined, k);
  assert.equal(q.headers["cf-aig-byok-alias"], "openai-rt");
  assert.equal(q.headers["cf-aig-no-wholesale"], "true");
  assert.equal(q.headers["cf-aig-skip-cache"], "true");
  assert.equal(q.headers["cf-aig-max-attempts"], "1");
  assert.equal(q.headers["cf-aig-collect-log-payload"], "false");
  const b = q.body;
  assert.equal(b.model, "gpt-6-luna");
  assert.equal(b.store, false);
  assert.deepEqual(b.reasoning, { effort: "low" }, "explicit low effort, no summary");
  assert.equal(b.max_output_tokens, 768);
  assert.deepEqual(b.include, ["reasoning.encrypted_content"]);
  assert.deepEqual(b.tools.map((t) => t.name).sort(), ["activate_skill", "listCaseFiles", "startUtility"]);
  assert.ok(b.tools.every((t) => t.type === "function"));
  for (const k of ["service_tier", "previous_response_id", "conversation", "background", "metadata", "user"]) assert.equal(b[k], undefined, k);
  assert.ok(JSON.stringify(b).length < 30000);
  assert.ok(!/workspace/i.test(JSON.stringify(b.input)), "no workspace invitation");
  const r = await rec(id);
  assert.equal(r.config.route, "openai-responses");
  assert.equal(r.model, "openai/gpt-6-luna");
  assert.deepEqual(r.calls[0].request, { max_tokens: 768, reasoning_effort: "low", tools: r.calls[0].request.tools, messages: r.calls[0].request.messages, route: "openai-responses", store: false, summary: false });
});

test("streaming completion: usage read from the terminal event, cached input priced once, both ledgers settled; the raw usage counts are kept", async () => {
  const { id } = await ask([text("ok", { usage: { p: 1000, c: 300 }, cached: 600, reasoning: 200 })]);
  await h.until(async () => settledAll(id));
  const [r] = await runs(id);
  assert.ok(!r.uncertain);
  assert.ok(near(r.spentUsd, 206e-6), `spent ${r.spentUsd}`);
  const x = (await exp()).runs[0];
  assert.ok(x.settled && near(x.spentUsd, r.spentUsd));
  const c = (await rec(id)).calls[0];
  assert.deepEqual(c.response, { gatewayLogId: "fake-log", providerRequestId: "req_fake", providerResponseId: "resp_fake" });
  assert.deepEqual([c.state, c.inputTokens, c.outputTokens, c.cachedInputTokens, c.cacheWriteTokens, c.finishReason], ["usage", 1000, 300, 600, null, "completed"]);
  assert.deepEqual(c.usageRaw, { input_tokens: 1000, input_tokens_details: { cached_tokens: 600 }, output_tokens: 300, output_tokens_details: { reasoning_tokens: 200 }, total_tokens: 1300 });
});

test("a valid typed proposal parks for approval; approving is refused and starts NOTHING (no continuation, no second provider call)", async () => {
  const id = await h.newCase();
  await h.addFile(id, "Protocol_v1.pdf");
  await h.addFile(id, "Activation_Log.png");
  const limitation = "The PNG register requires a supported copy.";
  await h.script([tool("startUtility", { utilityId: "document-timeline", intent: "inventory", fileIds: [await fid(id)] }, { commentary: limitation }), text("queued")]);
  await h.agent(id, "ask", "go", "k1");
  const pending = await h.until(async () => { const a = await h.agent(id, "approvals"); return a?.length ? a : null; });
  assert.deepEqual(pending[0].descriptor.input.fileIds.length, 1);
  await h.until(async () => settledAll(id));
  const transcript = await h.agent(id, "transcript");
  assert.ok(transcript.some((message) => message.role === "assistant" && message.text.includes(limitation)));
  const before = (await h.calls()).length;
  assert.equal((await h.agent(id, "approve", pending[0].executionId)).ok, false);
  await h.agent(id, "unsafeApprove", pending[0].executionId); // bypass Mira's refusal: the SDK schedules its continuation
  await h.sleep(4000);
  assert.equal((await h.calls()).length, before, "the continuation never reaches the provider");
  assert.equal((await runs(id)).length, 1, "no reservation was created by the continuation");
});

test("incomplete (token cap) is billed from its usage and reported as incomplete", async () => {
  const { id } = await ask([text("cut", { terminal: "incomplete", usage: { p: 500, c: 768 } })]);
  await h.until(async () => settledAll(id));
  const [r] = await runs(id);
  assert.ok(!r.uncertain && r.spentUsd > 0);
  assert.equal((await rec(id)).calls[0].finishReason, "incomplete:max_output_tokens");
});

test("an interrupted stream (no terminal event) is unknown spend: reservation kept, case and experiment blocked", async () => {
  const { id } = await ask([text("partial", { terminal: "none" })]);
  await h.until(async () => settledAll(id));
  const [r] = await runs(id);
  assert.equal(r.uncertain, true);
  assert.ok(r.spentUsd >= 0.03 - 1e-9, "the reservation is what stays counted");
  assert.equal((await rec(id)).calls[0].state, "nousage");
  assert.equal((await h.agent(id, "ask", "again", "k2")).accepted, false);
  assert.equal((await h.calls()).length, 1, "no retry");
});

test("a completed stream without usage, and with malformed usage, are unknown spend, never $0", async () => {
  for (const [name, o] of [["missing", { usage: null }], ["missing total", { usageRaw: { input_tokens: 10, input_tokens_details: { cached_tokens: 0 }, output_tokens: 5 } }],
    ["total mismatch", { usageRaw: { input_tokens: 10, input_tokens_details: { cached_tokens: 0 }, output_tokens: 5, total_tokens: 99 } }],
    ["cached above input", { usageRaw: { input_tokens: 10, input_tokens_details: { cached_tokens: 50 }, output_tokens: 5, total_tokens: 15 } }]]) {
    await h.stop(); await boot();
    const { id } = await ask([text("ok", o)], "k-" + name);
    await h.until(async () => settledAll(id));
    const [r] = await runs(id);
    assert.equal(r.uncertain, true, name);
    assert.ok(r.spentUsd >= 0.03 - 1e-9, name);
  }
});

test("a stream cut before the terminal event delimiter keeps both reservations uncertain", async () => {
  const { id } = await ask([text("partial", { terminal: "truncated" })]);
  await h.until(async () => settledAll(id));
  assert.equal((await rec(id)).calls[0].state, "nousage");
  for (const row of [(await runs(id))[0], (await exp()).runs[0]]) {
    assert.equal(row.uncertain, true);
    assert.equal(row.spentUsd, 0.03);
  }
  assert.equal((await h.calls()).length, 1);
});

test("provider failures are dispatched once, never retried, and the spend is unknown: HTTP 500, HTTP 429, a thrown error, a failed response without usage", async () => {
  for (const [name, step] of [["500", { kind: "http", status: 500 }], ["429", { kind: "http", status: 429 }], ["throw", { kind: "error", message: "boom" }], ["failed", text("x", { terminal: "failed", usage: null })]]) {
    await h.stop(); await boot();
    const { id } = await ask([step, step], "k-" + name);
    await h.until(async () => settledAll(id));
    assert.equal((await h.calls()).length, 1, `${name}: exactly one dispatch`);
    const [r] = await runs(id);
    assert.equal(r.uncertain, true, name);
    assert.equal((await h.agent(id, "ask", "again", "k2-" + name)).accepted, false, name);
  }
});

test("a failed response that DOES report usage is settled at the measured cost", async () => {
  const { id } = await ask([text("x", { terminal: "failed", usage: { p: 200, c: 10 } })]);
  await h.until(async () => settledAll(id));
  const [r] = await runs(id);
  assert.ok(!r.uncertain);
  assert.ok(near(r.spentUsd, (200 * 0.125 + 10 * 0.5) / 1e6));
});

test("a duplicated terminal event is counted once; redelivering the settlement does not double-count", async () => {
  const { id, r: a } = await ask([text("ok", { terminal: "dup", usage: { p: 1000, c: 300 }, cached: 600 })]);
  await h.until(async () => settledAll(id));
  const spent = (await runs(id))[0].spentUsd;
  assert.ok(near(spent, 206e-6));
  await h.agent(id, "testResetAcks", a.thinkRunId);
  assert.equal((await h.agent(id, "flushSettlements")).pending, 0);
  assert.equal((await runs(id))[0].spentUsd, spent);
  assert.ok(near((await exp()).runs[0].spentUsd, spent));
});

test("an interrupted request (no terminal event for 10 minutes) is closed from what was recorded: dispatched without usage = unknown", async () => {
  const { id, r } = await ask([{ kind: "hang" }]);
  await h.until(async () => (await h.calls()).length >= 1);
  await h.agent(id, "testAge", r.thinkRunId, 11 * 60_000);
  const next = await h.agent(id, "ask", "again", "k2");
  assert.equal(next.accepted, false, "the closed request is unknown spend and blocks");
  const [x] = await runs(id);
  assert.equal(x.uncertain, true);
});

test("the binding is metered on BOTH methods: outside a turn neither run nor fetch reaches the provider; no gateway() or raw handle exists", async () => {
  const id = await h.newCase();
  assert.deepEqual(await h.agent(id, "testBindingKeys"), ["fetch", "run"]);
  const good = { model: "gpt-6-luna", store: false, reasoning: { effort: "low" }, max_output_tokens: 768, input: [] };
  assert.match(await h.agent(id, "testRawBinding", "fetch", "https://workers-binding.ai/ai-gateway/gateways/gw-rt/openai/v1/responses", good), /no booked request/);
  assert.match(await h.agent(id, "testRawBinding", "run", "@cf/openai/gpt-oss-120b", { messages: [] }), /no booked request/);
  assert.equal((await h.calls()).length, 0);
});

test("route fences refuse the wrong method inside a booked turn before dispatch", async () => {
  for (const [vars, kind, model, refusal] of [
    [LUNA, "run", "openai/gpt-6-luna", /no Workers AI route/],
    [{}, "fetch", "@cf/openai/gpt-oss-120b", /no Responses route/]
  ]) {
    await h.stop(); await boot(vars);
    const id = await h.newCase();
    await h.agent(id, "testProbeNextStep", kind);
    await h.script([text("ok")]);
    await h.agent(id, "ask", "hello", "k1");
    await h.until(async () => settledAll(id));
    assert.match(await h.agent(id, "testProbeResult"), refusal);
    assert.deepEqual((await h.calls()).map((call) => call.model), [model]);
    assert.equal((await rec(id)).calls.length, 1);
  }
});

test("a read-only Luna function result is sent on the next step and both ledgers include cache writes", async () => {
  const usageRaw = { input_tokens: 1000, output_tokens: 300, total_tokens: 1300,
    input_tokens_details: { cached_tokens: 600, cache_write_tokens: 200, cache_write_tokens_details: { ttl_30m_tokens: 200, ttl_12h_tokens: 0 } },
    output_tokens_details: { reasoning_tokens: 200 } };
  const { id } = await ask([tool("listCaseFiles", {}, { commentary: "확인하겠습니다." }), text("완료", { usageRaw })]);
  await h.until(async () => settledAll(id));
  const calls = await h.calls();
  assert.equal(calls.length, 2, JSON.stringify(await rec(id)));
  assert.ok(calls[1].inputs.body.input.some((item) => item.role === "assistant" && item.content === "확인하겠습니다."));
  assert.ok(calls[1].inputs.body.input.some((item) => item.type === "function_call" && item.name === "listCaseFiles"));
  assert.ok(calls[1].inputs.body.input.some((item) => item.type === "function_call_output" && item.call_id === "call_1"));
  const [first, second] = (await rec(id)).calls;
  assert.equal(first.state, "usage");
  assert.deepEqual(second.usageRaw, usageRaw);
  assert.equal(second.cacheWriteTokens, 200);
  const expected = (300 * 0.125 + 40 * 0.5 + 200 * 0.10 + 200 * 0.125 + 600 * 0.01 + 300 * 0.5) / 1e6;
  for (const row of [(await runs(id))[0], (await exp()).runs[0]]) {
    assert.ok(row.settled && !row.uncertain, JSON.stringify(row));
    assert.equal(row.spentUsd, Math.round(expected * 1e6) / 1e6);
  }
});

test("Luna refuses a follow-up when earlier usage leaves insufficient budget", async () => {
  await h.stop(); await boot({ ...LUNA, MIRA_THINK_REQUEST_USD: "0.001" });
  const { id } = await ask([tool("listCaseFiles", {}, { usage: { p: 4500, c: 750 } }), text("unexpected")]);
  await h.until(async () => settledAll(id));
  const record = await rec(id);
  assert.equal((await h.calls()).length, 1, JSON.stringify(record));
  assert.equal(record.calls[0].state, "usage");
  assert.equal(record.cost_usd, 0.0009375);
  assert.equal((await runs(id))[0].spentUsd, 0.000938);
});

test("without the gateway id or the BYOK alias the Luna route refuses and nothing reaches the provider", async () => {
  for (const vars of [{ MIRA_THINK_MODEL: "openai/gpt-6-luna", MIRA_THINK_BYOK_ALIAS: "openai-rt" }, { MIRA_THINK_MODEL: "openai/gpt-6-luna", AI_GATEWAY_ID: "gw-rt" }]) {
    await h.stop(); await boot(vars);
    const id = await h.newCase();
    const r = await h.agent(id, "ask", "hello", "k1");
    assert.equal(r.accepted, false);
    assert.match(r.reason, /AI_GATEWAY_ID|BYOK/);
    await h.sleep(800);
    assert.equal((await h.calls()).length, 0);
  }
});

test("an unpriced model id is refused (no unaccounted model, no fallback)", async () => {
  await h.stop(); await boot({ ...LUNA, MIRA_THINK_MODEL: "openai/gpt-6-luna-pro" });
  const r = await h.agent(await h.newCase(), "ask", "hello", "k1");
  assert.equal(r.accepted, false);
  assert.match(r.reason, /no price known/);
  assert.equal((await h.calls()).length, 0);
});

test("a Durable Object created by the previous version (think_call without the new columns) is migrated in place and keeps its rows", async () => {
  const id = await h.newCase();
  await h.agent(id, "testSeedOldSchema");
  await h.script([text("ok", { usage: { p: 1000, c: 300 }, cached: 600 })]);
  const a = await h.agent(id, "ask", "hello", "k1"); // first storage access: the migration runs now
  assert.equal(a.accepted, true);
  await h.until(async () => settledAll(id));
  const cols = await h.agent(id, "testCallColumns");
  for (const c of ["cached_tok", "write_tok", "usage_raw"]) assert.ok(cols.includes(c), c);
  assert.deepEqual(await h.agent(id, "testOldRow"), [{ n: 1, state: "usage", in_tok: 100, out_tok: 10, cached_tok: 0, write_tok: null, usage_raw: null }], "the old row is intact, new fields read as not reported");
  assert.ok(near((await runs(id))[0].spentUsd, 206e-6), "the new request on the migrated table settles correctly");
});
