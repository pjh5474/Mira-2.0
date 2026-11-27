// The variable sets each owner-operated mode deploys, and the invariants the deployed status must satisfy afterwards. Pure; unit-tested.
// Every mode names ALL THREE safety variables explicitly: nothing relies on a default surviving a previous deploy.
//   echo   runtime echo,   paid Claude OFF, Think OFF   (the safe configuration)
//   think  runtime echo,   paid Claude OFF, Think ON    (inside a declared experiment envelope; Claude Code can never start)
//   live   runtime claude, paid Claude ON,  Think OFF   (a Claude experiment never enables Think)

export const EXPERIMENT_ID = /^[a-z0-9-]{1,30}$/;

export function modeVars(mode, opts = {}) {
  if (mode === "echo") return { MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_THINK_ENABLED: "false" };
  if (mode === "live") return { MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true", MIRA_THINK_ENABLED: "false", MIRA_MAX_TURNS: "30", MIRA_TOOL_PROFILE: "lean" };
  if (mode === "think") {
    const { experimentId, capUsd } = opts;
    if (!EXPERIMENT_ID.test(experimentId ?? "")) throw new Error("think mode needs --experiment <id> (a-z, 0-9, '-', up to 30 characters)");
    if (!(Number(capUsd) > 0) || Number(capUsd) > 5) throw new Error("think mode needs --cap-usd greater than 0 and at most 5 (the experiment-wide cap)");
    return { MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_THINK_ENABLED: "true", MIRA_THINK_EXPERIMENT_ID: experimentId, MIRA_THINK_EXPERIMENT_CAP_USD: String(Number(capUsd)) };
  }
  throw new Error(`unknown mode ${mode}`);
}

/** What the deployed /api/studio/status must say after deploying a mode. Returns a list of violations (empty = the deployment is as intended). */
export function violations(mode, s) {
  const want = { echo: { runtime: "echo", paid: false, think: false }, think: { runtime: "echo", paid: false, think: true }, live: { runtime: "claude", paid: true, think: false } }[mode];
  const out = [];
  if (s.runtime !== want.runtime) out.push(`runtime is ${s.runtime}, expected ${want.runtime}`);
  if (Boolean(s.paidExecution) !== want.paid) out.push(`paid Claude execution is ${s.paidExecution}, expected ${want.paid}`);
  if (Boolean(s.thinkEnabled) !== want.think) out.push(`Think is ${s.thinkEnabled}, expected ${want.think}`);
  if (mode === "think" && (s.runtime !== "echo" || s.paidExecution)) out.push("Think mode must never coexist with Claude paid execution");
  return out;
}
