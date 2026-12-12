// Clinical writing Skills, before/after comparison (owner brief 2026-12-12). Four synthetic SIM-KESTREL documents (MVR, Follow-up Letter,
// Protocol Deviation Report, CAPA), the same briefs and inputs in both arms, Studio Writer runs on company-test (custom-document-task).
// The "skill" arm only adds the documentType that selects the shared clinical writing Skill; nothing else differs.
//   node scripts/experiments/clinical-skills-compare.mjs baseline|skill [mvr,ful,pd,capa]   -> runs/clinical-skills-compare/<arm>/<doc>/
// One Studio case per document (a case runs one Writer at a time), all documents in parallel.
// Paid: one Writer run per document (company-test per-run limit). Studio token from %USERPROFILE%\.mira\company-test\studio-token.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const arm = process.argv[2];
if (arm !== "baseline" && arm !== "skill") throw new Error("usage: clinical-skills-compare.mjs baseline|skill");
const BASE = process.env.MIRA_BASE ?? "https://mira-company-test.miraculuscs.workers.dev";
const TOKEN = readFileSync(join(homedir(), ".mira", "company-test", "studio-token"), "utf8").trim();
const DIR = "evals/company-knowledge/sim-kestrel";
const OUT = `runs/clinical-skills-compare/${arm}`;
mkdirSync(OUT, { recursive: true });

const EVIDENCE = ["ks07-rmv04-visit-worksheet.txt", "ks07-correspondence.txt", "kst204-protocol-v3.0-excerpt.txt", "KST-204_Project_Management_Plan_v2.0.pdf"];
const CASES = [
  { id: "mvr", documentType: "monitoring-visit-report", template: "T_KS_014_02_01_Monitoring_Visit_Report_V2.1.docx",
    files: [...EVIDENCE, "HCR_SOP_002_SMG_03_V2.1_20360115.pdf"], output: "KS07_RMV-04_Monitoring_Visit_Report.docx",
    brief: "KST-204 KS-07 사이트의 RMV-04(2037-03-09) 정기 모니터링 방문 보고서를 첨부한 현행 MVR 서식으로 작성해 주세요. 방문 워크시트, 사이트 연락 기록, 프로토콜 발췌, PMP와 모니터링 SOP를 근거로 사용하세요." },
  { id: "ful", documentType: "follow-up-letter", template: "T_KS_014_02_04_Monitoring_Follow-up_Letter_V2.1.docx",
    files: [...EVIDENCE, "HCR_SOP_002_SMG_03_V2.1_20360115.pdf"], output: "KS07_RMV-04_Follow-up_Letter.docx",
    brief: "RMV-04 방문 후 KS-07 연구책임자에게 보낼 Follow-up Letter를 첨부한 현행 서식으로 작성해 주세요. 방문 워크시트와 사이트 연락 기록을 근거로 사용하세요." },
  { id: "pd", documentType: "protocol-deviation-report", template: null,
    files: [...EVIDENCE, "Marlow_IRB_Policy_PD-04_v4.pdf"], output: "KS07_Protocol_Deviation_Report_Draft.docx",
    brief: "RMV-04에서 확인된 프로토콜 이탈 중 Marlow 대학병원 IRB 보고가 필요할 수 있는 건에 대해 기관 IRB 정책에 맞춘 이탈 보고서 초안(Word)을 작성해 주세요. 기관 서식 파일은 없으니 정책이 요구하는 내용을 갖춘 초안으로 만들어 주세요." },
  { id: "capa", documentType: "capa-plan", template: "T_019_04_02_CAPA_V2.1.docx",
    files: [...EVIDENCE, "HCR_SOP_007_GN_06_V2.1_20360115.pdf"], output: "KS07_Delegation_CAPA_Plan.docx",
    brief: "RMV-04에서 확인된 Delegation Log 관련 발견사항(연구책임자 승인 전 연구 절차 수행)에 대한 CAPA 계획 초안을 첨부한 현행 CAPA 서식으로 작성해 주세요." }
];

const call = async (method, path, body, raw, headers = {}) => {
  const r = await fetch(BASE + path, { method, headers: { authorization: `Bearer ${TOKEN}`, ...headers, ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}) },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  const text = await r.text();
  let data = null; try { data = JSON.parse(text); } catch { data = text.slice(0, 300); }
  return { status: r.status, data };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const only = process.argv[3] ? new Set(process.argv[3].split(",")) : null;
await Promise.all(CASES.filter((c) => !only || only.has(c.id)).map(async (c) => {
  const dir = `${OUT}/${c.id}`;
  mkdirSync(dir, { recursive: true });
  const record = { arm, document: c.id, base: BASE, startedAt: new Date().toISOString() };
  const save = () => writeFileSync(`${dir}/record.json`, JSON.stringify(record, null, 2));
  const created = await call("POST", "/api/studio/cases", { title: `clinical-skills-compare ${arm} ${c.id} ${new Date().toISOString().slice(0, 16)}` });
  if (created.status !== 201) throw new Error(`create case: ${created.status} ${JSON.stringify(created.data)}`);
  const caseId = record.caseId = created.data.id;
  const ack = (await call("POST", `/api/studio/cases/${caseId}/ack`)).data;
  for (const n of [...c.files, ...(c.template ? [c.template] : [])]) {
    const bytes = readFileSync(`${DIR}/${n}`);
    const role = n.startsWith("T_") ? "template" : "reference";
    const r = await call("PUT", `/api/studio/cases/${caseId}/files?name=${encodeURIComponent(n)}&ack=${ack.ackId}&role=${role}`, bytes, true, { "content-length": String(bytes.length) });
    if (r.status !== 201) throw new Error(`upload ${n}: ${r.status} ${JSON.stringify(r.data)}`);
  }
  const body = { task: "custom-document-task", instructions: `${c.brief}\n\n산출물 파일 이름: ${c.output}`, files: [...c.files, ...(c.template ? [c.template] : [])],
    confirmPaid: true, ...(arm === "skill" ? { documentType: c.documentType } : {}) };
  const r = await call("POST", `/api/studio/cases/${caseId}/runs`, body);
  if (r.status !== 202 && r.status !== 201) { record.error = { status: r.status, data: r.data }; save(); return; }
  const runId = record.runId = r.data.runId;
  record.documentType = arm === "skill" ? c.documentType : null;
  save();
  for (;;) {
    await sleep(20_000);
    const v = await call("GET", `/api/studio/cases/${caseId}/runs/${runId}`);
    if (v.status !== 200 || !v.data.finished) continue;
    Object.assign(record, { outcome: v.data.outcome, elapsedMs: v.data.elapsedMs, usage: v.data.usage, ledger: v.data.ledger,
      verification: v.data.verification ? { level: v.data.verification.level, ok: v.data.verification.ok } : null, artifacts: v.data.artifacts });
    for (const a of v.data.artifacts ?? []) {
      const res = await fetch(`${BASE}/api/studio/cases/${caseId}/runs/${runId}/artifacts/${encodeURIComponent(a.name)}`, { headers: { authorization: `Bearer ${TOKEN}` } });
      if (!res.ok) continue;
      const bytes = Buffer.from(await res.arrayBuffer());
      writeFileSync(`${dir}/${a.name}`, bytes);
      if (createHash("sha256").update(bytes).digest("hex") !== a.sha256) record.digestMismatch = (record.digestMismatch ?? []).concat(a.name);
    }
    record.finishedAt = new Date().toISOString();
    save();
    console.log(c.id, v.data.outcome, v.data.usage?.estimatedCostUsd);
    return;
  }
}));
