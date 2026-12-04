// Per-role execution policy (Product Foundation slice 1; ADR-52 §2 follow-up). Pure, tested under Node.
//
// "legacy" (default, MIRA_EXECUTION_POLICY unset): the development-time mutual exclusion stays exactly as before: Think never runs while
// Claude paid execution is enabled, and Think-proposed document production runs only in separately authorized Claude mode with Think off.
//
// "per-role" (MIRA_EXECUTION_POLICY=per-role): Think and the Writer are separate roles with their own switches, limits, approvals and
// accounting. Think runs under its own switch and experiment envelope regardless of the Writer's runtime. The Writer runs either simulated
// (echo runtime, no model, no cost) or paid (claude runtime with MIRA_PAID_EXECUTION=true). A paid Writer start still needs the human paid
// confirmation of the start route, bound to the exact proposal digest; nothing Think does can supply it (Think tools only save proposals).
export interface ExecutionPolicyEnv { MIRA_EXECUTION_POLICY?: string; MIRA_RUNTIME?: string; MIRA_PAID_EXECUTION?: string; MIRA_THINK_ENABLED?: string }

export type ExecutionPolicy = "legacy" | "per-role";
export const executionPolicy = (env: ExecutionPolicyEnv): ExecutionPolicy => (env.MIRA_EXECUTION_POLICY === "per-role" ? "per-role" : "legacy");

/** Why Think may not coexist with the current Writer configuration, or null. Only the coexistence rule; Think's own checks are separate. */
export function thinkCoexistenceRefusal(env: ExecutionPolicyEnv): string | null {
  if (executionPolicy(env) === "per-role") return null;
  return env.MIRA_PAID_EXECUTION === "true" || env.MIRA_RUNTIME === "claude"
    ? "Think does not run while Claude paid execution is enabled (keep the runtime in echo mode)" : null;
}

/** Why a Think-proposed document production cannot start now, or null. Paid confirmation and budgets are checked by the start route. */
export function productionStartRefusal(env: ExecutionPolicyEnv): string | null {
  if (executionPolicy(env) === "per-role") {
    if (env.MIRA_RUNTIME === "claude" && env.MIRA_PAID_EXECUTION !== "true") return "Paid Writer execution is disabled (MIRA_PAID_EXECUTION != true)";
    return null; // echo: simulated Writer, no model and no cost; claude: paid, with the human confirmation of the start route
  }
  return env.MIRA_RUNTIME !== "claude" || env.MIRA_PAID_EXECUTION !== "true" || env.MIRA_THINK_ENABLED === "true"
    ? "Document production requires separately authorized Claude mode" : null;
}

/**
 * PF-11: the Product isolation level of this code. 1: slice 1 as first implemented (c6d22d4..f4d29b8; independent review FAIL). 2: the
 * PF-01..PF-11 corrections (tenant-aware operator guards that fail closed, raw-key boundary, durable revocation, audited draft export).
 * Once Product data exists in an environment, never deploy or roll back to code reporting a lower level than the floor in
 * docs/deployment-checklist.md (PRODUCT_ROLLBACK_FLOOR in scripts/lib/mode-vars.mjs).
 */
export const PRODUCT_ISOLATION_LEVEL = 2;

/** The running Worker version (version metadata binding), or nulls when the binding is absent (local tests, unconfigured environments). */
export function workerVersion(env: object): { id: string | null; tag: string | null } {
  const meta = (env as { CF_VERSION_METADATA?: { id?: string; tag?: string } }).CF_VERSION_METADATA;
  return { id: meta?.id ?? null, tag: meta?.tag || null };
}
