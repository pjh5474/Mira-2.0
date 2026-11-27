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
    const model = opts.model ?? THINK_MODEL;
    if (!THINK_MODELS.includes(model)) throw new Error(`think mode --model must be one of: ${THINK_MODELS.join(", ")}`);
    const luna = model === LUNA_MODEL;
    if (luna && !/^[A-Za-z0-9._-]{1,64}$/.test(opts.byokAlias ?? "")) throw new Error("the Luna model needs --byok-alias <name of the OpenAI key alias stored in the AI Gateway> (a name, never a key)");
    if (!luna && opts.byokAlias) throw new Error("--byok-alias applies only to the openai/gpt-6-luna model");
    if (!EXPERIMENT_ID.test(experimentId ?? "")) throw new Error("think mode needs --experiment <id> (a-z, 0-9, '-', up to 30 characters)");
    if (!(Number(capUsd) > 0) || Number(capUsd) > 5) throw new Error("think mode needs --cap-usd greater than 0 and at most 5 (the experiment-wide cap)");
    return { MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_THINK_ENABLED: "true", MIRA_THINK_EXPERIMENT_ID: experimentId, MIRA_THINK_EXPERIMENT_CAP_USD: String(Number(capUsd)), MIRA_THINK_MODEL: model, ...(luna ? { MIRA_THINK_BYOK_ALIAS: opts.byokAlias } : {}) };
  }
  throw new Error(`unknown mode ${mode}`);
}

export const THINK_MODEL = "@cf/openai/gpt-oss-120b";
export const LUNA_MODEL = "openai/gpt-6-luna";
export const THINK_MODELS = [THINK_MODEL, LUNA_MODEL];
const ROUTE = { [THINK_MODEL]: "workers-ai", [LUNA_MODEL]: "openai-responses" };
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
    const wantModel = expect.model ?? THINK_MODEL;
    if (s.thinkModel !== wantModel) out.push(`Think model is ${s.thinkModel}, expected ${wantModel}`);
    // Only reported when the status carries it (versions before the Responses route do not): then it must match the model, and the OpenAI route needs its gateway id and alias.
    if (s.thinkRoute !== undefined && s.thinkRoute !== ROUTE[wantModel]) out.push(`Think route is ${s.thinkRoute}, expected ${ROUTE[wantModel]}`);
    if (wantModel === LUNA_MODEL && s.thinkOpenAiRouteConfigured !== true) out.push("the OpenAI route is not configured on the deployment (AI Gateway id and BYOK alias)");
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
