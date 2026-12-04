// Development-loop safeguards (2026-12-03): the echo container-script argument contract, startup timing parsing, and the change-to-suite map.
//   node --test scripts/test-dev-loop.mjs      (npm run test:dev-loop)
import test from "node:test";
import assert from "node:assert/strict";
import { parseStartup, roundtripArgs, startupBreakdown } from "../src/runtime/startup.ts";
import { affected, FAST, imageOnly, serialLane } from "./affected-tests.mjs";
import { imageObservation } from "../src/runtime/agent-image.ts";
import { gatewayConfigured, gatewayConnection } from "../src/runtime/gateway.ts";

test("roundtrip.py contract: its work and output directories always differ, so the final copy of edited.docx is never a same-file copy", () => {
  const d = { input: "/w/runs/r/input", work: "/w/runs/r/work", output: "/w/runs/r/output" };
  for (const outDir of [undefined, "/w/runs/r/work/binding-1"]) {
    const r = roundtripArgs(d, "t.docx", outDir);
    const [input, work, output] = r.args;
    assert.equal(input, "/w/runs/r/input/t.docx");
    assert.notEqual(work, output, "the script copies <work>/edited.docx to <output>/edited.docx");
    assert.equal(r.edited, `${work}/edited.docx`, "the stand-in is taken from the work directory");
    assert.notEqual(r.edited, `${output}/edited.docx`);
    if (outDir) { assert.equal(r.mkdir, output, "the per-binding render directory is created first"); assert.ok(output.startsWith(`${outDir}/`)); }
    else assert.equal(r.mkdir, null);
  }
});

test("startup timing: setup log and process start are parsed; the breakdown separates provisioning, preset install, setup, readiness and staging", () => {
  const raw = "pid1 1000\nsetup-start 1030\napt 39s rc=0\npip 14s rc=0\nnpm-docx 2s rc=0\nskills 3s rc=0\nbroken 5s rc=1\nsetup-end 1060\n";
  const f = parseStartup(raw);
  assert.deepEqual(f, { containerStartAt: 1000, setupStartAt: 1030, setupEndAt: 1060, steps: { apt: 39, pip: 14, "npm-docx": 2, skills: 3 } });
  assert.deepEqual(startupBreakdown({ submittedAt: 990_000, stagedAt: 1_075_000, stageMs: 400, startup: f }),
    { provisioningS: 10, presetInstallS: 30, setupS: 30, readinessS: 15, stagingS: 0.4, steps: f.steps });
  const prebuilt = parseStartup("pid1 1000\n");
  assert.deepEqual(startupBreakdown({ submittedAt: 990_000, stagedAt: 1_012_000, stageMs: 300, startup: prebuilt }),
    { provisioningS: 10, presetInstallS: null, setupS: null, readinessS: 12, stagingS: 0.3, steps: {} }, "a prebuilt image has no setup log");
  assert.equal(startupBreakdown({ submittedAt: 1 }), null, "runs recorded before the instrumentation have no breakdown");
});

test("change-to-suite map: docs select nothing, configuration selects everything, the container path adds a deployed-smoke note", () => {
  assert.deepEqual(affected(["docs/handoff.md"]), { suites: [], think: [], notes: [] });
  assert.equal(affected(["package.json"]).think[0], "*");
  const studio = affected(["src/studio/app.js.txt"]);
  assert.deepEqual(studio.suites, ["typecheck", "test:studio-client"]);
  const container = affected(["src/agents/document-agent.ts"]);
  assert.ok(container.suites.includes("test:dev-loop") && container.notes.length === 1);
  assert.deepEqual(affected(["src/agents/project-agent.ts"]).think, ["lifecycle", "luna", "workspace"]);
  assert.deepEqual(affected(["scripts/think-rt/luna.test.mjs"]).think, ["luna"]);
  assert.deepEqual(affected(["scripts/test-agent-shim.mjs"]).suites, ["typecheck", "test:shim"]);
  assert.deepEqual(affected(["src/somewhere/new.ts"]).suites, FAST, "an unmapped source file selects the whole fast set");
});

test("prebuilt image evidence: a run is ok only when the container's image and its baked role and Skills digest both match", () => {
  const expected = { image: "reg/mira-agent-writer@sha256:aa", skillsSha256: "s1", role: "writer" };
  const manifest = JSON.stringify({ schema: "mira.agent-image/1", role: "writer", skillsSha256: "s1" });
  assert.equal(imageObservation(expected, expected.image, manifest).ok, true);
  assert.deepEqual(Object.values((({ imageMatches, skillsMatch, ok }) => ({ imageMatches, skillsMatch, ok }))(imageObservation(expected, "reg/other@sha256:bb", manifest))), [false, true, false]);
  assert.equal(imageObservation(expected, expected.image, JSON.stringify({ role: "judge", skillsSha256: "s1" })).ok, false, "a judge image under a writer run");
  assert.equal(imageObservation(expected, expected.image, null).ok, false, "no manifest: the managed image, not a prebuilt one");
  assert.equal(imageObservation(expected, expected.image, "{not json").ok, false);
  const states = (img, man) => imageObservation(expected, img, man).state;
  assert.equal(states(undefined, null), "unavailable", "no container to inspect is not evidence about the image: reported as unavailable (still ok:false)");
  assert.equal(imageObservation(expected, undefined, null).ok, false);
  assert.equal(states("reg/other@sha256:bb", manifest), "mismatch", "a different digest is a mismatch");
  assert.equal(states(expected.image, null), "mismatch", "an image without the baked manifest (the managed image) is a mismatch, not unavailable");
  assert.equal(states(expected.image, JSON.stringify({ role: "judge", skillsSha256: "s1" })), "mismatch", "wrong role");
  assert.equal(states(expected.image, JSON.stringify({ role: "writer", skillsSha256: "other" })), "mismatch", "wrong Skills digest");
  assert.equal(states(expected.image, manifest), "match");
});

const D = "a".repeat(64);
const diff = (...l) => l.join("\n");

test("imageOnly: only agent-image configuration lines qualify; an empty diff and any other setting do not", () => {
  const writer = `+      "writer": { "image": "registry.cloudflare.com/x/mira-agent-writer@sha256:${D}" },`;
  assert.equal(imageOnly(diff(writer, `+      "MIRA_AGENT_IMAGES": "prebuilt",`)), true);
  assert.equal(imageOnly(diff(`-      "reader": { "image": "r@sha256:${D}" }`, `+      "reader": { "image": "r@sha256:${D}" },`, writer)), true, "re-commaed sibling entry");
  assert.equal(imageOnly(""), false, "an empty diff (mode-only change, new file) is not image-only");
  assert.equal(imageOnly("@@ -1 +1 @@\n"), false);
  assert.equal(imageOnly(diff(`+      "images": {`, `+      }`)), false, "a bare images or brace line is not enough");
  assert.equal(imageOnly(diff(`-      "MIRA_THINK_ENABLED": "false",`, `+      "MIRA_AGENT_IMAGES": "prebuilt",`)), false, "removing another variable");
  assert.equal(imageOnly(diff(writer, `+      "MIRA_PAID_EXECUTION": "true",`)), false);
  assert.equal(imageOnly(diff(writer, `+      "reader": { "image": "evil@sha256:${D}" },`)), false, "a reader change is not an agent-image change");
});

test("runner rules: the agent-images tag selects the container set plus check; ALL includes check; think-rt and check share one serial lane", () => {
  const img = affected(["wrangler.jsonc#agent-images"]);
  assert.ok(img.suites.includes("check") && img.suites.includes("test:shim") && img.think.length === 0);
  const all = affected(["wrangler.jsonc"]);
  assert.ok(all.suites.includes("check") && all.think[0] === "*", "the full regression runs the wrangler dry-run");
  assert.deepEqual(["npm run test:think-rt", "npm run -s check", "node --test --test-timeout=180000 scripts/think-rt/luna.test.mjs", "npm run -s test:unit"].map(serialLane), [true, true, true, false]);
});

test("Anthropic gateway route: no BYOK alias header unless MIRA_BYOK_ALIAS is set (Unified Billing fallback needs none); everything else is unchanged", () => {
  const env = { CLOUDFLARE_ACCOUNT_ID: "acct", AI_GATEWAY_ID: "gw", AI_GATEWAY_TOKEN: "tok" };
  const unified = gatewayConnection(env, { runId: "r1", role: "judge" });
  assert.equal("cf-aig-byok-alias" in unified.headers, false, "no alias header: the Gateway may fall back to Unified Billing");
  assert.equal(unified.baseUrl, "https://gateway.ai.cloudflare.com/v1/acct/gw/anthropic");
  assert.deepEqual(Object.keys(unified.headers).sort(), ["cf-aig-authorization", "cf-aig-collect-log-payload", "cf-aig-max-attempts", "cf-aig-metadata", "cf-aig-skip-cache"]);
  assert.equal(unified.headers["cf-aig-authorization"], "Bearer tok");
  assert.equal(unified.headers["cf-aig-skip-cache"], "true"); assert.equal(unified.headers["cf-aig-max-attempts"], "1"); assert.equal(unified.headers["cf-aig-collect-log-payload"], "false");
  assert.ok(!("cf-aig-no-wholesale" in unified.headers), "the Anthropic route must not block Unified Billing fallback");
  assert.equal(gatewayConnection({ ...env, MIRA_BYOK_ALIAS: "anthropic-main" }, { role: "document" }).headers["cf-aig-byok-alias"], "anthropic-main", "an explicit alias still selects a stored key");
  assert.equal(gatewayConfigured(env), true); assert.equal(gatewayConfigured({ ...env, AI_GATEWAY_TOKEN: "" }), false);
});
