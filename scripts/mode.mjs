// Owner-operated runtime mode control for the private dev deployment (mira-dev) and, named explicitly, the company environment (company-dev). The Studio itself can NEVER change the mode.
//   npm run mode:status            show what is deployed (no secrets)
//   npm run mode:live -- --confirm enable the real model runtime (paid) for a controlled experiment
//   npm run mode:think -- --confirm --experiment <id> --cap-usd <n> [--model openai/gpt-6-luna|openai/gpt-6.2-sol --byok-alias <name>] [--workspace [--originals] [--document-production] [--extended-profile]]
//                                  the runtime is set to echo and paid Claude execution to false EXPLICITLY, then verified
//   npm run mode:echo              restore echo mode after accounting is established and no run is active
//   node scripts/mode.mjs shutdown --confirm   emergency intake shutdown with separately verified runtime state
// Product Foundation presets (PF-11; each a separate owner authorization, see docs/deployment-checklist.md):
//   node scripts/mode.mjs product-echo                     product UI/API, every model execution disabled
//   node scripts/mode.mjs product-think --confirm --experiment <id> --cap-usd <n> [--model ...] (--byok-alias <name> | --unified-billing) [--writer-case-usd <n>]
//                                                          Think + Reader + proposal tool, simulated Writer (per-role)
//   node scripts/mode.mjs product-live --confirm --experiment <id> --cap-usd <n> --writer-run-usd <n> --writer-case-usd <n> [...]
//                                                          as product-think with a PAID Claude Writer and its own budget (per-role)
//   node scripts/mode.mjs product-pilot --confirm --experiment pilot-YYYY-MM --cap-usd <monthly> --model ... --unified-billing --writer-run-usd <n> --writer-case-usd <n>
//                                                          continuous Product use: product-live with the month's pilot envelope, reusable across
//                                                          release deploys (deployment checklist §D)
//   node scripts/mode.mjs product-config <mode> [...]      prints the variable set and its local contract check; deploys nothing
// Every deploy first binds the inspected host to the target's single deployed version (wrangler deployments status --env dev). A target whose
// code reports no Product isolation level is refused unless the owner adds --no-product-data (an explicit assertion, never inferred).
// The deployment is `wrangler deploy --env <env>` with vars overridden on the command line; wrangler.jsonc keeps echo/false as defaults.
// Targets (2026-12-07): without --env every command targets the personal `dev` environment exactly as before (default Wrangler login,
// MIRA_BASE or mira-dev, runs/.studio-token and runs/.admin-token). The company environment must be named in full:
//   node scripts/mode.mjs <status|product-config|product-echo|product-think|product-live|product-pilot|shutdown> ... --env company-dev|company-test --profile company
// Each uses its own host only, the Wrangler profile `company`, and the tokens in %USERPROFILE%\.mira\<env>\ (studio-token, admin-token).
// Deploy commands refuse a company block that is not separated from every other target or lacks its own Access audience (targetConfigProblems).
// Before any deploy the target's login must reach its pinned account, CLOUDFLARE_* credentials in the shell are refused, the token files must
// differ from every other target's, and product-think/product-live need their gateway secret NAMES on the Worker (values are never read).
// --dry-run runs every check and then `wrangler deploy --dry-run` with the same variables: nothing is uploaded and no --confirm is needed.
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { accountingRuns, billingProblems, experimentAdmissionProblems, knowledgeDeployConfig, knowledgeSearchProblems, predecessorArg, classifyTarget, continuationProblems, emergencyEcho, evaluationCapProblems, evaluationFlagProblems, freshEnvelopeRequired, LIVE_MODES, localTarget, loginProblems, missingSecrets, modelProblems, modeVars, openRuns, parseJsonc, productConfigIssues, PRODUCT_MODES, resolveTarget, targetCompatibility, TARGETS, tokenPaths, verifyMode, wranglerArgs } from "./lib/mode-vars.mjs";

const [cmd, ...flags] = process.argv.slice(2);
const resolved = resolveTarget(cmd, flags, { environ: process.env, home: homedir(), config: parseJsonc(readFileSync("wrangler.jsonc", "utf8")) });
if (resolved.problems.length) { console.error("target refused; nothing read or deployed:\n  " + resolved.problems.join("\n  ")); process.exit(1); }
const T = resolved.target;
const BASE = T.base;
const DRY = flags.includes("--dry-run");
console.error(`target: --env ${T.env} (${T.worker}, account ${T.account.slice(0, 8)}…, ${T.profile ? `profile ${T.profile}` : "default login"}, ${BASE})`);
// The child processes inherit no auth-profile selection from the shell (refused above); the profile is always passed explicitly.
const childEnv = { ...process.env };
const token = (path) => { try { return readFileSync(path, "utf8").trim(); } catch { throw new Error(`${path} not found`); } };
/** A target's token must not be another target's token (no personal credential is ever sent to a company host, or the reverse). */
const ownToken = (kind) => {
  const v = token(T.tokens[kind]);
  if (!v) throw new Error(`${T.tokens[kind]} is empty`);
  for (const o of Object.values(TARGETS)) {
    if (o.env === T.env) continue;
    let w = null; try { w = readFileSync(tokenPaths(o, homedir())[kind], "utf8").trim(); } catch { /* absent: nothing to confuse */ }
    if (w && w === v) throw new Error(`the ${kind} token of --env ${T.env} equals the one of --env ${o.env}; refusing to use it`);
  }
  return v;
};
const studio = () => ownToken("studio");
const admin = () => ownToken("admin");
const ledger = async (id, allowAbsent = false) => {
  const r = await fetch(BASE + `/api/admin/ledger/${id}`, { signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${admin()}` } });
  const view = await r.json();
  const runs = accountingRuns(r.status, view, id, allowAbsent);
  return { id, exists: r.status === 200, runs, ...(view?.envelope ? { envelope: view.envelope } : {}) };
};
const get = async (path) => { const r = await fetch(BASE + path, { signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${studio()}` } }); if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r.json(); };

async function status() {
  const s = await get("/api/studio/status");
  console.log(`runtime:        ${s.runtime === "claude" ? "LIVE AI (paid)" : "echo (simulated, no cost)"}`);
  console.log(`paid execution: ${s.paidExecution ? "ENABLED" : "disabled"}`);
  console.log(`writer model:   ${s.writerModel}   judge model: ${s.judgeModel}   judge enabled: ${s.judgeEnabled}`);
  console.log(`turn cap: ${s.maxTurns}   tools: ${s.toolProfile}   snapshot seeding (experimental): ${s.snapshotSeeding}`);
  console.log(`budget (estimates, not hard caps): per run $${s.budget.perRunUsd}, per case $${s.budget.perCaseUsd}, min start $${s.budget.minStartUsd}`);
  console.log(`model credentials configured: ${s.modelCredentialsConfigured}`);
  console.log(`think agent: ${s.thinkEnabled ? "ENABLED (billed)" : "disabled"}   model: ${s.thinkModel}${s.thinkRoute ? " (" + s.thinkRoute + ")" : ""}   reservation per request: $${s.thinkRequestUsd ?? "unknown"}   budget per case: $${s.thinkBudgetUsd}   experiment: ${s.thinkExperiment ? s.thinkExperiment.id + " cap $" + s.thinkExperiment.capUsd : "none"}`);
  console.log(`Timeline profile: ${s.thinkTimelineEnabled === true ? "enabled" : "disabled"}   version: ${s.version ?? "unknown"}`);
  console.log(`Workspace profile: ${s.thinkWorkspaceEnabled === true ? "enabled" : "disabled"}   original reader: ${s.thinkOriginalsEnabled === true ? "enabled" : "disabled"}   proposal tool: ${s.thinkDocumentProductionEnabled === true ? "enabled" : "disabled"}`);
  const k = s.thinkKnowledgeSearch;
  console.log(`knowledge search: ${k ? (k.effective ? `EFFECTIVE (evaluation) instance ${k.instance}, experiment ${k.experiment}, ${k.indexedKeys.length} keys` : `off (configured ${k.configured}, binding ${k.binding})`) : "unreported (older version)"}`);
  console.log(`execution policy: ${s.executionPolicy ?? "unreported (older version)"}   Product isolation level: ${s.productIsolation ?? "unreported (below the rollback floor)"}`);
  return s;
}

/**
 * After every deploy the deployed status must match the mode AND the version just deployed (a same-mode redeploy cannot pass on the old version).
 * Two consecutive matching reads are required; any persistent mismatch is reported loudly and exits non-zero.
 */
async function verify(mode, expect) {
  // productFloor (PF-11): every mode, including emergency echo, refuses to verify code below the Product isolation floor.
  const s = await verifyMode(() => get("/api/studio/status"), mode, { ...expect, productFloor: true }, { wait: () => new Promise((r) => setTimeout(r, 8000)) });
  console.log("verified: version=" + (s.version ?? "n/a") + ", runtime=" + s.runtime + ", paid Claude execution=" + (s.paidExecution ? "ON" : "off") + ", Think=" + (s.thinkEnabled ? "ON" : "off"));
}

/**
 * PF-06/PF-11: what the environment holds before any change. Product-capable = it serves the Product API (/api/app/*; older code answers the
 * admin token there with 404); its activity inventory is then required (metadata only), including from older Product implementations that
 * report no isolation level: a missing inventory is never read as inactivity.
 */
/** The target's current deployment, from wrangler for the SAME environment and profile `deploy()` changes; null when unreadable. */
function targetDeployment() {
  const r = spawnSync("npx", wranglerArgs(T, "deployments", "status", "--json"), { encoding: "utf8", shell: true, env: childEnv });
  if (r.status !== 0) return null;
  try { return JSON.parse(r.stdout.slice(r.stdout.indexOf("{"))); } catch { return null; }
}
async function productState() {
  const headers = { authorization: `Bearer ${admin()}` };
  // PF-11: the inspected host must be the deployment target (bound by version identity); "no Product data" is only ever the owner's explicit
  // assertion (--no-product-data), never inferred from a response.
  let status;
  try { status = await get("/api/studio/status"); } catch { return { productCapable: null, problems: ["the target could not be inspected"] }; }
  const cls = classifyTarget({ deployment: targetDeployment(), status, noProductData: flags.includes("--no-product-data") });
  if (cls.ownerAsserted) console.log("owner assertion: this environment holds no Product data (--no-product-data); the Product inventory is not read");
  if (cls.productCapable !== true) return cls;
  const r = await fetch(BASE + "/api/admin/product/activity", { signal: AbortSignal.timeout(30_000), headers }).catch(() => null);
  const body = r ? await r.json().catch(() => null) : null;
  // Only a 200 inventory counts; any other answer is kept for its problems and marked incomplete.
  const inventory = r?.status === 200 ? body : body && typeof body === "object" ? { ...body, complete: false } : null;
  return { productCapable: true, inventory, inventoryStatus: r?.status ?? null, problems: [] };
}
/** PF-11: the pre-deployment compatibility decision for this checkout against the environment; refuses (exit 1) before any deploy. */
/** The target's Wrangler login must be authenticated and reach the target's pinned account (whoami takes the profile from the environment). */
function loginCheck() {
  const env = { ...childEnv, ...(T.profile ? { CLOUDFLARE_AUTH_PROFILE: T.profile } : {}) };
  const r = spawnSync("npx", ["wrangler", "whoami", "--json"], { encoding: "utf8", shell: true, env });
  let who = null; try { who = JSON.parse(r.stdout.slice(r.stdout.indexOf("{"))); } catch { /* unreadable: refused below */ }
  const issues = loginProblems(T, who); // only booleans and account ids are inspected; nothing from whoami is printed
  if (issues.length) { console.error("login check failed; nothing deployed:\n  " + issues.join("\n  ")); process.exit(1); }
}
/** product-think/product-live: the gateway secret NAMES the preset needs must exist on the target Worker before it is changed. */
function secretCheck(mode) {
  const r = spawnSync("npx", wranglerArgs(T, "secret", "list", "--format", "json"), { encoding: "utf8", shell: true, env: childEnv });
  let list = null; try { list = JSON.parse(r.stdout.slice(r.stdout.indexOf("["))); } catch { /* unreadable: refused below */ }
  const issues = r.status === 0 ? missingSecrets(mode, list) : ["the Worker secret names could not be read"];
  if (issues.length) { console.error("required Worker secrets are missing; nothing deployed:\n  " + issues.join("\n  ")); process.exit(1); }
}
async function preflight() {
  loginCheck();
  const state = await productState();
  const issues = targetCompatibility(localTarget((p) => readFileSync(p, "utf8")), state);
  if (issues.length) { console.error("target compatibility could not be established; nothing deployed:\n  " + issues.join("\n  ")); process.exit(1); }
  return state;
}

/** Deploys and returns the version id wrangler reports ("Current Version ID"). Output is shown as it is; secrets are never passed on the command line. */
let configArgs = []; // kr-sol-1: ["--config", <derived file>] for the one deploy that installs the evaluation-only knowledge search
function deploy(vars, skipContainers = true) {
  const varArgs = [...configArgs, ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])];
  if (DRY) {
    // --dry-run: the same variable set, compiled and checked by wrangler; nothing is uploaded, so nothing is verified afterwards.
    const r = spawnSync("npx", wranglerArgs(T, "deploy", "--dry-run", "--outdir", `.wrangler/dry-run-mode-${T.env}`, ...varArgs), { encoding: "utf8", shell: true, env: childEnv });
    process.stdout.write(r.stdout ?? ""); process.stderr.write(r.stderr ?? "");
    if (configArgs.length) rmSync(configArgs[1], { force: true });
    console.log(r.status === 0 ? `\nDRY RUN passed for --env ${T.env}: every check above ran; nothing was deployed.` : "\nDRY RUN failed; nothing was deployed.");
    process.exit(r.status === 0 ? 0 : 1);
  }
  const args = wranglerArgs(T, "deploy", ...(skipContainers ? ["--containers-rollout=none"] : []), ...varArgs);
  const r = spawnSync("npx", args, { encoding: "utf8", shell: true, env: childEnv });
  process.stdout.write(r.stdout ?? ""); process.stderr.write(r.stderr ?? "");
  if (r.status !== 0) { console.error("deploy failed; runtime state is unverified"); process.exit(1); }
  const m = /Current Version ID:\s*([0-9a-f-]{8,})/i.exec((r.stdout ?? "") + (r.stderr ?? ""));
  if (!m) { console.error("could not read the deployed version id from the wrangler output; refusing to treat the deployment as verified"); process.exit(1); }
  return m[1];
}

/**
 * Open accounting in EVERY case ledger (all roles: Writer/Judge/Revision, utility, Think) and in the Think experiment envelope, read from the
 * ledgers themselves (not from run views). Returns { active, unreconciled }. The Studio case list is capped at 200 index entries; a longer list is refused.
 */
async function activeRuns(s, state) {
  if (!s || typeof s.thinkEnabled !== "boolean" || !Object.hasOwn(s, "thinkExperiment")
      || ((s.thinkEnabled || s.thinkExperiment !== null) && !/^[a-z0-9-]{1,30}$/.test(s.thinkExperiment?.id ?? ""))) {
    throw new Error("cannot establish the currently deployed experiment");
  }
  const list = (await get("/api/studio/cases")).cases.filter((x) => /^case-/.test(x.id));
  if (list.length >= 200) throw new Error("the case list is at its 200-entry cap; open accounting cannot be proven absent");
  const out = { active: [], unreconciled: [] };
  const add = (r) => { out.active.push(...r.active); out.unreconciled.push(...r.unreconciled); };
  for (const c of list) add(openRuns(await ledger(c.id), c.title));
  if (s.thinkExperiment) add(openRuns(await ledger(`experiment-${s.thinkExperiment.id}`, true), `experiment ${s.thinkExperiment.id}`));
  add(productActive(state ?? await productState()));
  return out;
}
/** PF-06: Product activity (metadata only) of a Product-capable environment; none for an environment that serves no Product API. Fails closed. */
function productActive(state) {
  const out = { active: [], unreconciled: [] };
  if (state.productCapable === false) return out;
  const a = state.inventory;
  if (state.productCapable !== true || a?.complete !== true || !Array.isArray(a.active)) throw new Error(`Product activity could not be established (${(a?.problems ?? [state.inventoryStatus ? `HTTP ${state.inventoryStatus}` : "no inventory"]).join("; ")})`);
  for (const x of a.active) (x.state === "unknown_spend" ? out.unreconciled : out.active).push(`product ${x.caseId.slice(-8)} / ${x.role} ${String(x.runId).slice(-8)} (${x.state})`);
  return out;
}

if (cmd === "status") await status();
else if (cmd === "live") {
  if (!flags.includes("--confirm")) { console.log("This enables REAL, PAID model execution on mira-dev (Claude via AI Gateway BYOK). Re-run with --confirm to proceed.\nIt does not start any run; runs are started from the Studio, each with its own confirmation. Restore with: npm run mode:echo"); process.exit(1); }
  const state = await preflight();
  const open = productActive(state); // PF-06: a legacy mode change of a Product environment waits for its Product activity too
  if (open.active.length) { console.error(`open Product accounting blocks the mode change:\n  ${open.active.join("\n  ")}`); process.exit(1); }
  const version = deploy(modeVars("live"), false);
  await verify("live", { version });
  console.log("\nLIVE mode is on. Remember to restore echo mode when the experiment is finished: npm run mode:echo");
} else if (cmd === "think") {
  if (!flags.includes("--confirm")) { console.log("This enables the Think Project Agent (Workers AI model calls, BILLED per token) on mira-dev. The runtime stays echo: no Claude Code run can start.\nIt needs the AI binding in wrangler.jsonc and an approved experiment plan. It starts nothing by itself. Re-run with --confirm. Restore with: npm run mode:echo"); process.exit(1); }
  const opt = (n) => { const k = process.argv.indexOf(n); return k >= 0 ? process.argv[k + 1] : undefined; };
  let vars;
  const timeline = flags.includes("--timeline");
  const workspace = flags.includes("--workspace");
  const originals = flags.includes("--originals");
  const documentProduction = flags.includes("--document-production");
  const extendedProfile = flags.includes("--extended-profile");
  try { vars = modeVars("think", { experimentId: opt("--experiment"), capUsd: opt("--cap-usd"), model: opt("--model"), byokAlias: opt("--byok-alias"), unifiedBilling: flags.includes("--unified-billing"), timeline, workspace, originals, documentProduction, extendedProfile }); } catch (e) { console.error(e.message); process.exit(1); }
  const state = await preflight();
  if (timeline || workspace) {
    const current = await get("/api/studio/status");
    if (current.runtime !== "echo" || current.thinkEnabled !== false || current.paidExecution !== false) throw new Error("start the document experiment from verified echo");
    const open = await activeRuns(current, state);
    if (open.active.length) throw new Error("open accounting blocks document experiment activation");
    // F1 (residual): a fresh document experiment id never bypasses unresolved accounting either.
    if (open.unreconciled.length) throw new Error(`unreconciled usage must be reconciled before an experiment is activated: ${open.unreconciled.join("; ")}`);
    if ((await ledger(`experiment-${vars.MIRA_THINK_EXPERIMENT_ID}`, true)).runs.length) throw new Error("use a fresh document experiment id");
  } else if (productActive(state).active.length) throw new Error("open Product accounting blocks the mode change");
  const version = deploy(vars);
  await verify("think", { version, experimentId: vars.MIRA_THINK_EXPERIMENT_ID, capUsd: vars.MIRA_THINK_EXPERIMENT_CAP_USD, model: vars.MIRA_THINK_MODEL, billing: vars.MIRA_THINK_BILLING, timeline, workspace, originals, documentProduction, extendedProfile });
  console.log("\nTHINK mode is on (runtime echo). Restore the safe configuration when the experiment ends: npm run mode:echo");
} else if (cmd === "echo") {
  if (flags.includes("--force")) throw new Error("Use the explicitly authorized 'shutdown --confirm' command for emergency runtime shutdown.");
  const state = await preflight();
  const open = await activeRuns(await get("/api/studio/status"), state);
  if (open && open.unreconciled.length) console.log("note: settled requests with unknown spend (reconcile them separately):\n  " + open.unreconciled.join("\n  "));
  if (open.active.length) { console.error(`open accounting blocks normal echo restoration:\n  ${open.active.join("\n  ")}`); process.exit(1); }
  const version = deploy(modeVars("echo"));
  await verify("echo", { version });
} else if (cmd === "product-config") {
  const mode = flags[0];
  const opt = (n) => { const k = process.argv.indexOf(n); return k >= 0 ? process.argv[k + 1] ?? "" : undefined; };
  const vars = modeVars(mode, { experimentId: opt("--experiment"), capUsd: opt("--cap-usd"), model: opt("--model"), byokAlias: opt("--byok-alias"), unifiedBilling: flags.includes("--unified-billing"), writerRunUsd: opt("--writer-run-usd"), writerCaseUsd: opt("--writer-case-usd"), writerMaxTurns: opt("--writer-max-turns") });
  const issues = productConfigIssues(mode, vars);
  console.log(JSON.stringify({ mode, vars, issues }, null, 2));
  process.exit(issues.length ? 1 : 0);
} else if (PRODUCT_MODES.includes(cmd)) {
  if (cmd !== "product-echo" && !flags.includes("--confirm") && !DRY) { console.log(`This enables ${cmd === "product-pilot" ? "continuous Think (billed, monthly pilot envelope) AND the PAID Claude Writer" : cmd === "product-live" ? "Think (billed) AND the PAID Claude Writer" : "Think (billed) with a simulated Writer"} for product conversations. Each needs separate owner authorization. Re-run with --confirm. Restore with: node scripts/mode.mjs product-echo`); process.exit(1); }
  const opt = (n) => { const k = process.argv.indexOf(n); return k >= 0 ? process.argv[k + 1] ?? "" : undefined; };
  const unnamed = [...modelProblems(T, cmd, flags), ...billingProblems(T, cmd, process.argv), ...evaluationFlagProblems(T, cmd, flags)]; // before the preset is built, so no preset default is even considered
  if (unnamed.length) { console.error(unnamed.join("; ")); process.exit(1); }
  let vars;
  try { vars = modeVars(cmd, { experimentId: opt("--experiment"), capUsd: opt("--cap-usd"), model: opt("--model"), byokAlias: opt("--byok-alias"), unifiedBilling: flags.includes("--unified-billing"), writerRunUsd: opt("--writer-run-usd"), writerCaseUsd: opt("--writer-case-usd"), writerMaxTurns: opt("--writer-max-turns"), specialist: flags.includes("--specialist") }); } catch (e) { console.error(e.message); process.exit(1); }
  const issues = [...productConfigIssues(cmd, vars), ...evaluationCapProblems(T, cmd, vars)];
  if (issues.length) { console.error("configuration contract failed:\n  " + issues.join("\n  ")); process.exit(1); }
  const state = await preflight();
  const current = await get("/api/studio/status");
  // Paid Writer readiness before the deploy (secrets survive a deploy): a boolean only, never a value.
  if (LIVE_MODES.has(cmd) && current.modelCredentialsConfigured !== true) { console.error("the paid Writer's model credentials are not configured; nothing deployed"); process.exit(1); }
  const open = await activeRuns(current, state);
  if (open.active.length) { console.error(`open accounting blocks the mode change:\n  ${open.active.join("\n  ")}`); process.exit(1); }
  // F1 (residual): the named predecessor's ledger, read even though Echo cleared the deployed experiment id (accountingRuns fails closed).
  const named = predecessorArg(process.argv);
  const predecessor = named && named !== "none" && /^[a-z0-9-]{1,30}$/.test(named) ? await ledger(`experiment-${named}`, true) : null;
  const admission = experimentAdmissionProblems(cmd, vars, process.argv, open, { status: current, predecessor });
  if (admission.length) { console.error(`experiment admission refused; nothing deployed:\n  ${admission.join("\n  ")}`); process.exit(1); }
  if (flags.includes("--continue-experiment")) {
    // Evaluation-only (company-test, product-think): a later arm of the same cohort, under the same experiment cap. Only a quiescent envelope.
    // F1: an existing cohort only, under its admitted model, cap and per-request reservation (the runtime reservation enforces the same).
    const problems = continuationProblems(await ledger(`experiment-${vars.MIRA_THINK_EXPERIMENT_ID}`, true), vars);
    if (problems.length) { console.error(`the experiment cannot be continued:\n  ${problems.join("\n  ")}`); process.exit(1); }
  } else if (freshEnvelopeRequired(cmd) && (await ledger(`experiment-${vars.MIRA_THINK_EXPERIMENT_ID}`, true)).runs.length) throw new Error("use a fresh experiment id");
  if (cmd === "product-pilot") {
    // The month's pilot envelope may already hold runs (release redeploys): none may be open, and none may carry unknown spend, because an
    // unreconciled row in the shared envelope refuses every new Think reservation until an operator reconciles it.
    const env = openRuns(await ledger(`experiment-${vars.MIRA_THINK_EXPERIMENT_ID}`, true), `envelope ${vars.MIRA_THINK_EXPERIMENT_ID}`);
    if (env.active.length || env.unreconciled.length) { console.error(`the pilot envelope is not quiescent:\n  ${[...env.active, ...env.unreconciled].join("\n  ")}`); process.exit(1); }
  }
  if (cmd !== "product-echo") secretCheck(cmd);
  console.log(`specialist (MIRA_THINK_SPECIALIST_ENABLED): ${vars.MIRA_THINK_SPECIALIST_ENABLED === "true" ? "ENABLED (evaluation arm)" : "disabled"}`);
  // kr-sol-1 (evaluation-only, product-think on company-test, checked above): --knowledge-search <readiness report>. The report must be ready
  // and belong to this experiment; the variable and the namespace binding go into a derived config used for this deploy only.
  let knowledgeSearch;
  const derived = `wrangler.knowledge-eval.${T.env}.jsonc`; // beside wrangler.jsonc (the scripts run from the repository root)
  if (flags.includes("--knowledge-search")) {
    const report = JSON.parse(readFileSync(opt("--knowledge-search"), "utf8"));
    const problems = knowledgeSearchProblems(report, vars.MIRA_THINK_EXPERIMENT_ID);
    if (problems.length) { console.error(`knowledge search refused; nothing deployed:\n  ${problems.join("\n  ")}`); process.exit(1); }
    knowledgeSearch = report.workerConfig;
    writeFileSync(derived, JSON.stringify(knowledgeDeployConfig(parseJsonc(readFileSync("wrangler.jsonc", "utf8")), T.env, report.namespace, knowledgeSearch), null, 2));
    configArgs = ["--config", derived];
    console.log(`knowledge search: ENABLED (evaluation arm) instance ${knowledgeSearch.instance} in namespace ${report.namespace}, ${knowledgeSearch.indexedKeys.length} approved keys`);
  } else console.log("knowledge search: disabled");
  let version;
  try { version = deploy(vars, !LIVE_MODES.has(cmd)); } finally { if (configArgs.length) rmSync(derived, { force: true }); configArgs = []; }
  await verify(cmd, { version, specialist: vars.MIRA_THINK_SPECIALIST_ENABLED === "true", knowledgeSearch, ...(cmd === "product-echo" ? {} : { experimentId: vars.MIRA_THINK_EXPERIMENT_ID, capUsd: vars.MIRA_THINK_EXPERIMENT_CAP_USD, model: vars.MIRA_THINK_MODEL, billing: vars.MIRA_THINK_BILLING }),
    writerRunUsd: vars.MIRA_BUDGET_RUN_USD, writerCaseUsd: vars.MIRA_BUDGET_TASK_USD });
} else if (cmd === "shutdown") {
  if (!flags.includes("--confirm")) throw new Error("Emergency shutdown requires explicit authorization and --confirm.");
  await preflight(); // the target compatibility decision applies to the emergency path too (quiescence does not)
  await emergencyEcho(deploy, verify);
  console.log("Emergency runtime shutdown verified. Financial closure remains unverified; retain and reconcile the original experiment ledger separately.");
} else {
  console.log("usage: npm run mode:status | npm run mode:live -- --confirm | npm run mode:think -- --confirm --experiment <id> --cap-usd <n> | npm run mode:echo | node scripts/mode.mjs shutdown --confirm\n"
    + "       node scripts/mode.mjs <status|product-config|product-echo|product-think|product-live|shutdown> [...] --env company-dev --profile company [--dry-run]");
  process.exit(1);
}
