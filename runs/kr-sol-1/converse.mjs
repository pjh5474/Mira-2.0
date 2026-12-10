// kr-sol-1 conversations. One fresh conversation per question per block (single turn), plus one unscored arm-B smoke conversation.
//   node runs/kr-sol-1/converse.mjs prepare            under Product Echo: create the 25 conversations plus the unscored spare smoke slot (no documents preselected)
//   node runs/kr-sol-1/converse.mjs run <block>        smoke | A1 | B1 | B2 | A2, each under its verified deployment
//   node runs/kr-sol-1/converse.mjs close              after Product Echo is restored: Echo verified (Think, paid execution and knowledge
//                                                      search off, $2 default ceiling), the cohort settled, nothing open
// Before a block: the deployment is verified against the arm (Sol, Unified Billing, specialist off, originals on, $4 conversation ceiling,
// kr-sol-1 cap $5 and $2 reservation, knowledge search exactly the readiness selection for B and off for A); the B2 deployment must be the
// B1 deployment. Before each turn: cohort headroom for the $2 reservation, an untouched conversation. After each turn: the view, the
// company-test trace (tool inputs and the findDocuments outline), the full reply past the preview and a ledger snapshot are preserved.
// Stop rules: budget refusal, a turn that does not finish or settle, unknown usage, another cohort request, a changed deployment, and for
// the smoke anything but an accepted hybrid result. A settled turn that did not answer is preserved and reported, never replaced.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { app } from "../nf-live-3/ctl.mjs";
import { candidateProblems, deploymentSnapshot, effectiveExposure, effectiveTraceCheck, hasEvidence, operator, plan, questions, readEvidence, traceRecheckProblems,
  writeEvidence } from "./common.mjs";

async function product(method, path, body, expected = 200) {
  const r = await app(method, path, body);
  assert.equal(r.status, expected, `${method} ${path} returned HTTP ${r.status}`);
  return r.json;
}
const textOf = (id) => { const q = questions.find((x) => x.id === id); assert(q, `question ${id}`); return q.text; };

async function prepare() {
  assert(!hasEvidence("conversations.json"), "Conversations were already prepared");
  const { orgId, projectId } = readEvidence("registry/registry.json");
  await deploymentSnapshot("prepare-echo", "product-echo");
  // The 26th slot is the unscored spare smoke. It is used only under the pre-declared rule in run() and stays empty otherwise.
  const slots = [...plan.blocks.flatMap((b) => b.scored ? plan.questions.map((q) => ({ block: b.id, arm: b.arm, question: q })) : [{ block: b.id, arm: b.arm, question: "smoke" }]),
    { block: SPARE, arm: "B", question: "smoke" }];
  const out = { orgId, projectId, conversations: [] };
  writeEvidence("conversations.json", out);
  for (const [i, slot] of slots.entries()) {
    // Neutral titles: nothing in the conversation names its arm or block.
    const { conversationId } = await product("POST", `orgs/${orgId}/projects/${projectId}/conversations`, { title: `kr-sol-1 conversation ${String(i + 1).padStart(2, "0")}`, versionIds: [] }, 201);
    const view = await product("GET", `orgs/${orgId}/conversations/${conversationId}`);
    assert(view.turns.length === 0 && view.sources.length === 0 && view.usage.think.runs === 0, "A new conversation must be empty");
    out.conversations.push({ ...slot, conversationId, caseId: view.conversation.caseId });
    writeEvidence("conversations.json", out, { update: true });
  }
  console.log(`Prepared ${out.conversations.length} empty conversations; no model request was sent.`);
}

const SPARE = "smoke-spare";
const queried = (calls) => (calls ?? []).some((d) => { try { return String(JSON.parse(d.input).query ?? "").trim() !== ""; } catch { return false; } });
const smokePassed = (r) => (r.turns?.[0]?.discovery ?? []).some((d) => d.output?.contentSearch === "hybrid" && d.output.versionIds?.length);
const discovery = (transcript) => (transcript ?? []).flatMap((m) => m.tools ?? []).filter((t) => t.name === "findDocuments");

async function run(blockId, flags = []) {
  const block = blockId === SPARE ? { id: SPARE, arm: "B", scored: false } : plan.blocks.find((b) => b.id === blockId);
  assert(block, `unknown block ${blockId}`);
  // --continue (owner, 2026-12-10, after the cohort request-limit halt): a block whose record stopped early continues in record-2.json.
  // Answered turns are never repeated; a refused slot gets a fresh conversation; the original record stays unchanged.
  const cont = flags.includes("--continue") && hasEvidence(`turns/${blockId}/record.json`);
  const recFile = cont ? `turns/${blockId}/record-2.json` : `turns/${blockId}/record.json`, sfx = cont ? "-2" : "";
  if (cont) {
    const first = readEvidence(`turns/${blockId}/record.json`);
    assert(!first.endedAt, `Block ${blockId} completed; nothing to continue`);
    assert(!hasEvidence(recFile), `Block ${blockId} was already continued`);
  } else assert(!hasEvidence(`turns/${blockId}/record.json`), `Block ${blockId} already has a record; nothing is repeated (a stopped block continues with --continue)`);
  const candidate = candidateProblems();
  assert.deepEqual(candidate, [], `Not the recorded implementation candidate; stop before any turn:\n  ${candidate.join("\n  ")}`);
  const order = plan.blocks.map((b) => b.id);
  if (blockId === "smoke") {
    const t = effectiveTraceCheck(hasEvidence("trace-check.json") ? readEvidence("trace-check.json") : null, hasEvidence("trace-check-2.json") ? readEvidence("trace-check-2.json") : null);
    assert.equal(t.passed, true, "Run trace-check on the arm-B deployment first (a passed check, or its one documented re-check)");
  }
  if (blockId === SPARE) {
    // Pre-declared rule: one spare smoke, owner-approved, ONLY when the smoke made no findDocuments call with a non-empty query (Sol did
    // not exercise discovery). A search that ran and returned unavailable, empty or rejected results is a stop, never a retry.
    const smoke = readEvidence("turns/smoke/record.json");
    assert(smoke.passed === false, "The spare smoke follows only a failed smoke");
    assert(!queried(smoke.turns?.[0]?.discovery), "The smoke made a findDocuments query; its failure is a stop, not a reason for the spare");
    assert(flags.includes("--owner-approved-spare"), "The spare smoke needs the owner's approval: --owner-approved-spare");
  } else {
    for (const earlier of order.slice(0, order.indexOf(blockId))) assert(hasEvidence(`turns/${earlier}/record.json`), `Run ${earlier} first (ABBA order)`);
    if (blockId !== "smoke") {
      const spare = hasEvidence(`turns/${SPARE}/record.json`) ? readEvidence(`turns/${SPARE}/record.json`) : null;
      assert(readEvidence("turns/smoke/record.json").passed === true || spare?.passed === true, "The smoke must establish hybrid retrieval first");
    }
  }
  const { orgId, conversations } = readEvidence("conversations.json");
  const selection = block.arm === "B" ? readEvidence("index/readiness.json").workerConfig : undefined;
  if (block.arm === "B") assert(selection, "Arm B needs a ready index report");
  if (block.arm === "B") {
    const e = effectiveExposure(readEvidence("index/exposure.json"), hasEvidence("index/exposure-2.json") ? readEvidence("index/exposure-2.json") : null);
    assert.equal(e.verdict, "passed", `Arm B needs a passed exposure check (effective ${e.verdict})`);
  }
  const before = await deploymentSnapshot(`${blockId}${cont ? "-cont" : ""}-before`, "product-think", selection);
  const b1 = hasEvidence("turns/B1/record-2.json") ? readEvidence("turns/B1/record-2.json") : readEvidence("turns/B1/record.json");
  if (blockId === "B2") assert.equal(before.version, b1.deployment, "B2 must run on the B1 deployment (the B1 continuation's, when continued)");
  if (blockId === SPARE) assert.equal(before.version, readEvidence("turns/smoke/record.json").deployment, "The spare smoke runs on the smoke deployment");
  const record = { block: blockId, arm: block.arm, deployment: before.version, startedAt: new Date().toISOString(), turns: [],
    ...(cont ? { continues: `turns/${blockId}/record.json`, deviation: "continued after the cohort request-limit halt, on the corrected candidate (candidate-2.json)" } : {}) };
  writeEvidence(recFile, record);
  let slots = conversations.filter((c) => c.block === blockId);
  if (cont) {
    const first = readEvidence(`turns/${blockId}/record.json`).turns;
    const done = new Set(first.filter((t) => t.ask?.status === 202).map((t) => t.question));
    const refused = new Set(first.filter((t) => t.ask?.status !== 202).map((t) => t.question));
    const replacements = hasEvidence("conversations-2.json") ? readEvidence("conversations-2.json") : { replaces: [] };
    if (!hasEvidence("conversations-2.json")) writeEvidence("conversations-2.json", replacements);
    const { projectId } = readEvidence("registry/registry.json");
    const next = [];
    for (const slot of slots.filter((x) => !done.has(x.question))) {
      if (!refused.has(slot.question)) { next.push(slot); continue; }
      const n = conversations.length + replacements.replaces.length + 1;
      const { conversationId } = await product("POST", `orgs/${orgId}/projects/${projectId}/conversations`, { title: `kr-sol-1 conversation ${String(n).padStart(2, "0")}`, versionIds: [] }, 201);
      const view = await product("GET", `orgs/${orgId}/conversations/${conversationId}`);
      assert(view.turns.length === 0 && view.sources.length === 0 && view.usage.think.runs === 0, "A new conversation must be empty");
      const fresh = { ...slot, conversationId, caseId: view.conversation.caseId, replaces: slot.conversationId };
      replacements.replaces.push(fresh);
      writeEvidence("conversations-2.json", replacements, { update: true });
      next.push(fresh);
    }
    slots = next;
  }
  let checked = before;
  for (const slot of slots) {
    const label = `${blockId}-${slot.question}${sfx}`;
    assert(plan.cohortCapUsd - checked.settledUsd >= plan.requestReservationUsd, "Insufficient cohort headroom for the $2 reservation");
    const path = `orgs/${orgId}/conversations/${slot.conversationId}`;
    const pre = await product("GET", path);
    assert(pre.turns.length === 0 && pre.usage.think.runs === 0, `${label}: the conversation is not untouched`);
    const text = slot.question === "smoke" ? plan.smoke : textOf(slot.question);
    const turn = { label, question: slot.question, conversationId: slot.conversationId, caseId: slot.caseId, key: `kr-${label}-${randomUUID().slice(0, 8)}`, startedAt: new Date().toISOString() };
    record.turns.push(turn);
    writeEvidence(recFile, record, { update: true });
    const ask = await app("POST", `${path}/ask`, { key: turn.key, text });
    turn.ask = { status: ask.status, body: ask.json };
    if (ask.status === 202) {
      const deadline = Date.now() + 8 * 60_000;
      do {
        await wait(3000);
        const status = await app("GET", `${path}/ask-status?key=${encodeURIComponent(turn.key)}`);
        turn.final = status.json?.turn ?? status.json;
        if (turn.final?.elapsedMs != null && turn.final.settling === false) break;
      } while (Date.now() < deadline);
    }
    turn.endedAt = new Date().toISOString();
    writeEvidence(recFile, record, { update: true });
    const view = await product("GET", path);
    writeEvidence(`turns/${blockId}/${slot.question}${sfx}-view.json`, view);
    // Trace: the conversation's own company-test trace route (tool inputs and each findDocuments outline). Operator routes refuse Product
    // cases; the run's money record is the cohort ledger snapshot taken after the turn.
    const trace = await app("GET", `${path}/trace`);
    writeEvidence(`turns/${blockId}/${slot.question}${sfx}-trace.json`, { status: trace.status, body: trace.json });
    const latest = view.turns?.at(-1);
    if (latest?.replyTruncated) {
      const full = await app("GET", `${path}/trace/${ask.json?.thinkRunId}`);
      writeEvidence(`turns/${blockId}/${slot.question}${sfx}-reply.json`, { status: full.status, body: full.json });
      turn.fullReply = full.status === 200 && typeof full.json?.text === "string" && full.json.chars === latest.replyChars ? "preserved" : `unavailable (HTTP ${full.status})`;
    }
    assert(ask.status === 202, `${label}: not accepted (HTTP ${ask.status}); stop`);
    assert(turn.final?.elapsedMs != null && turn.final.settling === false, `${label}: unfinished or unsettled; stop`);
    assert.equal(view.usage.think.unknownSpendRuns, 0, `${label}: unresolved usage; stop`);
    assert.equal(view.usage.think.active, 0, `${label}: unfinished execution; stop`);
    assert(trace.status === 200 && Array.isArray(trace.json?.transcript), `${label}: trace unavailable (HTTP ${trace.status}); stop: retrieval cannot be classified`);
    turn.state = turn.final.state;
    turn.discovery = discovery(trace.json.transcript).map((t) => ({ input: t.input, output: t.output ?? null }));
    checked = await deploymentSnapshot(`${label}-after`, "product-think", selection);
    assert.equal(checked.version, before.version, "The deployment changed during the block; stop");
    assert.equal(checked.runs.length, before.runs.length + record.turns.length, "Another cohort request appeared; stop");
    assert(checked.runs.some((r) => r.runId === turn.final.runId), `${label}: not in the cohort ledger`);
    writeEvidence(recFile, record, { update: true });
    console.log(`${label}: ${turn.state}, ${turn.final.elapsedMs} ms, contentSearch ${turn.discovery.map((d) => d.output?.contentSearch ?? "-").join(",") || "no call"}`);
  }
  if (blockId === "smoke" || blockId === SPARE) {
    record.passed = smokePassed(record);
    writeEvidence(`turns/${blockId}/record.json`, record, { update: true });
    assert(record.passed, "Smoke failed: no findDocuments call returned registry-accepted hybrid candidates. Stop before any scored turn.");
  }
  record.endedAt = new Date().toISOString();
  writeEvidence(recFile, record, { update: true });
}

/**
 * Before the smoke, on the arm-B deployment (owner-accepted 2026-12-10): the trace route keeps the Product ownership boundary live. Read-only;
 * no turn, no model request. The owner's own conversation answers 200 with a transcript; the same conversation under the owner's other
 * organization, an unknown run and a request without a sign-in are refused.
 */
async function traceCheck(flags = []) {
  const k = flags.indexOf("--recheck"), recheck = k >= 0, reason = recheck ? flags[k + 1] : undefined;
  const file = recheck ? "trace-check-2.json" : "trace-check.json";
  const first = hasEvidence("trace-check.json") ? readEvidence("trace-check.json") : null;
  if (recheck) {
    const problems = traceRecheckProblems(first, hasEvidence("trace-check-2.json") ? readEvidence("trace-check-2.json") : null, reason);
    assert.deepEqual(problems, [], `Trace-check re-check refused: ${problems.join("; ")}`);
  } else assert(!first, "The trace check was already recorded (an established script error allows one --recheck \"<reason>\")");
  const candidate = candidateProblems();
  assert.deepEqual(candidate, [], `Not the recorded implementation candidate:\n  ${candidate.join("\n  ")}`);
  const { orgId, conversations } = readEvidence("conversations.json");
  const smoke = conversations.find((c) => c.block === "smoke");
  const other = readEvidence("registry/org.json").otherOrganizations;
  const path = (org) => `orgs/${org}/conversations/${smoke.conversationId}/trace`;
  const checks = [];
  const add = (name, ok, detail) => { checks.push({ name, ok, detail }); console.log(`${ok ? "ok  " : "FAIL"} ${name} ${JSON.stringify(detail)}`); };
  const own = await app("GET", path(orgId));
  add("owner, own conversation: 200 with a transcript", own.status === 200 && Array.isArray(own.json?.transcript), { status: own.status, entries: own.json?.transcript?.length ?? null });
  for (const o of other) {
    const cross = await app("GET", path(o));
    add("same conversation under another organization: refused, no transcript", [403, 404].includes(cross.status) && !cross.json?.transcript, { status: cross.status });
  }
  const run = await app("GET", `${path(orgId)}/think-${randomUUID()}`);
  add("unknown run on the owner's conversation: 404, no reply", run.status === 404 && run.json?.text === undefined, { status: run.status });
  const anon = await fetch(`https://mira-company-test.miraculuscs.workers.dev/api/app/${path(orgId)}`, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
  const body = await anon.text();
  add("no sign-in: refused before the Worker (Access), no transcript", anon.status !== 200 && !body.includes("transcript"), { status: anon.status });
  const view = await product("GET", `orgs/${orgId}/conversations/${smoke.conversationId}`);
  add("the smoke conversation is still untouched", view.turns.length === 0 && view.usage.think.runs === 0, { turns: view.turns.length });
  const record = { at: new Date().toISOString(), ...(recheck ? { recheckOf: { file: "trace-check.json", reason, failed: first.checks.filter((c) => !c.ok).map((c) => c.name) } } : {}),
    conversationId: smoke.conversationId, checks, passed: checks.every((c) => c.ok) };
  writeEvidence(file, record);
  assert(record.passed, "The trace route does not keep the ownership boundary: stop before the smoke");
}

async function close() {
  const echo = await deploymentSnapshot("final-echo", "product-echo");
  const status = echo.snapshot.status.body;
  assert(status.thinkEnabled === false && status.paidExecution === false && status.thinkExperiment === null, "Echo is not restored");
  const ledger = await operator(`/api/admin/ledger/experiment-${plan.experiment}`);
  writeEvidence("ledger/final-cohort.json", ledger);
  const runs = ledger.body?.runs ?? [];
  assert(runs.every((r) => r.settled && !r.unreconciled && !r.uncertain), "The cohort has open or unresolved usage");
  const settled = runs.reduce((sum, r) => sum + r.spentUsd, 0);
  console.log(`Echo ${status.version} verified; cohort ${runs.length} requests settled $${settled.toFixed(6)} of $${plan.cohortCapUsd}.`);
}

const [command, block] = process.argv.slice(2);
if (command === "prepare") await prepare();
else if (command === "run") await run(block, process.argv.slice(4));
else if (command === "close") await close();
else if (command === "trace-check") await traceCheck(process.argv.slice(3));
else throw new Error("usage: prepare | run <smoke|A1|B1|B2|A2> | run smoke-spare --owner-approved-spare | trace-check [--recheck \"<script error>\"] | close");
