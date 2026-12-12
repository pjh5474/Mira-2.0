// Case budget accounting as pure state transitions over CaseState (no Cloudflare imports). CaseLedger (case.ts) applies exactly these
// functions inside its single-writer Durable Object, and scripts/test-unit.mjs exercises the same code under plain Node.
// Amounts are ESTIMATES (token usage priced from the session log), never provider billing.
import type { RunAudit } from "./output-binding";

/** Document-agent run roles (container runs). */
export type DocRole = "writer" | "judge" | "revision";
export type Role = DocRole | "utility" | "think";
export interface ReadingRepresentation {
  key: string; sha256: string; size: number; reader: string; locations: string; limitations: string;
}
export type TextReadingIssue = "invalid_utf8" | "empty_text" | "nul_byte" | "source_unavailable";
/** `knowledge`: a Product Company Knowledge source's label (kind, title, version, effective date, applicability), shown to the agents. */
export interface CaseFile { name: string; key: string; size: number; sha256: string; role: "template" | "reference" | "evidence"; ackId: string; at: number; representation?: ReadingRepresentation; textReadingIssue?: TextReadingIssue | null; knowledge?: string;
  /** Product cases (ADR-70): the registry version and who connected it ("user": selected at the start; "agent": opened by Mira). */
  versionId?: string; origin?: "user" | "agent" }
export interface Reconciliation {
  at: number; by: "operator"; reason: string; evidence: string; costUsd: number;
  previous: { spentUsd: number | null; reservedUsd: number; settled: boolean; unreconciled: boolean; uncertain: boolean; outcome?: string };
  next: { spentUsd: number; settled: true; unreconciled: false; uncertain: false };
}
export interface CaseRun {
  runId: string; role: Role; label: string; parentRunId?: string; startedAt: number;
  reservedUsd: number;            // held while the run is active
  spentUsd: number | null;        // set at settlement (estimate, max with CLI-reported cost)
  settled: boolean; unreconciled: boolean; outcome?: string; note?: string;
  /** The execution outcome is unknown (start response lost, container lost): the reservation stays counted until reconciled. */
  uncertain?: boolean;
  reconciliations?: Reconciliation[];
  /** What the run was given (for lineage and for the Judge/revision to receive the ORIGINAL instructions verbatim). */
  task?: string; instructions?: string; inputNames?: string[];
  productionSha256?: string;
  productionProposalId?: string;
  productionRetryFrom?: string;
  productionInputs?: { name: string; originalName: string; sha256: string; role?: string; parentRunId?: string }[];
  /** Version and SHA-256 of the effective Writer instructions (platform wrapper plus brief) used for this production attempt. */
  writerInstructions?: { version: string; sha256: string };
  /** The shared clinical writing Skill a Writer run applied (name and SHA-256 of its text); revisions carry their base's. */
  documentSkill?: import("../tasks/clinical-documents").DocumentSkill;
  archivedProduction?: { sha256: string; output: string };
  documentProduction?: boolean;
  /** Judge runs: the authoritative split of what was reviewed (targets) and what was supplied as reference (sources), with pinned digests. */
  reviewInputs?: ReviewInputs;
  /** Revision runs (S2): what was revised, against which findings and under which owner decisions, all pinned by digest (server-written). */
  revisionInputs?: RevisionInputs;
  /** S3/F8: planned and authorized inputs, instruction digest and output plan, recorded at reservation (never proof of staging). */
  audit?: RunAudit;
}
export interface ReviewInputs {
  mode: "uploaded" | "run"; targets: { name: string; sha256: string }[]; sources: { name: string; sha256: string; role: string; /** C3: the source's role within this review only (absent = default). */ taskRole?: string }[]; scope?: string;
  /** Re-review of a revision run: closure verification (decisions and the reviser's notes staged with their own roles) or an independent review. */
  purpose?: "closure" | "independent";
  /** Closure reviews: the version before revision, the owner decisions and the reviser's claims, each staged under its own role. */
  before?: { name: string; sha256: string }[];
  decisions?: { name: string; sha256: string; key: string };
  claims?: { name: string; sha256: string };
}
export interface RevisionInputs {
  /** uploaded: the base is the case file an uploaded-document review examined; run: the base is a Writer or revision run's deliverables. */
  mode: "uploaded" | "run";
  /** decisions: per-finding owner decisions (selected-findings schema 2); legacy: applyIds/rejectIds (schema 1). */
  schema: "decisions" | "legacy" | "request";
  judgeRunId: string;
  findingsSha256: string;
  base: { name: string; sha256: string; key: string; origin: "case_file" | "run_artifact"; runId?: string }[];
  sources: { name: string; sha256: string; role: string }[];
  decisions: { key: string; sha256: string };
  /** Approved modification scope: finding id and the approved affectedLocations indices ("finding" when the finding has no locations). */
  approved: { id: string; locations: number[] | "finding" }[];
}
/**
 * Product Foundation: a case created by the product as the work session behind one private conversation. Its files are references to
 * registry document versions under the organization's prefix (never copies), and the Studio routes refuse it (tenant content).
 */
export interface CaseTenant { orgId: string; projectId: string; userId: string; conversationId: string; inputPrefix: string }
export interface CaseState {
  id: string; title: string; createdAt: number;
  tenant?: CaseTenant;
  acks: { id: string; at: number; expiresAt: number; remaining: number; text: string }[];
  files: CaseFile[]; runs: CaseRun[];
  /** An evaluation baseline: the purge route refuses it (set when a preserved run is imported). */
  protectedCase?: boolean; // purge needs this to be EXACTLY false (create sets it); missing = legacy/unknown = refused
  /**
   * F1: the admitted identity of an experiment or pilot envelope (`experiment-<id>`), bound by its first reservation and immutable after.
   * A later deployment with another model, cap or per-request reservation cannot book against it.
   */
  envelope?: EnvelopeIdentity;
}
export interface EnvelopeIdentity { model: string; capUsd: number; requestUsd: number; boundAt?: number }
/** unknownSpendAdmits (owner, 2026-12-11, company-test only): an entry with unknown spend no longer refuses new paid starts. It stays
 *  recorded as unknown and counts its whole reservation against the cap, which still bounds spend. */
export interface Limits { perRunUsd: number; perCaseUsd: number; minStartUsd: number; unknownSpendAdmits?: boolean }
export interface BudgetView { perCaseUsd: number; spentUsd: number; reservedUsd: number; remainingUsd: number; unreconciled: boolean; estimate: true }

/** Where this case's source files may live: the Studio upload prefix, or for a product case its organization's document prefix. */
export const caseInputPrefix = (c: { id: string; tenant?: CaseTenant }) => c.tenant ? c.tenant.inputPrefix : `studio/${c.id}/inputs/`;

export const round = (n: number) => Math.round(n * 1e6) / 1e6; // micro-dollar precision: sub-cent Think requests must not round to zero

/**
 * Unknown spend blocks new paid starts of related work (owner, 2026-12-13). An unresolved utility entry (automatic titles and summaries,
 * transcription, knowledge search) blocks only further utility starts; any other unresolved entry blocks every start, as before. The
 * entry stays unknown (budgetOf reports it unreconciled) and keeps its whole reservation counted against the cap.
 */
export const unknownBlocks = (c: CaseState, role: Role, label = "") =>
  c.runs.some((r) => ((r.settled && r.unreconciled) || (!r.settled && r.uncertain)) && (r.role !== "utility" || (role === "utility" && !label.startsWith(THINK_UTILITY_PREFIX))));
/** Utility bookings made inside a Think turn (knowledge search): a part of Think, so an unknown title, summary or transcription never turns them off. */
export const THINK_UTILITY_PREFIX = "knowledge-search:";

export function budgetOf(c: CaseState, perCaseUsd: number): BudgetView {
  const spent = c.runs.reduce((n, r) => n + (r.settled ? (r.spentUsd ?? 0) : 0), 0);
  const reserved = c.runs.reduce((n, r) => n + (r.settled ? 0 : r.reservedUsd), 0);
  return {
    perCaseUsd, spentUsd: round(spent), reservedUsd: round(reserved), remainingUsd: round(Math.max(0, perCaseUsd - spent - reserved)),
    unreconciled: c.runs.some((r) => (r.settled && r.unreconciled) || (!r.settled && r.uncertain)), estimate: true
  };
}

export type ReserveInput = {
  runId: string; role: Role; label: string; parentRunId?: string; task?: string; instructions?: string; inputNames?: string[];
  productionSha256?: string;
  productionProposalId?: string;
  productionRetryFrom?: string;
  productionInputs?: CaseRun["productionInputs"];
  writerInstructions?: CaseRun["writerInstructions"];
  documentSkill?: CaseRun["documentSkill"];
  documentProduction?: boolean;
  /** Exact limit for this run (0 = a run that spends no model money, e.g. a deterministic utility). Skips the per-run default and the minimum-start rule. */
  fixedLimitUsd?: number;
  /** Cumulative cap for this ROLE in this case (spent + reserved), e.g. Think routing $0.10 per case. */
  roleCapUsd?: number;
  /** Active and previously dispatched runs occupy a slot. Only a confirmed zero-dispatch release returns it. */
  maxRoleRuns?: number;
  /** Bound all booking attempts, including confirmed zero-dispatch releases. */
  maxRoleBookings?: number;
  reviewInputs?: ReviewInputs;
  revisionInputs?: RevisionInputs;
  audit?: RunAudit;
  /** PF-08: the reservation amount the approved execution contract states. Checked in the reservation itself; a different effective amount is refused. */
  expectLimitUsd?: number;
  /** F1: the identity this deployment books an envelope under. Refused unless it equals the envelope's bound identity (bound on first use). */
  envelope?: EnvelopeIdentity;
};
/**
 * F1: may a reservation under `expected` book against this envelope? An unbound envelope binds only while it has no runs; a legacy envelope
 * that already holds runs without a recorded identity is refused (its admitted cohort cannot be established).
 */
export function envelopeProblem(c: Pick<CaseState, "runs" | "envelope">, expected: EnvelopeIdentity, perCaseUsd: number): string | null {
  if (perCaseUsd !== expected.capUsd) return "envelope_cap_mismatch";
  if (!c.envelope) return c.runs.length ? "envelope_identity_unrecorded" : null;
  const e = c.envelope;
  return e.model === expected.model && e.capUsd === expected.capUsd && e.requestUsd === expected.requestUsd ? null : "envelope_identity_mismatch";
}
/**
 * PF-07/PF-08: a settlement that PROVES the run never executed: released before any execution was accepted ("not_started"), or a
 * confirmed pre-launch cancellation ("aborted_before_start": the queued prompt was withdrawn and no container was ever launched for the
 * run), at a known $0 with nothing uncertain or reconciled. Every other settled outcome may have executed.
 */
export const NOT_EXECUTED_OUTCOMES: readonly string[] = ["not_started", "aborted_before_start"];
export const provenNotExecuted = (r: CaseRun) => r.settled && NOT_EXECUTED_OUTCOMES.includes(r.outcome ?? "") && r.spentUsd === 0 && !r.uncertain && !r.unreconciled && !r.reconciliations?.length;
export const occupiesExecutionSlot = (r: CaseRun) => !provenNotExecuted(r);
export type ReserveResult = { ok: true; limitUsd: number } | { ok: false; reason: string; remainingUsd: number };

export const productionAttempts = (c: CaseState, proposalId: string, digest: string) => c.runs.filter((run) =>
  run.role === "writer" && run.productionSha256 === digest &&
  (run.productionProposalId === proposalId || !run.productionProposalId && run.runId === proposalId.slice(6)));
export const productionAttemptState = (run?: CaseRun): "pending" | "uncertain" | "running" | "not_started" | "completed" => !run ? "pending"
  : run.uncertain || run.unreconciled ? "uncertain"
  : !run.settled ? "running"
  : provenNotExecuted(run) ? "not_started"
  : "completed";
export const MAX_PRODUCTION_ATTEMPTS = 3;
/** Admissible Think requests per case: WORKSPACE_PROFILE.maxRequests (kept local so this module stays importable by plain Node; test:think-safety asserts equality). */
export const THINK_REQUESTS_PER_CASE = 2;

export function productionBudgetRemaining(c: CaseState, limit: number, role: Role) {
  const remaining = budgetOf(c, limit).remainingUsd;
  if (role === "think" || !c.runs.some((r) => r.role === "think" && r.task === "clinical-workspace" && r.documentProduction)) return remaining;
  const think = c.runs.filter((r) => r.role === "think").reduce((n, r) => n + (r.settled ? r.spentUsd ?? 0 : r.reservedUsd), 0);
  // Writers cannot use the Think allocation: the case's admissible Think requests at the reservation its own Think runs were booked with
  // ($0.20 for Luna, as before; $4.00 for Sol).
  const request = Math.max(0, ...c.runs.filter((r) => r.role === "think" && r.task === "clinical-workspace").map((r) => r.reservedUsd));
  return round(Math.max(0, remaining - Math.max(0, THINK_REQUESTS_PER_CASE * request - think)));
}

/**
 * PF-08: the amount a Writer reservation would book now (the same rule as reserveRun for a Writer without a fixed limit or role cap), or
 * null when it would be refused for lack of budget. Shown in the execution contract and checked again inside the reservation.
 */
export function writerReservationUsd(c: CaseState, limits: Limits, role: Role = "writer"): number | null {
  if (limits.perRunUsd <= 0 || limits.perCaseUsd <= 0) return null;
  const remaining = productionBudgetRemaining(c, limits.perCaseUsd, role);
  return remaining < limits.minStartUsd ? null : round(Math.min(limits.perRunUsd, remaining));
}

/**
 * Reserve budget for one run. Refused when the budget is configured to zero, usage accounting is unreconciled, less than the minimum
 * start amount remains, the run id is already known, or an identical run (same role, parent and label) is still active.
 */
export function reserveRun(c: CaseState, input: ReserveInput, limits: Limits, now: number): ReserveResult {
  const { fixedLimitUsd, roleCapUsd, maxRoleRuns, maxRoleBookings, expectLimitUsd, envelope, ...run } = input;
  if (envelope) {
    const problem = envelopeProblem(c, envelope, limits.perCaseUsd) ?? (fixedLimitUsd !== envelope.requestUsd ? "envelope_request_mismatch" : null);
    if (problem) return { ok: false, reason: problem, remainingUsd: 0 };
  }
  const b = { ...budgetOf(c, limits.perCaseUsd), remainingUsd: productionBudgetRemaining(c, limits.perCaseUsd, run.role) };
  const free = fixedLimitUsd === 0; // deterministic work with no model cost: it must stay possible when paid execution is disabled or exhausted
  if (!free && (limits.perRunUsd <= 0 || limits.perCaseUsd <= 0)) return { ok: false, reason: "budget_zero", remainingUsd: 0 };
  if (c.runs.some((r) => r.runId === run.runId)) return { ok: false, reason: "duplicate_run_id", remainingUsd: b.remainingUsd };
  if (run.productionProposalId && run.productionSha256) {
    const attempts = productionAttempts(c, run.productionProposalId, run.productionSha256);
    const last = attempts.at(-1);
    if (attempts.length >= MAX_PRODUCTION_ATTEMPTS || last?.runId !== run.productionRetryFrom ||
        (last && productionAttemptState(last) !== "not_started")) {
      return { ok: false, reason: "production_attempt_conflict", remainingUsd: b.remainingUsd };
    }
  }
  if (maxRoleRuns !== undefined || maxRoleBookings !== undefined) {
    const booked = c.runs.filter((r) => r.role === run.role);
    if (maxRoleRuns !== undefined && booked.filter(occupiesExecutionSlot).length >= maxRoleRuns) {
      return { ok: false, reason: "request_limit", remainingUsd: b.remainingUsd };
    }
    if (maxRoleBookings !== undefined && booked.length >= maxRoleBookings) {
      return { ok: false, reason: "booking_attempt_limit", remainingUsd: b.remainingUsd };
    }
  }
  if (!free && unknownBlocks(c, run.role, run.label) && !limits.unknownSpendAdmits) return { ok: false, reason: "unreconciled_usage", remainingUsd: b.remainingUsd };
  if (c.runs.some((r) => !r.settled && r.role === run.role && r.label === run.label && (r.parentRunId ?? "") === (run.parentRunId ?? ""))) return { ok: false, reason: "duplicate_active", remainingUsd: b.remainingUsd };
  if (!free && fixedLimitUsd === undefined && b.remainingUsd < limits.minStartUsd) return { ok: false, reason: "budget_exhausted", remainingUsd: b.remainingUsd };
  let limitUsd = free ? 0 : round(Math.min(fixedLimitUsd ?? limits.perRunUsd, b.remainingUsd));
  if (roleCapUsd !== undefined && !free) {
    const used = c.runs.filter((r) => r.role === run.role).reduce((n, r) => n + (r.settled ? (r.spentUsd ?? 0) : r.reservedUsd), 0);
    const left = round(Math.max(0, roleCapUsd - used));
    if (left < (fixedLimitUsd ?? limits.minStartUsd)) return { ok: false, reason: "role_budget_exhausted", remainingUsd: left };
    limitUsd = round(Math.min(limitUsd, left));
  }
  if (!free && fixedLimitUsd !== undefined && b.remainingUsd < fixedLimitUsd) return { ok: false, reason: "budget_exhausted", remainingUsd: b.remainingUsd };
  if (expectLimitUsd !== undefined && Math.abs(expectLimitUsd - limitUsd) > 1e-9) return { ok: false, reason: "reservation_changed", remainingUsd: b.remainingUsd };
  if (envelope && !c.envelope) c.envelope = { model: envelope.model, capUsd: envelope.capUsd, requestUsd: envelope.requestUsd, boundAt: now };
  c.runs.push({ ...run, startedAt: now, reservedUsd: limitUsd, spentUsd: null, settled: false, unreconciled: false });
  return { ok: true, limitUsd };
}

/**
 * Return a reservation at zero cost. ONLY for a CONFIRMED failure before any execution was accepted (the run's durable record does not
 * exist, or says refused). Never for an accepted or uncertain run: those keep their reservation until settled or reconciled.
 */
export function releaseRun(c: CaseState, runId: string): "released" | "unknown_run" | "already_settled" | "refused_uncertain" {
  const r = c.runs.find((x) => x.runId === runId);
  if (!r) return "unknown_run";
  if (r.settled) return "already_settled";
  if (r.uncertain) return "refused_uncertain";
  r.settled = true; r.spentUsd = 0; r.outcome = "not_started";
  return "released";
}

/** The start response was lost or the run state cannot be read: keep the reservation, flag it, block further paid starts. */
export function markUncertain(c: CaseState, runId: string, note: string): boolean {
  const r = c.runs.find((x) => x.runId === runId);
  if (!r || r.settled) return false;
  r.uncertain = true; r.note = note.slice(0, 200);
  return true;
}

export interface Settle { costUsd: number | null; started: boolean; outcome: string; note?: string; uncertain?: boolean }
export type SettleResult = { applied: "first" | "raised" | "noop" | "unknown_run" };

/**
 * Settle a run. Failed, aborted and lost runs count. Unreadable usage on a started run, or an uncertain execution, counts the WHOLE
 * reservation and flags the run unreconciled. Idempotent: the first settlement wins; a later report can only RAISE the recorded spend
 * (never lower it, never settle twice); lowering needs an operator reconciliation.
 */
export function settleRun(c: CaseState, runId: string, s: Settle): SettleResult {
  const r = c.runs.find((x) => x.runId === runId);
  if (!r) return { applied: "unknown_run" };
  if (r.settled) {
    if (s.costUsd !== null && r.spentUsd !== null && s.costUsd > r.spentUsd && !r.reconciliations?.length) {
      r.spentUsd = round(s.costUsd); r.note = `${r.note ? r.note + "; " : ""}raised by a late usage report`.slice(0, 200);
      return { applied: "raised" };
    }
    return { applied: "noop" };
  }
  r.settled = true; r.outcome = s.outcome; if (s.note) r.note = s.note;
  const unknown = s.started && (s.costUsd === null || s.uncertain === true);
  if (unknown) { r.spentUsd = round(Math.max(r.reservedUsd, s.costUsd ?? 0)); r.unreconciled = true; r.uncertain = true; }
  else { r.spentUsd = round(s.costUsd ?? 0); r.uncertain = false; }
  return { applied: "first" };
}

export interface ReconcileInput { runId: string; costUsd: number; reason: string; evidence: string; runActive: boolean;
  /** PF-06: set only by ProjectAgent.reconcileRequest, which settles a Think entry in its case AND experiment ledgers together. */
  paired?: boolean }
export type ReconcileResult = { ok: true; applied: boolean; record: Reconciliation | null } | { ok: false; reason: string };

/**
 * Operator-only. Replaces an UNKNOWN spend with a known amount, with a mandatory reason and evidence, recording the previous and
 * resulting state. Refused when the run may still be active, is an imported baseline, or has nothing unresolved. Idempotent for the
 * same amount; a different amount for an already reconciled run is refused.
 */
export function reconcileRun(c: CaseState, a: ReconcileInput, now: number): ReconcileResult {
  const r = c.runs.find((x) => x.runId === a.runId);
  if (!r) return { ok: false, reason: "unknown_run" };
  const reason = a.reason?.trim() ?? "", evidence = a.evidence?.trim() ?? "";
  if (reason.length < 10 || evidence.length < 10) return { ok: false, reason: "reason_and_evidence_required" };
  if (!Number.isFinite(a.costUsd) || a.costUsd < 0 || a.costUsd > 1000) return { ok: false, reason: "invalid_cost" };
  if (r.outcome === "imported") return { ok: false, reason: "imported_baseline" };
  // PF-06: a Think entry is coupled to its request record and its experiment-envelope entry; reconciling one ledger alone would split them.
  if ((r.role === "think" || a.runId.startsWith("think-")) && !a.paired) return { ok: false, reason: "think_entry_requires_paired_reconciliation" };
  const done = r.reconciliations?.[r.reconciliations.length - 1];
  if (done && !r.uncertain && !r.unreconciled) return Math.abs(done.costUsd - a.costUsd) < 1e-9 ? { ok: true, applied: false, record: done } : { ok: false, reason: "already_reconciled" };
  // Unresolved: a settled run with unknown spend, OR any still-unsettled run (uncertain start, or a terminal run whose settlement was never delivered
  // because the ledger was unreachable for the whole retry window). The route proves the run is not active before this is reached.
  const unresolved = (r.settled && r.unreconciled) || !r.settled;
  if (!unresolved) return { ok: false, reason: "nothing_to_reconcile" };
  if (a.runActive) return { ok: false, reason: "run_may_be_active" };
  const rec: Reconciliation = {
    at: now, by: "operator", reason, evidence, costUsd: round(a.costUsd),
    previous: { spentUsd: r.spentUsd, reservedUsd: r.reservedUsd, settled: r.settled, unreconciled: r.unreconciled, uncertain: !!r.uncertain, ...(r.outcome ? { outcome: r.outcome } : {}) },
    next: { spentUsd: round(a.costUsd), settled: true, unreconciled: false, uncertain: false }
  };
  r.spentUsd = round(a.costUsd); r.settled = true; r.unreconciled = false; r.uncertain = false;
  r.reconciliations = [...(r.reconciliations ?? []), rec];
  return { ok: true, applied: true, record: rec };
}
