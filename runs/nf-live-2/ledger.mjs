// nf-live-2 accounting snapshot (read-only, metadata only): company-test Product activity, the nf-live-2 experiment ledger and the deployed
// status. Writes runs/nf-live-2/ledger-<label>.json and never overwrites; prints a one-line summary. The admin and Studio tokens are read from
// %USERPROFILE%\.mira\company-test\ exactly as scripts/mode.mjs reads them, and are never printed.
//   node runs/nf-live-2/ledger.mjs <label>        e.g. after-C, after-B, after-A, final
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolveTarget, parseJsonc, tokenPaths } from "../../scripts/lib/mode-vars.mjs";

const label = process.argv[2];
if (!/^[a-z0-9-]{1,30}$/.test(label ?? "")) { console.error("label required"); process.exit(2); }
const file = new URL(`./ledger-${label}.json`, import.meta.url);
if (existsSync(file)) { console.error(`ledger-${label}.json exists; evidence is never overwritten`); process.exit(2); }
const r = resolveTarget("status", ["--env", "company-test", "--profile", "company"], { environ: process.env, home: homedir(), config: parseJsonc(readFileSync("wrangler.jsonc", "utf8")) });
if (r.problems.length) { console.error(r.problems.join("\n")); process.exit(1); }
const T = r.target, paths = tokenPaths(T, homedir());
const read = async (path, kind) => {
  const x = await fetch(T.base + path, { signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${readFileSync(paths[kind], "utf8").trim()}` } });
  return { status: x.status, body: await x.json().catch(() => null) };
};
const snap = { label, at: new Date().toISOString(), status: await read("/api/studio/status", "studio"),
  activity: await read("/api/admin/product/activity", "admin"), experiment: await read("/api/admin/ledger/experiment-nf-live-2", "admin") };
writeFileSync(file, JSON.stringify(snap, null, 2) + "\n");
const runs = snap.experiment.body?.runs ?? [], s = snap.status.body ?? {};
const spent = runs.reduce((n, x) => n + (Number.isFinite(x.spentUsd) ? x.spentUsd : 0), 0);
console.log(`${label}: version ${s.version}, experiment ${s.thinkExperiment?.id ?? "none"}, specialist ${s.thinkSpecialistEnabled}, runs ${runs.length}, ` +
  `settled $${spent.toFixed(4)} of $0.30, open ${runs.filter((x) => !x.settled).length}, unresolved ${runs.filter((x) => x.unreconciled || x.uncertain).length}, ` +
  `product active ${snap.activity.body?.active?.length ?? "unknown"}`);
