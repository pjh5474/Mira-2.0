// Think v0 safety tests: mode variables, gate invariants (Think can never enable paid Claude execution), the experiment-wide spending cap,
// (pure, no model, no network). Agent lifecycle tests run against the real SDK: scripts/think-rt.
//   node --import ./scripts/shim/register.mjs scripts/test-think-safety.mjs   (npm run test:think-safety)
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { accountingRuns, modeVars, openRuns, verifyMode, violations } from "./lib/mode-vars.mjs";

const imp = (p) => import(pathToFileURL(join(process.cwd(), p)).href);
const { thinkUnavailableReason } = await imp("src/runtime/think-gate.ts");
const { checkGate } = await imp("src/runtime/gate.ts");

// ---------------------------------------------------------------------------------------------- mode variables
test("modes name ALL safety variables explicitly; think never touches the Claude runtime or paid gate", () => {
  const e = modeVars("echo");
  assert.deepEqual(e, { MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_THINK_ENABLED: "false", MIRA_THINK_TIMELINE_ENABLED: "false", MIRA_THINK_WORKSPACE_ENABLED: "false", MIRA_THINK_ORIGINALS_ENABLED: "false", MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "false", MIRA_THINK_WORKSPACE_PROFILE: "standard", MIRA_THINK_SPECIALIST_ENABLED: "false" }, "echo disables all Think and paid execution flags explicitly");
  const th = modeVars("think", { experimentId: "e1", capUsd: 0.4 });
  assert.equal(th.MIRA_RUNTIME, "echo"); assert.equal(th.MIRA_PAID_EXECUTION, "false"); assert.equal(th.MIRA_THINK_ENABLED, "true");
  assert.equal(th.MIRA_THINK_EXPERIMENT_ID, "e1"); assert.equal(th.MIRA_THINK_EXPERIMENT_CAP_USD, "0.4");
  const live = modeVars("live");
  assert.equal(live.MIRA_THINK_ENABLED, "false", "a Claude experiment never enables Think");
  assert.equal(live.MIRA_RUNTIME, "claude");
  assert.equal(live.MIRA_THINK_TIMELINE_ENABLED, "false");
  assert.equal(th.MIRA_THINK_TIMELINE_ENABLED, "false");
  assert.equal(live.MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED, "false");
  assert.equal(th.MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED, "false");
  assert.equal(live.MIRA_THINK_WORKSPACE_PROFILE, "standard");
  assert.equal(th.MIRA_THINK_WORKSPACE_PROFILE, "standard");
});

test("Timeline mode requires the one-request Luna envelope and exact deployed profile", () => {
  const opts = { experimentId: "timeline-02", capUsd: 0.10, timeline: true, model: "openai/gpt-6-luna", byokAlias: "default" };
  const vars = modeVars("think", opts);
  assert.equal(vars.MIRA_THINK_TIMELINE_ENABLED, "true");
  assert.equal(Number(vars.MIRA_THINK_REQUEST_USD), 0.10);
  assert.equal(Number(vars.MIRA_BUDGET_THINK_USD), 0.10);
  assert.throws(() => modeVars("think", { ...opts, capUsd: 0.03 }), /--timeline/);
  assert.throws(() => modeVars("think", { ...opts, model: undefined }), /--timeline/);
  const malformed = { thinkTimelineEnabled: true, thinkTimelineProfile: { maxSteps: 11 } };
  assert.ok(violations("think", malformed, { timeline: true }).includes("Timeline profile differs from the approved limits or tools"));
  assert.ok(violations("think", malformed).includes("Timeline readiness differs from the requested mode"));
  const report = {
    runtime: "echo", paidExecution: false, thinkEnabled: true, thinkTimelineEnabled: true, version: "timeline-worker",
    thinkSpecialistEnabled: false, runtimeFlags: { runtime: "echo", paid: "false", think: "true" }, thinkModel: opts.model, thinkRoute: "openai-responses",
    thinkExperiment: { id: opts.experimentId, capUsd: opts.capUsd }, thinkOpenAiRouteConfigured: true, thinkRequestUsd: 0.10, thinkBudgetUsd: 0.10,
    thinkProfile: { maxSteps: 5, maxOutputTokens: 768, reasoningEffort: "low", maxRetries: 0, approvalExecution: false, activeTools: ["listCaseFiles", "startUtility", "activate_skill"] },
    thinkTimelineProfile: { maxSteps: 10, maxOutputTokens: 3072, reasoningEffort: "low", maxRetries: 0, durationMs: 120000, maxInputTokensPerCall: 32000,
      activeTools: ["ls", "find", "grep", "read", "activate_skill", "read_skill_resource", "buildTimelineWorkbook"] }
  };
  assert.deepEqual(violations("think", report, { ...opts, version: report.version }), []);
  assert.ok(violations("think", { ...report, thinkRequestUsd: 0.03 }, opts).some((issue) => /budget/.test(issue)));
  assert.ok(violations("think", { ...report, thinkTimelineProfile: { ...report.thinkTimelineProfile, maxInputTokensPerCall: 16000 } }, opts).some((issue) => /Timeline profile/.test(issue)));
});

test("originals require a workspace opt-in and exact verification of the reader tool", () => {
  const options = { experimentId: "sim-dal", capUsd: 0.30, workspace: true, originals: true, model: "openai/gpt-6-luna", byokAlias: "default" };
  assert.throws(() => modeVars("think", { ...options, workspace: false }), /--originals requires --workspace/);
  assert.equal(modeVars("think", { ...options, originals: false }).MIRA_THINK_ORIGINALS_ENABLED, "false");
  assert.equal(modeVars("think", options).MIRA_THINK_ORIGINALS_ENABLED, "true");
  const status = {
    runtime: "echo", paidExecution: false, thinkEnabled: true, thinkWorkspaceEnabled: true, thinkOriginalsEnabled: true,
    thinkSpecialistEnabled: false, runtimeFlags: { runtime: "echo", paid: "false", think: "true" }, thinkModel: options.model, thinkRoute: "openai-responses",
    thinkExperiment: { id: options.experimentId, capUsd: options.capUsd }, thinkOpenAiRouteConfigured: true, thinkRequestUsd: 0.10, thinkBudgetUsd: 0.30,
    thinkProfile: { maxSteps: 5, maxOutputTokens: 768, reasoningEffort: "low", maxRetries: 0, approvalExecution: false, activeTools: ["listCaseFiles", "startUtility", "activate_skill"] },
    thinkWorkspaceProfile: { maxSteps: 16, maxOriginalReads: 12, maxOutputTokens: 3072, reasoningEffort: "low", maxRetries: 0, durationMs: 120000, maxInputTokensPerCall: 32000,
      maxRequests: 2, maxBookings: 6, requestUsd: 0.10, caseUsd: 0.30, experimentUsd: 0.30, approvalExecution: false, name: "standard",
      activeTools: ["ls", "find", "grep", "read", "activate_skill", "read_skill_resource", "buildWorkbook", "readDocument"] }
  };
  assert.deepEqual(violations("think", status, options), []);
  assert.match(violations("think", { ...status, thinkOriginalsEnabled: false }, options).join(), /Originals readiness/);
  assert.match(violations("think", status, { ...options, originals: false }).join(), /Originals readiness/);
  const { activeTools, ...profile } = status.thinkWorkspaceProfile;
  assert.match(violations("think", { ...status, thinkWorkspaceProfile: { ...profile, activeTools: activeTools.filter((tool) => tool !== "readDocument") } }, options).join(), /Workspace profile/);
  const production = { ...options, documentProduction: true };
  assert.throws(() => modeVars("think", { ...production, workspace: false, originals: false }), /--document-production requires --workspace/);
  assert.equal(modeVars("think", production).MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED, "true");
  assert.deepEqual(violations("think", { ...status, thinkDocumentProductionEnabled: true,
    thinkWorkspaceProfile: { ...profile, activeTools: [...activeTools, "proposeDocument", "getDocumentProduction"] } }, production), []);
  assert.match(violations("think", status, production).join(), /Document production readiness/);

  // The extended profile is opt-in, needs the workspace, and must be verified exactly; the reservation and ceilings are unchanged.
  const extended = { ...options, extendedProfile: true };
  assert.throws(() => modeVars("think", { ...extended, workspace: false, originals: false }), /--extended-profile requires --workspace/);
  const vars = modeVars("think", extended);
  assert.equal(vars.MIRA_THINK_WORKSPACE_PROFILE, "extended");
  assert.equal(vars.MIRA_THINK_REQUEST_USD, "0.10");
  assert.equal(vars.MIRA_BUDGET_THINK_USD, "0.30");
  const wide = { ...status, thinkWorkspaceProfile: { ...status.thinkWorkspaceProfile, name: "extended", maxSteps: 24, maxOriginalReads: 16,
    maxOutputTokens: 4096, maxInputTokensPerCall: 80000, durationMs: 240000 } };
  assert.deepEqual(violations("think", wide, extended), []);
  assert.match(violations("think", { ...wide, thinkWorkspaceProfile: { ...wide.thinkWorkspaceProfile, maxInputTokensPerCall: 48000 } }, extended).join(), /Workspace profile/,
    "a deployment still on the earlier 48,000 cap fails the post-deploy check");
  assert.match(violations("think", status, extended).join(), /Workspace profile/);
  assert.match(violations("think", wide, options).join(), /Workspace profile/);
  assert.match(violations("think", { ...wide, thinkWorkspaceProfile: { ...wide.thinkWorkspaceProfile, requestUsd: 0.2 } }, extended).join(), /Workspace profile/);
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
  const good = { runtime: "echo", paidExecution: false, thinkEnabled: true, thinkModel: "@cf/openai/gpt-oss-120b", thinkRoute: "workers-ai",
    thinkSpecialistEnabled: false, runtimeFlags: { runtime: "echo", paid: "false", think: "true" }, thinkRequestUsd: 0.03, thinkBudgetUsd: 0.10,
    thinkProfile: { maxSteps: 5, maxOutputTokens: 768, reasoningEffort: "low", maxRetries: 0, activeTools: ["listCaseFiles", "startUtility", "activate_skill"], approvalExecution: false } };
  assert.deepEqual(violations("think", good), []);
  assert.ok(violations("think", { ...good, paidExecution: true }).length >= 1);
  assert.ok(violations("think", { ...good, runtime: "claude" }).length >= 1);
  assert.ok(violations("echo", { runtime: "echo", paidExecution: false, thinkEnabled: true }).some((x) => /Think/.test(x)));
  assert.ok(violations("echo", { runtime: "echo", paidExecution: true, thinkEnabled: false }).some((x) => /paid/.test(x)));
  assert.ok(violations("live", { runtime: "claude", paidExecution: true, thinkEnabled: true }).some((x) => /Think/.test(x)));
  assert.deepEqual(violations("echo", { runtime: "echo", paidExecution: false, thinkEnabled: false,
    thinkSpecialistEnabled: false, runtimeFlags: { runtime: "echo", paid: "false", think: "false" } }), []);
});

test("Unified Billing is an explicit choice: gate, mode variables and post-deploy check; BYOK unchanged", async () => {
  const { thinkUnavailableReason: gate, thinkBilling } = await imp("src/runtime/think-gate.ts");
  const L = "openai/gpt-6-luna", C = "case-11111111-2222-3333-4444-555555555555";
  const base = { MIRA_THINK_ENABLED: "true", MIRA_PAID_EXECUTION: "false", MIRA_RUNTIME: "echo", MIRA_THINK_EXPERIMENT_ID: "e1", MIRA_THINK_EXPERIMENT_CAP_USD: "0.30", AI: {}, AI_GATEWAY_ID: "mira-gateway" };
  assert.equal(thinkBilling({}), "byok"); assert.equal(thinkBilling({ MIRA_THINK_BILLING: "byok" }), "byok");
  assert.equal(thinkBilling({ MIRA_THINK_BILLING: "unified" }), "unified"); assert.equal(thinkBilling({ MIRA_THINK_BILLING: "wholesale" }), null);
  assert.match(gate(base, L, C), /BYOK alias/, "the default stays BYOK: no alias, no call");
  assert.equal(gate({ ...base, MIRA_THINK_BYOK_ALIAS: "default" }, L, C), null);
  assert.equal(gate({ ...base, MIRA_THINK_BILLING: "unified" }, L, C), null);
  assert.match(gate({ ...base, MIRA_THINK_BILLING: "unified", MIRA_THINK_BYOK_ALIAS: "default" }, L, C), /ambiguous/);
  assert.match(gate({ ...base, MIRA_THINK_BILLING: "credits" }, L, C), /byok or unified/);
  assert.match(gate({ ...base, MIRA_THINK_BILLING: "unified", AI_GATEWAY_ID: undefined }, L, C), /AI_GATEWAY_ID/);
  // Mode variables: one of the two, never both; BYOK sets the alias as before.
  const ub = modeVars("product-think", { experimentId: "echo-smoke-1", capUsd: 0.30, unifiedBilling: true });
  assert.equal(ub.MIRA_THINK_BILLING, "unified"); assert.equal(ub.MIRA_THINK_BYOK_ALIAS, undefined); assert.equal(ub.MIRA_THINK_MODEL, L);
  const by = modeVars("product-think", { experimentId: "echo-smoke-1", capUsd: 0.30, byokAlias: "default" });
  assert.equal(by.MIRA_THINK_BILLING, "byok"); assert.equal(by.MIRA_THINK_BYOK_ALIAS, "default");
  assert.throws(() => modeVars("product-think", { experimentId: "x", capUsd: 0.30, unifiedBilling: true, byokAlias: "default" }), /choose one/);
  assert.throws(() => modeVars("product-think", { experimentId: "x", capUsd: 0.30 }), /--unified-billing or --byok-alias/);
  assert.throws(() => modeVars("think", { experimentId: "x", capUsd: 0.3, unifiedBilling: true }), /only to OpenAI Responses/);
  const live = modeVars("product-live", { experimentId: "wren-eval-1", capUsd: 0.30, unifiedBilling: true, writerRunUsd: 1, writerCaseUsd: 2 });
  assert.equal(live.MIRA_THINK_BILLING, "unified"); assert.equal(live.MIRA_PAID_EXECUTION, "true");
  assert.ok(!JSON.stringify(ub).match(/sk-|KEY|TOKEN/) && !JSON.stringify(live).match(/sk-|KEY|TOKEN/), "no credential variable is ever set by a mode");
  // The post-deploy check compares the reported billing.
  const s = { thinkBilling: "byok" };
  assert.ok(violations("think", s, { billing: "unified" }).some((x) => /Think billing is byok, expected unified/.test(x)));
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

// ProjectAgent admission, settlement, request identity and recovery are tested against the REAL Think SDK in scripts/think-rt (npm run test:think-rt).

test("post-deploy verification asserts the exact version, experiment, cap, model, profile and disabled approvals", () => {
  const profile = { maxSteps: 5, maxOutputTokens: 768, reasoningEffort: "low", maxRetries: 0, activeTools: ["listCaseFiles", "startUtility", "activate_skill"], approvalExecution: false };
  const good = { runtime: "echo", paidExecution: false, thinkEnabled: true, version: "v-new", thinkExperiment: { id: "e1r", capUsd: 0.4 }, thinkModel: "@cf/openai/gpt-oss-120b", thinkRoute: "workers-ai", thinkProfile: profile,
    thinkSpecialistEnabled: false, runtimeFlags: { runtime: "echo", paid: "false", think: "true" }, thinkRequestUsd: 0.03, thinkBudgetUsd: 0.10 };
  const want = { version: "v-new", experimentId: "e1r", capUsd: "0.4" };
  assert.deepEqual(violations("think", good, want), []);
  assert.match(violations("think", { ...good, version: "v-old" }, want).join(), /served version is v-old/, "a same-mode redeploy cannot pass on the old version");
  assert.match(violations("think", { ...good, thinkExperiment: { id: "e1", capUsd: 0.4 } }, want).join(), /experiment is e1/);
  assert.match(violations("think", { ...good, thinkExperiment: { id: "e1r", capUsd: 0.5 } }, want).join(), /cap is 0.5/);
  assert.match(violations("think", { ...good, thinkModel: "@cf/other" }, want).join(), /model/);
  assert.match(violations("think", { ...good, thinkProfile: { ...profile, maxOutputTokens: 256 } }, want).join(), /maxOutputTokens/);
  assert.match(violations("think", { ...good, thinkProfile: { ...profile, activeTools: [...profile.activeTools, "write"] } }, want).join(), /tools/);
  assert.match(violations("think", { ...good, thinkProfile: { ...profile, approvalExecution: true } }, want).join(), /approval/);
  assert.match(violations("think", { ...good, thinkProfile: undefined }, want).join(), /does not report/);
  assert.match(violations("echo", { runtime: "echo", paidExecution: false, thinkEnabled: false, version: "v-old" }, { version: "v-new" }).join(), /version/);
});

test("open accounting: every role and unsettled Think requests block a mode switch; unreconciled spend is reported separately", () => {
  const view = { runs: [
    { runId: "think-aaaa1111", role: "think", settled: false },
    { runId: "bbbb2222", role: "utility", settled: false },
    { runId: "cccc3333", role: "writer", settled: true, unreconciled: true },
    { runId: "dddd4444", role: "judge", settled: true }
  ] };
  const r = openRuns(view, "case X");
  assert.equal(r.active.length, 2);
  assert.ok(r.active.some((x) => x.includes("think")) && r.active.some((x) => x.includes("utility")), "utility rows (no 'finished' field) and Think rows count");
  assert.equal(r.unreconciled.length, 1);
  assert.deepEqual(openRuns({ runs: [] }, "x"), { active: [], unreconciled: [] });
});

// ---------------------------------------------------------------------------------------------- Luna (OpenAI Responses) route
test("think mode: the model is always explicit; the Luna model needs a named BYOK alias (never a key) and nothing else changes", () => {
  assert.equal(modeVars("think", { experimentId: "e1", capUsd: 0.3 }).MIRA_THINK_MODEL, "@cf/openai/gpt-oss-120b");
  const l = modeVars("think", { experimentId: "e1l", capUsd: 0.3, model: "openai/gpt-6-luna", byokAlias: "openai-main" });
  assert.equal(l.MIRA_THINK_MODEL, "openai/gpt-6-luna"); assert.equal(l.MIRA_THINK_BYOK_ALIAS, "openai-main");
  assert.equal(l.MIRA_RUNTIME, "echo"); assert.equal(l.MIRA_PAID_EXECUTION, "false"); assert.equal(l.MIRA_THINK_ENABLED, "true");
  assert.ok(!JSON.stringify(l).match(/sk-|KEY|TOKEN/), "no credential variable is ever set by a mode");
  assert.throws(() => modeVars("think", { experimentId: "e1l", capUsd: 0.3, model: "openai/gpt-6-luna" }), /--byok-alias/);
  assert.throws(() => modeVars("think", { experimentId: "e1l", capUsd: 0.3, model: "openai/gpt-6-luna", byokAlias: "bad alias" }), /--byok-alias/);
  assert.throws(() => modeVars("think", { experimentId: "e1l", capUsd: 0.3, model: "@cf/openai/gpt-oss-120b", byokAlias: "x" }), /only to/);
  assert.throws(() => modeVars("think", { experimentId: "e1l", capUsd: 0.3, model: "openai/gpt-6-luna-pro", byokAlias: "x" }), /must be one of/);
});

test("post-deploy verification for Luna: exact model, route and the OpenAI route configured; a stale or mismatched deployment is a violation", () => {
  const p = { maxSteps: 5, maxOutputTokens: 768, reasoningEffort: "low", maxRetries: 0, activeTools: ["listCaseFiles", "startUtility", "activate_skill"], approvalExecution: false };
  const s = { runtime: "echo", paidExecution: false, thinkEnabled: true, thinkModel: "openai/gpt-6-luna", thinkRoute: "openai-responses", thinkOpenAiRouteConfigured: true, thinkProfile: p,
    thinkSpecialistEnabled: false, runtimeFlags: { runtime: "echo", paid: "false", think: "true" }, thinkRequestUsd: 0.03, thinkBudgetUsd: 0.10 };
  assert.deepEqual(violations("think", s, { model: "openai/gpt-6-luna" }), []);
  assert.ok(violations("think", { ...s, thinkOpenAiRouteConfigured: false }, { model: "openai/gpt-6-luna" }).some((x) => /OpenAI route/.test(x)));
  assert.ok(violations("think", { ...s, thinkRoute: "workers-ai" }, { model: "openai/gpt-6-luna" }).some((x) => /route/.test(x)));
  assert.ok(violations("think", { ...s, thinkRoute: undefined }, { model: "openai/gpt-6-luna" }).some((x) => /route/.test(x)));
  assert.ok(violations("think", { ...s, thinkRequestUsd: 0.031 }, { model: "openai/gpt-6-luna" }).some((x) => /budget/.test(x)));
  assert.ok(violations("think", s).some((x) => /model/.test(x)), "the default expectation is the baseline model");
  assert.ok(violations("think", { ...s, thinkProfile: { ...p, reasoningEffort: "high" } }, { model: "openai/gpt-6-luna" }).length >= 1);
});

test("mode verification requires two consecutive exact reads, with a failed or partial read resetting the count", async () => {
  const ok = { version: "v-new", runtime: "echo", paidExecution: false, thinkEnabled: false, thinkSpecialistEnabled: false, runtimeFlags: { runtime: "echo", paid: "false", think: "false" } };
  const verify = (reads) => verifyMode(async () => {
    const value = reads.shift();
    if (!value) throw new Error("read failed");
    return value;
  }, "echo", { version: "v-new" }, { attempts: reads.length });
  await assert.rejects(verify([null, ok]), /two consecutive/);
  await assert.rejects(verify([ok, null, ok]), /two consecutive/);
  await assert.rejects(verify([{ ...ok, thinkEnabled: undefined }, ok]), /two consecutive/);
  await assert.rejects(verify([ok, { ...ok, runtimeFlags: { ...ok.runtimeFlags, paid: "true" } }]), /configured runtime/);
  assert.deepEqual(await verify([ok, null, ok, ok]), ok);
});

test("ledger errors and incomplete views cannot stand in for a proven missing ledger", () => {
  const id = "experiment-e1l";
  assert.deepEqual(accountingRuns(404, { error: "ledger_not_found", id }, id, true), []);
  assert.deepEqual(accountingRuns(200, { id, runs: [] }, id), []);
  for (const [status, view] of [[404, { error: "unknown case" }], [503, { error: "ledger_unavailable" }], [200, { id }], [200, { id, runs: [{ settled: true }] }]]) {
    assert.throws(() => accountingRuns(status, view, id, true), /accounting unavailable/);
  }
  assert.throws(() => accountingRuns(404, { error: "ledger_not_found", id }, id), /accounting unavailable/);
});

// ---------------------------------------------------------------------------------------------- primary agent models (ADR-33, ADR-46)
test("the primary agent allow-list is Luna (default) and Sol, each with its own reservations, mirrored in the mode script", async () => {
  const ta = await imp("src/runtime/think-accounting.ts");
  const { PRIMARY_MODELS, SOL_MODEL, LUNA_MODEL } = await import("./lib/mode-vars.mjs");
  const { THINK_REQUESTS_PER_CASE } = await imp("src/studio/ledger-core.ts");
  const { hasThinkPrice, thinkRoute, thinkVendorModel, thinkCostUsd } = await imp("src/runtime/pricing.ts");
  assert.deepEqual({ ...ta.PRIMARY_MODELS }, { ...PRIMARY_MODELS });
  assert.deepEqual(Object.keys(ta.PRIMARY_MODELS).sort(), [LUNA_MODEL, SOL_MODEL].sort());
  const fallback = modeVars("think", { experimentId: "cmp-luna", capUsd: 0.30, workspace: true, byokAlias: "default" });
  assert.deepEqual([fallback.MIRA_THINK_MODEL, fallback.MIRA_THINK_REQUEST_USD, fallback.MIRA_BUDGET_THINK_USD], [LUNA_MODEL, "0.10", "0.30"], "Luna is the default primary agent");
  assert.throws(() => modeVars("think", { experimentId: "cmp-luna", capUsd: 0.30, workspace: true }), /--byok-alias/);
  assert.equal(modeVars("think", { experimentId: "routing", capUsd: 0.1 }).MIRA_THINK_MODEL, "@cf/openai/gpt-oss-120b", "routing keeps its default");
  assert.equal(THINK_REQUESTS_PER_CASE, ta.WORKSPACE_PROFILE.maxRequests);
  for (const model of Object.keys(PRIMARY_MODELS)) {
    assert.ok(hasThinkPrice(model) && thinkRoute(model) === "openai-responses" && ta.isPrimaryModel(model), model);
  }
  for (const model of ["@cf/openai/gpt-oss-120b", "openai/gpt-6.2-astra", "openai/gpt-6.1-sol", "gpt-6.2-sol", "toString", undefined]) assert.equal(ta.isPrimaryModel(model), false, String(model));
  assert.equal(thinkVendorModel(SOL_MODEL), "gpt-6.2-sol");
  // Official Standard short-context rates (2026-12-01): $2.00 input, $0.10 cached, $2.50 30-minute write, $10.00 output per 1M tokens.
  assert.equal(thinkCostUsd(SOL_MODEL, { inputTokens: 100_000, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0 }), 0.2);
  assert.equal(thinkCostUsd(SOL_MODEL, { inputTokens: 100_000, outputTokens: 100_000, cachedInputTokens: 100_000, cacheWriteTokens: 0 }), 1.01);
  assert.equal(thinkCostUsd(SOL_MODEL, { inputTokens: 100_000, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 100_000 }), 0.25);
  assert.equal(thinkCostUsd(SOL_MODEL, { inputTokens: 100_000, outputTokens: 0 }), 0.25, "an unreported write count prices uncached input at the write rate");
  assert.equal(thinkCostUsd(SOL_MODEL, { inputTokens: 272_001, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0 }), null, "the long-context tier is unknown spend");
  const env = (model, vars) => ({ MIRA_THINK_WORKSPACE_ENABLED: "true", MIRA_THINK_WORKSPACE_PROFILE: "extended", MIRA_THINK_MODEL: model, ...vars });
  const sol = env(SOL_MODEL, { MIRA_THINK_REQUEST_USD: "2.00", MIRA_BUDGET_THINK_USD: "4.00", MIRA_THINK_EXPERIMENT_CAP_USD: "4" });
  assert.equal(ta.workspaceProfileReady(sol), true);
  const p = ta.workspaceProfile(sol);
  assert.deepEqual([p.requestUsd, p.maxSteps, p.maxOriginalReads, p.maxInputTokensPerCall, p.maxOutputTokens, p.durationMs, p.reasoningEffort],
    [2, 24, 16, 80000, 4096, 240000, "low"], "same profile limits, Sol reservation");
  assert.equal(ta.workspaceProfileReady({ ...sol, MIRA_THINK_REQUEST_USD: "0.10" }), false, "Sol cannot run on the Luna reservation");
  assert.equal(ta.workspaceProfileReady(env(LUNA_MODEL, { MIRA_THINK_REQUEST_USD: "2.00", MIRA_BUDGET_THINK_USD: "4.00", MIRA_THINK_EXPERIMENT_CAP_USD: "4" })), false, "Luna cannot run on the Sol reservation");
  assert.equal(ta.workspaceProfileReady(env("openai/gpt-6.2-astra", { MIRA_THINK_REQUEST_USD: "2.00", MIRA_BUDGET_THINK_USD: "4.00", MIRA_THINK_EXPERIMENT_CAP_USD: "4" })), false);
  // A Sol request is admitted call by call against its own reservation: 48,000 uncached input tokens and 4,096 output cost at most about $0.161.
  const admit = (requestUsd) => ta.admitInvocation({ model: SOL_MODEL, rowModel: SOL_MODEL, requestUsd, calls: [], maxCalls: 24, maxOutputTokens: 4096, maxInputTokensPerCall: 48000,
    inputs: [{ role: "user", content: "x".repeat(90_000) }] });
  assert.equal(admit(2).ok, true);
  assert.equal(admit(0.10).ok, false, "a Sol call does not fit the Luna reservation");
  assert.match(ta.admitInvocation({ model: LUNA_MODEL, rowModel: SOL_MODEL, requestUsd: 2, calls: [], maxCalls: 24, inputs: [] }).reason, /model of this request is fixed/);
});

test("mode variables select Sol only as a workspace primary agent, with its reservation, cap and BYOK alias", async () => {
  const { PRIMARY_MODELS, SOL_MODEL } = await import("./lib/mode-vars.mjs");
  const options = { experimentId: "cmp-sol", capUsd: 4, workspace: true, originals: true, documentProduction: true, extendedProfile: true, model: SOL_MODEL, byokAlias: "default" };
  const vars = modeVars("think", options);
  assert.deepEqual([vars.MIRA_THINK_MODEL, vars.MIRA_THINK_REQUEST_USD, vars.MIRA_BUDGET_THINK_USD, vars.MIRA_THINK_EXPERIMENT_CAP_USD, vars.MIRA_THINK_BYOK_ALIAS, vars.MIRA_THINK_WORKSPACE_PROFILE],
    [SOL_MODEL, "2.00", "4.00", "4", "default", "extended"]);
  assert.deepEqual([vars.MIRA_RUNTIME, vars.MIRA_PAID_EXECUTION], ["echo", "false"]);
  const bare = { ...options, workspace: false, originals: false, documentProduction: false, extendedProfile: false };
  assert.throws(() => modeVars("think", bare), /requires --workspace/);
  assert.throws(() => modeVars("think", { ...bare, timeline: true, capUsd: 0.10 }), /requires --workspace/);
  assert.throws(() => modeVars("think", { ...options, capUsd: 0.30 }), /experiment cap/);
  assert.throws(() => modeVars("think", { ...options, byokAlias: undefined }), /--byok-alias/);
  const luna = modeVars("think", { ...options, model: "openai/gpt-6-luna", capUsd: 0.30 });
  assert.deepEqual([luna.MIRA_THINK_REQUEST_USD, luna.MIRA_BUDGET_THINK_USD], ["0.10", "0.30"], "Luna keeps its verified reservation");
  const status = {
    runtime: "echo", paidExecution: false, thinkEnabled: true, thinkWorkspaceEnabled: true, thinkOriginalsEnabled: true, thinkDocumentProductionEnabled: true,
    thinkSpecialistEnabled: false, runtimeFlags: { runtime: "echo", paid: "false", think: "true" }, thinkModel: SOL_MODEL, thinkRoute: "openai-responses",
    thinkExperiment: { id: options.experimentId, capUsd: 4 }, thinkOpenAiRouteConfigured: true, thinkRequestUsd: 2, thinkBudgetUsd: 4,
    thinkProfile: { maxSteps: 5, maxOutputTokens: 768, reasoningEffort: "low", maxRetries: 0, approvalExecution: false, activeTools: ["listCaseFiles", "startUtility", "activate_skill"] },
    thinkWorkspaceProfile: { maxSteps: 24, maxOriginalReads: 16, maxOutputTokens: 4096, reasoningEffort: "low", maxRetries: 0, durationMs: 240000, maxInputTokensPerCall: 80000,
      maxRequests: 2, maxBookings: 6, ...PRIMARY_MODELS[SOL_MODEL], approvalExecution: false, name: "extended",
      activeTools: ["ls", "find", "grep", "read", "activate_skill", "read_skill_resource", "buildWorkbook", "readDocument", "proposeDocument", "getDocumentProduction"] }
  };
  assert.deepEqual(violations("think", status, options), []);
  assert.match(violations("think", { ...status, thinkRequestUsd: 0.10 }, options).join(), /request or case budget/);
  assert.match(violations("think", { ...status, thinkModel: "openai/gpt-6-luna" }, options).join(), /Think model/);
  assert.match(violations("think", { ...status, thinkWorkspaceProfile: { ...status.thinkWorkspaceProfile, requestUsd: 0.10 } }, options).join(), /Workspace profile/);
  assert.match(violations("think", { ...status, thinkOpenAiRouteConfigured: false }, options).join(), /OpenAI route/);
});

test("Writers cannot use the Think allocation of a case: two requests at the case's own Think reservation", async () => {
  const { productionBudgetRemaining } = await imp("src/studio/ledger-core.ts");
  const think = (reservedUsd, extra = {}) => ({ runId: `think-${reservedUsd}`, role: "think", task: "clinical-workspace", documentProduction: true, reservedUsd, spentUsd: null, settled: false, unreconciled: false, ...extra });
  const c = (runs) => ({ id: "case-x", runs, files: [], acks: [] });
  assert.equal(productionBudgetRemaining(c([think(0.10)]), 2.50, "writer"), 2.30, "Luna: $2.50 less $0.20 protected for two requests (one open)");
  assert.equal(productionBudgetRemaining(c([think(0.10, { settled: true, spentUsd: 0.01 })]), 2.50, "writer"), 2.30);
  assert.equal(productionBudgetRemaining(c([think(2)]), 6, "writer"), 2, "Sol: $6.00 less $4.00 protected for two requests");
  assert.equal(productionBudgetRemaining(c([think(2, { settled: true, spentUsd: 0.25 })]), 6, "writer"), 2, "Sol after a $0.25 turn: the second request stays protected");
  assert.equal(productionBudgetRemaining(c([think(2)]), 6, "think"), 4, "the Think role itself is not limited by the protection");
  // At the deployed default case budget ($2.00) a Sol case has no Writer pool: comparison needs MIRA_BUDGET_TASK_USD raised for that arm.
  assert.equal(productionBudgetRemaining(c([think(2)]), 2, "writer"), 0);
  assert.equal(productionBudgetRemaining(c([think(0.10)]), 2, "writer"), 1.8, "Luna at $2.00: one $1.00 Writer and one $0.80 Writer");
});

test("the shared extended cap admits up to 80,000 estimated input tokens per call for both models, and the reservation guard still binds", async () => {
  const ta = await imp("src/runtime/think-accounting.ts");
  const { LUNA_MODEL, SOL_MODEL } = await import("./lib/mode-vars.mjs");
  const cap = ta.WORKSPACE_EXTENDED_PROFILE.maxInputTokensPerCall;
  assert.equal(cap, 80000);
  assert.equal(ta.WORKSPACE_PROFILE.maxInputTokensPerCall, 32000, "the standard profile is unchanged");
  for (const [key, value] of Object.entries({ maxSteps: 24, maxOriginalReads: 16, maxOutputTokens: 4096, durationMs: 240000, reasoningEffort: "low", maxRetries: 0 })) {
    assert.equal(ta.WORKSPACE_EXTENDED_PROFILE[key], value, key);
  }
  // Inputs whose estimate (JSON characters / 2) is exactly at, or one token over, the cap.
  const sized = (tokens) => {
    const base = JSON.stringify([{ role: "user", content: "" }]).length;
    const inputs = [{ role: "user", content: "x".repeat(tokens * 2 - base) }];
    assert.equal(ta.estimateInputTokens(inputs), tokens);
    return inputs;
  };
  const usage = (n, inTok, outTok, cachedTok, writeTok) => ({ n, state: "usage", inTok, outTok, cachedTok, writeTok });
  const admit = (model, requestUsd, calls, tokens) => ta.admitInvocation({ model, rowModel: model, requestUsd, calls, maxCalls: 24,
    maxOutputTokens: 4096, maxInputTokensPerCall: cap, inputs: sized(tokens) });
  for (const [model, requestUsd] of [[LUNA_MODEL, 0.10], [SOL_MODEL, 2.00]]) {
    assert.equal(admit(model, requestUsd, [], 52810).ok, true, `${model}: the Task A refusal point is now admitted`);
    assert.equal(admit(model, requestUsd, [], cap).ok, true, `${model}: admitted at the cap`);
    const over = admit(model, requestUsd, [], cap + 1);
    assert.deepEqual([over.ok, over.limit], [false, "input"], `${model}: refused one token over the cap`);
    assert.match(over.reason, /input too large \(about 80001 tokens; limit 80000\)/);
  }
  // The reservation guard: measured prior spend plus this call's worst case must stay within the request reservation.
  // Worst case at the cap: Luna 80,000 x $0.125/M + 4,096 x $0.50/M = $0.012048; Sol 80,000 x $2.50/M + 4,096 x $10/M = $0.24096.
  // $0.088 spent: 7 calls x 100,000 written tokens ($0.0125 each) + 4,000 written tokens ($0.0005).
  const lunaPrior = [...Array.from({ length: 7 }, (_, i) => usage(i + 1, 100_000, 0, 0, 100_000)), usage(8, 4_000, 0, 0, 4_000)];
  assert.equal(admit(LUNA_MODEL, 0.10, lunaPrior, 1000).ok, true, "a small call still fits after $0.088");
  const lunaRefused = admit(LUNA_MODEL, 0.10, lunaPrior, cap);
  assert.deepEqual([lunaRefused.ok, lunaRefused.limit], [false, "reservation"], "a call at the cap is refused once it would exceed $0.10");
  // $1.76 spent: 10 calls x 70,000 written tokens ($0.175 each) + 4,000 written tokens ($0.01).
  const solPrior = [...Array.from({ length: 10 }, (_, i) => usage(i + 1, 70_000, 0, 0, 70_000)), usage(11, 4_000, 0, 0, 4_000)];
  const solRefused = admit(SOL_MODEL, 2.00, solPrior, cap);
  assert.deepEqual([solRefused.ok, solRefused.limit], [false, "reservation"], "Sol at the cap is refused once it would exceed $2.00");
  assert.equal(admit(SOL_MODEL, 2.00, solPrior.slice(0, 7), cap).ok, true, "and admitted while the reservation has room");
  // The Task A observed spend leaves room for seven worst-case calls at the cap in each arm.
  const observed = (spent, worst, reservation) => Math.floor((reservation - spent) / worst);
  assert.equal(observed(0.003988, 0.012048, 0.10), 7);
  assert.equal(observed(0.076417, 0.24096, 2.00), 7);
});

