/** Enforceable controls (server-side), as opposed to advisory budgets. */
export type GateResult = { ok: true; runtime: "echo" | "claude" } | { ok: false; reason: string };

export function checkGate(env: Env): GateResult {
  const runtime = env.MIRA_RUNTIME === "claude" ? "claude" : "echo";
  if (runtime === "echo") return { ok: true, runtime };
  if (env.MIRA_PAID_EXECUTION !== "true") {
    return { ok: false, reason: "paid execution is disabled (MIRA_PAID_EXECUTION != true)" };
  }
  if (!env.ANTHROPIC_API_KEY) return { ok: false, reason: "ANTHROPIC_API_KEY is not set" };
  return { ok: true, runtime };
}
