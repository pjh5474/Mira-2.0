// The variable sets each owner-operated mode deploys, and the invariants the deployed status must satisfy afterwards. Pure; unit-tested.
// Every mode sets the runtime and all execution flags explicitly.
//   echo   runtime echo,   paid Claude OFF, Think OFF   (the safe configuration)
//   think  runtime echo,   paid Claude OFF, Think ON    (inside a declared experiment envelope; Claude Code can never start)
//   live   runtime claude, paid Claude ON,  Think OFF   (a Claude experiment never enables Think)
// Product Foundation presets (PF-11), each explicit and independently inspectable; all set MIRA_EXECUTION_POLICY explicitly:
//   product-echo   = echo + legacy policy: the product UI and API with every model execution disabled (no Think, simulated Writer refused)
//   product-think  Think ON (workspace, original reader, proposal tool) + simulated echo Writer, per-role policy: Think and Reader are billed
//                  inside the Think experiment envelope; the Writer has no model and no cost
//   product-live   Think ON as product-think + PAID Claude Writer, per-role policy: two separately authorized executions with separate budgets
//                  (the Think experiment cap and the Writer per-run/per-case limits, which must be given explicitly)
//   product-pilot  product-live for continuous Product use (2026-12-08, deployment checklist §D): the Think envelope is a monthly pilot envelope
//                  `pilot-YYYY-MM` with the owner's explicit cap (at least the model's experiment reservation, at most PILOT_CAP_MAX_USD). It
//                  may be reused across release deploys (no fresh-id rule) and does not apply the per-conversation request counts to the
//                  envelope; every per-request, per-conversation and per-run limit is unchanged.

export const EXPERIMENT_ID = /^[a-z0-9-]{1,30}$/;
/** PF-11: the lowest Product isolation level (src/runtime/execution-policy.ts PRODUCT_ISOLATION_LEVEL) any deployment may run once Product data exists. */
export const PRODUCT_ROLLBACK_FLOOR = 2;
export const PRODUCT_MODES = ["product-echo", "product-think", "product-live", "product-pilot"];
/** Presets with the paid Claude Writer. */
export const LIVE_MODES = new Set(["product-live", "product-pilot"]);
/** Mirrors PILOT_ENVELOPE / PILOT_CAP_MAX_USD in src/runtime/think-accounting.ts (test:product asserts they are equal). */
export const PILOT_ENVELOPE = /^pilot-\d{4}-(0[1-9]|1[0-2])$/;
export const PILOT_CAP_MAX_USD = 200;
/** Experiment presets need an envelope id that has never been used; a pilot envelope is deliberately reused across release deploys. */
export const freshEnvelopeRequired = (mode) => mode !== "product-echo" && mode !== "product-pilot";
/**
 * F1 (residual): admission of an experiment envelope (product-think, product-live). `open` is the environment's unsettled-run check
 * (mode.mjs activeRuns: every case ledger, the deployed experiment and Product activity). Unreconciled usage anywhere refuses activation, so
 * a replacement experiment id never bypasses unresolved accounting. A NEW experiment (not --continue-experiment) also needs the owner's
 * explicit authorization naming that experiment and its budget: --authorize-experiment <id>@<capUsd>, equal to --experiment and --cap-usd.
 */
export function experimentAdmissionProblems(cmd, vars, argv, open, ctx = {}) {
  if (!freshEnvelopeRequired(cmd)) return [];
  const out = [];
  if (open.unreconciled.length) out.push(`unreconciled usage must be reconciled before an experiment is activated: ${open.unreconciled.join("; ")}`);
  if (!argv.includes("--continue-experiment")) {
    // The authorization names the experiment and its budget; the amount is compared as a number (0.3 and 0.30 are the same budget).
    const k = argv.indexOf("--authorize-experiment"), given = k >= 0 ? argv[k + 1] ?? "" : undefined;
    const at = (given ?? "").lastIndexOf("@"), givenId = at > 0 ? given.slice(0, at) : null, givenCap = at > 0 ? given.slice(at + 1) : "";
    const cap = Number(vars.MIRA_THINK_EXPERIMENT_CAP_USD);
    if (givenId !== vars.MIRA_THINK_EXPERIMENT_ID || !/^\d+(\.\d+)?$/.test(givenCap) || Number(givenCap) !== cap || !Number.isFinite(cap)) {
      out.push(`a new experiment needs the owner's explicit authorization of it and its budget: --authorize-experiment ${vars.MIRA_THINK_EXPERIMENT_ID}@${vars.MIRA_THINK_EXPERIMENT_CAP_USD}${given === undefined ? "" : ` (given ${given || "nothing"})`}`);
    }
    out.push(...predecessorProblems(vars, argv, ctx.status, ctx.predecessor));
  }
  return out;
}

/** The experiment a new one replaces (--predecessor-experiment <id>), "none" for an independent experiment, or undefined when not named. */
export const predecessorArg = (argv) => { const k = argv.indexOf("--predecessor-experiment"); return k >= 0 ? argv[k + 1] ?? "" : undefined; };
/**
 * F1 (residual): a new experiment is activated only from verified Echo, and only with its predecessor named explicitly. Echo clears the
 * deployed experiment id, so the unsettled-run check no longer reads that ledger: the named predecessor's ledger is read here instead and
 * must exist, be well-formed and quiescent (no open run, no unknown or unreconciled spend). "none" declares an independent experiment.
 * `status` is the deployment status before the change; `predecessor` is mode.mjs's ledger view ({ id, exists, runs }) or null.
 */
export function predecessorProblems(vars, argv, status, predecessor) {
  const out = [];
  if (!status || status.runtime !== "echo" || status.paidExecution !== false || status.thinkEnabled !== false || status.thinkExperiment !== null)
    out.push("a new experiment is activated only from verified Echo (restore product-echo first; no experiment may be deployed)");
  const named = predecessorArg(argv);
  if (named === undefined || named === "") return [...out, "name the experiment this one replaces: --predecessor-experiment <id> (or none for an independent experiment)"];
  if (named === "none") return out;
  if (named === vars.MIRA_THINK_EXPERIMENT_ID) return [...out, "the predecessor must be a different experiment"];
  if (!predecessor || predecessor.id !== `experiment-${named}`) return [...out, `the predecessor ledger experiment-${named} was not read`];
  if (!predecessor.exists) return [...out, `the predecessor ledger experiment-${named} does not exist`];
  const runs = predecessor.runs;
  if (!Array.isArray(runs) || !runs.length) return [...out, `the predecessor experiment-${named} records no run; name none for an independent experiment`];
  for (const r of runs) {
    if (!r.settled) out.push(`predecessor ${named}: run ${String(r.runId).slice(-8)} is still open`);
    else if (r.unreconciled || r.uncertain || !Number.isFinite(r.spentUsd)) out.push(`predecessor ${named}: run ${String(r.runId).slice(-8)} has unresolved spend`);
  }
  return out;
}
/** Evaluation-only flags (--specialist, --continue-experiment, --knowledge-search): product-think on company-test only, never Production or company-dev. */
/**
 * The owner-approved Sol $5.00 experiment cap (2026-12-10, kr-sol-1) is evaluation-only: product-think on company-test. Every other target or
 * mode keeps the model's experiment reservation as its only cap. The runtime gate enforces the same rule from the environment it runs in.
 */
export function evaluationCapProblems(t, cmd, vars) {
  const primary = PRIMARY_MODELS[vars?.MIRA_THINK_MODEL];
  if (!primary || PILOT_ENVELOPE.test(vars?.MIRA_THINK_EXPERIMENT_ID ?? "") || Number(vars?.MIRA_THINK_EXPERIMENT_CAP_USD) === primary.experimentUsd) return [];
  return cmd === "product-think" && t.env === "company-test" ? [] : [`an experiment cap other than ${primary.experimentUsd.toFixed(2)} applies only to product-think on --env company-test`];
}
export function evaluationFlagProblems(t, cmd, flags) {
  const used = ["--specialist", "--continue-experiment", "--knowledge-search"].filter((f) => flags.includes(f));
  if (!used.length) return [];
  return cmd === "product-think" && t.env === "company-test" ? [] : [`${used.join(" and ")} ${used.length > 1 ? "apply" : "applies"} only to product-think on --env company-test`];
}

/**
 * kr-sol-1 (owner decision 1, 2026-12-10): the evaluation-only hybrid knowledge search. The input is the readiness checker's output
 * (scripts/knowledge-rag-readiness.mjs): only a ready report with a workerConfig for THIS experiment is accepted. Returns the parsed
 * selection or problems. Nothing here enables search by default: the checked-in wrangler.jsonc has neither the variable nor the binding.
 */
export const KNOWLEDGE_BINDING = "MIRA_KNOWLEDGE_INDEX";
export function knowledgeSearchProblems(report, experimentId) {
  const out = [];
  const w = report?.workerConfig;
  if (report?.ready !== true || report?.settingsVerified !== true || !w) return ["the readiness report is not ready (no workerConfig)"];
  if (!/^[a-z0-9-]{1,64}$/.test(report.namespace ?? "")) out.push("the readiness report names no AI Search namespace");
  if (w.experiment !== experimentId) out.push(`the index selection belongs to experiment ${w.experiment}, not ${experimentId}`);
  if (!/^o-[0-9a-f-]{36}$/.test(w.orgId ?? "") || !/^p-[0-9a-f-]{36}$/.test(w.projectId ?? "") || !/^[a-z0-9-]{1,64}$/.test(w.instance ?? "")) out.push("the index selection is malformed");
  if (!Array.isArray(w.indexedKeys) || !w.indexedKeys.length || w.indexedKeys.length > 24) out.push("the index selection has no bounded key list");
  return out;
}
/** The exact MIRA_KNOWLEDGE_SEARCH value deployed for a selection (field order fixed, so the deployed status can be compared byte for byte). */
export const knowledgeSearchValue = (w) => JSON.stringify({ orgId: w.orgId, projectId: w.projectId, experiment: w.experiment, instance: w.instance, indexedKeys: w.indexedKeys });
/**
 * A derived Wrangler configuration for ONE deploy: the checked-in configuration plus, in the target environment only, the namespace binding
 * and the variable. Written next to wrangler.jsonc (relative paths resolve unchanged) and deleted after the deploy. The variable travels in
 * the file, never on the shell command line, so its JSON cannot be altered by quoting.
 */
export function knowledgeDeployConfig(config, envName, namespace, w) {
  const env = config?.env?.[envName];
  if (!env) throw new Error(`wrangler.jsonc has no env.${envName}`);
  if (env.ai_search_namespaces || env.vars?.MIRA_KNOWLEDGE_SEARCH) throw new Error("the checked-in configuration already declares knowledge search; refusing");
  return { ...config, env: { ...config.env, [envName]: { ...env, ai_search_namespaces: [{ binding: KNOWLEDGE_BINDING, namespace }],
    vars: { ...(env.vars ?? {}), MIRA_KNOWLEDGE_SEARCH: knowledgeSearchValue(w) } } } };
}
/** The deployed effective knowledge search against the expectation: the exact selection when expected, otherwise neither variable nor binding. */
export function knowledgeStatusProblems(s, expected) {
  const k = s?.thinkKnowledgeSearch;
  if (!expected) return k && (k.configured || k.binding || k.effective) ? ["knowledge search is configured or bound, expected off"] : [];
  if (!k) return ["status does not report the effective knowledge search (thinkKnowledgeSearch)"];
  if (k.effective !== true || k.binding !== true || k.valid !== true) return [`knowledge search is not effective (configured ${k.configured}, valid ${k.valid}, binding ${k.binding})`];
  const got = knowledgeSearchValue(k);
  return got === knowledgeSearchValue(expected) ? [] : ["the deployed knowledge search selection differs from the readiness report"];
}

export function modeVars(mode, opts = {}) {
  // The legacy modes leave MIRA_EXECUTION_POLICY unset (legacy) exactly as before; the product presets always name it.
  // PF-11: every product preset disables template (snapshot) seeding explicitly; the deployed status is checked for it after the deploy.
  // The ADR-84 specialist is evaluation-only: product-think may enable it (--specialist, company-test only, checked in mode.mjs); every other
  // product preset names it "false", so restoring product-echo always disables it.
  if (opts.specialist && PRODUCT_MODES.includes(mode) && mode !== "product-think") throw new Error("--specialist applies only to product-think");
  if (mode === "product-echo") return { ...modeVars("echo"), MIRA_EXECUTION_POLICY: "legacy", MIRA_SEED_SETUP: "false", MIRA_THINK_SPECIALIST_ENABLED: "false" };
  if (mode === "product-pilot") {
    if (!PILOT_ENVELOPE.test(opts.experimentId ?? "")) throw new Error("product-pilot needs --experiment pilot-YYYY-MM (the month's pilot envelope)");
    const primary = PRIMARY_MODELS[opts.model ?? LUNA_MODEL];
    if (!primary) throw new Error(`product-pilot needs a primary Think model (${Object.keys(PRIMARY_MODELS).join(", ")})`);
    const cap = Number(opts.capUsd);
    if (!(cap >= primary.experimentUsd && cap <= PILOT_CAP_MAX_USD)) throw new Error(`product-pilot needs --cap-usd from ${primary.experimentUsd.toFixed(2)} (the model's experiment reservation) to ${PILOT_CAP_MAX_USD} (the monthly Think envelope)`);
    const live = modeVars("product-live", { ...opts, capUsd: primary.experimentUsd, pilot: true });
    return { ...live, MIRA_THINK_EXPERIMENT_CAP_USD: String(cap) };
  }
  if (mode === "product-think" || mode === "product-live") {
    // The Think preset of the product workflow: workspace with the original reader and the proposal tool, always together.
    const think = modeVars("think", { ...opts, workspace: true, originals: true, documentProduction: true, timeline: false });
    if (mode === "product-think") {
      const vars = { ...think, MIRA_EXECUTION_POLICY: "per-role", MIRA_SEED_SETUP: "false", MIRA_THINK_SPECIALIST_ENABLED: String(opts.specialist === true) };
      if (opts.writerCaseUsd === undefined) return vars;
      const caseUsd = Number(opts.writerCaseUsd);
      if (!(caseUsd > 0 && caseUsd <= 20)) throw new Error("product-think needs --writer-case-usd > 0 and at most 20 when specified");
      return { ...vars, MIRA_BUDGET_TASK_USD: String(caseUsd) };
    }
    const runUsd = Number(opts.writerRunUsd), caseUsd = Number(opts.writerCaseUsd);
    if (!(runUsd > 0) || !(caseUsd >= runUsd) || caseUsd > 20) throw new Error("product-live needs --writer-run-usd > 0 and --writer-case-usd >= it (at most 20): the Writer's own budget, separate from the Think experiment cap");
    // --writer-max-turns: an owner-authorized turn cap for one experiment (e.g. DOCX quality V2-B: 60); default 30, an integer 1-60 otherwise.
    const turns = opts.writerMaxTurns === undefined ? 30 : Number(opts.writerMaxTurns);
    if (!(Number.isInteger(turns) && turns >= 1 && turns <= 60)) throw new Error("product-live --writer-max-turns must be an integer from 1 to 60");
    return { ...think, MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true", MIRA_EXECUTION_POLICY: "per-role", MIRA_SEED_SETUP: "false", MIRA_THINK_SPECIALIST_ENABLED: "false", MIRA_MAX_TURNS: String(turns), MIRA_TOOL_PROFILE: "lean",
      MIRA_BUDGET_RUN_USD: String(runUsd), MIRA_BUDGET_TASK_USD: String(caseUsd) };
  }
  if (mode === "echo") return { MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_THINK_ENABLED: "false", MIRA_THINK_TIMELINE_ENABLED: "false", MIRA_THINK_WORKSPACE_ENABLED: "false", MIRA_THINK_ORIGINALS_ENABLED: "false", MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "false", MIRA_THINK_WORKSPACE_PROFILE: "standard", MIRA_THINK_SPECIALIST_ENABLED: "false" };
  if (mode === "live") return { MIRA_RUNTIME: "claude", MIRA_PAID_EXECUTION: "true", MIRA_THINK_ENABLED: "false", MIRA_THINK_TIMELINE_ENABLED: "false", MIRA_THINK_WORKSPACE_ENABLED: "false", MIRA_THINK_ORIGINALS_ENABLED: "false", MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: "false", MIRA_THINK_WORKSPACE_PROFILE: "standard", MIRA_MAX_TURNS: "30", MIRA_TOOL_PROFILE: "lean" };
  if (mode === "think") {
    const { experimentId, capUsd } = opts;
    // Luna is the default primary agent for workspace turns; routing-only experiments keep the Workers AI default.
    const model = opts.model ?? (opts.workspace ? LUNA_MODEL : THINK_MODEL);
    if (!THINK_MODELS.includes(model)) throw new Error(`think mode --model must be one of: ${THINK_MODELS.join(", ")}`);
    const luna = model === LUNA_MODEL;
    const responses = ROUTE[model] === "openai-responses";
    const primary = PRIMARY_MODELS[model];
    if (model === SOL_MODEL && !opts.workspace) throw new Error("openai/gpt-6.2-sol is a primary agent model: it requires --workspace");
    if (opts.originals && !opts.workspace) throw new Error("--originals requires --workspace");
    if (opts.documentProduction && !opts.workspace) throw new Error("--document-production requires --workspace");
    if (opts.extendedProfile && !opts.workspace) throw new Error("--extended-profile requires --workspace");
    if (opts.timeline && (!luna || Number(capUsd) !== 0.10)) throw new Error("--timeline requires Luna and an experiment cap of $0.10");
    if (opts.workspace && (opts.timeline || !primary || !EXPERIMENT_CAPS_USD[model].includes(Number(capUsd)))) {
      throw new Error(`--workspace requires a primary model (${Object.keys(PRIMARY_MODELS).join(", ")}), one of its experiment caps (${Object.entries(EXPERIMENT_CAPS_USD).map(([m, caps]) => `${m}: ${caps.map((c) => c.toFixed(2)).join(" or ")}`).join("; ")}) and Timeline disabled`);
    }
    if (opts.unifiedBilling && !responses) throw new Error("--unified-billing applies only to OpenAI Responses models");
    if (opts.unifiedBilling && opts.byokAlias) throw new Error("choose one: --byok-alias <name> (BYOK) or --unified-billing (Cloudflare credits)");
    if (responses && !opts.unifiedBilling && !/^[A-Za-z0-9._-]{1,64}$/.test(opts.byokAlias ?? "")) throw new Error(`the ${model} model needs --unified-billing or --byok-alias <name of the OpenAI key alias stored in the AI Gateway> (a name, never a key)`);
    if (!responses && opts.byokAlias) throw new Error("--byok-alias applies only to OpenAI Responses models");
    if (!EXPERIMENT_ID.test(experimentId ?? "")) throw new Error("think mode needs --experiment <id> (a-z, 0-9, '-', up to 30 characters)");
    if (PILOT_ENVELOPE.test(experimentId) && !opts.pilot) throw new Error("pilot-YYYY-MM is reserved for the product-pilot preset; name the experiment differently");
    if (!(Number(capUsd) > 0) || Number(capUsd) > 5) throw new Error("think mode needs --cap-usd greater than 0 and at most 5 (the experiment-wide cap)");
    return { MIRA_RUNTIME: "echo", MIRA_PAID_EXECUTION: "false", MIRA_THINK_ENABLED: "true", MIRA_THINK_TIMELINE_ENABLED: String(!!opts.timeline), MIRA_THINK_WORKSPACE_ENABLED: String(!!opts.workspace), MIRA_THINK_ORIGINALS_ENABLED: String(!!opts.originals), MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED: String(!!opts.documentProduction), MIRA_THINK_WORKSPACE_PROFILE: opts.extendedProfile ? "extended" : "standard", MIRA_THINK_EXPERIMENT_ID: experimentId, MIRA_THINK_EXPERIMENT_CAP_USD: String(Number(capUsd)), MIRA_THINK_MODEL: model, MIRA_THINK_REQUEST_USD: opts.workspace ? primary.requestUsd.toFixed(2) : opts.timeline ? "0.10" : "0.03", MIRA_BUDGET_THINK_USD: opts.workspace ? primary.caseUsd.toFixed(2) : "0.10", ...(responses ? (opts.unifiedBilling ? { MIRA_THINK_BILLING: "unified" } : { MIRA_THINK_BILLING: "byok", MIRA_THINK_BYOK_ALIAS: opts.byokAlias }) : {}) };
  }
  throw new Error(`unknown mode ${mode}`);
}

export const THINK_MODEL = "@cf/openai/gpt-oss-120b";
export const LUNA_MODEL = "openai/gpt-6-luna";
export const SOL_MODEL = "openai/gpt-6.2-sol";
export const THINK_MODELS = [THINK_MODEL, LUNA_MODEL, SOL_MODEL];
const ROUTE = { [THINK_MODEL]: "workers-ai", [LUNA_MODEL]: "openai-responses", [SOL_MODEL]: "openai-responses" };
/** Mirrors PRIMARY_MODELS in src/runtime/think-accounting.ts (test:think-safety asserts they are equal). */
export const PRIMARY_MODELS = Object.freeze({
  [LUNA_MODEL]: { requestUsd: 0.10, caseUsd: 0.30, experimentUsd: 0.30 },
  [SOL_MODEL]: { requestUsd: 2.00, caseUsd: 4.00, experimentUsd: 4.00 }
});
/** Mirrors src/runtime/think-accounting.ts EXPERIMENT_CAPS_USD: Sol also allows $5.00 (owner-approved 2026-12-10 for kr-sol-1). */
export const EXPERIMENT_CAPS_USD = Object.freeze({ [LUNA_MODEL]: [0.30], [SOL_MODEL]: [4.00, 5.00] });
export const THINK_PROFILE = { maxSteps: 5, maxOutputTokens: 768, reasoningEffort: "low", maxRetries: 0 };
export const THINK_TOOLS = ["listCaseFiles", "startUtility", "activate_skill"];

/**
 * PF-11: the configuration contract of a variable set, checked locally before anything is deployed. Returns a list of problems (empty =
 * consistent). Pure; it checks the combination rules the Worker's gates apply, so an incompatible recipe is caught before a deploy.
 */
export function productConfigIssues(mode, v) {
  const out = [];
  const is = (k, want) => { if (v[k] !== want) out.push(`${k} is ${v[k] ?? "unset"}, expected ${want}`); };
  if (!PRODUCT_MODES.includes(mode)) return [`${mode} is not a product mode`];
  is("MIRA_SEED_SETUP", "false");
  if (mode === "product-think") { if (!["true", "false"].includes(v.MIRA_THINK_SPECIALIST_ENABLED)) out.push(`MIRA_THINK_SPECIALIST_ENABLED is ${v.MIRA_THINK_SPECIALIST_ENABLED ?? "unset"}, expected true or false`); }
  else is("MIRA_THINK_SPECIALIST_ENABLED", "false");
  if (mode === "product-echo") {
    is("MIRA_RUNTIME", "echo"); is("MIRA_PAID_EXECUTION", "false"); is("MIRA_THINK_ENABLED", "false"); is("MIRA_EXECUTION_POLICY", "legacy");
    for (const k of ["MIRA_THINK_WORKSPACE_ENABLED", "MIRA_THINK_ORIGINALS_ENABLED", "MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED", "MIRA_THINK_TIMELINE_ENABLED"]) is(k, "false");
    return out;
  }
  is("MIRA_THINK_ENABLED", "true"); is("MIRA_EXECUTION_POLICY", "per-role");
  // Document production needs the workspace profile (documentProductionEnabled && workspaceProfileReady) and the proposal tool; the
  // product Reader needs originals (originalsEnabled && workspaceProfileReady). Timeline is exclusive with the workspace.
  is("MIRA_THINK_WORKSPACE_ENABLED", "true"); is("MIRA_THINK_ORIGINALS_ENABLED", "true"); is("MIRA_THINK_DOCUMENT_PRODUCTION_ENABLED", "true"); is("MIRA_THINK_TIMELINE_ENABLED", "false");
  if (!EXPERIMENT_ID.test(v.MIRA_THINK_EXPERIMENT_ID ?? "")) out.push("a Think experiment id is required");
  const pilot = mode === "product-pilot";
  if (pilot !== PILOT_ENVELOPE.test(v.MIRA_THINK_EXPERIMENT_ID ?? "")) out.push(pilot ? "product-pilot needs a pilot-YYYY-MM envelope" : "pilot-YYYY-MM envelopes belong to product-pilot only");
  const primary = PRIMARY_MODELS[v.MIRA_THINK_MODEL];
  if (!primary) out.push("the workspace needs a primary Think model");
  else {
    const cap = Number(v.MIRA_THINK_EXPERIMENT_CAP_USD);
    if (pilot ? !(cap >= primary.experimentUsd && cap <= PILOT_CAP_MAX_USD) : !EXPERIMENT_CAPS_USD[v.MIRA_THINK_MODEL].includes(cap)) out.push(pilot ? "the pilot envelope cap is outside its bounds" : "Think experiment cap is not one of the primary model's allowed caps");
    if (Number(v.MIRA_THINK_REQUEST_USD) !== primary.requestUsd || Number(v.MIRA_BUDGET_THINK_USD) !== primary.caseUsd) out.push("Think request or case budget differs from the primary model's");
  }
  if (mode === "product-think") { is("MIRA_RUNTIME", "echo"); is("MIRA_PAID_EXECUTION", "false"); }
  if (LIVE_MODES.has(mode)) {
    is("MIRA_RUNTIME", "claude"); is("MIRA_PAID_EXECUTION", "true");
    if (!(Number(v.MIRA_BUDGET_RUN_USD) > 0) || !(Number(v.MIRA_BUDGET_TASK_USD) >= Number(v.MIRA_BUDGET_RUN_USD))) out.push("the paid Writer needs explicit per-run and per-case budgets");
  }
  return out;
}

/**
 * What the deployed /api/studio/status must say after deploying a mode. Returns a list of violations (empty = the deployment is as intended).
 * `expect` (optional) adds exact assertions: { version } = the version id the deploy reported (a same-mode redeploy cannot pass on the OLD version),
 * and for think { experimentId, capUsd, model } = the declared experiment, cap and model; the effective profile is always compared.
 */
export function violations(mode, s, expect = {}) {
  if (!s || typeof s !== "object") return ["deployment status is unavailable"];
  if (PRODUCT_MODES.includes(mode)) {
    // Product presets: the underlying mode's checks, plus the policy, the proposal tool and the isolation floor.
    const base = mode === "product-echo" ? "echo" : "think";
    const out = violations(base, LIVE_MODES.has(mode) ? { ...s, runtime: "echo", paidExecution: false, runtimeFlags: { ...s.runtimeFlags, runtime: "echo", paid: "false" } } : s,
      { ...expect, productFloor: true, ...(mode === "product-echo" ? {} : { workspace: true, originals: true, documentProduction: true, perRole: true }) });
    if (s.executionPolicy !== (mode === "product-echo" ? "legacy" : "per-role")) out.push(`execution policy is ${s.executionPolicy ?? "unreported"}, expected ${mode === "product-echo" ? "legacy" : "per-role"}`);
    if (s.snapshotSeeding !== false) out.push(`snapshot seeding is ${s.snapshotSeeding ?? "unreported"}, expected disabled`);
    // Paid Writer readiness without credentials: the status reports only whether credentials are configured (a boolean, never a value).
    if (LIVE_MODES.has(mode) && s.modelCredentialsConfigured !== true) out.push("the paid Writer's model credentials are not configured");
    if (mode !== "product-echo" && s.thinkExperiment && s.thinkExperiment.kind !== undefined && s.thinkExperiment.kind !== (mode === "product-pilot" ? "pilot" : "experiment")) out.push(`the Think envelope is a ${s.thinkExperiment.kind}, expected ${mode === "product-pilot" ? "a pilot" : "an experiment"}`);
    if (mode === "product-pilot" && s.thinkExperiment?.kind !== "pilot") out.push("the deployment does not report a pilot envelope (code before 2026-12-08?)");
    if (LIVE_MODES.has(mode) && (s.runtime !== "claude" || s.paidExecution !== true || s.runtimeFlags?.runtime !== "claude" || s.runtimeFlags?.paid !== "true")) out.push("the paid Writer is not enabled");
    if ((expect.writerRunUsd !== undefined && s.budget?.perRunUsd !== Number(expect.writerRunUsd)) ||
        (expect.writerCaseUsd !== undefined && s.budget?.perCaseUsd !== Number(expect.writerCaseUsd))) out.push("Writer budgets differ from the requested ones");
    return out;
  }
  const want = { echo: { runtime: "echo", paid: false, think: false }, think: { runtime: "echo", paid: false, think: true }, live: { runtime: "claude", paid: true, think: false } }[mode];
  const out = [];
  // F6: the EFFECTIVE specialist state, in every mode: on only where the deployment asked for the evaluation arm (product-think
  // --specialist); off for the direct-Think control arm, Echo restoration, emergency shutdown and every other preset.
  // kr-sol-1: the effective knowledge search, in every mode: exactly the approved selection where the deploy asked for it, otherwise off.
  out.push(...knowledgeStatusProblems(s, expect.knowledgeSearch));
  if (typeof s.thinkSpecialistEnabled !== "boolean") out.push("status does not report the effective specialist state (thinkSpecialistEnabled)");
  else if (s.thinkSpecialistEnabled !== (expect.specialist === true)) out.push(`the specialist is ${s.thinkSpecialistEnabled ? "ENABLED" : "disabled"}, expected ${expect.specialist === true ? "enabled (evaluation arm)" : "disabled"}`);
  // PF-11: the rollback floor (expect.productFloor; scripts/mode.mjs sets it for every mode): code below the Product isolation floor
  // never answers as a verified deployment. A legacy mode never verifies while the per-role policy is in force (e.g. left in a vars file).
  if (expect.productFloor && !(Number(s.productIsolation) >= PRODUCT_ROLLBACK_FLOOR)) out.push(`Product isolation level is ${s.productIsolation ?? "unreported"}, below the rollback floor ${PRODUCT_ROLLBACK_FLOOR}`);
  if (s.executionPolicy !== undefined && s.executionPolicy !== "legacy" && !expect.perRole) out.push(`execution policy is ${s.executionPolicy}, expected legacy`);
  if (expect.timeline ? s.thinkTimelineEnabled !== true : s.thinkTimelineEnabled === true) out.push("Timeline readiness differs from the requested mode");
  if (expect.workspace ? s.thinkWorkspaceEnabled !== true : s.thinkWorkspaceEnabled === true) out.push("Workspace readiness differs from the requested mode");
  if (expect.originals ? s.thinkOriginalsEnabled !== true : s.thinkOriginalsEnabled === true) out.push("Originals readiness differs from the requested mode");
  if (expect.documentProduction ? s.thinkDocumentProductionEnabled !== true : s.thinkDocumentProductionEnabled === true) out.push("Document production readiness differs from the requested mode");
  if (expect.timeline || expect.workspace) {
    const p = expect.workspace ? s.thinkWorkspaceProfile : s.thinkTimelineProfile;
    const profile = { maxSteps: 10, maxOutputTokens: 3072, reasoningEffort: "low", maxRetries: 0, durationMs: 120000, maxInputTokensPerCall: 32000 };
    const tools = expect.workspace ? ["activate_skill", "buildWorkbook", "find", "grep", "ls", "read", "read_skill_resource"] : ["activate_skill", "buildTimelineWorkbook", "find", "grep", "ls", "read", "read_skill_resource"];
    if (expect.originals) tools.push("readDocument");
    if (expect.documentProduction) tools.push("proposeDocument", "getDocumentProduction");
    if (expect.workspace) Object.assign(profile, { maxSteps: 16, maxOriginalReads: 12, maxRequests: 2, maxBookings: 6,
      maxInputTokensPerCall: expect.model === SOL_MODEL ? 128_000 : 32_000,
      ...(PRIMARY_MODELS[expect.model ?? LUNA_MODEL] ?? { requestUsd: NaN }), approvalExecution: false, name: "standard" });
    if (expect.workspace && expect.extendedProfile) Object.assign(profile, { name: "extended", maxSteps: 24, maxOriginalReads: 16,
      maxOutputTokens: 4096, maxInputTokensPerCall: 80000, durationMs: 240000 });
    if (!p || Object.entries(profile).some(([k,v]) => p[k] !== v) || !Array.isArray(p.activeTools) || JSON.stringify([...p.activeTools].sort()) !== JSON.stringify(tools.sort())) out.push(`${expect.workspace ? "Workspace" : "Timeline"} profile differs from the approved limits or tools`);
  }
  if (s.runtime !== want.runtime) out.push(`runtime is ${s.runtime}, expected ${want.runtime}`);
  if (s.paidExecution !== want.paid) out.push(`paid Claude execution is ${s.paidExecution}, expected ${want.paid}`);
  if (s.thinkEnabled !== want.think) out.push(`Think is ${s.thinkEnabled}, expected ${want.think}`);
  if (s.runtimeFlags?.runtime !== want.runtime || s.runtimeFlags?.paid !== String(want.paid) || s.runtimeFlags?.think !== String(want.think)) out.push("configured runtime, paid or Think flags differ from the requested mode");
  if (expect.version !== undefined && s.version !== expect.version) out.push(`served version is ${s.version ?? "unknown"}, expected the version just deployed (${expect.version})`);
  if (mode === "think") {
    if (expect.experimentId !== undefined && s.thinkExperiment?.id !== expect.experimentId) out.push(`experiment is ${s.thinkExperiment?.id ?? "none"}, expected ${expect.experimentId}`);
    if (expect.capUsd !== undefined && s.thinkExperiment?.capUsd !== Number(expect.capUsd)) out.push(`experiment cap is ${s.thinkExperiment?.capUsd}, expected ${expect.capUsd}`);
    const wantModel = expect.model ?? THINK_MODEL;
    if (s.thinkModel !== wantModel) out.push(`Think model is ${s.thinkModel}, expected ${wantModel}`);
    const wantRoute = expect.route ?? ROUTE[wantModel];
    if (!Object.hasOwn(ROUTE, wantModel) || wantRoute !== ROUTE[wantModel] || s.thinkRoute !== wantRoute) out.push(`Think route is ${s.thinkRoute}, expected ${wantRoute} for ${wantModel}`);
    const primary = PRIMARY_MODELS[wantModel];
    const wantRequest = expect.workspace ? primary?.requestUsd : expect.timeline ? 0.10 : 0.03, wantBudget = expect.workspace ? primary?.caseUsd : 0.10;
    if (s.thinkRequestUsd !== wantRequest || s.thinkBudgetUsd !== wantBudget) out.push("Think request or case budget differs from the requested profile");
    if (ROUTE[wantModel] === "openai-responses" && s.thinkOpenAiRouteConfigured !== true) out.push("the OpenAI route is not configured on the deployment (AI Gateway id and its billing: BYOK alias or Unified Billing)");
    if (expect.billing !== undefined && s.thinkBilling !== expect.billing) out.push(`Think billing is ${s.thinkBilling ?? "unreported"}, expected ${expect.billing}`);
    const p = s.thinkProfile;
    if (!p) out.push("status does not report the Think profile (old version?)");
    else {
      for (const k of Object.keys(THINK_PROFILE)) if (p[k] !== THINK_PROFILE[k]) out.push(`Think profile ${k} is ${p[k]}, expected ${THINK_PROFILE[k]}`);
      if (!Array.isArray(p.activeTools) || JSON.stringify([...p.activeTools].sort()) !== JSON.stringify([...THINK_TOOLS].sort())) out.push(`Think tools are ${JSON.stringify(p.activeTools)}, expected ${JSON.stringify(THINK_TOOLS)}`);
      if (p.approvalExecution !== false) out.push("Think approval execution must be disabled in the routing-only experiment");
    }
  }
  return out;
}

/**
 * PF-11: the target this checkout would deploy, read from its own source (no build): the Product isolation level and the newest
 * OrganizationStore schema it can read. `read(path)` returns a source file's text.
 */
export function localTarget(read) {
  const isolation = Number(/PRODUCT_ISOLATION_LEVEL\s*=\s*(\d+)/.exec(read("src/runtime/execution-policy.ts"))?.[1]);
  const schema = Number(/export const SCHEMA_VERSION\s*=\s*(\d+)/.exec(read("src/product/organization.ts"))?.[1]);
  return { isolation: Number.isFinite(isolation) ? isolation : null, schema: Number.isFinite(schema) ? schema : null };
}
/**
 * PF-11: the PRE-deployment compatibility decision for changing an environment with this target. `deployed` describes the environment now:
 * productCapable (true: it serves the Product API; false: it does not, so it holds no Product data; null: unknown) and, when Product-capable,
 * its metadata-only activity inventory (complete, persistedSchema). A Product-capable environment needs a target at or above the rollback
 * floor that reads every persisted schema; anything that cannot be established fails closed (a missing inventory is not inactivity). Returns
 * the problems (empty = compatible). The same decision applies to Dashboard, Wrangler and CI deployments, which this script cannot enforce.
 */
/**
 * PF-11: what the deployment target IS, bound by version identity. `deployment` is `wrangler deployments status --json` for the environment
 * the script deploys to (`--env dev`); `status` is /api/studio/status read from the inspected host. Returns { productCapable, problems }:
 * - the inspected host must serve exactly the single 100% version deployed to the target; otherwise nothing is established (null);
 * - a bound version that reports a Product isolation level is Product-capable (its inventory is then required);
 * - a bound version that reports none is NEVER classified automatically (older Product code reports none and may hold Product data): it is
 *   unknown (null) unless the owner explicitly asserts that the environment holds no Product data (`noProductData`, the
 *   `--no-product-data` flag), for example a freshly provisioned environment. No response probe is evidence on its own.
 */
export function classifyTarget({ deployment, status, noProductData = false }) {
  const problems = [];
  const versions = (Array.isArray(deployment?.versions) ? deployment.versions : [])
    .map((v) => ({ id: v?.version_id ?? v?.versionId ?? v?.id ?? null, percentage: Number(v?.percentage ?? NaN) }));
  if (!versions.length || versions.some((v) => !v.id)) problems.push("the deployed version of the target could not be read from wrangler");
  else if (versions.length !== 1 || versions[0].percentage !== 100) problems.push("the target serves more than one version (gradual deployment); its state is not one version's");
  if (!status || typeof status.version !== "string") problems.push("the inspected host does not report its version");
  else if (versions.length === 1 && versions[0].id !== status.version) problems.push(`the inspected host serves version ${status.version}, the target serves ${versions[0].id}: the inspected host is not the deployment target`);
  if (problems.length) return { productCapable: null, problems };
  if (status.productIsolation !== undefined && status.productIsolation !== null) return { productCapable: true, problems };
  if (noProductData) return { productCapable: false, ownerAsserted: true, problems };
  return { productCapable: null, problems: ["the target reports no Product isolation level; older Product code reports none and may hold Product data. It is not classified automatically: if the owner has established that this environment holds no Product data, re-run with --no-product-data"] };
}

export function targetCompatibility(target, deployed) {
  const out = [];
  if (deployed?.productCapable === false) return out;
  if (deployed?.productCapable !== true) return ["whether the environment serves Product data could not be established", ...(deployed?.problems ?? [])];
  if (!(target?.isolation >= PRODUCT_ROLLBACK_FLOOR)) out.push(`the target's Product isolation level is ${target?.isolation ?? "unknown"}, below the rollback floor ${PRODUCT_ROLLBACK_FLOOR}`);
  const inv = deployed.inventory;
  if (!inv || inv.complete !== true) out.push(`the environment's Product inventory is unavailable or incomplete (${(inv?.problems ?? [deployed.inventoryStatus ? `HTTP ${deployed.inventoryStatus}` : "no inventory"]).join("; ")}); compatibility and quiescence cannot be established`);
  else if (!Number.isInteger(inv.persistedSchema?.organizationStore)) out.push("the environment does not report its persisted Product schema; compatibility cannot be established");
  else if (!(target?.schema >= inv.persistedSchema.organizationStore)) out.push(`the environment holds OrganizationStore schema ${inv.persistedSchema.organizationStore}; the target reads up to ${target?.schema ?? "unknown"}`);
  return out;
}

export async function verifyMode(read, mode, expect, { attempts = 19, wait } = {}) {
  if (!expect?.version) throw new Error("expected deployment version is required");
  let consecutive = 0;
  let problems = [];
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await wait?.();
    const status = await read().catch(() => null);
    problems = violations(mode, status, expect);
    consecutive = problems.length ? 0 : consecutive + 1;
    if (consecutive === 2) return status;
  }
  throw new Error(["two consecutive matching deployment-status reads were not established", ...problems].join("\n"));
}

// Shutdown uses only the verified echo flags. Accounting remains a separate operator task.
export async function emergencyEcho(deploy, verify) {
  const version = await deploy(modeVars("echo"));
  await verify("echo", { version });
  return version;
}

export function accountingRuns(status, view, id, allowAbsent = false) {
  if (allowAbsent && status === 404 && view?.error === "ledger_not_found" && view.id === id) return [];
  if (status !== 200 || view?.id !== id || !Array.isArray(view.runs) || view.runs.some((r) =>
    !r || typeof r.runId !== "string" || typeof r.role !== "string" || typeof r.settled !== "boolean"
    || typeof r.unreconciled !== "boolean" || (r.uncertain !== undefined && typeof r.uncertain !== "boolean")
    || !Number.isFinite(r.reservedUsd) || r.reservedUsd < 0
    || (r.settled && (!Number.isFinite(r.spentUsd) || r.spentUsd < 0)))) throw new Error(`accounting unavailable for ${id}`);
  return view.runs;
}

/**
 * F1: may a product-think deployment continue the experiment `vars` names? Only an existing, identifiable and quiescent cohort, and only under
 * its admitted identity: the same model, cap and per-request reservation (only the specialist switch may differ between arms). `view` is the
 * ledger as mode.mjs reads it ({ id, exists, runs, envelope }).
 */
export function continuationProblems(view, vars) {
  const id = `experiment-${vars.MIRA_THINK_EXPERIMENT_ID}`;
  if (!view?.exists) return [`${id} does not exist; continuation needs the admitted cohort's ledger`];
  if (view.id !== id) return [`the ledger read is not ${id}`];
  const problems = [];
  const e = view.envelope;
  if (!e || typeof e.model !== "string" || !Number.isFinite(e.capUsd) || !Number.isFinite(e.requestUsd)) problems.push(`${id} has no recorded admitted identity (model, cap); it cannot be continued`);
  else {
    if (e.model !== vars.MIRA_THINK_MODEL) problems.push(`${id} was admitted for ${e.model}, not ${vars.MIRA_THINK_MODEL}`);
    if (e.capUsd !== Number(vars.MIRA_THINK_EXPERIMENT_CAP_USD)) problems.push(`${id} was admitted with cap $${e.capUsd}, not $${vars.MIRA_THINK_EXPERIMENT_CAP_USD}`);
    if (e.requestUsd !== Number(vars.MIRA_THINK_REQUEST_USD)) problems.push(`${id} was admitted at $${e.requestUsd} per request, not $${vars.MIRA_THINK_REQUEST_USD}`);
  }
  const open = openRuns(view, `experiment ${vars.MIRA_THINK_EXPERIMENT_ID}`);
  if (open.active.length) problems.push(`open runs: ${open.active.join(", ")}`);
  if (open.unreconciled.length) problems.push(`unreconciled runs: ${open.unreconciled.join(", ")}`);
  return problems;
}

/** Accounting rows in a ledger view (any role; case or experiment envelope). `active` = unsettled: a mode switch must wait for them. `unreconciled` = settled with unknown spend: reported, not blocking. */
export function openRuns(ledgerView, label) {
  const runs = ledgerView?.runs ?? [];
  const tag = (r) => `${label} / ${r.role} ${String(r.runId).slice(-8)}`;
  return { active: runs.filter((r) => !r.settled).map(tag), unreconciled: runs.filter((r) => r.settled && (r.uncertain || r.unreconciled)).map(tag) };
}

// ---- Deployment targets (company-aware mode switching, 2026-12-07) ----------------------------------------------------------------------
// Each target names its Wrangler environment, Worker, account pin (must equal wrangler.jsonc), Wrangler auth profile, host and the files that
// hold its Studio and admin bearer tokens (outside the repository for company-dev). `dev` is the default, so every existing command keeps its
// meaning; any other target must be named with --env AND its own --profile. Pure; unit-tested.
export const TARGETS = Object.freeze({
  dev: Object.freeze({ env: "dev", worker: "mira-dev", account: "ad95030aaf195c40a1c92eb93783824a", profile: null,
    base: "https://mira-dev.warwarsn.workers.dev", baseOverride: true, tokenDir: null }),
  "company-dev": Object.freeze({ env: "company-dev", worker: "mira-company-dev", account: "3f56ec3309aa3e1dc475e4d21acd334a", profile: "company",
    base: "https://mira-company-dev.miraculuscs.workers.dev", baseOverride: false, tokenDir: ".mira/company-dev", explicitModel: true }),
  // Company TEST environment (2026-12-08, deployment checklist §D): same company account and login, its own Worker, host, bucket, Access
  // audience, gateway, secrets and token directory.
  "company-test": Object.freeze({ env: "company-test", worker: "mira-company-test", account: "3f56ec3309aa3e1dc475e4d21acd334a", profile: "company",
    base: "https://mira-company-test.miraculuscs.workers.dev", baseOverride: false, tokenDir: ".mira/company-test", explicitModel: true })
});
/** A target with explicitModel accepts product-think/product-live only with --model named (no preset default is ever used there). */
export const modelProblems = (t, cmd, argv) => t.explicitModel && (cmd === "product-think" || LIVE_MODES.has(cmd)) && !argv.includes("--model")
  ? [`--env ${t.env} needs the Think model named explicitly: --model openai/gpt-6.2-sol or --model openai/gpt-6-luna`] : [];
/**
 * ADR-74: the company environments are paid through Cloudflare Unified Billing and hold no provider keys. A Think preset there must say
 * --unified-billing; a BYOK alias (the personal environment's recipe) sends cf-aig-byok-alias and cf-aig-no-wholesale and cannot be served.
 */
export const billingProblems = (t, cmd, argv) => {
  if (!t.explicitModel || !(cmd === "product-think" || LIVE_MODES.has(cmd))) return [];
  if (argv.includes("--byok-alias")) return [`--env ${t.env} uses Unified Billing (ADR-74): --byok-alias is refused; use --unified-billing`];
  return argv.includes("--unified-billing") ? [] : [`--env ${t.env} needs --unified-billing (ADR-74)`];
};
/** Commands a non-default target accepts: the Product presets, status, local config and the emergency shutdown (not the legacy experiment modes). */
export const TARGET_COMMANDS = Object.freeze({ "company-dev": ["status", "product-config", ...PRODUCT_MODES, "shutdown"],
  "company-test": ["status", "product-config", ...PRODUCT_MODES, "shutdown"] });
/** Commands that deploy (they need a complete, separated environment block). */
export const DEPLOY_COMMANDS = new Set(["live", "think", "echo", "shutdown", ...PRODUCT_MODES]);
/** Process variables that would override a target's account or login inside Wrangler; refused for every target. */
export const CREDENTIAL_ENV = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_API_KEY", "CLOUDFLARE_EMAIL", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_AUTH_PROFILE", "CF_API_TOKEN", "CF_API_KEY", "CF_ACCOUNT_ID", "CF_EMAIL"];
/** Worker secrets (names only) each preset needs before it is deployed: Think's gateway route; the paid Writer's complete gateway connection. */
export const REQUIRED_SECRETS = Object.freeze({
  "product-think": ["AI_GATEWAY_ID"],
  "product-live": ["AI_GATEWAY_ID", "CLOUDFLARE_ACCOUNT_ID", "AI_GATEWAY_TOKEN"],
  "product-pilot": ["AI_GATEWAY_ID", "CLOUDFLARE_ACCOUNT_ID", "AI_GATEWAY_TOKEN"]
});

/**
 * Environment separation (2026-12-08, deployment checklist §D): problems that make a target's wrangler.jsonc block unsafe to deploy. Every
 * target must have its own Worker name, host, R2 bucket and token directory; a company environment must carry a valid Access team domain
 * and audience of its own (never another environment's); only the test environment shows the TEST indicator. Pure; unit-tested.
 */
export function targetConfigProblems(t, config) {
  const out = [];
  const block = config?.env?.[t.env];
  if (!block) return [`wrangler.jsonc has no env.${t.env}`];
  const bucket = (b) => b?.r2_buckets?.find((r) => r?.binding === "MIRA_FILES")?.bucket_name ?? null;
  for (const o of Object.values(TARGETS)) {
    if (o === t) continue;
    if (o.worker === t.worker) out.push(`--env ${t.env} and --env ${o.env} name the same Worker`);
    if (hostOf(o.base) === hostOf(t.base)) out.push(`--env ${t.env} and --env ${o.env} use the same host`);
    if (t.tokenDir && o.tokenDir === t.tokenDir) out.push(`--env ${t.env} and --env ${o.env} share a token directory`);
    if (bucket(block) && bucket(block) === bucket(config.env?.[o.env])) out.push(`env.${t.env} and env.${o.env} share the R2 bucket ${bucket(block)}`);
  }
  if (!bucket(block)) out.push(`env.${t.env} has no MIRA_FILES bucket`);
  if (t.env.startsWith("company-")) {
    const vars = block.vars ?? {};
    if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(vars.MIRA_ACCESS_TEAM_DOMAIN ?? "")) out.push(`env.${t.env}.vars.MIRA_ACCESS_TEAM_DOMAIN is missing or invalid (owner-supplied)`);
    if (!/^[0-9a-f]{32,128}$/.test(vars.MIRA_ACCESS_AUD ?? "")) out.push(`env.${t.env}.vars.MIRA_ACCESS_AUD is missing or invalid: set the AUD of this environment's own Access application (owner-supplied)`);
    for (const [name, other] of Object.entries(config.env ?? {})) {
      if (name !== t.env && vars.MIRA_ACCESS_AUD && other?.vars?.MIRA_ACCESS_AUD === vars.MIRA_ACCESS_AUD) out.push(`env.${t.env} and env.${name} share an Access audience`);
    }
    if (vars.MIRA_ENV !== t.env) out.push(`env.${t.env}.vars.MIRA_ENV must be ${t.env} (gateway metadata label)`);
    if ((vars.MIRA_ENV_INDICATOR === "TEST") !== t.env.endsWith("-test")) out.push(t.env.endsWith("-test") ? `env.${t.env} must show the TEST indicator (MIRA_ENV_INDICATOR=TEST)` : `env.${t.env} must not show the TEST indicator`);
    if (vars.MIRA_RUNTIME !== "echo" || vars.MIRA_PAID_EXECUTION !== "false" || vars.MIRA_THINK_ENABLED !== "false" || vars.MIRA_EXECUTION_POLICY !== "legacy") out.push(`env.${t.env} must be fail-closed product-echo in the file`);
  }
  return out;
}

/** wrangler.jsonc text to JSON: drops // and block comments outside strings and trailing commas. */
export function parseJsonc(text) {
  let out = "", str = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (str) { out += c; if (c === "\\") out += text[++i] ?? ""; else if (c === '"') str = false; continue; }
    if (c === '"') { str = true; out += c; continue; }
    if (c === "/" && text[i + 1] === "/") { while (i < text.length && text[i] !== "\n") i++; out += "\n"; continue; }
    if (c === "/" && text[i + 1] === "*") { i = text.indexOf("*/", i + 2); if (i < 0) throw new Error("unterminated comment"); i++; continue; }
    out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

const hostOf = (u) => { try { return new URL(u).host; } catch { return null; } };
/**
 * Resolves and checks the target of one mode.mjs invocation. `argv` is the argument list after the command; `environ` the process
 * environment; `home` the user's home directory; `config` the parsed wrangler.jsonc. Returns { target, problems }; any problem refuses the
 * command before a token is read or Wrangler runs (fail closed).
 */
export function resolveTarget(cmd, argv, { environ = {}, home = "", config } = {}) {
  const opt = (n) => { const k = argv.indexOf(n); return k >= 0 ? argv[k + 1] : undefined; };
  const name = argv.includes("--env") ? opt("--env") : "dev";
  const t = Object.hasOwn(TARGETS, name ?? "") ? TARGETS[name] : null;
  if (!t) return { target: null, problems: [`unknown --env ${name ?? "(missing)"}; one of: ${Object.keys(TARGETS).join(", ")}`] };
  const problems = [];
  const profile = argv.includes("--profile") ? opt("--profile") ?? "" : null;
  if (t.profile && profile !== t.profile) problems.push(`--env ${t.env} needs --profile ${t.profile} (its own Wrangler login), named explicitly`);
  if (!t.profile && profile !== null) problems.push(`--env ${t.env} uses the default Wrangler login; do not pass --profile`);
  if (TARGET_COMMANDS[t.env] && cmd && !TARGET_COMMANDS[t.env].includes(cmd)) problems.push(`--env ${t.env} accepts only: ${TARGET_COMMANDS[t.env].join(", ")}`);
  for (const k of CREDENTIAL_ENV) if (environ[k]) problems.push(`${k} is set in the environment; it would override the target's account or login (unset it)`);
  let base = t.base;
  if (environ.MIRA_BASE) {
    if (!t.baseOverride) problems.push(`MIRA_BASE is set; --env ${t.env} uses its own host only (unset it)`);
    else if (Object.values(TARGETS).some((o) => o !== t && hostOf(o.base) === hostOf(environ.MIRA_BASE))) problems.push(`MIRA_BASE names another target's host; use --env for it`);
    else base = environ.MIRA_BASE;
  }
  const block = config?.env?.[t.env];
  if (!block) problems.push(`wrangler.jsonc has no env.${t.env}`);
  else {
    if (block.account_id !== t.account) problems.push(`wrangler.jsonc env.${t.env}.account_id is not the pinned account ${t.account}`);
    if (block.name !== t.worker) problems.push(`wrangler.jsonc env.${t.env}.name is not ${t.worker}`);
  }
  if (t.tokenDir && !home) problems.push("the home directory is unknown; the target's token files cannot be located");
  if (block && DEPLOY_COMMANDS.has(cmd)) problems.push(...targetConfigProblems(t, config));
  return { target: { ...t, base, tokens: tokenPaths(t, home) }, problems };
}
/** Where a target's Studio and admin bearer tokens are read from (paths only). */
export function tokenPaths(t, home = "") {
  if (!t.tokenDir) return { studio: "runs/.studio-token", admin: "runs/.admin-token" };
  const dir = `${home.replace(/[\\/]+$/, "")}/${t.tokenDir}`;
  return { studio: `${dir}/studio-token`, admin: `${dir}/admin-token` };
}
/** The Wrangler argument list for a target: the environment and, where it has one, its profile, always named. */
export const wranglerArgs = (t, ...args) => ["wrangler", ...args, "--env", t.env, ...(t.profile ? ["--profile", t.profile] : [])];
/** `wrangler whoami --json` of the target's login must be authenticated and reach the pinned account. */
export function loginProblems(t, who) {
  if (!who || who.loggedIn !== true) return [`the Wrangler login${t.profile ? ` of profile ${t.profile}` : ""} is not authenticated`];
  const ids = Array.isArray(who.accounts) ? who.accounts.map((a) => a?.id) : [];
  return ids.includes(t.account) ? [] : [`the Wrangler login${t.profile ? ` of profile ${t.profile}` : " (default)"} does not reach the pinned account ${t.account} of --env ${t.env}`];
}
/** Missing Worker secret names for a preset, from `wrangler secret list --format json` (names only; values are never listed). */
export function missingSecrets(mode, list) {
  const names = new Set(Array.isArray(list) ? list.map((s) => s?.name) : []);
  if (!Array.isArray(list)) return ["the Worker secret names could not be read"];
  return (REQUIRED_SECRETS[mode] ?? []).filter((n) => !names.has(n)).map((n) => `Worker secret ${n} is not set`);
}
