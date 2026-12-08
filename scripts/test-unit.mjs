// Non-LLM regression tests for the remediation of the 2026-11-27 foundation review (findings 1-8 and the additional corrections).
// Runs under plain Node (no deploy, no network, no cost): it imports the SAME pure modules the Worker and the Durable Objects execute.
//   node scripts/test-unit.mjs      (npm run test:unit)
// What this does NOT cover: Durable Object wiring, the container harness, R2 and routing. Those need a deployed echo run (see the
// remediation report); nothing here claims live provider cancellation or gateway-side limits.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { runPython } from "./lib/python.mjs";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  artifactsUsable, classifyOutcome, guardPlan, isTerminal, outcomeOf, paidStartRefusal, settlementFor, startFailureAction
} from "../src/runtime/lifecycle.ts";
import { parseBudget, parseDeadlineMs } from "../src/runtime/budget-config.ts";
import { budgetOf, markUncertain, productionAttemptState, reconcileRun, releaseRun, reserveRun, settleRun } from "../src/studio/ledger-core.ts";
import { authorizationSummary, reviewKindOf, canonicalId, checkTaskRoles, checkInputLimits, checkJudgeTarget, checkRevisionLineage, checkUploadReview, checkUploadRevisionBase, closureSummary, resolveDecisions, selectionDocument, simulatedClosure, simulatedFindings, unknownIds, uploadReviewKey, validateFindings } from "../src/studio/findings.ts";
import { summarizeVerification } from "../src/studio/verification.ts";
import { adminAuthorized, studioAuthorized } from "../src/studio/auth.ts";

const LIMITS = { perRunUsd: 1, perCaseUsd: 2, minStartUsd: 0.25 };
const newCase = () => ({ id: "case-x", title: "t", createdAt: 0, acks: [], files: [], runs: [], protectedCase: false });
const run = (n, extra = {}) => ({ runId: `r-${n}`, role: "writer", label: n, ...extra });
const GUARD = { tickMs: 15_000, graceMs: 90_000, deadlineMs: 30 * 60_000, forceGraceMs: 300_000 };
const NOW = 1_000_000_000;

test("document production preserves the Think allocation inside the same case budget", () => {
  const c = newCase();
  const brief = run("brief", { role: "think", task: "clinical-workspace", documentProduction: true, fixedLimitUsd: 0.10 });
  assert.equal(reserveRun(c, brief, LIMITS, NOW).ok, true);
  settleRun(c, brief.runId, { started: true, costUsd: 0.02, outcome: "answered" });
  assert.deepEqual(reserveRun(c, run("draft"), LIMITS, NOW), { ok: true, limitUsd: 1 });
  assert.deepEqual(reserveRun(c, run("revision"), LIMITS, NOW), { ok: true, limitUsd: 0.8 });
  assert.deepEqual(reserveRun(c, run("review", { role: "think", fixedLimitUsd: 0.10 }), LIMITS, NOW), { ok: true, limitUsd: 0.10 });
  assert.equal(budgetOf(c, LIMITS.perCaseUsd).reservedUsd, 1.9);
});

test("document production only retries an explicitly released attempt and bounds the attempt chain", () => {
  const c = newCase();
  const production = { productionProposalId: "think-proposal", productionSha256: "digest" };
  assert.equal(reserveRun(c, run("first", production), LIMITS, NOW).ok, true);
  const retry = run("retry", { ...production, productionRetryFrom: "r-first" });
  assert.equal(productionAttemptState(c.runs[0]), "running");
  assert.equal(reserveRun(c, retry, LIMITS, NOW).reason, "production_attempt_conflict");
  markUncertain(c, "r-first", "lost acknowledgement");
  assert.equal(productionAttemptState(c.runs[0]), "uncertain");
  assert.equal(releaseRun(c, "r-first"), "refused_uncertain");
  assert.equal(reserveRun(c, retry, LIMITS, NOW).reason, "production_attempt_conflict");
  settleRun(c, "r-first", { started: false, costUsd: 0, outcome: "not_started" });
  assert.equal(reserveRun(c, retry, LIMITS, NOW).ok, true);
  releaseRun(c, "r-retry");
  assert.equal(reserveRun(c, run("third", { ...production, productionRetryFrom: "r-retry" }), LIMITS, NOW).ok, true);
  releaseRun(c, "r-third");
  assert.equal(reserveRun(c, run("fourth", { ...production, productionRetryFrom: "r-third" }), LIMITS, NOW).reason, "production_attempt_conflict");
});

// ------------------------------------------------------------------------------------------------ finding 1: guard lifecycle
test("F1: a terminal run with delivered accounting ends the guard (it cannot re-arm forever)", () => {
  for (const outcome of ["lost", "not_started", "failed", "aborted", "deadline", "partial", "succeeded", "refused"]) {
    const rec = { status: "settled", outcome, timings: {} };
    assert.equal(isTerminal(rec), true, outcome);
    const p = guardPlan({ now: NOW, terminal: true, ledgerPending: false, status: "settled", runtime: "claude", costUsd: null, ...GUARD });
    assert.equal(p.next, undefined, `${outcome}: guard must end`);
    assert.equal(p.redrive, false);
  }
});
test("F1: legacy 'container lost' records (status settled + collectError, no outcome) count as terminal; a live settled-without-error record does not", () => {
  assert.equal(isTerminal({ status: "settled", timings: {}, collectError: "container stopped before artifacts were collected" }), true);
  assert.equal(isTerminal({ status: "settled", timings: {} }), false);
  assert.equal(isTerminal({ status: "running", timings: {} }), false);
  assert.equal(outcomeOf({ status: "settled", timings: {}, collectError: "x" }), "lost");
  const legacyOk = { status: "collected", timings: { collectedAt: 1 }, execution: { status: "done" }, artifactsAvailable: true };
  assert.equal(outcomeOf(legacyOk), "succeeded");
  assert.equal(outcomeOf({ ...legacyOk, execution: { status: "unanswered", reason: "aborted" } }), "partial", "legacy collected-but-aborted is partial, not succeeded");
  assert.equal(outcomeOf({ ...legacyOk, guard: { abortReason: "budget_limit_reached" } }), "partial");
  assert.equal(outcomeOf({ status: "collected", timings: { collectedAt: 1 } }), "partial", "no execution record: not assumed successful");
});
test("F1: a terminal run whose ledger delivery failed keeps the guard alive to retry; a non-terminal run keeps ticking and re-drives", () => {
  const retry = guardPlan({ now: NOW, terminal: true, ledgerPending: true, status: "settled", runtime: "claude", costUsd: null, ...GUARD });
  assert.equal(retry.retryLedger, true);
  assert.equal(retry.next, NOW + GUARD.tickMs);
  const live = guardPlan({ now: NOW, terminal: false, ledgerPending: false, status: "running", runtime: "claude", limitUsd: 1, stagedAt: NOW - 10_000, costUsd: 0.1, ...GUARD });
  assert.equal(live.redrive, true);
  assert.equal(live.abort, undefined);
  assert.equal(live.next, NOW + GUARD.tickMs);
});
test("F1: container loss is never represented as completion (outcome lost, spend uncertain)", () => {
  const o = classifyOutcome({ exec: "unanswered", reason: "container_lost", staged: true, containerUp: false, deliverables: 0, allVerified: false });
  assert.equal(o, "lost");
  assert.equal(artifactsUsable(o), false);
  const s = settlementFor({ runtime: "claude", submitted: true, neverRan: false, measuredUsd: 0.12, outcome: "lost" });
  assert.equal(s.uncertain, true);
  assert.equal(s.started, true);
});

// ------------------------------------------------------------------------------------------------ finding 2: admin paid execution
test("F2: paid execution without a case budget reservation is refused (administrative routes included); echo is unaffected", () => {
  assert.match(paidStartRefusal("claude", undefined), /case budget reservation/);
  assert.match(paidStartRefusal("claude", { limitUsd: 0 }), /case budget reservation/);
  assert.equal(paidStartRefusal("claude", { limitUsd: 0.5 }), null);
  assert.equal(paidStartRefusal("echo", undefined), null);
});

// ------------------------------------------------------------------------------------------------ finding 3: premature release
test("F3: only a confirmed pre-execution failure may release a reservation", () => {
  assert.equal(startFailureAction({ reachable: true, rec: null }), "release");
  assert.equal(startFailureAction({ reachable: true, rec: { status: "refused" } }), "release");
  assert.equal(startFailureAction({ reachable: true, rec: { status: "running" } }), "keep_accepted");
  assert.equal(startFailureAction({ reachable: true, rec: { status: "staging" } }), "keep_accepted");
  assert.equal(startFailureAction({ reachable: false, rec: null }), "keep_uncertain");
});
test("F3: an uncertain or settled run cannot be released; an accepted run's late settlement is still recorded", () => {
  const c = newCase();
  assert.equal(reserveRun(c, run("a"), LIMITS, 1).ok, true);
  markUncertain(c, "r-a", "start response lost");
  assert.equal(releaseRun(c, "r-a"), "refused_uncertain");
  assert.equal(budgetOf(c, 2).reservedUsd, 1, "reservation stays counted");
  assert.equal(budgetOf(c, 2).unreconciled, true, "uncertain start blocks further paid starts");
  assert.equal(reserveRun(c, run("b"), LIMITS, 2).ok, false);
  // the run really did run and settles itself later
  assert.deepEqual(settleRun(c, "r-a", { costUsd: 0.2, started: true, outcome: "collected" }), { applied: "first" });
  assert.equal(budgetOf(c, 2).spentUsd, 0.2);
  assert.equal(releaseRun(c, "r-a"), "already_settled");
  assert.equal(budgetOf(c, 2).spentUsd, 0.2, "release after settlement changes nothing");
});
test("F3: a start that failed AFTER submission is accounted as uncertain spend, not zero; before submission it is zero", () => {
  const after = settlementFor({ runtime: "claude", submitted: true, neverRan: false, measuredUsd: null, outcome: "failed" });
  assert.deepEqual(after, { costUsd: null, started: true, uncertain: true });
  const before = settlementFor({ runtime: "claude", submitted: false, neverRan: false, measuredUsd: null, outcome: "failed" });
  assert.deepEqual(before, { costUsd: 0, started: false, uncertain: false });
  const never = settlementFor({ runtime: "claude", submitted: true, neverRan: true, measuredUsd: null, outcome: "not_started" });
  assert.equal(never.costUsd, 0, "positive evidence that no model ran (container never started)");
  assert.equal(settlementFor({ runtime: "echo", submitted: true, neverRan: false, measuredUsd: null, outcome: "lost" }).costUsd, 0);
});
test("F3: unreadable usage counts the whole reservation and blocks further starts until reconciled", () => {
  const c = newCase();
  reserveRun(c, run("a"), LIMITS, 1);
  settleRun(c, "r-a", { costUsd: null, started: true, outcome: "container_lost" });
  assert.equal(c.runs[0].spentUsd, 1);
  assert.equal(c.runs[0].unreconciled, true);
  assert.equal(reserveRun(c, run("b"), LIMITS, 2).reason, "unreconciled_usage");
});

// ------------------------------------------------------------------------------------------------ duplicates, concurrency, repeated settlement
test("duplicate and concurrent starts: serialized reservations never over-commit; duplicate id and identical active runs are refused", () => {
  const c = newCase();
  const r = [reserveRun(c, run("a"), LIMITS, 1), reserveRun(c, run("b"), LIMITS, 1), reserveRun(c, run("c"), LIMITS, 1)];
  assert.deepEqual(r.map((x) => x.ok), [true, true, false]);
  assert.equal(r[2].reason, "budget_exhausted");
  assert.equal(reserveRun(c, run("a"), LIMITS, 2).reason, "duplicate_run_id");
  const d = newCase();
  reserveRun(d, run("x", { label: "same", parentRunId: "p" }), LIMITS, 1);
  assert.equal(reserveRun(d, run("y", { label: "same", parentRunId: "p" }), LIMITS, 1).reason, "duplicate_active");
  assert.equal(reserveRun(d, run("z", { label: "same", parentRunId: "q" }), LIMITS, 1).ok, true, "a different parent is a different request");
});
test("repeated and late settlement: first report wins, repeats do not double count, a late report can only raise", () => {
  const c = newCase();
  reserveRun(c, run("a"), LIMITS, 1);
  assert.equal(settleRun(c, "r-a", { costUsd: 0.3, started: true, outcome: "collected" }).applied, "first");
  assert.equal(settleRun(c, "r-a", { costUsd: 0.3, started: true, outcome: "collected" }).applied, "noop");
  assert.equal(settleRun(c, "r-a", { costUsd: 0.1, started: true, outcome: "collected" }).applied, "noop", "a lower late report never lowers the spend");
  assert.equal(budgetOf(c, 2).spentUsd, 0.3);
  assert.equal(settleRun(c, "r-a", { costUsd: 0.45, started: true, outcome: "collected" }).applied, "raised");
  assert.equal(budgetOf(c, 2).spentUsd, 0.45);
  assert.equal(settleRun(c, "r-unknown", { costUsd: 1, started: true, outcome: "x" }).applied, "unknown_run");
});
test("delayed usage: a null report settles conservatively, and a later measured report cannot silently lower it", () => {
  const c = newCase();
  reserveRun(c, run("a"), LIMITS, 1);
  settleRun(c, "r-a", { costUsd: null, started: true, outcome: "usage_unreadable" });
  assert.equal(c.runs[0].spentUsd, 1);
  assert.equal(settleRun(c, "r-a", { costUsd: 0.2, started: true, outcome: "late" }).applied, "noop");
  assert.equal(c.runs[0].spentUsd, 1, "only an operator reconciliation may lower it");
  assert.equal(c.runs[0].unreconciled, true);
});

// ------------------------------------------------------------------------------------------------ finding 7: reconciliation
const REASON = "Provider billing console checked on 2026-11-27", EVID = "Screenshot of the usage page, request ids a1 b2";
test("F7: reconciliation requires reason and evidence, records previous and resulting state, and is idempotent", () => {
  const c = newCase();
  reserveRun(c, run("a"), LIMITS, 1);
  settleRun(c, "r-a", { costUsd: null, started: true, outcome: "container_lost" });
  assert.equal(reconcileRun(c, { runId: "r-a", costUsd: 0.4, reason: "", evidence: EVID, runActive: false }, 5).reason, "reason_and_evidence_required");
  assert.equal(reconcileRun(c, { runId: "r-a", costUsd: 0.4, reason: REASON, evidence: "short", runActive: false }, 5).reason, "reason_and_evidence_required");
  assert.equal(reconcileRun(c, { runId: "r-a", costUsd: -1, reason: REASON, evidence: EVID, runActive: false }, 5).reason, "invalid_cost");
  const ok = reconcileRun(c, { runId: "r-a", costUsd: 0.4, reason: REASON, evidence: EVID, runActive: false }, 5);
  assert.equal(ok.ok, true);
  assert.equal(ok.applied, true);
  assert.equal(ok.record.previous.spentUsd, 1);
  assert.equal(ok.record.previous.unreconciled, true);
  assert.equal(ok.record.next.spentUsd, 0.4);
  assert.equal(ok.record.by, "operator");
  assert.equal(c.runs[0].unreconciled, false);
  assert.equal(budgetOf(c, 2).unreconciled, false);
  assert.equal(c.runs[0].reconciliations.length, 1);
  const again = reconcileRun(c, { runId: "r-a", costUsd: 0.4, reason: REASON, evidence: EVID, runActive: false }, 6);
  assert.equal(again.ok && again.applied, false, "same amount is a no-op");
  assert.equal(c.runs[0].reconciliations.length, 1, "no duplicate audit record");
  assert.equal(reconcileRun(c, { runId: "r-a", costUsd: 0.9, reason: REASON, evidence: EVID, runActive: false }, 7).reason, "already_reconciled");
  assert.equal(settleRun(c, "r-a", { costUsd: 2, started: true, outcome: "late" }).applied, "noop", "a reconciled run is not raised by late reports");
});
test("F7: reconciliation cannot erase unresolved spend of a possibly active run, a clean run, or an imported baseline", () => {
  const c = newCase();
  reserveRun(c, run("a"), LIMITS, 1);
  markUncertain(c, "r-a", "start lost");
  assert.equal(reconcileRun(c, { runId: "r-a", costUsd: 0, reason: REASON, evidence: EVID, runActive: true }, 5).reason, "run_may_be_active");
  assert.equal(budgetOf(c, 2).reservedUsd, 1, "refusal changes nothing");
  assert.equal(reconcileRun(c, { runId: "r-a", costUsd: 0.1, reason: REASON, evidence: EVID, runActive: false }, 5).ok, true, "terminal uncertain run may be closed with evidence");
  const d = newCase();
  reserveRun(d, run("b"), LIMITS, 1);
  settleRun(d, "r-b", { costUsd: 0.3, started: true, outcome: "collected" });
  assert.equal(reconcileRun(d, { runId: "r-b", costUsd: 0, reason: REASON, evidence: EVID, runActive: false }, 5).reason, "nothing_to_reconcile");
  d.runs.push({ runId: "r-imp", role: "writer", label: "i", startedAt: 0, reservedUsd: 0, spentUsd: 0.3768, settled: true, unreconciled: true, outcome: "imported" });
  assert.equal(reconcileRun(d, { runId: "r-imp", costUsd: 0, reason: REASON, evidence: EVID, runActive: false }, 5).reason, "imported_baseline");
  assert.equal(reconcileRun(d, { runId: "nope", costUsd: 0, reason: REASON, evidence: EVID, runActive: false }, 5).reason, "unknown_run");
});
test("F7: a terminal run whose settlement was never delivered (ledger unreachable for the whole retry window) can be closed by an operator, never while it may be active", () => {
  const c = newCase();
  reserveRun(c, run("a"), LIMITS, 1); // stays unsettled and NOT flagged uncertain
  assert.equal(budgetOf(c, 2).reservedUsd, 1);
  assert.equal(reconcileRun(c, { runId: "r-a", costUsd: 0.2, reason: REASON, evidence: EVID, runActive: true }, 5).reason, "run_may_be_active");
  const ok = reconcileRun(c, { runId: "r-a", costUsd: 0.2, reason: REASON, evidence: EVID, runActive: false }, 5);
  assert.equal(ok.ok && ok.applied, true);
  assert.equal(ok.record.previous.settled, false);
  assert.equal(budgetOf(c, 2).reservedUsd, 0);
  assert.equal(budgetOf(c, 2).spentUsd, 0.2);
});
test("F7: reconciliation is operator-only: the Studio token cannot authorize an admin route", async () => {
  const env = { MIRA_API_TOKEN: "admin-secret-value", MIRA_STUDIO_TOKEN: "studio-secret-value" };
  const asStudio = new Request("https://x/api/admin/reconcile", { method: "POST", headers: { authorization: "Bearer studio-secret-value" } });
  const asAdmin = new Request("https://x/api/admin/reconcile", { method: "POST", headers: { authorization: "Bearer admin-secret-value" } });
  const none = new Request("https://x/api/admin/reconcile", { method: "POST" });
  assert.equal(await adminAuthorized(asStudio, env), false);
  assert.equal(await adminAuthorized(none, env), false);
  assert.equal(await adminAuthorized(asAdmin, env), true);
  assert.equal(await studioAuthorized(asAdmin, env), false);
  // Route-level: index.ts sends /api/admin/* to adminAuthorized only (checked end to end by scripts/studio-auth-test.mjs, which needs a deployed Worker).
});

// ------------------------------------------------------------------------------------------------ finding 4: partial artifacts
test("F4: outcome and artifact availability are separate; only a successful run's artifacts are usable", () => {
  const base = { exec: "done", staged: true, containerUp: true, deliverables: 2, allVerified: true };
  assert.equal(classifyOutcome(base), "succeeded");
  assert.equal(classifyOutcome({ ...base, exec: "unanswered", reason: "aborted" }), "aborted");
  assert.equal(classifyOutcome({ ...base, ownerAbort: true }), "aborted");
  assert.equal(classifyOutcome({ ...base, guardAbort: "budget_limit_reached" }), "aborted");
  assert.equal(classifyOutcome({ ...base, guardAbort: "usage_unavailable" }), "aborted");
  assert.equal(classifyOutcome({ ...base, guardAbort: "deadline_exceeded" }), "deadline");
  assert.equal(classifyOutcome({ ...base, exec: "unanswered", reason: "agent error" }), "failed");
  assert.equal(classifyOutcome({ ...base, allVerified: false }), "partial");
  assert.equal(classifyOutcome({ ...base, collectError: "r2 mismatch" }), "partial");
  assert.equal(classifyOutcome({ ...base, deliverables: 0 }), "failed");
  assert.equal(classifyOutcome({ ...base, staged: false }), "not_started");
  for (const o of ["partial", "aborted", "deadline", "failed", "lost", "not_started", "refused"]) assert.equal(artifactsUsable(o), false, o);
  assert.equal(artifactsUsable("succeeded"), true);
});
test("F4: Judge and Revision refuse partial, aborted, failed or lost runs", () => {
  const partial = { outcome: "aborted", artifactsAvailable: false };
  assert.equal(checkJudgeTarget({ role: "writer" }, partial).ok, false);
  assert.equal(checkJudgeTarget({ role: "writer" }, { outcome: "partial", artifactsAvailable: true }).ok, false, "artifactsAvailable alone is not enough");
  assert.equal(checkJudgeTarget({ role: "writer" }, { outcome: "succeeded", artifactsAvailable: true }).ok, true);
  assert.equal(checkJudgeTarget({ role: "judge" }, { outcome: "succeeded", artifactsAvailable: true }).ok, false, "a Judge run is not reviewed");
  assert.equal(checkJudgeTarget(undefined, null).status, 404);
});

// ------------------------------------------------------------------------------------------------ finding 5: lineage and findings
const OK = { outcome: "succeeded", artifactsAvailable: true };
const RUNS = [{ runId: "W", role: "writer" }, { runId: "W2", role: "writer" }, { runId: "J", role: "judge", parentRunId: "W" }, { runId: "JX", role: "judge", parentRunId: "W2" }, { runId: "R", role: "revision", parentRunId: "W" }];
test("F5: revision lineage is validated on the server", () => {
  assert.equal(checkRevisionLineage(RUNS, { runId: "W", ...OK }, { runId: "J", ...OK }).ok, true);
  const mismatch = checkRevisionLineage(RUNS, { runId: "W", ...OK }, { runId: "JX", ...OK });
  assert.equal(mismatch.ok, false); assert.equal(mismatch.status, 409); assert.match(mismatch.error, /lineage mismatch/);
  assert.match(checkRevisionLineage(RUNS, { runId: "J", ...OK }, { runId: "J", ...OK }).error, /not a Judge run|must be a writer or revision/);
  assert.match(checkRevisionLineage(RUNS, { runId: "W", ...OK }, { runId: "R", ...OK }).error, /not a Judge run/);
  assert.equal(checkRevisionLineage(RUNS, { runId: "W", ...OK }, { runId: "nope", ...OK }).status, 404);
  assert.equal(checkRevisionLineage(RUNS, { runId: "W", outcome: "aborted", artifactsAvailable: true }, { runId: "J", ...OK }).ok, false, "partial base");
  assert.equal(checkRevisionLineage(RUNS, { runId: "W", ...OK }, { runId: "J", outcome: "failed", artifactsAvailable: false }).ok, false, "unsuccessful Judge");
});
const F = (id, extra = {}) => ({ id, category: "format_defect", severity: "minor", confidence: "high", problem: "p", evidence: [{ file: "a", location: "b", quote: "c" }], ...extra });
test("F5: findings.json is schema-validated: duplicate ids (including F-1 vs F-01), invalid categories, missing problems and malformed files are rejected", () => {
  assert.equal(validateFindings({ findings: [F("F-01"), F("F-02")] }).ok, true);
  const dup = validateFindings({ findings: [F("F-03"), F("F-03")] });
  assert.equal(dup.ok, false); assert.match(dup.errors.join(), /duplicate id/);
  assert.equal(validateFindings({ findings: [F("F-1"), F("F-01")] }).ok, false, "ids that normalize to the same Judge id collide");
  assert.equal(validateFindings({ findings: [F("F-01", { category: "made_up" })] }).ok, false);
  assert.equal(validateFindings({ findings: [F("F-01", { severity: "critical" })] }).ok, false);
  assert.equal(validateFindings({ findings: [F("F-01", { problem: "" })] }).ok, false);
  assert.equal(validateFindings({ findings: [F("")] }).ok, false);
  assert.equal(validateFindings({ findings: [F("../../etc")] }).ok, false);
  assert.equal(validateFindings({ findings: [null] }).ok, false);
  assert.equal(validateFindings({ findings: [F("F-01", { evidence: "not an array" })] }).ok, false);
  assert.equal(validateFindings({ nope: true }).ok, false);
  assert.equal(validateFindings(null).ok, false);
  assert.equal(validateFindings({ findings: Array.from({ length: 201 }, (_, i) => F(`F-${i + 1}`)) }).ok, false);
});
test("F5: Judge ids are namespaced JF-nn so they cannot be confused with CRA follow-up F-nn ids; the original id is kept", () => {
  assert.equal(canonicalId("F-03"), "JF-03");
  assert.equal(canonicalId("F-3"), "JF-03");
  assert.equal(canonicalId("X.9"), "JF-X.9");
  const r = validateFindings({ findings: [F("F-03")] });
  assert.equal(r.findings[0].id, "JF-03");
  assert.equal(r.findings[0].originalId, "F-03");
  assert.deepEqual(unknownIds(["JF-03", "F-03", "JF-99"], r.findings), ["F-03", "JF-99"], "ids not shown to the owner are rejected, not dropped");
});
test("F5: the preserved real Judge findings (frozen evidence) still validate", () => {
  let raw; try { raw = JSON.parse(readFileSync("runs/judge-eval/findings.json", "utf8")); } catch { return; } // evidence is git-ignored: skip when absent
  const r = validateFindings(raw);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.findings.length, 7);
  assert.deepEqual(r.findings.map((f) => f.id).slice(0, 4), ["JF-01", "JF-02", "JF-03", "JF-04"]);
});

// ------------------------------------------------------------------------------------------------ finding 8: deadline
test("F8: the deadline aborts a running run on the server clock (no browser involved) and records that it is only a request", () => {
  const base = { now: NOW, terminal: false, ledgerPending: false, status: "running", runtime: "claude", limitUsd: 1, costUsd: 0.1, ...GUARD };
  assert.equal(guardPlan({ ...base, stagedAt: NOW - GUARD.deadlineMs + 1000 }).abort, undefined);
  assert.equal(guardPlan({ ...base, stagedAt: NOW - GUARD.deadlineMs - 1000 }).abort, "deadline_exceeded");
  assert.equal(guardPlan({ ...base, stagedAt: NOW - GUARD.deadlineMs - 1000, costUsd: null }).abort, "deadline_exceeded", "deadline does not depend on readable usage");
  assert.equal(guardPlan({ ...base, stagedAt: NOW - 10_000, costUsd: 1.5 }).abort, "budget_limit_reached");
  assert.equal(guardPlan({ ...base, stagedAt: NOW - 200_000, costUsd: null }).abort, "usage_unavailable");
  assert.equal(guardPlan({ ...base, runtime: "echo", stagedAt: NOW - GUARD.deadlineMs - 1000 }).abort, undefined, "echo has no model to stop");
});
test("F8: cancellation is not assumed to terminate: after the grace period the plan escalates once, never repeatedly", () => {
  const base = { now: NOW, terminal: false, ledgerPending: false, status: "running", runtime: "claude", limitUsd: 1, costUsd: 0.1, stagedAt: NOW - 3_600_000, abortReason: "deadline_exceeded", ...GUARD };
  assert.equal(guardPlan({ ...base, abortRequestedAt: NOW - 10_000 }).forceStop, false);
  assert.equal(guardPlan({ ...base, abortRequestedAt: NOW - GUARD.forceGraceMs - 1 }).forceStop, true);
  assert.equal(guardPlan({ ...base, abortRequestedAt: NOW - GUARD.forceGraceMs - 1, forcedStopAt: NOW - 1000 }).forceStop, false);
  assert.equal(guardPlan({ ...base, abortRequestedAt: NOW - 10_000 }).abort, undefined, "an abort is requested once");
});
test("F8: deadline configuration: default 30 minutes, configurable, invalid falls back to the default", () => {
  assert.equal(parseDeadlineMs(undefined), 30 * 60_000);
  assert.equal(parseDeadlineMs("45"), 45 * 60_000);
  assert.equal(parseDeadlineMs("0"), 30 * 60_000);
  assert.equal(parseDeadlineMs("abc"), 30 * 60_000);
  assert.equal(classifyOutcome({ exec: "unanswered", reason: "aborted", guardAbort: "deadline_exceeded", staged: true, containerUp: true, deliverables: 1, allVerified: true }), "deadline", "artifacts and usage are still collected: the outcome is deadline, not lost");
});

// ------------------------------------------------------------------------------------------------ zero budget
test("zero budget: an explicit 0 disables spending instead of falling back to a positive default", () => {
  assert.equal(parseBudget("0", 1), 0);
  assert.equal(parseBudget("0.00", 2), 0);
  assert.equal(parseBudget(undefined, 1), 1);
  assert.equal(parseBudget("", 2), 2);
  assert.equal(parseBudget("1.50", 1), 1.5);
  assert.equal(parseBudget("abc", 1), 0, "invalid fails closed");
  assert.equal(parseBudget("-3", 1), 0);
  const c = newCase();
  assert.equal(reserveRun(c, run("a"), { perRunUsd: 0, perCaseUsd: 2, minStartUsd: 0.25 }, 1).reason, "budget_zero");
  assert.equal(reserveRun(c, run("b"), { perRunUsd: 1, perCaseUsd: 0, minStartUsd: 0 }, 1).reason, "budget_zero");
  assert.equal(c.runs.length, 0);
});

// ------------------------------------------------------------------------------------------------ finding 6: verification display
test("F6: verification levels distinguish failed, limited, structural-only success and not performed", () => {
  const pass = (n, extra = {}) => ({ artifact: "a.docx", name: n, pass: true, hard: true, ...extra });
  assert.equal(summarizeVerification(null, ["a.docx"]).level, "not_performed");
  assert.equal(summarizeVerification({ checks: [] }, ["a.docx"]).level, "not_performed");
  assert.equal(summarizeVerification({ checks: [pass("x")] }, ["a.docx"]).level, "structural_ok");
  assert.equal(summarizeVerification({ checks: [pass("x"), { ...pass("y"), pass: false }] }, ["a.docx"]).level, "failed");
  const na = summarizeVerification({ checks: [pass("x"), pass("protected fields cannot be identified", { hard: false, na: true })] }, ["a.docx"]);
  assert.equal(na.level, "limited");
  assert.equal(summarizeVerification({ checks: [pass("template has no content controls: structure skeleton compared instead", { hard: false })] }, ["a.docx"]).level, "limited", "legacy records without na flags");
  assert.equal(summarizeVerification({ checks: [pass("x"), { ...pass("soft"), hard: false, pass: false }] }, ["a.docx"]).level, "limited");
  const mixed = summarizeVerification({ checks: [pass("x")] }, ["a.docx", "b.docx", "review.xlsx", "notes.md"]);
  assert.equal(mixed.level, "limited", "a DOCX deliverable without results is not fully verified");
  assert.deepEqual(mixed.notPerformedFor, ["b.docx", "review.xlsx", "notes.md"]);
  assert.equal(summarizeVerification({ checks: [pass("x")] }, ["a.docx", "review.xlsx"]).level, "structural_ok", "non-DOCX files are listed as not checked but do not change the DOCX level");
});

// docx verifier: real fixtures run through src/runtime/verify-docx.py
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const cell = (inner) => `<w:tc><w:p>${inner}</w:p></w:tc>`;
const txt = (s) => `<w:r><w:t>${s}</w:t></w:r>`;
const sdt = (s, locked = false) => `<w:sdt><w:sdtPr>${locked ? '<w:lock w:val="contentLocked"/>' : ""}</w:sdtPr><w:sdtContent>${s ? txt(s) : ""}</w:sdtContent></w:sdt>`;
const doc = (rows, banner = "") => `<?xml version="1.0"?><w:document ${W}><w:body><w:p>${txt("Title")}</w:p>${banner ? `<w:p>${txt(banner)}</w:p>` : ""}<w:tbl>${rows}</w:tbl></w:body></w:document>`;
const row = (...cells) => `<w:tr>${cells.join("")}</w:tr>`;
function writeDocx(dir, name, documentXml, header = "<w:hdr/>", formsOnly = false) {
  const py = `import zipfile,sys\nz=zipfile.ZipFile(sys.argv[1],"w")\nz.writestr("[Content_Types].xml","<Types/>")\nz.writestr("word/document.xml",open(sys.argv[2],encoding="utf8").read())\nz.writestr("word/header1.xml",sys.argv[3])\nif sys.argv[4]: z.writestr("word/settings.xml",sys.argv[4])\nz.close()\n`;
  writeFileSync(join(dir, name + ".xml"), documentXml, "utf8");
  writeFileSync(join(dir, "mk.py"), py, "utf8");
  const settings = formsOnly ? `<w:settings ${W}><w:documentProtection w:edit="forms" w:enforcement="1"/></w:settings>` : "";
  const r = runPython([join(dir, "mk.py"), join(dir, name), join(dir, name + ".xml"), header, settings], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return join(dir, name);
}
function verify(dir, tpl, gen) {
  writeFileSync(join(dir, "validate.py"), 'print("All validations PASSED!")\n');
  const r = runPython([join(process.cwd(), "src/runtime/verify-docx.py"), tpl, gen, join(dir, "validate.py")], { encoding: "utf8", env: { ...process.env, MIRA_VERIFY_CWD: dir } });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
const hardFails = (c) => c.filter((k) => k.hard && !k.pass && !k.na).map((k) => k.name);
test("F6: verify-docx.py with content controls: a filled signature cell, a changed header or an added paragraph is a HARD failure", () => {
  const dir = mkdtempSync(join(tmpdir(), "vd-"));
  const form = (sig = "", fill = "") => doc(row(cell(txt("Study ID")), cell(sdt(fill))) + row(cell(txt("Signature")), cell(sig ? txt(sig) : "")));
  const controlled = (name, xml, header) => writeDocx(dir, name, xml, header, true);
  const tpl = controlled("tpl.docx", form());
  const good = verify(dir, tpl, controlled("good.docx", form("", "SYNTH-1")));
  assert.deepEqual(hardFails(good), [], JSON.stringify(good.filter((k) => !k.pass)));
  assert.equal(summarizeVerification({ checks: good.map((k) => ({ artifact: "good.docx", ...k })) }, ["good.docx"]).level, "structural_ok");
  const signed = verify(dir, tpl, controlled("signed.docx", form("PI Name", "SYNTH-1")));
  assert.ok(hardFails(signed).some((n) => /text outside content controls/.test(n)), JSON.stringify(hardFails(signed)));
  const hdr = verify(dir, tpl, controlled("hdr.docx", form("", "SYNTH-1"), "<w:hdr>CHANGED</w:hdr>"));
  assert.ok(hardFails(hdr).some((n) => /headers and footers/.test(n)), JSON.stringify(hardFails(hdr)));
  const banner = verify(dir, tpl, controlled("banner.docx", doc(row(cell(txt("Study ID")), cell(sdt("S"))) + row(cell(txt("Signature")), cell(""))  , "REVIEW DRAFT")));
  assert.ok(hardFails(banner).some((n) => /text outside content controls/.test(n)), "an added banner is caught");
  // the SAME count of empty cells but a different cell filled: the old count-based check would have passed this
  const swapped = verify(dir, tpl, controlled("swapped.docx", doc(row(cell(txt("Study ID")), cell(sdt("S"))) + row(cell(txt("Signature")), cell(txt("X"))))));
  assert.ok(hardFails(swapped).length > 0);
});
test("DOCX mixed fields: ordinary fills pass with limited coverage, while locks, lost controls and deleted spare rows are detected", () => {
  const dir = mkdtempSync(join(tmpdir(), "vd-"));
  const form = ({ plain = "", protectedText = "Institution only", locked = true, control = sdt(""), spare = true, expanded = false } = {}) => doc(
    row(cell(sdt(protectedText, locked)), cell(plain ? txt(plain) : ""), cell(control)) +
    (spare ? row(cell(""), cell("")) : "") +
    (expanded ? row(cell(txt("Additional visit")), cell(sdt("2"))) : ""));
  const tpl = writeDocx(dir, "template.docx", form());
  const check = (name, fields) => verify(dir, tpl, writeDocx(dir, name + ".docx", form(fields)));
  const filled = check("filled", { plain: "Visit 1", control: sdt("1") });
  assert.deepEqual(hardFails(filled), []);
  assert.equal(summarizeVerification({ checks: filled.map((k) => ({ ...k, artifact: "filled.docx" })) }, ["filled.docx"]).level, "limited");
  assert.ok(hardFails(check("locked", { protectedText: "Changed" })).some((n) => /locked content/.test(n)));
  assert.ok(hardFails(check("removed-lock", { locked: false })).some((n) => /locked control properties/.test(n)));
  assert.ok(hardFails(check("missing-control", { control: txt("flattened") })).some((n) => /content control count/.test(n)));
  assert.ok(hardFails(check("deleted-spare", { spare: false })).some((n) => /table grid/.test(n)));
  const expanded = check("expanded", { expanded: true });
  assert.deepEqual(hardFails(expanded), []);
  assert.ok(expanded.some((k) => k.na && /row expansion/.test(k.name)));
});
test("F6: verify-docx.py without content controls reports protected-field verification as NOT APPLICABLE (limited), never as passed", () => {
  const dir = mkdtempSync(join(tmpdir(), "vd-"));
  const plain = (a = "", b = "") => doc(row(cell(txt("Name")), cell(a ? txt(a) : "")) + row(cell(txt("Signature")), cell(b ? txt(b) : "")));
  const tpl = writeDocx(dir, "tpl.docx", plain());
  const gen = verify(dir, tpl, writeDocx(dir, "gen.docx", plain("A", "forged")));
  assert.equal(gen.some((k) => k.na), true, JSON.stringify(gen));
  assert.deepEqual(hardFails(gen), []);
  const s = summarizeVerification({ checks: gen.map((k) => ({ artifact: "gen.docx", ...k })) }, ["gen.docx"]);
  assert.equal(s.level, "limited");
  assert.match(s.limitedBecause.join(" "), /cannot be identified|no content controls/);
});

// ------------------------------------------------------------------------------------------------ S1: standalone review contract
test("S1 findings: v1 files parse unchanged (no new fields required, no new fields invented)", () => {
  const r = validateFindings({ findings: [F("F-01")] });
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.findings[0]).sort(), ["category", "confidence", "evidence", "id", "originalId", "problem", "severity"]);
  assert.equal(r.coverage, undefined); assert.equal(r.reviewBasis, undefined);
});
test("S1 findings: typed extensions pass through and keep kind, review priority, severity and SOP classification separate", () => {
  const r = validateFindings({ reviewBasis: "source_verification", coverage: [{ artifact: "a.docx", pagesTotal: 3, pagesInspected: [1, 3], notes: "page 2 text only" }],
    findings: [F("F-01", { kind: "verification_request", reviewPriority: "P1", basis: "render", relatedArtifacts: ["b.docx"],
      sopClassification: { label: "as stated", source: { file: "sop.pdf", location: "4.3", quote: "q" } },
      affectedLocations: [{ location: "s1", noChange: "a person confirms; no document change proposed" }, { location: "s2", correction: "fix" }],
      evidence: [{ file: "a.docx", location: "page 2", observation: "signature line empty", page: 2 }] })] });
  assert.equal(r.ok, true);
  const x = r.findings[0];
  assert.equal(x.kind, "verification_request"); assert.equal(x.reviewPriority, "P1"); assert.equal(x.severity, "minor");
  assert.equal(x.sopClassification.label, "as stated"); assert.deepEqual(x.relatedArtifacts, ["b.docx"]);
  assert.equal(x.affectedLocations[0].noChange.length > 0, true); assert.equal(x.affectedLocations[1].correction, "fix");
  assert.deepEqual(x.evidence[0], { file: "a.docx", location: "page 2", observation: "signature line empty", page: 2 });
  assert.deepEqual(r.coverage[0].pagesInspected, [1, 3]); assert.equal(r.reviewBasis, "source_verification");
});
test("S1 findings: malformed typed fields reject the file (no silent repair)", () => {
  const bad = (extra) => validateFindings({ findings: [F("F-01", extra)] }).ok;
  assert.equal(bad({ kind: "major_defect" }), false);
  assert.equal(bad({ reviewPriority: "high" }), false);
  assert.equal(bad({ basis: "guess" }), false);
  assert.equal(bad({ sopClassification: { label: "Major" } }), false, "a classification without its cited procedure");
  assert.equal(bad({ sopClassification: { label: "Major", source: { file: "sop.pdf" } } }), false);
  assert.equal(bad({ relatedArtifacts: "b.docx" }), false);
  assert.equal(bad({ affectedLocations: [{ location: "s1" }] }), false, "neither a correction nor a no-change reason");
  assert.equal(bad({ affectedLocations: [{ correction: "x" }] }), false);
  assert.equal(bad({ evidence: [{ file: "a", location: "b", page: 0 }] }), false);
  assert.equal(validateFindings({ findings: [F("F-01")], coverage: [{ artifact: "a", pagesInspected: ["1"] }] }).ok, false);
  assert.equal(validateFindings({ findings: [F("F-01")], reviewBasis: "verified" }).ok, false);
  assert.equal(bad({ sopClassification: null }), true, "null means absent");
});
test("S1 echo simulation: the placeholder findings satisfy the contract and reflect document-only review", () => {
  const withSources = validateFindings(simulatedFindings(["s.pdf", "a.docx", "b.docx"], { "s.pdf": "source document", "a.docx": "artifact under review", "b.docx": "artifact under review" }));
  assert.equal(withSources.ok, true); assert.equal(withSources.reviewBasis, "source_verification");
  assert.deepEqual(withSources.findings.map((x) => x.kind), ["verification_request", "confirmed_defect", "editorial_suggestion"]);
  assert.deepEqual(withSources.findings[2].relatedArtifacts, ["b.docx"]);
  const alone = validateFindings(simulatedFindings(["a.docx"], { "a.docx": "artifact under review" }));
  assert.equal(alone.ok, true); assert.equal(alone.reviewBasis, "internal_document_review");
});
test("S1 upload review selection: targets and sources are case files, disjoint, unique and within limits; sources may be empty", () => {
  const files = [{ name: "a", size: 10 }, { name: "b", size: 20 }, { name: "c", size: 30 }];
  const L = { maxFiles: 40, maxBytes: 100 };
  assert.deepEqual(checkUploadReview(files, ["a", "b"], ["c"], L), { ok: true, targets: ["a", "b"], sources: ["c"] });
  assert.deepEqual(checkUploadReview(files, ["a"], undefined, L), { ok: true, targets: ["a"], sources: [] }, "document-only review");
  assert.equal(checkUploadReview(files, [], ["a"], L).ok, false);
  const overlap = checkUploadReview(files, ["a", "b"], ["b"], L);
  assert.equal(overlap.ok, false); assert.deepEqual(overlap.names, ["b"]);
  assert.equal(checkUploadReview(files, ["a", "a"], [], L).ok, false, "duplicate");
  const unknown = checkUploadReview(files, ["a"], ["zzz"], L);
  assert.equal(unknown.ok, false); assert.deepEqual(unknown.names, ["zzz"]);
  assert.equal(checkUploadReview(files, "a", [], L).ok, false);
  assert.equal(checkUploadReview(files, ["a"], [1], L).ok, false);
  const many = Array.from({ length: 41 }, (_, i) => ({ name: `f${i}`, size: 1 }));
  const tooMany = checkUploadReview(many, many.slice(0, 1).map((f) => f.name), many.slice(1).map((f) => f.name), L);
  assert.equal(tooMany.ok, false); assert.equal(tooMany.status, 409);
  assert.equal(checkUploadReview(many, ["f0"], many.slice(1, 40).map((f) => f.name), L).ok, true, "exactly 40 is allowed");
  const big = checkUploadReview(files, ["c"], ["b", "a"], { maxFiles: 40, maxBytes: 59 });
  assert.equal(big.ok, false); assert.equal(big.status, 409);
});
test("S1 benchmark hygiene: production code and Skills carry no benchmark identifiers or answer-key content", () => {
  const roots = ["src", "skills"];
  const banned = [/NLX-441/i, /KST-204/i, /KS07-/i, /Kestrel/i, /Marlow/i, /Ortega/i, /Denise Cho/i, /104-002-Q3/i, /Judge-Known-Deficiencies/i, /SIM-KESTREL/i, /A-16[a-h]/, /SIM-ALDER/i, /ALD-310/i, /Riverbend/i, /Omar Velez/i, /Imogen Hart/i];
  const hits = [];
  const walk = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) walk(p); else if (/\.(ts|md|txt|js|py|json|mjs)$/.test(e.name)) { const t = readFileSync(p, "utf8"); for (const b of banned) if (b.test(t)) hits.push(`${p}: ${b}`); } } };
  for (const r of roots) walk(r);
  assert.deepEqual(hits, []);
});
test("S1 document-review Skill: the findings.json example is itself a valid instance of the contract (a model may copy it)", () => {
  const t = readFileSync("skills/tasks/document-review/SKILL.md", "utf8");
  const m = t.match(/```\r?\n(\{ "reviewedArtifacts"[\s\S]*?)\r?\n```/);
  assert.ok(m, "example block present");
  const r = validateFindings(JSON.parse(m[1]));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.reviewBasis, "source_verification");
});

// ------------------------------------------------------------------------------------------------ S1 code-review corrections
test("F4: null in an optional field is absent; required fields and present values stay strict", () => {
  const ok = validateFindings({ reviewBasis: null, coverage: null, findings: [F("F-01", { confidence: null, kind: null, reviewPriority: null, basis: null, relatedArtifacts: null,
    affectedLocations: null, sopClassification: null, artifact: null, evidence: [{ file: "a", location: "b", quote: null, observation: null, page: null }] })] });
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  assert.deepEqual(ok.findings[0].evidence[0], { file: "a", location: "b" });
  assert.equal(ok.findings[0].kind, undefined); assert.equal(ok.reviewBasis, undefined); assert.equal(ok.coverage, undefined);
  assert.equal(validateFindings({ findings: [F("F-01", { evidence: null })] }).ok, true, "evidence: null is no evidence");
  assert.equal(validateFindings({ findings: [F("F-01")], coverage: [{ artifact: "a", pagesTotal: null, pagesInspected: null }] }).ok, true);
  assert.equal(validateFindings({ findings: [F("F-01", { affectedLocations: [{ location: "x", correction: null, noChange: "n" }] })] }).ok, true);
  // A coverage entry for an artifact with no pages (text, spreadsheet, unrendered document) may say pagesTotal 0: read as "no page count", never as a page count.
  const zero = validateFindings({ findings: [F("F-01")], coverage: [{ artifact: "t.txt", pagesTotal: 0, pagesInspected: [], notes: "text only" }, { artifact: "b.docx", pagesTotal: 2, pagesInspected: [1] }] });
  assert.equal(zero.ok, true, JSON.stringify(zero.errors)); assert.equal(zero.findings.length, 1, "the findings list stays available");
  assert.deepEqual(zero.coverage[0], { artifact: "t.txt", pagesInspected: [], notes: "text only" }, "no page count is invented or kept");
  assert.equal(zero.coverage[1].pagesTotal, 2);
  for (const bad of [-1, 1.5, "3", 10001]) assert.equal(validateFindings({ findings: [F("F-01")], coverage: [{ artifact: "a", pagesTotal: bad }] }).ok, false, `pagesTotal ${JSON.stringify(bad)} stays rejected`);
  assert.equal(validateFindings({ findings: [F("F-01")], coverage: [{ artifact: "a", pagesTotal: 0, pagesInspected: [0] }] }).ok, false, "a page 0 in pagesInspected stays rejected");
  // still strict
  assert.equal(validateFindings({ findings: [F("F-01", { category: null })] }).ok, false, "category is required");
  assert.equal(validateFindings({ findings: [F("F-01", { severity: null })] }).ok, false, "severity is required");
  assert.equal(validateFindings({ findings: [F("F-01", { problem: null })] }).ok, false, "problem is required");
  assert.equal(validateFindings({ findings: [F("F-01", { affectedLocations: [{ location: "x", correction: null }] })] }).ok, false, "neither a correction nor a no-change reason");
  assert.equal(validateFindings({ findings: [F("F-01", { affectedLocations: [{ location: null, noChange: "n" }] })] }).ok, false, "a location is required in each entry");
  assert.equal(validateFindings({ findings: [F("F-01", { sopClassification: { label: "Major", source: null } })] }).ok, false);
  assert.equal(validateFindings({ findings: [F("F-01", { kind: "" })] }).ok, false, "an empty string is a present, invalid value");
  assert.equal(validateFindings({ findings: [F("F-01")], coverage: [{ artifact: null }] }).ok, false);
  const bad = validateFindings({ findings: [F("F-01", { kind: "huge" })] });
  assert.equal(bad.ok, false); assert.equal(bad.reason, "invalid"); assert.match(bad.errors.join(), /invalid kind/);
});
test("F9: the assembled input set is checked against the run limits; unknown sizes are not guessed", () => {
  const L = { maxFiles: 40, maxBytes: 100 };
  assert.deepEqual(checkInputLimits(Array.from({ length: 40 }, (_, i) => ({ name: `f${i}`, size: 1 })), L), { ok: true });
  const many = checkInputLimits(Array.from({ length: 41 }, (_, i) => ({ name: `f${i}`, size: 1 })), L);
  assert.equal(many.ok, false); assert.equal(many.status, 409);
  assert.equal(checkInputLimits([{ name: "a", size: 60 }, { name: "b", size: 41 }], L).ok, false);
  assert.equal(checkInputLimits([{ name: "a", size: 60 }, { name: "b" }], L).ok, true, "an unknown size is left to the staging check");
});
test("F1: the review execution identity follows the pinned selection and scope, not its order", async () => {
  const a = await uploadReviewKey([{ name: "a", sha256: "1" }], [{ name: "s", sha256: "2" }, { name: "t", sha256: "3" }], "check dates");
  assert.equal(a, await uploadReviewKey([{ name: "a", sha256: "1" }], [{ name: "t", sha256: "3" }, { name: "s", sha256: "2" }], " check dates "), "order and surrounding spaces do not matter");
  assert.notEqual(a, await uploadReviewKey([{ name: "b", sha256: "1" }], [{ name: "s", sha256: "2" }, { name: "t", sha256: "3" }], "check dates"), "another target");
  assert.notEqual(a, await uploadReviewKey([{ name: "a", sha256: "9" }], [{ name: "s", sha256: "2" }, { name: "t", sha256: "3" }], "check dates"), "same name, other content");
  assert.notEqual(a, await uploadReviewKey([{ name: "a", sha256: "1" }], [{ name: "s", sha256: "2" }], "check dates"), "fewer sources");
  assert.notEqual(a, await uploadReviewKey([{ name: "a", sha256: "1" }], [{ name: "s", sha256: "2" }, { name: "t", sha256: "3" }], "layout"), "another scope");
  assert.notEqual(await uploadReviewKey([{ name: "a", sha256: "1" }], [{ name: "s", sha256: "2" }], ""), await uploadReviewKey([{ name: "s", sha256: "2" }], [{ name: "a", sha256: "1" }], ""), "swapping target and source is a different review");
  assert.match(a, /^[0-9a-f]{16}$/);
});


// ---- S2: owner decisions and closure (pure) ----------------------------------------------------------------------------------------------
const s2Findings = () => validateFindings({ findings: [
  { id: "F-01", kind: "confirmed_defect", category: "evidence_correction", severity: "major", problem: "p", artifact: "d.docx", affectedLocations: [{ location: "s2", correction: "c2" }, { location: "s4", correction: "c4" }] },
  { id: "F-02", kind: "finalization_check", category: "submission_blocker", severity: "minor", problem: "p", artifact: "d.docx", affectedLocations: [{ location: "sig", noChange: "at issue" }] },
  { id: "F-03", kind: "editorial_suggestion", category: "format_defect", severity: "minor", problem: "p" }] }).findings;

test("S2 decisions: only an explicit modify authorizes a change, and only at the named locations", () => {
  const r = resolveDecisions(s2Findings(), [{ id: "JF-01", decision: "accepted", modify: [0] }, { id: "JF-02", decision: "accepted" }, { id: "JF-03", decision: "accepted", modify: true, instruction: "shorter" }], ["d.docx"]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.value.approvedChanges.map((a) => [a.id, a.scope, a.approvedLocations.map((l) => l.index), a.notApprovedLocations.map((l) => l.index)]), [["JF-01", "locations", [0], [1]], ["JF-03", "finding", [], []]]);
  assert.deepEqual(r.value.acceptedWithoutModification.map((a) => [a.id, a.state]), [["JF-02", "accepted_pending_finalization"]]);
  assert.deepEqual(r.value.undecidedFindingIds, []);
  const doc = selectionDocument({ judgeRunId: "j", findingsSha256: "f", mode: "run", base: [] }, r.value);
  assert.equal(doc.schema, "mira.selected-findings/2");
  assert.equal("applyMode" in doc.approvedChanges[0], false);
});

test("S2 decisions: refusals are explicit and never repaired", () => {
  const f = s2Findings();
  const refuse = (d, base = ["d.docx"]) => { const r = resolveDecisions(f, d, base); assert.equal(r.ok, false, JSON.stringify(d)); return r.status; };
  assert.equal(refuse([{ id: "F-01", decision: "accepted", modify: [0] }]), 400);                       // exact JF ids only
  assert.equal(refuse([{ id: "JF-01", decision: "accepted" }]), 400);                                    // acceptance alone authorizes nothing
  assert.equal(refuse([{ id: "JF-01", decision: "deferred", modify: [0] }]), 400);
  assert.equal(refuse([{ id: "JF-01", decision: "accepted", modify: [] }]), 400);
  assert.equal(refuse([{ id: "JF-01", decision: "accepted", modify: [-1] }]), 400);
  assert.equal(refuse([{ id: "JF-01", decision: "accepted", modify: [0.5] }]), 400);
  assert.equal(refuse([{ id: "JF-02", decision: "accepted", modify: [0] }]), 400);                       // noChange location without an instruction
  assert.equal(refuse([{ id: "JF-03", decision: "accepted", modify: [0] }]), 400);                       // no locations: whole finding only
  assert.equal(refuse([{ id: "JF-01", decision: "accepted", modify: [0], instruction: "   " }]), 400);
  assert.equal(refuse([{ id: "JF-01", decision: "accepted", modify: [0] }], ["other.docx"]), 409);       // finding about another document
  assert.equal(resolveDecisions(f, [{ id: "JF-02", decision: "accepted", modify: [0], instruction: "write the planned date" }], ["d.docx"]).ok, true);
  assert.equal(refuse("JF-01"), 400);
  assert.equal(refuse([null]), 400);
});

test("S2 uploaded base: one target, still present with the reviewed digest, sources unchanged", () => {
  const files = [{ name: "a.docx", sha256: "1" }, { name: "s.txt", sha256: "2" }];
  const rv = (o = {}) => ({ mode: "uploaded", targets: [{ name: "a.docx", sha256: "1" }], sources: [{ name: "s.txt", sha256: "2", role: "reference" }], ...o });
  assert.deepEqual(checkUploadRevisionBase(rv(), files), { ok: true, target: { name: "a.docx", sha256: "1" } });
  assert.equal(checkUploadRevisionBase(rv({ targets: [{ name: "a.docx", sha256: "1" }, { name: "s.txt", sha256: "2" }], sources: [] }), files).status, 409);
  assert.equal(checkUploadRevisionBase(rv(), [{ name: "a.docx", sha256: "9" }, files[1]]).status, 409);
  assert.equal(checkUploadRevisionBase(rv(), [files[0]]).status, 409);
  assert.equal(checkUploadRevisionBase(rv({ mode: "run" }), files).status, 409);
  assert.equal(checkUploadRevisionBase(undefined, files).status, 409);
});

test("S2 findings: closure and unapprovedChanges are optional and strictly checked", () => {
  const base = { findings: [] };
  assert.equal(validateFindings(base).closure, undefined);
  const ok = validateFindings({ ...base, closure: [{ findingId: "JF-01", locationIndex: 1, status: "partially_implemented", observation: "o" }, { findingId: "F-02", status: "implemented", observation: "o", locationIndex: null }], unapprovedChanges: [{ location: "s7", observation: "o", page: null }] });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.closure.map((c) => [c.findingId, c.locationIndex]), [["JF-01", 1], ["JF-02", undefined]]);
  for (const bad of [{ closure: [{ findingId: "JF-01", status: "done", observation: "o" }] }, { closure: [{ findingId: "JF-01", status: "implemented" }] }, { closure: [{ findingId: "JF-01", status: "implemented", observation: "o", locationIndex: -1 }] },
    { closure: {} }, { unapprovedChanges: [{ location: "x" }] }, { unapprovedChanges: [{ location: "x", observation: "o", page: 0 }] }]) {
    assert.equal(validateFindings({ ...base, ...bad }).ok, false, JSON.stringify(bad));
  }
});

test("S2 closure summary: unreported is never done; document state only; open items from the decisions", () => {
  const r = resolveDecisions(s2Findings(), [{ id: "JF-01", decision: "accepted", modify: [0, 1] }, { id: "JF-02", decision: "deferred" }], ["d.docx"]).value;
  const sel = selectionDocument({ judgeRunId: "j", findingsSha256: "f", mode: "run", base: [] }, r);
  const none = closureSummary(sel, {});
  assert.deepEqual(none.items.map((i) => i.status), ["not_reported", "not_reported"]);
  assert.equal(none.complete, false);
  const all = closureSummary(sel, { closure: [{ findingId: "JF-01", locationIndex: 0, status: "implemented", observation: "o" }, { findingId: "JF-01", locationIndex: 1, status: "implemented", observation: "o" }] });
  assert.equal(all.complete, true);
  assert.deepEqual(all.openItems.map((o) => [o.findingId, o.state]), [["JF-02", "deferred"], ["JF-03", "undecided"]]);
  assert.match(all.statement, /does not establish that any clinical or operational issue is resolved/);
  assert.equal(closureSummary(sel, { closure: all.items.map((i) => ({ ...i, observation: "o" })), unapprovedChanges: [{ location: "x", observation: "o" }] }).complete, false);
  assert.deepEqual(simulatedClosure(sel).map((c) => c.locationIndex), [0, 1]);
});

// ---- C3 task roles and element-level verification (2026-12-04) ------------------------------------------------------------------------------
test("elements: optional; present blocks are strictly checked, kept (never stripped) and fail the file closed when malformed", () => {
  const E = (els, extra = {}) => validateFindings({ findings: [F("F-01", { kind: "confirmed_defect", elements: els, ...extra }), F("F-02")] });
  const ok = E([{ element: "issue ID", status: "satisfied", note: "chronology table" }, { element: "referral", status: "missing", note: "searched the whole text and tables" },
    { element: "acknowledgement", status: "unclear", note: "not rendered" }]);
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  assert.deepEqual(ok.findings[0].elements.map((e) => e.status), ["satisfied", "missing", "unclear"], "kept in order, unclear does not downgrade the finding");
  assert.equal(ok.findings[0].kind, "confirmed_defect", "the kind is never rewritten");
  assert.equal(ok.findings[1].elements, undefined, "a simple finding needs no elements");
  assert.equal(E(null).ok, true, "null means not given");
  for (const bad of [[], "x", [{ element: "a", status: "absent", note: "n" }], [{ element: "", status: "missing", note: "n" }], [{ element: "a", status: "missing" }],
    [{ element: "a", status: "missing", note: " " }], Array.from({ length: 31 }, () => ({ element: "a", status: "missing", note: "n" }))]) {
    const r = E(bad); assert.equal(r.ok, false, JSON.stringify(bad).slice(0, 80)); assert.equal(r.reason, "invalid"); assert.equal(r.findings, undefined, "no partial list is presented as valid");
  }
  const noMissing = E([{ element: "a", status: "satisfied", note: "s1" }, { element: "b", status: "unclear", note: "not inspected" }]);
  assert.equal(noMissing.ok, false); assert.match(noMissing.errors[0], /confirmed_defect with elements needs at least one missing element/);
  assert.equal(validateFindings({ findings: [F("F-01", { kind: "verification_request", elements: [{ element: "b", status: "unclear", note: "n" }] })] }).ok, true, "other kinds need no missing element");
});

test("elements travel into selected-findings.json as context; the context-only rule appears only when an approved change carries elements", () => {
  const fs = validateFindings({ findings: [
    { id: "F-01", kind: "confirmed_defect", category: "evidence_correction", severity: "major", problem: "p", artifact: "d.docx", affectedLocations: [{ location: "s2", correction: "add the referral" }],
      elements: [{ element: "referral", status: "missing", note: "searched all text" }, { element: "issue ID", status: "satisfied", note: "table row 1" }] },
    { id: "F-02", kind: "editorial_suggestion", category: "format_defect", severity: "minor", problem: "p" }] }).findings;
  const withEl = resolveDecisions(fs, [{ id: "JF-01", decision: "accepted", modify: [0] }], ["d.docx"]);
  const doc = selectionDocument({ judgeRunId: "j", findingsSha256: "f", mode: "run", base: [] }, withEl.value);
  assert.deepEqual(doc.approvedChanges[0].elements, fs[0].elements, "not stripped");
  assert.equal(doc.rules.length, 5); assert.match(doc.rules[4], /context only: they neither authorize a change nor withhold an approved one/);
  assert.doesNotMatch(doc.rules[4], /only for the elements marked missing/, "elements are not a veto over the approved locations");
  assert.deepEqual(doc.approvedChanges[0].approvedLocations.map((l) => l.index), [0], "authorization is still the approved locations only");
  const plain = selectionDocument({ judgeRunId: "j", findingsSha256: "f", mode: "run", base: [] }, resolveDecisions(fs, [{ id: "JF-02", decision: "accepted", modify: true, instruction: "x" }], ["d.docx"]).value);
  assert.equal(plain.rules.length, 4, "a selection without elements is unchanged"); assert.equal("elements" in plain.approvedChanges[0], false);
});

test("readiness F2: an approved change whose elements are all unclear (no element missing) stays fully authorized at its approved locations", () => {
  const fs = validateFindings({ findings: [
    { id: "F-01", kind: "risk", category: "evidence_correction", severity: "major", problem: "p", artifact: "d.docx",
      affectedLocations: [{ location: "s2", correction: "add 'pending PI confirmation'" }, { location: "s5", correction: "same" }],
      elements: [{ element: "onset date", status: "unclear", note: "two candidate dates" }, { element: "PI sign-off", status: "unclear", note: "not rendered" }] }] });
  assert.equal(fs.ok, true, JSON.stringify(fs.errors));
  const r = resolveDecisions(fs.findings, [{ id: "JF-01", decision: "accepted", modify: [0], instruction: "use the wording in the SOP" }], ["d.docx"]);
  assert.equal(r.ok, true);
  const doc = selectionDocument({ judgeRunId: "j", findingsSha256: "f", mode: "uploaded", base: [] }, r.value);
  const c = doc.approvedChanges[0];
  assert.deepEqual(c.approvedLocations.map((l) => l.index), [0], "exactly the approved location");
  assert.deepEqual(c.notApprovedLocations.map((l) => l.index), [1], "the other location stays unauthorized");
  assert.equal(c.instruction, "use the wording in the SOP", "the owner instruction is preserved verbatim");
  assert.ok(c.elements.every((e) => e.status === "unclear"), "elements kept as context");
  const rule = doc.rules.find((x) => /elements/.test(x));
  assert.match(rule, /handle every approved location whatever the element statuses/);
  assert.match(rule, /re-check it against the sources/); assert.match(rule, /report it as not applied/);
  assert.match(doc.rules[1], /If it conflicts with the sources or the approved scope, do not apply it; report it/, "the existing instruction rule is unchanged");
  const summary = authorizationSummary(r.value);
  assert.deepEqual(summary.approvedChanges, [{ id: "JF-01", scope: "locations", locations: [{ index: 0, location: "s2" }], instruction: "use the wording in the SOP" }]);
});

test("readiness F3: the authorization summary carries the server-resolved binding and review-qualified ids only when given; the review kind comes from the recorded inputs", () => {
  assert.equal(reviewKindOf({ mode: "uploaded" }), "initial"); assert.equal(reviewKindOf({ mode: "run" }), "run");
  assert.equal(reviewKindOf({ mode: "run", purpose: "closure" }), "closure"); assert.equal(reviewKindOf({ mode: "run", purpose: "independent" }), "independent");
  const fs = validateFindings({ findings: [{ id: "F-04", kind: "confirmed_defect", category: "evidence_correction", severity: "major", problem: "p", artifact: "m.docx",
    affectedLocations: [{ location: "s1", correction: "c" }] }] }).findings;
  const r = resolveDecisions(fs, [{ id: "JF-04", decision: "accepted", modify: [0] }], ["m.docx"]).value;
  const b = { judgeRunId: "judge-L11", review: "independent", base: [{ name: "m.docx", sha256: "ce54" }], baseOrigin: { kind: "run_output", runId: "rev-L9", role: "revision" } };
  const s = authorizationSummary(r, b);
  assert.deepEqual(s.binding, b); assert.equal(s.approvedChanges[0].ref, "judge-L11#JF-04"); assert.equal(s.approvedChanges[0].id, "JF-04");
  assert.equal("binding" in authorizationSummary(r), false); assert.equal("ref" in authorizationSummary(r).approvedChanges[0], false, "no binding, no change in shape");
});

test("task roles: per selected source, only requirement or evidence; the default stays absent; the review key changes only when roles are set", async () => {
  assert.deepEqual(checkTaskRoles(undefined, ["s.pdf"]), { ok: true, roles: {} });
  assert.deepEqual(checkTaskRoles({ "s.pdf": "requirement", "e.txt": "source", "x.txt": "" }, ["s.pdf", "e.txt"]).roles, { "s.pdf": "requirement" }, "source and empty mean the default");
  assert.equal(checkTaskRoles({ "s.pdf": "target" }, ["s.pdf"]).ok, false, "target is not a source role");
  assert.equal(checkTaskRoles({ "t.docx": "evidence" }, ["s.pdf"]).ok, false, "only a source selected in this request");
  assert.equal(checkTaskRoles(["s.pdf"], ["s.pdf"]).ok, false);
  const t = [{ name: "t.docx", sha256: "a" }], s = [{ name: "s.pdf", sha256: "b" }];
  assert.equal(await uploadReviewKey(t, s, "x"), await uploadReviewKey(t, [{ ...s[0], taskRole: undefined }], "x"), "no role: the key it always had");
  assert.notEqual(await uploadReviewKey(t, s, "x"), await uploadReviewKey(t, [{ ...s[0], taskRole: "requirement" }], "x"), "a role is part of the execution identity");
});
