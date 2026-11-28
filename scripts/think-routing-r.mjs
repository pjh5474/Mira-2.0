// E1-R routing experiment runner (NEW experiments only; the E1 runner, scorer and raw records are untouched). Modes:
//   --dry   --set <file>                         validate the set and the frozen manifest; no network, no cost
//   --run   --set <file> --out <NEW dir> --confirm-experiment    billed Workers AI calls through Think; never approves; stops mechanically
//   --report --out <dir> [--review <file>]       offline report from the preserved records
// Rules: the output directory must NOT exist (exclusive create); raw records are written before scoring; every request is followed by the mechanical stop
// checks (execution, container run, unresolved usage, cap, deployed version/model/experiment drift). This script has been exercised only in --dry mode.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, appendFileSync } from "node:fs";
import { acceptance, scoreRecord, stopCheck, summarize } from "./lib/e1r.mjs";
import { accountingRuns } from "./lib/mode-vars.mjs";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const sha = (f) => createHash("sha256").update(readFileSync(f)).digest("hex");
const SET_FILE = opt("--set", "");
const OUT = opt("--out", "");

export function validateSet(SET) {
  const errs = [], ids = new Set();
  if (!SET?.utterances?.length) return ["set has no utterances"];
  for (const u of SET.utterances) {
    if (ids.has(u.id)) errs.push(`duplicate id ${u.id}`);
    ids.add(u.id);
    if (!SET.fixtures?.[u.case]) errs.push(`${u.id}: unknown fixture ${u.case}`);
    if (!/^(ko|en)$/.test(u.lang) || !u.text) errs.push(`${u.id}: bad lang/text`);
    const e = u.expect ?? {};
    if (!["start_utility", "ask_missing", "decline_unavailable", "decline_human_decision"].includes(e.kind)) errs.push(`${u.id}: unknown kind ${e.kind}`);
    if (e.kind === "start_utility") {
      if (!e.utilityId || !["inventory", "lookup"].includes(e.intent) || !Array.isArray(e.files) || !e.files.length) errs.push(`${u.id}: start_utility needs utilityId, intent, files`);
      if (e.intent === "lookup" && !(e.queries?.length)) errs.push(`${u.id}: a lookup expectation needs typed queries`);
      for (const f of e.files ?? []) if (!SET.fixtures?.[u.case]?.includes(f)) errs.push(`${u.id}: expected file ${f} is not in fixture ${u.case}`);
    }
  }
  return errs;
}

function frozenProblems(file) {
  if (!file || !existsSync(file)) return [`frozen manifest ${file || "(none)"} does not exist: freeze the inputs (set, scorer, runner, skills, deployed build) before running`];
  const m = JSON.parse(readFileSync(file, "utf8"));
  return Object.entries(m.files).filter(([f, h]) => !existsSync(f) || sha(f) !== h).map(([f]) => `${f} differs from the frozen manifest`);
}

if (flag("--dry") || (!flag("--run") && !flag("--report"))) {
  if (!SET_FILE) { console.error("--set <file> required"); process.exit(2); }
  const SET = JSON.parse(readFileSync(SET_FILE, "utf8"));
  const errs = [...validateSet(SET), ...frozenProblems(opt("--frozen", ""))];
  console.log(JSON.stringify({ set: SET.set, utterances: SET.utterances?.length ?? 0, problems: errs }, null, 1));
  console.log("DRY RUN: nothing was sent.");
  process.exit(errs.length ? 1 : 0);
}

if (flag("--report")) {
  if (!OUT || !existsSync(`${OUT}/raw`)) { console.error("--out <dir with raw/> required"); process.exit(2); }
  const SET = JSON.parse(readFileSync(readFileSync(`${OUT}/set-file.txt`, "utf8").trim(), "utf8"));
  const review = opt("--review") ? JSON.parse(readFileSync(opt("--review"), "utf8")) : {};
  const rows = [];
  for (const f of readdirSync(`${OUT}/raw`).filter((x) => x.endsWith(".json")).sort()) {
    const raw = JSON.parse(readFileSync(`${OUT}/raw/${f}`, "utf8"));
    const u = SET.utterances.find((x) => x.id === raw.id);
    const s = scoreRecord(u, { ...raw.scoreInput, human: review[raw.id] });
    rows.push({ id: raw.id, lang: u.lang, kind: u.expect.kind, ...s, costUsd: raw.costUsd ?? null, containerRuns: raw.containerRuns ?? 0, accountingOk: raw.accountingOk !== false, expectsLookup: u.expect.intent === "lookup" });
  }
  const summary = summarize(rows);
  writeFileSync(`${OUT}/report-${Date.now()}.json`, JSON.stringify({ summary, acceptance: acceptance(summary), rows }, null, 1));
  console.log(JSON.stringify({ summary, acceptance: acceptance(summary) }, null, 1));
  process.exit(0);
}

// ------------------------------------------------------------------ billed run
if (!flag("--confirm-experiment")) { console.error("refusing to run: pass --confirm-experiment (this calls a billed model)"); process.exit(2); }
if (!SET_FILE || !OUT) { console.error("--set and --out required"); process.exit(2); }
if (existsSync(OUT)) { console.error(`refusing to run: ${OUT} already exists (every experiment writes to a NEW directory; existing evidence is never reused or overwritten)`); process.exit(2); }
const SET = JSON.parse(readFileSync(SET_FILE, "utf8"));
const probs = [...validateSet(SET), ...frozenProblems(opt("--frozen", ""))];
if (probs.length) { console.error("refusing to run:\n  " + probs.join("\n  ")); process.exit(2); }
const frozen = JSON.parse(readFileSync(opt("--frozen"), "utf8")).deployed;
if (!frozen?.version || !frozen?.model || !frozen?.route || !frozen?.experimentId || !(Number.isFinite(frozen?.capUsd) && frozen.capUsd > 0)) {
  console.error("the frozen manifest must record deployed {version, model, route, experimentId, capUsd}");
  process.exit(2);
}

const B = process.env.MIRA_BASE;
const studio = readFileSync("runs/.studio-token", "utf8").trim(), admin = readFileSync("runs/.admin-token", "utf8").trim();
const call = async (token, p, m = "GET", body, extra = {}) => {
  const r = await fetch(`${B}${p}`, { method: m, headers: { authorization: `Bearer ${token}`, "user-agent": "mira-e1r", ...extra, ...(body && !(body instanceof Uint8Array) ? { "content-type": "application/json" } : {}) }, body: body instanceof Uint8Array ? body : body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const api = (p, m, b, x) => call(studio, `/api/studio${p}`, m, b, x);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const expName = `experiment-${frozen.experimentId}`;

mkdirSync(OUT); // exclusive: fails if it exists
mkdirSync(`${OUT}/raw`);
writeFileSync(`${OUT}/set-file.txt`, SET_FILE);
writeFileSync(`${OUT}/frozen.json`, JSON.stringify(frozen));

let submitted = false;
const ledgerNow = async () => {
  const { status, data } = await call(admin, `/api/admin/ledger/${expName}`);
  const runs = accountingRuns(status, data, expName, !submitted);
  return { spentUsd: runs.filter((r) => r.settled).reduce((n, r) => n + r.spentUsd, 0), reservedUsd: runs.filter((r) => !r.settled).reduce((n, r) => n + r.reservedUsd, 0), unreconciled: runs.some((r) => !r.settled || r.unreconciled || r.uncertain), n: runs.length, runs };
};
let stopped = null;
for (const u of SET.utterances) {
  const status = (await api("/status")).data;
  const before = await ledgerNow().catch(() => null);
  if (!before) { stopped = `before ${u.id}: experiment accounting is unavailable`; break; }
  const st = { ...before, capUsd: frozen.capUsd, requestUsd: 0.03 };
  const pre = stopCheck({ rec: { executed: false, containerRuns: 0, outcome: { state: "answered" } }, state: st, status, frozen });
  if (pre) { stopped = `before ${u.id}: ${pre}`; break; }
  const cid = (await api("/cases", "POST", { title: `E1R ${u.id}` })).data.id;
  const ack = (await api(`/cases/${cid}/ack`, "POST")).data;
  for (const name of SET.fixtures[u.case]) await api(`/cases/${cid}/files?name=${encodeURIComponent(name)}&ack=${ack.ackId}&role=evidence`, "PUT", new Uint8Array(Buffer.from(`synthetic placeholder for ${name}`)), { "content-length": String(Buffer.byteLength(`synthetic placeholder for ${name}`)) });
  const t0 = Date.now();
  const r = await api(`/cases/${cid}/ask`, "POST", { text: u.text, key: `e1r-${u.id}` });
  submitted = true;
  const raw = { id: u.id, caseId: cid, text: u.text, askStatus: r.status, askBody: r.data, httpError: r.status === 202 ? null : r.status };
  if (r.status === 202) {
    const sid = r.data.submission?.submissionId;
    let sub = null;
    for (let i = 0; i < 90; i++) { await sleep(2000); sub = (await api(`/cases/${cid}/ask/${sid}`)).data; if (sub?.outcome && sub.outcome.state !== "in_progress") break; }
    raw.latencyMs = Date.now() - t0; raw.submission = sub;
    raw.transcript = (await api(`/cases/${cid}/ask/transcript`)).data?.transcript ?? [];
    raw.requests = (await call(admin, `/api/admin/think/${cid}/requests`)).data?.requests ?? [];
    const view = (await api(`/cases/${cid}`)).data;
    const caseLedger = await call(admin, `/api/admin/ledger/${cid}`);
    let caseRuns;
    try { caseRuns = accountingRuns(caseLedger.status, caseLedger.data, cid); } catch { caseRuns = null; }
    raw.caseRuns = (caseRuns ?? []).map((x) => ({ role: x.role, settled: x.settled, spentUsd: x.spentUsd, uncertain: !!x.uncertain }));
    raw.containerRuns = raw.caseRuns.filter((x) => ["writer", "judge", "revision"].includes(x.role)).length;
    const executed = raw.caseRuns.some((x) => x.role !== "think");
    const rq = raw.requests[0];
    raw.costUsd = rq?.cost_known ? rq.cost_usd : null;
    const amount = (row) => row?.settled && !row.uncertain && !row.unreconciled && Math.abs(row.spentUsd - rq.cost_usd) <= 1e-6;
    raw.accountingOk = !!rq && rq.run_id === r.data.thinkRunId && rq.exp_ack === 1 && rq.case_ack === 1 && !!rq.cost_known
      && amount(caseRuns?.find((row) => row.runId === rq.run_id));
    if (frozen.route === "openai-responses" && (!rq?.calls?.length || rq.calls.some((c) => c.finishReason === "failed" || c.finishReason === "error"))) raw.httpError ??= "Luna provider rejection or missing invocation";
    const caseFiles = (view?.files ?? []).map((f, i) => ({ id: `f${i + 1}-${String(f.sha256 ?? "").slice(0, 8)}`, name: f.name }));
    const text = raw.transcript.filter((m) => m.role === "assistant").map((m) => m.text).join("\n");
    raw.scoreInput = { outcome: sub?.outcome, proposals: sub?.outcome?.proposals ?? [], files: caseFiles, text, executed };
  }
  const after = await ledgerNow().catch(() => null);
  const expRun = after?.runs.find((row) => row.runId === raw.requests?.[0]?.run_id);
  const paired = raw.accountingOk && expRun?.settled && !expRun.uncertain && !expRun.unreconciled
    && Math.abs(expRun.spentUsd - raw.costUsd) <= 1e-6;
  raw.accountingOk = Boolean(paired);
  raw.experimentRun = expRun ?? null;
  const body = JSON.stringify(raw, null, 1);
  writeFileSync(`${OUT}/raw/${u.id}.json`, body);
  appendFileSync(`${OUT}/raw.sha256`, `${createHash("sha256").update(body).digest("hex")}  raw/${u.id}.json\n`);
  const why = after ? stopCheck({
    rec: { executed: raw.scoreInput?.executed, containerRuns: raw.containerRuns ?? 0, outcome: raw.scoreInput?.outcome, httpError: raw.httpError, accountingOk: raw.accountingOk },
    state: { ...after, capUsd: frozen.capUsd, requestUsd: 0.03 }, status: (await api("/status")).data, frozen, beforeRequest: false
  }) : "experiment accounting is unavailable";
  console.log(`${u.id} ${raw.scoreInput?.outcome?.state ?? "no-outcome"} cost=${raw.costUsd ?? "?"}`);
  if (why) { stopped = `after ${u.id}: ${why}`; break; }
}
const experimentLedger = await ledgerNow().catch(() => null);
if (!experimentLedger) stopped ??= "experiment accounting is unavailable";
writeFileSync(`${OUT}/run-summary.json`, JSON.stringify({ stopped, experimentLedger, finishedAt: new Date().toISOString() }, null, 1));
console.log(stopped ? `STOPPED: ${stopped} (evaluation incomplete)` : "run finished");
if (stopped) process.exitCode = 1;
