// Non-LLM SDK-compatibility tests for a GPT-6-Luna candidate through the pinned agents / AI SDK stack (the Worker's own boundary is tested in test-think-responses.mjs and think-rt/luna.test.mjs). NO network, NO paid call: a fake binding
// records exactly what would be sent. What these prove is the REQUEST SHAPE, TOOL SCHEMAS, USAGE ARITHMETIC and BOUNDARY BEHAVIOUR of the installed
// SDK code. They prove nothing about the real provider (acceptance of parameters, real usage fields, BYOK, model availability).
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createAI } from "agents/models/ai-sdk";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, streamText, tool, stepCountIs } from "ai";
import { z } from "zod";

const imp = (p) => import(pathToFileURL(join(process.cwd(), p)).href);
const { StartUtilityInput } = await imp("src/utilities/request.ts");
const { ACTIVE_TOOLS, THINK_PROFILE, finalCost } = await imp("src/runtime/think-accounting.ts");

const LUNA = { input: 0.10, cached: 0.01, output: 0.50 }; // owner-supplied list prices, USD per million tokens (NOT verified by this session)
const lunaCost = (u) => (u.inputTokenDetails.noCacheTokens * LUNA.input + u.inputTokenDetails.cacheReadTokens * LUNA.cached + u.outputTokens * LUNA.output) / 1e6;

const sse = (events) => events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
const USAGE = { input_tokens: 1000, input_tokens_details: { cached_tokens: 600 }, output_tokens: 300, output_tokens_details: { reasoning_tokens: 200 }, total_tokens: 1300 };
const textStream = (usage) => sse([
  { type: "response.created", response: { id: "r1", created_at: 1, model: "gpt-6-luna" } },
  { type: "response.output_item.added", output_index: 0, item: { type: "message", id: "m1" } },
  { type: "response.output_text.delta", item_id: "m1", output_index: 0, content_index: 0, delta: "ok" },
  { type: "response.output_item.done", output_index: 0, item: { type: "message", id: "m1", status: "completed", content: [{ type: "output_text", text: "ok", annotations: [] }] } },
  { type: "response.completed", response: usage ? { usage } : {} }
]);
const sseOk = (usage) => new Response(textStream(usage), { status: 200, headers: { "content-type": "text/event-stream" } });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fakeBinding = (respond) => {
  const seen = [];
  return {
    seen,
    fetch: async (url, init) => { seen.push({ url: String(url), headers: Object.fromEntries(new Headers(init.headers)), body: init.body ? JSON.parse(init.body) : null }); return respond(seen.length, seen.at(-1)); },
    run: async (model, input, opts) => { seen.push({ run: true, model, input, opts }); return json({ id: "x", choices: [{ message: { role: "assistant", content: "ok" }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }); }
  };
};
const GATEWAY = { id: "gw-test", skipCache: true, byokAlias: "openai-main", metadata: { agent_role: "think" }, retries: { maxAttempts: 1 } };
const vendor = () => createOpenAI({ apiKey: "unused", headers: { "cf-aig-collect-log-payload": "false" } }).responses("gpt-6-luna");
const lunaOn = (binding) => createAI({ binding, ...GATEWAY })(vendor());
const TOOLS = () => ({
  listCaseFiles: tool({ description: "files", inputSchema: z.object({}) }),
  startUtility: tool({ description: "propose", inputSchema: StartUtilityInput })
});
const PO = { openai: { reasoningEffort: THINK_PROFILE.reasoningEffort, reasoningSummary: null, store: false, include: ["reasoning.encrypted_content"] } };
const drain = async (r) => { for await (const _ of r.fullStream); };
const call = (name, args) => ({ type: "function_call", id: "fc1", call_id: "c1", name, arguments: JSON.stringify(args) });
const resp = (output) => json({ id: "r", created_at: 1, model: "gpt-6-luna", status: "completed", output, usage: USAGE });

test("Responses wire shape: provider-native path through binding.fetch, no key, hardening headers, store off, no reasoning summary, token cap, closed tool schemas", async () => {
  const b = fakeBinding(() => sseOk(USAGE));
  await drain(streamText({ model: lunaOn(b), prompt: "hi", maxOutputTokens: THINK_PROFILE.maxOutputTokens, maxRetries: 0, tools: TOOLS(), providerOptions: PO }));
  assert.equal(b.seen.length, 1);
  const q = b.seen[0];
  assert.equal(q.run, undefined, "the Responses API is not served by binding.run in this SDK: it uses binding.fetch");
  assert.equal(q.url, "https://workers-binding.ai/ai-gateway/gateways/gw-test/openai/v1/responses");
  for (const h of ["authorization", "x-api-key"]) assert.equal(q.headers[h], undefined, `no ${h} leaves the Worker (the gateway holds the key)`);
  assert.equal(q.headers["cf-aig-byok-alias"], "openai-main");
  assert.equal(q.headers["cf-aig-skip-cache"], "true");
  assert.equal(q.headers["cf-aig-max-attempts"], "1");
  assert.equal(q.headers["cf-aig-collect-log-payload"], "false");
  assert.deepEqual(JSON.parse(q.headers["cf-aig-metadata"]), { agent_role: "think" });
  assert.equal(q.body.model, "gpt-6-luna");
  assert.equal(q.body.store, false, "no provider-side retention of the conversation");
  assert.deepEqual(q.body.include, ["reasoning.encrypted_content"], "needed so reasoning survives tool turns with store=false");
  assert.deepEqual(q.body.reasoning, { effort: "low" }, "no reasoning summary requested");
  assert.equal(q.body.max_output_tokens, 768);
  for (const t of q.body.tools) {
    assert.equal(t.type, "function");
    assert.equal(t.parameters.additionalProperties, false);
    assert.equal(t.strict, false, "strict is OFF: startUtility has an optional field, which strict mode cannot express; Mira's own validation is the gate");
  }
  assert.deepEqual(q.body.tools.map((t) => t.name).sort(), ["listCaseFiles", "startUtility"]);
  for (const n of q.body.tools.map((t) => t.name)) assert.ok(ACTIVE_TOOLS.includes(n), `${n} is on the allowlist`);
});

test("without reasoningSummary:null the SDK asks for a DETAILED reasoning summary, and store is left to the provider default (both must be overridden)", async () => {
  const b = fakeBinding(() => sseOk(USAGE));
  await drain(streamText({ model: lunaOn(b), prompt: "hi", maxRetries: 0, providerOptions: { openai: { reasoningEffort: "low" } } }));
  assert.equal(b.seen[0].body.reasoning.summary, "detailed");
  assert.equal(b.seen[0].body.store, undefined);
});

test("tool round trip (Responses): function_call parsed, args match Mira's schema, result returned as function_call_output, usage summed", async () => {
  const args = { utilityId: "document-timeline", intent: "lookup", fileIds: ["f1-abcd1234"], queries: [{ family: "protocol", siteId: "SIM-ALPHA", eventDate: "2026-03-05" }] };
  const b = fakeBinding((n) => n === 1 ? resp([call("startUtility", args)]) : resp([{ type: "message", id: "m1", status: "completed", role: "assistant", content: [{ type: "output_text", text: "proposed", annotations: [] }] }]));
  let parked;
  const r = await generateText({ model: lunaOn(b), prompt: "which version applied", maxRetries: 0, stopWhen: stepCountIs(2), providerOptions: PO,
    tools: { startUtility: tool({ description: "propose", inputSchema: StartUtilityInput, execute: async (i) => { parked = i; return { parked: true }; } }) } });
  assert.deepEqual(parked.queries[0], args.queries[0]);
  assert.equal(b.seen.length, 2);
  assert.ok(b.seen[1].body.input.some((i) => i.type === "function_call_output" && i.call_id === "c1"));
  assert.equal(r.text, "proposed");
  assert.equal(r.totalUsage.outputTokens, 600);
});

test("arguments outside the closed schema never reach execute()", async () => {
  const b = fakeBinding(() => resp([call("startUtility", { utilityId: "document-timeline", intent: "lookup", fileIds: ["f1"], extra: "x" })]));
  let ran = false;
  await generateText({ model: lunaOn(b), prompt: "x", maxRetries: 0, stopWhen: stepCountIs(1),
    tools: { startUtility: tool({ description: "d", inputSchema: StartUtilityInput, execute: async () => { ran = true; return {}; } }) } });
  assert.equal(ran, false);
});

test("usage accounting: cached input and reasoning tokens map as expected and price at the Luna list rates (reasoning is inside output)", async () => {
  const b = fakeBinding(() => sseOk(USAGE));
  const r = streamText({ model: lunaOn(b), prompt: "hi", maxRetries: 0 });
  await drain(r);
  const u = await r.totalUsage;
  assert.deepEqual([u.inputTokens, u.inputTokenDetails.noCacheTokens, u.inputTokenDetails.cacheReadTokens, u.outputTokens, u.outputTokenDetails.reasoningTokens], [1000, 400, 600, 300, 200]);
  assert.ok(Math.abs(lunaCost(u) - 0.000196) < 1e-12);
});

test("a completed stream WITHOUT usage yields no token counts (so it must be recorded as unknown spend, never $0)", async () => {
  const b = fakeBinding(() => sseOk(null));
  const r = streamText({ model: lunaOn(b), prompt: "hi", maxRetries: 0 });
  await drain(r);
  const u = await r.totalUsage;
  assert.equal(u.inputTokens, undefined);
  assert.equal(u.outputTokens, undefined);
  assert.equal(finalCost("@cf/openai/gpt-oss-120b", [{ n: 1, state: "nousage", inTok: 0, outTok: 0 }]).known, false);
});

test("provider failures: a 429 is dispatched exactly once with maxRetries 0; a gateway error envelope surfaces as an error", async () => {
  const b429 = fakeBinding(() => json({ error: { message: "rate limited", type: "rate_limit" } }, 429));
  let streamErr;
  await drain(streamText({ model: lunaOn(b429), prompt: "hi", maxRetries: 0, onError: ({ error }) => { streamErr = error; } }));
  assert.ok(streamErr, "the error is surfaced");
  assert.equal(b429.seen.length, 1, "no SDK retry");
  const bEnv = fakeBinding(() => json({ success: false, error: [{ code: 2040, message: "provider not configured" }] }, 400));
  await assert.rejects(generateText({ model: lunaOn(bEnv), prompt: "hi", maxRetries: 0 }));
  assert.equal(bEnv.seen.length, 1);
});

test("Chat Completions via catalog slug: binding.run with the chat-completions endpoint (the Responses API is not reachable by slug in this SDK)", async () => {
  const b = fakeBinding(() => sseOk(USAGE));
  await generateText({ model: createAI({ binding: b, ...GATEWAY })("openai/gpt-6-luna"), prompt: "hi", maxRetries: 0, tools: TOOLS() }).catch(() => {});
  const q = b.seen[0];
  assert.equal(q.run, true);
  assert.equal(q.opts.openaiEndpoint, "/v1/chat/completions");
  assert.ok(q.input.tools?.length);
});

test("a `run`-only binding cannot carry the Responses path (the reason the agent's binding also exposes a metered fetch); it fails closed with zero provider calls", async () => {
  const upstream = fakeBinding(() => sseOk(USAGE));
  await assert.rejects(generateText({ model: lunaOn({ run: upstream.run }), prompt: "hi", maxRetries: 0 }));
  assert.equal(upstream.seen.length, 0);
});

// ---- GPT-6.2-Sol through the same pinned stack (ADR-46). Same caveat: this proves the request shape built by the installed SDK, not provider acceptance.
test("Sol wire shape: the pinned SDK sends gpt-6.2-sol with low effort and no cache-retention or sampling fields, and Mira's boundary accepts it", async () => {
  const { checkResponsesRequest, responsesUrl } = await imp("src/runtime/think-responses.ts");
  const { WORKSPACE_EXTENDED_PROFILE } = await imp("src/runtime/think-accounting.ts");
  const b = fakeBinding(() => sseOk(USAGE));
  const sol = createAI({ binding: b, ...GATEWAY })(createOpenAI({ apiKey: "unused", headers: { "cf-aig-collect-log-payload": "false", "cf-aig-no-wholesale": "true" } }).responses("gpt-6.2-sol"));
  await drain(streamText({ model: sol, prompt: "hi", maxOutputTokens: WORKSPACE_EXTENDED_PROFILE.maxOutputTokens, maxRetries: 0, tools: TOOLS(),
    providerOptions: { openai: { ...PO.openai, reasoningEffort: WORKSPACE_EXTENDED_PROFILE.reasoningEffort } } }));
  const q = b.seen[0];
  assert.equal(q.body.model, "gpt-6.2-sol");
  assert.deepEqual(q.body.reasoning, { effort: "low" });
  assert.equal(q.body.max_output_tokens, 4096);
  assert.equal(q.body.store, false);
  for (const field of ["prompt_cache_options", "prompt_cache_retention", "temperature", "top_p", "service_tier", "instructions"]) assert.equal(Object.hasOwn(q.body, field), false, field);
  // The Worker's outbound check (routing tool profile here) accepts exactly this request for the Sol model and refuses it for Luna.
  // Built as ProjectAgent.getModel builds it (same provider headers), then checked by the Worker boundary.
  const init = { method: "POST", headers: q.headers, body: JSON.stringify({ ...q.body, max_output_tokens: THINK_PROFILE.maxOutputTokens }) };
  const cfg = { gatewayId: "gw-test", byokAlias: "openai-main" };
  assert.equal(checkResponsesRequest("openai/gpt-6.2-sol", responsesUrl("gw-test"), init, cfg).ok, true,
    JSON.stringify(checkResponsesRequest("openai/gpt-6.2-sol", responsesUrl("gw-test"), init, cfg)));
  assert.equal(checkResponsesRequest("openai/gpt-6-luna", responsesUrl("gw-test"), init, cfg).ok, false);
});
