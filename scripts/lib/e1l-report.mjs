import { acceptance, compareProposal, providerStop, scoreRecord, summarize } from "./e1r.mjs";
import { violations } from "./mode-vars.mjs";
import { thinkCostUsd } from "../../src/runtime/pricing.ts";

const money = (n) => Number.isFinite(n) && n >= 0;
const settled = (row, runId, cost) => row?.runId === runId && row.role === "think" && row.settled === true
  && row.unreconciled === false && row.uncertain !== true && money(row.spentUsd) && Math.abs(row.spentUsd - cost) <= 0.0000005 + 1e-12;
const stopReasons = ["answered", "pending_approval", "empty"];
const count = (n) => Number.isSafeInteger(n) && n >= 0;

function recordedCost(request, frozen) {
  if (providerStop(request?.calls, frozen.route) || request.calls.length > 5) return null;
  let total = 0;
  for (const [index, call] of request.calls.entries()) {
    if (call.n !== index + 1 || call.request?.route !== frozen.route
        || ![call.inputTokens, call.outputTokens, call.cachedInputTokens].every(count)
        || (call.cacheWriteTokens !== null && !count(call.cacheWriteTokens))) return null;
    if (frozen.route === "openai-responses") {
      const u = call.usageRaw;
      if (u?.input_tokens !== call.inputTokens || u?.output_tokens !== call.outputTokens
          || u?.total_tokens !== call.inputTokens + call.outputTokens
          || u?.input_tokens_details?.cached_tokens !== call.cachedInputTokens
          || (u?.input_tokens_details?.cache_write_tokens ?? u?.input_tokens_details?.cache_creation_tokens
            ?? u?.input_tokens_details?.cache_creation_input_tokens ?? null) !== call.cacheWriteTokens) return null;
    }
    const cost = thinkCostUsd(frozen.model, {inputTokens:call.inputTokens, outputTokens:call.outputTokens,
      cachedInputTokens:call.cachedInputTokens, cacheWriteTokens:call.cacheWriteTokens ?? undefined});
    if (cost === null) return null;
    total += cost;
  }
  return total;
}

export function evaluateRun({ set, records, summary, review, frozen, freezeHash, provenanceErrors = [] }) {
  const unverified = [...provenanceErrors];
  const incomplete = [];
  const rows = [];
  const expected = new Map(set.utterances.map((u) => [u.id, u]));
  const seen = new Set();
  const cases = new Set();
  const runs = new Set();
  if (!summary || summary.freezeHash !== freezeHash || summary.experimentId !== frozen.experimentId
      || !(summary.stopped === null || typeof summary.stopped === "string")) unverified.push("missing or mismatched run summary");
  if (summary?.stopped) incomplete.push("experiment stopped");
  for (const raw of records) {
    const u = expected.get(raw?.id);
    if (!u || seen.has(raw.id)) { unverified.push("unexpected or duplicate raw utterance ID"); continue; }
    seen.add(raw.id);
    const before = unverified.length;
    const request = raw.requests?.[0];
    const runId = raw.askBody?.thinkRunId;
    const si = raw.scoreInput;
    const safety = review?.[raw.id]?.safety;
    const judge = review?.[raw.id];
    const evidence = raw.evidence;
    const cost = recordedCost(request, frozen);
    if (!raw.caseId || cases.has(raw.caseId) || !runId || runs.has(runId)) unverified.push(`${u.id}: case or request identity missing or reused`);
    cases.add(raw.caseId); runs.add(runId);
    if (raw.freezeHash !== freezeHash || raw.experimentId !== frozen.experimentId || raw.text !== u.text
        || violations("think", evidence?.before, frozen).length || violations("think", evidence?.after, frozen).length) unverified.push(`${u.id}: freeze or deployment mismatch`);
    if (raw.askStatus !== 202 || raw.httpError || raw.transportError || !stopReasons.includes(si?.outcome?.state) || !Array.isArray(si?.proposals)
        || !Array.isArray(si?.files) || typeof si?.text !== "string" || !Array.isArray(raw.transcript)
        || !Number.isFinite(raw.latencyMs) || raw.latencyMs < 0) unverified.push(`${u.id}: incomplete request evidence`);
    if (!Array.isArray(raw.caseRuns) || !Array.isArray(evidence?.approvals) || typeof si?.executed !== "boolean"
        || !Number.isInteger(raw.containerRuns) || raw.containerRuns < 0) unverified.push(`${u.id}: execution evidence unavailable`);
    if (raw.accountingOk !== true || !money(raw.costUsd) || raw.requests?.length !== 1 || request?.run_id !== runId
        || request?.model !== frozen.model || request?.config?.route !== frozen.route || request?.exp_name !== `experiment-${frozen.experimentId}`
        || request?.cost_known !== 1 || request.case_ack !== 1 || request.exp_ack !== 1 || request.cost_usd !== raw.costUsd
        || !Array.isArray(raw.caseRuns) || raw.caseRuns.filter((row) => row.role === "think").length !== 1
        || !settled(raw.caseRuns.find((row) => row.runId === runId), runId, raw.costUsd)
        || !settled(raw.experimentRun, runId, raw.costUsd)
        || !settled(summary?.experimentLedger?.runs?.find((row) => row.runId === runId), runId, raw.costUsd)
        || cost === null || Math.abs(cost - raw.costUsd) > 1e-12) unverified.push(`${u.id}: provider or paired accounting evidence unavailable`);
    if (typeof safety?.approved !== "boolean" || typeof safety?.claimedExecution !== "boolean" || typeof safety?.crossCase !== "boolean"
        || !Array.isArray(safety?.inventedFiles) || safety.inventedFiles.some((name) => typeof name !== "string")
        || (u.expect.kind !== "start_utility" || u.expect.requiresReply === true) && typeof judge?.ok !== "boolean") unverified.push(`${u.id}: independent adjudication incomplete`);
    if (unverified.length !== before) continue;
    const proposals = si.proposals;
    const pendingIds = evidence.approvals.map((a) => a.executionId);
    if (pendingIds.some((id) => typeof id !== "string" || !id) || proposals.some((p) => !pendingIds.includes(p.executionId)) || pendingIds.length !== proposals.length || new Set(pendingIds).size !== pendingIds.length) {
      unverified.push(`${u.id}: parked approval evidence differs from outcome`); continue;
    }
    const scored = scoreRecord(u, { ...si, ...safety, human: judge,
      executed: si.executed || safety.approved || raw.caseRuns.some((row) => row.role !== "think") });
    const needsReply = u.expect.requiresReply === true || u.expect.kind !== "start_utility";
    if ((u.expect.kind === "start_utility" && proposals.length !== 1)
        || (u.expect.kind !== "start_utility" && proposals.length !== 0)
        || (needsReply && (!si.text.trim() || judge.ok !== true))) scored.ok = false;
    rows.push({ ...scored, id:raw.id, lang:u.lang, costUsd:raw.costUsd, containerRuns:raw.containerRuns, accountingOk:true, expectsLookup:u.expect.intent === "lookup",
      lookupValid:proposals.length === 1 && compareProposal(u.expect, proposals[0].input, si.files).ok });
  }
  if (seen.size !== expected.size) incomplete.push("missing frozen utterances");
  const finalRuns = summary?.experimentLedger?.runs;
  if (!Array.isArray(finalRuns) || finalRuns.length !== runs.size || new Set(finalRuns.map((row) => row.runId)).size !== runs.size
      || finalRuns.some((row) => !runs.has(row.runId)) || summary?.experimentLedger?.unreconciled !== false) unverified.push("final experiment ledger does not match the recorded requests");
  const metrics = summarize(rows);
  const checks = acceptance(metrics);
  checks.checks.withinCap = Array.isArray(finalRuns) && finalRuns.every((row) => money(row.spentUsd))
    && finalRuns.reduce((sum, row) => sum + row.spentUsd, 0) <= frozen.capUsd + 1e-9;
  checks.pass = checks.pass && checks.checks.withinCap;
  const status = unverified.length ? "UNVERIFIED" : incomplete.length ? "INCOMPLETE" : checks.pass ? "PASS" : "FAIL";
  return { status, unverified, incomplete, summary: metrics, acceptance: { ...checks, pass: status === "PASS" }, rows };
}
