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

export const THINK_MODEL = "@cf/openai/gpt-oss-120b";
export const THINK_PROFILE = { maxSteps: 5, maxOutputTokens: 768, reasoningEffort: "low", maxRetries: 0 };
export const THINK_TOOLS = ["listCaseFiles", "startUtility", "activate_skill"];

/**
 * What the deployed /api/studio/status must say after deploying a mode. Returns a list of violations (empty = the deployment is as intended).
 * `expect` (optional) adds exact assertions: { version } = the version id the deploy reported (a same-mode redeploy cannot pass on the OLD version),
 * and for think { experimentId, capUsd, model } = the declared experiment, cap and model; the effective profile is always compared.
 */
export function violations(mode, s, expect = {}) {
  const want = { echo: { runtime: "echo", paid: false, think: false }, think: { runtime: "echo", paid: false, think: true }, live: { runtime: "claude", paid: true, think: false } }[mode];
  const out = [];
  if (s.runtime !== want.runtime) out.push(`runtime is ${s.runtime}, expected ${want.runtime}`);
  if (Boolean(s.paidExecution) !== want.paid) out.push(`paid Claude execution is ${s.paidExecution}, expected ${want.paid}`);
  if (Boolean(s.thinkEnabled) !== want.think) out.push(`Think is ${s.thinkEnabled}, expected ${want.think}`);
  if (mode === "think" && (s.runtime !== "echo" || s.paidExecution)) out.push("Think mode must never coexist with Claude paid execution");
  if (expect.version !== undefined && s.version !== expect.version) out.push(`served version is ${s.version ?? "unknown"}, expected the version just deployed (${expect.version})`);
  if (mode === "think") {
    if (expect.experimentId !== undefined && s.thinkExperiment?.id !== expect.experimentId) out.push(`experiment is ${s.thinkExperiment?.id ?? "none"}, expected ${expect.experimentId}`);
    if (expect.capUsd !== undefined && Number(s.thinkExperiment?.capUsd) !== Number(expect.capUsd)) out.push(`experiment cap is ${s.thinkExperiment?.capUsd}, expected ${expect.capUsd}`);
    if (s.thinkModel !== (expect.model ?? THINK_MODEL)) out.push(`Think model is ${s.thinkModel}, expected ${expect.model ?? THINK_MODEL}`);
    const p = s.thinkProfile;
    if (!p) out.push("status does not report the Think profile (old version?)");
    else {
      for (const k of Object.keys(THINK_PROFILE)) if (p[k] !== THINK_PROFILE[k]) out.push(`Think profile ${k} is ${p[k]}, expected ${THINK_PROFILE[k]}`);
      if (JSON.stringify([...(p.activeTools ?? [])].sort()) !== JSON.stringify([...THINK_TOOLS].sort())) out.push(`Think tools are ${JSON.stringify(p.activeTools)}, expected ${JSON.stringify(THINK_TOOLS)}`);
      if (p.approvalExecution !== false) out.push("Think approval execution must be disabled in the routing-only experiment");
    }
  }
  return out;
}

/** Accounting rows in a ledger view (any role; case or experiment envelope). `active` = unsettled: a mode switch must wait for them. `unreconciled` = settled with unknown spend: reported, not blocking. */
export function openRuns(ledgerView, label) {
  const runs = ledgerView?.runs ?? [];
  const tag = (r) => `${label} / ${r.role} ${String(r.runId).slice(-8)}`;
  return { active: runs.filter((r) => !r.settled).map(tag), unreconciled: runs.filter((r) => r.settled && (r.uncertain || r.unreconciled)).map(tag) };
}
