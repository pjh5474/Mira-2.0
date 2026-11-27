// Budget limits from deployment variables (shared by the Studio API and the Think Project Agent).
import { parseBudget } from "../runtime/budget-config";
import type { Limits } from "./ledger-core";

export function limitsOf(env: Env): Limits & { perRunUsd: number } {
  // An explicit 0 means "no spending" (never a fallback to the default); an invalid value fails closed to 0.
  return { perRunUsd: parseBudget(env.MIRA_BUDGET_RUN_USD, 1), perCaseUsd: parseBudget(env.MIRA_BUDGET_TASK_USD, 2), minStartUsd: parseBudget(env.MIRA_BUDGET_MIN_START_USD, 0.25) };
}
