import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const B = "https://mira-dev.warwarsn.workers.dev", D = "runs/cra-sim-orchard-01", C = "case-9955cc58-35e9-4b61-8344-7dcf1de7ca92";
const ad = readFileSync("runs/.admin-token", "utf8").trim(), st = readFileSync("runs/.studio-token", "utf8").trim();
const get = async (p, tok, out) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + tok } }); const t = await r.text(); if (out) writeFileSync(`${D}/${out}`, t); return JSON.parse(t); };
const req = await get(`/api/admin/think/${C}/requests`, ad, "closure-model-requests.json");
for (const r of req.requests) console.log(JSON.stringify({ run: r.run_id, exp: r.exp_name, model: r.model, state: r.state, outcome: r.outcome, cost: r.cost_usd, known: r.cost_known, in: r.in_tok, out: r.out_tok, ms: r.terminal_at - r.created_at, acks: [r.exp_ack, r.case_ack], invocations: (r.invocations ?? r.calls ?? []).length, inv: (r.invocations ?? r.calls ?? []).map((c) => [c.state, c.in_tok ?? c.inTok, c.out_tok ?? c.outTok, c.cached_tok ?? c.cachedTok ?? null].join("/")) }));
await get(`/api/admin/ledger/${C}`, ad, "closure-case-ledger.json");
await get(`/api/admin/ledger/experiment-orchard-brief-01`, ad, "closure-brief-experiment-ledger.json");
await get(`/api/admin/ledger/experiment-orchard-review-01`, ad, "closure-review-experiment-ledger.json");
const props = await get(`/api/studio/cases/${C}/document-production`, st, "closure-proposals.json");
console.log("proposals", props.proposals.length, props.proposals.map((p) => p.runId + " " + p.state), "archived", props.archived.length);
await get(`/api/studio/cases/${C}/ask/history`, st, "closure-history.json");
await get(`/api/studio/cases/${C}/ask/transcript?last=50`, st, "closure-transcript.json");
await get(`/api/studio/cases/${C}`, st, "closure-case.json");
for (const name of ["orchard-site-follow-up.docx", "notes.md", "orchard-site-follow-up.pdf"]) {
  const r = await fetch(B + `/api/tasks/abac78df-debd-42f1-94d5-56b3af5d814a/artifacts/${name}`, { headers: { authorization: "Bearer " + ad } });
  const b = Buffer.from(await r.arrayBuffer()); console.log("closure", name, r.status, createHash("sha256").update(b).digest("hex").slice(0, 16));
}
writeFileSync(`${D}/closure-echo-status.json`, await (await fetch(B + "/api/studio/status", { headers: { authorization: "Bearer " + st } })).text());
