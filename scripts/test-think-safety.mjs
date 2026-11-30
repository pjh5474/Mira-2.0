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
  assert.deepEqual(e, { MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_THINK_ENABLED: "false", MIRA_THINK_TIMELINE_ENABLED: "false", MIRA_THINK_WORKSPACE_ENABLED: "false", MIRA_THINK_ORIGINALS_ENABLED: "false", MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "false", MIRA_THINK_WORKSPACE_PROFILE: "standard" }, "echo disables all Think and paid execution flags explicitly");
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
    runtimeFlags: { runtime: "echo", paid: "false", think: "true" }, thinkModel: opts.model, thinkRoute: "openai-responses",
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
    runtimeFlags: { runtime: "echo", paid: "false", think: "true" }, thinkModel: options.model, thinkRoute: "openai-responses",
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
    maxOutputTokens: 4096, maxInputTokensPerCall: 48000, durationMs: 240000 } };
  assert.deepEqual(violations("think", wide, extended), []);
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
    runtimeFlags: { runtime: "echo", paid: "false", think: "true" }, thinkRequestUsd: 0.03, thinkBudgetUsd: 0.10,
    thinkProfile: { maxSteps: 5, maxOutputTokens: 768, reasoningEffort: "low", maxRetries: 0, activeTools: ["listCaseFiles", "startUtility", "activate_skill"], approvalExecution: false } };
  assert.deepEqual(violations("think", good), []);
  assert.ok(violations("think", { ...good, paidExecution: true }).length >= 1);
  assert.ok(violations("think", { ...good, runtime: "claude" }).length >= 1);
  assert.ok(violations("echo", { runtime: "echo", paidExecution: false, thinkEnabled: true }).some((x) => /Think/.test(x)));
  assert.ok(violations("echo", { runtime: "echo", paidExecution: true, thinkEnabled: false }).some((x) => /paid/.test(x)));
  assert.ok(violations("live", { runtime: "claude", paidExecution: true, thinkEnabled: true }).some((x) => /Think/.test(x)));
  assert.deepEqual(violations("echo", { runtime: "echo", paidExecution: false, thinkEnabled: false,
    runtimeFlags: { runtime: "echo", paid: "false", think: "false" } }), []);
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
    runtimeFlags: { runtime: "echo", paid: "false", think: "true" }, thinkRequestUsd: 0.03, thinkBudgetUsd: 0.10 };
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
    runtimeFlags: { runtime: "echo", paid: "false", think: "true" }, thinkRequestUsd: 0.03, thinkBudgetUsd: 0.10 };
  assert.deepEqual(violations("think", s, { model: "openai/gpt-6-luna" }), []);
  assert.ok(violations("think", { ...s, thinkOpenAiRouteConfigured: false }, { model: "openai/gpt-6-luna" }).some((x) => /OpenAI route/.test(x)));
  assert.ok(violations("think", { ...s, thinkRoute: "workers-ai" }, { model: "openai/gpt-6-luna" }).some((x) => /route/.test(x)));
  assert.ok(violations("think", { ...s, thinkRoute: undefined }, { model: "openai/gpt-6-luna" }).some((x) => /route/.test(x)));
  assert.ok(violations("think", { ...s, thinkRequestUsd: 0.031 }, { model: "openai/gpt-6-luna" }).some((x) => /budget/.test(x)));
  assert.ok(violations("think", s).some((x) => /model/.test(x)), "the default expectation is the baseline model");
  assert.ok(violations("think", { ...s, thinkProfile: { ...p, reasoningEffort: "high" } }, { model: "openai/gpt-6-luna" }).length >= 1);
});

test("mode verification requires two consecutive exact reads, with a failed or partial read resetting the count", async () => {
  const ok = { version: "v-new", runtime: "echo", paidExecution: false, thinkEnabled: false, runtimeFlags: { runtime: "echo", paid: "false", think: "false" } };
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
