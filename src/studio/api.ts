// Studio API: reachable only with the Studio token (see auth.ts). Server-side authorization, no options that change runtime
// configuration, the paid gate or budgets: the browser can only read status and drive cases through the routes below.
import { gatewayConfigured } from "../runtime/gateway";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

export const studioConfig = (env: Env) => ({
  runtime: env.MIRA_RUNTIME === "claude" ? ("claude" as const) : ("echo" as const),
  paidExecution: env.MIRA_PAID_EXECUTION === "true" && env.MIRA_RUNTIME === "claude",
  writerModel: env.MIRA_MODEL || "claude-sonnet-5-5",
  judgeModel: env.MIRA_JUDGE_MODEL || env.MIRA_MODEL || "claude-sonnet-5-5",
  judgeEnabled: env.MIRA_JUDGE_ENABLED !== "false",
  maxTurns: Number(env.MIRA_MAX_TURNS) || 60,
  toolProfile: env.MIRA_TOOL_PROFILE === "lean" ? "lean" : "full",
  snapshotSeeding: env.MIRA_SEED_SETUP === "true",
  budget: {
    perRunUsd: Number(env.MIRA_BUDGET_RUN_USD) || 1,
    perCaseUsd: Number(env.MIRA_BUDGET_TASK_USD) || 2,
    minStartUsd: Number(env.MIRA_BUDGET_MIN_START_USD) || 0.25
  },
  modelCredentialsConfigured: gatewayConfigured(env) || !!env.ANTHROPIC_API_KEY // a boolean only, never a value
});

export async function handleStudio(req: Request, env: Env, url: URL): Promise<Response> {
  const parts = url.pathname.split("/").filter(Boolean); // ["api","studio",...]
  const route = parts[2];
  if (req.method === "GET" && route === "status" && parts.length === 3) return json(studioConfig(env));
  return json({ error: "not found" }, 404);
}
