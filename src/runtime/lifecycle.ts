// Pure run-lifecycle decisions (no Cloudflare imports, so they run under plain Node for regression tests).
// DocumentAgent calls these at every end path; the unit tests in scripts/test-unit.mjs call the very same functions.
import { guardDecision } from "./pricing.ts";

/**
 * How a run ended. This is the ONE explicit terminal marker: a run is terminal exactly when it has an outcome.
 *  succeeded    execution answered ("done"), no abort, deliverables collected and verified in R2.
 *  partial      execution answered but collection was incomplete (some verified deliverables may exist).
 *  aborted      owner abort, or the spend guard stopped it. Artifacts, if any, are partial.
 *  deadline     the wall-clock limit stopped it. Artifacts, if any, are partial.
 *  failed       execution failed, or failed during staging.
 *  lost         the container was lost or gone before collection: the real execution state is UNKNOWN.
 *  not_started  the run never reached execution.
 *  refused      refused before anything was submitted.
 */
export type RunOutcome = "succeeded" | "partial" | "aborted" | "deadline" | "failed" | "lost" | "not_started" | "refused";

export interface TerminalShape {
  status: string;
  outcome?: RunOutcome;
  timings: { collectedAt?: number };
  collectError?: string;
  stageError?: string;
}

/** Terminal = has an outcome. The legacy rules cover records written before the outcome field existed. */
export function isTerminal(r: TerminalShape): boolean {
  if (r.outcome) return true;
  if (r.timings.collectedAt || ["collected", "failed", "refused"].includes(r.status)) return true;
  return r.status === "settled" && !!(r.collectError || r.stageError); // legacy "container lost" / "not started" records
}


/** The outcome of a run record, deriving it for records written before the explicit field existed (those said "collected" for any collected run). */
export function outcomeOf(r: TerminalShape & { artifactsAvailable?: boolean; execution?: { status?: string }; guard?: { abortReason?: string } }): RunOutcome | undefined {
  if (r.outcome) return r.outcome;
  // Legacy "collected" meant "something was collected" (the finding-4 defect): it counts as succeeded only when the execution itself
  // answered and nothing aborted it. Otherwise it is partial.
  if (r.status === "collected") return r.execution?.status === "done" && !r.guard?.abortReason ? "succeeded" : "partial";
  if (r.status === "failed") return "failed";
  if (r.status === "refused") return "refused";
  if (r.status === "settled" && r.timings.collectedAt) return "partial";
  if (r.status === "settled" && (r.collectError || r.stageError)) return "lost";
  return undefined;
}

/** Only a succeeded run's artifacts feed the normal Judge / Revision workflows. */
export const artifactsUsable = (o: RunOutcome | undefined) => o === "succeeded";

export interface ClassifyInput {
  exec: "done" | "unanswered" | "pending";
  reason?: string;
  /** Why the server-side guard aborted the run (budget_limit_reached, usage_unavailable, deadline_exceeded), if it did. */
  guardAbort?: string;
  /** The owner or operator requested an abort. */
  ownerAbort?: boolean;
  staged: boolean;
  containerUp: boolean;
  deliverables: number;
  allVerified: boolean;
  collectError?: string;
}

export function classifyOutcome(i: ClassifyInput): RunOutcome {
  if (!i.containerUp) return "lost";
  if (!i.staged) return "not_started";
  if (i.guardAbort === "deadline_exceeded") return "deadline";
  if (i.guardAbort) return "aborted";
  if (i.ownerAbort || i.reason === "aborted") return "aborted";
  if (i.reason === "container_lost") return "lost";
  if (i.exec !== "done") return "failed";
  if (i.collectError || i.deliverables === 0 || !i.allVerified) return i.deliverables > 0 ? "partial" : "failed";
  return "succeeded";
}

export interface SettlementInput {
  runtime: "echo" | "claude";
  /** harness.submit() was reached: a model process may have run. */
  submitted: boolean;
  /** Positive evidence that no model process ran (container never started). */
  neverRan: boolean;
  /** Estimated cost from readable usage, null when unreadable. */
  measuredUsd: number | null;
  outcome: RunOutcome;
}

export interface Settlement {
  costUsd: number | null;
  started: boolean;
  /** True when the real spend is unknown (lost execution or unreadable usage): the ledger keeps it flagged until an operator reconciles. */
  uncertain: boolean;
}

/** What to report to the case ledger. Unknown spend is never reported as zero. */
export function settlementFor(i: SettlementInput): Settlement {
  if (i.runtime === "echo") return { costUsd: 0, started: false, uncertain: false };
  if (!i.submitted || i.neverRan) return { costUsd: 0, started: false, uncertain: false };
  return { costUsd: i.measuredUsd, started: true, uncertain: i.measuredUsd === null || i.outcome === "lost" };
}

export interface GuardInput {
  now: number;
  terminal: boolean;
  /** A ledger settlement is still waiting to be delivered. */
  ledgerPending: boolean;
  status: string;
  runtime: "echo" | "claude";
  limitUsd?: number;
  stagedAt?: number;
  costUsd: number | null;
  tickMs: number;
  graceMs: number;
  deadlineMs: number;
  forceGraceMs: number;
  abortReason?: string;
  abortRequestedAt?: number;
  forcedStopAt?: number;
}

export interface GuardPlan {
  /** Re-enter staging / collection (single-flight). */
  redrive: boolean;
  abort?: "budget_limit_reached" | "usage_unavailable" | "deadline_exceeded";
  /** The abort was requested long ago and the run is still not terminal: stop the container. */
  forceStop: boolean;
  retryLedger: boolean;
  /** Next due time; undefined ends the guard job. */
  next: number | undefined;
}

/**
 * One guard pass as a pure decision. The job ends only when the run is terminal AND its accounting has been delivered, so a
 * terminal run can never leave the guard re-arming, and a failed ledger delivery is retried instead of forgotten.
 */
export function guardPlan(i: GuardInput): GuardPlan {
  if (i.terminal) return { redrive: false, forceStop: false, retryLedger: i.ledgerPending, next: i.ledgerPending ? i.now + i.tickMs : undefined };
  const plan: GuardPlan = { redrive: true, forceStop: false, retryLedger: false, next: i.now + i.tickMs };
  if (i.runtime !== "claude" || i.status !== "running" || !i.stagedAt) return plan;
  if (!i.abortReason) {
    if (i.deadlineMs > 0 && i.now - i.stagedAt > i.deadlineMs) plan.abort = "deadline_exceeded";
    else if (i.limitUsd) {
      const d = guardDecision(i.costUsd, i.limitUsd, i.now - i.stagedAt, i.graceMs);
      if (d) plan.abort = d;
    }
  } else if (i.abortRequestedAt && !i.forcedStopAt && i.now - i.abortRequestedAt > i.forceGraceMs) {
    plan.forceStop = true; // cancellation is a request, not a guarantee: escalate once
  }
  return plan;
}

/**
 * What to do with a case-ledger reservation when a Studio start request threw. Only a CONFIRMED failure before any execution was accepted
 * (no durable run record, or a record that says refused) returns the reservation. A recorded run keeps it (the run settles itself); an
 * unreadable run keeps it AND is flagged uncertain.
 */
export function startFailureAction(p: { reachable: boolean; rec: { status: string } | null }): "release" | "keep_accepted" | "keep_uncertain" {
  if (!p.reachable) return "keep_uncertain";
  if (!p.rec || p.rec.status === "refused") return "release";
  return "keep_accepted";
}

/**
 * Paid execution is always accounted: it needs a case budget reservation (Studio runs). An administrative token is not a budget bypass.
 * Returns the refusal reason, or null when the start may proceed.
 */
export function paidStartRefusal(runtime: "echo" | "claude", studio: { limitUsd: number } | undefined): string | null {
  if (runtime !== "claude") return null;
  if (studio && studio.limitUsd > 0) return null;
  return "paid execution requires a case budget reservation: use the Studio (administrative routes are not accounted)";
}
