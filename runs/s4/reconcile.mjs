// S4 read-only final reconciliation: every S4 case ledger and the Think experiment ledger (GET only), then a SHA-256 manifest of runs/s4.
//   node runs/s4/reconcile.mjs   -> runs/s4/final-reconciliation.json, runs/s4/evidence-manifest.sha256
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
const B = "https://mira-dev.warwarsn.workers.dev";
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, admin) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + (admin ? ad : st) } }); if (!r.ok) throw new Error(p + " HTTP " + r.status); return r.json(); };
const CASES = {
  "E1 H-REV-3-AMBIGUOUS": ["case-548a8c7c-5532-4935-ad8c-65aa3f3a08b1", "boundary"], "E2 H-REV-3-OVERFLOW": ["case-a37c87e2-0165-4e5c-af0d-cf39130e21ff", "boundary"],
  "L1 S4-J0-A": ["case-01b9386c-51e0-4213-a315-de593369e42e", "ck"], "L2 S4-J1-A": ["case-25e4012d-9039-4ef2-9fc8-beb2cf015357", "ck"],
  "L3 S4-J1-B": ["case-ebfd1f2a-1ee8-493a-89ca-cb65d8814e44", "ck"], "L4 S4-J0-B": ["case-202a3349-2ab5-4c1a-adfa-f5fad541c650", "ck"],
  "H-DE-VEILWATER (T1, L14, L15)": ["case-8162c894-8fe8-45f5-b669-96f66e16b8ec", "mixed"], "H-CTX-EMBERLINE (T2)": ["case-2ddb838f-fd8f-404d-9c00-2bca9895e82b", "think"],
  "L5 H-REV-2-SEDGECREST": ["case-27d3e6ec-3c63-4c0d-975a-9c93a82d3959", "integrated"], "L6 H-REV-3-EMBEDDED": ["case-e9574873-6d07-4052-8db1-77b6974b4cc6", "integrated"],
  "L7 H-REV-3-NO-MATCH": ["case-d465dffd-5f14-440b-9f0f-983ba24a0442", "integrated"], "L8-L12 H-RVS-DUSKMARSH": ["case-07e97fe8-5f73-4491-9c8b-8a062a2311a6", "integrated"],
  "L13 H-RVS-PROSPECTIVE": ["case-fb8f1fb8-3c02-48b5-9868-35df9cde47a2", "integrated"],
};
const blocks = { ck: 0, think: 0, integrated: 0, boundary: 0 }, rows = [];
let open = 0;
for (const [label, [id]] of Object.entries(CASES)) {
  const led = await get(`/api/admin/ledger/${id}`, true), v = await get(`/api/studio/cases/${id}`);
  for (const r of led.runs ?? []) {
    const block = r.role === "think" ? "think" : CASES[label][1] === "mixed" ? "integrated" : CASES[label][1];
    if (!r.settled || r.uncertain || r.unreconciled) open++;
    blocks[block] += r.spentUsd ?? 0;
    rows.push({ case: label, caseId: id, runId: r.runId, role: r.role, block, reservedUsd: r.reservedUsd, spentUsd: r.spentUsd, settled: r.settled, uncertain: !!r.uncertain, unreconciled: !!r.unreconciled, outcome: r.outcome ?? null });
  }
  if (v.budget.reservedUsd !== 0 || v.budget.unreconciled) open++;
  console.log(`${label.padEnd(32)} runs ${String((led.runs ?? []).length).padStart(2)}  spent $${v.budget.spentUsd.toFixed(6)}  reserved $${v.budget.reservedUsd}  unreconciled ${v.budget.unreconciled}`);
}
const x = await get("/api/admin/ledger/experiment-s4-think-01", true);
const xs = (x.runs ?? []).reduce((a, r) => a + r.spentUsd, 0); if ((x.runs ?? []).some((r) => !r.settled || r.uncertain)) open++;
const status = await get("/api/studio/status");
const total = blocks.ck + blocks.think + blocks.integrated;
const out = { at: new Date().toISOString(), deployment: { version: status.version, runtime: status.runtime, paidExecution: status.paidExecution, thinkEnabled: status.thinkEnabled, thinkExperiment: status.thinkExperiment },
  blocks: { companyKnowledge: { spentUsd: +blocks.ck.toFixed(6), limitUsd: 4 }, think: { spentUsd: +blocks.think.toFixed(6), experimentLedgerUsd: +xs.toFixed(6), limitUsd: 0.3 }, integrated: { spentUsd: +blocks.integrated.toFixed(6), limitUsd: 5 }, boundary: { spentUsd: blocks.boundary, limitUsd: 0 } },
  totalUsd: +total.toFixed(6), envelopeUsd: 9.3, openAccounting: open, runs: rows };
writeFileSync("runs/s4/final-reconciliation.json", JSON.stringify(out, null, 1));
console.log(`\nCK $${blocks.ck.toFixed(6)} / $4.00 | Think $${blocks.think.toFixed(6)} (experiment ledger $${xs.toFixed(6)}) / $0.30 | integrated $${blocks.integrated.toFixed(6)} / $5.00 | boundary $${blocks.boundary}`);
console.log(`TOTAL $${total.toFixed(6)} of $9.30; open accounting entries: ${open}; deployment ${status.version} runtime ${status.runtime} paid ${status.paidExecution} Think ${status.thinkEnabled}`);
// evidence manifest (every file under runs/s4 except the manifest itself)
const files = [];
const walk = (d) => { for (const n of readdirSync(d)) { const p = `${d}/${n}`; if (statSync(p).isDirectory()) walk(p); else if (!p.endsWith("evidence-manifest.sha256")) files.push(p); } };
walk("runs/s4");
writeFileSync("runs/s4/evidence-manifest.sha256", files.sort().map((p) => `${createHash("sha256").update(readFileSync(p)).digest("hex")} *${p}`).join("\n") + "\n");
console.log(`evidence manifest: ${files.length} files`);
