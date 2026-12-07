// Server-side gate for the Think Project Agent (pure; tested under Node). Think is billed (Workers AI), so it is a separate switch from Claude
// paid execution and refuses to coexist with it: enabling Think can never enable, or run alongside, paid Claude Code execution.
import { parseBudget } from "./budget-config.ts";
import { hasThinkPrice, thinkRoute } from "./pricing.ts";
import { thinkCoexistenceRefusal } from "./execution-policy.ts";

export interface ThinkGateEnv {
  MIRA_THINK_ENABLED?: string; MIRA_PAID_EXECUTION?: string; MIRA_RUNTIME?: string; MIRA_EXECUTION_POLICY?: string;
  MIRA_THINK_EXPERIMENT_ID?: string; MIRA_THINK_EXPERIMENT_CAP_USD?: string;
  AI?: unknown;
  AI_GATEWAY_ID?: string; MIRA_THINK_BYOK_ALIAS?: string; MIRA_THINK_BILLING?: string;
}

/**
 * How the OpenAI Responses route is paid (2026-12-07). "byok" (the default when unset): the gateway's stored OpenAI key under the configured
 * alias, with Unified Billing fallback forbidden per request (cf-aig-no-wholesale). "unified": Cloudflare Unified Billing credits; the
 * request names no alias and does not forbid fallback, so the gateway serves it with Cloudflare-managed credentials (its "Require provider
 * credentials" setting must be off). Any other value is invalid (null) and refuses Think.
 */
export type ThinkBilling = "byok" | "unified";
export const thinkBilling = (env: { MIRA_THINK_BILLING?: string }): ThinkBilling | null =>
  env.MIRA_THINK_BILLING === undefined || env.MIRA_THINK_BILLING === "" || env.MIRA_THINK_BILLING === "byok" ? "byok"
    : env.MIRA_THINK_BILLING === "unified" ? "unified" : null;

/** Why Think cannot run now, or null. */
export function thinkUnavailableReason(env: ThinkGateEnv, model: string, agentName: string): string | null {
  if (env.MIRA_THINK_ENABLED !== "true") return "Think is disabled (MIRA_THINK_ENABLED != true)";
  const coexistence = thinkCoexistenceRefusal(env); // legacy: mutual exclusion; per-role: separate roles (execution-policy.ts)
  if (coexistence) return coexistence;
  if (!/^[a-z0-9-]{1,30}$/.test(env.MIRA_THINK_EXPERIMENT_ID ?? "")) return "Think needs a declared experiment envelope (MIRA_THINK_EXPERIMENT_ID)";
  if (!(parseBudget(env.MIRA_THINK_EXPERIMENT_CAP_USD, 0) > 0)) return "the experiment cap is zero or invalid (MIRA_THINK_EXPERIMENT_CAP_USD)";
  if (!hasThinkPrice(model)) return `no price known for the Think model ${model}: refused (no unaccounted model)`;
  if (!env.AI) return "the Workers AI binding (AI) is not configured";
  if (thinkRoute(model) === "openai-responses") {
    // BYOK: the key lives in the gateway; the outbound boundary requires both the intended alias and the no-wholesale header.
    // Unified Billing: no alias may be configured (an alias that names no stored key fails instead of using credits).
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(env.AI_GATEWAY_ID ?? "")) return "the AI Gateway id (AI_GATEWAY_ID) is not configured for the OpenAI route";
    const billing = thinkBilling(env);
    if (billing === null) return "MIRA_THINK_BILLING must be byok or unified";
    if (billing === "byok" && !/^[A-Za-z0-9._-]{1,64}$/.test(env.MIRA_THINK_BYOK_ALIAS ?? "")) return "the OpenAI BYOK alias (MIRA_THINK_BYOK_ALIAS) is not configured: no alias, no OpenAI call";
    if (billing === "unified" && env.MIRA_THINK_BYOK_ALIAS) return "Unified Billing is configured together with a BYOK alias (MIRA_THINK_BYOK_ALIAS): ambiguous, refused";
  }
  if (!/^case-[0-9a-f-]{36}$/.test(agentName)) return "Think works on one case: the agent name must be a case id";
  return null;
}
