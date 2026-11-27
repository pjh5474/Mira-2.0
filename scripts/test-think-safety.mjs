// Think v0 safety tests: mode variables, gate invariants (Think can never enable paid Claude execution), the experiment-wide spending cap,
// (pure, no model, no network). Agent lifecycle tests run against the real SDK: scripts/think-rt.
//   node --import ./scripts/shim/register.mjs scripts/test-think-safety.mjs   (npm run test:think-safety)
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { modeVars, violations } from "./lib/mode-vars.mjs";

const imp = (p) => import(pathToFileURL(join(process.cwd(), p)).href);
const { thinkUnavailableReason } = await imp("src/runtime/think-gate.ts");
const { checkGate } = await imp("src/runtime/gate.ts");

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

// ProjectAgent admission, settlement, request identity and recovery are tested against the REAL Think SDK in scripts/think-rt (npm run test:think-rt).
