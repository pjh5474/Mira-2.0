// ADR-82 (N2: compaction and conversation search) and ADR-83 (N3: working memory) with the REAL ProjectAgent and Think SDK in workerd,
// a scripted model (FakeAI) and the test organization stand-in. The scripts stand in for the model's choices; these tests verify
// eligibility, metering, provenance, persistence and isolation. They are not evidence of summary or memory quality. No network, no model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { start } from "./harness.mjs";
import { modeVars } from "../lib/mode-vars.mjs";

const mode = { workspace: true, model: "openai/gpt-6-luna", byokAlias: "default", experimentId: "rt", capUsd: 0.30 };
const tenant = { orgId: "o-1", projectId: "p-1", userId: "u-1", conversationId: "c-1", inputPrefix: "org/o-1/d/" };
const VARS = { ...modeVars("think", mode), AI_GATEWAY_ID: "gw-rt", MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "true" };
const NOTES = { versionId: "v-00000000-0000-4000-8000-000000000001", name: "visit-2-notes-site-01.md", title: "Visit 2 notes, site 01",
  text: "Visit 2 on 2026-11-18 at site 01. Finding 1: subject 0105 signed ICF version 2 after version 3 was approved." };
const use = (name, args) => ({ kind: "tool", name, args });
const text = (t) => ({ kind: "text", text: t });
const big = (marker, n) => `${marker}-START ${"z".repeat(n)} ${marker}-END`;

async function conversation(t, { persist, resume, conversationId = "c-1" } = {}) {
  const h = await start(VARS, persist);
  t.after(() => h.stop());
  const id = resume?.id ?? `case-${crypto.randomUUID()}`;
  if (!resume) {
    await h.post(`/t/org-case/${id}`, { tenant: { ...tenant, conversationId } });
    await h.post(`/t/org/o-1?m=configure`, { args: [{ refuseFrom: null, catalog: [NOTES] }] });
  }
  let turns = resume?.turns ?? 0;
  const turn = async (message, steps) => {
    const before = (await h.calls()).length;
    await h.script(steps);
    const a = await h.agent(id, "ask", message, `k${++turns}`, "workspace");
    assert.equal(a.accepted, true, JSON.stringify(a));
    await h.until(async () => { const r = (await h.ledger(id)).runs.filter((x) => x.role === "think" && x.runId === a.thinkRunId); return r.length === 1 && r[0].settled; });
    const calls = (await h.calls()).slice(before);
    const outputs = calls.at(-1).inputs.body.input.filter((i) => i.type === "function_call_output").map((i) => i.output);
    return { runId: a.thinkRunId, calls, outputs, input: (n = 0) => JSON.stringify(calls[n].inputs.body.input), body: (n = 0) => calls[n].inputs.body };
  };
  /** A failed turn, then the operator reconciliation the budget requires before the conversation continues (PF-06). */
  const failed = async (message, steps) => {
    await h.script(steps);
    const key = `k${++turns}`;
    const a = await h.agent(id, "ask", message, key, "workspace");
    assert.equal(a.accepted, true, JSON.stringify(a));
    const r = await h.until(async () => { const x = await h.agent(id, "workspaceRequest", key); return x && x.state !== "in_progress" && !x.settling ? x : null; });
    assert.notEqual(r.state, "answered");
    await h.reset();
    const done = await h.agent(id, "reconcileRequest", { runId: a.thinkRunId, costUsd: 0.001, reason: "synthetic operator reconciliation", evidence: "local scripted provider log" });
    assert.equal(done.ok, true, JSON.stringify(done));
    return a.thinkRunId;
  };
  return { h, id, turn, failed, turns: () => turns, org: () => h.post(`/t/org/o-1?m=calls`, { args: [] }), record: (runId) => h.agent(id, "requestRecord", runId) };
}

test("ADR-82 N2: when eligible history exceeds its share, one metered call of the booked turn summarizes only eligible text into a native overlay; originals, previews and later turns keep their identity", async (t) => {
  const c = await conversation(t);
  const first = await c.turn("N2-OBJECTIVE: prepare the site 01 consent follow-up.", [
    use("set_context", { label: "working_memory", content: "N3-IN-MEMORY: the user prefers tables." }), text(big("N2-BIG-1", 6_000))]);
  const failedRun = await c.failed("N2-FAILED-REQUEST", [{ kind: "error", message: "synthetic provider failure" }]);
  const third = await c.turn("N2-THIRD", [use("openDocument", { versionId: NOTES.versionId }), use("read", { path: "source-01.txt" }), text(big("N2-BIG-3", 6_000))]);
  assert.match(third.outputs[1], /signed ICF version 2/);
  const fourth = await c.turn("N2-FOURTH", [text(big("N2-BIG-4", 6_000))]);
  for (const r of [first, third, fourth]) assert.equal((await c.record(r.runId)).calls.length, r === third ? 3 : r === first ? 2 : 1, "no compaction call while history fits");

  const fifth = await c.turn("N2-FIFTH", [text("N2-SUMMARY: the objective is the site 01 consent follow-up (turn 1)."), text("N2-REPLY-5")]);
  assert.equal(fifth.calls.length, 2, "one summary call, then the turn");
  const summaryBody = fifth.body(0);
  const summaryInput = JSON.stringify(summaryBody.input);
  assert.match(summaryInput, /Summarize the earlier part of this clinical research conversation/);
  assert.ok(summaryInput.includes("N2-OBJECTIVE") && summaryInput.includes("N2-BIG-1-END"), "the summary covers the oldest eligible exchange");
  for (const absent of ["N2-FAILED-REQUEST", "synthetic provider failure", "signed ICF version 2", "N3-IN-MEMORY", "N2-BIG-4"]) assert.ok(!summaryInput.includes(absent), `summary input excludes ${absent}`);
  assert.equal(summaryBody.tools, undefined, "the summary call has no tools");
  assert.equal(summaryBody.store, false);
  const main = fifth.input(1);
  assert.ok(main.includes("N2-SUMMARY") && main.includes("Summary of earlier eligible exchanges"), "the turn sees the summary");
  assert.ok(!main.includes("N2-BIG-1-END") && main.includes("N2-BIG-3-END") && main.includes("N2-BIG-4-END"));
  assert.doesNotMatch(main, /fell outside the current context window/);
  const record = await c.record(fifth.runId);
  assert.deepEqual(record.calls.map((call) => call.state), ["usage", "usage"], "both calls are metered on the booked request");
  assert.equal(record.cost_known, 1);

  const original = await c.h.agent(c.id, "fullReply", first.runId);
  assert.ok(original.text.endsWith("N2-BIG-1-END"), "the original reply is preserved in the session");
  const history = await c.h.agent(c.id, "workspaceHistory");
  const shown = history.find((x) => x.runId === first.runId);
  assert.equal(shown.state, "answered");
  assert.ok(shown.reply.startsWith("N2-BIG-1-START") && shown.replyChars > 6_000, "the UI preview survives the overlay");
  assert.equal(shown.replyTruncated, true);
  assert.equal(original.chars, shown.replyChars, "kr-sol-1 blind packets: the full reply's length equals the view's replyChars");
  assert.ok(!history.some((x) => x.runId === failedRun && x.state === "answered"));

  const sixth = await c.turn("N2-SIXTH", [text("N2-REPLY-6")]);
  assert.equal(sixth.calls.length, 1, "a recorded, eligible overlay is reused without a new summary");
  assert.ok(sixth.input().includes("N2-SUMMARY") && !sixth.input().includes("N2-BIG-1-END"));
});

/** Three eligible exchanges whose replies exceed the history share together: the next turn needs one compaction call first. */
async function needsCompaction(c, tag) {
  for (const n of [1, 2, 3]) await c.turn(`${tag}-${n}`, [text(big(`${tag}-BIG-${n}`, 6_000))]);
}
/** Starts a turn whose first provider call (the compaction summary) is held in flight. */
async function heldCompaction(c, tag) {
  await c.h.reset();
  await c.h.script([{ kind: "hold" }, text(`${tag}-MUST-NOT-BE-SENT`)]);
  const a = await c.h.agent(c.id, "ask", `${tag}-NEXT`, `${tag}-held`, "workspace");
  assert.equal(a.accepted, true, JSON.stringify(a));
  return a;
}
/** Reads the request until it is terminal and settled (reading it delivers a finished request's settlement), then its ledger entry. */
const settled = async (c, runId, key) => {
  await c.h.until(async () => { const r = await c.h.agent(c.id, "workspaceRequest", key); return r && r.elapsedMs !== null && !r.settling ? r : null; });
  return c.h.until(async () => (await c.h.ledger(c.id)).runs.find((run) => run.runId === runId && run.settled) || null);
};

test("F3: cancelling a turn while its compaction call is in flight aborts that provider request, keeps its usage unknown and dispatches nothing more", async (t) => {
  const c = await conversation(t);
  await needsCompaction(c, "F3C");
  const a = await heldCompaction(c, "F3C");
  await c.h.until(async () => (await c.h.calls()).length === 1 || null);
  assert.match(JSON.stringify((await c.h.calls())[0].inputs.body.input), /Summarize the earlier part/, "the held call is the compaction summary");
  const t0 = Date.now();
  await c.h.agent(c.id, "cancelSubmission", a.thinkRunId.replace(/^think-/, ""));
  await settled(c, a.thinkRunId, "F3C-held");
  assert.ok(Date.now() - t0 < 20_000, "the cancelled turn ends promptly, not at its 120-second deadline");
  await c.h.sleep(1500);
  assert.equal((await c.h.calls()).length, 1, "no call after the cancellation");
  const record = await c.record(a.thinkRunId);
  assert.equal(record.calls.length, 1);
  assert.equal(record.calls[0].state, "error", "the held request was rejected by the abort: no terminal usage arrived");
  assert.equal(record.cost_known, 0, "unknown usage stays unknown (conservative), never a guessed zero");
  assert.equal(await c.h.agent(c.id, "testCompactions"), 0, "nothing was published from the aborted summary");
});

test("F3: a compaction call still in flight at the booked request's absolute deadline is aborted, and the turn ends without another dispatch", async (t) => {
  const c = await conversation(t);
  await needsCompaction(c, "F3D");
  await c.h.agent(c.id, "testDeadlineAtTurnStart", 3000);
  const t0 = Date.now();
  const a = await heldCompaction(c, "F3D");
  await settled(c, a.thinkRunId, "F3D-held");
  assert.ok(Date.now() - t0 < 20_000, "the absolute deadline, not the 120-second profile, ended the held call");
  await c.h.sleep(1500);
  assert.equal((await c.h.calls()).length, 1, "no main step after the expired compaction");
  const record = await c.record(a.thinkRunId);
  assert.equal(record.calls.length, 1);
  assert.equal(record.calls[0].state, "error", "the held request was rejected at the deadline");
  assert.equal(record.cost_known, 0);
  assert.equal(await c.h.agent(c.id, "testCompactions"), 0);
});

test("F4: a nonempty summary stopped by its output-token limit is never published; the turn uses the originals' fallback with the notice, and a later complete summary is", async (t) => {
  const c = await conversation(t);
  await needsCompaction(c, "F4");
  const cut = await c.turn("F4-NEXT", [{ kind: "text", text: "F4-PARTIAL-SUMMARY: the objective is", terminal: "incomplete" }, text("F4-REPLY")]);
  assert.equal(cut.calls.length, 2, "one summary call (not retried), then the turn");
  assert.match(cut.input(0), /Summarize the earlier part/);
  const main = cut.input(1);
  assert.ok(!main.includes("F4-PARTIAL-SUMMARY"), "the truncated summary never reaches the model");
  assert.match(main, /Earlier exchanges fell outside the current context window/, "the existing fallback notice");
  assert.equal(await c.h.agent(c.id, "testCompactions"), 0, "no overlay was stored");
  const record = await c.record(cut.runId);
  assert.deepEqual(record.calls.map((call) => call.state), ["usage", "usage"]);
  assert.equal(record.cost_known, 1, "the truncated call is still metered at its measured usage");

  const next = await c.turn("F4-AFTER", [text("F4-COMPLETE-SUMMARY: objective from turn 1."), text("F4-REPLY-2")]);
  assert.equal(next.calls.length, 2, "nothing was reused: the next turn summarizes again from the originals");
  assert.ok(next.input(1).includes("F4-COMPLETE-SUMMARY") && !next.input(1).includes("F4-PARTIAL-SUMMARY"));
  assert.equal(await c.h.agent(c.id, "testCompactions"), 1, "a complete, metered summary is published");
});

test("F4: a summary whose turn is cancelled at the native compaction write, after successful inference and usage accounting, never becomes verified context", async (t) => {
  for (const phase of ["before", "after"]) {
    const c = await conversation(t);
    await needsCompaction(c, `F4W${phase}`);
    await c.h.agent(c.id, "testCancelAtCompactWrite", phase);
    await c.h.reset();
    await c.h.script([text(`F4W-SUMMARY-${phase}: the objective is X.`), text(`F4W-REPLY-${phase}`)]);
    const a = await c.h.agent(c.id, "ask", `F4W-NEXT-${phase}`, `F4W-${phase}`, "workspace");
    assert.equal(a.accepted, true, JSON.stringify(a));
    await settled(c, a.thinkRunId, `F4W-${phase}`);
    const record = await c.record(a.thinkRunId);
    assert.equal(record.calls[0].state, "usage", `${phase}: the summary call completed and its usage was recorded`);
    assert.equal(await c.h.agent(c.id, "testCompactions"), phase === "after" ? 1 : 0, `${phase}: the native callback ${phase === "after" ? "had already stored" : "declined to store"} the overlay`);
    // The next turn: the interrupted publication is never used as context; the existing originals' fallback and notice apply.
    const next = await c.turn(`F4W-AFTER-${phase}`, [text(`F4W-NEXT-SUMMARY-${phase}`), text(`F4W-NEXT-REPLY-${phase}`)]);
    for (let i = 0; i < next.calls.length; i++) assert.ok(!next.input(i).includes(`F4W-SUMMARY-${phase}`), `${phase}: the interrupted summary never reaches the model`);
    if (phase === "after") assert.match(next.input(next.calls.length - 1), /Earlier exchanges fell outside the current context window/, "the unverified overlay's fallback notice");
    await c.h.stop();
  }
});

test("ADR-82 N2: a recorded overlay is used only while every turn it covers is admitted; otherwise the original messages are read by id instead", async (t) => {
  const c = await conversation(t);
  const one = await c.turn("N2V-OBJECTIVE", [text("N2V-REPLY-1")]);
  await c.turn("N2V-SECOND", [text("N2V-REPLY-2")]);
  const ids = await c.h.agent(c.id, "testMessageIds", one.runId);
  const overlay = await c.h.agent(c.id, "testOverlay", { summary: "N2V-SUMMARY", fromId: ids.user, toId: ids.reply, runs: [one.runId], ids: [ids.user, ids.reply] });
  const third = await c.turn("N2V-THIRD", [text("N2V-REPLY-3")]);
  const used = third.input();
  assert.ok(used.includes("N2V-SUMMARY") && !used.includes("N2V-REPLY-1") && used.includes("N2V-REPLY-2"), "a verified overlay replaces what it covers");

  await c.h.agent(c.id, "testTamperOverlay", overlay);
  const fourth = await c.turn("N2V-FOURTH", [text("N2V-REPLY-4")]);
  const bypassed = fourth.input();
  assert.ok(!bypassed.includes("N2V-SUMMARY"), "an unverifiable summary never reaches the model");
  assert.ok(bypassed.includes("N2V-OBJECTIVE") && bypassed.includes("N2V-REPLY-1"), "the covered originals are read by id");
  assert.ok(bypassed.indexOf("N2V-REPLY-1") < bypassed.indexOf("N2V-REPLY-2") && bypassed.indexOf("N2V-REPLY-2") < bypassed.indexOf("N2V-REPLY-3"), "order is kept");
  assert.equal(fourth.calls.length, 1);
});

test("ADR-82 N2: search_context returns only this conversation's admitted text; failed turns, tool output and other conversations are not found", async (t) => {
  const c = await conversation(t);
  await c.turn("N2S-OBJECTIVE zephyrine follow-up", [use("openDocument", { versionId: NOTES.versionId }), use("read", { path: "source-01.txt" }), text("N2S-REPLY zephyrine noted")]);
  await c.failed("N2S-FAILED zephyrine", [{ kind: "error", message: "synthetic provider failure" }]);
  const found = await c.turn("Find the earlier note.", [
    use("search_context", { label: "conversation_search", query: "zephyrine" }),
    use("search_context", { label: "conversation_search", query: "ICF" }), text("done")]);
  const [hits, icf] = found.outputs;
  assert.match(hits, /N2S-OBJECTIVE zephyrine/);
  assert.match(hits, /N2S-REPLY zephyrine/);
  assert.ok(!hits.includes("N2S-FAILED"), "a failed turn is not searchable");
  assert.match(icf, /No matching earlier exchange/, "tool output is not text and is not searchable");

  const other = await conversation(t, { conversationId: "c-2" });
  const elsewhere = await other.turn("Search here.", [use("search_context", { label: "conversation_search", query: "zephyrine" }), text("done")]);
  assert.match(elsewhere.outputs[0], /No matching earlier exchange/);
});

test("ADR-83 N3: working memory is written with native set_context, published only by eligible turns, corrected, kept across restart and never shared", async (t) => {
  const persist = mkdtempSync(join(tmpdir(), "think-rt-n3-"));
  const c = await conversation(t, { persist });
  const first = await c.turn("N3-FIRST", [use("set_context", { label: "working_memory", content: "N3-PREF: the user prefers tables." }), text("noted")]);
  assert.match(first.outputs[0], /Written to working_memory/);
  assert.match(first.input(0), /WORKING_MEMORY/, "the block and its writable tool are offered");
  assert.ok(first.body(0).tools.some((tool) => tool.name === "set_context") && first.body(0).tools.some((tool) => tool.name === "search_context"));

  const second = await c.turn("N3-SECOND", [use("set_context", { label: "working_memory", content: "N3-CORRECTED: the user prefers short tables." }), text("updated")]);
  assert.ok(second.input(0).includes("N3-PREF"), "the published memory reaches the next turn");
  await c.failed("N3-FAILED", [use("set_context", { label: "working_memory", content: "N3-FAILED-WRITE" }), { kind: "error", message: "synthetic provider failure" }]);
  const third = await c.turn("N3-THIRD", [use("set_context", { label: "working_memory", content: "x".repeat(7000) }), text("ok")]);
  const seen = third.input(0);
  assert.ok(seen.includes("N3-CORRECTED") && !seen.includes("N3-PREF:") && !seen.includes("N3-FAILED-WRITE"), "the correction is published; the failed turn's write is not");
  assert.match(third.outputs[0], /exceeds maxTokens/);
  assert.deepEqual(await c.h.post(`/t/ledger-proposals/${c.id}`, {}), [], "memory approves or proposes nothing");
  await c.h.stop();

  const r = await conversation(t, { persist, resume: { id: c.id, turns: c.turns() } });
  const fourth = await r.turn("N3-FOURTH", [text("ok")]);
  assert.ok(fourth.input(0).includes("N3-CORRECTED"), "memory survives a restart");

  const other = `case-${crypto.randomUUID()}`;
  await r.h.post(`/t/org-case/${other}`, { tenant: { ...tenant, conversationId: "c-2" } });
  await r.h.script([text("No memory here.")]);
  const a = await r.h.agent(other, "ask", "What do you remember?", "o1", "workspace");
  await r.h.until(async () => (await r.h.ledger(other)).runs.some((run) => run.runId === a.thinkRunId && run.settled));
  assert.ok(!JSON.stringify((await r.h.calls()).at(-1).inputs.body.input).includes("N3-CORRECTED"), "another conversation never sees it");

  const access = (await r.org()).filter((x) => x.call === "agentAccess").length;
  await r.h.post(`/t/org/o-1?m=configure`, { args: [{ refuseFrom: access + 1 }] });
  const before = (await r.h.calls()).length;
  await r.h.script([text("must not be used")]);
  assert.equal((await r.h.agent(r.id, "ask", "N3-AFTER-REVOCATION", "k-revoked", "workspace")).accepted, true);
  await r.h.until(async () => (await r.org()).filter((x) => x.call === "agentAccess").length > access);
  await r.h.sleep(2000);
  assert.equal((await r.h.calls()).length, before, "a revoked conversation reaches no provider, so its memory is not sent");
});
