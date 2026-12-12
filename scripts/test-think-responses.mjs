// Pure rules of the OpenAI Responses route: provider usage field meaning, Luna pricing, terminal-event parsing, and the outbound request check. No network, no model.
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const imp = (p) => import(pathToFileURL(join(process.cwd(), p)).href);
const { thinkCostUsd, hasThinkPrice, thinkRoute, thinkVendorModel } = await imp("src/runtime/pricing.ts");
const { parseResponsesUsage, parseResponsesBody, ResponsesSse, checkResponsesRequest, responsesUrl, numericOnly } = await imp("src/runtime/think-responses.ts");
const { admitInvocation, finalCost } = await imp("src/runtime/think-accounting.ts");
const { thinkUnavailableReason } = await imp("src/runtime/think-gate.ts");

const L = "openai/gpt-6-luna";
const near = (a, b) => Math.abs(a - b) < 1e-12;
const U = { input_tokens: 1000, input_tokens_details: { cached_tokens: 600 }, output_tokens: 300, output_tokens_details: { reasoning_tokens: 200 }, total_tokens: 1300 };

test("price table: Luna is priced and routed; Workers AI models unchanged; lookup is exact (no prototype keys)", () => {
  assert.equal(hasThinkPrice(L), true);
  assert.equal(thinkRoute(L), "openai-responses");
  assert.equal(thinkVendorModel(L), "gpt-6-luna");
  assert.equal(thinkRoute("@cf/openai/gpt-oss-120b"), "workers-ai");
  assert.equal(thinkVendorModel("@cf/openai/gpt-oss-120b"), null);
  for (const m of ["gpt-6-luna", "openai/gpt-6-luna-pro", "toString", "__proto__", "constructor"]) assert.equal(hasThinkPrice(m), false, m);
  assert.ok(near(thinkCostUsd("@cf/openai/gpt-oss-120b", { inputTokens: 3000, outputTokens: 500 }), 0.001425));
});

test("Luna cost: cached input at the cached rate, cache-write at its rate, reasoning inside output (never added twice)", () => {
  // cache-write NOT reported: every non-cached input token is priced at the cache-write rate (upper bound)
  assert.ok(near(thinkCostUsd(L, { inputTokens: 1000, cachedInputTokens: 600, outputTokens: 300 }), (400 * 0.125 + 600 * 0.01 + 300 * 0.5) / 1e6));
  // cache-write reported (zero): the plain input rate applies to the rest
  assert.ok(near(thinkCostUsd(L, { inputTokens: 1000, cachedInputTokens: 600, cacheWriteTokens: 0, outputTokens: 300 }), (400 * 0.10 + 600 * 0.01 + 300 * 0.5) / 1e6));
  assert.ok(near(thinkCostUsd(L, { inputTokens: 1000, cachedInputTokens: 500, cacheWriteTokens: 200, outputTokens: 0 }), (300 * 0.10 + 500 * 0.01 + 200 * 0.125) / 1e6));
  // the upper bound is never below the plain-rate figure and exceeds it by at most 25% of the uncached input cost
  const hi = thinkCostUsd(L, { inputTokens: 10000, outputTokens: 0 }), lo = thinkCostUsd(L, { inputTokens: 10000, cacheWriteTokens: 0, outputTokens: 0 });
  assert.ok(hi >= lo && near(hi / lo, 1.25));
});

test("Luna cost refuses what it cannot price: malformed counts, subsets larger than the total, input beyond the priced 272K tier", () => {
  const bad = [{ inputTokens: -1, outputTokens: 0 }, { inputTokens: 1.5, outputTokens: 0 }, { inputTokens: NaN, outputTokens: 0 }, { inputTokens: 100, cachedInputTokens: 101, outputTokens: 0 },
    { inputTokens: 100, cachedInputTokens: 60, cacheWriteTokens: 50, outputTokens: 0 }, { inputTokens: 272_001, outputTokens: 1 }];
  for (const u of bad) assert.equal(thinkCostUsd(L, u), null, JSON.stringify(u));
  assert.notEqual(thinkCostUsd(L, { inputTokens: 272_000, outputTokens: 1 }), null);
});

test("usage field meaning: input includes cached, output includes reasoning, total = input + output; violations are NOT interpreted", () => {
  assert.deepEqual(parseResponsesUsage(U), { inTok: 1000, outTok: 300, cachedTok: 600, writeTok: null, reasoningTok: 200 });
  assert.equal(parseResponsesUsage({ input_tokens: 5, output_tokens: 1 }), null);
  assert.equal(parseResponsesUsage({ ...U, total_tokens: undefined }), null);
  assert.equal(parseResponsesUsage({ ...U, input_tokens_details: { cached_tokens: null } }), null);
  assert.equal(parseResponsesUsage({ ...U, input_tokens_details: { cached_tokens: 0, cache_write_tokens: 100, cache_write_tokens_details: { ttl_12h_tokens: 100 } } }), null);
  assert.equal(parseResponsesUsage({ ...U, input_tokens_details: { cached_tokens: 1200 } }), null, "cached larger than input");
  assert.equal(parseResponsesUsage({ ...U, output_tokens_details: { reasoning_tokens: 301 } }), null, "reasoning larger than output");
  assert.equal(parseResponsesUsage({ ...U, total_tokens: 1500 }), null, "total that is not input + output (would indicate a different field meaning)");
  assert.equal(parseResponsesUsage({ ...U, input_tokens: "1000" }), null);
  assert.equal(parseResponsesUsage({ ...U, output_tokens: -3 }), null);
  assert.equal(parseResponsesUsage({ input_tokens: 10 }), null, "missing output");
  assert.equal(parseResponsesUsage(null), null);
  assert.equal(parseResponsesUsage({ ...U, input_tokens_details: { cached_tokens: 100, cache_write_tokens: 950 } }), null, "cached + written larger than input");
  assert.equal(parseResponsesUsage({ ...U, input_tokens_details: { cached_tokens: 100, cache_write_tokens: 50 } }).writeTok, 50);
  // end to end: the parsed usage prices to the same figure as the arithmetic above (600 cached once, 400 non-cached once, 300 output once)
  const u = parseResponsesUsage(U);
  assert.ok(near(thinkCostUsd(L, { inputTokens: u.inTok, cachedInputTokens: u.cachedTok, outputTokens: u.outTok }), 206e-6));
});

test("numericOnly keeps counts and drops everything else (no text can be stored)", () => {
  assert.deepEqual(numericOnly({ input_tokens: 5, note: "secret text", d: { cached_tokens: 2, s: "x" } }), { input_tokens: 5, d: { cached_tokens: 2 } });
});

const ev = (e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
const feed = (chunks, sep) => { const p = new ResponsesSse(); const enc = new TextEncoder(); const text = chunks.join(""); if (sep) for (let i = 0; i < text.length; i += sep) p.push(enc.encode(text.slice(i, i + sep))); else p.push(enc.encode(text)); p.end(); return p; };
const delta = ev({ type: "response.output_text.delta", delta: "hello" });
const done = (u = U, type = "response.completed", extra = {}) => ev({ type, response: { ...(u ? { usage: u } : {}), ...extra } });

test("stream: completed with usage; byte-by-byte chunking gives the same result; text is never retained", () => {
  for (const sep of [0, 1, 7]) {
    const p = feed([delta, done()], sep);
    assert.equal(p.result.terminal, "completed");
    assert.equal(p.result.usage.outTok, 300);
    assert.equal(p.result.finish, "completed");
    assert.ok(!JSON.stringify(p.result).includes("hello"));
  }
});

test("stream: incomplete (token cap) still carries billable usage and says why; failed with usage is measured; failed without usage is unknown", () => {
  const inc = feed([delta, done(U, "response.incomplete", { incomplete_details: { reason: "max_output_tokens" } })]);
  assert.equal(inc.result.terminal, "incomplete"); assert.equal(inc.result.finish, "incomplete:max_output_tokens"); assert.ok(inc.result.usage);
  assert.ok(feed([done(U, "response.failed", { error: { message: "x" } })]).result.usage);
  const f = feed([done(null, "response.failed", { error: { message: "x" } })]);
  assert.equal(f.result.terminal, "failed"); assert.equal(f.result.usage, null);
});

test("stream: interrupted (no terminal event), terminal without usage, and malformed usage are all 'no usage'", () => {
  assert.equal(feed([delta]).result.terminal, null);
  assert.equal(feed([delta]).result.usage, null);
  assert.equal(feed([delta, done(null)]).result.usage, null);
  assert.equal(feed([delta, done({ ...U, total_tokens: 1 })]).result.usage, null);
  assert.equal(feed([delta, ev({ type: "error", message: "boom" })]).result.terminal, "error");
  assert.equal(feed(["data: not json\n\n", "data: [DONE]\n\n"]).result.terminal, null);
});

test("Responses SSE accepts complete CR or CRLF frames and rejects an undelimited or contradictory terminal frame", () => {
  assert.equal(feed([done().replaceAll("\n", "\r")], 1).result.terminal, "completed");
  assert.equal(feed([done().replaceAll("\n", "\r\n")], 1).result.terminal, "completed");
  assert.equal(feed([done().trimEnd() + "\n"], 1).result.usage, null);
  assert.equal(feed([done().replace("event: response.completed", "event: response.incomplete")]).result.usage, null);
});

test("stream: duplicate terminal events are counted ONCE (the first wins); a later, larger usage is ignored", () => {
  const p = feed([delta, done(U), done({ ...U, output_tokens: 9999, total_tokens: 10999 })]);
  assert.equal(p.result.usage.outTok, 300);
  assert.equal(p.duplicateTerminals, 1);
});

test("non-streamed body: usage, incomplete status, and unparsable bodies", () => {
  assert.equal(parseResponsesBody(JSON.stringify({ status: "completed", usage: U })).usage.inTok, 1000);
  assert.equal(parseResponsesBody(JSON.stringify({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, usage: U })).finish, "incomplete:max_output_tokens");
  assert.equal(parseResponsesBody(JSON.stringify({ status: "completed" })).usage, null);
  for (const status of [undefined, "in_progress", "queued", "cancelled", "other"]) {
    assert.equal(parseResponsesBody(JSON.stringify({ status, usage: U })).usage, null);
  }
  assert.equal(parseResponsesBody("<html>").terminal, null);
});

// ---- the outbound request check ----------------------------------------------------------------------------------------
const CFG = { gatewayId: "gw-1", byokAlias: "openai-main" };
const goodHeaders = () => ({ "content-type": "application/json", "cf-aig-byok-alias": "openai-main", "cf-aig-no-wholesale": "true", "cf-aig-skip-cache": "true", "cf-aig-max-attempts": "1", "cf-aig-collect-log-payload": "false", "cf-aig-metadata": "{}" });
const goodBody = () => ({ model: "gpt-6-luna", input: [{ role: "user", content: [{ type: "input_text", text: "hi" }] }], max_output_tokens: 768, store: false, include: ["reasoning.encrypted_content"], reasoning: { effort: "low" },
  tools: [{ type: "function", name: "listCaseFiles", parameters: { type: "object", additionalProperties: false }, strict: false },
    { type: "function", name: "startUtility", parameters: { type: "object", additionalProperties: false }, strict: false }], tool_choice: "auto", stream: true });
const chk = (mut = {}, o = {}) => {
  const body = { ...goodBody(), ...mut };
  for (const k of Object.keys(mut)) if (mut[k] === undefined) delete body[k];
  return checkResponsesRequest(L, o.url ?? responsesUrl("gw-1"), { method: o.method ?? "POST", headers: o.headers ?? goodHeaders(), body: o.rawBody ?? JSON.stringify(body) }, o.cfg ?? CFG);
};

test("outbound check: exactly the declared profile passes and reports its shape", () => {
  const r = chk();
  assert.equal(r.ok, true);
  assert.deepEqual(r.shape, { max_tokens: 768, reasoning_effort: "low", tools: ["listCaseFiles", "startUtility"], messages: 1, route: "openai-responses", store: false, summary: false });
});

test("outbound check: the drafting tool is confined to its booked workspace mode", () => {
  const body = (name) => ({ tools: [{ ...goodBody().tools[0], name }] });
  const workspace = { cfg: { ...CFG, workspace: true, originals: true } };
  const drafting = { cfg: { ...workspace.cfg, skillDraft: true } };
  assert.equal(chk(body("proposeSkill"), drafting).ok, true);
  assert.equal(chk(body("proposeSkill"), workspace).ok, false);
  assert.equal(chk(body("proposeSkill"), { cfg: { ...CFG, skillDraft: true } }).ok, false);
  for (const name of ["read", "readDocument", "buildWorkbook", "run_skill_script", "exec", "write"]) {
    assert.equal(chk(body(name), drafting).ok, false, name);
  }
});

test("outbound check: every deviation from the profile is refused BEFORE anything is sent", () => {
  const cases = {
    "cache options": chk({ prompt_cache_options: { ttl: "12h" } }), "cache retention": chk({ prompt_cache_retention: "24h" }),
    "unknown field": chk({ future_provider_option: null }), "parallel override": chk({ parallel_tool_calls: true }), "text format": chk({ text: {} }), "truncation": chk({ truncation: "auto" }),
    "no stream": chk({ stream: undefined }), "non-stream": chk({ stream: false }), "empty input": chk({ input: [] }), "string input": chk({ input: "hello" }),
    "nested cache config": chk({ input: [{ role: "developer", content: "test", prompt_cache_breakpoint: { ttl: "12h" } }] }),
    "cache breakpoint item": chk({ input: [{ type: "prompt_cache_breakpoint" }] }),
    "forced tool": chk({ tool_choice: { type: "function", name: "startUtility" } }), "no include": chk({ include: undefined }),
    "null summary": chk({ reasoning: { effort: "low", summary: null } }),
    "strict tool": chk({ tools: [{ ...goodBody().tools[0], strict: true }] }),
    "open schema": chk({ tools: [{ ...goodBody().tools[0], parameters: { type: "object", additionalProperties: true } }] }),
    "missing no-wholesale": chk({}, { headers: { ...goodHeaders(), "cf-aig-no-wholesale": undefined } }),
    "wholesale allowed": chk({}, { headers: { ...goodHeaders(), "cf-aig-no-wholesale": "false" } }),
    "store not false": chk({ store: true }), "store absent": chk({ store: undefined }), "effort high": chk({ reasoning: { effort: "high" } }), "effort none": chk({ reasoning: { effort: "none" } }),
    "no reasoning": chk({ reasoning: undefined }), "summary requested": chk({ reasoning: { effort: "low", summary: "detailed" } }), "no token cap": chk({ max_output_tokens: undefined }),
    "cap too high": chk({ max_output_tokens: 769 }), "cap zero": chk({ max_output_tokens: 0 }), "other model": chk({ model: "gpt-6-luna-pro" }), "service tier": chk({ service_tier: "priority" }),
    "previous response": chk({ previous_response_id: "resp_1" }), "conversation": chk({ conversation: "c" }), "background": chk({ background: true }), "include other": chk({ include: ["web_search_call.results"] }),
    "built-in tool": chk({ tools: [{ type: "web_search" }] }), "tool off the allowlist": chk({ tools: [{ ...goodBody().tools[0], name: "write" }] }), "tools not a list": chk({ tools: "x" }),
    "other gateway": chk({}, { url: responsesUrl("gw-2") }), "other provider": chk({}, { url: "https://workers-binding.ai/ai-gateway/gateways/gw-1/anthropic/v1/messages" }),
    "chat endpoint": chk({}, { url: "https://workers-binding.ai/ai-gateway/gateways/gw-1/openai/v1/chat/completions" }), "direct host": chk({}, { url: "https://api.openai.com/v1/responses" }),
    "GET (resume)": chk({}, { method: "GET" }), "binary body": checkResponsesRequest(L, responsesUrl("gw-1"), { method: "POST", headers: goodHeaders(), body: new Uint8Array(3) }, CFG), "bad json": chk({}, { rawBody: "{" }), "array body": chk({}, { rawBody: "[]" }),
    "no alias header": chk({}, { headers: { ...goodHeaders(), "cf-aig-byok-alias": undefined } }), "other alias": chk({}, { headers: { ...goodHeaders(), "cf-aig-byok-alias": "default" } }),
    "cache allowed": chk({}, { headers: { ...goodHeaders(), "cf-aig-skip-cache": "false" } }), "retries": chk({}, { headers: { ...goodHeaders(), "cf-aig-max-attempts": "3" } }),
    "payload logging on": chk({}, { headers: { ...goodHeaders(), "cf-aig-collect-log-payload": "true" } }), "payload logging unset": chk({}, { headers: { ...goodHeaders(), "cf-aig-collect-log-payload": undefined } }),
    "authorization": chk({}, { headers: { ...goodHeaders(), authorization: "Bearer x" } }), "api key": chk({}, { headers: { ...goodHeaders(), "x-api-key": "k" } }), "gateway token": chk({}, { headers: { ...goodHeaders(), "cf-aig-authorization": "Bearer t" } }),
    "no gateway configured": chk({}, { cfg: { gatewayId: "", byokAlias: "a" } }), "no alias configured": chk({}, { cfg: { gatewayId: "gw-1", byokAlias: "" } })
  };
  for (const [name, r] of Object.entries(cases)) assert.equal(r.ok, false, name);
  assert.equal(checkResponsesRequest("@cf/openai/gpt-oss-120b", responsesUrl("gw-1"), { method: "POST", headers: goodHeaders(), body: JSON.stringify(goodBody()) }, CFG).ok, false, "a Workers AI model has no Responses route");
});

test("Unified Billing (explicit): no alias and no no-wholesale header; every other guard is unchanged; BYOK is unchanged", () => {
  const UB = { gatewayId: "gw-1", byokAlias: "", billing: "unified" };
  const ubHeaders = () => { const h = goodHeaders(); delete h["cf-aig-byok-alias"]; delete h["cf-aig-no-wholesale"]; return h; };
  assert.equal(chk({}, { headers: ubHeaders(), cfg: UB }).ok, true, "the Unified Billing request shape passes");
  const refused = {
    "alias sent": chk({}, { headers: { ...ubHeaders(), "cf-aig-byok-alias": "default" }, cfg: UB }),
    "no-wholesale sent": chk({}, { headers: { ...ubHeaders(), "cf-aig-no-wholesale": "true" }, cfg: UB }),
    "no-wholesale false sent": chk({}, { headers: { ...ubHeaders(), "cf-aig-no-wholesale": "false" }, cfg: UB }),
    "alias configured too": chk({}, { headers: ubHeaders(), cfg: { ...UB, byokAlias: "default" } }),
    "no gateway": chk({}, { headers: ubHeaders(), cfg: { ...UB, gatewayId: "" } }),
    "provider key": chk({}, { headers: { ...ubHeaders(), authorization: "Bearer sk-x" }, cfg: UB }),
    "cache allowed": chk({}, { headers: { ...ubHeaders(), "cf-aig-skip-cache": "false" }, cfg: UB }),
    "payload logging": chk({}, { headers: { ...ubHeaders(), "cf-aig-collect-log-payload": "true" }, cfg: UB }),
    "retries": chk({}, { headers: { ...ubHeaders(), "cf-aig-max-attempts": "3" }, cfg: UB }),
    "stored": chk({ store: true }, { headers: ubHeaders(), cfg: UB })
  };
  for (const [name, r] of Object.entries(refused)) assert.equal(r.ok, false, name);
  // BYOK (explicit or default) still requires the alias and no-wholesale; the Unified Billing shape is refused there.
  for (const cfg of [CFG, { ...CFG, billing: "byok" }]) {
    assert.equal(chk({}, { cfg }).ok, true);
    assert.equal(chk({}, { headers: ubHeaders(), cfg }).ok, false, "BYOK refuses a request without alias and no-wholesale");
  }
});

test("admission and settlement with Responses calls: cached input counts once; unknown or unpriceable usage is never zero", () => {
  const call = (state, o = {}) => ({ n: 1, state, inTok: 1000, outTok: 300, cachedTok: 600, writeTok: null, ...o });
  const f = finalCost(L, [call("usage")]);
  assert.equal(f.known, true); assert.ok(near(f.costUsd, 206e-6));
  assert.equal(finalCost(L, [call("usage"), call("usage", { n: 2 })]).costUsd, 2 * f.costUsd);
  for (const s of ["dispatched", "nousage", "error"]) assert.equal(finalCost(L, [call("usage"), call(s, { n: 2 })]).known, false, s);
  assert.equal(finalCost(L, [call("usage", { inTok: 300_000 })]).known, false, "input beyond the priced tier is unknown, not cheap");
  assert.equal(finalCost(L, []).kind, "release");
  const base = { model: L, rowModel: L, requestUsd: 0.03, maxCalls: 5, inputs: { a: "x".repeat(2000) } };
  assert.equal(admitInvocation({ ...base, calls: [] }).ok, true);
  assert.match(admitInvocation({ ...base, calls: [call("nousage")] }).reason, /not established/);
  assert.match(admitInvocation({ ...base, model: "openai/other", rowModel: L, calls: [] }).reason, /fixed/);
  assert.match(admitInvocation({ ...base, requestUsd: 0.0001, calls: [] }).reason, /exceed/);
});

test("gate: the Luna route needs the gateway id AND an explicit BYOK alias, besides everything every route needs", () => {
  const env = { MIRA_THINK_ENABLED: "true", MIRA_THINK_EXPERIMENT_ID: "x1", MIRA_THINK_EXPERIMENT_CAP_USD: "0.3", AI: {} };
  const name = "case-00000000-0000-0000-0000-000000000000";
  assert.match(thinkUnavailableReason(env, L, name), /AI_GATEWAY_ID/);
  assert.match(thinkUnavailableReason({ ...env, AI_GATEWAY_ID: "gw-1" }, L, name), /MIRA_THINK_BYOK_ALIAS/);
  assert.match(thinkUnavailableReason({ ...env, AI_GATEWAY_ID: "gw-1", MIRA_THINK_BYOK_ALIAS: "bad alias!" }, L, name), /MIRA_THINK_BYOK_ALIAS/);
  assert.equal(thinkUnavailableReason({ ...env, AI_GATEWAY_ID: "gw-1", MIRA_THINK_BYOK_ALIAS: "openai-main" }, L, name), null);
  assert.match(thinkUnavailableReason({ ...env, AI_GATEWAY_ID: "gw-1", MIRA_THINK_BYOK_ALIAS: "a", MIRA_PAID_EXECUTION: "true" }, L, name), /Claude paid execution/);
  assert.equal(thinkUnavailableReason(env, "@cf/openai/gpt-oss-120b", name), null, "the Workers AI route needs neither");
  assert.match(thinkUnavailableReason({ ...env, AI_GATEWAY_ID: "gw-1", MIRA_THINK_BYOK_ALIAS: "a" }, "openai/gpt-6-luna-pro", name), /no price known/);
});

// ---- GPT-6.2-Sol as the primary agent (ADR-46) ----------------------------------------------------------------------------
test("Sol: the outbound check requires the Sol vendor id, low effort and no cache-retention or sampling fields", () => {
  const S = "openai/gpt-6.2-sol";
  const solChk = (mut = {}) => {
    const body = { ...goodBody(), model: "gpt-6.2-sol", ...mut };
    for (const k of Object.keys(mut)) if (mut[k] === undefined) delete body[k];
    return checkResponsesRequest(S, responsesUrl("gw-1"), { method: "POST", headers: goodHeaders(), body: JSON.stringify(body) }, CFG);
  };
  assert.equal(solChk().ok, true);
  assert.equal(solChk({ model: "gpt-6-luna" }).ok, false, "a Sol run cannot send another model");
  assert.equal(checkResponsesRequest(L, responsesUrl("gw-1"), { method: "POST", headers: goodHeaders(), body: JSON.stringify({ ...goodBody(), model: "gpt-6.2-sol" }) }, CFG).ok, false,
    "a Luna run cannot send Sol");
  for (const mut of [{ prompt_cache_options: { ttl: "12h" } }, { prompt_cache_retention: "24h" }, { temperature: 0.2 }, { top_p: 0.5 },
    { reasoning: { effort: "medium" } }, { reasoning: { effort: "none" } }, { service_tier: "priority" }]) {
    assert.equal(solChk(mut).ok, false, JSON.stringify(mut));
  }
});

test("Sol usage: the documented cache fields parse, a 12-hour cache write stays unestablished, and cost follows the Sol rates", () => {
  const usage = (writes) => ({ input_tokens: 12000, output_tokens: 900, total_tokens: 12900,
    input_tokens_details: { cached_tokens: 4000, cache_write_tokens: 7000, cache_write_tokens_details: writes }, output_tokens_details: { reasoning_tokens: 300 } });
  const parsed = parseResponsesUsage(usage({ ttl_30m_tokens: 7000, ttl_12h_tokens: 0 }));
  assert.deepEqual(parsed, { inTok: 12000, outTok: 900, cachedTok: 4000, writeTok: 7000, reasoningTok: 300 });
  assert.equal(parseResponsesUsage(usage({ ttl_30m_tokens: 3000, ttl_12h_tokens: 4000 })), null, "a 12-hour write was never requested: unknown spend, never priced low");
  // 1,000 ordinary x $2.00 + 4,000 cached x $0.10 + 7,000 written x $2.50 + 900 output x $10.00, per 1M tokens.
  assert.equal(thinkCostUsd("openai/gpt-6.2-sol", { inputTokens: 12000, outputTokens: 900, cachedInputTokens: 4000, cacheWriteTokens: 7000 }), (2000 + 400 + 17500 + 9000) / 1e6);
});

test("retired tools (2026-12-13): an earlier consultProcedure call stays valid history, but the tool is never offered", () => {
  const input = [{ role: "user", content: [{ type: "input_text", text: "hi" }] },
    { type: "function_call", call_id: "c1", name: "consultProcedure", arguments: "{}" }, { type: "function_call_output", call_id: "c1", output: "{}" }];
  assert.equal(chk({ input }).ok, true, "a stored conversation that used the specialist continues");
  assert.equal(chk({ input: [input[0], { ...input[1], name: "notATool" }, input[2]] }).ok, false, "other unknown names stay refused");
  const offered = goodBody().tools.concat([{ type: "function", name: "consultProcedure", parameters: { type: "object", additionalProperties: false }, strict: false }]);
  assert.equal(chk({ tools: offered }).ok, false, "offering the removed tool is refused");
});
