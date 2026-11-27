// Prepare the FIRST BLIND JUDGE CASE from the preserved Gate 2 S01 baseline. No model call, no cost.
// Allowlist (nothing else is ever uploaded): the 14 original E1 source files (D11 as the template), the verbatim S01 instruction block,
// and the three original Gate 2 deliverables, which stay where they already are (R2) and are only REFERENCED by id after their
// SHA-256 values are verified against the frozen baseline hashes. NOT included, by construction: evaluation-notes.md, trace.txt,
// session-0.jsonl, run-record.json, the PDFs, manifest.json, any QC/evaluation material, and the later optimized regression run.
// usage: MIRA_BASE=https://... node scripts/prepare-blind-case.mjs
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
const B = process.env.MIRA_BASE;
const SRC = "C:/Users/user/Documents/ChatGPT/Mira/Phase_3_2A/Mira_Phase_3_2A_E1_Source_Files";
const GATE2_RUN = "a8179e04-3d7f-4b2f-932f-b6d8100fcff7";
const ALLOWED_ARTIFACTS = ["pd_report_draft.docx", "source_review.xlsx", "cra_followups.md"];
const studio = readFileSync("runs/.studio-token", "utf8").trim();
const admin = readFileSync("runs/.admin-token", "utf8").trim();
const sh = (b) => createHash("sha256").update(b).digest("hex");
const call = async (method, path, token, body, raw, headers = {}) => {
  const r = await fetch(B + path, { method, headers: { authorization: `Bearer ${token}`, ...headers, ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  let data = null; try { data = await r.json(); } catch { /* none */ }
  return { status: r.status, data };
};

// 1. the instruction block, verbatim, from the facilitator file (facilitator notes excluded)
const md = readFileSync("C:/Users/user/Documents/ChatGPT/Mira/Phase_3_2A/Mira_S01_Task_Instructions.md", "utf8");
const instructions = md.split("## 각 도구에 동일하게 전달할 문구")[1].split("## 진행자 안내")[0].trim();
// 2. the 14 sources
const names = readdirSync(SRC).sort();
if (names.length !== 14) throw new Error(`expected 14 source files, found ${names.length}`);
const manifest = JSON.parse(readFileSync("runs/gate2-s01/manifest.json", "utf8"));
for (const m of manifest) if (sh(readFileSync(`${SRC}/${m.name}`)) !== m.sha256) throw new Error(`source changed: ${m.name}`);
// 3. the three baseline artifacts must still match the frozen hashes
const frozen = Object.fromEntries(readFileSync("runs/gate2-baseline.sha256", "utf8").trim().split("\n").map((l) => { const [h, f] = l.split(/\s+\*?/); return [f, h]; }));

const created = await call("POST", "/api/studio/cases", studio, { title: "Gate 2 S01 baseline — blind Judge case" });
const caseId = created.data.id;
const ack = (await call("POST", `/api/studio/cases/${caseId}/ack`, studio)).data;
for (const n of names) {
  const bytes = readFileSync(`${SRC}/${n}`);
  const r = await call("PUT", `/api/studio/cases/${caseId}/files?name=${encodeURIComponent(n)}&ack=${ack.ackId}&role=${n.startsWith("D11_") ? "template" : "reference"}`, studio, bytes, true, { "content-length": String(bytes.length) });
  if (r.status !== 201) throw new Error(`upload ${n}: ${r.status}`);
}
const imp = await call("POST", "/api/admin/import-run", admin, { caseId, runId: GATE2_RUN, instructions, inputNames: names, spentUsd: 0.3768 });
if (imp.status !== 200) throw new Error(`import failed: ${imp.status} ${JSON.stringify(imp.data)}`);
const got = imp.data.artifacts;
const allowed = got.filter((a) => ALLOWED_ARTIFACTS.includes(a.name));
const mismatched = allowed.filter((a) => frozen[a.name] !== a.sha256);
console.log(JSON.stringify({ caseId, sources: names.length, template: names.find((n) => n.startsWith("D11_")), baselineArtifacts: allowed.map((a) => ({ name: a.name, sha256Matches: frozen[a.name] === a.sha256 })), mismatched: mismatched.length, importedSpentUsd: 0.3768 }, null, 1));
if (allowed.length !== 3 || mismatched.length) { console.error("BASELINE ARTIFACTS DO NOT MATCH THE FROZEN HASHES; do not use this case"); process.exit(1); }
