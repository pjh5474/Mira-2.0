// Continuous pilot envelope (2026-12-08, deployment checklist §D) on the real pinned Think SDK in workerd with the fake provider: a monthly
// `pilot-YYYY-MM` envelope bounds Think spend across conversations by its owner-set cap, does not apply the per-conversation request counts
// across the organization, keeps every conversation's own limits, and survives a release redeploy (same storage, same envelope). Synthetic
// text only; no network, no model, no deployment.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { start } from "./harness.mjs";
import { modeVars } from "../lib/mode-vars.mjs";

const token = "local-pilot-fixture";
const ENVELOPE = "pilot-2035-05";
// Luna keeps the fixtures cheap: $0.10 per request, $0.30 per conversation (Think role) and a minimum pilot cap of $0.30.
const vars = (capUsd, extra = {}) => ({ ...modeVars("think", { workspace: true, model: "openai/gpt-6-luna", byokAlias: "default", experimentId: "rt", capUsd: 0.30 }),
  MIRA_THINK_EXPERIMENT_ID: ENVELOPE, MIRA_THINK_EXPERIMENT_CAP_USD: String(capUsd), MIRA_STUDIO_TOKEN: token, AI_GATEWAY_ID: "gw-rt", ...extra });

async function boot(t, capUsd, persist) {
  const h = await start(vars(capUsd), persist);
  t.after(() => h.stop());
  const json = async (path, method = "GET", body, code = 200) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const r = await h.worker.fetch(`http://t/api/studio${path}`, { method, headers: { authorization: `Bearer ${token}`,
      ...(payload === undefined ? {} : { "content-type": "application/json", "content-length": String(Buffer.byteLength(payload)) }) }, body: payload });
    const value = await r.json();
    assert.equal(r.status, code, JSON.stringify(value));
    return value;
  };
  const create = async (title) => `/cases/${(await json("/cases", "POST", { title }, 201)).id}`;
  const submit = (path, text, code = 202) => json(`${path}/ask`, "POST", { task: "workspace", text, key: crypto.randomUUID() }, code);
  const finish = (path, run) => h.until(async () => (await json(`${path}/ask/history`)).turns.find((r) => r.runId === run.thinkRunId && r.state !== "in_progress") || null);
  const answer = async (path, text) => {
    await h.script([{ kind: "text", text: `Answered: ${text}` }]);
    const run = await submit(path, text);
    assert.equal((await finish(path, run)).state, "answered");
    return run;
  };
  return { h, json, create, submit, finish, answer };
}

test("a pilot envelope is reported as such and accepts the owner's cap above the model's experiment reservation", async (t) => {
  const { json } = await boot(t, 0.80);
  const s = await json("/status");
  assert.deepEqual(s.thinkExperiment, { id: ENVELOPE, capUsd: 0.80, kind: "pilot" });
  assert.equal(s.thinkWorkspaceEnabled, true);
  assert.equal(s.thinkWorkspaceProfile.maxRequests, 2, "the per-conversation request counts are unchanged");
});

test("the pilot envelope does not count requests across conversations; each conversation keeps its own request limit", async (t) => {
  const { h, create, submit, answer } = await boot(t, 0.80);
  const a = await create("PILOT-A"), b = await create("PILOT-B"), c = await create("PILOT-C");
  await answer(a, "First synthetic request in A.");
  await answer(a, "Second synthetic request in A.");
  // Under an experiment envelope the third request anywhere is refused with request_limit (workspace.test.mjs); the pilot envelope admits it.
  await answer(b, "First synthetic request in B.");
  await answer(c, "First synthetic request in C.");
  assert.match((await submit(a, "Third synthetic request in A.", 403)).reason, /request_limit/, "the conversation's own limit still applies");
  const envelope = (await h.ledger(`experiment-${ENVELOPE}`)).runs.filter((r) => r.role === "think");
  const charged = envelope.filter((r) => r.spentUsd > 0);
  assert.equal(charged.length, 4);
  assert.ok(charged.every((r) => r.settled && !r.uncertain && !r.unreconciled && r.reservedUsd === 0.10));
  // The conversation-level refusal books and releases its envelope row at zero cost (no count limit on the envelope; no spend).
  assert.deepEqual(envelope.filter((r) => !(r.spentUsd > 0)).map((r) => [r.settled, r.spentUsd, r.outcome]), [[true, 0, "not_started"]]);
});

test("the pilot cap bounds Think spend across conversations and refuses before any dispatch when exhausted", async (t) => {
  const { h, create, submit, finish, answer } = await boot(t, 0.30);
  const paths = [await create("PILOT-1"), await create("PILOT-2"), await create("PILOT-3"), await create("PILOT-4")];
  await h.script([0, 1, 2].map((i) => ({ kind: "text", text: `slow ${i}`, delayMs: 6000 })));
  const running = [];
  for (const p of paths.slice(0, 3)) running.push([p, await submit(p, `Synthetic request ${p.slice(-4)}.`)]);
  const calls = (await h.calls()).length;
  const refused = await submit(paths[3], "Synthetic request beyond the cap.", 403);
  assert.match(refused.reason, /^pilot budget: budget_exhausted/);
  assert.equal((await h.calls()).length, calls, "the refused request reached no provider");
  for (const [p, run] of running) assert.equal((await finish(p, run)).state, "answered");
  // Spend, not the number of requests, is what the envelope bounds: the settled requests cost far less than their reservations.
  const envelope = (await h.ledger(`experiment-${ENVELOPE}`)).runs.filter((r) => r.role === "think");
  assert.equal(envelope.filter((r) => !r.settled).length, 0, "the refusal left nothing reserved");
  await answer(paths[3], "Synthetic request after settlement.");
});

test("a release redeploy keeps the same pilot envelope and its history", async (t) => {
  const persist = mkdtempSync(join(tmpdir(), "think-rt-pilot-"));
  const first = await boot(t, 0.30, persist);
  const a = await first.create("PILOT-RELEASE-A");
  await first.answer(a, "Before the release.");
  await first.h.stop();
  // The next release: same storage, same envelope id, the owner raised the monthly cap.
  const second = await boot(t, 0.50, persist);
  assert.deepEqual((await second.json("/status")).thinkExperiment, { id: ENVELOPE, capUsd: 0.50, kind: "pilot" });
  const b = await second.create("PILOT-RELEASE-B");
  await second.answer(b, "After the release.");
  const envelope = (await second.h.ledger(`experiment-${ENVELOPE}`)).runs.filter((r) => r.role === "think");
  assert.equal(envelope.length, 2, "the envelope carries the earlier release's settled request");
  assert.ok(envelope.every((r) => r.settled && r.spentUsd > 0));
});
