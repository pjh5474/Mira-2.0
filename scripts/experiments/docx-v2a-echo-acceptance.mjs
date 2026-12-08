// DOCX quality V2-A: deployed Echo acceptance on company-test (no model, no cost). Uses only the existing Studio, admin and Echo routes.
// One fresh synthetic case: an Echo Writer run and an Echo Judge run on the SIM-WREN template and the saved Arm A DOCX (copies), then
//   - run views: outcome, agentImage evidence (deployed image and baked manifest), toolchain probe;
//   - /diag/skills (Writer and Judge role isolation), /diag/capture (RUN_CONVENTIONS delivered to the real CLI), /diag/render (both DOCX);
//   - status: Echo, paid off, TEST indicator, version; authorization: unauthenticated and wrong-token requests refused.
// Refuses any target but company-test and any deployment not in Echo. Tokens are read from the target's token files and never printed.
//   node scripts/experiments/docx-v2a-echo-acceptance.mjs [--out runs/docx-quality/v2a/echo]
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { TARGETS, tokenPaths } from "../lib/mode-vars.mjs";

const args = process.argv.slice(2);
const out = args.includes("--out") ? args[args.indexOf("--out") + 1] : "runs/docx-quality/v2a/echo";
const T = TARGETS["company-test"];
const tok = tokenPaths(T, homedir());
const studio = readFileSync(tok.studio, "utf8").trim(), admin = readFileSync(tok.admin, "utf8").trim();
const sha = (b) => createHash("sha256").update(b).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EXPECT = {
  writer: "registry.cloudflare.com/3f56ec3309aa3e1dc475e4d21acd334a/mira-agent-writer@sha256:df06b72b46fa97aba573ab25d8360c71708c025d3d341897c3106f46468dd3c4",
  judge: "registry.cloudflare.com/3f56ec3309aa3e1dc475e4d21acd334a/mira-agent-judge@sha256:b01fc6919aa34cbb098619255184f49ed960eb8d10188cdef0c0087e39de5ed6",
  skills: { writer: "7b9f1cfc926830a751f69bae6c49b0376973100f5c96df36c9197b2607c21806", judge: "81a22b517b41e51b46a434cbb1ae90d66927886d5453630dd96f76b8b17c527f" }
};
const FILES = [
  ["TPL-MON-007-02_Follow-up-letter-template.docx", "evals/sim-wren/sources/TPL-MON-007-02_Follow-up-letter-template.docx"],
  ["WRN-204_Site01_IMV3_Follow-up-letter_DRAFT.docx", "runs/sim-wren/writer-cmp-1/arm-A/artifacts/WRN-204_Site01_IMV3_Follow-up-letter_DRAFT.docx"]
];
async function call(token, p, m = "GET", body, raw, h = {}) {
  const r = await fetch(T.base + p, { method: m, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...h, ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}) },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  const t = await r.text(); let data = null; try { data = JSON.parse(t); } catch { /* text */ }
  return { status: r.status, data, text: t };
}
const api = (m, p, body, raw, h) => call(studio, "/api/studio" + p, m, body, raw, h);
const adm = (m, p, body) => call(admin, p, m, body);
const rec = { target: T.env, base: T.base, startedAt: new Date().toISOString(), checks: [], runs: {}, diag: {} };
const check = (name, ok, detail) => { rec.checks.push({ name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail !== undefined ? "  " + JSON.stringify(detail).slice(0, 300) : ""}`); };
mkdirSync(out, { recursive: true });

const st = (await api("GET", "/status")).data ?? {};
rec.status = st;
check("Echo, paid execution off", st.runtime === "echo" && st.paidExecution === false, { runtime: st.runtime, paid: st.paidExecution, version: st.version });
if (!(st.runtime === "echo" && st.paidExecution === false)) { writeFileSync(join(out, "acceptance.json"), JSON.stringify(rec, null, 1)); process.exit(2); }
check("TEST indicator", st.environmentIndicator === "TEST", st.environmentIndicator);
// Authorization: no token, and the Studio token on an admin route, are refused; an Echo action on an unknown run is not found.
const noTok = await call(null, "/api/studio/status");
const wrongRole = await call(studio, "/api/admin/template/state", "POST", {});
check("unauthenticated Studio request refused", [401, 403].includes(noTok.status), noTok.status);
check("Studio token refused on an admin route", [401, 403].includes(wrongRole.status), wrongRole.status);

const cid = (await api("POST", "/cases", { title: "DOCX quality V2-A Echo acceptance (synthetic SIM-WREN copies)" })).data?.id;
check("case created", !!cid, cid);
const ack = (await api("POST", `/cases/${cid}/ack`)).data;
for (const [name, path] of FILES) {
  const b = readFileSync(path);
  const r = await api("PUT", `/cases/${cid}/files?name=${encodeURIComponent(name)}&ack=${ack.ackId}&role=reference`, b, true, { "content-length": String(b.length) });
  check(`upload ${name}`, r.status === 201, { status: r.status, sha256: sha(b) });
}
const waitRun = async (rid, maxMs = 20 * 60000) => { const end = Date.now() + maxMs; for (;;) { const r = await api("GET", `/cases/${cid}/runs/${rid}`); if (r.data?.finished || Date.now() > end) return r.data; await sleep(4000); } };
async function observe(role, rid) {
  const v = await waitRun(rid);
  const t = (await adm("GET", `/api/tasks/${rid}`)).data ?? {}; const s = t.record ?? t;
  rec.runs[role] = { runId: rid, outcome: v?.outcome, status: v?.status, agentImage: s.agentImage ?? null, toolchainProbe: s.toolchainProbe ?? null, startup: v?.timings?.startup ?? null };
  check(`${role}: Echo run succeeded`, v?.outcome === "succeeded", { outcome: v?.outcome, status: v?.status });
  const ai = s.agentImage ?? {};
  const img = JSON.stringify(ai);
  check(`${role}: container image is the candidate digest`, img.includes(EXPECT[role].split("@")[1]), ai.observed ?? ai);
  check(`${role}: agentImage observed ok (image and baked manifest match)`, ai.observed?.ok === true, ai.observed);
  check(`${role}: baked Skills digest unchanged`, img.includes(EXPECT.skills[role]), null);
  return v;
}
const w = await api("POST", `/cases/${cid}/runs`, { task: "custom-document-task", instructions: "DOCX quality V2-A Echo acceptance (synthetic)", files: FILES.map(([n]) => n) });
check("Writer Echo run accepted", w.status === 202, { status: w.status, body: w.text.slice(0, 200) });
const wid = w.data?.runId;
await observe("writer", wid);
// Diagnostics need the run's container: wake it once if it has stopped.
async function diag(rid, kind, q = "") {
  let r = await adm("POST", `/api/echo/${rid}/diag/${kind}${q}`, {});
  if (r.status !== 200 || /container not running/.test(r.text)) { await adm("POST", `/api/echo/${rid}/wake`, {}); await sleep(5000); r = await adm("POST", `/api/echo/${rid}/diag/${kind}${q}`, {}); }
  return r;
}
const W = ["protocol-deviation-report", "document-revision", "custom-document-task", "document-edit-smoke"];
const wsk = await diag(wid, "skills");
rec.diag.writerSkills = wsk.data ?? wsk.text;
check("Writer container: its task Skills present", wsk.status === 200 && W.every((x) => wsk.text.includes(x)), wsk.status);
const cap = await diag(wid, "capture");
const capOut = (() => { try { return JSON.parse(cap.data?.out ?? "null"); } catch { return null; } })();
const sys = capOut?.full_request?.system;
const sysText = Array.isArray(sys) ? sys.map((b) => b.text ?? "").join("\n") : String(sys ?? "");
const { RUN_CONVENTIONS } = await import("../../src/runtime/setup.ts").catch(() => ({}));
rec.diag.capture = { status: cap.status, code: cap.data?.code, systemBlocks: capOut?.system_blocks, skills: capOut?.skill_names_in_request, systemSha256: sha(sysText) };
writeFileSync(join(out, "capture-system.txt"), sysText);
const needles = ["DOCX Korean and mixed-language text", 'w:lang w:val="en-US"', "DOCX tables and page flow", "At most two repair rounds", "Never shorten, delete or reword clinical content"];
check("deployed Writer CLI receives the new RUN_CONVENTIONS", cap.status === 200 && needles.every((n) => sysText.split(n).length === 2), needles.map((n) => sysText.split(n).length - 1));
if (RUN_CONVENTIONS) check("RUN_CONVENTIONS verbatim, exactly once (equal to the committed code)", sysText.split(RUN_CONVENTIONS).length === 2, null);
for (const [name] of FILES) {
  const r = await diag(wid, "render", `?name=${encodeURIComponent(name)}`);
  const res = (() => { try { return JSON.parse(r.data?.out ?? "null"); } catch { return null; } })();
  rec.diag[`render:${name}`] = res ?? r.text.slice(0, 500);
  writeFileSync(join(out, `render-${name}.json`), JSON.stringify(res, null, 1));
  check(`render ${name}: Calibri resolves to Carlito, Carlito embedded`, /Carlito/.test(res?.fc_match?.Calibri ?? "") && (res?.default?.fonts ?? []).some((f) => /Carlito/.test(f)), { fcCalibri: res?.fc_match?.Calibri, pages: res?.default?.pages, fonts: res?.default?.fonts });
}
// Judge: Echo review of the Echo Writer run; role isolation in its own container.
await sleep(3000);
const j = await api("POST", `/cases/${cid}/judge`, { runId: wid });
check("Judge Echo run accepted", j.status === 202, { status: j.status, body: j.text.slice(0, 200) });
if (j.data?.runId) {
  await observe("judge", j.data.runId);
  const jd = await diag(j.data.runId, "skills");
  rec.diag.judgeSkills = jd.data ?? jd.text;
  check("Judge container: document-review and docx present, no Writer task Skill", jd.status === 200 && /document-review/.test(jd.text) && /docx/.test(jd.text) && !W.some((x) => jd.text.includes(x)), jd.status);
}
await sleep(5000);
const led = (await adm("GET", `/api/admin/ledger/${cid}`)).data;
rec.ledger = led;
check("case ledger: no open or unreconciled run", Array.isArray(led?.runs) && led.runs.every((r) => r.settled && !r.unreconciled), led?.runs?.map((r) => ({ role: r.role, settled: r.settled, unreconciled: r.unreconciled })));
rec.caseId = cid; rec.finishedAt = new Date().toISOString();
rec.passed = rec.checks.filter((c) => c.ok).length; rec.total = rec.checks.length;
writeFileSync(join(out, "acceptance.json"), JSON.stringify(rec, null, 1));
console.log(`${rec.passed}/${rec.total} checks passed; case ${cid}`);
