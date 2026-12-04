// Server-side gate for the Think Project Agent (pure; tested under Node). Think is billed (Workers AI), so it is a separate switch from Claude
// paid execution and refuses to coexist with it: enabling Think can never enable, or run alongside, paid Claude Code execution.
import { parseBudget } from "./budget-config.ts";
import { hasThinkPrice, thinkRoute } from "./pricing.ts";
import { thinkCoexistenceRefusal } from "./execution-policy.ts";

export interface ThinkGateEnv {
  MIRA_THINK_ENABLED?: string; MIRA_PAID_EXECUTION?: string; MIRA_RUNTIME?: string; MIRA_EXECUTION_POLICY?: string;
  MIRA_THINK_EXPERIMENT_ID?: string; MIRA_THINK_EXPERIMENT_CAP_USD?: string;
  AI?: unknown;
  AI_GATEWAY_ID?: string; MIRA_THINK_BYOK_ALIAS?: string;
}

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
    // The key lives in the gateway. The outbound boundary requires both the intended alias and the no-wholesale header.
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(env.AI_GATEWAY_ID ?? "")) return "the AI Gateway id (AI_GATEWAY_ID) is not configured for the OpenAI route";
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(env.MIRA_THINK_BYOK_ALIAS ?? "")) return "the OpenAI BYOK alias (MIRA_THINK_BYOK_ALIAS) is not configured: no alias, no OpenAI call";
  }
  if (!/^case-[0-9a-f-]{36}$/.test(agentName)) return "Think works on one case: the agent name must be a case id";
  return null;
}
