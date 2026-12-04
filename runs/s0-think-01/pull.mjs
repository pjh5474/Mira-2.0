// Read-only capture of one S0 envelope. GET requests plus `wrangler containers instances`.
// usage: node runs/s0-think-01/pull.mjs <prefix a|b|c> <caseId> <experimentId>
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
const B = "https://mira-dev.warwarsn.workers.dev", D = "runs/s0-think-01";
const [P, C, EXP] = process.argv.slice(2);
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, tok, out) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + tok } }); const t = await r.text(); if (out) writeFileSync(`${D}/${P}-${out}`, t); if (!r.ok) console.log("HTTP", r.status, p); try { return JSON.parse(t); } catch { return t; } };
const view = await get(`/api/studio/cases/${C}`, st, "case.json");
const led = await get(`/api/admin/ledger/${C}`, ad, "case-ledger.json");
const xled = await get(`/api/admin/ledger/experiment-${EXP}`, ad, "experiment-ledger.json");
await get(`/api/studio/cases/${C}/ask/history`, st, "history.json");
await get(`/api/studio/cases/${C}/ask/transcript?last=50`, st, "transcript.json");
await get(`/api/admin/think/${C}/requests`, ad, "model-requests.json");
await get(`/api/studio/status`, st, "status-now.json");
const think = (led.runs ?? []).filter((r) => r.role === "think");
for (const [i, r] of think.entries()) await get(`/api/studio/cases/${C}/ask/${r.runId}/reply`, st, `reply-${i + 1}.json`);
console.log("case runs:", JSON.stringify((led.runs ?? []).map(({ runId, role, reservedUsd, spentUsd, settled, unreconciled, outcome, uncertain }) => ({ runId, role, reservedUsd, spentUsd, settled, unreconciled, outcome, uncertain }))));
console.log("experiment runs:", JSON.stringify((xled.runs ?? []).map(({ runId, reservedUsd, spentUsd, settled, outcome, uncertain, unreconciled }) => ({ runId, reservedUsd, spentUsd, settled, outcome, uncertain, unreconciled }))));
console.log("case budget:", JSON.stringify(view.budget));
try {
  const inv = execSync("npx wrangler containers instances a37f9877b2fe4248b2017440765a52f5 --json", { stdio: ["ignore", "pipe", "ignore"] }).toString();
  writeFileSync(`${D}/${P}-container-inventory.json`, inv);
  const j = JSON.parse(inv); const l = Array.isArray(j) ? j : (j.instances ?? []);
  console.log("container instances:", l.length, "non-inactive:", l.filter((x) => x.state !== "inactive").map((x) => x.name + ":" + x.state).join(", ") || "none");
} catch (e) { console.log("container inventory failed:", e.message.split("\n")[0]); }
