// Read-only deployment/accounting/container state capture (GETs and `wrangler containers instances` only). usage: node runs/s2-a/state.mjs <out.txt>
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
const B = "https://mira-dev.warwarsn.workers.dev";
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, t) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + t } }); if (!r.ok) throw new Error(p + " HTTP " + r.status); return r.json(); };
const s = await get("/api/studio/status", st);
const pick = { version: s.version, runtime: s.runtime, paidExecution: s.paidExecution, thinkEnabled: s.thinkEnabled, thinkExperiment: s.thinkExperiment ?? null, docProd: s.thinkDocumentProductionEnabled === true, workspace: s.thinkWorkspaceEnabled === true, originals: s.thinkOriginalsEnabled === true, timeline: s.thinkTimelineEnabled === true, judgeModel: s.judgeModel, writerModel: s.writerModel, judgeEnabled: s.judgeEnabled, maxTurns: s.maxTurns, toolProfile: s.toolProfile, budget: s.budget, runtimeFlags: s.runtimeFlags };
const cases = (await get("/api/studio/cases", st)).cases;
let runs = 0; const active = [], unrec = [];
for (const c of cases) { const l = await get(`/api/admin/ledger/${c.id}`, ad); for (const r of l.runs ?? []) { runs++; if (!r.settled) active.push(`${c.id}/${r.runId}`); if (r.unreconciled || r.uncertain) unrec.push(`${c.id}/${r.runId}`); } }
const inv = JSON.parse(execSync("npx wrangler containers instances a37f9877b2fe4248b2017440765a52f5 --json", { stdio: ["ignore", "pipe", "ignore"] }).toString());
const list = Array.isArray(inv) ? inv : inv.instances ?? [];
const out = `${JSON.stringify(pick)}\ncases: ${cases.length}\nledger runs: ${runs} active: ${JSON.stringify(active)} unreconciled: ${JSON.stringify(unrec)}\ncontainer instances: ${list.length} non-inactive: ${JSON.stringify(list.filter((x) => x.state !== "inactive").map((x) => `${x.name ?? x.id}:${x.state}`))}\n`;
writeFileSync(process.argv[2], out); process.stdout.write(out);
