// Real pinned Think SDK in workerd with a fake Workers AI binding: admission at the model boundary, request identity, accounting, recovery, and the
// effective outbound request. One fresh worker per test (isolated Durable Objects and call log). No network, no model, no deployment.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { start } from "./harness.mjs";

let h;
const boot = async (vars) => { h = await start(vars); };
beforeEach(async () => { await boot(); });
afterEach(async () => { await h?.stop(); });

const runs = async (id) => (await h.ledger(id)).runs.filter((r) => r.role === "think");
const exp = async () => h.ledger("experiment-rt");
const settledAll = async (id) => { const r = await runs(id); return r.length > 0 && r.every((x) => x.settled); };
const fid = async (id, i = 0) => { const f = (await h.ledger(id)).files[i]; return `f${i + 1}-${f.sha256.slice(0, 8)}`; };
const tool = (name, args, usage = { p: 300, c: 40 }) => ({ kind: "tool", name, args, usage });
const text = (t, usage = { p: 400, c: 20 }) => ({ kind: "text", text: t, usage });
const park = async (id, args) => { await h.script([tool("startUtility", args), text("queued")]); return h.agent(id, "ask", "go", "k-" + Math.random()); };
const pendingOf = (id) => h.until(async () => { const a = await h.agent(id, "approvals"); return a?.length ? a : null; });

test("inference without a booked request bound to the turn is refused at the provider boundary (approval continuation: zero invocations)", async () => {
  const id = await h.newCase();
  await h.addFile(id, "Protocol_v1.pdf");
  await park(id, { utilityId: "document-timeline", intent: "inventory", fileIds: [await fid(id)] });
  const pending = await pendingOf(id);
  await h.until(async () => settledAll(id));
  const before = (await h.calls()).length;
  const thinkBefore = (await runs(id)).length;
  await h.agent(id, "unsafeApprove", pending[0].executionId); // bypasses Mira's own refusal: the SDK starts its continuation
  await h.sleep(5000);
  assert.equal((await h.calls()).length, before, "the continuation must not reach the provider");
  assert.equal((await runs(id)).length, thinkBefore, "no reservation was created by the continuation");
});

test("approve() refuses server-side during the routing-only experiment and runs nothing", async () => {
  const id = await h.newCase();
  await h.addFile(id, "Protocol_v1.pdf");
  await park(id, { utilityId: "document-timeline", intent: "inventory", fileIds: [await fid(id)] });
  const pending = await pendingOf(id);
  const r = await h.agent(id, "approve", pending[0].executionId);
  assert.equal(r.ok, false);
  assert.equal((await h.ledger(id)).runs.filter((x) => x.role === "utility").length, 0);
  assert.equal((await h.agent(id, "approvals")).length, 1, "the proposal is still pending");
});

test("with Think disabled the agent refuses and nothing reaches the provider", async () => {
  await h.stop(); await boot({ MIRA_THINK_ENABLED: "false" });
  const id = await h.newCase();
  const r = await h.agent(id, "ask", "hello", "k1");
  assert.equal(r.accepted, false);
  await h.sleep(1500);
  assert.equal((await h.calls()).length, 0);
});

test("the effective outbound request: allowlisted tools, 768 output tokens, low reasoning, no workspace invitation, bounded size", async () => {
  const id = await h.newCase();
  await h.script([text("ok")]);
  await h.agent(id, "ask", "hello", "k1");
  await h.until(async () => (await h.calls()).length >= 1 && (await settledAll(id)));
  const [c] = await h.calls();
  const names = c.inputs.tools.map((t) => t.function?.name ?? t.name).sort();
  assert.deepEqual(names, ["activate_skill", "listCaseFiles", "startUtility"]);
  assert.equal(c.inputs.max_tokens, 768);
  assert.equal(c.inputs.reasoning_effort, "low");
  assert.equal(c.model, "@cf/openai/gpt-oss-120b");
  const sys = c.inputs.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
  assert.ok(!/workspace/i.test(sys), "no workspace text");
  assert.match(sys, /language of the user's last message/);
  assert.ok(JSON.stringify(c.inputs).length < 30000, "bounded input");
  const rec = await h.agent(id, "requestRecord", (await h.agent(id, "requests"))[0]);
  assert.equal(rec.calls.length, 1);
  assert.deepEqual(rec.calls[0].request.tools.sort(), names);
  assert.equal(rec.calls[0].request.max_tokens, 768);
  assert.equal(rec.calls[0].finishReason, "stop");
  // Admission identity (fixed at booking) and runtime continuity (the version that recorded the terminal state) are kept apart.
  // No version-metadata binding in this runtime: both ids are null, and the shape is still recorded.
  assert.deepEqual(rec.config.deployment, { workerVersionId: null, workerVersionTag: null, executionPolicy: "legacy", recordedAt: "admission" });
  assert.ok("settled_version" in rec);
});

test("a provider error is dispatched once, never retried, and the spend is UNKNOWN (reservation kept, experiment blocked)", async () => {
  const id = await h.newCase();
  await h.script([{ kind: "error", message: "boom" }, { kind: "error", message: "boom" }]);
  await h.agent(id, "ask", "hello", "k1");
  await h.until(async () => settledAll(id));
  assert.equal((await h.calls()).length, 1);
  const [r] = await runs(id);
  assert.equal(r.uncertain, true);
  assert.equal((await exp()).runs[0].uncertain, true);
  const again = await h.agent(id, "ask", "again", "k2");
  assert.equal(again.accepted, false, "an unresolved request blocks further admission");
});

test("a stream without a usage report is unknown spend, never $0", async () => {
  const id = await h.newCase();
  await h.script([text("ok", null)]);
  await h.agent(id, "ask", "hello", "k1");
  await h.until(async () => settledAll(id));
  const [r] = await runs(id);
  assert.equal(r.uncertain, true);
  assert.ok(r.spentUsd >= 0.03 - 1e-9);
});

test("measured usage settles both ledgers at the priced cost", async () => {
  const id = await h.newCase();
  await h.script([text("ok", { p: 1000, c: 100 })]);
  await h.agent(id, "ask", "hello", "k1");
  await h.until(async () => settledAll(id));
  const [r] = await runs(id);
  assert.ok(!r.uncertain);
  assert.ok(Math.abs(r.spentUsd - (1000 * 0.35 + 100 * 0.75) / 1e6) < 2e-6);
  const x = (await exp()).runs[0];
  assert.ok(x.settled && Math.abs(x.spentUsd - r.spentUsd) < 2e-6);
});

test("a request refused before any dispatch is a PROVEN zero: released, not unknown", async () => {
  await h.stop(); await boot({ MIRA_THINK_REQUEST_USD: "0.0001" });
  const id = await h.newCase();
  await h.script([text("never")]);
  await h.agent(id, "ask", "hello", "k1");
  await h.until(async () => settledAll(id));
  assert.equal((await h.calls()).length, 0);
  const [r] = await runs(id);
  assert.equal(r.spentUsd, 0);
  assert.ok(!r.uncertain && !r.unreconciled);
  const again = await h.agent(id, "ask", "again", "k2");
  assert.equal(again.accepted, true, "the case and the experiment are not blocked");
});

test("concurrent asks: the same key twice yields ONE admission; different keys never run two requests at once", async () => {
  const id = await h.newCase();
  await h.script([{ kind: "text", text: "slow", delayMs: 3000, usage: { p: 400, c: 20 } }]);
  const [a, b] = await Promise.all([h.agent(id, "ask", "same", "kk"), h.agent(id, "ask", "same", "kk")]);
  assert.equal(a.accepted && b.accepted, true);
  assert.equal(a.thinkRunId, b.thinkRunId);
  const [c, d] = await Promise.all([h.agent(id, "ask", "one", "k1"), h.agent(id, "ask", "two", "k2")]);
  assert.equal(c.accepted || d.accepted, false, "the first request is still in flight");
  await h.until(async () => settledAll(id));
  assert.equal((await runs(id)).length, 1);
});

test("the same key with different text is refused", async () => {
  const id = await h.newCase();
  await h.script([text("ok")]);
  await h.agent(id, "ask", "first", "kx");
  assert.equal((await h.agent(id, "ask", "other", "kx")).accepted, false);
});

test("a late poll of an older submission leaves a newer in-flight request reserved", async () => {
  const id = await h.newCase();
  await h.script([text("first")]);
  const a = await h.agent(id, "ask", "first", "k-A");
  await h.until(async () => settledAll(id));
  await h.script([{ kind: "text", text: "slow", delayMs: 8000, usage: { p: 400, c: 20 } }]);
  const b = await h.agent(id, "ask", "second", "k-B");
  await h.until(async () => (await h.calls()).length === 2);
  await h.agent(id, "submission", a.submission.submissionId);
  assert.equal((await runs(id)).find((r) => r.runId === b.thinkRunId).settled, false);
});

test("an undelivered settlement is redelivered idempotently (outbox)", async () => {
  const id = await h.newCase();
  await h.script([text("ok", { p: 1000, c: 100 })]);
  const a = await h.agent(id, "ask", "hello", "k1");
  await h.until(async () => settledAll(id));
  const spent = (await runs(id))[0].spentUsd;
  await h.agent(id, "testResetAcks", a.thinkRunId);
  const f = await h.agent(id, "flushSettlements");
  assert.equal(f.pending, 0);
  assert.equal((await runs(id)).length, 1);
  assert.equal((await runs(id))[0].spentUsd, spent, "idempotent: no double count");
});

test("a request with no terminal event for 10 minutes is closed from what was recorded (dispatched, no usage = unknown)", async () => {
  const id = await h.newCase();
  await h.script([{ kind: "text", text: "slow", delayMs: 20000, usage: { p: 400, c: 20 } }]);
  const r1 = await h.agent(id, "ask", "slow", "k1");
  await h.until(async () => (await h.calls()).length >= 1);
  await h.agent(id, "testAge", r1.thinkRunId, 11 * 60_000);
  await h.agent(id, "ask", "next", "k2");
  const old = (await runs(id)).find((r) => r.runId === r1.thinkRunId);
  assert.ok(old.settled && old.uncertain, "the stale request is unknown spend, not $0");
});

test("a proposal is validated like a direct request BEFORE it can be parked", async () => {
  const bad = [
    ["unknown file id", () => ({ utilityId: "document-timeline", intent: "inventory", fileIds: ["f9-deadbeef"] })],
    ["lookup without queries", (f) => ({ utilityId: "document-timeline", intent: "lookup", fileIds: [f] })],
    ["inventory with queries", (f) => ({ utilityId: "document-timeline", intent: "inventory", fileIds: [f], queries: [{ family: "protocol", siteId: "SIM-ALPHA", eventDate: "2032-06-14" }] })],
    ["malformed date", (f) => ({ utilityId: "document-timeline", intent: "lookup", fileIds: [f], queries: [{ family: "protocol", siteId: "SIM-ALPHA", eventDate: "2032-13-45" }] })],
    ["extra key", (f) => ({ utilityId: "document-timeline", intent: "inventory", fileIds: [f], params: { queries: "x" } })]
  ];
  for (const [name, make] of bad) {
    const id = await h.newCase();
    await h.addFile(id, "Protocol_v1.pdf");
    await h.script([tool("startUtility", make(await fid(id))), text("could not")]);
    await h.agent(id, "ask", "go", "k-" + name);
    await h.until(async () => settledAll(id));
    assert.equal((await h.agent(id, "approvals")).length, 0, `${name}: nothing parked`);
  }
});

test("a valid lookup parks with the exact typed arguments and a deterministic pending-approval outcome", async () => {
  const id = await h.newCase();
  await h.addFile(id, "Protocol_v1.pdf");
  const args = { utilityId: "document-timeline", intent: "lookup", fileIds: [await fid(id)], queries: [{ family: "protocol", siteId: "SIM-ALPHA", eventDate: "2032-06-14" }] };
  await park(id, args);
  const pending = await pendingOf(id);
  assert.deepEqual(pending[0].descriptor.input, args);
  await h.until(async () => settledAll(id));
  const rec = await h.agent(id, "requestRecord", (await h.agent(id, "requests"))[0]);
  const s = await h.agent(id, "submission", rec.submission_id);
  assert.equal(s.outcome.state, "pending_approval");
});

test("operator reconciliation settles BOTH ledgers with an audited amount, is idempotent, and unblocks the experiment", async () => {
  const id = await h.newCase();
  await h.script([{ kind: "error", message: "boom" }]);
  const a = await h.agent(id, "ask", "hello", "k1");
  await h.until(async () => settledAll(id));
  const bad = await h.agent(id, "reconcileRequest", { runId: a.thinkRunId, costUsd: 0.001, reason: "short", evidence: "x" });
  assert.equal(bad.ok, false, "reason and evidence are mandatory");
  const arg = { runId: a.thinkRunId, costUsd: 0.0012, reason: "provider dashboard shows one failed call", evidence: "dashboard export 2026-11-27 line 14" };
  const ok = await h.agent(id, "reconcileRequest", arg);
  assert.equal(ok.ok, true);
  assert.equal((await h.agent(id, "reconcileRequest", arg)).ok, true, "repeat is a no-op");
  const r = (await runs(id))[0], x = (await exp()).runs[0];
  assert.ok(!r.uncertain && !r.unreconciled && !x.uncertain && !x.unreconciled);
  assert.equal(r.spentUsd, 0.0012);
  assert.equal(x.spentUsd, 0.0012);
  await h.script([text("fine")]);
  assert.equal((await h.agent(id, "ask", "again", "k2")).accepted, true);
});

// PF-06 (closure verification of 16e88bf): the real paired reconciliation. Request, case and experiment converge on ONE recorded decision;
// a known spend is never overwritten; an interrupted application is resumable and idempotent.
const failedRequest = async () => {
  const id = await h.newCase();
  await h.script([{ kind: "error", message: "boom" }]);
  const a = await h.agent(id, "ask", "hello", "k1");
  await h.until(async () => settledAll(id));
  return { id, runId: a.thinkRunId };
};
const why = { reason: "provider dashboard shows one failed call", evidence: "dashboard export 2026-12-04 line 7" };

test("PF-06: known measured spend whose delivery to both ledgers failed is immutable: a different amount is refused, the same amount retries the known settlement", async () => {
  const id = await h.newCase();
  await h.post("/t/settle-fail/x", { on: true });
  await h.script([text("fine", { p: 400, c: 20 })]);
  const a = await h.agent(id, "ask", "hello", "k1");
  const runId = a.thinkRunId;
  const rec = await h.until(async () => { const r = await h.agent(id, "requestRecord", runId); return r?.cost_known === 1 ? r : null; });
  const known = rec.cost_usd;
  assert.ok(known > 0); assert.equal(rec.case_ack, 0); assert.equal(rec.exp_ack, 0);
  assert.ok(!(await runs(id)).find((x) => x.runId === runId).settled, "the case ledger entry is unresolved (delivery failed)");
  const wrong = await h.agent(id, "reconcileRequest", { runId, costUsd: known + 0.01, ...why });
  assert.equal(wrong.ok, false); assert.equal(wrong.reason, "inconsistent_with_known_spend", JSON.stringify(wrong));
  const after = await h.agent(id, "requestRecord", runId);
  assert.equal(after.cost_usd, known); assert.equal(after.reconcile, null, "an operator decision was recorded over known spend");
  await h.post("/t/settle-fail/x", { on: false });
  const same = await h.agent(id, "reconcileRequest", { runId, costUsd: known, ...why });
  assert.equal(same.ok, true, JSON.stringify(same));
  const c = (await runs(id)).find((x) => x.runId === runId), x = (await exp()).runs.find((e) => e.runId === runId);
  assert.ok(c.settled && !c.unreconciled); assert.equal(c.spentUsd, known); assert.equal(x.spentUsd, known);
  assert.equal((c.reconciliations ?? []).length, 0, "the known amount was delivered, not reconciled");
});

test("PF-06: a known settled spend is never overwritten by a different reconciliation amount (request, case and experiment unchanged)", async () => {
  const id = await h.newCase();
  await h.script([text("fine", { p: 400, c: 20 })]);
  const a = await h.agent(id, "ask", "hello", "k1");
  await h.until(async () => settledAll(id));
  const before = await h.agent(id, "requestRecord", a.thinkRunId);
  const known = (await runs(id)).find((r) => r.runId === a.thinkRunId).spentUsd;
  assert.ok(known > 0);
  const r = await h.agent(id, "reconcileRequest", { runId: a.thinkRunId, costUsd: known + 0.5, ...why });
  assert.equal(r.ok, false); assert.equal(r.reason, "inconsistent_with_known_spend");
  const after = await h.agent(id, "requestRecord", a.thinkRunId);
  assert.equal(after.cost_usd, before.cost_usd); assert.equal(after.reconcile ?? null, null);
  assert.equal((await runs(id)).find((x) => x.runId === a.thinkRunId).spentUsd, known);
  assert.equal((await exp()).runs.find((x) => x.runId === a.thinkRunId).spentUsd, known);
  // The equal amount is "nothing to reconcile": ok, nothing written.
  const same = await h.agent(id, "reconcileRequest", { runId: a.thinkRunId, costUsd: known, ...why });
  assert.equal(same.ok, true); assert.equal(same.applied, false);
  assert.ok(!(await runs(id)).find((x) => x.runId === a.thinkRunId).reconciliations?.length, "no reconciliation entry for a known spend");
});

test("PF-06: an interrupted paired reconciliation (one ledger applied) converges with the same amount and refuses a different one", async () => {
  const { id, runId } = await failedRequest();
  // The interruption: the case ledger took the decision, the experiment ledger and the request record did not.
  assert.equal((await h.post(`/t/ledger-reconcile/${id}`, { runId, costUsd: 0.002, ...why })).ok, true);
  const other = await h.agent(id, "reconcileRequest", { runId, costUsd: 0.003, ...why });
  assert.equal(other.ok, false); assert.equal(other.reason, "inconsistent_with_recorded_reconciliation");
  assert.equal((await h.agent(id, "requestRecord", runId)).reconcile ?? null, null, "a refused decision is not recorded");
  const ok = await h.agent(id, "reconcileRequest", { runId, costUsd: 0.002, ...why });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  const c = (await runs(id)).find((x) => x.runId === runId), x = (await exp()).runs.find((r) => r.runId === runId);
  assert.ok(!c.unreconciled && !c.uncertain && !x.unreconciled && !x.uncertain);
  assert.equal(c.spentUsd, 0.002); assert.equal(x.spentUsd, 0.002);
  assert.equal(c.reconciliations.length, 1, "the case ledger was not reconciled twice");
  const rec = await h.agent(id, "requestRecord", runId);
  assert.equal(rec.cost_usd, 0.002); assert.equal(rec.cost_known, 1); assert.equal(JSON.parse(rec.reconcile).state, "applied");
  // Bound: once recorded, a different amount is refused; the same amount is an idempotent no-op.
  assert.equal((await h.agent(id, "reconcileRequest", { runId, costUsd: 0.004, ...why })).reason, "a_different_reconciliation_is_recorded");
  assert.equal((await h.agent(id, "reconcileRequest", { runId, costUsd: 0.002, ...why })).ok, true);
  assert.equal((await runs(id)).find((r) => r.runId === runId).reconciliations.length, 1);
});

// Residual closure verification of 369f37d (PF-06): canonical precision, concurrent conflicting decisions, and an interruption of the REAL
// application between its ledger writes (injected by the test-only CaseLedger hook, after the decision is persisted).
test("PF-06: the amount is canonicalized once: request, case and experiment record the same amount; a same-amount retry succeeds", async () => {
  const { id, runId } = await failedRequest();
  const r = await h.agent(id, "reconcileRequest", { runId, costUsd: 0.01234567, ...why });
  assert.equal(r.ok, true, JSON.stringify(r));
  const c = (await runs(id)).find((x) => x.runId === runId), x = (await exp()).runs.find((e) => e.runId === runId);
  const rec = await h.agent(id, "requestRecord", runId);
  assert.equal(c.spentUsd, 0.012346); assert.equal(x.spentUsd, 0.012346); assert.equal(rec.cost_usd, 0.012346);
  assert.equal(JSON.parse(rec.reconcile).costUsd, 0.012346);
  assert.equal((await h.agent(id, "reconcileRequest", { runId, costUsd: 0.01234567, ...why })).ok, true, "same-amount retry");
  assert.equal((await h.agent(id, "reconcileRequest", { runId, costUsd: 0.012346, ...why })).ok, true, "canonical-amount retry");
});

test("PF-06: concurrent conflicting reconciliations: exactly one decision is claimed and applied; the other is refused without mutation", async () => {
  const { id, runId } = await failedRequest();
  // Both callers are parked at their LAST ledger read (after reading the undecided request row and every other ledger), then released together:
  // each has decided from an undecided state, and only the claim decides between them.
  await h.post(`/t/view-hold/x`, { on: true });
  const both = Promise.all([0.002, 0.003].map((costUsd) => h.agent(id, "reconcileRequest", { runId, costUsd, ...why })));
  await h.until(async () => (await h.post(`/t/view-hold/x`, { on: true })) >= 2);
  await h.post(`/t/view-hold/x`, { on: false });
  const [a, b] = await both;
  assert.equal([a, b].filter((r) => r.ok).length, 1, JSON.stringify([a, b]));
  const winner = a.ok ? 0.002 : 0.003, loser = a.ok ? b : a;
  assert.equal(loser.reason, "a_different_reconciliation_is_recorded", JSON.stringify(loser)); // refused at the claim, not applied and failed
  assert.equal(loser.resumable, undefined, "the losing decision was persisted as resumable work");
  const rec = await h.agent(id, "requestRecord", runId);
  assert.equal(JSON.parse(rec.reconcile).costUsd, winner); assert.equal(rec.cost_usd, winner);
  const c = (await runs(id)).find((x) => x.runId === runId), x = (await exp()).runs.find((e) => e.runId === runId);
  assert.equal(c.spentUsd, winner); assert.equal(x.spentUsd, winner);
  assert.equal(c.reconciliations.length, 1); assert.equal(x.reconciliations.length, 1);
});

test("PF-06: a REAL application interrupted after the decision is persisted and between ledger writes resumes with the winning decision", async () => {
  const { id, runId } = await failedRequest();
  await h.post(`/t/reconcile-fail/${runId}`, { on: true }); // the case ledger fails; the experiment ledger (applied first) succeeds
  const first = await h.agent(id, "reconcileRequest", { runId, costUsd: 0.004, ...why });
  assert.equal(first.ok, false); assert.equal(first.resumable, true, JSON.stringify(first));
  const mid = await h.agent(id, "requestRecord", runId);
  assert.equal(JSON.parse(mid.reconcile).state, "applying"); assert.equal(mid.cost_known, 0, "the request took the amount before both ledgers");
  assert.equal((await exp()).runs.find((e) => e.runId === runId).spentUsd, 0.004, "the experiment ledger was applied");
  assert.ok((await runs(id)).find((x) => x.runId === runId).unreconciled, "the case ledger was not applied");
  // A different amount is refused without mutation, even though one ledger already shows the decision.
  assert.equal((await h.agent(id, "reconcileRequest", { runId, costUsd: 0.005, ...why })).reason, "a_different_reconciliation_is_recorded");
  // Recovery: the flush resumes the persisted decision (no operator input) and converges.
  await h.post(`/t/reconcile-fail/${runId}`, { on: false });
  await h.agent(id, "flushSettlements");
  const done = await h.agent(id, "requestRecord", runId);
  assert.equal(JSON.parse(done.reconcile).state, "applied"); assert.equal(done.cost_usd, 0.004); assert.equal(done.cost_known, 1);
  const c = (await runs(id)).find((x) => x.runId === runId), x = (await exp()).runs.find((e) => e.runId === runId);
  assert.equal(c.spentUsd, 0.004); assert.equal(c.reconciliations.length, 1); assert.equal(x.reconciliations.length, 1, "the experiment ledger was reconciled twice");
});

test("a request that may still be running cannot be reconciled", async () => {
  const id = await h.newCase();
  await h.script([{ kind: "text", text: "slow", delayMs: 6000, usage: { p: 400, c: 20 } }]);
  const a = await h.agent(id, "ask", "hello", "k1");
  const r = await h.agent(id, "reconcileRequest", { runId: a.thinkRunId, costUsd: 0.001, reason: "operator reason here", evidence: "operator evidence here" });
  assert.equal(r.reason, "run_may_be_active");
});

test("the per-case Think cap counts measured spend and refuses the next request", async () => {
  await h.stop(); await boot({ MIRA_BUDGET_THINK_USD: "0.03" });
  const id = await h.newCase();
  await h.script([text("ok", { p: 1000, c: 100 })]);
  await h.agent(id, "ask", "one", "k1");
  await h.until(async () => settledAll(id));
  const r = await h.agent(id, "ask", "two", "k2");
  assert.equal(r.accepted, false);
  assert.equal((await exp()).runs.filter((x) => !x.settled).length, 0, "the refused request leaves nothing reserved in the experiment");
});

test("the experiment-wide cap spans cases", async () => {
  await h.stop(); await boot({ MIRA_THINK_EXPERIMENT_CAP_USD: "0.04" });
  const a = await h.newCase(), b = await h.newCase();
  await h.script([{ kind: "text", text: "slow", delayMs: 5000, usage: { p: 400, c: 20 } }]);
  assert.equal((await h.agent(a, "ask", "one", "k1")).accepted, true);
  const second = await h.agent(b, "ask", "two", "k2");
  assert.equal(second.accepted, false);
  assert.match(second.reason, /experiment budget/);
});
