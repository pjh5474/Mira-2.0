// Starts ONE owner-authorized Writer run for an exact proposal ID and digest through the Studio confirmation route, then waits for
// terminal settlement. Never retries. usage: node runs/taska-writer-run.mjs <caseId> <proposalId> <sha256> <dir> <label>
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const B = "https://mira-dev.warwarsn.workers.dev";
const [caseId, proposalId, sha256, dir, label] = process.argv.slice(2);
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const marker = `${dir}/${label}-start.json`;
if (existsSync(marker)) { console.error("this Writer start was already sent; not sending again"); process.exit(1); }
const get = async (p, tok) => JSON.parse(await (await fetch(B + p, { headers: { authorization: "Bearer " + tok } })).text());
const listed = (await get(`/api/studio/cases/${caseId}/document-production`, st)).proposals.find((p) => (p.proposalId ?? p.runId) === proposalId);
if (!listed || listed.sha256 !== sha256 || listed.state !== "pending" || listed.started) {
  console.error("proposal is not pending with the exact digest; nothing sent", JSON.stringify(listed && { sha256: listed.sha256, state: listed.state }));
  process.exit(1);
}
const sentAt = Date.now();
const r = await fetch(`${B}/api/studio/cases/${caseId}/document-production/${proposalId}`, { method: "POST",
  headers: { authorization: "Bearer " + st, "content-type": "application/json" }, body: JSON.stringify({ sha256, reviewed: true, confirmPaid: true }) });
const start = { sentAt, status: r.status, body: JSON.parse(await r.text()) };
writeFileSync(marker, JSON.stringify(start, null, 2) + "\n", { flag: "wx" });
console.log("start", r.status, JSON.stringify(start.body));
if (r.status !== 202) process.exit(1);
const runId = start.body.runId;
const deadline = Date.now() + 40 * 60_000;
let run, ledger;
for (;;) {
  await new Promise((res) => setTimeout(res, 15000));
  ledger = await get(`/api/admin/ledger/${caseId}`, ad);
  run = ledger.runs.find((x) => x.runId === runId);
  if (run?.settled) break;
  if (Date.now() > deadline) { console.error("not settled within 40 minutes; state saved"); break; }
}
writeFileSync(`${dir}/${label}-case-ledger.json`, JSON.stringify(ledger, null, 2) + "\n");
const record = await (await fetch(`${B}/api/studio/cases/${caseId}/runs/${runId}`, { headers: { authorization: "Bearer " + st } })).text();
writeFileSync(`${dir}/${label}-run.json`, record);
const j = JSON.parse(record);
console.log(JSON.stringify({ runId, settled: run?.settled, outcome: run?.outcome, spentUsd: run?.spentUsd, reservedUsd: run?.reservedUsd, uncertain: run?.uncertain,
  status: j.status, artifacts: (j.artifacts ?? []).map((a) => [a.name, a.kind, a.size, a.sha256?.slice(0, 12)]), verificationOk: j.verification?.ok, elapsedMs: Date.now() - sentAt }));
