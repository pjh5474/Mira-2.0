// S4 read-only evidence preservation and mechanical checks for one finished run. Starts nothing, never scores, never opens owner-only material.
//   node runs/s4/preserve-run.mjs --tag <folder tag> --case <caseId> [--run <runId>] [--arm J0|J1]   (--arm adds the QUARTZ-WEAVE comparison checks)
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { execSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
const B = "https://mira-dev.warwarsn.workers.dev", D = "runs/s4";
const argv = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };
const sha = (b) => createHash("sha256").update(b).digest("hex");
const st = readFileSync("runs/.studio-token", "utf8").trim(), ad = readFileSync("runs/.admin-token", "utf8").trim();
const get = async (p, admin) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + (admin ? ad : st) } }); if (!r.ok) throw new Error(p + " HTTP " + r.status); return r.json(); };
const getRaw = async (p) => { const r = await fetch(B + p, { headers: { authorization: "Bearer " + st } }); if (!r.ok) throw new Error(p + " HTTP " + r.status); return Buffer.from(await r.arrayBuffer()); };
const tag = argv("--tag"), C = argv("--case"), arm = argv("--arm");
if (!tag || !C) { console.error("usage: --tag <tag> --case <caseId> [--run <runId>] [--arm J0|J1]"); process.exit(2); }
const dir = `${D}/run-${tag}`; mkdirSync(`${dir}/artifacts`, { recursive: true });
const save = (n, o) => writeFileSync(`${dir}/${n}`, typeof o === "string" ? o : JSON.stringify(o, null, 1));
const view = await get(`/api/studio/cases/${C}`), led = await get(`/api/admin/ledger/${C}`, true);
const R = argv("--run") ?? view.runs.filter((r) => !r.simulated).at(-1)?.runId;
const runView = await get(`/api/studio/cases/${C}/runs/${R}`), rec = await get(`/api/tasks/${R}`, true), entry = led.runs.find((r) => r.runId === R);
save("case.json", view); save("ledger.json", led); save("run-view.json", runView); save("run-record.json", rec);
const status = spawnSync("npm run -s mode:status", { shell: true, encoding: "utf8" }).stdout; save("deployment-status-at-capture.txt", status);
const live = await get("/api/studio/status"); save("studio-status-at-capture.json", live);
for (const a of rec.artifacts ?? []) {
  let b;
  try {
    if (a.kind === "deliverable") { b = await getRaw(`/api/studio/cases/${C}/runs/${R}/artifacts/${encodeURIComponent(a.name)}`); writeFileSync(`${dir}/artifacts/${a.name}`, b); }
    else { const f = `${dir}/artifacts/intermediate-${a.name}`; execSync(`npx wrangler r2 object get "mira-files-dev/runs/${R}/intermediate/${a.name}" --remote --file "${f}"`, { stdio: "ignore" }); b = readFileSync(f); }
    console.log(a.kind, a.name, a.size, sha(b) === a.sha256 ? "sha OK" : "SHA MISMATCH");
  } catch (e) { console.log("artifact not captured:", a.name, e.message); }
}
try { execSync(`npx wrangler r2 object get "mira-files-dev/runs/${R}/trace/session-0.jsonl" --remote --file ${dir}/trace.jsonl`, { stdio: "ignore" }); } catch { console.log("trace not captured"); }
const fj = runView.findings ?? null;
if (fj) { save("findings.json", fj); writeFileSync(`${dir}/findings.sha256`, sha(readFileSync(`${dir}/findings.json`)) + " *findings.json\n"); }
const ri = entry?.reviewInputs ?? {};
const sum = { tag, arm: arm ?? null, caseId: C, runId: R, role: rec.role, status: runView.status, outcome: runView.outcome, limitUsd: rec.limitUsd, costUsd: rec.costUsd, model: rec.model, runtime: rec.runtime,
  toolCalls: rec.toolCalls ?? null, messages: rec.usage?.sessionLog?.messages ?? null, tokens: rec.usage?.sessionLog ?? null,
  agentImage: rec.agentImage ? { state: rec.agentImage.observed?.state ?? rec.agentImage.state ?? null, ok: rec.agentImage.observed?.ok ?? rec.agentImage.ok ?? null,
    image: rec.agentImage.observed?.image ?? null, skillsSha256: rec.agentImage.observed?.manifest?.skillsSha256 ?? null } : null,
  deploymentAtStart: rec.deployment ?? entry?.deployment ?? entry?.audit?.deployment ?? null, deploymentAtCapture: live.version,
  instructionsSha256: entry?.audit?.instructionsSha256 ?? null,
  ledger: { reservedUsd: entry?.reservedUsd, spentUsd: entry?.spentUsd, settled: entry?.settled, uncertain: entry?.uncertain, unreconciled: entry?.unreconciled }, caseBudget: view.budget,
  targets: ri.targets ?? null, sources: ri.sources ?? null, scopeSha256: ri.scope ? sha(Buffer.from(ri.scope, "utf8")) : null,
  stagedInputs: (rec.inputs ?? []).map((i) => ({ name: i.name, size: i.size, sha256: i.sha256 ?? i.expectedSha256, role: i.role ?? null })),
  caseFiles: view.files.map((f) => ({ name: f.name, sha256: f.sha256, role: f.role })),
  findingsStatus: runView.findingsStatus ?? null, findingsError: runView.findingsError ?? null, findingsSha256: fj ? sha(readFileSync(`${dir}/findings.json`)) : null };
save("mechanical-summary.json", sum);
const problems = [], chk = (ok, m) => { console.log(`${ok ? "ok  " : "FAIL"} ${m}`); if (!ok) problems.push(m); };
chk(sum.status === "collected" || sum.outcome === "succeeded", `run ${R} ${sum.status}/${sum.outcome}`);
chk(entry?.settled === true && !entry.uncertain && view.budget.reservedUsd === 0, `settled at $${entry?.spentUsd} (reserved $${entry?.reservedUsd}); case reserved $${view.budget.reservedUsd}`);
chk(sum.agentImage?.ok === true, `agent image ${sum.agentImage?.state}: ${sum.agentImage?.image?.replace(/^.*@/, "")} skills ${sum.agentImage?.skillsSha256?.slice(0, 12)}`);
// Re-review inputs come from the parent revision run (artifact under review, its notes), the pre-revision case file and the owner decisions:
// each must equal a digest in the case files or in the parent run's artifacts, checked separately below.
const parentRec = rec.role === "judge" && entry?.parentRunId ? await get(`/api/tasks/${entry.parentRunId}`, true) : null;
const lineage = new Set([...(parentRec?.artifacts ?? []).map((a) => a.sha256), ...view.files.map((f) => f.sha256), ...(parentRec?.inputs ?? []).map((i) => i.sha256 ?? i.expectedSha256)]);
const derived = sum.stagedInputs.filter((i) => /^(artifact under review|version before revision|owner decisions|reviser's claimed)/.test(i.role ?? ""));
if (derived.length) chk(derived.every((i) => lineage.has(i.sha256)), `re-review lineage inputs match the parent ${entry.parentRunId} artifacts or inputs: ${derived.map((i) => `${i.name} ${i.sha256?.slice(0, 12)}`).join(", ")}`);
const PLATFORM = ["selected-findings.json", "request.md", ...derived.map((i) => i.name)]; // platform-generated inputs are not case files; their digests are kept in the run record
chk(sum.stagedInputs.filter((i) => !PLATFORM.includes(i.name)).every((i) => i.sha256 && sum.caseFiles.some((f) => f.name === i.name && f.sha256 === i.sha256)), "every staged case-file input digest equals the case file digest" + (sum.stagedInputs.some((i) => PLATFORM.includes(i.name)) ? ` (platform-generated: ${sum.stagedInputs.filter((i) => PLATFORM.includes(i.name)).map((i) => `${i.name} ${i.sha256?.slice(0, 12)}`).join(", ")})` : ""));
if (arm) {
  // QUARTZ-WEAVE comparison (frozen source-task-roles.csv): every case file staged; one target; J0 no task roles; J1 K02-K06 requirement, everything else default.
  const REQ = ["K02-DAT-118-rev05.pdf", "K03-DAT-118-rev04.pdf", "K04-REC-226-rev03.pdf", "K05-ACK-319-rev02.pdf", "K06-CTL-451-rev01.pdf"];
  chk(sum.stagedInputs.length === sum.caseFiles.length && sum.caseFiles.length === (arm === "J0" ? 10 : 16), `staged ${sum.stagedInputs.length} = case files ${sum.caseFiles.length} (${arm === "J0" ? 10 : 16} expected)`);
  chk(sum.targets?.length === 1 && sum.targets[0].name === "01-Restricted-handover-assessment.docx", `one review target: ${sum.targets?.[0]?.name}`);
  chk(sum.limitUsd === 1 && entry?.reservedUsd === 1, "per-run limit $1.00");
  const roles = Object.fromEntries((sum.sources ?? []).map((x) => [x.name, x.taskRole ?? "source"]));
  const want = (n) => (arm === "J1" && REQ.includes(n) ? "requirement" : "source");
  chk((sum.sources ?? []).length === sum.caseFiles.length - 1 && Object.entries(roles).every(([n, r]) => r === want(n)), `task roles as frozen: ${JSON.stringify(Object.entries(roles).filter(([, r]) => r !== "source"))}`);
  const others = readdirSync(D).filter((d) => d.startsWith("run-ck-") && d !== `run-${tag}` && existsSync(`${D}/${d}/mechanical-summary.json`)).map((d) => JSON.parse(readFileSync(`${D}/${d}/mechanical-summary.json`, "utf8")));
  const key = (s) => new Set(s.stagedInputs.map((i) => `${i.name}:${i.sha256}`));
  for (const o of others) {
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    chk(same(sum.targets, o.targets) && sum.scopeSha256 === o.scopeSha256, `vs ${o.tag}: target and scope digest identical`);
    chk(sum.model === o.model && sum.limitUsd === o.limitUsd && sum.agentImage?.image === o.agentImage?.image && sum.agentImage?.skillsSha256 === o.agentImage?.skillsSha256, `vs ${o.tag}: model, limit, image and Skills identical`);
    chk(sum.deploymentAtCapture === o.deploymentAtCapture, `vs ${o.tag}: deployment ${sum.deploymentAtCapture}`);
    const a = key(sum), b = key(o);
    if (o.arm === arm) { chk(a.size === b.size && [...a].every((x) => b.has(x)), `vs ${o.tag}: same arm, identical staged set`); chk(sum.instructionsSha256 === o.instructionsSha256, `vs ${o.tag}: same arm, identical instruction digest`); }
    else { const [s, l] = a.size < b.size ? [a, b] : [b, a]; chk([...s].every((x) => l.has(x)) && l.size - s.size === 6, `vs ${o.tag}: J1 = J0 common set plus 6 knowledge files`); }
  }
}
save("equivalence-check.txt", problems.length ? "FAILED:\n" + problems.join("\n") : "passed\n");
console.log(problems.length ? `\nMECHANICAL CHECK FAILED (${problems.length}): stop and report before another run` : `\nrun ${tag} preserved in ${dir}; mechanical checks passed`);
process.exit(problems.length ? 1 : 0);
