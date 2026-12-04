// S4 read-only preservation of a case's Think turns (GET only; starts nothing, never scores).
//   node runs/s4/preserve-think.mjs --tag <tag> --case <caseId> [--experiment <id>]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
const B = "https://mira-dev.warwarsn.workers.dev";
const argv = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };
const sha = (b) => createHash("sha256").update(b).digest("hex");
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, admin) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + (admin ? ad : st) } }); return { ok: r.ok, status: r.status, data: r.ok ? await r.json() : await r.text() }; };
const tag = argv("--tag"), C = argv("--case"), X = argv("--experiment") ?? "s4-think-01";
if (!tag || !C) { console.error("usage: --tag <tag> --case <caseId> [--experiment <id>]"); process.exit(2); }
const dir = `runs/s4/think-${tag}`; mkdirSync(dir, { recursive: true });
const save = (n, o) => { const s = JSON.stringify(o, null, 1); writeFileSync(`${dir}/${n}`, s); return sha(s); };
const status = (await get("/api/studio/status")).data; save("studio-status-at-capture.json", status);
const view = (await get(`/api/studio/cases/${C}`)).data; save("case.json", view);
const led = (await get(`/api/admin/ledger/${C}`, true)).data; save("ledger.json", led);
const xled = await get(`/api/admin/ledger/experiment-${X}`, true); save("experiment-ledger.json", xled.data);
const hist = await get(`/api/studio/cases/${C}/ask/history`); save("ask-history.json", hist.data);
const turns = (hist.data?.turns ?? hist.data?.history ?? (Array.isArray(hist.data) ? hist.data : [])).filter((t) => t?.runId);
for (const t of turns) {
  const rep = await get(`/api/studio/cases/${C}/ask/${t.runId}/reply`);
  const h = save(`reply-${t.runId}.json`, rep.data);
  console.log("turn", t.runId, "reply", rep.status, rep.ok ? `${(rep.data.text ?? "").length} chars, json ${h.slice(0, 12)}` : rep.data);
}
const think = (led.runs ?? []).filter((r) => /think|ask/i.test(`${r.role} ${r.task} ${r.runId}`));
for (const r of led.runs ?? []) console.log("ledger", r.runId, r.role ?? "", r.task ?? "", "reserved", r.reservedUsd, "spent", r.spentUsd, "settled", r.settled, r.uncertain ? "UNCERTAIN" : "");
console.log("case keys:", Object.keys(view).join(","));
console.log("proposals:", JSON.stringify((view.proposals ?? view.documentProposals ?? []).map((p) => ({ id: p.id ?? p.proposalId, output: p.output ?? p.outputName ?? p.name, template: p.template ?? p.templateName, files: (p.files ?? []).length, designated: (p.designated ?? []).length }))));
console.log("budget", JSON.stringify(view.budget), "turns", turns.length, "ledger think entries", think.length);
