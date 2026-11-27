// Owner-operated runtime mode control for the private dev deployment (mira-dev). The Studio itself can NEVER change the mode.
//   npm run mode:status            show what is deployed (no secrets)
//   npm run mode:live -- --confirm enable the real model runtime (paid) for a controlled experiment
//   npm run mode:think -- --confirm --experiment <id> --cap-usd <n> [--model openai/gpt-6-luna --byok-alias <name>]   enable ONLY the Think Project Agent (Workers AI, billed) inside a declared experiment envelope;
//                                  the runtime is set to echo and paid Claude execution to false EXPLICITLY, then verified
//   npm run mode:echo              restore echo mode and disable paid execution (refuses while a run is active unless --force)
// The deployment is `wrangler deploy --env dev` with vars overridden on the command line; wrangler.jsonc keeps echo/false as defaults.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { modeVars, openRuns, violations } from "./lib/mode-vars.mjs";

const BASE = process.env.MIRA_BASE || "https://mira-dev.warwarsn.workers.dev";
const [cmd, ...flags] = process.argv.slice(2);
const studio = () => { try { return readFileSync("runs/.studio-token", "utf8").trim(); } catch { throw new Error("runs/.studio-token not found"); } };
const admin = () => { try { return readFileSync("runs/.admin-token", "utf8").trim(); } catch { throw new Error("runs/.admin-token not found"); } };
const getAdmin = async (path) => { const r = await fetch(BASE + path, { headers: { authorization: `Bearer ${admin()}` } }); if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r.json(); };
const get = async (path) => { const r = await fetch(BASE + path, { headers: { authorization: `Bearer ${studio()}` } }); if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r.json(); };

async function status() {
  const s = await get("/api/studio/status");
  console.log(`runtime:        ${s.runtime === "claude" ? "LIVE AI (paid)" : "echo (simulated, no cost)"}`);
  console.log(`paid execution: ${s.paidExecution ? "ENABLED" : "disabled"}`);
  console.log(`writer model:   ${s.writerModel}   judge model: ${s.judgeModel}   judge enabled: ${s.judgeEnabled}`);
  console.log(`turn cap: ${s.maxTurns}   tools: ${s.toolProfile}   snapshot seeding (experimental): ${s.snapshotSeeding}`);
  console.log(`budget (estimates, not hard caps): per run $${s.budget.perRunUsd}, per case $${s.budget.perCaseUsd}, min start $${s.budget.minStartUsd}`);
  console.log(`model credentials configured: ${s.modelCredentialsConfigured}`);
  console.log(`think agent: ${s.thinkEnabled ? "ENABLED (Workers AI, billed)" : "disabled"}   model: ${s.thinkModel}${s.thinkRoute ? " (" + s.thinkRoute + ")" : ""}   budget per case: $${s.thinkBudgetUsd}   experiment: ${s.thinkExperiment ? s.thinkExperiment.id + " cap $" + s.thinkExperiment.capUsd : "none"}`);
  return s;
}

/**
 * After every deploy the deployed status must match the mode AND the version just deployed (a same-mode redeploy cannot pass on the old version).
 * Two consecutive matching reads are required; any persistent mismatch is reported loudly and exits non-zero.
 */
async function verify(mode, first, expect = {}) {
  let s = first, v = violations(mode, s, expect), okReads = v.length ? 0 : 1;
  for (let i = 0; i < 18 && (v.length || okReads < 2); i++) {
    await new Promise((r) => setTimeout(r, 8000));
    s = await get("/api/studio/status"); v = violations(mode, s, expect);
    okReads = v.length ? 0 : okReads + 1;
  }
  if (v.length) {
    console.error("DEPLOYED CONFIGURATION VIOLATES THE " + mode.toUpperCase() + " MODE:");
    for (const x of v) console.error("  " + x);
    console.error("Run: npm run mode:echo");
    process.exit(1);
  }
  console.log("verified: version=" + (s.version ?? "n/a") + ", runtime=" + s.runtime + ", paid Claude execution=" + (s.paidExecution ? "ON" : "off") + ", Think=" + (s.thinkEnabled ? "ON" : "off"));
}

/** Deploys and returns the version id wrangler reports ("Current Version ID"). Output is shown as it is; secrets are never passed on the command line. */
function deploy(vars) {
  const args = ["wrangler", "deploy", "--env", "dev", ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])];
  const r = spawnSync("npx", args, { encoding: "utf8", shell: true });
  process.stdout.write(r.stdout ?? ""); process.stderr.write(r.stderr ?? "");
  if (r.status !== 0) { console.error("deploy failed; the previous deployment is unchanged"); process.exit(1); }
  const m = /Current Version ID:\s*([0-9a-f-]{8,})/i.exec((r.stdout ?? "") + (r.stderr ?? ""));
  if (!m) { console.error("could not read the deployed version id from the wrangler output; refusing to treat the deployment as verified"); process.exit(1); }
  return m[1];
}

/**
 * Open accounting in EVERY case ledger (all roles: Writer/Judge/Revision, utility, Think) and in the Think experiment envelope, read from the
 * ledgers themselves (not from run views). Returns { active, unreconciled }. The Studio case list is capped at 200 index entries; a longer list is refused.
 */
async function activeRuns(s) {
  const list = (await get("/api/studio/cases")).cases.filter((x) => /^case-/.test(x.id));
  if (list.length >= 200) throw new Error("the case list is at its 200-entry cap; open accounting cannot be proven absent");
  const out = { active: [], unreconciled: [] };
  const add = (r) => { out.active.push(...r.active); out.unreconciled.push(...r.unreconciled); };
  for (const c of list) add(openRuns(await getAdmin(`/api/admin/ledger/${c.id}`), c.title));
  if (s?.thinkExperiment?.id) add(openRuns(await getAdmin(`/api/admin/ledger/experiment-${s.thinkExperiment.id}`).catch(() => ({ runs: [] })), `experiment ${s.thinkExperiment.id}`));
  return out;
}

if (cmd === "status") await status();
else if (cmd === "live") {
  if (!flags.includes("--confirm")) { console.log("This enables REAL, PAID model execution on mira-dev (Claude via AI Gateway BYOK). Re-run with --confirm to proceed.\nIt does not start any run; runs are started from the Studio, each with its own confirmation. Restore with: npm run mode:echo"); process.exit(1); }
  const version = deploy(modeVars("live"));
  await verify("live", await status(), { version });
  await status();
  console.log("\nLIVE mode is on. Remember to restore echo mode when the experiment is finished: npm run mode:echo");
} else if (cmd === "think") {
  if (!flags.includes("--confirm")) { console.log("This enables the Think Project Agent (Workers AI model calls, BILLED per token) on mira-dev. The runtime stays echo: no Claude Code run can start.\nIt needs the AI binding in wrangler.jsonc and an approved experiment plan. It starts nothing by itself. Re-run with --confirm. Restore with: npm run mode:echo"); process.exit(1); }
  const opt = (n) => { const k = process.argv.indexOf(n); return k >= 0 ? process.argv[k + 1] : undefined; };
  let vars;
  try { vars = modeVars("think", { experimentId: opt("--experiment"), capUsd: opt("--cap-usd"), model: opt("--model"), byokAlias: opt("--byok-alias") }); } catch (e) { console.error(e.message); process.exit(1); }
  const version = deploy(vars);
  await verify("think", await status(), { version, experimentId: vars.MIRA_THINK_EXPERIMENT_ID, capUsd: vars.MIRA_THINK_EXPERIMENT_CAP_USD, model: vars.MIRA_THINK_MODEL });
  console.log("\nTHINK mode is on (runtime echo). Restore the safe configuration when the experiment ends: npm run mode:echo");
} else if (cmd === "echo") {
  const current = await get("/api/studio/status").catch(() => null);
  const open = await activeRuns(current).catch((e) => { console.error("could not check open accounting: " + e.message); return null; });
  if (open === null && !flags.includes("--force")) { console.error("use --force to restore echo mode without proof that nothing is active"); process.exit(1); }
  if (open && open.unreconciled.length) console.log("note: settled requests with unknown spend (reconcile them separately):\n  " + open.unreconciled.join("\n  "));
  if (open && open.active.length && !flags.includes("--force")) { console.error(`open accounting would be cut off by switching to echo (active container runs would be rebuilt as echo objects; Think requests may still be settling):\n  ${open.active.join("\n  ")}\nWait for them to finish or abort them, or use --force.`); process.exit(1); }
  const version = deploy(modeVars("echo"));
  await verify("echo", await status(), { version });
} else {
  console.log("usage: npm run mode:status | npm run mode:live -- --confirm | npm run mode:think -- --confirm --experiment <id> --cap-usd <n> | npm run mode:echo [-- --force]");
  process.exit(1);
}
