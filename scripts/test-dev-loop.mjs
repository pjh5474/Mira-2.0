// Development-loop safeguards (2026-12-03): the echo container-script argument contract, startup timing parsing, and the change-to-suite map.
//   node --test scripts/test-dev-loop.mjs      (npm run test:dev-loop)
import test from "node:test";
import assert from "node:assert/strict";
import { parseStartup, roundtripArgs, startupBreakdown } from "../src/runtime/startup.ts";
import { affected, FAST } from "./affected-tests.mjs";
import { imageObservation } from "../src/runtime/agent-image.ts";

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
});
