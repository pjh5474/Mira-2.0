// Writer comparison (writer-cmp-1): collect ONE finished arm's evidence from company-test. Read-only; no model call, no write to the deployment.
// Saves the run record, every artifact and the rendered preview (each checked against the digest the run recorded), and the run's own session
// traces read object-by-object from the company-test bucket (no listing). Everything goes to runs/sim-wren/writer-cmp-1/arm-X/ (git-ignored).
//
//   node scripts/experiments/writer-cmp-collect.mjs --arm A|B [--dir <the --out directory of a later run>]
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { TARGETS, tokenPaths } from "../lib/mode-vars.mjs";

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const arm = opt("--arm");
if (!["A", "B"].includes(arm)) { console.error("--arm A|B is required"); process.exit(2); }
const fail = (m) => { console.error(`STOP: ${m}`); process.exit(1); };
const sha = (b) => createHash("sha256").update(b).digest("hex");
const T = TARGETS["company-test"];
const dir = opt("--dir") ?? join("runs/sim-wren/writer-cmp-1", `arm-${arm}`); // --dir: a later run prepared with writer-cmp-arm.mjs --out
const caseRec = JSON.parse(readFileSync(join(dir, "case.json"), "utf8"));
const start = JSON.parse(readFileSync(join(dir, "start.json"), "utf8"));
const runId = start.data?.runId;
if (!runId) fail("no started run recorded for this arm");
const token = readFileSync(tokenPaths(T, homedir()).studio, "utf8").trim();
const get = (path) => fetch(T.base + path, { headers: { authorization: `Bearer ${token}` } });

const base = `/api/studio/cases/${caseRec.caseId}/runs/${runId}`;
const run = await (await get(base)).json();
if (!run.finished) fail(`run ${runId} is not finished (${run.status})`);
writeFileSync(join(dir, "run.json"), JSON.stringify(run, null, 2) + "\n");
const caseView = await (await get(`/api/studio/cases/${caseRec.caseId}`)).json();
writeFileSync(join(dir, "case-view.json"), JSON.stringify(caseView, null, 2) + "\n");

mkdirSync(join(dir, "artifacts"), { recursive: true });
const got = [];
for (const a of run.artifacts ?? []) {
  const r = await get(`${base}/artifacts/${encodeURIComponent(a.name)}`);
  if (r.status !== 200) { got.push({ name: a.name, status: r.status }); continue; }
  const bytes = Buffer.from(await r.arrayBuffer());
  const ok = sha(bytes) === a.sha256 && bytes.length === a.size;
  writeFileSync(join(dir, "artifacts", a.name), bytes);
  const entry = { name: a.name, size: bytes.length, sha256: sha(bytes), matchesRunRecord: ok };
  if (a.previewable) {
    const p = await get(`${base}/previews/${encodeURIComponent(a.name)}`);
    if (p.status === 200) { const pb = Buffer.from(await p.arrayBuffer()); writeFileSync(join(dir, "artifacts", `${a.name}.preview.pdf`), pb); entry.preview = { size: pb.length, sha256: sha(pb) }; }
    else entry.preview = { status: p.status };
  }
  got.push(entry);
}
if (got.some((g) => g.matchesRunRecord === false)) fail(`artifact digest differs from the run record: ${JSON.stringify(got)}`);

// The run's own traces only: runs/<runId>/trace/session-<n>.jsonl for n = 0.. until the first missing object.
mkdirSync(join(dir, "trace"), { recursive: true });
const traces = [];
for (let n = 0; n < 7; n++) {
  const file = join(dir, "trace", `session-${n}.jsonl`);
  try {
    execFileSync(process.platform === "win32" ? "npx.cmd" : "npx", ["wrangler", "r2", "object", "get", `mira-files-company-test/runs/${runId}/trace/session-${n}.jsonl`,
      "--remote", "--file", file, "--env", "company-test", "--profile", "company"], { stdio: "ignore", shell: process.platform === "win32" });
  } catch { if (existsSync(file)) rmSync(file); break; }
  if (!existsSync(file) || statSync(file).size === 0) break;
  traces.push({ file: `trace/session-${n}.jsonl`, size: statSync(file).size, sha256: sha(readFileSync(file)) });
}
const record = { arm, model: caseRec.model, caseId: caseRec.caseId, runId, collectedAt: new Date().toISOString(), outcome: run.outcome, status: run.status, artifacts: got, traces };
writeFileSync(join(dir, "collected.json"), JSON.stringify(record, null, 2) + "\n");
console.log(JSON.stringify(record, null, 1));
