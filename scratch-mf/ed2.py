p="scripts/lib/mode-vars.mjs"; t=open(p,encoding="utf8",newline="").read().replace("\r\n","\n")
i=t.index("/** The accounting rows that are still open")
t=t[:i]+'''/** Accounting rows in a ledger view (any role; case or experiment envelope). `active` = unsettled: a mode switch must wait for them. `unreconciled` = settled with unknown spend: reported, not blocking. */
export function openRuns(ledgerView, label) {
  const runs = ledgerView?.runs ?? [];
  const tag = (r) => `${label} / ${r.role} ${String(r.runId).slice(-8)}`;
  return { active: runs.filter((r) => !r.settled).map(tag), unreconciled: runs.filter((r) => r.settled && (r.uncertain || r.unreconciled)).map(tag) };
}
'''
open(p,"w",encoding="utf8",newline="").write(t)

p="scripts/mode.mjs"; t=open(p,encoding="utf8",newline="").read().replace("\r\n","\n")
t=t.replace('import { modeVars, violations } from "./lib/mode-vars.mjs";','import { modeVars, openRuns, violations } from "./lib/mode-vars.mjs";')
t=t.replace('''const get = async (path) => {''','''const admin = () => { try { return readFileSync("runs/.admin-token", "utf8").trim(); } catch { throw new Error("runs/.admin-token not found"); } };
const getAdmin = async (path) => { const r = await fetch(BASE + path, { headers: { authorization: `Bearer ${admin()}` } }); if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r.json(); };
const get = async (path) => {''',1)
# verify with expectations and consecutive matches
i=t.index("/** After every deploy the deployed status must match")
j=t.index("function deploy(vars)")
t=t[:i]+'''/**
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

'''+t[j:]
# deploy captures version id
i=t.index("function deploy(vars)"); j=t.index("async function activeRuns()")
t=t[:i]+'''/** Deploys and returns the version id wrangler reports ("Current Version ID"). Output is shown as it is; secrets are never passed on the command line. */
function deploy(vars) {
  const args = ["wrangler", "deploy", "--env", "dev", ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])];
  const r = spawnSync("npx", args, { encoding: "utf8", shell: true });
  process.stdout.write(r.stdout ?? ""); process.stderr.write(r.stderr ?? "");
  if (r.status !== 0) { console.error("deploy failed; the previous deployment is unchanged"); process.exit(1); }
  const m = /Current Version ID:\s*([0-9a-f-]{8,})/i.exec((r.stdout ?? "") + (r.stderr ?? ""));
  if (!m) { console.error("could not read the deployed version id from the wrangler output; refusing to treat the deployment as verified"); process.exit(1); }
  return m[1];
}

'''+t[j:]
# activeRuns from ledgers
i=t.index("async function activeRuns()"); j=t.index('if (cmd === "status")')
t=t[:i]+'''/**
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

'''+t[j:]
t=t.replace('  deploy(modeVars("live"));\n  await verify("live", await status());','  const version = deploy(modeVars("live"));\n  await verify("live", await status(), { version });')
t=t.replace('  deploy(vars);\n  await verify("think", await status());','  const version = deploy(vars);\n  await verify("think", await status(), { version, experimentId: vars.MIRA_THINK_EXPERIMENT_ID, capUsd: vars.MIRA_THINK_EXPERIMENT_CAP_USD });')
i=t.index('} else if (cmd === "echo") {'); j=t.index("} else {\n  console.log(\"usage:")
t=t[:i]+'''} else if (cmd === "echo") {
  const current = await get("/api/studio/status").catch(() => null);
  const open = await activeRuns(current).catch((e) => { console.error("could not check open accounting: " + e.message); return null; });
  if (open === null && !flags.includes("--force")) { console.error("use --force to restore echo mode without proof that nothing is active"); process.exit(1); }
  if (open && open.unreconciled.length) console.log("note: settled requests with unknown spend (reconcile them separately):\n  " + open.unreconciled.join("\n  "));
  if (open && open.active.length && !flags.includes("--force")) { console.error(`open accounting would be cut off by switching to echo (active container runs would be rebuilt as echo objects; Think requests may still be settling):\n  ${open.active.join("\n  ")}\nWait for them to finish or abort them, or use --force.`); process.exit(1); }
  const version = deploy(modeVars("echo"));
  await verify("echo", await status(), { version });
'''+t[j:]
open(p,"w",encoding="utf8",newline="").write(t)
