import { readFileSync } from "node:fs";
const B = "https://mira-dev.warwarsn.workers.dev", st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const [C, R] = process.argv.slice(2);
const v = await (await fetch(`${B}/api/studio/cases/${C}/runs/${R}`, { headers: { authorization: "Bearer " + st } })).json();
console.log(JSON.stringify({ status: v.status, outcome: v.outcome, execution: v.execution, stageError: v.stageError, collectError: v.collectError, restoration: v.restoration }, null, 1));
const l = await (await fetch(`${B}/api/admin/ledger/${C}`, { headers: { authorization: "Bearer " + ad } })).json();
const e = l.runs.find((r) => r.runId === R); console.log(JSON.stringify({ instructionsHead: e.instructions?.slice(0, 120), originalInstructions: e.originalInstructions?.slice(0,80), writerInstr: e.writerInstructions }, null, 1));
