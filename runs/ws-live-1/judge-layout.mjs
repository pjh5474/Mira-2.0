// One Studio Judge review of the original uploaded ALD-310 draft on company-test, after the 2026-12-11 page-furniture convention.
// The earlier first review of this draft (Product, judge-f21c1bf2) did not report its stale footer page count; the second review did.
//   node runs/ws-live-1/judge-layout.mjs start      create a case, upload the draft, the visit record and the template, start the review
//   node runs/ws-live-1/judge-layout.mjs status     run state; on success, save findings.json and findings.md here
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
const BASE = "https://mira-company-test.miraculuscs.workers.dev/api/studio";
const token = readFileSync(join(homedir(), ".mira", "company-test", "studio-token"), "utf8").trim();
const S = new URL("./judge-layout-state.json", import.meta.url);
const api = async (m, p, body, raw) => {
  const r = await fetch(BASE + p, { method: m, headers: { authorization: `Bearer ${token}`, ...(raw ? { "content-length": String(body.length) } : body ? { "content-type": "application/json" } : {}) },
    body: raw ? body : body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};
const DIR = "evals/document-review/sim-alder/";
const files = [["ALD-310_Site22_RMV-03_Report_DRAFT.docx", "reference"], ["ald310-site22-rmv03-visit-record.txt", "evidence"], ["ALD_Site_Visit_Report_Template_v1.docx", "template"]];
if (process.argv[2] === "start") {
  const c = (await api("POST", "/cases", { title: "ALD-310 first-review page furniture check (synthetic)" })).data;
  const ack = (await api("POST", `/cases/${c.id}/ack`)).data;
  for (const [n, role] of files) {
    const r = await api("PUT", `/cases/${c.id}/files?name=${encodeURIComponent(n)}&ack=${ack.ackId}&role=${role}`, readFileSync(DIR + n), true);
    if (r.status >= 300) throw new Error(`${n}: ${r.status} ${JSON.stringify(r.data)}`);
  }
  const body = { targets: [files[0][0]], sources: [files[1][0], files[2][0]] };
  const ask = await api("POST", `/cases/${c.id}/judge`, body);
  const go = ask.status === 409 ? await api("POST", `/cases/${c.id}/judge`, { ...body, confirmPaid: true }) : ask;
  writeFileSync(S, JSON.stringify({ caseId: c.id, runId: go.data?.runId, ask: ask.data, start: go }, null, 1));
  console.log(go.status, JSON.stringify(go.data).slice(0, 300));
} else {
  const st = JSON.parse(readFileSync(S, "utf8"));
  const r = (await api("GET", `/cases/${st.caseId}/runs/${st.runId}`)).data;
  console.log(r?.status, r?.costUsd ?? "", (r?.artifacts ?? []).map((a) => a.name).join(", "));
  if (r?.status === "succeeded" || r?.status === "collected") {
    for (const a of r.artifacts ?? []) if (/^findings\.(json|md)$/.test(a.name)) {
      const f = await fetch(`${BASE}/cases/${st.caseId}/runs/${st.runId}/artifacts/${a.name}`, { headers: { authorization: `Bearer ${token}` } });
      writeFileSync(new URL(`./judge-layout-${a.name}`, import.meta.url), Buffer.from(await f.arrayBuffer()));
    }
  }
}
