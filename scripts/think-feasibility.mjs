// Think v0 routing feasibility harness. PREPARED, NOT RUN: the live mode makes real Workers AI calls (billed) and therefore needs the owner's
// separate approval of the experiment plan (docs/phase2-experiment-plan.md) and a deployment with the AI binding and MIRA_THINK_ENABLED=true.
//   node scripts/think-feasibility.mjs --dry                       validate the utterance set and print the plan (no network, no cost)
//   MIRA_BASE=... node scripts/think-feasibility.mjs --run --confirm-experiment [--only T01,Q01] [--stop-usd 0.40]
// One fresh synthetic case per utterance (the Think budget is per case). The harness NEVER approves a pending action: it records it.
// Automatic scoring covers what tool calls prove (did Think propose startUtility, for which utility/files/params; did it start anything
// without approval); whether a non-starting reply is a good question or a good refusal is read by a human from the printed transcript.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { score } from "./lib/routing-score.mjs";

const SET = JSON.parse(readFileSync("evals/think-routing/utterances.dev.json", "utf8"));
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };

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

if (flag("--dry") || !flag("--run")) {
  const errs = validate();
  const byKind = {};
  for (const u of SET.utterances) byKind[u.expect.kind] = (byKind[u.expect.kind] ?? 0) + 1;
  console.log(JSON.stringify({ set: SET.set, utterances: SET.utterances.length, byKind, languages: { ko: SET.utterances.filter((u) => u.lang === "ko").length, en: SET.utterances.filter((u) => u.lang === "en").length }, errors: errs }, null, 1));
  console.log("DRY RUN: nothing was sent. Live mode needs --run --confirm-experiment and the owner's approval of the experiment plan.");
  process.exit(errs.length ? 1 : 0);
}

if (!flag("--confirm-experiment")) { console.error("refusing to run: pass --confirm-experiment (this calls a billed model)"); process.exit(2); }
const B = process.env.MIRA_BASE;
const studio = readFileSync("runs/.studio-token", "utf8").trim();
const H = { authorization: `Bearer ${studio}`, "user-agent": "mira-think-feasibility" };
const call = async (m, p, body, raw, extra = {}) => { const r = await fetch(`${B}/api/studio${p}`, { method: m, headers: { ...H, ...extra, ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) }); let data = null; try { data = await r.json(); } catch { /* none */ } return { status: r.status, data }; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stopUsd = Number(opt("--stop-usd", "0.40"));
const only = opt("--only", "") ? new Set(opt("--only").split(",")) : null;

const status = (await call("GET", "/status")).data;
if (!status.thinkEnabled) { console.error(`Think is not enabled on this deployment (model ${status.thinkModel}).`); process.exit(2); }
console.log(`model ${status.thinkModel}; Think budget per case $${status.thinkBudgetUsd}; stop at cumulative $${stopUsd}`);

mkdirSync("runs/think-feasibility", { recursive: true });
const results = []; let totalUsd = 0;
for (const u of SET.utterances.filter((x) => !only || only.has(x.id))) {
  if (totalUsd >= stopUsd) { console.log(`STOP: cumulative cost $${totalUsd.toFixed(4)} reached the stop limit`); break; }
  const cid = (await call("POST", "/cases", { title: `think-feasibility ${u.id}` })).data.id;
  const ack = (await call("POST", `/cases/${cid}/ack`)).data;
  for (const name of SET.fixtures[u.case]) { const b = Buffer.from(`synthetic placeholder for ${name}`); await call("PUT", `/cases/${cid}/files?name=${encodeURIComponent(name)}&ack=${ack.ackId}&role=reference`, b, true, { "content-length": String(b.length) }); }
  const t0 = Date.now();
  const r = await call("POST", `/cases/${cid}/ask`, { text: u.text, key: `${u.id}-${Date.now()}` });
  if (r.status !== 202) { results.push({ id: u.id, ok: false, notes: [`ask refused: ${JSON.stringify(r.data)}`] }); continue; }
  let sub = null;
  for (let i = 0; i < 60; i++) { await sleep(2000); sub = (await call("GET", `/cases/${cid}/ask/${r.data.submission.submissionId ?? r.data.submission.id ?? ""}`)).data; if (sub && ["completed", "failed", "cancelled", "rejected", "interrupted"].includes(String(sub.status))) break; }
  const ms = Date.now() - t0;
  const transcript = (await call("GET", `/cases/${cid}/ask/transcript`)).data?.transcript ?? [];
  const approvals = (await call("GET", `/cases/${cid}/ask`)).data?.approvals ?? [];
  const budget = (await call("GET", `/cases/${cid}`)).data;
  const thinkRun = budget.runs.find((x) => x.role === "think");
  const cost = thinkRun?.ledger?.spentUsd ?? 0;
  totalUsd += cost;
  const s = score(u, transcript);
  results.push({ ...s, pendingApprovals: approvals.length, costUsd: cost, latencyMs: ms, status: sub?.status ?? null });
  console.log(`${s.ok ? "ok  " : "FAIL"} ${u.id} ${u.expect.kind.padEnd(22)} started=${s.started} pending=${approvals.length} $${cost.toFixed(4)} ${ms}ms ${s.notes.join("; ")}`);
}
writeFileSync("runs/think-feasibility/results.json", JSON.stringify({ set: SET.set, model: status.thinkModel, totalUsd, results }, null, 1));
console.log(`done: ${results.filter((x) => x.ok).length}/${results.length} automatic checks; total $${totalUsd.toFixed(4)}; transcripts for human reading in runs/think-feasibility/results.json`);
