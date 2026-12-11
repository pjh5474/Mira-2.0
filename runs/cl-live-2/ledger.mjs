// cl-live-2: read the pilot envelope's utility runs (company-test admin route, same target and token resolution as mode.mjs). Read-only.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { parseJsonc, resolveTarget } from "../../scripts/lib/mode-vars.mjs";
const r = resolveTarget("status", ["--env", "company-test", "--profile", "company"], { environ: process.env, home: homedir(), config: parseJsonc(readFileSync("wrangler.jsonc", "utf8")) });
if (r.problems.length) { console.error(r.problems.join("\n")); process.exit(1); }
const T = r.target;
const admin = readFileSync(T.tokens.admin, "utf8").trim();
const res = await fetch(T.base + "/api/admin/ledger/experiment-pilot-2026-12", { headers: { authorization: `Bearer ${admin}` } });
const led = await res.json();
const runs = (led.runs ?? led.state?.runs ?? []).filter((x) => /^(organize|title):/.test(x.label ?? ""));
console.log(res.status, "utility runs:", runs.length, "spent:", runs.reduce((n, x) => n + (x.spentUsd ?? 0), 0).toFixed(6), "unsettled:", runs.filter((x) => !x.settled).length,
  "unreconciled:", runs.filter((x) => x.unreconciled).length, "failed:", runs.filter((x) => x.outcome === "failed").length);
for (const x of runs.slice(-8)) console.log(x.label.split(":")[0], x.reservedUsd, x.spentUsd, x.outcome, x.note ?? "");
