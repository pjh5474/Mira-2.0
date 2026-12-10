// Pure rules: per-invocation admission, final cost classification (proven zero vs measured vs unknown), SSE usage parsing, and the shared utility request contract.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const imp = (p) => import(pathToFileURL(join(process.cwd(), p)).href);
const { admitInvocation, finalCost, SseUsage, resultUsage, estimateInputTokens, THINK_PROFILE, TIMELINE_PROFILE, WORKSPACE_PROFILE, workspaceProfile, SOL_MODEL } = await imp("src/runtime/think-accounting.ts");
const { normalizeRequest, normalizeThinkInput, caseFileIds } = await imp("src/utilities/request.ts");
const { releaseRun, reserveRun } = await imp("src/studio/ledger-core.ts");

test("confirmed zero-dispatch releases leave execution capacity but cannot exceed the booking-attempt cap", () => {
  const state = { runs: [] };
  const limits = { perRunUsd: 0.10, perCaseUsd: 0.30, minStartUsd: 0.10 };
  const booking = { role: "think", fixedLimitUsd: 0.10, maxRoleRuns: 2, maxRoleBookings: 6 };
  for (let index = 0; index < 6; index++) {
    const runId = String(index);
    assert.ok(reserveRun(state, { ...booking, runId, label: runId }, limits, 0).ok);
    assert.equal(releaseRun(state, runId), "released");
  }
  assert.equal(reserveRun(state, { ...booking, runId: "seventh", label: "seventh" }, limits, 0).reason, "booking_attempt_limit");
});

test("public E1-L follow-up fixtures preserve explicit lookup tuples and reject unsupported attachments", () => {
  const set = JSON.parse(readFileSync(new URL("../evals/think-routing/e1l-followup.dev.json", import.meta.url), "utf8"));
  for (const { id, case: fixture, expect } of set.utterances.filter((row) => row.expect.kind === "start_utility")) {
    const files = set.fixtures[fixture].map((name, i) => ({name, sha256:String(i).padStart(64,"0")}));
    const ids = new Map(caseFileIds(files).map(({name,id}) => [name,id]));
    const input = {utilityId:expect.utilityId,intent:expect.intent,fileIds:expect.files.map((name) => ids.get(name)),
      ...(expect.queries ? {queries:expect.queries} : {})};
    const result = normalizeThinkInput(input, files);
    assert.ok(result.ok, id);
    assert.deepEqual(result.request.queries, expect.queries ?? [], id);
    assert.deepEqual(result.request.files, expect.files, id);
  }
  for (const includePdf of [false,true]) {
    const files = (includePdf ? set.fixtures["mixed-attachments"] : set.fixtures.unsupported).map((name) => ({name,sha256:"a".repeat(64)}));
    const result = normalizeThinkInput({utilityId:"document-timeline",intent:"inventory",fileIds:caseFileIds(files).map(({id}) => id)},files);
    assert.equal(result.ok,false);
    assert.match(result.errors.join(" "),/\.png is not accepted/);
  }
});

const M = "@cf/openai/gpt-oss-120b";
const call = (state, i = 100, o = 10, n = 1) => ({ n, state, inTok: i, outTok: o });

test("admission: a booked request admits one more call only inside the reservation, the call cap and the input ceiling", () => {
  const base = { model: M, rowModel: M, requestUsd: 0.03, calls: [], maxCalls: 5, inputs: { messages: ["x".repeat(2000)] } };
  assert.equal(admitInvocation(base).ok, true);
  assert.match(admitInvocation({ ...base, model: "other" }).reason, /model/);
  assert.match(admitInvocation({ ...base, calls: [1, 2, 3, 4, 5].map((n) => call("usage", 10, 10, n)) }).reason, /at most 5/);
  assert.match(admitInvocation({ ...base, calls: [call("dispatched")] }).reason, /not established/);
  assert.match(admitInvocation({ ...base, calls: [call("nousage")] }).reason, /not established/);
  assert.match(admitInvocation({ ...base, inputs: { m: "x".repeat(40000) } }).reason, /input too large/);
  assert.match(admitInvocation({ ...base, requestUsd: 0.0001 }).reason, /exceed the request reservation/);
  assert.match(admitInvocation({ ...base, rowModel: "x", model: "x" }).reason, /not priced/);
});

test("admission: measured prior usage counts toward the projection", () => {
  const calls = [call("usage", 40000, 700)]; // already close to the cap
  const r = admitInvocation({ model: M, rowModel: M, requestUsd: 0.03, calls, maxCalls: 5, inputs: { a: "b" } });
  assert.equal(r.ok, true);
  const r2 = admitInvocation({ model: M, rowModel: M, requestUsd: 0.03, calls: [call("usage", 80000, 3000)], maxCalls: 5, inputs: { a: "b" } });
  assert.equal(r2.ok, false);
});

test("the Timeline candidate admits the observed estimated size and ten capped Luna calls within the reservation", () => {
  const model = "openai/gpt-6-luna";
  const inputAt = (estimatedTokens) => ({ input: "x".repeat(estimatedTokens * 2 - JSON.stringify({ input: "" }).length) });
  const { maxSteps, maxOutputTokens, maxInputTokensPerCall } = TIMELINE_PROFILE;
  const base = { model, rowModel: model, requestUsd: 0.10, calls: [], maxCalls: maxSteps, maxOutputTokens };
  const observedSize = inputAt(17008);
  assert.equal(estimateInputTokens(observedSize), 17008);
  assert.equal(admitInvocation({ ...base, inputs: observedSize }).limit, "input", "routing still uses 16,000");
  assert.equal(admitInvocation({ ...base, inputs: observedSize, maxInputTokensPerCall }).ok, true);
  const calls = Array.from({ length: maxSteps }, (_, n) => call("usage", maxInputTokensPerCall, maxOutputTokens, n + 1));
  const atCeiling = { ...base, inputs: inputAt(maxInputTokensPerCall), maxInputTokensPerCall };
  assert.deepEqual(admitInvocation({ ...atCeiling, calls: calls.slice(0, -1) }), { ok: true, estInput: 32000 });
  assert.equal(admitInvocation({ ...atCeiling, calls }).limit, "invocations");
  assert.equal(admitInvocation({ ...atCeiling, calls: calls.slice(0, -1), requestUsd: 0.055 }).limit, "reservation");
  assert.equal(admitInvocation({ ...atCeiling, inputs: inputAt(maxInputTokensPerCall + 1) }).limit, "input");
  assert.ok(Math.abs(finalCost(model, calls).costUsd - 0.05536) < 1e-12);
  const booking = { runId: "timeline-run", role: "think", label: "confirmation", fixedLimitUsd: base.requestUsd };
  const fresh = () => ({ files: [], acks: [], runs: [] });
  assert.deepEqual(reserveRun(fresh(), { ...booking, roleCapUsd: 0.10 }, { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.25 }, 0), { ok: true, limitUsd: 0.10 });
  const experiment = fresh();
  const envelope = { perRunUsd: 0.10, perCaseUsd: 0.10, minStartUsd: 0.10 };
  assert.deepEqual(reserveRun(experiment, booking, envelope, 0), { ok: true, limitUsd: 0.10 });
  assert.equal(reserveRun(experiment, { ...booking, runId: "second-run", label: "another request" }, envelope, 0).reason, "budget_exhausted");
});

test("F1: an experiment envelope keeps its admitted model, cap and request reservation (Luna cohort cannot be widened to Sol)", () => {
  const LUNA = "openai/gpt-6-luna";
  const luna = { model: LUNA, capUsd: 0.30, requestUsd: 0.10 }, sol = { model: SOL_MODEL, capUsd: 4.00, requestUsd: 2.00 };
  const lunaLimits = { perRunUsd: 0.10, perCaseUsd: 0.30, minStartUsd: 0.10 }, solLimits = { perRunUsd: 2.00, perCaseUsd: 4.00, minStartUsd: 2.00 };
  const book = (runId, e) => ({ runId, role: "think", label: `request:${runId}`, fixedLimitUsd: e.requestUsd, envelope: e });
  const cohort = { files: [], acks: [], runs: [] };
  // First reservation binds the cohort; the arm settles at a measured cost (quiescent, reconciled).
  assert.deepEqual(reserveRun(cohort, book("arm-1", luna), lunaLimits, 5), { ok: true, limitUsd: 0.10 });
  assert.deepEqual(cohort.envelope, { ...luna, boundAt: 5 });
  Object.assign(cohort.runs[0], { settled: true, spentUsd: 0.02 });
  // The reported case: the same experiment id redeployed with the Sol preset ($2.00 per request against a $4.00 ceiling) is refused, and nothing is booked.
  const widened = reserveRun(cohort, book("arm-2-sol", sol), solLimits, 6);
  assert.equal(widened.ok, false); assert.equal(widened.reason, "envelope_identity_mismatch");
  assert.equal(cohort.runs.length, 1); assert.deepEqual(cohort.envelope, { ...luna, boundAt: 5 });
  // A cap change alone or a request change alone is refused as well; a cap that disagrees with the stated identity is refused before binding.
  assert.equal(reserveRun(cohort, book("cap", { ...luna, capUsd: 0.60 }), { ...lunaLimits, perCaseUsd: 0.60 }, 7).reason, "envelope_identity_mismatch");
  assert.equal(reserveRun(cohort, book("req", { ...luna, requestUsd: 0.20 }), lunaLimits, 7).reason, "envelope_identity_mismatch");
  assert.equal(reserveRun(cohort, book("lim", luna), { ...lunaLimits, perCaseUsd: 4.00 }, 7).reason, "envelope_cap_mismatch");
  assert.equal(reserveRun(cohort, { ...book("fixed", luna), fixedLimitUsd: 2.00 }, lunaLimits, 7).reason, "envelope_request_mismatch");
  // The same identity (e.g. the specialist arm, which changes no accounting input) continues the cohort under the original ceiling.
  assert.deepEqual(reserveRun(cohort, book("arm-2", luna), lunaLimits, 8), { ok: true, limitUsd: 0.10 });
  // A legacy envelope that holds runs but no recorded identity cannot be bound after the fact.
  const legacy = { files: [], acks: [], runs: [{ runId: "old", role: "think", label: "x", reservedUsd: 0.10, spentUsd: 0.10, settled: true, unreconciled: false }] };
  assert.equal(reserveRun(legacy, book("new", luna), lunaLimits, 9).reason, "envelope_identity_unrecorded");
  assert.equal(legacy.runs.length, 1); assert.equal(legacy.envelope, undefined);
});

test("sixteen worst-case workspace Luna calls fit the unchanged reservation", () => {
  const model = "openai/gpt-6-luna";
  const { maxSteps, maxInputTokensPerCall, maxOutputTokens, requestUsd } = WORKSPACE_PROFILE;
  assert.equal(maxSteps, 16);
  const calls = Array.from({ length: maxSteps }, (_, n) => ({
    ...call("usage", maxInputTokensPerCall, maxOutputTokens, n + 1), writeTok: maxInputTokensPerCall
  }));
  const inputs = "x".repeat(maxInputTokensPerCall * 2 - 2);
  const args = { model, rowModel: model, requestUsd, maxCalls: maxSteps, maxInputTokensPerCall, maxOutputTokens, inputs };
  assert.deepEqual(admitInvocation({ ...args, calls: calls.slice(0, -1) }), { ok: true, estInput: 32000 });
  assert.equal(admitInvocation({ ...args, calls }).limit, "invocations");
  assert.equal(admitInvocation({ ...args, calls: calls.slice(0, -1), requestUsd: 0.088575 }).limit, "reservation");
  assert.ok(Math.abs(finalCost(model, calls).costUsd - 0.088576) < 1e-12);
});

test("standard Sol admits 128,000 estimated input tokens only while the request reservation has room", () => {
  const { maxSteps, maxInputTokensPerCall, maxOutputTokens, requestUsd, caseUsd, experimentUsd } = workspaceProfile({ MIRA_THINK_MODEL: SOL_MODEL });
  assert.deepEqual([maxSteps, maxInputTokensPerCall, maxOutputTokens, requestUsd, caseUsd, experimentUsd], [16, 128_000, 3072, 2, 4, 4]);
  const inputs = (tokens) => "x".repeat(tokens * 2 - 2);
  const admit = (calls, tokens) => admitInvocation({ model: SOL_MODEL, rowModel: SOL_MODEL, requestUsd, maxCalls: maxSteps,
    maxInputTokensPerCall, maxOutputTokens, inputs: inputs(tokens), calls });
  assert.deepEqual(admit([], 32_743), { ok: true, estInput: 32_743 });
  assert.deepEqual(admit([], 128_000), { ok: true, estInput: 128_000 });
  assert.equal(admit([], 128_001).limit, "input");

  const calls = Array.from({ length: maxSteps }, (_, n) => ({
    ...call("usage", maxInputTokensPerCall, maxOutputTokens, n + 1), writeTok: maxInputTokensPerCall
  }));
  assert.ok(Math.abs(finalCost(SOL_MODEL, calls).costUsd - 5.61152) < 1e-12);
  assert.equal(admit(calls.slice(0, 4), 128_000).ok, true);
  assert.equal(admit(calls.slice(0, 5), 128_000).limit, "reservation");
  assert.equal(admit(calls.slice(0, 5), 86_272).ok, true);
  assert.equal(admit(calls.slice(0, 5), 86_273).limit, "reservation");
  assert.equal(admit(calls, 1000).limit, "invocations");
  assert.match(admit([call("nousage", 0, 0, 1)], 1000).reason, /usage of an earlier invocation is not established/);
});

test("final cost: no dispatch = proven zero (release); full usage = measured; anything else = unknown, never 0", () => {
  assert.deepEqual(finalCost(M, []), { kind: "release", costUsd: 0, why: "no invocation was dispatched" });
  const m = finalCost(M, [call("usage", 1000, 100, 1), call("usage", 2000, 200, 2)]);
  assert.equal(m.known, true);
  assert.ok(Math.abs(m.costUsd - (3000 * 0.35 + 300 * 0.75) / 1e6) < 1e-12);
  for (const bad of ["dispatched", "nousage", "error"]) {
    const u = finalCost(M, [call("usage", 1000, 100, 1), call(bad, 0, 0, 2)]);
    assert.equal(u.known, false);
    assert.equal(u.costUsd, null);
  }
  assert.equal(finalCost("unpriced", [call("usage")]).known, false);
});

test("SSE usage parser: last usage and finish reason, split chunks, no content kept", () => {
  const p = new SseUsage();
  const enc = new TextEncoder();
  const s = 'data: {"response":"hi"}\n\ndata: {"finish_reason":"stop","usage":{"prompt_tokens":7,"completion_tokens":3}}\n\ndata: [DONE]\n\n';
  for (let i = 0; i < s.length; i += 7) p.push(enc.encode(s.slice(i, i + 7)));
  p.end();
  assert.deepEqual(p.usage, { inTok: 7, outTok: 3 });
  assert.equal(p.finish, "stop");
  const q = new SseUsage(); q.push(enc.encode('data: {"response":"x"}\n\ndata: [DONE]\n\n')); q.end();
  assert.equal(q.usage, null);
  assert.deepEqual(resultUsage({ usage: { prompt_tokens: 1, completion_tokens: 2 } }), { inTok: 1, outTok: 2 });
  assert.equal(resultUsage({ response: "x" }), null);
  assert.equal(resultUsage({ usage: { prompt_tokens: 1 } }), null);
  for (const body of [
    'data: {"usage":{"prompt_tokens":7,"completion_tokens":3}}\n\ndata: [DONE]\n\n',
    'data: {"finish_reason":"stop","usage":{"prompt_tokens":7,"completion_tokens":3}}\n'
  ]) {
    const incomplete = new SseUsage();
    incomplete.push(enc.encode(body)); incomplete.end();
    assert.equal(incomplete.usage, null);
  }
});

test("the profile constants are the reviewed candidate profile", () => {
  assert.deepEqual({ ...THINK_PROFILE }, { maxSteps: 5, maxOutputTokens: 768, reasoningEffort: "low", maxRetries: 0 });
  assert.ok(estimateInputTokens({ a: "x".repeat(100) }) > 50);
});

const files = [{ name: "Protocol_v1.pdf", sha256: "a".repeat(64) }, { name: "Register.xlsx", sha256: "b".repeat(64) }, { name: "notes.exe", sha256: "c".repeat(64) }];
const Q1 = { family: "protocol", siteId: "SIM-ALPHA", eventDate: "2032-06-14" };

test("request contract: inventory vs lookup are distinct and never silently converted", () => {
  assert.equal(normalizeRequest({ utilityId: "document-timeline", files: ["Protocol_v1.pdf"] }, files).ok, true);
  const inv = normalizeRequest({ utilityId: "document-timeline", files: ["Protocol_v1.pdf"], intent: "inventory", queries: [Q1] }, files);
  assert.equal(inv.ok, false);
  const lk = normalizeRequest({ utilityId: "document-timeline", files: ["Protocol_v1.pdf"], intent: "lookup" }, files);
  assert.equal(lk.ok, false);
  assert.match(lk.errors[0], /needs at least one query/);
  const ok = normalizeRequest({ utilityId: "document-timeline", files: ["Protocol_v1.pdf"], intent: "lookup", queries: [Q1] }, files);
  assert.equal(ok.ok, true);
  assert.equal(ok.request.params.queries, "protocol | SIM-ALPHA | 2032-06-14");
  // the Studio text form goes through the same checks; a malformed line is an error, not a dropped line
  assert.equal(normalizeRequest({ utilityId: "document-timeline", files: ["Protocol_v1.pdf"], queries: "protocol | SIM-ALPHA | 2032-06-14" }, files).request.intent, "lookup");
  assert.equal(normalizeRequest({ utilityId: "document-timeline", files: ["Protocol_v1.pdf"], queries: "protocol | SIM-ALPHA | 2032-06-14\nbroken" }, files).ok, false);
});

test("request contract: dates, duplicates, delimiters, file membership, extensions, counts", () => {
  const r = (queries, fs = ["Protocol_v1.pdf"]) => normalizeRequest({ utilityId: "document-timeline", files: fs, intent: "lookup", queries }, files);
  assert.equal(r([{ ...Q1, eventDate: "2032-13-45" }]).ok, false);
  assert.equal(r([{ ...Q1, eventDate: "tomorrow" }]).ok, false);
  assert.equal(r([Q1, Q1]).ok, false);
  assert.equal(r([{ ...Q1, family: "pro|tocol" }]).ok, false);
  assert.equal(r([Q1], ["missing.pdf"]).ok, false);
  assert.equal(r([Q1], ["notes.exe"]).ok, false);
  assert.equal(r([Q1], ["Protocol_v1.pdf", "Protocol_v1.pdf"]).ok, false);
  assert.equal(r([Q1], []).ok, false);
  assert.equal(normalizeRequest({ utilityId: "nope", files: ["Protocol_v1.pdf"] }, files).ok, false);
});

test("Think form: opaque file ids only; unknown ids and extra keys are refused; names are never selectors", () => {
  const ids = caseFileIds(files);
  const good = { utilityId: "document-timeline", intent: "lookup", fileIds: [ids[0].id], queries: [Q1] };
  const ok = normalizeThinkInput(good, files);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.request.files, ["Protocol_v1.pdf"]);
  assert.equal(normalizeThinkInput({ ...good, fileIds: ["Protocol_v1.pdf"] }, files).ok, false, "a file NAME is not an id");
  assert.equal(normalizeThinkInput({ ...good, fileIds: ["f9-deadbeef"] }, files).ok, false);
  assert.equal(normalizeThinkInput({ ...good, params: { queries: "x" } }, files).ok, false, "closed schema");
  assert.equal(normalizeThinkInput({ ...good, intent: "guess" }, files).ok, false);
  assert.equal(normalizeThinkInput({ ...good, queries: [{ ...Q1, extra: 1 }] }, files).ok, false);
  assert.equal(normalizeThinkInput({ ...good, intent: "inventory", queries: undefined }, files).ok, true);
});
