// Read-only post-run gate for the Task A Direct Evidence / Review experiments. GET requests and `wrangler containers instances` only.
// usage: node runs/taska-direct-evidence-01/gate.mjs <outDir> <label> <caseId> <runId> <instructionsFile> <inputsListFile> <packetManifest> [allRef]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
const [D, label, C, R, insFile, inputsFile, manifest, allRef] = process.argv.slice(2);
const B = "https://mira-dev.warwarsn.workers.dev";
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const sha = (b) => createHash("sha256").update(b).digest("hex");
const get = async (p, tok, out, raw) => {
  const r = await fetch(B + p, { headers: { authorization: "Bearer " + tok } });
  if (!r.ok) throw new Error(`${p} -> ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (out) writeFileSync(`${D}/${out}`, b);
  return raw ? b : JSON.parse(b.toString("utf8"));
};
mkdirSync(`${D}/artifacts/${label}`, { recursive: true });
const fail = [];
const check = (ok, msg) => { console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); if (!ok) fail.push(msg); };

const ledger = await get(`/api/admin/ledger/${C}`, ad, `${label}-case-ledger.json`);
const view = await get(`/api/studio/cases/${C}/runs/${R}`, st, `${label}-run-view.json`);
const rec = await get(`/api/tasks/${R}`, ad, `${label}-run-record.json`);
await get(`/api/studio/cases/${C}`, st, `${label}-case-view.json`);
const entry = ledger.runs.find((r) => r.runId === R);

check(view.status === "collected" && view.outcome === "succeeded" && view.finished === true, `run collected/succeeded/finished (${view.status}/${view.outcome}/${view.finished})`);
check(entry && entry.settled === true && !entry.unreconciled && !entry.uncertain, `ledger settled (spent $${entry?.spentUsd}, reserved $${entry?.reservedUsd})`);
const others = ledger.runs.filter((r) => r.runId !== R && !r.settled);
check(others.length === 0, `no other unsettled runs in case (${others.length})`);
check(!rec.containerRunning, `run record containerRunning=${rec.containerRunning}`);

// instructions
const expectedIns = readFileSync(insFile, "utf8");
const recIns = entry?.instructions ?? rec.instructions ?? rec.request?.instructions;
const insSha = recIns == null ? null : sha(Buffer.from(recIns, "utf8"));
check(insSha === sha(Buffer.from(expectedIns, "utf8")), `instructions SHA-256 ${insSha} (expected ${sha(Buffer.from(expectedIns, "utf8"))}, ${recIns?.length} chars)`);

// inputs
const pk = new Map(readFileSync(manifest, "utf8").split(/\r?\n/).filter(Boolean).map((l) => { const m = l.match(/^([0-9a-f]{64}) \*(.+?)(?: \((\w+)\))?$/); return [m[2], m[1]]; }));
const allow = readFileSync(inputsFile, "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map((l) => l.replace(/\s+\(.*\)$/, "").replace(/^[0-9a-f]{64} \*/, ""));
const recInputs = rec.inputs ?? [];
const names = recInputs.map((i) => i.name).sort();
check(JSON.stringify(names) === JSON.stringify([...allow].sort()), `input set equals allowlist (${names.length} recorded, ${allow.length} allowed)`);
for (const i of recInputs) { const want = pk.get(i.name); if (want !== i.sha256) check(false, `input hash ${i.name} ${i.sha256} expected ${want}`); }
check(recInputs.length > 0 && recInputs.every((i) => pk.get(i.name) === i.sha256), `all recorded input SHA-256 match the packet manifest`);
if (entry?.inputNames) check(JSON.stringify([...entry.inputNames].sort()) === JSON.stringify([...allow].sort()), `ledger inputNames equal allowlist`);

// artifacts
const arts = (rec.artifacts ?? []);
for (const a of arts) {
  console.log(`artifact ${a.kind} ${a.name} ${a.size} ${a.sha256}`);
  if (a.kind !== "deliverable") continue;
  const b = await get(`/api/studio/cases/${C}/runs/${R}/artifacts/${encodeURIComponent(a.name)}`, st, `artifacts/${label}/${a.name}`, true);
  check(sha(b) === a.sha256 && b.length === a.size, `downloaded ${a.name} matches recorded SHA-256`);
}

// container
try {
  const inv = execSync("npx wrangler containers instances a37f9877b2fe4248b2017440765a52f5 --json", { stdio: ["ignore", "pipe", "ignore"] }).toString();
  writeFileSync(`${D}/${label}-container-inventory.json`, inv);
  const j = JSON.parse(inv); const list = Array.isArray(j) ? j : (j.instances ?? []);
  const mine = list.filter((x) => x.name === R);
  const live = list.filter((x) => x.state && x.state !== "inactive");
  check(mine.every((x) => x.state === "inactive"), `run container inactive (${mine.map((x) => x.state).join(",") || "not listed"})`);
  check(live.length === 0, `no live container instances (${live.map((x) => x.name + ":" + x.state).join(", ") || "none"})`);
} catch (e) { check(false, `container inventory: ${e.message.split("\n")[0]}`); }

console.log(JSON.stringify({ model: rec.model, harness: rec.harness, usage: view.usage, caseBudget: view.caseBudget }, null, 1));
console.log(fail.length ? `GATE: FAIL (${fail.length})` : "GATE: PASS");
