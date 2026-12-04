// One owner-authorized GPT-6.2-Sol compatibility smoke (2026-12-01). Submits exactly ONE request and never resubmits.
import { readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const B = "https://mira-dev.warwarsn.workers.dev", D = "runs/sol-smoke-01";
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const call = async (path, tok, init = {}) => {
  const r = await fetch(B + path, { ...init, headers: { authorization: "Bearer " + tok, "content-type": "application/json", ...(init.headers ?? {}) } });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  return { status: r.status, body, text };
};
const save = (name, value) => writeFileSync(`${D}/${name}`, typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n");

const created = await call("/api/studio/cases", st, { method: "POST", body: JSON.stringify({ title: "SIM-SOL-SMOKE" }) });
save("case-created.json", created);
if (created.status !== 201) { console.error("case creation failed", created.status, created.text.slice(0, 200)); process.exit(1); }
const caseId = created.body.id;
const key = randomUUID();
const text = "This is a synthetic connectivity check with no case material. Reply with exactly one short sentence confirming you received it. Do not use any tools.";
const submitted = await call(`/api/studio/cases/${caseId}/ask`, st, { method: "POST", body: JSON.stringify({ task: "workspace", text, key }) });
save("submit.json", { request: { task: "workspace", text, key }, status: submitted.status, body: submitted.body });
console.log("submit", submitted.status, JSON.stringify(submitted.body).slice(0, 300));
if (submitted.status !== 202) process.exit(1);
const runId = submitted.body.thinkRunId;
const deadline = Date.now() + 8 * 60_000;
let turn, ledger;
for (;;) {
  await new Promise((r) => setTimeout(r, 5000));
  turn = (await call(`/api/studio/cases/${caseId}/ask/history`, st)).body.turns?.find((t) => t.runId === runId);
  ledger = (await call(`/api/admin/ledger/${caseId}`, ad)).body;
  const run = ledger.runs?.find((r) => r.runId === runId);
  if (turn && turn.state !== "in_progress" && run?.settled) break;
  if (Date.now() > deadline) { console.error("not settled within 8 minutes; recorded state saved"); break; }
}
save("history.json", turn);
save("case-ledger.json", ledger);
save("experiment-ledger.json", (await call("/api/admin/ledger/experiment-sol-smoke-01", ad)).body);
save("model-requests.json", (await call(`/api/admin/think/${caseId}/requests`, ad)).body);
save("transcript.json", (await call(`/api/studio/cases/${caseId}/ask/transcript?last=10`, st)).body);
const reply = await call(`/api/studio/cases/${caseId}/ask/${runId}/reply`, st);
save("reply.json", { status: reply.status, body: reply.body });
console.log(JSON.stringify({ caseId, runId, state: turn?.state }));
