// Task A evidence pull (read-only). usage: node runs/taska-pull.mjs <caseId> <experimentId> <dir> <prefix>
import { readFileSync, writeFileSync } from "node:fs";
const B = "https://mira-dev.warwarsn.workers.dev";
const [caseId, exp, dir, prefix] = process.argv.slice(2);
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, tok, out) => {
  const r = await fetch(B + p, { headers: { authorization: "Bearer " + tok } });
  const t = await r.text();
  writeFileSync(`${dir}/${prefix}-${out}`, t);
  try { return JSON.parse(t); } catch { return t; }
};
await get(`/api/studio/cases/${caseId}`, st, "case.json");
await get(`/api/admin/ledger/${caseId}`, ad, "case-ledger.json");
await get(`/api/admin/ledger/experiment-${exp}`, ad, "experiment-ledger.json");
await get(`/api/studio/cases/${caseId}/ask/history`, st, "history.json");
await get(`/api/studio/cases/${caseId}/ask/transcript?last=100`, st, "transcript.json");
await get(`/api/studio/cases/${caseId}/document-production`, st, "proposals.json");
await get(`/api/admin/think/${caseId}/requests`, ad, "model-requests.json");
await get(`/api/studio/status`, st, "status.json");
console.log("pulled", caseId, exp, prefix);
