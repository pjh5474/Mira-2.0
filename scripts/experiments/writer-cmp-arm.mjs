// Writer comparison (writer-cmp-1): run ONE arm through the existing Studio custom-document-task route on company-test.
// Uses only the prepared, verified inputs from writer-cmp-reconstruct.mjs (verification.json ready:true). Nothing else is uploaded.
// Refuses any target but company-test, refuses when the deployed Writer model differs from --arm, and starts the paid run only with
// --confirm-paid. No retries. Procedure: docs/experiments/writer-model-comparison-preparation.md
//
//   node scripts/experiments/writer-cmp-arm.mjs --arm A|B [--prepared runs/sim-wren/writer-cmp-1/prepared] [--confirm-paid]
//   without --confirm-paid: creates the case, uploads and verifies the inputs, and stops before the run (no model call, no cost).
//   --out <dir> --title <text>: a later, separately authorized run of the same inputs (e.g. DOCX quality V2-A) into its own evidence
//   directory; the historical arm directories (runs/sim-wren/writer-cmp-1/arm-A|B) are refused as --out.
//   --prepared <dir> --expect-uploads <n> --expect-turns <n>: another verified plan (e.g. docx-v2b-prepare.mjs) under its own authorized limits.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { TARGETS, tokenPaths } from "../lib/mode-vars.mjs";

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const ARMS = { A: "claude-sonnet-5-5", B: "claude-opus-5-5" };
const arm = opt("--arm");
if (!ARMS[arm]) { console.error("--arm A|B is required"); process.exit(2); }
const T = TARGETS["company-test"];
const prepared = opt("--prepared") ?? "runs/sim-wren/writer-cmp-1/prepared";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const fail = (m) => { console.error(`STOP: ${m}`); process.exit(1); };

const verification = JSON.parse(readFileSync(join(prepared, "verification.json"), "utf8"));
if (verification.ready !== true) fail("the reconstruction is not verified (verification.json ready != true)");
const plan = JSON.parse(readFileSync(join(prepared, "plan.json"), "utf8"));
const instructions = readFileSync(plan.run.instructionsFile, "utf8");
if (sha(instructions) !== plan.run.instructionsSha256) fail("instructions.txt changed since verification");
for (const u of plan.uploads) if (sha(readFileSync(u.file)) !== u.sha256) fail(`input changed since verification: ${u.name}`);
// --expect-uploads <n>: another prepared plan (e.g. DOCX quality V2-B, 8 inputs); default 9 = writer-cmp-1 (8 approved sources + request.md).
const expectUploads = Number(opt("--expect-uploads") ?? 9);
if (plan.uploads.length !== expectUploads) fail(`expected ${expectUploads} prepared inputs, found ${plan.uploads.length}`);

const token = readFileSync(tokenPaths(T, homedir()).studio, "utf8").trim();
const call = async (method, path, body, raw, headers = {}) => {
  const r = await fetch(T.base + path, { method, headers: { authorization: `Bearer ${token}`, ...headers, ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}) },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  let data = null; try { data = await r.json(); } catch { /* none */ }
  return { status: r.status, data };
};

// The deployed configuration must be this arm's (model, paid Writer, limits) before anything is created.
const status = (await call("GET", "/api/studio/status")).data ?? {};
const cfg = { version: status.version ?? null, writerModel: status.writerModel, runtime: status.runtime, paidExecution: status.paidExecution, maxTurns: status.maxTurns,
  toolProfile: status.toolProfile, budget: status.budget ?? null, environmentIndicator: status.environmentIndicator ?? null };
console.log(JSON.stringify({ arm, expectedModel: ARMS[arm], deployed: cfg }, null, 1));
if (cfg.writerModel !== ARMS[arm]) fail(`deployed Writer model is ${cfg.writerModel}, not ${ARMS[arm]}`);
// Identical conditions for both arms (owner decision 2026-12-08): $4.00 per run and per arm case; the turn cap and tool profile as approved.
const turns = Number(opt("--expect-turns") ?? 30);
if (cfg.budget?.perRunUsd !== 4 || cfg.budget?.perCaseUsd !== 4) fail(`deployed Writer budget is ${JSON.stringify(cfg.budget)}, not $4.00 per run and per case`);
if (cfg.maxTurns !== turns || cfg.toolProfile !== "lean") fail(`deployed turn cap/tools are ${cfg.maxTurns}/${cfg.toolProfile}, not ${turns}/lean`);
if (args.includes("--confirm-paid") && (cfg.runtime !== "claude" || cfg.paidExecution !== true)) fail("paid Writer execution is not enabled on company-test");

const out = opt("--out") ?? join("runs/sim-wren/writer-cmp-1", `arm-${arm}`);
if (opt("--out") && /writer-cmp-1\/arm-[AB]\/?$/.test(out.replaceAll("\\", "/"))) fail("--out must not be a historical arm directory");
if (opt("--out") && !opt("--case") && existsSync(join(out, "case.json"))) fail(`${out} already holds a case; use --case to reuse it`);
mkdirSync(out, { recursive: true });
// --case <id>: reuse the case this script prepared earlier (its files are re-verified below); otherwise create and upload.
let caseId = opt("--case");
if (!caseId) {
  const created = await call("POST", "/api/studio/cases", { title: opt("--title") ?? `writer-cmp-1 arm ${arm} (synthetic SIM-WREN)` });
  caseId = created.data?.id;
  if (!caseId) fail(`case not created: ${created.status}`);
  const ack = (await call("POST", `/api/studio/cases/${caseId}/ack`)).data;
  for (const u of plan.uploads) {
    const bytes = readFileSync(u.file);
    const r = await call("PUT", `/api/studio/cases/${caseId}/files?name=${encodeURIComponent(u.name)}&ack=${ack.ackId}&role=${u.role}`, bytes, true, { "content-length": String(bytes.length) });
    if (r.status !== 201) fail(`upload ${u.name}: ${r.status} ${JSON.stringify(r.data)}`);
  }
}
const prior = (await call("GET", `/api/studio/cases/${caseId}`)).data;
if (!prior?.files) fail(`case ${caseId} is not readable`);
if ((prior.runs ?? []).length) fail(`case ${caseId} already has runs: no retry`);
const view = (await call("GET", `/api/studio/cases/${caseId}`)).data;
for (const u of plan.uploads) {
  const f = view.files.find((x) => x.name === u.name);
  if (!f || f.sha256 !== u.sha256) fail(`stored digest differs for ${u.name}`);
}
if (view.files.length !== plan.uploads.length) fail("the case holds files outside the approved set");
const record = { arm, model: ARMS[arm], caseId, deployed: cfg, inputs: plan.uploads.map(({ name, sha256, role }) => ({ name, sha256, role })), instructionsSha256: plan.run.instructionsSha256 };
writeFileSync(join(out, "case.json"), JSON.stringify(record, null, 2) + "\n");
if (!args.includes("--confirm-paid")) { console.log(`Prepared case ${caseId}; stopped before the run (no --confirm-paid).`); process.exit(0); }

const started = await call("POST", `/api/studio/cases/${caseId}/runs`, { task: "custom-document-task", instructions, files: plan.run.files, confirmPaid: true });
writeFileSync(join(out, "start.json"), JSON.stringify(started, null, 2) + "\n");
console.log(JSON.stringify(started, null, 1));
if (started.status !== 202) fail(`run not started: ${started.status}`);
console.log(`Arm ${arm} started: run ${started.data.runId}. Do not retry. Collect evidence when it is finished.`);
