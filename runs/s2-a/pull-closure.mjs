// Read-only capture of the S2-A paid CLOSURE re-review (prefix cl-; pass the run id explicitly); adapted from pull-paid.mjs. Original header:
// Read-only capture of the S2-A paid review (GETs, R2 reads, container inventory). Adapted from runs/s1-acceptance/pull-paid.mjs:
// same calls, output under runs/s2-a, and intermediates (the rendered PDF) also read from R2 and hash-checked against the run record.
// usage: node runs/s2-a/pull-paid.mjs <caseId> [runId]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
const B = "https://mira-dev.warwarsn.workers.dev", D = "runs/s2-a", P = "cl";
const [C, RID] = process.argv.slice(2);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, tok, out, raw) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + tok } }); const b = Buffer.from(await r.arrayBuffer()); if (out) writeFileSync(`${D}/${out}`, b); if (!r.ok) console.log("HTTP", r.status, p); return raw ? b : JSON.parse(b.toString("utf8")); };
const view = await get(`/api/studio/cases/${C}`, st, `${P}-case.json`);
const led = await get(`/api/admin/ledger/${C}`, ad, `${P}-case-ledger.json`);
const judges = view.runs.filter((r) => r.role === "judge" && !r.simulated);
const R = RID ?? judges.at(-1)?.runId;
console.log("all runs in case:", view.runs.map((r) => `${r.role} ${r.runId} ${r.status} ${r.outcome} sim=${r.simulated}`).join("; "));
const runView = await get(`/api/studio/cases/${C}/runs/${R}`, st, `${P}-run-view.json`);
const rec = await get(`/api/tasks/${R}`, ad, `${P}-run-record.json`);
mkdirSync(`${D}/${P}-artifacts`, { recursive: true }); mkdirSync(`${D}/${P}-intermediate`, { recursive: true });
for (const a of rec.artifacts ?? []) {
  let b;
  if (a.kind === "deliverable") b = await get(`/api/studio/cases/${C}/runs/${R}/artifacts/${encodeURIComponent(a.name)}`, st, `${P}-artifacts/${a.name}`, true);
  else { const f = `${D}/${P}-intermediate/${a.name}`; execSync(`npx wrangler r2 object get "mira-files-dev/runs/${R}/intermediate/${a.name}" --remote --file "${f}"`, { stdio: "ignore" }); b = readFileSync(f); }
  console.log(a.kind, a.name, a.size, sha(b) === a.sha256 ? "sha OK" : "SHA MISMATCH " + sha(b));
}
execSync(`npx wrangler r2 object get "mira-files-dev/runs/${R}/trace/session-0.jsonl" --remote --file ${D}/${P}-trace.jsonl`, { stdio: "ignore" });
const inv = execSync("npx wrangler containers instances a37f9877b2fe4248b2017440765a52f5 --json", { stdio: ["ignore", "pipe", "ignore"] }).toString();
writeFileSync(`${D}/${P}-container-inventory.json`, inv);
const list = (() => { const j = JSON.parse(inv); return Array.isArray(j) ? j : j.instances ?? []; })();
const entry = led.runs.find((r) => r.runId === R);
console.log(JSON.stringify({ runId: R, status: runView.status, outcome: runView.outcome, elapsedMs: runView.elapsedMs, usage: runView.usage, guard: runView.guard,
  ledger: { reservedUsd: entry?.reservedUsd, spentUsd: entry?.spentUsd, settled: entry?.settled, uncertain: entry?.uncertain, unreconciled: entry?.unreconciled },
  caseBudget: view.budget, inputNames: entry?.inputNames, reviewInputs: entry?.reviewInputs, recInputs: (rec.inputs ?? []).map((i) => `${i.name} ${i.sha256 ?? i.expectedSha256} ${i.role ?? ""}`),
  findingsStatus: runView.findingsStatus, findingsError: runView.findingsError, claimed: runView.reviewBasisClaimed, conflict: runView.reviewBasisConflict, coverage: runView.reviewCoverage,
  containers: list.length, live: list.filter((x) => x.state !== "inactive").map((x) => `${x.name}:${x.state}`) }, null, 1));
