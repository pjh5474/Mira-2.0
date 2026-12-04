// Focused prebuilt-image smoke (echo only; no model, no cost). Two writer runs and two Judge reviews, in two fresh synthetic cases.
// Per run: outcome, agentImage evidence, toolchain probe, startup breakdown; /diag/skills role isolation for each role.
//   node runs/agent-image/smoke/prebuilt-smoke.mjs <IN_DIR>
// Tokens are read from the git-ignored files and never printed. Never touches existing cases.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const B = "https://mira-dev.warwarsn.workers.dev", DIR = process.argv[2];
const studio = readFileSync("runs/.studio-token", "utf8").trim(), admin = readFileSync("runs/.admin-token", "utf8").trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(token, p, m = "GET", body, raw, h = {}) {
  const r = await fetch(B + p, { method: m, headers: { authorization: `Bearer ${token}`, ...h, ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  const t = await r.text(); let data = null; try { data = JSON.parse(t); } catch { /* text */ }
  return { status: r.status, data, text: t };
}
const api = (m, p, body, raw, h) => call(studio, "/api/studio" + p, m, body, raw, h);
const adm = (m, p, body) => call(admin, p, m, body);
const out = { startedAt: new Date().toISOString(), runs: [], diag: {} };
const checks = [];
const check = (name, ok, detail) => { checks.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail !== undefined ? "  " + JSON.stringify(detail) : ""}`); };

const st = (await api("GET", "/status")).data;
check("deployment is echo, paid off", st?.runtime === "echo" && st?.paidExecution === false, { runtime: st?.runtime, paid: st?.paidExecution });
if (!(st?.runtime === "echo" && st?.paidExecution === false)) process.exit(2);

const names = readdirSync(DIR).sort();
async function newCase(title) {
  const cid = (await api("POST", "/cases", { title })).data.id;
  const ack = (await api("POST", `/cases/${cid}/ack`)).data;
  for (const n of names) { const buf = readFileSync(`${DIR}/${n}`); await api("PUT", `/cases/${cid}/files?name=${encodeURIComponent(n)}&ack=${ack.ackId}&role=reference`, buf, true, { "content-length": String(buf.length) }); }
  return cid;
}
const waitRun = async (cid, rid, maxMs = 20 * 60000) => { const end = Date.now() + maxMs; for (;;) { const r = await api("GET", `/cases/${cid}/runs/${rid}`); if (r.data?.finished || Date.now() > end) return r.data; await sleep(4000); } };
const settled = async (cid, maxMs = 3 * 60000) => { const end = Date.now() + maxMs; for (;;) { const l = (await adm("GET", `/api/admin/ledger/${cid}`)).data; if (!l?.runs?.some((r) => !r.settled) || Date.now() > end) return; await sleep(3000); } };

async function record(label, cid, rid) {
  const v = await waitRun(cid, rid);
  const t = (await adm("GET", `/api/tasks/${rid}`)).data ?? {}; const s = t.record ?? t; // the run view carries agentImage and toolchainProbe; /state does not
  const row = { label, caseId: cid, runId: rid, role: v?.role, outcome: v?.outcome, status: v?.status, elapsedMs: v?.elapsedMs, initMs: v?.timings?.initMs, agentMs: v?.timings?.agentMs, startup: v?.timings?.startup,
    agentImage: s.agentImage ?? null, toolchainProbe: s.toolchainProbe ?? null, refusal: v?.refusal ?? s.refusal ?? null, stageError: v?.stageError ?? s.stageError ?? null };
  out.runs.push(row);
  check(`${label}: outcome succeeded`, v?.outcome === "succeeded", { outcome: v?.outcome, status: v?.status, stageError: row.stageError });
  check(`${label}: agentImage observed ok (image and baked manifest match)`, s.agentImage?.observed?.ok === true, s.agentImage?.observed ? { imageMatches: s.agentImage.observed.imageMatches, skillsMatch: s.agentImage.observed.skillsMatch, role: s.agentImage.observed.manifest?.role } : s.agentImage ?? null);
  console.log(`INFO  ${label} init ${Math.round((row.initMs ?? 0) / 1000)}s startup ${JSON.stringify(row.startup)}`);
  return v;
}

for (const k of [1, 2]) {
  const cid = await newCase(`prebuilt image smoke ${k} (synthetic)`);
  console.log(`INFO  case ${k}: ${cid}`);
  const w = await api("POST", `/cases/${cid}/runs`, { task: "custom-document-task", instructions: "prebuilt image smoke (synthetic)", files: names });
  check(`writer ${k} accepted`, w.status === 202, { status: w.status, body: w.text.slice(0, 160) });
  if (w.status !== 202) continue;
  const wv = await record(`writer ${k}`, cid, w.data.runId);
  await settled(cid);
  if (wv?.outcome !== "succeeded") continue;
  const j = await api("POST", `/cases/${cid}/judge`, { runId: w.data.runId });
  check(`judge ${k} accepted`, j.status === 202, { status: j.status, body: j.text.slice(0, 160) });
  if (j.status !== 202) continue;
  await record(`judge ${k}`, cid, j.data.runId);
  if (k === 1) {
    const W = ["protocol-deviation-report", "document-revision", "custom-document-task", "document-edit-smoke"];
    const jd = await adm("POST", `/api/echo/${j.data.runId}/diag/skills`, {}), wd = await adm("POST", `/api/echo/${w.data.runId}/diag/skills`, {});
    out.diag = { judge: { status: jd.status, text: jd.text }, writer: { status: wd.status, text: wd.text } };
    check("judge container: document-review and docx Skills present, no writer task Skill", jd.status === 200 && /document-review/.test(jd.text) && /docx/.test(jd.text) && !W.some((x) => jd.text.includes(x)));
    check("writer container: its task Skills present (control)", wd.status === 200 && W.some((x) => wd.text.includes(x)));
  }
}
out.finishedAt = new Date().toISOString();
out.passed = checks.filter((c) => c.ok).length; out.total = checks.length;
writeFileSync("runs/agent-image/smoke/prebuilt-smoke.json", JSON.stringify(out, null, 1));
console.log(`${out.passed}/${out.total} checks passed`);
