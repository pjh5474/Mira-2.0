// node decide.mjs <versionId> <judgeRunId> <ids,comma> [instructions] -> revise body (UI decisionsFor logic)
import { readFileSync } from "node:fs";
const [v, judge, ids, instructions] = process.argv.slice(2);
const life = JSON.parse(readFileSync(new URL(`./life-${v}.json`, import.meta.url), "utf8"));
const rv = life.reviews.find((r) => r.runId === judge);
const want = new Set(ids.split(","));
const decisions = rv.findings.filter((f) => want.has(f.id)).map((f) => { const locs = f.affectedLocations ?? []; const fix = locs.flatMap((l, i) => l.correction ? [i] : []);
  return { id: f.id, decision: "accepted", ...(locs.length === 0 ? { modify: true } : fix.length ? { modify: fix } : {}) }; });
console.log(JSON.stringify({ judgeRunId: judge, findingsSha256: rv.findingsSha256, decisions, ...(instructions ? { instructions } : {}) }));
