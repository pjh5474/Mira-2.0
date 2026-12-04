import { readFileSync, writeFileSync } from "node:fs";
const B = "https://mira-dev.warwarsn.workers.dev", D = "runs/cra-sim-orchard-01", C = "case-9955cc58-35e9-4b61-8344-7dcf1de7ca92";
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, tok, out) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + tok } }); const t = await r.text(); if (out) writeFileSync(`${D}/${out}`, t); return JSON.parse(t); };
const led = await get(`/api/admin/ledger/${C}`, ad, "writer-case-ledger.json");
const props = await get(`/api/studio/cases/${C}/document-production`, st, "writer-proposals.json");
const w = led.runs.filter((r) => r.role === "writer");
console.log(JSON.stringify(led.runs.map(({ runId, role, reservedUsd, spentUsd, settled, unreconciled, outcome, uncertain }) => ({ runId, role, reservedUsd, spentUsd, settled, unreconciled, outcome, uncertain }))));
console.log(props.proposals.map((p) => [p.state, p.productionRunId, p.started].join(" ")));
for (const r of w) {
  const rec = await get(`/api/tasks/${r.runId}`, ad, `writer-run-${r.runId}.json`);
  console.log(rec.status, rec.outcome, rec.containerRunning, JSON.stringify(rec.harness), rec.model, JSON.stringify(rec.usage ?? rec.cost ?? null));
  console.log((rec.artifacts || []).map((a) => `${a.kind} ${a.name} ${a.size} ${a.sha256}`).join("\n"));
  console.log(JSON.stringify({ guardMeta: rec.guardMeta, pending: rec.pending, ledgerPending: rec.ledgerPending, ledgerFailed: rec.ledgerFailed, inputs: rec.inputs?.map((i) => i.name + " " + i.sha256) }));
}
