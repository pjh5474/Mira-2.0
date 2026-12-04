// Read-only evidence preservation and mechanical checks for one finished Stage 1 run. It does not read findings for scoring and does not score.
//   node runs/knowledge-s1/preserve-run.mjs --arm J0|J1 --seq 1..4 --case <caseId> [--run <runId>]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { execSync, spawnSync } from "node:child_process";
import { D, sha, get, getRaw, argv } from "./common.mjs";
const arm = argv("--arm"), seq = argv("--seq"), C = argv("--case"), tag = `${seq}-${arm}`, dir = `${D}/run-${tag}`;
mkdirSync(`${dir}/artifacts`, { recursive: true });
const save = (n, o) => writeFileSync(`${dir}/${n}`, typeof o === "string" ? o : JSON.stringify(o, null, 1));
const view = await get(`/api/studio/cases/${C}`), led = await get(`/api/admin/ledger/${C}`, true);
const judges = view.runs.filter((r) => r.role === "judge" && !r.simulated), R = argv("--run") ?? judges.at(-1)?.runId;
const runView = await get(`/api/studio/cases/${C}/runs/${R}`), rec = await get(`/api/tasks/${R}`, true), entry = led.runs.find((r) => r.runId === R);
save("case.json", view); save("ledger.json", led); save("run-view.json", runView); save("run-record.json", rec);
const status = spawnSync("npm run -s mode:status", { shell: true, encoding: "utf8" }).stdout; save("deployment-status-at-capture.txt", status);
for (const a of rec.artifacts ?? []) {
  let b;
  try { if (a.kind === "deliverable") b = await getRaw(`/api/studio/cases/${C}/runs/${R}/artifacts/${encodeURIComponent(a.name)}`);
    else { const f = `${dir}/artifacts/intermediate-${a.name}`; execSync(`npx wrangler r2 object get "mira-files-dev/runs/${R}/intermediate/${a.name}" --remote --file "${f}"`, { stdio: "ignore" }); b = readFileSync(f); }
    if (a.kind === "deliverable") writeFileSync(`${dir}/artifacts/${a.name}`, b);
    console.log(a.kind, a.name, a.size, sha(b) === a.sha256 ? "sha OK" : "SHA MISMATCH"); } catch (e) { console.log("artifact not captured:", a.name, e.message); }
}
try { execSync(`npx wrangler r2 object get "mira-files-dev/runs/${R}/trace/session-0.jsonl" --remote --file ${dir}/trace.jsonl`, { stdio: "ignore" }); } catch { console.log("trace not captured"); }
const fj = runView.findings ?? null; if (fj) { save("findings.json", fj); writeFileSync(`${dir}/findings.sha256`, sha(readFileSync(`${dir}/findings.json`)) + " *findings.json\n"); }
// ---- mechanical summary and cross-run equivalence (never touches the sealed criteria; no scoring)
const ri = entry?.reviewInputs ?? {};
const sum = { tag, caseId: C, runId: R, status: runView.status, outcome: runView.outcome, limitUsd: rec.limitUsd, costUsd: rec.costUsd, model: rec.model, runtime: rec.runtime, agentImageOk: rec.agentImage?.ok ?? rec.agentImage?.state ?? null,
  ledger: { reservedUsd: entry?.reservedUsd, spentUsd: entry?.spentUsd, settled: entry?.settled, uncertain: entry?.uncertain }, caseBudget: view.budget,
  mode: status.split("\n").filter((l) => /runtime|paid|think|version/i.test(l)).join(" | "),
  targets: ri.targets, sourceCount: ri.sources?.length, sources: ri.sources, scopeSha256: ri.scope ? sha(Buffer.from(ri.scope, "utf8")) : null,
  stagedInputs: (rec.inputs ?? []).map((i) => ({ name: i.name, size: i.size, sha256: i.sha256 ?? i.expectedSha256, role: i.role })),
  caseFiles: view.files.map((f) => ({ name: f.name, sha256: f.sha256, role: f.role })), findingsStatus: runView.findingsStatus, findingsSha256: fj ? sha(readFileSync(`${dir}/findings.json`)) : null };
save("mechanical-summary.json", sum);
const problems = [], chk = (ok, m) => { console.log(`${ok ? "ok  " : "FAIL"} ${m}`); if (!ok) problems.push(m); };
chk(sum.status === "collected" || sum.outcome === "succeeded", `run ${R} ${sum.status}/${sum.outcome}`);
chk(entry?.settled === true && !entry.uncertain && view.budget.reservedUsd === 0, `settled at $${entry?.spentUsd} (reserved $${entry?.reservedUsd}); case reserved $${view.budget.reservedUsd}`);
chk(sum.limitUsd === 1 && entry?.reservedUsd === 1, "per-run budget $1.00");
chk(sum.stagedInputs.every((i) => i.sha256 && sum.caseFiles.some((f) => f.name === i.name && f.sha256 === i.sha256)), "every staged input digest equals the case file digest");
chk(sum.stagedInputs.length === sum.caseFiles.length, `staged ${sum.stagedInputs.length} input(s) = case files ${sum.caseFiles.length}`);
chk(sum.targets?.length === 1, `one review target: ${sum.targets?.[0]?.name}`);
const other = ["1-J0", "2-J1", "3-J1", "3b-J1", "4-J0"].filter((t) => t !== tag && existsSync(`${D}/run-${t}/mechanical-summary.json`)).map((t) => JSON.parse(readFileSync(`${D}/run-${t}/mechanical-summary.json`, "utf8")));
const ev = (s) => s.stagedInputs.filter((i) => !/^$/.test(i.name)).map((i) => `${i.name}:${i.sha256}`);
for (const o of other) {
  const oa = o.tag.split("-")[1], same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  chk(same(sum.targets, o.targets), `vs ${o.tag}: review target (name, sha256) identical`);
  chk(sum.scopeSha256 === o.scopeSha256, `vs ${o.tag}: scope text digest identical`);
  chk(sum.model === o.model && sum.limitUsd === o.limitUsd, `vs ${o.tag}: model ${sum.model} and limit identical`);
  const a = new Set(ev(sum)), b = new Set(ev(o)), [small, big] = a.size <= b.size ? [a, b] : [b, a];
  chk([...small].every((x) => big.has(x)), `vs ${o.tag}: staged inputs ${oa === arm ? "equal" : "J1 a strict superset of J0"} (${a.size} vs ${b.size})${oa === arm ? "" : ""}`);
  if (oa === arm) chk(a.size === b.size, `vs ${o.tag}: same arm, identical input set`);
}
save("equivalence-check.txt", problems.length ? "FAILED:\n" + problems.join("\n") : "passed\n");
console.log(problems.length ? `\nMECHANICAL CHECK FAILED (${problems.length}): stop and report before another run` : `\nrun ${tag} preserved in ${dir}; mechanical checks passed`);
process.exit(problems.length ? 1 : 0);
