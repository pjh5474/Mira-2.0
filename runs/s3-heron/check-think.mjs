import { readFileSync, writeFileSync } from "node:fs";
const B = "https://mira-dev.warwarsn.workers.dev", id = "case-37640748-7900-4ec9-9b31-96d50b5d5436";
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, t) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + t } }); if (!r.ok) throw new Error(p + " HTTP " + r.status); return r.json(); };
const v = await get(`/api/studio/cases/${id}`, st), led = await get(`/api/admin/ledger/${id}`, ad);
writeFileSync("runs/s3-heron/post-think-case.json", JSON.stringify(v, null, 1)); writeFileSync("runs/s3-heron/post-think-ledger.json", JSON.stringify(led, null, 1));
console.log("top keys:", Object.keys(v).join(","));
console.log("budget", JSON.stringify(v.budget));
for (const r of led.runs ?? []) console.log("ledger", r.runId, r.role, r.task, "reserved", r.reservedUsd, "spent", r.spentUsd, "settled", r.settled, r.outcome);
