// Owner-operated runtime mode control for the private dev deployment (mira-dev). The Studio itself can NEVER change the mode.
//   npm run mode:status            show what is deployed (no secrets)
//   npm run mode:live -- --confirm enable the real model runtime (paid) for a controlled experiment
//   npm run mode:think -- --confirm --experiment <id> --cap-usd <n>   enable ONLY the Think Project Agent (Workers AI, billed) inside a declared experiment envelope;
//                                  the runtime is set to echo and paid Claude execution to false EXPLICITLY, then verified
//   npm run mode:echo              restore echo mode and disable paid execution (refuses while a run is active unless --force)
// The deployment is `wrangler deploy --env dev` with vars overridden on the command line; wrangler.jsonc keeps echo/false as defaults.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { modeVars, violations } from "./lib/mode-vars.mjs";

const BASE = process.env.MIRA_BASE || "https://mira-dev.warwarsn.workers.dev";
const [cmd, ...flags] = process.argv.slice(2);
const studio = () => { try { return readFileSync("runs/.studio-token", "utf8").trim(); } catch { throw new Error("runs/.studio-token not found"); } };
const get = async (path) => { const r = await fetch(BASE + path, { headers: { authorization: `Bearer ${studio()}` } }); if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r.json(); };

async function status() {
  const s = await get("/api/studio/status");
  console.log(`runtime:        ${s.runtime === "claude" ? "LIVE AI (paid)" : "echo (simulated, no cost)"}`);
  console.log(`paid execution: ${s.paidExecution ? "ENABLED" : "disabled"}`);
  console.log(`writer model:   ${s.writerModel}   judge model: ${s.judgeModel}   judge enabled: ${s.judgeEnabled}`);
  console.log(`turn cap: ${s.maxTurns}   tools: ${s.toolProfile}   snapshot seeding (experimental): ${s.snapshotSeeding}`);
  console.log(`budget (estimates, not hard caps): per run $${s.budget.perRunUsd}, per case $${s.budget.perCaseUsd}, min start $${s.budget.minStartUsd}`);
  console.log(`model credentials configured: ${s.modelCredentialsConfigured}`);
  console.log(`think agent: ${s.thinkEnabled ? "ENABLED (Workers AI, billed)" : "disabled"}   model: ${s.thinkModel}   budget per case: $${s.thinkBudgetUsd}   experiment: ${s.thinkExperiment ? s.thinkExperiment.id + " cap $" + s.thinkExperiment.capUsd : "none"}`);
  return s;
}

/** After every deploy the deployed status must match the mode; any violation is reported loudly and exits non-zero. */
async function verify(mode, first) {
  // A new version can take up to a minute to serve every request: re-read the status until it matches or two minutes have passed.
  let s = first, v = violations(mode, s);
  for (let i = 0; v.length && i < 12; i++) { await new Promise((r) => setTimeout(r, 10000)); s = await get("/api/studio/status"); v = violations(mode, s); }
  if (v.length) {
    console.error("DEPLOYED CONFIGURATION VIOLATES THE " + mode.toUpperCase() + " MODE:");
    for (const x of v) console.error("  " + x);
    console.error("Run: npm run mode:echo");
    process.exit(1);
  }
  console.log("verified: runtime=" + s.runtime + ", paid Claude execution=" + (s.paidExecution ? "ON" : "off") + ", Think=" + (s.thinkEnabled ? "ON" : "off"));
}

function deploy(vars) {
  const args = ["wrangler", "deploy", "--env", "dev", ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])];
  const r = spawnSync("npx", args, { stdio: "inherit", shell: true });
  if (r.status !== 0) { console.error("deploy failed; the previous deployment is unchanged"); process.exit(1); }
}

async function activeRuns() {
  const out = [];
  for (const c of (await get("/api/studio/cases")).cases.filter((x) => /^case-/.test(x.id))) {
    const v = await get(`/api/studio/cases/${c.id}`);
    for (const r of v.runs) if (!r.finished && r.status !== "unknown") out.push(`${c.title} / ${r.role} ${String(r.runId).slice(-8)} (${r.status})`);
  }
  return out;
}

if (cmd === "status") await status();
else if (cmd === "live") {
  if (!flags.includes("--confirm")) { console.log("This enables REAL, PAID model execution on mira-dev (Claude via AI Gateway BYOK). Re-run with --confirm to proceed.\nIt does not start any run; runs are started from the Studio, each with its own confirmation. Restore with: npm run mode:echo"); process.exit(1); }
  deploy(modeVars("live"));
  await verify("live", await status());
  await status();
  console.log("\nLIVE mode is on. Remember to restore echo mode when the experiment is finished: npm run mode:echo");
} else if (cmd === "think") {
  if (!flags.includes("--confirm")) { console.log("This enables the Think Project Agent (Workers AI model calls, BILLED per token) on mira-dev. The runtime stays echo: no Claude Code run can start.\nIt needs the AI binding in wrangler.jsonc and an approved experiment plan. It starts nothing by itself. Re-run with --confirm. Restore with: npm run mode:echo"); process.exit(1); }
  const opt = (n) => { const k = process.argv.indexOf(n); return k >= 0 ? process.argv[k + 1] : undefined; };
  let vars;
  try { vars = modeVars("think", { experimentId: opt("--experiment"), capUsd: opt("--cap-usd") }); } catch (e) { console.error(e.message); process.exit(1); }
  deploy(vars);
  await verify("think", await status());
  console.log("\nTHINK mode is on (runtime echo). Restore the safe configuration when the experiment ends: npm run mode:echo");
} else if (cmd === "echo") {
  const active = await activeRuns().catch(() => null);
  if (active === null && !flags.includes("--force")) { console.error("could not check for active runs; use --force to restore echo mode anyway"); process.exit(1); }
  if (active && active.length && !flags.includes("--force")) { console.error(`active runs would be rebuilt as echo objects while their containers still run:\n  ${active.join("\n  ")}\nWait for them to finish or abort them, or use --force.`); process.exit(1); }
  deploy(modeVars("echo"));
  await verify("echo", await status());
} else {
  console.log("usage: npm run mode:status | npm run mode:live -- --confirm | npm run mode:think -- --confirm --experiment <id> --cap-usd <n> | npm run mode:echo [-- --force]");
  process.exit(1);
}
