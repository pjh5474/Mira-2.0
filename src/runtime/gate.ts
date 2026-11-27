import { gatewayConfigured } from "./gateway";
/** Enforceable controls (server-side), as opposed to advisory budgets. */
export type GateResult = { ok: true; runtime: "echo" | "claude" } | { ok: false; reason: string };

export function checkGate(env: Env): GateResult {
  const runtime = env.MIRA_RUNTIME === "claude" ? "claude" : "echo";
  if (runtime === "echo") return { ok: true, runtime };
  if (env.MIRA_PAID_EXECUTION !== "true") {
    return { ok: false, reason: "paid execution is disabled (MIRA_PAID_EXECUTION != true)" };
  }
  // Credentials: AI Gateway BYOK (preferred; no provider key in the Worker) or, only if no gateway is configured, a direct key.
  if (!gatewayConfigured(env) && !env.ANTHROPIC_API_KEY) return { ok: false, reason: "no model credentials: configure AI Gateway (CLOUDFLARE_ACCOUNT_ID, AI_GATEWAY_ID, AI_GATEWAY_TOKEN)" };
  return { ok: true, runtime };
}
