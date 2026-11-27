// Real pinned @cloudflare/think + workers-ai-provider running in workerd (local), Workers AI replaced by a recording fake. Each test asserts the REQUIRED
// behaviour from the Phase 2 reviews (P2-nn / CC-n); on commit a81b2ec the tests marked [repro] fail, which is the reproduction evidence.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { start } from "./harness.mjs";

let h;
beforeEach(async () => { h = await start(); });
afterEach(async () => { await h?.stop(); });

const parkStep = (fileIds) => ({ kind: "tool", name: "startUtility", args: { utilityId: "document-timeline", intent: "inventory", fileIds }, usage: { p: 300, c: 40 } });
const thinkRuns = async (id) => (await h.ledger(id)).runs.filter((r) => r.role === "think");

test("[regression P2-07] the outbound request carries only the allowlisted tools and the candidate generation profile", async () => {
  await h.reset();
  const id = await h.newCase();
  await h.script([{ kind: "text", text: "ok", usage: { p: 400, c: 20 } }]);
  assert.equal((await h.agent(id, "ask", "hello", "k-prof")).accepted, true);
  await h.until(async () => (await h.calls()).length >= 1);
  const [c] = await h.calls();
  const names = c.inputs.tools.map((t) => t.function?.name ?? t.name).sort();
  assert.deepEqual(names.filter((n) => ["read", "ls", "find", "grep", "write", "edit", "delete", "exec"].includes(n)), [], "no workspace tools");
  assert.equal(c.inputs.max_tokens, 768);
  assert.equal(c.inputs.reasoning_effort, "low");
});

test("[regression P2-04] a provider error is not retried by the SDK (one invocation)", async () => {
  await h.reset();
  const id = await h.newCase();
  await h.script([{ kind: "error", message: "boom" }, { kind: "error", message: "boom" }, { kind: "error", message: "boom" }]);
  await h.agent(id, "ask", "hello", "k-retry");
  await h.until(async () => (await thinkRuns(id)).every((r) => r.settled) && (await thinkRuns(id)).length === 1);
  assert.equal((await h.calls()).length, 1);
});

test("[regression P2-01] approving a parked action starts NO unadmitted inference", async () => {
  await h.reset();
  const id = await h.newCase();
  await h.addFile(id, "Protocol_v1.pdf");
  const fid = (await h.ledger(id)).files[0];
  await h.script([parkStep([`f1-${fid.sha256.slice(0, 8)}`]), { kind: "text", text: "queued", usage: { p: 400, c: 20 } }]);
  await h.agent(id, "ask", "make the timeline", "k-appr");
  const pending = await h.until(async () => { const a = await h.agent(id, "approvals"); return a?.length ? a : null; });
  const before = (await h.calls()).length;
  await h.agent(id, "approve", pending[0].executionId ?? pending[0].id);
  await h.sleep(4000);
  assert.equal((await h.calls()).length, before, "approval must not trigger a model call");
});

test("[regression P2-02] polling an older terminal submission does not settle a newer request", async () => {
  await h.reset();
  const id = await h.newCase();
  await h.script([{ kind: "text", text: "first", usage: { p: 400, c: 20 } }]);
  const a = await h.agent(id, "ask", "first", "k-A");
  await h.until(async () => (await thinkRuns(id)).length === 1 && (await thinkRuns(id))[0].settled);
  await h.script([{ kind: "text", text: "slow", delayMs: 12000, usage: { p: 400, c: 20 } }]);
  const b = await h.agent(id, "ask", "second", "k-B");
  assert.equal(b.accepted, true);
  await h.until(async () => (await h.calls()).length === 2);
  await h.agent(id, "submission", a.submission.submissionId ?? a.submission.id);
  const runs = await thinkRuns(id);
  const second = runs.find((r) => r.runId === b.thinkRunId);
  assert.equal(second.settled, false, "the in-flight second request must stay reserved");
});

test("[regression P2-02] an exact retry of an earlier key returns the SAME admission (no second reservation)", async () => {
  await h.reset();
  const id = await h.newCase();
  await h.script([{ kind: "text", text: "first", usage: { p: 400, c: 20 } }]);
  const a = await h.agent(id, "ask", "first", "k-dup");
  await h.until(async () => (await thinkRuns(id)).length === 1 && (await thinkRuns(id))[0].settled);
  const again = await h.agent(id, "ask", "first", "k-dup");
  assert.equal(again.thinkRunId, a.thinkRunId);
  assert.equal((await thinkRuns(id)).length, 1);
});
