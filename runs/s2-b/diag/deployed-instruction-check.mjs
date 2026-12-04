// Focused deployed ECHO check of the instruction boundary on a synthetic e2e case (no paid execution; echo runs cost nothing).
// usage: node runs/s2-b/diag/deployed-instruction-check.mjs <caseId> <uploadJudgeRunId>
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
const B = "https://mira-dev.warwarsn.workers.dev";
const [C, J] = process.argv.slice(2);
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const call = async (m, p, t, body) => { const r = await fetch(B + p, { method: m, headers: { authorization: "Bearer " + t, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json().catch(() => null) }; };
const status = (await call("GET", "/api/studio/status", st)).data;
if (status.runtime !== "echo" || status.paidExecution !== false) throw new Error("not echo: refusing to run");
const view = (await call("GET", `/api/studio/cases/${C}`, st)).data;
const judge = view.runs.find((r) => r.runId === J);
const runs = async () => (await call("GET", `/api/admin/ledger/${C}`, ad)).data.runs;
const before = (await runs()).length;
const INSTR = "Change only this value to the recorded figure. Do not modify any other cell or paragraph.";
// A: an instruction on an accepted finding with no approved location → refused, nothing started
const a = await call("POST", `/api/studio/cases/${C}/revise`, st, { judgeRunId: J, findingsSha256: judge.findingsSha256, decisions: [{ id: "JF-02", decision: "accepted", modify: [0] }, { id: "JF-03", decision: "accepted", instruction: INSTR }] });
const afterA = (await runs()).length;
// B: location + instruction → started (echo); the staged record carries the exact instruction and the recorded digest
const b = await call("POST", `/api/studio/cases/${C}/revise`, st, { judgeRunId: J, findingsSha256: judge.findingsSha256, decisions: [{ id: "JF-02", decision: "accepted", modify: [0], instruction: INSTR }, { id: "JF-03", decision: "rejected" }] });
const entry = (await runs()).find((r) => r.runId === b.data?.runId);
let staged = null;
if (entry?.revisionInputs?.decisions) {
  const f = "runs/s2-b/diag/deployed-staged-selected-findings.json";
  execSync(`npx wrangler r2 object get "mira-files-dev/${entry.revisionInputs.decisions.key}" --remote --file ${f}`, { stdio: "ignore" });
  const bytes = readFileSync(f);
  const sel = JSON.parse(bytes.toString("utf8"));
  staged = { digestMatchesLedger: createHash("sha256").update(bytes).digest("hex") === entry.revisionInputs.decisions.sha256, instructionExact: sel.approvedChanges[0]?.instruction === INSTR, approved: entry.revisionInputs.approved, rejected: sel.rejectedFindingIds };
}
console.log(JSON.stringify({ deployment: status.version, runtime: status.runtime, paid: status.paidExecution,
  A_instructionWithoutLocation: { http: a.status, error: a.data?.error, runsStarted: afterA - before },
  B_locationWithInstruction: { http: b.status, runId: b.data?.runId, simulatedRun: true, staged } }, null, 1));
