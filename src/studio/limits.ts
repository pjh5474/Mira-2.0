// Budget limits from deployment variables (shared by the Studio API and the Think Project Agent).
import { parseBudget } from "../runtime/budget-config";
import type { Limits } from "./ledger-core";

/**
 * Owner, 2026-12-11: on company-test (the TEST deployment) a conversation has no cumulative ceiling: no shared Writer/Judge/Revision case
 * budget and no Think request count. Each run keeps its own reservation, deadline and turn limits; usage is still accounted per run, and the
 * environment-level Think envelope (experiment or pilot cap) still applies. Every other environment keeps its case budget and counts.
 */
export const conversationLimitsRemoved = (env: Env) => env.MIRA_ENV === "company-test" && env.MIRA_ENV_INDICATOR === "TEST";

/**
 * Owner, 2026-12-11 (supersedes strict blocking): on company-test, unknown spend is recorded as unknown and reported, but does not block
 * later paid work; reconciliation is optional. Caps, per-run reservations and duplicate-dispatch checks still apply. Elsewhere it blocks.
 */
export const unknownSpendAdmits = (env: Env) => conversationLimitsRemoved(env);

export function limitsOf(env: Env): Limits & { perRunUsd: number } {
  // An explicit 0 means "no spending" (never a fallback to the default); an invalid value fails closed to 0.
  return { perRunUsd: parseBudget(env.MIRA_BUDGET_RUN_USD, 1), perCaseUsd: conversationLimitsRemoved(env) ? Number.POSITIVE_INFINITY : parseBudget(env.MIRA_BUDGET_TASK_USD, 2),
    minStartUsd: parseBudget(env.MIRA_BUDGET_MIN_START_USD, 0.25), unknownSpendAdmits: unknownSpendAdmits(env) };
}
