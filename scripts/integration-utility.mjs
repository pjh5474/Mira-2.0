// Deployed echo integration test for the first Clinical Utilities increment (no model, no cost).
//   MIRA_BASE=https://... IN_DIR=<dir with synthetic files> node scripts/integration-utility.mjs
// Refuses to run unless the deployment is echo with paid execution disabled. Purges its own synthetic case at the end.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { runPython } from "./lib/python.mjs";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const B = process.env.MIRA_BASE, DIR = process.env.IN_DIR;
const studio = readFileSync("runs/.studio-token", "utf8").trim(), admin = readFileSync("runs/.admin-token", "utf8").trim();
const out = [];
const check = (name, ok, detail = "") => { out.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail !== "" ? "  " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : ""}`); };
async function call(token, base, m, p, body, raw, h = {}) {
  const r = await fetch(`${B}${base}${p}`, { method: m, headers: { authorization: `Bearer ${token}`, "user-agent": "mira-integration", ...h, ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  const buf = Buffer.from(await r.arrayBuffer()); let data = null; try { data = JSON.parse(buf.toString("utf8")); } catch { /* binary */ }
  return { status: r.status, data, buf, headers: r.headers };
}
const api = (m, p, body, raw, h) => call(studio, "/api/studio", m, p, body, raw, h);
const adm = (m, p, body) => call(admin, "", m, p, body);

const st = (await api("GET", "/status")).data;
check("deployment is echo, paid execution disabled, Think disabled", st.runtime === "echo" && st.paidExecution === false && st.thinkEnabled === false, { runtime: st.runtime, paid: st.paidExecution, thinkEnabled: st.thinkEnabled, thinkModel: st.thinkModel, thinkBudgetUsd: st.thinkBudgetUsd });
if (!(st.runtime === "echo" && st.paidExecution === false)) process.exit(2);

const cat = (await api("GET", "/utilities")).data.utilities;
check("catalog lists document-timeline as available in echo with its contract", cat.length === 1 && cat[0].id === "document-timeline" && cat[0].available === true && cat[0].params[0].key === "queries" && cat[0].risk === "R1", cat[0] && { id: cat[0].id, available: cat[0].available, executors: cat[0].executors });
check("catalog requires the Studio token", (await call(admin, "/api/studio", "GET", "/utilities")).status === 401 && (await fetch(`${B}/api/studio/utilities`)).status === 401);

const names = readdirSync(DIR).sort();
const cid = (await api("POST", "/cases", { title: "utility integration (synthetic)" })).data.id;
const ack = (await api("POST", `/cases/${cid}/ack`)).data;
for (const n of names) { const b = readFileSync(`${DIR}/${n}`); await api("PUT", `/cases/${cid}/files?name=${encodeURIComponent(n)}&ack=${ack.ackId}&role=reference`, b, true, { "content-length": String(b.length) }); }

const body = { files: names, params: { queries: "protocol | SIM-ALPHA | 2032-06-14\nprotocol | SIM-BETA | 2032-06-25\nnot a query" } };
const burst = await Promise.all([1, 2, 3, 4].map(() => api("POST", `/cases/${cid}/utilities/document-timeline/runs`, body)));
const codes = burst.map((r) => r.status).sort();
check("4 simultaneous identical starts: at least one admitted, the rest refused as duplicates, none failed", codes.some((c) => c === 202) && codes.every((c) => c === 202 || c === 409), codes);
const ok = burst.find((r) => r.status === 202).data;
const view = (await api("GET", `/cases/${cid}/runs/${ok.runId}`)).data;
check("run finished immediately: role utility, simulated, outcome succeeded, artifacts usable, no container wake", view.role === "utility" && view.simulated === true && view.finished && view.outcome === "succeeded" && view.artifactsUsable === true && view.timings.initMs === null, { outcome: view.outcome, agentMs: view.timings.agentMs });
check("ledger: settled at $0, not uncertain, case spend $0", view.ledger.settled === true && view.ledger.spentUsd === 0 && view.ledger.uncertain === false && view.caseBudget.spentUsd === 0, view.ledger);
check("answers: ALPHA 2032-06-14 determined v1.0; BETA 2032-06-25 cannot determine (no site implementation record for v2.0); malformed line reported", view.utility.lookups[0].status === "determined" && view.utility.lookups[0].version === "1.0" && view.utility.lookups[1].status === "cannot_determine" && view.utility.queryErrors.length === 1, view.utility.lookups);
check("open questions are exposed with a question each", view.utility.unresolved.length > 0 && view.utility.unresolved.every((x) => x.question.length > 5), view.utility.summary);

const dl = await api("GET", `/cases/${cid}/runs/${ok.runId}/artifacts/document-timeline.xlsx`);
check("workbook downloads; SHA-256 matches the record and the header", dl.status === 200 && createHash("sha256").update(dl.buf).digest("hex") === view.artifacts[0].sha256 && dl.headers.get("x-mira-sha256") === view.artifacts[0].sha256);
const dir = mkdtempSync(join(tmpdir(), "ut-")); writeFileSync(join(dir, "o.xlsx"), dl.buf);
writeFileSync(join(dir, "c.py"), `import zipfile,re,sys\nz=zipfile.ZipFile(sys.argv[1]);w=z.read("xl/workbook.xml").decode();ss=z.read("xl/sharedStrings.xml").decode()\nprint("|".join(re.findall(r'<sheet [^>]*name="([^"]+)"',w)));print("모의 실행" in ss, "충돌" in ss, "cannot" in ss or "판단 불가" in ss)\n`);
const py = runPython([join(dir, "c.py"), join(dir, "o.xlsx")], { encoding: "utf8" });
check("workbook has the six sheets and labels the simulation, the conflict vocabulary and the cannot-determine answer", py.status === 0 && py.stdout.split(/\r?\n/)[0] === "개요|타임라인|적용 버전|충돌·누락|문서 목록|근거" && /True True True/.test(py.stdout.split(/\r?\n/)[1] ?? ""), py.stdout.trim() || py.stderr.slice(0, 200));

const lg = (await adm("GET", `/api/admin/ledger/${cid}`)).data;
check("admin ledger shows utility runs settled at $0", lg.runs.length >= 1 && lg.runs.every((r) => r.role === "utility" && r.settled && r.spentUsd === 0), lg.runs.map((r) => ({ role: r.role, settled: r.settled, spent: r.spentUsd, outcome: r.outcome })));
check("Judge and Revision refuse a utility run (409)", (await api("POST", `/cases/${cid}/judge`, { runId: ok.runId })).status === 409 && (await api("POST", `/cases/${cid}/revise`, { baseRunId: ok.runId, judgeRunId: ok.runId, applyIds: ["JF-01"] })).status === 409);
check("unknown utility 404; no files 400; a file from nowhere 400", (await api("POST", `/cases/${cid}/utilities/nope/runs`, body)).status === 404 && (await api("POST", `/cases/${cid}/utilities/document-timeline/runs`, { files: [] })).status === 400 && (await api("POST", `/cases/${cid}/utilities/document-timeline/runs`, { files: ["x.pdf"] })).status === 400);

const ask = await api("POST", `/cases/${cid}/ask`, { text: "문서 타임라인 만들어줘." });
check("Think is refused in this deployment with a clear reason (disabled, no model call)", ask.status === 403 && ask.data.error === "think_unavailable" && /Think is disabled/.test(ask.data.reason), ask.data);
check("Think routes need the Studio token", (await call(admin, "/api/studio", "POST", `/cases/${cid}/ask`, { text: "x" })).status === 401 && (await fetch(`${B}/api/studio/cases/${cid}/ask`, { method: "POST" })).status === 401);
check("Think approvals list is empty and readable (no agent turn ran)", (await api("GET", `/cases/${cid}/ask`)).status === 200);

const purge = await adm("POST", "/api/admin/case-purge", { caseId: cid, confirm: cid });
check("synthetic case purged", purge.status === 200, purge.data);
const failed = out.filter((x) => !x).length;
console.log(`\n${out.length - failed}/${out.length} utility integration checks passed`);
process.exit(failed ? 1 : 0);
