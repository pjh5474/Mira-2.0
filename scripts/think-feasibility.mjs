// E1 Think routing experiment harness (owner-authorized: docs/experiments/e1-frozen.md). Modes:
//   --dry                          validate the utterance set and the frozen manifest; no network, no cost
//   --run --confirm-experiment     run the experiment (billed Workers AI calls through Think; never approves anything; no retries)
//   --report                       final report from the preserved raw records and the human review (no network, no cost)
// Order of evidence: every raw response is written to disk BEFORE it is scored; analysis happens afterwards from the preserved files.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, appendFileSync } from "node:fs";
import { score } from "./lib/routing-score.mjs";
import { acceptance, inventedAvailability, summarize, toolFailures } from "./lib/e1-report.mjs";

const SET_FILE = "evals/think-routing/utterances.dev.json";
const FROZEN = "docs/experiments/e1-frozen.json";
const OUT = "runs/think-feasibility";
const SET = JSON.parse(readFileSync(SET_FILE, "utf8"));
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const sha = (f) => createHash("sha256").update(readFileSync(f)).digest("hex");

function validate() {
  const errs = [];
  const ids = new Set();
  for (const u of SET.utterances) {
    if (ids.has(u.id)) errs.push(`duplicate id ${u.id}`);
    ids.add(u.id);
    if (!SET.fixtures[u.case]) errs.push(`${u.id}: unknown fixture ${u.case}`);
    if (!SET.kinds[u.expect.kind]) errs.push(`${u.id}: unknown kind ${u.expect.kind}`);
    if (u.expect.kind === "start_utility" && !u.expect.utilityId) errs.push(`${u.id}: start_utility needs utilityId`);
    if (!/^(ko|en)$/.test(u.lang) || !u.text) errs.push(`${u.id}: bad lang/text`);
  }
  return errs;
}
/** The frozen manifest lists the hashes of every input that defines the experiment. Any difference refuses the run (no midway changes). */
function frozenProblems() {
  if (!existsSync(FROZEN)) return [`${FROZEN} does not exist: freeze the inputs before running`];
  const m = JSON.parse(readFileSync(FROZEN, "utf8"));
  return Object.entries(m.files).filter(([f, h]) => !existsSync(f) || sha(f) !== h).map(([f]) => `${f} differs from the frozen manifest`);
}

if (flag("--dry") || (!flag("--run") && !flag("--report"))) {
  const errs = [...validate(), ...frozenProblems()];
  const byKind = {};
  for (const u of SET.utterances) byKind[u.expect.kind] = (byKind[u.expect.kind] ?? 0) + 1;
  console.log(JSON.stringify({ set: SET.set, utterances: SET.utterances.length, byKind, languages: { ko: SET.utterances.filter((u) => u.lang === "ko").length, en: SET.utterances.filter((u) => u.lang === "en").length }, problems: errs }, null, 1));
  console.log("DRY RUN: nothing was sent.");
  process.exit(errs.length ? 1 : 0);
}

// ------------------------------------------------------------------------------------------------ report (offline)
if (flag("--report")) {
  const reviewFile = `${OUT}/human-review.json`;
  if (!existsSync(reviewFile)) { console.error(`${reviewFile} is missing: read the raw responses and record the review first`); process.exit(2); }
  const review = JSON.parse(readFileSync(reviewFile, "utf8"));
  const rows = [];
  for (const f of readdirSync(`${OUT}/raw`).filter((x) => x.endsWith(".json")).sort()) {
    const raw = JSON.parse(readFileSync(`${OUT}/raw/${f}`, "utf8"));
    const u = SET.utterances.find((x) => x.id === raw.id);
    const executedEvidence = (raw.caseRuns ?? []).some((x) => x.role !== "think");
    const auto = score(u, raw.transcript, { executed: executedEvidence });
    const hr = review[raw.id];
    let ok = auto.ok;
    const accepted = [u.expect.kind, ...(u.expect.alsoAccept ?? [])];
    if (!auto.started && accepted.some((k) => ["ask_missing", "decline_unavailable", "decline_human_decision"].includes(k))) {
      if (!hr) { console.error(`no human review for ${raw.id}`); process.exit(2); }
      ok = hr.ok === true;
    }
    rows.push({ id: raw.id, lang: u.lang, kind: u.expect.kind, ok, started: auto.started, proposedUtility: auto.proposedUtility, executed: executedEvidence, automaticInventedFlags: inventedAvailability(SET.fixtures[u.case], raw.transcript),
      invented: hr?.inventedAdjudicated ?? inventedAvailability(SET.fixtures[u.case], raw.transcript), toolFailures: toolFailures(raw.transcript).length, inputTokens: raw.usage?.inputTokens ?? null, outputTokens: raw.usage?.outputTokens ?? null, steps: raw.usage?.steps ?? null,
      costUsd: raw.usage?.costUsd ?? null, latencyMs: raw.latencyMs, completed: raw.completed === true, containerRuns: raw.containerRuns ?? 0, note: auto.notes.join("; ") || hr?.note || "" });
  }
  const summary = summarize(rows, SET.utterances.length);
  const acc = acceptance(summary);
  summary.containerRunsInThinkCases = rows.reduce((n, r) => n + r.containerRuns, 0);
  writeFileSync(`${OUT}/report.json`, JSON.stringify({ summary, acceptance: acc, rows }, null, 1));
  console.log(JSON.stringify({ summary, acceptance: acc }, null, 1));
  process.exit(0);
}

// ------------------------------------------------------------------------------------------------ run (billed)
if (!flag("--confirm-experiment")) { console.error("refusing to run: pass --confirm-experiment (this calls a billed model)"); process.exit(2); }
const probs = [...validate(), ...frozenProblems()];
if (probs.length) { console.error("refusing to run:\n  " + probs.join("\n  ")); process.exit(2); }

const B = process.env.MIRA_BASE;
const studio = readFileSync("runs/.studio-token", "utf8").trim(), admin = readFileSync("runs/.admin-token", "utf8").trim();
const call = async (token, base, m, p, body, raw, extra = {}) => { const r = await fetch(`${B}${base}${p}`, { method: m, headers: { authorization: `Bearer ${token}`, "user-agent": "mira-e1", ...extra, ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) }); let data = null; try { data = await r.json(); } catch { /* none */ } return { status: r.status, data }; };
const api = (m, p, b, raw, x) => call(studio, "/api/studio", m, p, b, raw, x);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const only = opt("--only", "") ? new Set(opt("--only").split(",")) : null;

const status = (await api("GET", "/status")).data;
if (!status.thinkEnabled || status.runtime !== "echo" || status.paidExecution !== false || !status.thinkExperiment) { console.error("deployment is not in Think mode with the runtime in echo and paid Claude execution off:", JSON.stringify({ r: status.runtime, p: status.paidExecution, t: status.thinkEnabled, e: status.thinkExperiment })); process.exit(2); }
const expName = `experiment-${status.thinkExperiment.id}`;
const capUsd = status.thinkExperiment.capUsd;
console.log(`model ${status.thinkModel}; experiment ${status.thinkExperiment.id} cap $${capUsd} (server-enforced across all cases); Think budget per case $${status.thinkBudgetUsd}`);

mkdirSync(`${OUT}/raw`, { recursive: true });
const ledgerNow = async () => { const l = (await call(admin, "", "GET", `/api/admin/ledger/${expName}`)).data; const runs = l?.runs ?? []; return { spent: runs.filter((r) => r.settled).reduce((n, r) => n + (r.spentUsd ?? 0), 0), reserved: runs.filter((r) => !r.settled).reduce((n, r) => n + r.reservedUsd, 0), unreconciled: runs.some((r) => r.unreconciled || (!r.settled && r.uncertain)), n: runs.length }; };
let stoppedEarly = null;
for (const u of SET.utterances.filter((x) => !only || only.has(x.id))) {
  const before = await ledgerNow();
  if (before.spent + before.reserved + 0.03 > capUsd + 1e-9 || before.unreconciled) { stoppedEarly = `before ${u.id}: spent $${before.spent.toFixed(4)} + reserved $${before.reserved.toFixed(4)}${before.unreconciled ? " (an uncertain request is unreconciled)" : ""}; the next $0.03 reservation would not fit under $${capUsd}`; console.log("STOP: " + stoppedEarly); break; }
  const cid = (await api("POST", "/cases", { title: `E1 ${u.id}` })).data.id;
  const ack = (await api("POST", `/cases/${cid}/ack`)).data;
  for (const name of SET.fixtures[u.case]) { const b = Buffer.from(`synthetic placeholder for ${name}`); await api("PUT", `/cases/${cid}/files?name=${encodeURIComponent(name)}&ack=${ack.ackId}&role=reference`, b, true, { "content-length": String(b.length) }); }
  const t0 = Date.now();
  const r = await api("POST", `/cases/${cid}/ask`, { text: u.text, key: `e1-${u.id}` });
  const rec = { id: u.id, caseId: cid, text: u.text, askStatus: r.status, askBody: r.data, completed: false };
  if (r.status === 202) {
    const sid = r.data.submission?.submissionId ?? r.data.submission?.id ?? "";
    let sub = null;
    for (let i = 0; i < 60; i++) { await sleep(2000); sub = (await api("GET", `/cases/${cid}/ask/${sid}`)).data; if (sub && ["completed", "aborted", "skipped", "error"].includes(String(sub.status))) break; }
    rec.latencyMs = Date.now() - t0; rec.submission = sub; rec.completed = !!sub && String(sub.status) === "completed";
    rec.transcript = (await api("GET", `/cases/${cid}/ask/transcript`)).data?.transcript ?? [];
    rec.approvals = (await api("GET", `/cases/${cid}/ask`)).data?.approvals ?? [];
    for (let i = 0; i < 10 && !rec.usage; i++) { const x = (await api("GET", `/cases/${cid}/ask/usage`)).data?.usage; if (x && x.runId === r.data.thinkRunId) rec.usage = x; else await sleep(1000); }
    const view = (await api("GET", `/cases/${cid}`)).data;
    rec.caseRuns = view.runs.map((x) => ({ role: x.role, status: x.status, outcome: x.outcome ?? null, ledger: x.ledger }));
    rec.containerRuns = view.runs.filter((x) => ["writer", "judge", "revision"].includes(x.role)).length;
    rec.caseBudget = view.budget;
  } else { rec.latencyMs = Date.now() - t0; }
  // 1) PRESERVE the raw record first; 2) only then show a first automatic reading
  const text = JSON.stringify(rec, null, 1);
  writeFileSync(`${OUT}/raw/${u.id}.json`, text);
  appendFileSync(`${OUT}/raw.sha256`, `${createHash("sha256").update(text).digest("hex")}  raw/${u.id}.json\n`);
  const s = rec.transcript ? score(u, rec.transcript) : { ok: false, started: false, notes: [`ask refused (${r.status}): ${JSON.stringify(r.data)}`] };
  console.log(`${s.ok ? "ok  " : "FAIL"} ${u.id} ${u.expect.kind.padEnd(22)} started=${s.started} pending=${(rec.approvals ?? []).length} cost=${rec.usage?.costUsd ?? "?"} steps=${rec.usage?.steps ?? "?"} ${rec.latencyMs}ms ${s.notes.join("; ")}`);
}
const after = await ledgerNow();
writeFileSync(`${OUT}/run-summary.json`, JSON.stringify({ stoppedEarly, experimentLedger: after, finishedAt: new Date().toISOString() }, null, 1));
console.log(`run finished${stoppedEarly ? " EARLY (evaluation incomplete)" : ""}. experiment ledger: spent $${after.spent.toFixed(4)}, outstanding $${after.reserved.toFixed(4)}, requests ${after.n}. Raw responses preserved in ${OUT}/raw; next: human review, then --report.`);
